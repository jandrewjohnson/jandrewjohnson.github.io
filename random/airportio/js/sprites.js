// The artwork, drawn in code as smooth shapes. Coordinates are "art units":
// 16 to a tile. render.js scales the context so these land on real pixels.
import { TILE } from './config.js';

export const PAL = {
  ink: '#1b2a4a',
  grass: '#7cc46a', grassDark: '#66b257', grassLight: '#95d683',
  apron: '#8a94a3', apronDark: '#7c8696', apronLight: '#9ba5b3',
  yellow: '#ffd23f', white: '#ffffff',
  road: '#4a5261', roadLine: '#d9dde3', walk: '#c9ced6', walkDark: '#b3b9c3',
  floorA: '#eef3f9', floorB: '#e4ebf4', grout: '#d3dce8',
  wallTop: '#3b527f', wallFace: '#263a61',
  belt: '#3f4756', beltRail: '#aab3c0', beltMark: '#8b97aa',
  blue: '#3b82f6', blueDark: '#2563c9', blueLight: '#8ab8ff',
  orange: '#f59e0b', orangeDark: '#c97a06', orangeLight: '#ffc65c',
  green: '#10b981', greenDark: '#0b8f63', greenLight: '#5fe0b3',
  steel: '#b9c3d0', steelDark: '#8d98a8', steelLight: '#dde4ec',
  glass: '#9fe3ff', red: '#ef4444', select: '#fb923c',
};

export const FONT = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif';
const SKIN = ['#f6d3b3', '#e9b98f', '#c98d62', '#8f5b3c'];
const HAIR = ['#2b1d14', '#5a3a22', '#a8672c', '#d9b25a', '#1f2430', '#8c8f99'];
const TAU = Math.PI * 2;

const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

function path(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
// Rounded rectangle.
export const RR = (g, x, y, w, h, r, c) => { g.fillStyle = c; path(g, x, y, w, h, r); g.fill(); };
const C = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };

