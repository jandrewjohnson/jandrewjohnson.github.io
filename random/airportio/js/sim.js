// The simulation: floor plan, crowd movement, stations, planes and the economy.
// Nothing in here touches the DOM, so it also runs headless (see tests/).
//
// Coordinates are in tiles on one open field, COLS x ROWS, (0,0) at its
// top-left. A road runs along its bottom edge; everything else is placed by
// the player: drop-off zones on the bottom row, then floor, stations and
// plane stands anywhere above.
//
// Passengers only walk on floor the player has laid. They are physical: they
// push each other apart and slow down in a crowd, so a narrow hallway or a
// queue that spills into a corridor costs real time.
import { COLS, ROWS, SIZES, KINDS, GOALS, STAGES, TYPES, UPGRADES, TUNE } from './config.js';
import { initStation, initStand } from './state.js';

const INF = 1e9;
const N = COLS * ROWS;
export const DX = [1, 0, -1, 0];   // E, S, W, N
export const DY = [0, 1, 0, -1];

export const idx = (c, r) => r * COLS + c;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const inGrid = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;

// ---------- floor plan ----------

export const stationById = (s, id) => s.stations.find(st => st.id === id);
export const standById = (s, id) => s.stands.find(sd => sd.id === id);
// A stand's footprint on the field, in tiles. (c, r) is always its top-left;
// dir 0 parks the plane nose-down, 1 nose-right, 2 nose-left.
export function standRect(sd) {
  const z = SIZES[sd.size];
  return sd.dir === 0 ? { c: sd.c, r: sd.r, w: z.w, h: z.l } : { c: sd.c, r: sd.r, w: z.l, h: z.w };
}
// A point in the stand's own frame (x across the wings, y from tail to nose) on the field.
export function standPt(sd, x, y) {
  const z = SIZES[sd.size];
  return sd.dir === 0 ? [sd.c + x, sd.r + y] : sd.dir === 1 ? [sd.c + y, sd.r + z.w - x] : [sd.c + z.l - y, sd.r + x];
}
// A plane's gate is the tile just beyond its nose.
export function gateTile(sd) {
  const z = SIZES[sd.size], [x, y] = standPt(sd, z.w / 2, z.l + 0.5);
  return { c: Math.floor(x), r: Math.floor(y) };
}
export const standForGate = (s, st) =>
  s.stands.find(sd => { const g = gateTile(sd); return g.c === st.c && g.r === st.r; });
// Seating, guard posts and maintenance serve nobody at a counter: they just work.
export const isPassive = type => type === 'seat' || type === 'guard' || type === 'fixer';
export const radiusOf = st => TYPES[st.type].radius + st.level - 1;
// Buildings and jumbo jets are unlocked by completing goals.
export const unlocked = (s, type) => s.goal >= (TYPES[type].unlock || 0);
export const sizeUnlocked = (s, size) => s.goal >= (SIZES[size].unlock || 0);
export const isEntrance = (s, c, r) => s.doors.includes(idx(c, r));
export const standAt = (s, c, r) => (inGrid(c, r) ? cache(s).stand[idx(c, r)] : null);

// Tiles a station sits on. Security is a walk-through lane two tiles tall.
export function footprint(type, c, r) {
  return type === 'security' ? [[c, r], [c, r + 1]] : [[c, r]];
}
// The floor tile passengers wait on (always the south side)...
export const accessOf = st => ({ c: st.c, r: st.r + (st.type === 'security' ? 2 : 1) });
// ...and where security lets them out (the north side).
export const exitOf = st => ({ c: st.c, r: st.r - 1 });

// Everything derived from the layout, rebuilt lazily after each change.
function cache(s) {
  if (s.cache && s.cache.ver === s.ver) return s.cache;
  const occ = new Array(N).fill(null);
  for (const st of s.stations)
    for (const [c, r] of footprint(st.type, st.c, st.r)) occ[idx(c, r)] = st;
  const stand = new Array(N).fill(null);
  for (const sd of s.stands) {
    const q = standRect(sd);
    for (let r = q.r; r < q.r + q.h; r++)
      for (let c = q.c; c < q.c + q.w; c++) stand[idx(c, r)] = sd;
  }
  // tiles within reach of seating (calm waits at the gate) and of a guard (no fights)
  const seat = new Uint8Array(N), guard = new Uint8Array(N);
  for (const st of s.stations) {
    if (st.type !== 'seat' && st.type !== 'guard') continue;
    const R = radiusOf(st), a = st.type === 'seat' ? seat : guard;
    for (let r = Math.max(0, st.r - R); r <= Math.min(ROWS - 1, st.r + R); r++)
      for (let c = Math.max(0, st.c - R); c <= Math.min(COLS - 1, st.c + R); c++)
        if ((c - st.c) ** 2 + (r - st.r) ** 2 <= R * R + 1) a[idx(c, r)] = 1;
  }
  const door = new Uint8Array(N);
  for (const i of s.doors) door[i] = 1;
  const walk = new Uint8Array(N), list = [];
  let nFloor = 0, nBelt = 0;
  for (let i = 0; i < N; i++) {
    if (s.tiles[i] > 0) nFloor++;
    if (s.tiles[i] > 1) nBelt++;
    walk[i] = s.tiles[i] > 0 && !occ[i] ? 1 : 0;
    if (walk[i]) list.push(i);
  }
  s.cache = { ver: s.ver, occ, stand, seat, guard, door, walk, list, nFloor, nBelt, fields: new Map(), reach: null };
  return s.cache;
}

