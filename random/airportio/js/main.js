// Boot, game loop, canvas input and saving.
import { COLS, ROWS, STAGES, TYPES, ART_W, ART_H, ROAD_H } from './config.js';
import { loadState, saveState, clearSave, view } from './state.js';
import * as sim from './sim.js';
import { render, computeLayout, toTile } from './render.js';
import { initUI, refreshUI, toast, showModal } from './ui.js';
import { fmt } from './format.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const S = loadState();
let W = 0, H = 0, dpr = 1, L = null, resetting = false, top = 0, bottom = 0;
// Screen pixels per art unit, and the art point at the centre of the view.
// The game opens zoomed in on the road at the bottom of the field.
const cam = { zoom: 1.75, x: ART_W / 2, y: ART_H + ROAD_H };

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  W = window.innerWidth;
  H = window.innerHeight;
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  top = document.getElementById('goal').getBoundingClientRect().bottom + 34;
  bottom = H - document.getElementById('bottom').getBoundingClientRect().top + 8;
  layout();
}

function layout() { L = computeLayout(W, H, top, bottom, cam); }

// Zoom by `factor`, keeping the art under screen point (px, py) where it is.
function zoomAt(px, py, factor) {
  const ax = (px - L.ox) / L.scale, ay = (py - L.oy) / L.scale;
  cam.zoom *= factor;
  layout();
  cam.x += ax - (px - L.ox) / L.scale;
  cam.y += ay - (py - L.oy) / L.scale;
  layout();
}

function save() {
  if (resetting) return;
  if (S.time > 30) S.rate = sim.incomePerMin(S) / 60;
  saveState(S);
}

function reset() {
  resetting = true;
  clearSave();
  location.reload();
}

// Pay out for time spent away (app closed or in the background).
function welcomeBack() {
  if (!S.savedAt) return;
  const away = (Date.now() - S.savedAt) / 1000;
  const amount = away >= 60 ? sim.offlineEarnings(S, away) : 0;
  if (amount < 1) return;
  S.money += amount;
  S.totalEarned += amount;
  save();
  showModal('Welcome back!', `Your airport earned ${fmt(amount)} while you were away.`, [{ label: 'Collect', cls: 'go' }]);
}

// ---------- input ----------

const PAINT = ['hall', 'belt', 'erase'];
const onLot = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;

// One tile of a painting drag. `dir` is the drag direction, if any.
function paint(c, r, dir) {
  if (!onLot(c, r)) return;
  let ok = true;
  if (view.tool === 'hall') {
    if (S.tiles[sim.idx(c, r)] === 0 && !sim.stationAt(S, c, r)) ok = sim.layFloor(S, c, r);
  } else if (view.tool === 'erase') {
    if (!drag.done.has(sim.idx(c, r))) sim.erase(S, c, r);
    drag.done.add(sim.idx(c, r));
  } else if (dir != null && S.tiles[sim.idx(c, r)] !== dir + 2 && !sim.stationAt(S, c, r) && !sim.isEntrance(S, c, r)) {
    ok = sim.layBelt(S, c, r, dir);
  }
  if (!ok && !drag.warned) { drag.warned = true; toast('Not enough cash'); }
}

function tap(tx, ty) {
  const c = Math.floor(tx), r = Math.floor(ty);
  const st = onLot(c, r) ? sim.stationAt(S, c, r) : null;
  const sd = sim.standAt(S, c, r);

  if (view.mode === 'move') {
    if (sim.moveStation(S, view.sel.id, c, r)) view.mode = null;
    else toast('It cannot go there');
  } else if (view.mode === 'pin') {
    if (st && sim.setPin(S, view.sel.id, st.id)) view.mode = null;
    else {
      const src = sim.stationById(S, view.sel.id);
      toast(`Tap a ${TYPES[STAGES[STAGES.indexOf(src.type) + 1]].name}`);
    }
  } else if (view.tool === 'erase') {
    if (st) { view.tool = null; view.sel = { kind: 'station', id: st.id }; }
    else if (sd) { view.tool = null; view.sel = { kind: 'stand', id: sd.id }; }
    else sim.sellDoor(S, c, r);
  } else if (view.tool === 'belt') {
    // a tap turns an existing travelator, or lays one heading north
    const t = onLot(c, r) ? S.tiles[sim.idx(c, r)] : 0;
    if (onLot(c, r) && !sim.layBelt(S, c, r, t > 1 ? (t - 1) % 4 : 3) && !st) toast('Not enough cash');
  } else if (view.tool === 'door') {
    if (r !== ROWS - 1 || !onLot(c, r)) toast('Drop-off zones go on the bottom row, by the road');
    else if (sim.isEntrance(S, c, r) || st || sd) toast('Something is already there');
    else if (!sim.buildDoor(S, c, r)) toast('Not enough cash');
  } else if (view.tool === 'stand') {
    // the tap is the middle of the stand
    const dir = view.standDir, size = view.standSize;
    const q = sim.standRect({ c: 0, r: 0, dir, size });
    const c0 = c - (q.w >> 1), r0 = r - (q.h >> 1);
    if (sd) { view.tool = null; view.sel = { kind: 'stand', id: sd.id }; }
    else if (!sim.canBuildStand(S, c0, r0, dir, size)) toast(`This plane needs ${q.w} by ${q.h} tiles of open grass`);
    else if (!sim.buildStand(S, c0, r0, dir, size)) toast('Not enough cash');
  } else if (view.tool && view.tool !== 'hall') {
    if (st) { view.tool = null; view.sel = { kind: 'station', id: st.id }; }
    else if (!onLot(c, r)) view.tool = null;
    else if (!sim.canPlaceStation(S, view.tool, c, r))
      toast('It does not fit there');
    else if (!sim.buildStation(S, view.tool, c, r)) toast('Not enough cash');
  } else if (!view.tool) {
    // a passenger under the finger wins over the floor or station behind them
    let who = null, best = 0.45 * 0.45;
    for (const p of S.pax) {
      const d = (p.x - tx) ** 2 + (p.y - 0.2 - ty) ** 2;
      if (d < best) { best = d; who = p; }
    }
    view.mode = null;
    view.sel = who ? { kind: 'pax', p: who } : st ? { kind: 'station', id: st.id } : sd ? { kind: 'stand', id: sd.id } : null;
  }
}

