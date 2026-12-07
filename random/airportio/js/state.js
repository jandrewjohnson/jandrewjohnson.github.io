// Game state: creation, save and load. No simulation logic here.
import { COLS, ROWS, START_MONEY, UPGRADES, TUNE } from './config.js';

const KEY = 'airportio.save.v5';

// What the player is doing in the interface right now (not saved).
export const view = { tool: null, sel: null, mode: null, overlay: null, standDir: 0, standSize: 1 };

function blank() {
  // tiles: 0 = grass, 1 = floor, 2..5 = travelator heading E, S, W, N
  const tiles = new Array(COLS * ROWS).fill(0);
  return {
    money: START_MONEY,
    totalEarned: 0,
    flights: 0,
    lost: 0,              // passengers who stormed out
    boarded: 0,           // passengers flown, ever
    score: TUNE.scoreStart,   // rating, 0..1
    goal: 0,              // goals done so far
    ads: TUNE.adsStart,   // advertising dial, 0..1
    doors: [],      // tile indices of the drop-off zones
    nextId: 1,
    tiles,
    stations: [],   // {id, type, c, r, level, pin, broken}
    stands: [],     // {id, c, r, level, n, dir, size}: top-left tile of the footprint, flight number
    upg: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])),
    rate: 0,        // income per second, used for offline earnings
    savedAt: 0,
  };
}

export function initStation(st) {
  st.cur = null;    // passenger being served
  st.t = 0;
  st.dur = 1;
  return st;
}

export function initStand(sd) {
  sd.dir = sd.dir || 0;
  if (sd.size == null) sd.size = 1;
  sd.trip = 0;            // departures so far this session
  sd.left = 0;            // seconds of boarding left
  sd.phase = 'arriving';
  sd.t = TUNE.arriveT;
  sd.reserved = 0;
  sd.boarded = 0;
  sd.pay = 0;
  return sd;
}

// Adds the fields that only exist while the game is running.
function hydrate(s) {
  s.time = 0;
  s.pax = [];
  s.floats = [];
  s.buckets = new Array(60).fill(0);
  s.bucketSec = 0;
  s.spawnT = 1;
  s.retryT = 0;
  s.crowded = false;
  s.rageT = -100;         // when someone last stormed out
  s.fightT = -100;        // when a fight last broke something
  s.ver = 0;              // bumped whenever the layout changes
  s.cache = null;         // per-layout derived data, rebuilt on demand
  s.cells = Array.from({ length: COLS * ROWS }, () => []);   // passengers per tile
  s.heat = {                                   // per-tile statistics for the overlays
    crowd: new Float32Array(COLS * ROWS),      // people standing there right now (smoothed)
    wait: new Float32Array(COLS * ROWS),       // person-seconds spent held up there, last minute or so
    traffic: new Float32Array(COLS * ROWS),    // people who walked onto it, last minute or so
  };
  s.stations.forEach(initStation);
  s.stands.forEach(initStand);
  return s;
}

export function newState() {
  return hydrate(blank());
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const b = blank();
      if (Array.isArray(d.tiles) && d.tiles.length === b.tiles.length)
        return hydrate({ ...b, ...d, upg: { ...b.upg, ...d.upg } });
    }
  } catch (e) {
    console.warn('Could not load save', e);
  }
  return newState();
}

export function saveState(s) {
  const data = {
    money: s.money,
    totalEarned: s.totalEarned,
    flights: s.flights,
    lost: s.lost,
    boarded: s.boarded,
    score: s.score,
    goal: s.goal,
    ads: s.ads,
    doors: s.doors,
    nextId: s.nextId,
    tiles: s.tiles,
    stations: s.stations.map(({ id, type, c, r, level, pin, broken }) => ({ id, type, c, r, level, pin, broken })),
    stands: s.stands.map(({ id, c, r, level, n, dir, size }) => ({ id, c, r, level, n, dir, size })),
    upg: s.upg,
    rate: s.rate,
    savedAt: Date.now(),
  };
  s.savedAt = data.savedAt;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('Could not save', e);
  }
}

export function clearSave() {
  localStorage.removeItem(KEY);
}