export const stationAt = (s, c, r) => (inGrid(c, r) ? cache(s).occ[idx(c, r)] : null);
export const isWalkable = (s, c, r) => inGrid(c, r) && cache(s).walk[idx(c, r)] === 1;
// Part of the building (for drawing walls): floor or a station.
export const isIndoors = (s, c, r) => inGrid(c, r) && (s.tiles[idx(c, r)] > 0 || !!cache(s).occ[idx(c, r)]);

// Cost of stepping from tile a to its neighbour b in direction dir.
// A travelator carries you one way and cannot be walked against.
function stepCost(s, a, b, dir) {
  const ta = s.tiles[a], tb = s.tiles[b], back = (dir + 2) % 4;
  if (tb > 1 && tb - 2 === back) return INF;
  if (ta > 1) {
    if (ta - 2 === back) return INF;
    if (ta - 2 === dir) return TUNE.beltCost;
  }
  return cache(s).door[b] ? 6 : 1;      // nobody cuts through a drop-off bay if there is another way
}

// Walking cost from every floor tile to `dest` (Dijkstra, run backwards).
function getField(s, dest) {
  const k = cache(s);
  let f = k.fields.get(dest);
  if (f) return f;
  f = new Float32Array(N).fill(INF);
  k.fields.set(dest, f);
  if (!k.walk[dest]) return f;
  f[dest] = 0;
  const done = new Uint8Array(N);
  for (;;) {
    let u = -1, best = INF;
    for (const i of k.list) if (!done[i] && f[i] < best) { best = f[i]; u = i; }
    if (u < 0) break;
    done[u] = 1;
    const uc = u % COLS, ur = (u - uc) / COLS;
    for (let d = 0; d < 4; d++) {
      const ac = uc - DX[d], ar = ur - DY[d];       // a -> u moves in direction d
      if (!inGrid(ac, ar)) continue;
      const a = idx(ac, ar);
      if (!k.walk[a] || done[a]) continue;
      const nd = f[u] + stepCost(s, a, u, d);
      if (nd < f[a]) f[a] = nd;
    }
  }
  return f;
}

// Best neighbour to step to from tile `from` on the way to `dest`: [tile, cost] or null.
function nextStep(s, from, dest) {
  const k = cache(s), f = getField(s, dest);
  const c = from % COLS, r = (from - c) / COLS;
  let best = -1, bv = INF;
  for (let d = 0; d < 4; d++) {
    const nc = c + DX[d], nr = r + DY[d];
    if (!inGrid(nc, nr)) continue;
    const ni = idx(nc, nr);
    if (!k.walk[ni]) continue;
    const v = f[ni] + (k.walk[from] ? stepCost(s, from, ni, d) : 1);
    if (v < bv) { bv = v; best = ni; }
  }
  return best < 0 ? null : [best, bv];
}

function distTo(s, from, dest) {
  if (from === dest) return 0;
  const step = nextStep(s, from, dest);
  return step ? step[1] : INF;
}

// Tiles along the walking route between two tiles, for drawing pinned routes.
export function pathTiles(s, from, dest) {
  const out = [from];
  for (let cur = from, guard = 0; cur !== dest && guard < N; guard++) {
    const step = nextStep(s, cur, dest);
    if (!step) break;
    out.push(cur = step[0]);
  }
  return out;
}

// Which floor tiles can be reached from the drop-off zones. Security counts as
// a one-way link from its front to its back.
function reach(s) {
  const k = cache(s);
  if (k.reach) return k.reach;
  const seen = k.reach = new Uint8Array(N);
  const q = [];
  const visit = i => { if (k.walk[i] && !seen[i]) { seen[i] = 1; q.push(i); } };
  for (const i of s.doors) visit(i);
  for (let h = 0; h < q.length; h++) {
    const u = q[h], c = u % COLS, r = (u - c) / COLS;
    for (let d = 0; d < 4; d++) {
      const nc = c + DX[d], nr = r + DY[d];
      if (inGrid(nc, nr) && stepCost(s, u, idx(nc, nr), d) < INF) visit(idx(nc, nr));
    }
    for (const st of s.stations) {
      if (st.type !== 'security') continue;
      const a = accessOf(st), e = exitOf(st);
      if (idx(a.c, a.r) === u && inGrid(e.c, e.r)) visit(idx(e.c, e.r));
    }
  }
  return seen;
}

// Can passengers get to this station (and, for security, out the other side)?
export function stationOk(s, st) {
  if (isPassive(st.type)) return true;
  const a = accessOf(st);
  if (!inGrid(a.c, a.r) || !reach(s)[idx(a.c, a.r)]) return false;
  if (st.type === 'security') { const e = exitOf(st); return isWalkable(s, e.c, e.r); }
  return true;
}

export function canPlaceStation(s, type, c, r, movingId = null) {
  const a = accessOf({ type, c, r });
  if (!inGrid(a.c, a.r) || (type === 'security' && r < 1)) return false;
  for (const [fc, fr] of footprint(type, c, r)) {
    if (!inGrid(fc, fr) || isEntrance(s, fc, fr) || standAt(s, fc, fr)) return false;
    const o = stationAt(s, fc, fr);
    if (o && o.id !== movingId) return false;
  }
  return true;
}

// A stand needs its whole footprint on bare grass; (c, r) is its top-left.
export function canBuildStand(s, c, r, dir = 0, size = 1) {
  const k = cache(s), q = standRect({ c, r, dir, size });
  for (let rr = r; rr < r + q.h; rr++)
    for (let cc = c; cc < c + q.w; cc++) {
      if (!inGrid(cc, rr)) return false;
      const i = idx(cc, rr);
      if (s.tiles[i] !== 0 || k.occ[i] || k.stand[i]) return false;
    }
  return true;
}

// ---------- economy ----------