// One finger (or the left button) paints with a painting tool and otherwise
// pans; two fingers, the right button and the wheel always pan and zoom.
let drag = null, pinch = null;
const pts = new Map();
const gesture = () => {
  const [a, b] = [...pts.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};
const painting = () => !view.mode && PAINT.includes(view.tool);

canvas.addEventListener('pointerdown', e => {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (pts.size > 1) { drag = null; pinch = pts.size === 2 ? gesture() : pinch; return; }
  const [tx, ty] = toTile(L, e.clientX, e.clientY);
  drag = { c: Math.floor(tx), r: Math.floor(ty), px: e.clientX, py: e.clientY, pan: e.button > 0 || !painting(),
           moved: false, started: false, warned: false, done: new Set() };
});
canvas.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size === 2) {
    const g = gesture();
    cam.x -= (g.x - pinch.x) / L.scale;
    cam.y -= (g.y - pinch.y) / L.scale;
    layout();
    zoomAt(g.x, g.y, g.d / pinch.d);
    pinch = g;
    return;
  }
  if (!drag) return;
  if (drag.pan) {
    if (!drag.moved && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 6) return;
    drag.moved = true;
    cam.x -= (e.clientX - drag.px) / L.scale;
    cam.y -= (e.clientY - drag.py) / L.scale;
    drag.px = e.clientX;
    drag.py = e.clientY;
    layout();
    return;
  }
  const [tx, ty] = toTile(L, e.clientX, e.clientY);
  const c = Math.floor(tx), r = Math.floor(ty);
  if (c === drag.c && r === drag.r) return;
  drag.moved = true;
  if (!drag.started) { drag.started = true; if (view.tool !== 'belt') paint(drag.c, drag.r, null); }
  // walk tile by tile so a fast drag leaves no gaps
  for (let guard = 0; (drag.c !== c || drag.r !== r) && guard < 64; guard++) {
    const dc = Math.sign(c - drag.c), dr = dc ? 0 : Math.sign(r - drag.r);
    const dir = dc > 0 ? 0 : dc < 0 ? 2 : dr > 0 ? 1 : 3;
    if (view.tool === 'belt') paint(drag.c, drag.r, dir);     // the tile being left points onward
    drag.c += dc;
    drag.r += dr;
    paint(drag.c, drag.r, dir);
  }
  refreshUI();
});
canvas.addEventListener('pointerup', e => {
  pts.delete(e.pointerId);
  if (pinch) { if (pts.size < 2) pinch = null; return; }
  if (!drag) return;
  if (!drag.moved && e.button === 0) {
    if (!drag.pan && view.tool !== 'belt') paint(drag.c, drag.r, null);
    const [tx, ty] = toTile(L, e.clientX, e.clientY);
    tap(tx, ty);
  }
  drag = null;
  save();
  refreshUI();
});
canvas.addEventListener('pointercancel', e => { pts.delete(e.pointerId); drag = null; pinch = null; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)));
}, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ---------- loop ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  sim.update(S, dt);
  render(ctx, S, L, W, H, dpr, now);
  requestAnimationFrame(frame);
}

window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
  else { welcomeBack(); last = performance.now(); }
});
window.addEventListener('pagehide', save);

window.airportio = { S, sim, cam };   // handy in the browser console for debugging and balancing

initUI(S, { save, reset });
resize();
welcomeBack();
setInterval(() => { resize(); refreshUI(); }, 250);
setInterval(() => { if (!document.hidden) save(); }, 10000);
requestAnimationFrame(frame);