// Text with a dark edge so it reads on any background; x is the centre, y the middle.
export function drawLabel(g, str, cx, cy, color, size = 5) {
  g.font = `900 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.32;
  g.strokeStyle = PAL.ink;
  g.strokeText(str, cx, cy);
  g.fillStyle = color;
  g.fillText(str, cx, cy);
}

// ---------- floor ----------

export function drawFloor(g, x, y, alt) {
  R(g, x, y, TILE + 0.05, TILE + 0.05, alt ? PAL.floorB : PAL.floorA);
  R(g, x + TILE - 0.4, y, 0.4, TILE, PAL.grout);
  R(g, x, y + TILE - 0.4, TILE, 0.4, PAL.grout);
}

// Walls around a floor tile, on the sides that face outdoors. The top wall is
// taller so the building reads as seen from slightly above.
export function drawWalls(g, x, y, n, e, s, w) {
  if (n) {
    R(g, x - 2, y - 6, TILE + 4, 2.2, PAL.wallTop);
    R(g, x - 2, y - 4, TILE + 4, 4, PAL.wallFace);
    R(g, x - 2, y - 6, TILE + 4, 0.5, '#5570a3');
  }
  if (s) R(g, x - 2, y + TILE, TILE + 4, 2, PAL.wallTop);
  if (w) R(g, x - 2, y - (n ? 6 : 0), 2, TILE + (n ? 6 : 0) + (s ? 2 : 0), PAL.wallTop);
  if (e) R(g, x + TILE, y - (n ? 6 : 0), 2, TILE + (n ? 6 : 0) + (s ? 2 : 0), PAL.wallTop);
}

// Travelator heading dir (0 E, 1 S, 2 W, 3 N); `phase` (0..1) animates the chevrons.
export function drawBelt(g, x, y, dir, phase) {
  g.save();
  g.translate(x + 8, y + 8);
  g.rotate(dir * Math.PI / 2);                    // draw as if heading east
  g.beginPath(); g.rect(-8, -8, 16.05, 16.05); g.clip();
  R(g, -8, -8, 16.05, 16.05, PAL.belt);
  R(g, -8, -7, 16.05, 1, PAL.beltRail);
  R(g, -8, 6, 16.05, 1, PAL.beltRail);
  g.strokeStyle = PAL.beltMark;
  g.lineWidth = 1.1;
  g.lineCap = g.lineJoin = 'round';
  for (let k = -1; k < 2; k++) {
    const a = -8 + (phase + k) * 8;
    g.beginPath(); g.moveTo(a, -3); g.lineTo(a + 3, 0); g.lineTo(a, 3); g.stroke();
  }
  g.restore();
}

// ---------- stations ----------

function staff(g, x, y, skin, hair, shirt) {      // head and shoulders, centred on x
  RR(g, x - 3.2, y + 3.4, 6.4, 4, 1.6, shirt);
  C(g, x, y + 2.2, 2.2, skin);
  g.fillStyle = hair;
  g.beginPath(); g.arc(x, y + 1.9, 2.3, Math.PI, TAU); g.fill();
}

export function drawTicket(g, x, y) {
  staff(g, x + 6, y, SKIN[1], HAIR[1], '#28407f');
  RR(g, x + 10.2, y + 2.6, 4.2, 4.2, 0.8, PAL.ink);          // monitor
  RR(g, x + 11, y + 3.4, 2.6, 2.2, 0.4, PAL.glass);
  RR(g, x + 1, y + 7.2, 14, 7, 1.6, PAL.blueDark);           // counter
  RR(g, x + 1, y + 6.8, 14, 6.4, 1.6, PAL.blue);
  RR(g, x + 1.6, y + 7.2, 12.8, 1.2, 0.6, PAL.blueLight);
  RR(g, x + 3, y + 9.4, 5.4, 3, 0.7, PAL.white);             // ticket emblem
  R(g, x + 6.4, y + 9.4, 0.5, 3, PAL.blueLight);
  RR(g, x + 10, y + 9.6, 3.4, 0.8, 0.4, PAL.blueLight);
  RR(g, x + 10, y + 11.2, 3.4, 0.8, 0.4, PAL.blueLight);
}

// Security lane, two tiles tall: conveyor on the left, walk-through scanner
// in the middle, officer on the right.
export function drawSecurity(g, x, y) {
  RR(g, x + 0.4, y + 1.6, 5.4, 28.8, 1.4, PAL.steelDark);    // conveyor
  RR(g, x + 1.1, y + 2.3, 4, 27.4, 0.9, PAL.belt);
  for (let i = 0; i < 7; i++) R(g, x + 1.1, y + 4 + i * 4, 4, 0.5, PAL.beltMark);
  RR(g, x + 1.6, y + 23.5, 3, 3.6, 0.8, '#8b5cf6');          // bags on the belt
  RR(g, x + 1.8, y + 4.6, 2.6, 2.6, 0.7, '#ef4444');
  RR(g, x + 0.2, y + 11.4, 5.8, 9.2, 1.2, PAL.steel);        // x-ray box
  RR(g, x + 0.8, y + 11.9, 4.6, 1.2, 0.6, PAL.steelLight);
  C(g, x + 3.1, y + 16.6, 1.1, PAL.orange);
  RR(g, x + 6.8, y + 27.8, 5.4, 2.6, 0.9, PAL.orange);       // entry mat
  RR(g, x + 6.8, y + 0.6, 5.4, 1, 0.5, PAL.orangeLight);
  RR(g, x + 5.9, y + 12.6, 1.1, 7.6, 0.5, PAL.steelDark);    // scanner posts
  RR(g, x + 12, y + 12.6, 1.1, 7.6, 0.5, PAL.steelDark);
  staff(g, x + 14, y + 21, SKIN[2], HAIR[0], PAL.orangeDark);
  RR(g, x + 13.4, y + 2.6, 1.2, 8.6, 0.6, PAL.steelDark);    // stanchion rail
}

// Restaurant: a counter under a striped awning, cook behind it.
export function drawFood(g, x, y) {
  staff(g, x + 8, y + 1.4, SKIN[2], '#ffffff', '#ffffff');
  RR(g, x + 1, y + 7.2, 14, 7, 1.6, '#9f1239');              // counter
  RR(g, x + 1, y + 6.8, 14, 6.4, 1.6, '#e11d48');
  RR(g, x + 1.6, y + 7.2, 12.8, 1.2, 0.6, '#fda4af');
  C(g, x + 5, y + 10.6, 1.9, '#f5c26b');                     // burger
  R(g, x + 3.1, y + 10.4, 3.8, 0.8, '#7a4a2b');
  RR(g, x + 9.6, y + 9, 2.2, 3.4, 0.5, PAL.white);           // drink
  R(g, x + 10.5, y + 7.8, 0.5, 1.6, PAL.white);
  for (let i = 0; i < 7; i++)                                // awning
    R(g, x + 1 + i * 2, y, 2, 2.6, i % 2 ? PAL.white : '#e11d48');
  R(g, x + 1, y + 2.6, 14, 0.5, 'rgba(20,30,50,0.25)');
}

// Restroom: a tiled booth with a door.
export function drawWc(g, x, y) {
  RR(g, x + 1, y + 1, 14, 13.2, 1.6, '#0e7490');
  RR(g, x + 1, y + 0.6, 14, 12.6, 1.6, '#22d3ee');
  RR(g, x + 5.2, y + 6.4, 5.6, 7.2, 0.8, '#0e7490');         // door
  C(g, x + 9.7, y + 10, 0.55, PAL.yellow);
  g.font = `900 4.2px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = PAL.white;
  g.fillText('WC', x + 8, y + 3.7);
}