export function countOf(s, type) {
  if (type === 'stand') return s.stands.length;
  if (type === 'hall') return cache(s).nFloor - s.doors.length;
  if (type === 'door') return s.doors.length;
  if (type === 'belt') return cache(s).nBelt;
  return s.stations.filter(st => st.type === type).length;
}
export const buyCost = (s, type) =>
  Math.round(TYPES[type].cost * TYPES[type].growth ** countOf(s, type));
export const sellValue = (s, type) =>
  Math.round(TUNE.sellBack * TYPES[type].cost * TYPES[type].growth ** (countOf(s, type) - 1));
export const upgradeCost = (type, level) =>
  Math.round(TYPES[type].cost * 1.5 * 1.75 ** (level - 1));
export const globalCost = (s, key) =>
  Math.round(UPGRADES[key].cost * UPGRADES[key].growth ** s.upg[key]);
export const globalMaxed = (s, key) =>
  UPGRADES[key].max != null && s.upg[key] >= UPGRADES[key].max;

export const serviceTime = st => TYPES[st.type].service * TUNE.levelSpeed ** (st.level - 1);
export const standCost = (s, size) => Math.round(buyCost(s, 'stand') * SIZES[size].cost);
export const standUpgradeCost = sd => Math.round(upgradeCost('stand', sd.level) * SIZES[sd.size].cost);
// The rating is a running average of how passengers fared: 1 to 5 stars.
// A well-rated airport can charge more.
export const stars = s => 1 + 4 * s.score;
export const ratingMult = s => TUNE.ratingLow + (TUNE.ratingHigh - TUNE.ratingLow) * s.score;
export const fare = (s, st) => TUNE.fare * TUNE.levelFare ** (st.level - 1) * 1.3 ** s.upg.fare * ratingMult(s);
export const boardPay = (s, sd) => TUNE.board * TUNE.levelBoard ** (sd.level - 1) * 1.3 ** s.upg.premium * ratingMult(s);
export const seats = sd => Math.round(SIZES[sd.size].seats * (1 + TUNE.levelSeats * (sd.level - 1)));
export const walkSpeed = s => TUNE.walk * (1 + 0.08 * s.upg.walk);
export const mealPrice = (s, st) => TUNE.meal * TUNE.levelFare ** (st.level - 1) * 1.3 ** s.upg.fare;
export const shopPrice = (s, st) => TUNE.shopSpend * TUNE.levelFare ** (st.level - 1) * 1.3 ** s.upg.fare;
export const goalValue = (s, g) =>
  ({ flights: s.flights, boarded: s.boarded, earned: s.totalEarned, stands: s.stands.length, stars: stars(s) })[g.stat];
// Arrivals: each drop-off zone can bring so many people; the advertising dial sets the share.
export const maxArrivals = s => s.doors.length * TUNE.perDoor * 1.2 ** s.upg.marketing;
export const arrivalsPerMin = s => s.ads * maxArrivals(s);
// What a passenger who storms out costs: refund, compensation and bad press.
export const repairCost = st => Math.round(TUNE.repairShare * TYPES[st.type].cost * 1.3 ** (st.level - 1));
export const rageCost = (s, p) =>
  TUNE.ragePenalty * (TUNE.fare * 1.3 ** s.upg.fare + TUNE.board * 1.3 ** s.upg.premium) * (p ? KINDS[p.kind].pay : 1);

// 1 = just arrived and happy, 0 = has been in the terminal far too long.
// Time wears patience down slowly; being squeezed on an over-full tile (anger) does it fast.
export function moodT(s, p) {
  return clamp((TUNE.moodSlow - (s.time - p.born)) / (TUNE.moodSlow - TUNE.moodFast) - p.anger, 0, 1);
}
export const moodPay = (s, p) =>
  (TUNE.moodWorst + (TUNE.moodBest - TUNE.moodWorst) * moodT(s, p)) * (p.fed ? TUNE.fedBonus : 1);

function earn(s, amount, x, y) {
  s.money += amount;
  s.totalEarned += amount;
  s.buckets[s.bucketSec % 60] += amount;
  s.floats.push({ x, y, amount, t: 0 });
}

export function incomePerMin(s) {
  let sum = 0;
  for (const b of s.buckets) sum += b;
  return sum * 60 / clamp(s.time, 5, 60);
}

export function offlineEarnings(s, seconds) {
  return Math.floor(Math.min(seconds, TUNE.offlineCap) * s.rate * TUNE.offlineRate);
}

// ---------- player actions (each returns true when it happened) ----------

function spend(s, cost) {
  if (s.money < cost) return false;
  s.money -= cost;
  return true;
}

// Send everyone heading to (or being served at) a station back to "choose again".
function release(s, st) {
  for (const p of s.pax)
    if (p.state !== 'board' && p.targetId === st.id) { p.state = 'idle'; p.targetId = null; }
  if (st.cur && st.type === 'gate') {
    const sd = standForGate(s, st);
    if (sd) sd.reserved--;
  }
  st.cur = null;
}

export function setAds(s, share) {
  s.ads = clamp(share, 0, 1);
}

// A drop-off zone: a bay off the road where cars let passengers out. It goes
// anywhere along the bottom row.
export function buildDoor(s, c, r) {
  if (!inGrid(c, r) || r !== ROWS - 1 || isEntrance(s, c, r) || stationAt(s, c, r) || standAt(s, c, r)) return false;
  if (!spend(s, buyCost(s, 'door'))) return false;
  s.doors.push(idx(c, r));
  s.tiles[idx(c, r)] = 1;
  s.ver++;
  return true;
}

