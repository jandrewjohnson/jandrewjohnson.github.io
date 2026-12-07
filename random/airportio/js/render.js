// Draws the world. All drawing is in "art units" (16 to a tile, origin at the
// top-left of the field); the camera decides which part of it shows in the
// space between the top and bottom interface. Only what is in view is drawn.
// The road runs along the bottom of the field and on past both ends of it.
import { TILE, COLS, ROWS, ART_W, ART_H, ROAD_H, SIZES, TYPES, STAGES, OVERLAYS, FLIGHT_COLORS, NO_FLIGHT_COLOR, TUNE } from './config.js';
import * as sim from './sim.js';
import { view } from './state.js';
import { fmt } from './format.js';
import * as spr from './sprites.js';

const P = spr.PAL;
const bg = document.createElement('canvas');   // the static layers, redrawn when the layout or the camera changes
let bgKey = '';
export const MAX_ZOOM = 3.5;                   // screen pixels per art unit when fully zoomed in

const X = c => c * TILE;
const Y = r => r * TILE;
const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const hash = (a, b) => ((a * 73856093) ^ (b * 19349663)) >>> 0;
const flightColor = sd => FLIGHT_COLORS[(sd.n - 1) % FLIGHT_COLORS.length];
const WORLD_H = ART_H + ROAD_H;
// Stand art is drawn in the stand's own frame: the pad is w tiles across and
// l tiles long with the nose at the bottom, turned to face the way it parks.
function standFrame(g, sd) {
  const z = SIZES[sd.size];
  if (sd.dir === 0) g.translate(X(sd.c), Y(sd.r));
  else if (sd.dir === 1) { g.translate(X(sd.c), Y(sd.r) + z.w * TILE); g.rotate(-Math.PI / 2); }
  else { g.translate(X(sd.c) + z.l * TILE, Y(sd.r)); g.rotate(Math.PI / 2); }
}
// Middle of the parked plane, in art units down the pad (17 are left for the jet bridge).
const planeY = z => z.l * TILE - 17 - 1.2 * z.art;
const SHADOW = [[1, 1], [-1, 1], [1, -1]];     // down-right on screen, in each stand frame

// `cam` is {zoom, x, y}: zoom is screen pixels per art unit, (x, y) the art
// point at the centre of the view. It is clamped here: zooming out stops when
// the whole field and its road show, and the view never leaves them.
export function computeLayout(W, H, top, bottom, cam) {
  const vh = H - top - bottom;
  const scale = cam.zoom = Math.max(Math.min(W / ART_W, vh / WORLD_H), Math.min(MAX_ZOOM, cam.zoom));
  const hw = W / 2 / scale, hh = vh / 2 / scale;
  cam.x = hw >= ART_W / 2 ? ART_W / 2 : Math.max(hw, Math.min(ART_W - hw, cam.x));
  cam.y = hh >= WORLD_H / 2 ? WORLD_H - hh : Math.max(hh, Math.min(WORLD_H - hh, cam.y));
  return { scale, ox: W / 2 - cam.x * scale, oy: top + vh / 2 - cam.y * scale, top, vh };
}

// Screen point -> tile coordinates (fractional).
export function toTile(L, px, py) {
  return [(px - L.ox) / L.scale / TILE, (py - L.oy) / L.scale / TILE];
}

// Calls fn(c, r) for every tile in view.
function eachTile(vis, fn) {
  for (let r = vis.r0; r <= vis.r1; r++)
    for (let c = vis.c0; c <= vis.c1; c++) fn(c, r);
}