// Shop: a counter under a purple awning, a gift bag on display.
export function drawShop(g, x, y) {
  staff(g, x + 11, y + 1.4, SKIN[0], HAIR[2], '#7c3aed');
  RR(g, x + 1, y + 7.2, 14, 7, 1.6, '#5b21b6');              // counter
  RR(g, x + 1, y + 6.8, 14, 6.4, 1.6, '#8b5cf6');
  RR(g, x + 1.6, y + 7.2, 12.8, 1.2, 0.6, '#c4b5fd');
  RR(g, x + 3, y + 9.2, 4, 3.6, 0.6, PAL.yellow);            // bag
  g.strokeStyle = PAL.yellow;
  g.lineWidth = 0.6;
  g.beginPath(); g.arc(x + 5, y + 9.2, 1.1, Math.PI, TAU); g.stroke();
  RR(g, x + 9.4, y + 9.6, 3.6, 2.8, 0.6, PAL.white);         // boxed gift
  R(g, x + 11, y + 9.6, 0.5, 2.8, '#ec4899');
  for (let i = 0; i < 7; i++)                                // awning
    R(g, x + 1 + i * 2, y, 2, 2.6, i % 2 ? PAL.white : '#8b5cf6');
  R(g, x + 1, y + 2.6, 14, 0.5, 'rgba(20,30,50,0.25)');
}

// Seating: two benches back to back.
export function drawSeat(g, x, y) {
  for (const yy of [1.4, 8.6]) {
    RR(g, x + 1.4, y + yy + 0.5, 13.2, 5.6, 1.2, PAL.ink);
    RR(g, x + 1.4, y + yy, 13.2, 5.4, 1.2, PAL.steelDark);
    for (let i = 0; i < 3; i++) RR(g, x + 2.2 + i * 4.1, y + yy + 0.8, 3.4, 3.8, 0.9, '#60a5fa');
  }
}

// Guard post: an officer in a booth.
export function drawGuard(g, x, y) {
  staff(g, x + 8, y + 0.4, SKIN[2], '#1e293b', '#1e3a8a');
  RR(g, x + 5.2, y + 0.2, 5.6, 1.5, 0.6, '#1e293b');         // cap
  RR(g, x + 1.6, y + 7.4, 12.8, 7, 1.6, '#172554');          // booth
  RR(g, x + 1.6, y + 7, 12.8, 6.4, 1.6, '#1e40af');
  RR(g, x + 2.2, y + 7.4, 11.6, 1.2, 0.6, '#60a5fa');
  C(g, x + 8, y + 10.8, 1.8, PAL.yellow);                    // badge
  C(g, x + 8, y + 10.8, 0.8, '#1e40af');
}