// Removing a drop-off zone leaves plain floor behind.
export function sellDoor(s, c, r) {
  if (!inGrid(c, r) || !isEntrance(s, c, r)) return false;
  s.money += sellValue(s, 'door');
  s.doors = s.doors.filter(i => i !== idx(c, r));
  s.ver++;
  return true;
}

export function layFloor(s, c, r) {
  if (!inGrid(c, r) || s.tiles[idx(c, r)] !== 0 || standAt(s, c, r)) return false;
  if (!spend(s, buyCost(s, 'hall'))) return false;
  s.tiles[idx(c, r)] = 1;
  s.ver++;
  return true;
}

// Lay a travelator heading `dir` (0 E, 1 S, 2 W, 3 N). Re-aiming one is free.
export function layBelt(s, c, r, dir) {
  if (!inGrid(c, r) || isEntrance(s, c, r) || stationAt(s, c, r) || standAt(s, c, r)) return false;
  const i = idx(c, r), t = s.tiles[i];
  if (t === dir + 2 || !unlocked(s, 'belt')) return false;
  if (t < 2) {
    const cost = buyCost(s, 'belt') + (t === 0 ? buyCost(s, 'hall') : 0);
    if (!spend(s, cost)) return false;
  }
  s.tiles[i] = dir + 2;
  s.ver++;
  return true;
}

// Bulldoze one layer: travelator -> floor -> empty lot.
export function erase(s, c, r) {
  if (!inGrid(c, r) || isEntrance(s, c, r) || stationAt(s, c, r)) return false;
  const i = idx(c, r), t = s.tiles[i];
  if (t === 0) return false;
  if (t > 1) { s.money += sellValue(s, 'belt'); s.tiles[i] = 1; }
  else { s.money += sellValue(s, 'hall'); s.tiles[i] = 0; }
  s.ver++;
  return true;
}

export function buildStation(s, type, c, r) {
  if (!unlocked(s, type) || !canPlaceStation(s, type, c, r) || !spend(s, buyCost(s, type))) return false;
  s.stations.push(initStation({ id: s.nextId++, type, c, r, level: 1, pin: null, broken: false }));
  s.ver++;
  return true;
}

export function buildStand(s, c, r, dir = 0, size = 1) {
  if (!sizeUnlocked(s, size) || !canBuildStand(s, c, r, dir, size) || !spend(s, standCost(s, size))) return false;
  let n = 1;                                           // lowest free flight number
  while (s.stands.some(sd => sd.n === n)) n++;
  s.stands.push(initStand({ id: s.nextId++, c, r, level: 1, n, dir, size }));
  s.ver++;
  return true;
}

export function moveStation(s, id, c, r) {
  const st = stationById(s, id);
  if (!st || (st.c === c && st.r === r) || !canPlaceStation(s, st.type, c, r, id)) return false;
  release(s, st);
  st.c = c;
  st.r = r;
  s.ver++;
  return true;
}

export function sellStation(s, id) {
  const st = stationById(s, id);
  if (!st) return false;
  s.money += sellValue(s, st.type);
  release(s, st);
  s.stations = s.stations.filter(x => x !== st);
  for (const o of s.stations) if (o.pin === id) o.pin = null;
  s.ver++;
  return true;
}

export function sellStand(s, id) {
  const sd = standById(s, id);
  if (!sd) return false;
  s.money += sellValue(s, 'stand');
  s.stands = s.stands.filter(x => x !== sd);
  for (const st of s.stations) if (st.type === 'gate' && !standForGate(s, st)) release(s, st);
  for (const p of s.pax) if (p.flight === id) p.flight = null;     // rebooked when they reach the gates
  s.ver++;
  return true;
}

export function upgradeStation(s, id) {
  const st = stationById(s, id);
  if (!st || !spend(s, upgradeCost(st.type, st.level))) return false;
  st.level++;
  s.ver++;            // seating and guards reach further
  return true;
}

export function repairStation(s, id) {
  const st = stationById(s, id);
  if (!st || !st.broken || !spend(s, repairCost(st))) return false;
  st.broken = false;
  return true;
}

export function upgradeStand(s, id) {
  const sd = standById(s, id);
  if (!sd || !spend(s, standUpgradeCost(sd))) return false;
  sd.level++;
  return true;
}

// Pin which security lane a ticket desk sends its passengers to (null = automatic).
export function setPin(s, id, targetId) {
  const st = stationById(s, id);
  if (!st || st.type !== 'ticket') return false;
  if (targetId != null) {
    const t = stationById(s, targetId);
    if (!t || STAGES.indexOf(t.type) !== STAGES.indexOf(st.type) + 1) return false;
  }
  st.pin = targetId;
  return true;
}

export function buyUpgrade(s, key) {
  if (globalMaxed(s, key) || !spend(s, globalCost(s, key))) return false;
  s.upg[key]++;
  return true;
}

// ---------- routing ----------

// Tile under a point, or -1 off the field.
function tileAt(s, x, y) {
  return x < 0 || x >= COLS || y < 0 || y >= ROWS ? -1 : idx(Math.floor(x), Math.floor(y));
}
const tileOf = p => idx(clamp(Math.floor(p.x), 0, COLS - 1), clamp(Math.floor(p.y), 0, ROWS - 1));

// How many passengers are already heading to each station of this stage.
function loads(s, stage) {
  const m = new Map();
  for (const o of s.pax)
    if (o.targetId != null && o.state !== 'board')
      m.set(o.targetId, (m.get(o.targetId) || 0) + 1);
  return m;
}