function drawBackground(g, s, vis, detail) {
  const x0 = X(vis.x0) - TILE, w = X(vis.x1 - vis.x0) + 2 * TILE;
  R(g, x0, Y(vis.y0) - TILE, w, Y(vis.y1 - vis.y0) + 2 * TILE, P.grassDark);   // land beyond the field
  R(g, 0, 0, ART_W, ART_H, P.grass);
  R(g, x0, ART_H, w, ROAD_H, P.road);                                          // the road, on past both ends
  R(g, x0, ART_H, w, 2.6, P.walk);
  R(g, x0, ART_H + 2.6, w, 0.6, P.walkDark);
  for (let x = Math.floor(x0 / 12) * 12; x < x0 + w; x += 12) R(g, x, ART_H + 16.2, 6, 0.8, P.roadLine);
  if (detail) eachTile(vis, (c, r) => {
    const h = hash(c, r);
    spr.RR(g, X(c) + h % 12, Y(r) + (h >> 5) % 13, 2.6, 1, 0.5, P.grassDark);
    spr.RR(g, X(c) + (h >> 9) % 13, Y(r) + (h >> 13) % 14, 1.6, 0.8, 0.4, P.grassLight);
    g.fillStyle = 'rgba(40,90,40,0.25)';                                         // plot corner marks
    g.beginPath(); g.arc(X(c), Y(r), 0.6, 0, 7); g.fill();
  });

  // plane stands: a concrete pad with a lead-in line and a jet bridge to the gate tile beyond the nose
  for (const sd of s.stands) {
    const z = SIZES[sd.size], PAD_W = z.w * TILE, PAD_H = z.l * TILE, x = 0, y = 0, cx = PAD_W / 2;
    g.save();
    standFrame(g, sd);
    spr.RR(g, x, y, PAD_W, PAD_H, 3, P.apron);
    if (detail) for (let i = 0; i < 14; i++) {
      const h = hash(sd.id, i);
      g.fillStyle = i % 2 ? P.apronDark : P.apronLight;
      g.beginPath(); g.arc(x + 2 + h % (PAD_W - 4), y + 2 + (h >> 9) % (PAD_H - 4), 0.5, 0, 7); g.fill();
    }
    R(g, cx - 0.4, y + 3, 0.8, PAD_H - 21, P.yellow);
    R(g, cx - 5, y + PAD_H - 19, 10, 0.8, P.yellow);
    spr.RR(g, cx - 6, y + PAD_H - 18, 7, 18, 1.2, P.ink);                        // jet bridge
    spr.RR(g, cx - 5.2, y + PAD_H - 17.2, 5.4, 17.2, 0.8, P.steel);
    R(g, cx - 4.8, y + PAD_H - 17, 1, 17, P.steelLight);
    g.restore();
  }

  // building: walls first, then floors, then what stands on them
  const indoors = (c, r) => sim.isIndoors(s, c, r);
  eachTile(vis, (c, r) => {
    if (indoors(c, r))
      spr.drawWalls(g, X(c), Y(r), !indoors(c, r - 1), !indoors(c + 1, r), !indoors(c, r + 1), !indoors(c - 1, r));
  });
  eachTile(vis, (c, r) => { if (indoors(c, r)) spr.drawFloor(g, X(c), Y(r), (c + r) % 2); });
  for (const i of s.doors) spr.drawDropoff(g, X(i % COLS), Y(Math.floor(i / COLS)), CARS[hash(i, 3) % CARS.length]);
  for (const st of s.stations) {
    const x = X(st.c), y = Y(st.r);
    if (st.type === 'ticket') spr.drawTicket(g, x, y);
    else if (st.type === 'security') spr.drawSecurity(g, x, y);
    else if (st.type === 'food') spr.drawFood(g, x, y);
    else if (st.type === 'wc') spr.drawWc(g, x, y);
    else if (st.type === 'shop') spr.drawShop(g, x, y);
    else if (st.type === 'seat') spr.drawSeat(g, x, y);
    else if (st.type === 'guard') spr.drawGuard(g, x, y);
    else if (st.type === 'fixer') spr.drawFixer(g, x, y);
    else {
      const sd = sim.standForGate(s, st);
      spr.drawGate(g, x, y, sd ? String(sd.n) : '', sd ? flightColor(sd) : NO_FLIGHT_COLOR);
    }
  }
}