// Maintenance: a workshop crate with hazard stripes and a wrench.
export function drawFixer(g, x, y) {
  RR(g, x + 1.4, y + 2, 13.2, 12.4, 1.6, '#92400e');
  RR(g, x + 1.4, y + 1.6, 13.2, 11.8, 1.6, PAL.orange);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = PAL.ink;
    g.beginPath();
    g.moveTo(x + 2.4 + i * 3.2, y + 13.4); g.lineTo(x + 4 + i * 3.2, y + 13.4);
    g.lineTo(x + 5.4 + i * 3.2, y + 11); g.lineTo(x + 3.8 + i * 3.2, y + 11);
    g.fill();
  }
  g.strokeStyle = PAL.white;                                 // wrench
  g.lineWidth = 1.5;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x + 5.4, y + 8.6); g.lineTo(x + 10, y + 4.6); g.stroke();
  g.lineWidth = 1;
  g.beginPath(); g.arc(x + 10.6, y + 4.1, 1.5, 0.3, TAU - 1.3); g.stroke();
}

// A car at the kerb beside a drop-off zone, seen from above.
export function drawCar(g, x, y, color) {
  RR(g, x + 0.5, y + 0.6, 15, 7.4, 2.4, 'rgba(20,30,50,0.25)');
  RR(g, x, y, 15, 7, 2.4, color);
  RR(g, x + 3.2, y + 0.9, 7.6, 5.2, 1.4, '#1b2a4a');         // cabin glass
  RR(g, x + 4.6, y + 1.3, 4.6, 4.4, 1, color);               // roof
  R(g, x + 13.6, y + 0.9, 1, 1.4, '#fff7c2');                // headlights
  R(g, x + 13.6, y + 4.7, 1, 1.4, '#fff7c2');
}

// The scanner's top bar, drawn over passengers walking through it.
export function drawSecurityOver(g, x, y, busy) {
  RR(g, x + 5.5, y + 10.4, 8, 3.2, 1.2, PAL.orange);
  RR(g, x + 6.1, y + 10.8, 6.8, 0.9, 0.45, PAL.orangeLight);
  C(g, x + 9.5, y + 12.4, 0.7, busy ? PAL.red : '#4ade80');
}