// Which flight a new passenger is booked on: the plane with the most room
// left compared to how many are already heading for it.
function pickFlight(s) {
  const booked = new Map();
  for (const p of s.pax) if (p.flight != null) booked.set(p.flight, (booked.get(p.flight) || 0) + 1);
  let best = null, bv = INF;
  for (const sd of s.stands) {
    const hasGate = s.stations.some(st => st.type === 'gate' && standForGate(s, st) === sd);
    const v = (booked.get(sd.id) || 0) / seats(sd) + (hasGate ? 0 : 1000);
    if (v < bv) { bv = v; best = sd; }
  }
  return best ? best.id : null;
}

// Books a passenger on a flight: the plane at the stand now, or the next one
// there if this one is about to leave.
function book(s, p) {
  const sd = standById(s, p.flight = pickFlight(s));
  p.trip = sd ? sd.trip + (sd.phase === 'boarding' && sd.left < TUNE.lastCall ? 1 : 0) : 0;
}

// Where does this passenger go for its current stage?
//   gate: the gate of the flight it is booked on, nothing else will do;
//   ticket desk and security:
//   1. the security lane pinned by the desk it just left, if there is one;
//   2. with Smart Signage: the option with the lowest walk + wait time;
//   3. otherwise the nearest option that is not swamped.
// A passenger keeps the desk it chose on arrival for as long as that desk exists.
function pick(s, p) {
  const type = STAGES[p.stage];
  const here = tileOf(p);
  if (type === 'gate') {
    if (!standById(s, p.flight)) book(s, p);
    const sd = standById(s, p.flight);
    const gate = sd && s.stations.find(st => st.type === 'gate' && standForGate(s, st) === sd);
    if (!gate) return null;
    const a = accessOf(gate);
    return distTo(s, here, idx(a.c, a.r)) < INF ? gate : null;
  }
  const cands = [];
  for (const st of s.stations) {
    if (st.type !== type || st.broken) continue;
    const a = accessOf(st);
    const dist = distTo(s, here, idx(a.c, a.r));
    if (dist < INF) cands.push({ st, dist });
  }
  if (!cands.length) return null;

  const from = p.lastId != null ? stationById(s, p.lastId) : null;
  if (from && from.pin != null) {
    const pinned = cands.find(x => x.st.id === from.pin);
    if (pinned) return pinned.st;
  }

  const load = loads(s, p.stage), speed = walkSpeed(s);
  let best = null, bestCost = INF, fallback = null, fallbackLoad = INF;
  for (const { st, dist } of cands) {
    const n = load.get(st.id) || 0;
    const limit = TUNE.queueLimit;
    if (n / limit < fallbackLoad) { fallbackLoad = n / limit; fallback = st; }
    let cost;
    if (s.upg.signage) cost = dist / speed + n * serviceTime(st);
    else if (n < limit) cost = dist;
    else continue;
    if (cost < bestCost) { bestCost = cost; best = st; }
  }
  return best || fallback;
}

// Detours on the way to the plane: what the passenger must want (a flag on
// it), from which stage on, and the anger of giving up on it.
const EXTRAS = {
  wc:   { flag: 'wc',      from: 0, anger: TUNE.wcAnger },
  food: { flag: 'hungry',  from: 1, anger: TUNE.foodAnger },
  shop: { flag: 'shopper', from: 2, anger: 0 },
};

// A passenger who wants a restroom, a meal (once checked in) or a browse
// (once through security) detours to the nearest one, if one is within reach
// and its line is not hopeless.
function pickExtra(s, p) {
  if (p.stage > 2 || !(p.wc || p.hungry || p.shopper)) return null;
  const here = tileOf(p), load = loads(s);
  let best = null, bd = INF;
  for (const st of s.stations) {
    const e = EXTRAS[st.type];
    if (!e || !p[e.flag] || p.stage < e.from || st.broken || (load.get(st.id) || 0) >= TUNE.foodLine) continue;
    const a = accessOf(st), d = distTo(s, here, idx(a.c, a.r));
    if (d < bd) { bd = d; best = st; }
  }
  return best;
}

function assign(s, p) {
  const t = pickExtra(s, p) || pick(s, p);
  p.stuck = 0;
  p.foodT = 0;
  if (t) { p.targetId = t.id; p.state = 'walk'; }
  else { p.targetId = null; p.state = 'idle'; }
}

// ---------- stations and planes ----------

function gateCanBoard(s, st) {
  const sd = standForGate(s, st);
  return sd && sd.phase === 'boarding' && sd.reserved < seats(sd) && sd.left > 0;
}

function judge(s, v) {
  s.score += (v - s.score) * TUNE.scoreBlend;
}

function updateStand(s, sd, dt) {
  // A plane boards for a fixed time and then leaves, full or not; a full one leaves early.
  if (sd.phase === 'boarding') {
    sd.left -= dt;
    const full = sd.boarded >= seats(sd);
    if (sd.boarded >= sd.reserved && (full || sd.left <= 0)) {
      const z = SIZES[sd.size], [x, y] = standPt(sd, z.w / 2, z.l / 2);
      if (sd.pay > 0) earn(s, sd.pay * (full ? TUNE.fullBonus : 1), x, y);
      if (sd.boarded > 0) s.flights++;
      // whoever was booked on this departure has missed it, and waits for the next
      for (const p of s.pax)
        if (p.flight === sd.id && p.state !== 'board' && p.trip <= sd.trip) {
          p.trip = sd.trip + 1;
          p.anger = Math.min(1, p.anger + TUNE.missAnger);
        }
      sd.trip++;
      sd.phase = 'departing';
      sd.t = TUNE.departT;
    }
    return;
  }
  sd.t -= dt;
  if (sd.t > 0) return;
  if (sd.phase === 'arriving') {
    sd.phase = 'boarding';
    sd.reserved = sd.boarded = 0;
    sd.pay = 0;
    sd.left = SIZES[sd.size].time;
  } else if (sd.phase === 'departing') {
    sd.phase = 'away';
    sd.t = TUNE.turnT;
  } else {
    sd.phase = 'arriving';
    sd.t = TUNE.arriveT;
  }
}