function drawBelts(g, s, now) {
  const phase = (now / 500) % 1;
  for (let i = 0; i < s.tiles.length; i++)
    if (s.tiles[i] > 1 && !sim.stationAt(s, i % COLS, Math.floor(i / COLS)))
      spr.drawBelt(g, X(i % COLS), Y(Math.floor(i / COLS)), s.tiles[i] - 2, phase);
}

function outline(g, x, y, w, h, color, dash) {
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.setLineDash(dash ? [3, 2] : []);
  g.strokeRect(x, y, w, h);
  g.setLineDash([]);
}

// Where the current tool can be used.
function drawHints(g, s, vis) {
  const moving = view.mode === 'move' ? sim.stationById(s, view.sel.id) : null;
  const type = moving ? moving.type : view.tool;
  const green = (c, r) => spr.RR(g, X(c) + 1, Y(r) + 1, TILE - 2, TILE - 2, 2.5, 'rgba(50,220,110,0.45)');
  if (type === 'gate') {                                  // the tile beyond each plane's nose
    for (const sd of s.stands) {
      const t = sim.gateTile(sd);
      if (sim.canPlaceStation(s, 'gate', t.c, t.r, moving ? moving.id : null)) green(t.c, t.r);
    }
  } else if (type === 'door') {                           // anywhere along the road
    for (let c = vis.c0; c <= vis.c1; c++)
      if (!sim.isEntrance(s, c, ROWS - 1) && !sim.stationAt(s, c, ROWS - 1) && !sim.standAt(s, c, ROWS - 1)) green(c, ROWS - 1);
  } else if (type && TYPES[type] && !['hall', 'belt', 'stand'].includes(type)) {
    const front = type === 'security' ? 2 : 1;
    eachTile(vis, (c, r) => {
      if (sim.canPlaceStation(s, type, c, r, moving ? moving.id : null) &&
          (sim.isIndoors(s, c, r) || sim.isIndoors(s, c, r + front))) green(c, r);
    });
  }
}

// Parked planes (flying = false) sit under the crowd; arriving and departing
// ones (flying = true) are drawn last, over everything.
// A plane flies in tail-first along its own line (from the top, the left or the
// right) and leaves the same way.
function drawPlanes(g, s, flying) {
  for (const sd of s.stands) {
    if (sd.phase === 'away' || (sd.phase !== 'boarding') !== flying) continue;
    let q = 0;                                             // 0 = parked, 1 = gone
    if (sd.phase === 'arriving') q = sd.t / TUNE.arriveT;
    if (sd.phase === 'departing') q = 1 - sd.t / TUNE.departT;
    const z = SIZES[sd.size], cx = z.w * TILE / 2, cy = planeY(z) - q * q * 170;
    const sh = (2.5 + q * 6) * z.art / 24, [sx, sy] = SHADOW[sd.dir];
    g.save();
    standFrame(g, sd);
    g.globalAlpha = 1 - q * q * q;
    spr.drawPlane(g, cx + sx * sh, cy + sy * sh, 'rgba(20,30,50,0.2)', z.art);
    spr.drawPlane(g, cx, cy, null, z.art, flightColor(sd));
    g.restore();
    if (sd.phase === 'boarding') {
      const [lx, ly] = sim.standPt(sd, z.w / 2, planeY(z) / TILE);
      spr.drawLabel(g, `${sd.boarded}/${sim.seats(sd)}`, X(lx), Y(ly) - 3.5, P.white, 5.5);
      spr.drawLabel(g, `${Math.max(0, Math.ceil(sd.left))}s`, X(lx), Y(ly) + 3, sd.left < 10 ? P.red : P.yellow, 4.6);
    }
  }
  const sd = !flying && view.sel && view.sel.kind === 'stand' ? sim.standById(s, view.sel.id) : null;
  if (sd) {
    const q = sim.standRect(sd);
    outline(g, X(q.c) - 1, Y(q.r) - 1, q.w * TILE + 2, q.h * TILE + 2, P.select, true);
  }
}

