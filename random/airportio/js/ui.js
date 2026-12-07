// The DOM interface around the canvas: money, build bar, selection panel,
// upgrades sheet, hints and dialogs.
import { STAGES, TYPES, UPGRADES, OVERLAYS, TUNE, SIZES, DIRS, KINDS, GOALS } from './config.js';
import * as sim from './sim.js';
import { view } from './state.js';
import { fmt } from './format.js';
import { drawToolIcon } from './sprites.js';

const $ = id => document.getElementById(id);
const COIN = '<i class="coin"></i>';
const BUILD = ['hall', 'door', 'ticket', 'security', 'stand', 'gate', 'belt', 'food', 'wc', 'seat', 'shop', 'guard', 'fixer', 'erase'];

let S, hooks;
let panelKey = '', panelSub = '', panelBtns = [], upgKey = '', optsKey = '', goalSeen = 0;
let toastTimer = 0;

export function initUI(state, h) {
  S = state;
  hooks = h;
  goalSeen = S.goal;

  const bar = $('bar');
  for (const type of BUILD) {
    const b = document.createElement('button');
    b.className = 'build';
    b.dataset.type = type;
    b.innerHTML = `<b>${type === 'erase' ? 'Bulldoze' : TYPES[type].short}</b><span><canvas width="72" height="72"></canvas><span class="cost"></span></span>`;
    drawToolIcon(b.querySelector('canvas'), type);
    b.onclick = () => {
      view.tool = view.tool === type ? null : type;
      view.sel = null;
      view.mode = null;
      refreshUI();
    };
    bar.appendChild(b);
  }
  const up = document.createElement('button');
  up.className = 'build';
  up.innerHTML = '<b>Upgrades</b><span class="upIcon">▲</span>';
  up.onclick = () => { view.tool = null; $('sheet').hidden = false; refreshUI(); };
  bar.appendChild(up);

  $('sheet').onclick = e => {
    if (e.target === $('sheet') || e.target.closest('[data-close]')) $('sheet').hidden = true;
  };
  // the dial is squared: fine control at the low end, a flood at the top
  $('adsDial').value = Math.round(Math.sqrt(S.ads) * 100);
  $('adsDial').oninput = e => { sim.setAds(S, (e.target.value / 100) ** 2); refreshUI(); };
  $('adsDial').onchange = () => hooks.save();

  // the overlay button steps through: off, congestion, waiting, traffic
  $('layerBtn').onclick = () => {
    const keys = [null, ...Object.keys(OVERLAYS)];
    view.overlay = keys[(keys.indexOf(view.overlay) + 1) % keys.length];
    refreshUI();
  };
  $('menuBtn').onclick = () => showModal('Airportio',
    `Rating: ${sim.stars(S).toFixed(1)} stars · Flights: ${fmt(S.flights)} · Passengers flown: ${fmt(S.boarded)} · Stormed out: ${fmt(S.lost)} · Total earned: ${fmt(S.totalEarned)}`,
    [{ label: 'Reset game', cls: 'danger', fn: () => showModal('Reset game?', 'This wipes all progress.',
        [{ label: 'Cancel', cls: 'plain' }, { label: 'Reset', cls: 'danger', fn: hooks.reset }]) },
     { label: 'Close', cls: 'plain' }]);

  refreshUI();
}

export function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 1600);
}

export function showModal(title, body, buttons) {
  $('modalTitle').textContent = title;
  $('modalText').textContent = body;
  const row = $('modalBtns');
  row.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = `act ${b.cls || ''}`;
    el.textContent = b.label;
    el.onclick = () => { $('modal').hidden = true; if (b.fn) b.fn(); };
    row.appendChild(el);
  }
  $('modal').hidden = false;
}

// ---------- selection panel ----------