export const GATE_LANE = 0.34;   // x offset of the walk-through lane inside a gate tile
const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);

// Position of the passenger being served, q = 0..1 through the service.
function pose(st, p, q) {
  if (st.type !== 'security' && st.type !== 'gate') {  // step up to the counter
    p.x = lerp(p.sx, st.c + 0.5, q * 3);
    p.y = lerp(p.sy, st.r + 1.12, q * 3);
  } else {                                          // walk through the lane
    const lane = st.c + (st.type === 'gate' ? GATE_LANE : 0.5);
    const y0 = st.r + (st.type === 'gate' ? 1 : 2), y1 = st.r + (st.type === 'gate' ? 0.2 : -0.35);
    const a = st.type === 'gate' ? 0.4 : 0.2;
    if (q < a) { p.x = lerp(p.sx, lane, q / a); p.y = lerp(p.sy, y0, q / a); }
    else { p.x = lane; p.y = lerp(y0, y1, (q - a) / (1 - a)); }
  }
}

function updateStation(s, st, dt) {
  if (isPassive(st.type)) {
    // maintenance repairs the nearest smashed station, one at a time, for free
    const hit = st.type === 'fixer' && s.stations.filter(o => o.broken)
      .sort((a, b) => Math.hypot(a.c - st.c, a.r - st.r) - Math.hypot(b.c - st.c, b.r - st.r))[0];
    if (!hit) { st.t = 0; return; }
    st.dur = serviceTime(st);
    if ((st.t += dt) < st.dur) return;
    st.t = 0;
    hit.broken = false;
    s.floats.push({ x: hit.c + 0.5, y: hit.r, text: 'Fixed', good: true, t: 0 });
    return;
  }
  const p = st.cur;
  if (p) {
    st.t -= dt;
    pose(st, p, 1 - st.t / st.dur);
    if (st.t > 0) return;
    st.cur = null;
    p.lastId = st.id;
    p.vx = p.vy = 0;
    const pay = KINDS[p.kind].pay;
    if (st.type === 'ticket') earn(s, fare(s, st) * pay, st.c + 0.5, st.r + 0.1);
    if (EXTRAS[st.type]) {
      p[EXTRAS[st.type].flag] = false;
      if (st.type === 'food') {                     // a meal: money now, a happier passenger later
        earn(s, mealPrice(s, st) * pay, st.c + 0.5, st.r + 0.1);
        p.fed = true;
        p.anger = Math.max(0, p.anger - TUNE.mealCalm);
      } else if (st.type === 'shop') earn(s, shopPrice(s, st) * pay, st.c + 0.5, st.r + 0.1);
      else p.anger = Math.max(0, p.anger - TUNE.wcCalm);
      assign(s, p);
    } else if (st.type === 'gate') {
      p.stage = 3;
      p.state = 'board';
      p.targetId = standForGate(s, st).id;
    } else {
      p.stage++;
      assign(s, p);
    }
    return;
  }
  if (st.broken || !stationOk(s, st) || (st.type === 'gate' && !gateCanBoard(s, st))) return;

  // Serve whoever is waiting closest to the front.
  const a = accessOf(st), ax = a.c + 0.5, ay = a.r + 0.5;
  let best = null, bd = TUNE.reach * TUNE.reach;
  for (let r = a.r - 1; r <= a.r + 1; r++)
    for (let c = a.c - 1; c <= a.c + 1; c++) {
      if (!inGrid(c, r)) continue;
      for (const o of s.cells[idx(c, r)]) {
        if (o.state !== 'walk' || o.targetId !== st.id) continue;
        const d = (o.x - ax) ** 2 + (o.y - ay) ** 2;
        if (d < bd) { bd = d; best = o; }
      }
    }
  if (!best) return;
  st.cur = best;
  best.state = 'serve';
  best.sx = best.x;
  best.sy = best.y;
  st.t = st.dur = serviceTime(st);
  if (st.type === 'gate') standForGate(s, st).reserved++;
}

// ---------- crowd movement ----------

function moveToward(p, x, y, d) {
  const dx = x - p.x, dy = y - p.y, len = Math.hypot(dx, dy);
  if (len <= d) { p.x = x; p.y = y; return true; }
  p.x += dx / len * d;
  p.y += dy / len * d;
  return false;
}

// Next tile on the way to `dest`, with queue manners: prefer a step that is
// not full; if the only way on is full of people waiting for the same thing,
// stand behind them (sets p.hold); otherwise squeeze in.
function chooseStep(s, p, from, dest) {
  const k = cache(s), f = getField(s, dest);
  const c = from % COLS, r = (from - c) / COLS, onFloor = k.walk[from] === 1;
  let best = -1, bv = INF, open = -1, ov = INF;
  for (let d = 0; d < 4; d++) {
    const nc = c + DX[d], nr = r + DY[d];
    if (!inGrid(nc, nr)) continue;
    const ni = idx(nc, nr);
    if (!k.walk[ni]) continue;
    const v = f[ni] + (onFloor ? stepCost(s, from, ni, d) : 1);
    if (v >= INF) continue;
    if (v < bv) { bv = v; best = ni; }
    if (v < ov && s.cells[ni].length < TUNE.tileCap && (!onFloor || f[ni] < f[from])) { ov = v; open = ni; }
  }
  p.hold = false;
  if (open >= 0) return open;
  if (best >= 0)
    p.hold = s.cells[best].some(o => o.targetId === p.targetId && o.stage === p.stage);
  return best;
}