// Traffic on the road: two lanes of cars, the same pattern repeating for ever.
const CARS = ['#facc15', '#ef4444', '#f8fafc', '#38bdf8', '#34d399', '#a78bfa', '#fb923c'];
function drawCars(g, vis, now) {
  const span = 900, x0 = X(vis.x0) - 20, x1 = X(vis.x1) + 20;
  for (let lane = 0; lane < 2; lane++)
    for (let i = 0; i < CARS.length; i++) {
      const h = hash(i + 1, lane + 7);
      let x = (h % span + now * (0.05 + (h >> 11) % 3 * 0.006)) % span;
      if (lane) x = span - x;                                 // the far lane drives the other way
      for (x += Math.floor((x0 - x) / span + 1) * span; x < x1; x += span) {
        g.save();
        g.translate(x, ART_H + (lane ? 19.5 : 6));
        if (lane) g.scale(-1, 1);
        spr.drawCar(g, -7.5, 0, CARS[(i + lane * 3) % CARS.length]);
        g.restore();
      }
    }
}

function strokeTiles(g, s, tiles, color, width, dash) {
  if (tiles.length < 2) return;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.setLineDash(dash || []);
  g.beginPath();
  tiles.forEach((t, i) => {
    const x = X(t % COLS) + 8, y = Y(Math.floor(t / COLS)) + 8;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  });
  g.stroke();
  g.setLineDash([]);
}

// Pinned routes: an orange line along the walking path.
function drawRoutes(g, s) {
  for (const st of s.stations) {
    const t = st.pin != null && sim.stationById(s, st.pin);
    if (!t) continue;
    const from = st.type === 'security' ? sim.exitOf(st) : sim.accessOf(st), to = sim.accessOf(t);
    const tiles = sim.pathTiles(s, sim.idx(from.c, from.r), sim.idx(to.c, to.r));
    strokeTiles(g, s, tiles, '#fff', 3.4);
    strokeTiles(g, s, tiles, P.select, 2);
    const end = tiles[tiles.length - 1];
    g.fillStyle = P.select;
    g.beginPath(); g.arc(X(end % COLS) + 8, Y(Math.floor(end / COLS)) + 8, 3, 0, 7); g.fill();
  }
}

// Tiles holding more people than fit pulse red.
function drawJams(g, s, vis, now) {
  eachTile(vis, (c, r) => {
    const over = s.cells[sim.idx(c, r)].length - TUNE.tileCap;
    if (over <= 0 || !sim.isWalkable(s, c, r)) return;
    g.fillStyle = `rgba(239,68,68,${Math.min(3, over) * (0.14 + 0.05 * Math.sin(now / 140))})`;
    g.fillRect(X(c), Y(r), TILE, TILE);
  });
}

function drawPeople(g, s, now, vis) {
  const colors = new Map(s.stands.map(sd => [sd.id, flightColor(sd)]));
  for (const p of s.pax)
  {
    if (p.x < vis.x0 || p.x > vis.x1 || p.y < vis.y0 || p.y > vis.y1) continue;
    if (p.state === 'fight') {                                 // a scuffle in a cloud of dust
      const j = Math.sin(now / 40 + p.look * 7) * 1.4;
      spr.drawPax(g, X(p.x) + j, Y(p.y) + 2, colors.get(p.flight) || NO_FLIGHT_COLOR, p.look, (now / 120) % 1, false, 1, now);
      for (let i = 0; i < 4; i++) {
        const a = now / 160 + i * 1.6 + p.look;
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.75)' : 'rgba(203,213,225,0.75)';
        g.beginPath(); g.arc(X(p.x) + Math.cos(a) * 4.5, Y(p.y) - 1 + Math.sin(a * 1.3) * 3.5, 2.4, 0, 7); g.fill();
      }
      spr.drawLabel(g, '✶', X(p.x) + Math.cos(now / 90) * 5, Y(p.y) - 7 + Math.sin(now / 70) * 2, P.yellow, 5);
      continue;
    }
    spr.drawPax(g, X(p.x), Y(p.y) + 2, colors.get(p.flight) || NO_FLIGHT_COLOR, p.look, (p.step * 1.6) % 1, p.stage === 0, p.anger, now, p.kind);
    if (p.stage < 3 && (p.wc || (p.hungry && p.stage > 0))) {  // needs a restroom (blue) or wants a meal
      g.fillStyle = p.wc ? '#22d3ee' : '#f5c26b';
      g.beginPath(); g.arc(X(p.x) + 2.6, Y(p.y) - 5.6, 1, 0, 7); g.fill();
    }
  }
}