function stationSpec(st) {
  const T = TYPES[st.type], stage = STAGES.indexOf(st.type);
  const cancel = { label: 'Cancel', cls: 'plain', fn: () => { view.mode = null; } };
  if (view.mode === 'move')
    return { title: `Move ${T.name}`, sub: 'Tap a green tile to move it there. Moving is free.', btns: [cancel] };
  if (view.mode === 'pin')
    return { title: 'Set route', sub: 'Tap the Security lane this desk should send its passengers to.', btns: [cancel] };

  if (st.broken) {
    const fix = sim.repairCost(st);
    return { title: `${T.name} · Smashed`, sub: 'Wrecked in a fight. Out of service until it is repaired.', btns: [
      { label: 'Repair', sub: COIN + fmt(fix), cls: 'go', cost: fix, fn: () => sim.repairStation(S, st.id) },
      { label: 'Sell', sub: '+' + COIN + fmt(sim.sellValue(S, st.type)), cls: 'danger',
        fn: () => { sim.sellStation(S, st.id); view.sel = null; } }] };
  }
  const secs = `${sim.serviceTime(st).toFixed(1)}s per passenger`;
  let sub;
  if (st.type === 'seat') sub = `Passengers waiting for their gate within ${sim.radiusOf(st)} tiles stay calm`;
  else if (st.type === 'guard') sub = `No fights break out within ${sim.radiusOf(st)} tiles`;
  else if (st.type === 'fixer') sub = `Repairs a smashed station for free every ${sim.serviceTime(st).toFixed(0)}s`;
  else if (st.type === 'wc') sub = `${secs} · calms passengers who need one`;
  else if (st.type === 'shop') sub = `${secs} · takes ${COIN}${fmt(sim.shopPrice(S, st))} from shoppers past security`;
  else if (st.type === 'ticket') sub = `${secs} · fare ${COIN}${fmt(sim.fare(S, st))}`;
  else if (st.type === 'security') sub = secs;
  else if (st.type === 'food') sub = `${secs} · meal ${COIN}${fmt(sim.mealPrice(S, st))} · calms hungry passengers`;
  else {
    const sd = sim.standForGate(S, st);
    sub = sd ? `Boards flight ${sd.n} · ${secs}` : 'No plane here. A gate boards the plane whose nose points at it.';
  }
  const pinned = st.pin != null && sim.stationById(S, st.pin);
  if (!sim.stationOk(S, st))
    sub += '<br>Passengers cannot reach it. Lay hallway to its ' + (st.type === 'security' ? 'bottom and top.' : 'front (below it).');
  else if (st.type === 'ticket')
    sub += pinned ? '<br>Route: pinned (orange line)'
      : `<br>Route: automatic (${S.upg.signage ? 'fastest line' : 'nearest with a short line'})`;

  const cost = sim.upgradeCost(st.type, st.level);
  const btns = [{ label: 'Upgrade', sub: COIN + fmt(cost), cls: 'go', cost, fn: () => sim.upgradeStation(S, st.id) }];
  if (st.type === 'ticket')
    btns.push(pinned
      ? { label: 'Clear route', cls: 'alt', fn: () => sim.setPin(S, st.id, null) }
      : { label: 'Set route', cls: 'alt', fn: () => { view.mode = 'pin'; } });
  btns.push({ label: 'Move', cls: 'plain', fn: () => { view.mode = 'move'; } });
  btns.push({ label: 'Sell', sub: '+' + COIN + fmt(sim.sellValue(S, st.type)), cls: 'danger',
    fn: () => { sim.sellStation(S, st.id); view.sel = null; } });
  return { title: `${T.name} · Lv ${st.level}`, sub, btns };
}