function updateWalker(s, p, dt) {
  const k = cache(s);
  const ti = tileOf(p), c = ti % COLS, r = (ti - c) / COLS;
  const onFloor = k.walk[ti] === 1;
  const sharing = s.cells[ti].length;
  const over = sharing - TUNE.tileCap;          // how many more than fit

  const kind = KINDS[p.kind], speed = walkSpeed(s) * kind.speed;

  // 0. a passenger only has so much patience for a detour
  if (p.state === 'walk') {
    const t = stationById(s, p.targetId), e = t && EXTRAS[t.type];
    if (e && (p.foodT += dt) > TUNE.foodPatience) {
      p[e.flag] = false;
      p.anger = Math.min(1, p.anger + e.anger);
      assign(s, p);
    }
  }

  // 1. where it wants to go
  let ax = 0, ay = 0;
  p.hold = false;
  if (p.state === 'walk') {
    const st = stationById(s, p.targetId);
    if (!st) p.state = 'idle';
    else {
      const a = accessOf(st), dest = idx(a.c, a.r);
      let tx, ty;
      if (ti === dest) { tx = a.c + 0.5; ty = a.r + 0.5; }
      else {
        const next = chooseStep(s, p, ti, dest);
        if (next >= 0) {
          tx = next % COLS + 0.5 + p.jx;
          ty = Math.floor(next / COLS) + 0.5 + p.jy;
        }
      }
      if (tx == null) {
        p.stuck += dt;
        if (p.stuck > 2) { if (onFloor) assign(s, p); else p.done = true; }
      } else {
        p.stuck = 0;
        const dx = tx - p.x, dy = ty - p.y, len = Math.hypot(dx, dy);
        if (!p.hold && len > 0.06) { ax = dx / len; ay = dy / len; }
      }
    }
  }

  // 2. the people around it push it apart
  let px = 0, py = 0;
  const sr = TUNE.sepR;
  for (let rr = r - 1; rr <= r + 1; rr++)
    for (let cc = c - 1; cc <= c + 1; cc++) {
      if (!inGrid(cc, rr)) continue;
      for (const o of s.cells[idx(cc, rr)]) {
        if (o === p || o.state === 'serve') continue;
        const dx = p.x - o.x, dy = p.y - o.y, d2 = dx * dx + dy * dy;
        if (d2 >= sr * sr) continue;
        if (p.anger >= TUNE.fightAnger && o.anger >= TUNE.fightAnger && o.state !== 'fight' && !k.guard[ti] &&
            Math.random() < TUNE.fightChance * dt) { startFight(s, p, o); return; }
        const d = Math.sqrt(d2);
        const w = (sr - d) / sr;
        if (d > 0.001) { px += dx / d * w; py += dy / d * w; }
        else { px += p.jx * 3 * w; py += p.jy * 3 * w; }
      }
    }

  // 3. a shared tile is a little slower; an over-full one is a crawl, and infuriating
  // (one too many is tight, three too many is a standstill)
  const slow = over > 0 ? Math.max(TUNE.jamSpeed, 0.45 - 0.165 * (over - 1))
    : Math.max(0.55, 1 - TUNE.crowdSlow * (sharing - 1));
  if (over > 0) p.anger = Math.min(1, p.anger + dt / TUNE.angerTime * Math.min(1, over / 3));

  // 4. velocity: own walking + push + travelator
  let vx = ax * speed * slow + px * TUNE.push;
  let vy = ay * speed * slow + py * TUNE.push;
  const belt = s.tiles[ti];
  if (onFloor && belt > 1) { vx += DX[belt - 2] * TUNE.beltSpeed; vy += DY[belt - 2] * TUNE.beltSpeed; }
  const blend = Math.min(1, dt * 12);
  p.vx += (vx - p.vx) * blend;
  p.vy += (vy - p.vy) * blend;

  // 5. move, sliding along walls
  const ok = (x, y) => { const i = tileAt(s, x, y); return i === ti || !onFloor || (i >= 0 && k.walk[i] === 1); };
  const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
  if (ok(nx, p.y)) p.x = nx; else p.vx = 0;
  if (ok(p.x, ny)) p.y = ny; else p.vy = 0;
  const v = Math.hypot(p.vx, p.vy);
  p.step += v * dt;

  // 6. statistics: time held up, and where
  if (ti !== p.tile) { p.tile = ti; s.heat.traffic[ti]++; }
  if (v < TUNE.heldUp * speed) {
    p.waited += dt;
    s.heat.wait[ti] += dt;
    // queueing wears on people too, unless they are at their gate with somewhere to sit
    if (!(p.stage === 2 && k.seat[ti]))
      p.anger = Math.min(1, p.anger + dt / TUNE.waitAnger * kind.temper * (p.wc ? TUNE.wcTemper : 1));
  }

  // 7. enough is enough: storm out, and the company pays for it
  if (p.anger >= 1) stormOut(s, p);
}

// A passenger leaves in a rage: refund, compensation and bad press.
function stormOut(s, p) {
  const cost = rageCost(s, p);
  judge(s, 0);
  s.money -= cost;
  s.buckets[s.bucketSec % 60] -= cost;
  s.floats.push({ x: p.x, y: p.y - 0.6, amount: -cost, t: 0 });
  s.lost++;
  s.rageT = s.time;
  p.done = true;
}