// Gate: a lane on the left leading out to the jet bridge, podium on the right,
// painted in its flight's colour.
export function drawGate(g, x, y, label, accent = PAL.green) {
  R(g, x + 3, y - 4.2, 5, 4.4, PAL.floorA);                  // doorway in the wall
  RR(g, x + 3, y - 0.4, 5, 1, 0.5, accent);
  RR(g, x + 9, y - 5.8, 6, 5.4, 1.2, PAL.ink);               // gate sign
  g.font = `900 4.4px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = accent;
  g.fillText(label, x + 12, y - 2.9);
  staff(g, x + 12, y + 0.6, SKIN[0], HAIR[3], PAL.ink);
  RR(g, x + 9, y + 8.2, 6, 6, 1.4, PAL.ink);                 // podium
  RR(g, x + 9, y + 7.8, 6, 5.4, 1.4, accent);
  RR(g, x + 9.6, y + 8.2, 4.8, 1, 0.5, 'rgba(255,255,255,0.45)');
  RR(g, x + 7.8, y + 9, 1, 5, 0.5, PAL.ink);                 // scanner post
  C(g, x + 8.3, y + 9.2, 0.7, PAL.red);
  RR(g, x + 1, y + 2, 0.9, 12, 0.45, PAL.steelDark);         // rail
}

// A drop-off bay: a patch of road with a car letting people out.
export function drawDropoff(g, x, y, color) {
  RR(g, x + 0.4, y + 0.4, TILE - 0.8, TILE - 0.8, 2, PAL.road);
  for (let i = 0; i < 3; i++) RR(g, x + 2 + i * 4.4, y + 1.6, 3, 0.8, 0.4, PAL.yellow);
  drawCar(g, x + 0.5, y + 5.6, color);
}

// ---------- plane ----------

export const PLANE_W = 48, PLANE_H = 58;

// Top-down airliner centred on (cx, cy), nose towards the terminal (down).
// `mono` paints it in one flat colour (for the shadow and the toolbar icon).
export function drawPlane(g, cx, cy, mono, size = 24, accent = PAL.orange) {
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.PI);
  g.scale(size, size);                              // 2 units wingspan, 2.4 nose to tail
  g.lineJoin = 'round';
  g.lineWidth = 0.045;
  g.strokeStyle = PAL.ink;
  const paint = color => { g.fillStyle = mono || color; g.fill(); if (!mono) g.stroke(); };

  g.beginPath();                                    // wings
  g.moveTo(0, -0.32); g.lineTo(1, 0.22); g.lineTo(1, 0.42); g.lineTo(0, 0.2);
  g.lineTo(-1, 0.42); g.lineTo(-1, 0.22); g.closePath();
  paint('#d5dfeb');
  g.beginPath();                                    // tailplane
  g.moveTo(0, 0.82); g.lineTo(0.42, 1.06); g.lineTo(0.42, 1.18); g.lineTo(0, 1.1);
  g.lineTo(-0.42, 1.18); g.lineTo(-0.42, 1.06); g.closePath();
  paint('#d5dfeb');
  if (!mono) for (const sx of [-1, 1]) {            // engines and wing tips
    path(g, sx * 0.5 - 0.075, -0.2, 0.15, 0.34, 0.07);
    paint(PAL.steelDark);
    g.fillStyle = accent;
    g.beginPath(); g.moveTo(sx, 0.22); g.lineTo(sx, 0.42); g.lineTo(sx * 0.9, 0.38); g.lineTo(sx * 0.9, 0.17); g.fill();
  }
  path(g, -0.21, -1.2, 0.42, 2.4, 0.21);            // fuselage
  paint(PAL.white);
  if (!mono) {
    g.fillStyle = PAL.ink;                          // cockpit
    g.beginPath();
    g.moveTo(-0.13, -0.92); g.quadraticCurveTo(0, -1.12, 0.13, -0.92);
    g.lineTo(0.13, -0.85); g.lineTo(-0.13, -0.85); g.closePath();
    g.fill();
    g.fillStyle = '#7cc4ff';                        // windows
    for (let yy = -0.72; yy < 0.78; yy += 0.11) {
      g.fillRect(-0.165, yy, 0.05, 0.05);
      g.fillRect(0.115, yy, 0.05, 0.05);
    }
    g.strokeStyle = accent;                         // tail fin
    g.lineWidth = 0.09;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 0.74); g.lineTo(0, 1.1); g.stroke();
    g.strokeStyle = accent;                         // nose band
    g.lineWidth = 0.05;
    g.beginPath(); g.moveTo(-0.19, -0.76); g.lineTo(0.19, -0.76); g.stroke();
  }
  g.restore();
}

// ---------- passengers ----------

// A little person standing on (x, y). `shirt` is their flight's colour, `look`
// picks hair and skin, `stride` (0..1) swings the legs, `bag` adds a suitcase.
// `anger` (0..1) reddens the face, then adds a steam mark and a shake.
// A business traveller wears a tie and carries a case; a family brings a child.
export function drawPax(g, x, y, shirt, look, stride, bag, anger, now, kind) {
  const skin = SKIN[(look >> 4) % SKIN.length];
  const hair = HAIR[(look >> 6) % HAIR.length];
  if (anger > 0.6) x += Math.sin(now / 35 + look) * 0.45;
  g.fillStyle = 'rgba(20,30,50,0.18)';              // shadow
  g.beginPath(); g.ellipse(x, y + 0.3, 2.6, 1, 0, 0, TAU); g.fill();
  const swing = Math.sin(stride * TAU) * 0.7;
  RR(g, x - 1.7, y - 1.4 + swing * 0.5, 1.3, 1.9, 0.5, PAL.ink);   // legs
  RR(g, x + 0.4, y - 1.4 - swing * 0.5, 1.3, 1.9, 0.5, PAL.ink);
  if (bag) RR(g, x + 2, y - 2.6, 2.2, 3, 0.6, '#7a4a2b');
  RR(g, x - 2.1, y - 4.4, 4.2, 3.8, 1.5, shirt);    // body
  if (kind === 'biz') {
    R(g, x - 0.4, y - 4.3, 0.8, 2.8, PAL.ink);
    RR(g, x - 4.4, y - 2.4, 2.2, 1.9, 0.4, PAL.ink);
  } else if (kind === 'fam') {
    RR(g, x - 4.6, y - 2.6, 2.3, 2.4, 0.9, shirt);
    C(g, x - 3.45, y - 3.3, 1.15, skin);
  }
  C(g, x, y - 5.4, 1.9, skin);                      // head
  if (anger > 0.2) {                                // flushed face
    g.globalAlpha = Math.min(0.85, anger);
    C(g, x, y - 5.4, 1.9, PAL.red);
    g.globalAlpha = 1;
  }
  g.fillStyle = hair;
  g.beginPath(); g.arc(x, y - 5.7, 1.95, Math.PI * 0.95, Math.PI * 2.05); g.fill();
  if (anger > 0.6) {                                // steam
    g.strokeStyle = PAL.red;
    g.lineWidth = 0.7;
    g.lineCap = 'round';
    const puff = (now / 220 + look) % 1;
    for (const sx of [-1.6, 0, 1.6]) {
      g.beginPath(); g.moveTo(x + sx, y - 8.4 - puff); g.lineTo(x + sx * 1.5, y - 10.2 - puff); g.stroke();
    }
  }
}

// ---------- toolbar icons ----------

// Draws a tool's icon into a square canvas of any size.
export function drawToolIcon(cv, tool) {
  const g = cv.getContext('2d'), k = cv.width / 16;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, 16, 16);
  if (tool === 'hall') {
    R(g, 0, 0, 16, 16, PAL.grass);
    R(g, 4, 0, 8, 16, PAL.floorA);
    R(g, 4, 7.6, 8, 0.5, PAL.grout);
    R(g, 2, 0, 2, 16, PAL.wallTop);
    R(g, 12, 0, 2, 16, PAL.wallTop);
  } else if (tool === 'belt') {
    drawBelt(g, 0, 0, 3, 0.5);
  } else if (tool === 'ticket') {
    R(g, 0, 0, 16, 16, PAL.floorA);
    drawTicket(g, 0, 0);
  } else if (tool === 'security') {
    R(g, 0, 0, 16, 16, PAL.floorA);
    drawSecurity(g, 0, -8);
    drawSecurityOver(g, 0, -8, false);
  } else if (tool === 'gate') {
    R(g, 0, 0, 16, 16, PAL.floorA);
    R(g, 0, 0, 16, 3, PAL.wallFace);
    drawGate(g, 0, 3, '1');
  } else if (tool === 'stand') {
    R(g, 0, 0, 16, 16, PAL.apron);
    drawPlane(g, 8, 8, null, 6.4);
  } else if (tool === 'food') {
    R(g, 0, 0, 16, 16, PAL.floorA);
    drawFood(g, 0, 0);
  } else if (['wc', 'shop', 'seat', 'guard', 'fixer'].includes(tool)) {
    R(g, 0, 0, 16, 16, PAL.floorA);
    ({ wc: drawWc, shop: drawShop, seat: drawSeat, guard: drawGuard, fixer: drawFixer })[tool](g, 0, 0);
  } else if (tool === 'door') {
    R(g, 0, 0, 16, 6, PAL.floorA);
    R(g, 0, 6, 16, 2, PAL.glass);
    R(g, 0, 8, 16, 8, PAL.road);
    drawCar(g, 0.5, 8.6, '#facc15');
  } else if (tool === 'erase') {
    R(g, 0, 0, 16, 16, '#fee2e2');
    g.strokeStyle = PAL.red;
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(4, 4); g.lineTo(12, 12); g.moveTo(12, 4); g.lineTo(4, 12); g.stroke();
  }
}