function standSpec(sd) {
  const linked = S.stations.some(st => st.type === 'gate' && sim.standForGate(S, st) === sd);
  const cost = sim.standUpgradeCost(sd), z = SIZES[sd.size];
  return {
    title: `Flight ${sd.n} · ${z.name} · Lv ${sd.level}`,
    sub: `${sim.seats(sd)} seats · leaves after ${z.time}s, or sooner when full · ${COIN}${fmt(sim.boardPay(S, sd))} per passenger, more when they get here fast` +
      (linked ? '' : '<br>No gate yet. Put one on the tile just beyond the nose.'),
    btns: [
      { label: 'Upgrade', sub: COIN + fmt(cost), cls: 'go', cost, fn: () => sim.upgradeStand(S, sd.id) },
      { label: 'Sell', sub: '+' + COIN + fmt(sim.sellValue(S, 'stand')), cls: 'danger',
        fn: () => { sim.sellStand(S, sd.id); view.sel = null; } },
    ],
  };
}

const MOODS = ['Fed up', 'Impatient', 'Content', 'Happy'];

// What a tapped passenger is doing, in words.
function paxSpec(p) {
  const want = ['a ticket desk', 'security', 'a gate'][p.stage];
  const st = p.targetId != null && p.stage < 3 ? sim.stationById(S, p.targetId) : null;
  const eating = st && st.type === 'food';
  const extra = st && { food: 'a restaurant', wc: 'a restroom', shop: 'a shop' }[st.type];
  let doing;
  if (p.state === 'board') doing = 'Boarding the plane';
  else if (p.state === 'serve') doing = eating ? 'Getting a meal' : extra ? `At ${extra}` : p.stage === 0 ? 'Buying a ticket' : p.stage === 1 ? 'Going through security' : 'Showing a boarding pass';
  else if (p.state === 'idle' || !st) doing = `Stuck: no way to reach ${want}`;
  else {
    const a = sim.accessOf(st);
    const near = Math.hypot(p.x - a.c - 0.5, p.y - a.r - 0.5) < 1.6;
    const slow = Math.hypot(p.vx, p.vy) < TUNE.heldUp * sim.walkSpeed(S);
    const where = extra || (st.type === 'gate' ? 'gate ' + ((sim.standForGate(S, st) || {}).n || '') : want);
    doing = (near || p.hold) && slow ? `Waiting in line at ${where}`
      : slow ? `Squeezing through a crowd on the way to ${where}` : `Walking to ${where}`;
  }
  const flight = sim.standById(S, p.flight);
  const done = ['ticket', 'security', 'gate'].slice(0, Math.min(p.stage, 3)).join(', ') || 'nothing yet';
  const age = S.time - p.born;
  return {
    title: `${KINDS[p.kind].name} passenger` + (flight ? ` for flight ${flight.n}` : ', no flight yet'),
    sub: `${doing}<br>${Math.round(age)}s in the terminal, ${Math.round(p.waited)}s of it held up · done: ${done}${p.fed ? ' · fed' : p.hungry ? ' · hungry' : ''}${p.wc ? ' · needs a restroom' : ''}${p.shopper ? ' · wants to shop' : ''}` +
      `<br>${MOODS[Math.min(3, Math.floor(sim.moodT(S, p) * 4))]}${p.anger > 0.05 ? ', ' + Math.round(p.anger * 100) + '% angry from crowding' : ''} · will pay ${(sim.moodPay(S, p) * KINDS[p.kind].pay).toFixed(2)}x`,
    btns: [],
  };
}