// Two furious passengers come to blows. The brawl wrecks the nearest station
// (out of service until repaired) or, failing that, a nearby travelator.
function startFight(s, a, b) {
  for (const p of [a, b]) { p.state = 'fight'; p.fightT = TUNE.fightTime; p.targetId = null; p.vx = p.vy = 0; }
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  let hit = null, bd = TUNE.fightRange;
  for (const st of s.stations) {
    if (st.broken || isPassive(st.type)) continue;
    const d = Math.hypot(st.c + 0.5 - x, st.r + (st.type === 'security' ? 1 : 0.5) - y);
    if (d < bd) { bd = d; hit = st; }
  }
  if (hit) {
    release(s, hit);
    hit.broken = true;
    s.fightT = s.time;
    s.floats.push({ x: hit.c + 0.5, y: hit.r, text: 'SMASH!', t: 0 });
    return;
  }
  let belt = -1;
  bd = TUNE.fightRange;
  for (let i = 0; i < N; i++) {
    if (s.tiles[i] < 2) continue;
    const d = Math.hypot(i % COLS + 0.5 - x, Math.floor(i / COLS) + 0.5 - y);
    if (d < bd) { bd = d; belt = i; }
  }
  if (belt >= 0) {
    s.tiles[belt] = 1;
    s.ver++;
    s.floats.push({ x: belt % COLS + 0.5, y: Math.floor(belt / COLS), text: 'SMASH!', t: 0 });
  }
}

function spawn(s, door) {
  let kind = 'eco', x = Math.random();
  for (const k in KINDS) if ((x -= KINDS[k].share) < 0) { kind = k; break; }
  const K = KINDS[kind];
  const p = {
    kind,
    x: door % COLS + 0.2 + Math.random() * 0.6,
    y: Math.floor(door / COLS) + 0.2 + Math.random() * 0.6,
    vx: 0, vy: 0, step: Math.random() * 4,
    stage: 0, state: 'idle', targetId: null, lastId: null,
    flight: null, trip: 0, anger: 0, hold: false,
    hungry: Math.random() < K.hungry, fed: false, foodT: 0,
    shopper: Math.random() < K.shop, wc: unlocked(s, 'wc') && Math.random() < TUNE.wcNeed,
    born: s.time, waited: 0, tile: -1, stuck: 0, done: false, sx: 0, sy: 0,
    jx: (Math.random() - 0.5) * 0.6, jy: (Math.random() - 0.5) * 0.6,
    look: Math.floor(Math.random() * 4096),   // picks shirt, hair and skin colours
  };
  book(s, p);
  s.pax.push(p);
  assign(s, p);
}

export function update(s, dt) {
  s.time += dt;
  const sec = Math.floor(s.time);
  while (s.bucketSec < sec) { s.bucketSec++; s.buckets[s.bucketSec % 60] = 0; }

  // who is standing where
  for (const cell of s.cells) cell.length = 0;
  for (const p of s.pax)
    if (p.state !== 'board') s.cells[tileOf(p)].push(p);     // someone at a counter takes up room too
  const smooth = Math.min(1, dt / 1.5), fade = Math.exp(-dt / 60);
  for (let i = 0; i < N; i++) {
    s.heat.crowd[i] += (s.cells[i].length - s.heat.crowd[i]) * smooth;
    s.heat.wait[i] *= fade;
    s.heat.traffic[i] *= fade;
  }

  // arrivals: spawnT counts down one passenger at a time at the dialled rate
  const rate = arrivalsPerMin(s) / 60;
  // cars only come to a drop-off zone that leads to a working ticket desk
  const desks = s.stations.filter(st => st.type === 'ticket' && !st.broken)
    .map(st => { const a = accessOf(st); return idx(a.c, a.r); });
  const linked = rate > 0 ? s.doors.filter(i => desks.some(d => distTo(s, i, d) < INF)) : [];
  if (linked.length) {
    s.spawnT -= dt * rate;
    for (let n = 0; s.spawnT <= 0 && n < 6; n++) {
      s.spawnT += 1;
      const open = linked.filter(i => s.cells[i].length < TUNE.tileCap);
      s.crowded = !open.length || s.pax.length >= TUNE.paxCap;
      if (!s.crowded) spawn(s, open[Math.floor(Math.random() * open.length)]);
    }
    if (s.spawnT < -3) s.spawnT = 0;
  } else s.crowded = false;

  s.retryT -= dt;
  const retry = s.retryT <= 0;
  if (retry) s.retryT = 0.7;

  for (const sd of s.stands) updateStand(s, sd, dt);
  for (const st of s.stations) updateStation(s, st, dt);

  let anyDone = false;
  for (const p of s.pax) {
    if (p.state === 'idle' && retry) assign(s, p);
    if (p.state === 'walk' || p.state === 'idle') updateWalker(s, p, dt);
    else if (p.state === 'fight') { if ((p.fightT -= dt) <= 0) stormOut(s, p); }
    else if (p.state === 'board') {
      const sd = standById(s, p.targetId);
      if (!sd) p.done = true;                         // the stand was sold
      else if (moveToward(p, ...standPt(sd, SIZES[sd.size].w / 2 - 0.5 + GATE_LANE, SIZES[sd.size].l - 1.1), walkSpeed(s) * dt)) {
        sd.boarded++;
        s.boarded++;
        sd.pay += boardPay(s, sd) * moodPay(s, p) * KINDS[p.kind].pay;
        judge(s, moodT(s, p));
        p.done = true;
      }
      p.step += walkSpeed(s) * dt;
    }
    anyDone = anyDone || p.done;
  }
  if (anyDone) s.pax = s.pax.filter(p => !p.done);

  // goals, one at a time
  const goal = GOALS[s.goal];
  if (goal && goalValue(s, goal) >= goal.need) { s.goal++; s.money += goal.reward; }

  for (const f of s.floats) f.t += dt;
  if (s.floats.length && s.floats[0].t >= 1) s.floats = s.floats.filter(f => f.t < 1);
}