// The tapped passenger: a ring around them and a dashed line to where they are headed.
function drawSelectedPax(g, s, now) {
  const p = view.sel && view.sel.kind === 'pax' ? view.sel.p : null;
  if (!p || p.done) return;
  const st = p.stage < 3 && p.targetId != null ? sim.stationById(s, p.targetId) : null;
  if (st && p.state === 'walk') {
    const a = sim.accessOf(st);
    const tiles = sim.pathTiles(s, sim.idx(Math.floor(p.x), Math.floor(p.y)), sim.idx(a.c, a.r));
    strokeTiles(g, s, tiles, P.select, 1.2, [2.5, 2.5]);
  }
  g.strokeStyle = P.select;
  g.lineWidth = 1.2;
  g.beginPath(); g.arc(X(p.x), Y(p.y) - 1.4, 5.5 + Math.sin(now / 180) * 0.7, 0, 7); g.stroke();
}

function drawStationOverlays(g, s, now) {
  const blink = Math.floor(now / 300) % 2 === 0;
  const src = view.mode === 'pin' && view.sel ? sim.stationById(s, view.sel.id) : null;
  const wanted = src ? STAGES[STAGES.indexOf(src.type) + 1] : null;
  for (const st of s.stations) {
    const x = X(st.c), y = Y(st.r), h = st.type === 'security' ? 2 * TILE : TILE;
    if (st.type === 'security') spr.drawSecurityOver(g, x, y, !!st.cur);
    if (st.broken) {                                           // smashed in a fight
      g.fillStyle = 'rgba(20,24,38,0.6)';
      g.fillRect(x, y, TILE, h);
      for (let i = 0; i < 3; i++) {
        const q = (now / 1400 + i / 3) % 1;
        g.fillStyle = `rgba(90,96,110,${0.6 * (1 - q)})`;
        g.beginPath(); g.arc(x + 5 + i * 3 + Math.sin(q * 6 + i) * 1.5, y + 6 - q * 12, 1.6 + q * 2.4, 0, 7); g.fill();
      }
      g.fillStyle = P.red;
      g.beginPath(); g.arc(x + 8, y + h / 2, 4.2, 0, 7); g.fill();
      spr.drawLabel(g, '✖', x + 8, y + h / 2 + 0.3, P.white, 5.5);
    }
    const busy = st.type === 'fixer' ? st.t > 0 : st.cur && st.type !== 'security' && st.type !== 'gate';
    if (busy) {
      const q = st.type === 'fixer' ? st.t / st.dur : 1 - st.t / st.dur;
      spr.RR(g, x + 2, y + 14.4, 12, 1.4, 0.7, P.ink);
      spr.RR(g, x + 2, y + 14.4, Math.max(1.4, 12 * q), 1.4, 0.7, P.yellow);
    }
    for (let i = 1; i < Math.min(st.level, 8); i++) {
      g.fillStyle = P.yellow;
      g.beginPath(); g.arc(x + 1.6 + (i - 1) * 1.9, y + h - 1.4, 0.7, 0, 7); g.fill();
    }
    if (!sim.stationOk(s, st) && blink) {
      g.fillStyle = P.red;
      g.beginPath(); g.arc(x + 8, y - 5, 4, 0, 7); g.fill();
      spr.drawLabel(g, '!', x + 8, y - 4.8, P.white, 6);
    }
    const selected = view.sel && view.sel.kind === 'station' && view.sel.id === st.id;
    if (selected || (st.type === wanted && blink)) {
      g.strokeStyle = P.select;
      g.lineWidth = 1.2;
      g.strokeRect(x - 0.6, y - 0.6, TILE + 1.2, h + 1.2);
      if (selected && TYPES[st.type].radius) {                 // how far seating or a guard reaches
        g.setLineDash([3, 2]);
        g.beginPath(); g.arc(x + 8, y + 8, (sim.radiusOf(st) + 0.5) * TILE, 0, 7); g.stroke();
        g.setLineDash([]);
      }
    }
  }
}