function renderPanel() {
  const panel = $('panel'), bar = $('bar');
  let spec = null;
  if (view.sel) {
    const kind = view.sel.kind;
    const obj = kind === 'pax' ? (view.sel.p.done ? null : view.sel.p)
      : kind === 'station' ? sim.stationById(S, view.sel.id) : sim.standById(S, view.sel.id);
    if (obj) spec = kind === 'pax' ? paxSpec(obj) : kind === 'station' ? stationSpec(obj) : standSpec(obj);
    else { view.sel = null; view.mode = null; }
  }
  panel.hidden = !spec;
  bar.hidden = !!spec;
  if (!spec) { panelKey = ''; return; }

  // Rebuild only when the content changes, so a tap never lands on a button
  // that is being replaced underneath it.
  const key = spec.title + '|' + spec.btns.map(b => b.label + (b.sub || '')).join();
  if (key !== panelKey) {
    panelKey = key;
    panelSub = spec.sub;
    panel.innerHTML = `<div class="head"><div><h3>${spec.title}</h3><p>${spec.sub}</p></div>` +
      '<button class="round" aria-label="Close">×</button></div><div class="row"></div>';
    panel.querySelector('.round').onclick = () => { view.sel = null; view.mode = null; refreshUI(); };
    const row = panel.querySelector('.row');
    panelBtns = spec.btns.map(b => {
      const el = document.createElement('button');
      el.className = `act ${b.cls || ''}`;
      el.innerHTML = b.label + (b.sub ? `<small>${b.sub}</small>` : '');
      el.onclick = () => { b.fn(); hooks.save(); refreshUI(); };
      row.appendChild(el);
      return { el, cost: b.cost };
    });
  }
  const text = panel.querySelector('p');
  if (panelSub !== spec.sub) { panelSub = spec.sub; text.innerHTML = spec.sub; }
  for (const b of panelBtns) if (b.cost != null) b.el.disabled = S.money < b.cost;
}

// ---------- upgrades sheet ----------

function renderUpgrades() {
  if ($('sheet').hidden) return;
  const list = $('upgList');
  const key = JSON.stringify(S.upg);
  if (key !== upgKey) {
    upgKey = key;
    list.innerHTML = '';
    for (const [k, U] of Object.entries(UPGRADES)) {
      const maxed = sim.globalMaxed(S, k);
      const row = document.createElement('div');
      row.className = 'upg';
      row.innerHTML = `<div><h4>${U.name}<span>${U.max === 1 ? '' : 'Lv ' + S.upg[k]}</span></h4><p>${U.desc}</p></div>` +
        `<button class="act go" data-key="${k}">${maxed ? 'MAX' : COIN + fmt(sim.globalCost(S, k))}</button>`;
      row.querySelector('button').onclick = () => {
        if (sim.buyUpgrade(S, k)) { hooks.save(); refreshUI(); }
      };
      list.appendChild(row);
    }
  }
  for (const b of list.querySelectorAll('button'))
    b.disabled = sim.globalMaxed(S, b.dataset.key) || S.money < sim.globalCost(S, b.dataset.key);
}

// ---------- plane options, goal and rating ----------

// Shown with the Plane tool: where it lands from, and its size.
function renderOpts() {
  const el = $('opts');
  el.hidden = view.tool !== 'stand';
  if (el.hidden) return;
  if (!sim.sizeUnlocked(S, view.standSize)) view.standSize = 1;
  const key = [view.standDir, view.standSize, S.goal].join();
  if (key === optsKey) return;
  optsKey = key;
  el.innerHTML = '';
  const chip = (label, title, on, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title;
    b.className = on ? 'on' : '';
    b.onclick = () => { fn(); refreshUI(); };
    el.appendChild(b);
  };
  DIRS.forEach((d, i) => chip(d.icon, d.name, view.standDir === i, () => { view.standDir = i; }));
  el.appendChild(document.createElement('i'));
  SIZES.forEach((z, i) => {
    if (sim.sizeUnlocked(S, i)) chip(z.name, `${z.seats} seats`, view.standSize === i, () => { view.standSize = i; });
  });
}

function renderGoal() {
  if (S.goal > goalSeen) {
    const g = GOALS[goalSeen];
    goalSeen = S.goal;
    showModal('Goal reached!', `${g.text}. Reward: ${fmt(g.reward)}.` + (g.unlocks ? ` Unlocked: ${g.unlocks}.` : ''), [{ label: 'Nice', cls: 'go' }]);
  }
  const g = GOALS[S.goal], v = g && sim.goalValue(S, g);
  $('goal').innerHTML = `<b>★ ${sim.stars(S).toFixed(1)}</b>` + (g
    ? `<span>Goal: ${g.text} (${g.stat === 'stars' ? v.toFixed(1) : fmt(Math.floor(v))}/${fmt(g.need)})</span><em>+${fmt(g.reward)}</em>`
    : '<span>All goals reached</span>');
}

// ---------- hint line ----------

function hintText() {
  if (view.mode) return null;                       // the panel already explains
  if (view.tool === 'hall') return 'Drag on the grass to lay hallway';
  if (view.tool === 'belt') return 'Drag in the direction it should carry people';
  if (view.tool === 'erase') return 'Drag over floor to remove it. Tap a station to sell it';
  if (view.tool === 'stand') return 'Pick where it lands from and its size, then tap open grass';
  if (view.tool === 'door') return 'Tap a green tile by the road. More zones, more arrivals';
  if (view.tool === 'wc') return 'Tap a green tile. Passengers who need one get angry faster';
  if (view.tool === 'shop') return 'Tap a green tile past security. Shoppers spend money there';
  if (view.tool === 'seat') return 'Tap a green tile near a gate. Waiting there stops making people angry';
  if (view.tool === 'guard') return 'Tap a green tile. No fights start near a guard';
  if (view.tool === 'fixer') return 'Tap a green tile. Smashed stations get repaired for free';
  if (view.tool === 'food') return 'Tap a green tile. Hungry passengers stop here after check-in';
  if (view.tool === 'gate') return 'Put the gate on the green tile at a plane\'s nose';
  if (view.tool === 'security') return 'Tap a green tile. People walk in at the bottom, out the top';
  if (view.tool === 'ticket') return 'Tap a green tile. People queue below the desk';
  if (view.sel) return null;
  const has = t => sim.countOf(S, t) > 0;
  if (!has('door')) return 'Start with a Drop-off zone by the road. Zoom out for more room';
  if (!has('ticket')) return 'Lay some Hall from the drop-off and add a Ticket desk';
  if (!has('security')) return 'Lay more hallway, then add Security';
  if (!has('stand')) return 'Place a Plane on open grass';
  if (!has('gate')) return 'Put a Gate at the plane\'s nose and connect it';
  if (S.stations.some(st => !sim.stationOk(S, st))) return '!A station cannot be reached. Connect it with hallway';
  if (S.stations.some(st => st.broken)) return '!A fight smashed a station. Tap it to repair';
  if (S.time - S.rageT < 8) return '!Passengers are storming out. That costs money';
  if (S.crowded) return '!The entrance is jammed. Passengers are being turned away';
  return null;
}

export function refreshUI() {
  $('moneyVal').textContent = fmt(S.money);
  $('incomeVal').textContent = fmt(sim.incomePerMin(S));

  for (const b of $('bar').querySelectorAll('[data-type]')) {
    const type = b.dataset.type, cost = b.querySelector('.cost');
    b.classList.toggle('on', view.tool === type);
    if (type === 'erase') continue;
    b.hidden = !sim.unlocked(S, type);
    const price = type === 'stand' ? sim.standCost(S, view.standSize) : sim.buyCost(S, type);
    cost.innerHTML = COIN + fmt(price);
    b.classList.toggle('poor', S.money < price);
  }

  renderPanel();
  renderUpgrades();
  renderOpts();
  renderGoal();

  $('adsVal').textContent = `${Math.round(sim.arrivalsPerMin(S))} / min`;

  const o = OVERLAYS[view.overlay], legend = $('legend');
  $('layerBtn').classList.toggle('on', !!o);
  legend.hidden = !o || view.tool === 'stand';
  if (o && legend.dataset.key !== view.overlay) {
    legend.dataset.key = view.overlay;
    legend.innerHTML = `<b>${o.name}</b><i></i>${o.unit}`;
  }

  const hint = hintText(), el = $('hint');
  el.hidden = !hint;
  if (hint) {
    el.classList.toggle('warn', hint[0] === '!');
    el.textContent = hint[0] === '!' ? hint.slice(1) : hint;
  }
}