// Heat map of one per-tile statistic over the floor: green is low, red is high.
function drawOverlay(g, s, vis, detail) {
  const o = OVERLAYS[view.overlay];
  if (!o) return;
  const data = s.heat[view.overlay];
  let max = o.max;
  if (!max) { max = 20; for (const v of data) if (v > max) max = v; }      // relative scale
  eachTile(vis, (c, r) => {
    if (!sim.isWalkable(s, c, r)) return;
    const t = Math.min(1, data[sim.idx(c, r)] / max);
    g.fillStyle = `hsla(${130 - 130 * t}, 85%, 48%, ${0.3 + 0.45 * t})`;
    g.fillRect(X(c), Y(r), TILE + 0.05, TILE + 0.05);
  });
  if (detail) eachTile(vis, (c, r) => {
    const v = data[sim.idx(c, r)] * o.mult;
    if (!sim.isWalkable(s, c, r) || v < o.show) return;
    spr.drawLabel(g, v >= 10 ? String(Math.round(v)) : v.toFixed(o.digits), X(c) + 8, Y(r) + 8.4, P.white, 5.2);
  });
}

export function render(ctx, s, L, W, H, dpr, now) {
  const k = L.scale * dpr;                                  // device pixels per art unit
  const detail = L.scale * TILE >= 11;                      // small things are skipped when zoomed far out
  const t0 = (L.top - L.oy) / L.scale / TILE, x0 = -L.ox / L.scale / TILE;
  const vis = {                                             // what is in view, in tiles, with a margin
    x0: x0 - 1, x1: x0 + W / L.scale / TILE + 1, y0: t0 - 1, y1: t0 + L.vh / L.scale / TILE + 2,
  };
  vis.c0 = Math.max(0, Math.floor(vis.x0)); vis.c1 = Math.min(COLS - 1, Math.floor(vis.x1));
  vis.r0 = Math.max(0, Math.floor(vis.y0)); vis.r1 = Math.min(ROWS - 1, Math.floor(vis.y1));

  const g = ctx;
  const key = [s.ver, L.ox, L.oy, k, g.canvas.width, g.canvas.height].join('|');
  if (key !== bgKey) {
    bgKey = key;
    bg.width = g.canvas.width;
    bg.height = g.canvas.height;
    const b = bg.getContext('2d');
    b.setTransform(k, 0, 0, k, L.ox * dpr, L.oy * dpr);
    drawBackground(b, s, vis, detail);
  }

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.save();
  g.beginPath(); g.rect(0, L.top, W, L.vh); g.clip();       // the view between the top and bottom interface
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(bg, 0, 0);
  g.setTransform(k, 0, 0, k, L.ox * dpr, L.oy * dpr);
  drawCars(g, vis, now);
  drawBelts(g, s, now);
  drawHints(g, s, vis);
  drawRoutes(g, s);
  drawPlanes(g, s, false);
  drawJams(g, s, vis, now);
  drawPeople(g, s, now, vis);
  drawStationOverlays(g, s, now);
  drawOverlay(g, s, vis, detail);
  drawSelectedPax(g, s, now);
  drawPlanes(g, s, true);
  for (const f of s.floats) {
    g.globalAlpha = 1 - f.t * f.t;
    if (f.text) spr.drawLabel(g, f.text, X(f.x), Y(f.y) - f.t * 12, f.good ? P.greenLight : P.red, 8);
    else if (f.amount < 0) spr.drawLabel(g, '-' + fmt(-f.amount), X(f.x), Y(f.y) - f.t * 12, P.red, 7);
    else spr.drawLabel(g, '+' + fmt(f.amount), X(f.x), Y(f.y) - f.t * 10, P.yellow, 5.5);
  }
  g.restore();
}
