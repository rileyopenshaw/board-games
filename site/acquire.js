// Acquire: lobby and game screen. Rules live in acquire-engine.js; the server is the acquire function.
import * as A from './acquire-engine.js';
import { ACQ_DEV_FUNCTION } from './config.js';

let C = null; // { sb, player, $app, esc, toast, openSheet, closeSheet, confirmSheet, IS_DEV }
let st = null; // the open game
let lobbyCh = null;
const esc = (s) => C.esc(s);
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const corpName = (c) => A.CORP[c].name;

async function call(op, body = {}) {
  const fn = C.IS_DEV ? ACQ_DEV_FUNCTION || 'acquire-dev' : 'acquire';
  const { data, error } = await C.sb.functions.invoke(fn, { body: { op, ...body, player: C.player.id } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function acqCleanup() {
  if (lobbyCh) { C.sb.removeChannel(lobbyCh); lobbyCh = null; }
  if (st) { st.dead = true; if (st.ch) C.sb.removeChannel(st.ch); st = null; }
  document.body.classList.remove('inacq');
  document.querySelectorAll('.acqfly').forEach((e) => e.remove());
}

// ================================================================ tower pieces
// Drawn three-quarter on, base centre at (0,0), about 20 units wide. Heights follow the price tier:
// Sackson and Zeta are low, Hydra, Fusion and America are middle, Phoenix and Quantum are towers.
function prism(x, y, w, h, d, c) {
  const dx = d * 0.55, dy = -d * 0.45, t = y - h;
  return `<path d="M${x + w} ${y} l${dx} ${dy} V${t + dy} L${x + w} ${t} Z" fill="${c.dark}"/>`
    + `<path d="M${x} ${t} H${x + w} l${dx} ${dy} H${x + dx} Z" fill="${c.light}"/>`
    + `<rect x="${x}" y="${t}" width="${w}" height="${h}" fill="${c.color}"/>`;
}
const ribs = (x1, y1, x2, y2, n, col, op = 0.35) => {
  let s = '';
  for (let i = 1; i < n; i++) { const f = i / n; s += `<path d="M${x1 + (x2 - x1) * f} ${y1} V${y2}" stroke="${col}" stroke-width=".5" opacity="${op}"/>`; }
  return s;
};
const hlines = (x1, x2, ys, col, op = 0.3) => ys.map((y) => `<path d="M${x1} ${y} H${x2}" stroke="${col}" stroke-width=".5" opacity="${op}"/>`).join('');

export function towerArt(corp) {
  const c = A.CORP[corp];
  const shadow = `<ellipse cx="2" cy="0.5" rx="13" ry="3.2" fill="rgba(20,10,40,.28)"/>`;
  switch (corp) {
    case 'sackson': { // a little house with a ribbed gable roof
      const dx = 4.4, dy = -3.6;
      return shadow + prism(-9, 0, 14, 8, 8, c)
        + `<path d="M-2 -16 L5 -8 l${dx} ${dy} L${-2 + dx} ${-16 + dy} Z" fill="${c.dark}"/>`
        + ribs(-2, -16, 5, -8, 1, '#000')
        + [1, 2, 3, 4, 5].map((i) => `<path d="M${-2 + i * 1.2} ${-16 + i * 1.4} l${dx} ${dy}" stroke="${c.light}" stroke-width=".55" opacity=".6"/>`).join('')
        + `<path d="M-9 -8 L-2 -16 L5 -8 Z" fill="${c.color}"/><path d="M-9 -8 L-2 -16 L5 -8" fill="none" stroke="${c.dark}" stroke-width=".6"/>`
        + `<rect x="-3.4" y="-5.2" width="2.8" height="5.2" fill="${c.dark}" opacity=".55"/>`;
    }
    case 'zeta': { // a quonset hut on a slab
      const dx = 4.4, dy = -3.6;
      return shadow + prism(-10, 0, 17, 2.6, 8, c)
        + `<path d="M${-8.5 + dx} ${-2.6 + dy} A7.4 7.4 0 0 1 ${5.8 + dx} ${-2.6 + dy} Z" fill="${c.dark}"/>`
        + `<path d="M-1.35 -10 l${dx} ${dy} L${5.8 + dx} ${-2.6 + dy} L5.8 -2.6 Z" fill="${c.light}"/>`
        + `<path d="M-8.5 -2.6 A7.15 7.4 0 0 1 5.8 -2.6 Z" fill="${c.color}"/>`
        + [0.25, 0.5, 0.75].map((f) => `<path d="M${-1.35 + dx * f} ${-10 + dy * f} L${5.8 + dx * f} ${-2.6 + dy * f}" stroke="${c.dark}" stroke-width=".5" opacity=".45"/>`).join('')
        + `<path d="M-6.5 -2.6 A5.2 5.4 0 0 1 3.8 -2.6" fill="none" stroke="${c.dark}" stroke-width=".6" opacity=".6"/>`;
    }
    case 'hydra': { // a tall block with a steep textured roof
      const dx = 4.4, dy = -3.6;
      let dots = '';
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) dots += `<circle cx="${-1.4 + i * 1.08 + j * 1.3}" cy="${-26.5 + i * 1.6 - j * 1.1}" r=".38" fill="${c.light}" opacity=".7"/>`;
      return shadow + prism(-8, 0, 12, 16, 8, c)
        + `<path d="M-2 -27 L4 -16 l${dx} ${dy} L${-2 + dx} ${-27 + dy} Z" fill="${c.dark}"/>` + dots
        + `<path d="M-8 -16 L-2 -27 L4 -16 Z" fill="${c.color}"/><path d="M-8 -16 L-2 -27 L4 -16" fill="none" stroke="${c.dark}" stroke-width=".6"/>`
        + `<rect x="-3" y="-14" width="2" height="12" fill="${c.dark}" opacity=".3"/><rect x="-.4" y="-14" width="2" height="12" fill="${c.dark}" opacity=".3"/>`;
    }
    case 'fusion': { // a stepped block with a ribbed drum on top
      const dx = 3.6, dy = -3;
      return shadow + prism(-9, 0, 15, 5, 9, c) + prism(-7.5, -5, 12, 11, 7, c)
        + `<path d="M-6.5 -16 Q-1.5 -27 3.5 -16 l${dx} ${dy} Q${-1.5 + dx} ${-27 + dy} ${-6.5 + dx} ${-16 + dy} Z" fill="${c.dark}"/>`
        + `<path d="M-6.5 -16 Q-1.5 -27 3.5 -16 Z" fill="${c.color}"/>`
        + [0.3, 0.55, 0.8].map((f) => `<path d="M${-6.5 + dx * f} ${-16 + dy * f} Q${-1.5 + dx * f} ${-27 + dy * f} ${3.5 + dx * f} ${-16 + dy * f}" fill="none" stroke="${c.light}" stroke-width=".7" opacity=".7"/>`).join('')
        + hlines(-7.5, 4.5, [-8, -11, -14], c.dark);
    }
    case 'america': { // a factory block with tanks and stacks
      const cyl = (x, base, h, r) => `<rect x="${x - r}" y="${base - h}" width="${2 * r}" height="${h}" fill="${c.color}"/><rect x="${x + r * 0.2}" y="${base - h}" width="${r * 0.8}" height="${h}" fill="${c.dark}" opacity=".45"/><ellipse cx="${x}" cy="${base - h}" rx="${r}" ry="${r * 0.45}" fill="${c.light}"/><ellipse cx="${x}" cy="${base - h}" rx="${r * 0.55}" ry="${r * 0.25}" fill="none" stroke="${c.dark}" stroke-width=".4"/>`;
      return shadow + prism(-9, 0, 15, 13, 9, c)
        + cyl(2.5, -16.5, 6.5, 2.2) + cyl(-5, -14.5, 9, 1.7) + cyl(-0.8, -13.3, 4.5, 2.6)
        + ribs(-9, -13, 6, -1, 6, c.dark);
    }
    case 'quantum': { // a stepped skyscraper with an antenna
      return shadow + prism(-8, 0, 14, 19, 8, c) + prism(-6.4, -19, 10.5, 12, 6.5, c) + prism(-4.6, -31, 7, 7, 5, c)
        + `<rect x="-1.8" y="-46" width="1.6" height="9" fill="${c.color}"/><rect x="-1.5" y="-48.5" width="1" height="3" fill="${c.dark}"/>`
        + hlines(-8, 6, [-4, -8, -12, -16], c.dark) + hlines(-6.4, 4.1, [-23, -27], c.dark);
    }
    case 'phoenix': { // the tallest: a ribbed skyscraper with a spire
      return shadow + prism(-8, 0, 14, 17, 8, c) + prism(-6.8, -17, 11.6, 13, 6.5, c) + prism(-5, -30, 8, 8, 5, c)
        + `<path d="M-2.6 -38 L-1 -38 L-.4 -51 Z" fill="${c.color}"/><path d="M-1 -38 L.4 -39.2 L-.4 -51 Z" fill="${c.dark}"/>`
        + ribs(-8, -17, 6, -1, 7, c.dark, 0.45) + ribs(-6.8, -30, 4.8, -17, 6, c.dark, 0.45);
    }
  }
  return '';
}
// Plain tower icon for tables and buttons.
export function towerIcon(corp, h = 30) {
  return `<svg class="tower" viewBox="-13 -53 28 56" height="${h}" width="${h * 0.5}" aria-hidden="true">${towerArt(corp)}</svg>`;
}

// ================================================================ the board, in 3D
// World units: each square is 10 across. X runs left to right, Y from the front edge (row I)
// to the back (row A), Z is height. A pinhole camera looks down at the board from the front.
const CAM = { x: 0, y: -66, z: 104 }, AIM = { y: 44, z: 0 }, FOC = 430;
const cam = (() => {
  const dy = AIM.y - CAM.y, dz = AIM.z - CAM.z, l = Math.hypot(dy, dz);
  const f = { y: dy / l, z: dz / l }, u = { y: -f.z, z: f.y };
  return { f, u };
})();
function P(X, Y, Z = 0) {
  const dx = X - CAM.x, dy = Y - CAM.y, dz = Z - CAM.z;
  const zc = dy * cam.f.y + dz * cam.f.z, yc = dy * cam.u.y + dz * cam.u.z;
  return [(dx * FOC) / zc, (-yc * FOC) / zc];
}
const pt = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
const poly = (ps) => 'M' + ps.map(pt).join(' L') + ' Z';
const cellXY = (t) => ({ X: -60 + A.tileCol(t) * 10, Y: (A.ROWS - 1 - A.tileRow(t)) * 10 });
const VB = (() => {
  const ps = [P(-63, -3, -4), P(63, -3, -4), P(-63, 93, 0), P(63, 93, 0), P(-56, 85, 26), P(56, 85, 26)];
  const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
  const x0 = Math.min(...xs) - 2, y0 = Math.min(...ys) - 2;
  return { x0, y0, w: Math.max(...xs) + 2 - x0, h: Math.max(...ys) + 6 - y0 };
})();

const TH = 2.8, IN = 0.7; // tile height and inset
function tileBlock(t, top, front, side, label, extra = '') {
  const { X, Y } = cellXY(t);
  const x0 = X + IN, x1 = X + 10 - IN, y0 = Y + IN, y1 = Y + 10 - IN;
  let s = '';
  if (x0 > CAM.x) s += `<path d="${poly([P(x0, y0, 0), P(x0, y1, 0), P(x0, y1, TH), P(x0, y0, TH)])}" fill="${side}"/>`;
  if (x1 < CAM.x) s += `<path d="${poly([P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, TH), P(x1, y0, TH)])}" fill="${side}"/>`;
  s += `<path d="${poly([P(x0, y0, 0), P(x1, y0, 0), P(x1, y0, TH), P(x0, y0, TH)])}" fill="${front}"/>`;
  s += `<path d="${poly([P(x0, y0, TH), P(x1, y0, TH), P(x1, y1, TH), P(x0, y1, TH)])}" fill="${top}"/>`;
  if (label) {
    const c = P(X + 5, Y + 4.6, TH), w = P(X + 10, Y + 5, TH)[0] - P(X, Y + 5, TH)[0];
    s += `<text x="${c[0].toFixed(1)}" y="${c[1].toFixed(1)}" font-size="${(w * 0.3).toFixed(1)}" text-anchor="middle" class="tlab">${label}</text>`;
  }
  return `<g class="tile" data-t="${t}">${s}${extra}</g>`;
}
function towerAt(corp, t, cls = '') {
  const { X, Y } = cellXY(t);
  const base = P(X + 5, Y + 4.2, TH), w = P(X + 10, Y + 5, TH)[0] - P(X, Y + 5, TH)[0];
  const k = (w / 20) * 1.35;
  return `<g transform="translate(${base[0].toFixed(1)} ${base[1].toFixed(1)}) scale(${k.toFixed(3)})"><g class="tw ${cls}" data-corp="${corp}">${towerArt(corp)}</g></g>`;
}

export function boardSVG(m, opts = {}) {
  let s = `<svg class="acqsvg" viewBox="${VB.x0.toFixed(1)} ${VB.y0.toFixed(1)} ${VB.w.toFixed(1)} ${VB.h.toFixed(1)}" xmlns="http://www.w3.org/2000/svg">`;
  // The board itself: a slab with a front edge, then the printed squares.
  s += `<path d="${poly([P(-63, -3, 0), P(63, -3, 0), P(63, -3, -4), P(-63, -3, -4)])}" fill="#2a1747"/>`;
  s += `<path d="${poly([P(63, -3, 0), P(63, 93, 0), P(63, 93, -4), P(63, -3, -4)])}" fill="#22123b"/><path d="${poly([P(-63, -3, 0), P(-63, 93, 0), P(-63, 93, -4), P(-63, -3, -4)])}" fill="#22123b"/>`;
  s += `<path d="${poly([P(-63, -3), P(63, -3), P(63, 93), P(-63, 93)])}" fill="#3b2463"/>`;
  s += `<path d="${poly([P(-61, -1), P(61, -1), P(61, 91), P(-61, 91)])}" fill="#d6cfe2"/>`;
  for (let t = 0; t < A.NTILES; t++) {
    const { X, Y } = cellXY(t);
    const q = [P(X + 0.5, Y + 0.5), P(X + 9.5, Y + 0.5), P(X + 9.5, Y + 9.5), P(X + 0.5, Y + 9.5)];
    const c = P(X + 5, Y + 4.4), w = P(X + 10, Y + 5)[0] - P(X, Y + 5)[0];
    const hot = opts.ghost === t;
    s += `<path d="${poly(q)}" class="sq${hot ? ' hot' : ''}" fill="${(A.tileRow(t) + A.tileCol(t)) % 2 ? '#e7e1ef' : '#ece7f3'}"/>`;
    if (m.board[t] == null) s += `<text x="${c[0].toFixed(1)}" y="${c[1].toFixed(1)}" font-size="${(w * 0.27).toFixed(1)}" text-anchor="middle" class="slab">${A.tileName(t)}</text>`;
  }
  // Pieces back to front, outer columns first, so nearer pieces cover farther ones.
  const order = [...Array(A.NTILES).keys()].filter((t) => m.board[t] != null || opts.ghost === t)
    .sort((a, b) => cellXY(b).Y - cellXY(a).Y || Math.abs(cellXY(b).X + 5) - Math.abs(cellXY(a).X + 5));
  const hqAt = Object.fromEntries(Object.entries(m.hq).filter(([, t]) => t != null).map(([c, t]) => [t, c]));
  for (const t of order) {
    const x = m.board[t];
    if (x == null) { // the tile you are thinking of playing, hovering above its square
      s += `<g class="ghost">${tileBlock(t, '#fffaf0', '#d8cdb6', '#c9bda4', A.tileName(t))}</g>`;
      continue;
    }
    const c = x ? A.CORP[x] : null;
    s += c ? tileBlock(t, c.color, c.dark, c.dark, '') : tileBlock(t, '#f6f0e2', '#cfc4ab', '#bdb196', A.tileName(t));
    if (hqAt[t]) s += towerAt(hqAt[t], t);
  }
  return s + '</svg>';
}

// ================================================================ screen
function seatName(s) { return st.pub.seats[s]?.name ?? 'Someone'; }
function mySeats(pub) { return pub.seats.map((x, i) => (x.pid === C.player.id ? i : -1)).filter((i) => i >= 0); }
// The seat whose tiles and decisions this screen shows.
function viewSeat() {
  const pub = st.pub, mine = mySeats(pub);
  if (!mine.length) return null;
  if (mine.length === 1) return mine[0];
  const w = A.waitingOn(pub);
  return w != null && mine.includes(w) ? w : mine[0];
}
const canAct = () => st && st.shown === st.pub.seq && st.pub.phase !== 'over' && mySeats(st.pub).includes(A.waitingOn(st.pub)) && !st.sending;

export async function acqGame(ctx, id) {
  C = ctx;
  document.body.classList.add('inacq');
  C.$app.innerHTML = `<div class="acq"><div class="acqload">Opening the game…</div></div>`;
  const { data: row, error } = await C.sb.from('acq_games').select('*').eq('id', id).maybeSingle();
  if (!row || error) { C.$app.innerHTML = `<div class="acq"><div class="acqload">That game was not found. <a href="#acquire">Back to the lobby</a></div></div>`; return; }
  if (row.status === 'waiting' || row.status === 'cancelled') { location.hash = '#acquire'; return; }
  st = { id, row, pub: row.pub, hands: {}, shown: 0, model: null, busy: false, sel: null, cart: [], disp: { sell: 0, trade: 0 }, endGame: false, skip: false, cap: '' };
  // Catch up from where this device last looked, or from your own last move.
  const key = 'acq-seen-' + id;
  let seen = Number(localStorage.getItem(key) || 0);
  if (!seen) {
    const mine = mySeats(st.pub);
    const last = [...st.pub.log].reverse().find((e) => mine.includes(e.seat) && ['place', 'buy', 'dispose', 'found', 'pass'].includes(e.t));
    seen = last && !row.test ? last.n : 0;
  }
  st.shown = Math.min(seen, st.pub.seq);
  st.model = A.modelAt(st.pub, st.shown);
  await loadHands();
  renderShell();
  st.ch = C.sb.channel('acq-' + id)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'acq_games', filter: `id=eq.${id}` }, (p) => { if (st && st.id === id && p.new.pub && p.new.pub.seq >= st.pub.seq) { st.pub = p.new.pub; st.row = p.new; play(); } })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'acq_hands', filter: `game_id=eq.${id}` }, (p) => { if (st && p.new) { st.hands[p.new.seat] = p.new.tiles; if (!st.busy) renderPanel(); } })
    .subscribe();
  play();
}

async function loadHands() {
  const { data } = await C.sb.from('acq_hands').select('seat, tiles').eq('game_id', st.id);
  for (const h of data || []) st.hands[h.seat] = h.tiles;
}

function renderShell() {
  const pub = st.pub;
  C.$app.innerHTML = `<div class="acq">
    <div class="acqtop"><a class="acqback" href="#acquire" aria-label="Back to the lobby"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 4 L7 12 L15 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
      <div class="acqbrand">ACQUIRE</div><button class="acqcardbtn" id="acqcard">Info card</button></div>
    <div class="acqboard" id="acqboard"></div>
    <div class="acqcap" id="acqcap"></div>
    <div class="acqpanel" id="acqpanel"></div>
    <div class="acqledger" id="acqledger"></div>
    <div class="acqfoot">${pub.seats.length} players · ${pub.bagCount} tiles left in the pile${st.row.test ? ' · test table' : ''}</div>
  </div>`;
  document.getElementById('acqcard').onclick = infoCard;
  renderBoard(); renderLedger(); renderPanel(); setCap(statusLine());
}

function renderBoard(opts = {}) {
  const el = document.getElementById('acqboard');
  if (!el) return;
  const ghost = opts.ghost ?? (canAct() && st.pub.phase === 'place' ? st.sel : null);
  el.innerHTML = boardSVG(st.model, { ghost });
}

function setCap(html, kind = '') {
  const el = document.getElementById('acqcap');
  if (!el) return;
  el.className = 'acqcap ' + kind;
  el.innerHTML = html;
}

function statusLine() {
  const pub = st.pub;
  if (pub.phase === 'over') return `<b>Game over.</b> ${pub.result.winners.map(seatName).map(esc).join(' and ')} won.`;
  const w = A.waitingOn(pub), me = mySeats(pub).includes(w);
  const who = me ? (mySeats(pub).length > 1 ? `${esc(seatName(w))}, your` : 'Your') : `${esc(seatName(w))}'s`;
  const what = { place: 'turn: place a tile', found: 'turn: name the new corporation', survivor: 'merger: pick which corporation survives', defunct: 'merger: pick which corporation is acquired first', buy: 'turn: buy up to three shares', dispose: pub.phase === 'dispose' ? `move: ${corpName(pub.merge.current.corp)} shares to sell, trade or keep` : '' }[pub.phase];
  return `${me ? '<span class="dot"></span>' : ''}${who} ${what}`;
}

// ---------------------------------------------------------------- the exchange: prices, bank and everyone's holdings
function renderLedger(flash = {}) {
  const el = document.getElementById('acqledger');
  if (!el) return;
  const m = st.model, pub = st.pub;
  const buying = canAct() && pub.phase === 'buy';
  const cartN = (c) => st.cart.filter((x) => x === c).length;
  const sizes = Object.fromEntries(A.CORPS.map((c) => [c.id, A.chainSize(m.board, c.id)]));
  const live = (c) => m.hq[c] != null;
  const w = A.waitingOn(pub);
  let h = `<table class="ledger"><thead><tr><th class="lab"></th>${A.CORPS.map((c) => `<th class="ch" data-corp="${c.id}" style="--c:${c.color};--d:${c.dark}">${towerIcon(c.id, 26)}<span>${c.name}</span></th>`).join('')}<th class="cash">Cash</th></tr></thead><tbody>`;
  h += `<tr class="info"><td class="lab">Tiles</td>${A.CORPS.map((c) => `<td>${live(c.id) ? `${sizes[c.id]}${sizes[c.id] >= A.SAFE ? '<i class="safe" title="Safe">SAFE</i>' : ''}` : '<span class="off">-</span>'}</td>`).join('')}<td></td></tr>`;
  h += `<tr class="info"><td class="lab">Price</td>${A.CORPS.map((c) => `<td>${live(c.id) ? A.price(c.id, sizes[c.id]) : '<span class="off">-</span>'}</td>`).join('')}<td></td></tr>`;
  h += `<tr class="bank"><td class="lab">Bank</td>${A.CORPS.map((c) => `<td data-bank="${c.id}">${m.bank[c.id] - cartN(c.id)}</td>`).join('')}<td></td></tr>`;
  pub.seats.forEach((s, i) => {
    const lead = (c) => { const n = m.stock[i][c]; return n > 0 && pub.seats.every((_, j) => j === i || m.stock[j][c] < n); };
    const spend = buying && i === w ? st.cart.reduce((a, c) => a + A.price(c, sizes[c]), 0) : 0;
    h += `<tr class="pl${i === w && pub.phase !== 'over' ? ' now' : ''}${s.pid === C.player.id ? ' me' : ''}" data-seat="${i}"><td class="lab"><span class="pn">${esc(s.name)}</span></td>`
      + A.CORPS.map((c) => { const n = m.stock[i][c.id] + (buying && i === w ? cartN(c.id) : 0); return `<td data-st="${i}-${c.id}" class="${lead(c.id) ? 'lead' : ''}${buying && i === w && cartN(c.id) ? ' cart' : ''}">${n || ''}</td>`; }).join('')
      + `<td class="cash" data-cash="${i}">${money(m.money[i] - spend)}</td></tr>`;
  });
  if (buying) {
    const left = pub.money[w] - st.cart.reduce((a, c) => a + A.price(c, sizes[c]), 0);
    h += `<tr class="buyrow"><td class="lab">Buy</td>${A.CORPS.map((c) => {
      const ok = live(c.id) && st.cart.length < A.MAX_BUY && pub.bank[c.id] - cartN(c.id) > 0 && A.price(c.id, sizes[c.id]) <= left;
      return `<td><button class="plus" data-buy="${c.id}" ${ok ? '' : 'disabled'} style="--c:${A.CORP[c.id].color}" aria-label="Buy ${A.CORP[c.id].name}">+</button></td>`;
    }).join('')}<td></td></tr>`;
  }
  h += '</tbody></table>';
  el.innerHTML = h;
  el.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => { st.cart.push(b.dataset.buy); renderLedger(); renderPanel(); }));
  for (const [sel, cls] of Object.entries(flash)) el.querySelectorAll(sel).forEach((x) => { x.classList.remove(cls); void x.offsetWidth; x.classList.add(cls); });
}

// ---------------------------------------------------------------- your tiles and decisions
function describe(t) {
  const p = A.placement(st.pub, t);
  switch (p.kind) {
    case 'lone': return 'Places a lone building.';
    case 'found': return 'Founds a new corporation.';
    case 'grow': return `Grows ${corpName(p.corp)}.`;
    case 'merge': return `Merges ${p.chains.map(corpName).join(' and ')}.`;
    case 'dead': return 'Would merge two safe corporations. It will be swapped out.';
    case 'blocked': return 'No corporation is free to found yet.';
  }
  return '';
}

function renderPanel() {
  const el = document.getElementById('acqpanel');
  if (!el || !st) return;
  const pub = st.pub;
  if (st.busy) {
    el.innerHTML = st.catching ? `<div class="catch"><span>Catching you up: ${st.catching} move${st.catching === 1 ? '' : 's'}</span><button class="acqbtn ghost small" id="skip">Skip to now</button></div>` : '';
    const sk = document.getElementById('skip');
    if (sk) sk.onclick = () => { st.skip = true; };
    return;
  }
  if (pub.phase === 'over') { el.innerHTML = resultsHTML(); return; }
  const seat = viewSeat();
  const act = canAct();
  const hand = seat != null ? st.hands[seat] || [] : [];
  const handHTML = (pickable) => `<div class="hand">${[...hand].sort((a, b) => a - b).map((t) => {
    const k = A.placement(pub, t).kind, bad = k === 'dead' || k === 'blocked';
    return `<button class="htile${st.sel === t ? ' sel' : ''}${bad ? ' bad' : ''}" data-t="${t}" ${pickable ? '' : 'disabled'}><b>${A.tileName(t)}</b></button>`;
  }).join('')}</div>`;
  let h = '';
  const ph = pub.phase;
  if (act && ph === 'place') {
    const any = hand.some((t) => A.playable(pub, t));
    h += `<div class="ptitle">${mySeats(pub).length > 1 ? `${esc(seatName(seat))}: ` : ''}Place a tile</div>` + handHTML(true);
    if (st.sel != null && hand.includes(st.sel)) {
      const ok = A.playable(pub, st.sel);
      h += `<div class="pdesc">${A.tileName(st.sel)}: ${describe(st.sel)}</div><button class="acqbtn" id="place" ${ok ? '' : 'disabled'}>Place ${A.tileName(st.sel)}</button>`;
    } else if (!any) h += `<div class="pdesc">None of your tiles can be played right now.</div><button class="acqbtn" id="pass">Skip placing and buy shares</button>`;
    else h += `<div class="pdesc muted">Tap a tile to see where it goes.</div>`;
  } else if (act && ph === 'found') {
    h += `<div class="ptitle">You founded a corporation. Name it:</div><div class="corpick">${A.CORPS.filter((c) => pub.hq[c.id] == null).map((c) => `<button class="cpk" data-found="${c.id}" style="--c:${c.color};--d:${c.dark}">${towerIcon(c.id, 40)}<b>${c.name}</b><small>${['Low', 'Middle', 'High'][c.tier]} price · ${pub.bank[c.id]} shares</small></button>`).join('')}</div>`;
  } else if (act && (ph === 'survivor' || ph === 'defunct')) {
    const list = ph === 'survivor' ? pub.merge.sizes : pub.merge.left;
    const top = list.filter((x) => x.size === list[0].size);
    h += `<div class="ptitle">${ph === 'survivor' ? 'These are tied for largest. Which one survives?' : 'These acquired corporations are tied. Which is settled first?'}</div><div class="corpick">${top.map((x) => `<button class="cpk" data-${ph}="${x.corp}" style="--c:${A.CORP[x.corp].color};--d:${A.CORP[x.corp].dark}">${towerIcon(x.corp, 40)}<b>${corpName(x.corp)}</b><small>${x.size} tiles</small></button>`).join('')}</div>`;
  } else if (act && ph === 'dispose') {
    const w = A.waitingOn(pub), d = pub.merge.current, sv = pub.merge.survivor;
    const have = pub.stock[w][d.corp], pr = A.price(d.corp, d.size);
    const D = st.disp;
    D.sell = Math.min(D.sell, have); D.trade = Math.min(D.trade, have - D.sell, 2 * pub.bank[sv]); D.trade -= D.trade % 2;
    const keep = have - D.sell - D.trade;
    const row = (k, label, sub, n, canUp) => `<div class="drow"><div><b>${label}</b><small>${sub}</small></div><div class="step"><button data-d="${k}" data-v="-1" ${n ? '' : 'disabled'}>-</button><span>${n}</span><button data-d="${k}" data-v="1" ${canUp ? '' : 'disabled'}>+</button></div></div>`;
    h += `<div class="ptitle">${mySeats(pub).length > 1 ? `${esc(seatName(w))}: ` : ''}${corpName(d.corp)} was acquired by ${corpName(sv)}</div>
      <div class="pdesc">You hold ${have} ${corpName(d.corp)} share${have === 1 ? '' : 's'}. Decide what to do with them.</div>
      <div class="dispose">${row('sell', 'Sell', `${money(pr)} each`, D.sell, D.sell + D.trade < have)}${row('trade', 'Trade', `2 for 1 ${corpName(sv)} (${pub.bank[sv]} left)`, D.trade, D.sell + D.trade + 2 <= have && D.trade / 2 < pub.bank[sv])}
      <div class="drow"><div><b>Keep</b><small>in case ${corpName(d.corp)} is founded again</small></div><div class="step"><span>${keep}</span></div></div></div>
      <div class="pdesc">You get ${money(D.sell * pr)}${D.trade ? ` and ${D.trade / 2} ${corpName(sv)} share${D.trade === 2 ? '' : 's'}` : ''}.</div>
      <button class="acqbtn" id="dispose">Confirm</button>`;
  } else if (act && ph === 'buy') {
    const sizes = (c) => A.chainSize(pub.board, c);
    const total = st.cart.reduce((a, c) => a + A.price(c, sizes(c)), 0);
    const anyLive = A.activeCorps(pub).length > 0;
    h += `<div class="ptitle">${mySeats(pub).length > 1 ? `${esc(seatName(A.waitingOn(pub)))}: ` : ''}Buy up to three shares</div>`;
    h += st.cart.length
      ? `<div class="cartl">${st.cart.map((c, i) => `<button class="chip" data-un="${i}" style="--c:${A.CORP[c].color}">${corpName(c)} ${A.price(c, sizes(c))} ✕</button>`).join('')}</div><div class="pdesc">Total ${money(total)}. Tap a share to put it back.</div>`
      : `<div class="pdesc muted">${anyLive ? 'Tap a corporation to add a share.' : 'No corporations on the board yet.'}</div>`;
    if (anyLive) {
      const left = pub.money[A.waitingOn(pub)] - total;
      h += `<div class="buys">${A.activeCorps(pub).map((c) => { const p = A.price(c, sizes(c)), inCart = st.cart.filter((x) => x === c).length, bank = pub.bank[c] - inCart;
        const ok = st.cart.length < A.MAX_BUY && bank > 0 && p <= left;
        return `<button class="bb" data-buy="${c}" ${ok ? '' : 'disabled'} style="--c:${A.CORP[c].color};--d:${A.CORP[c].dark}">${towerIcon(c, 30)}<span><b>${corpName(c)}</b><small>${money(p)} · ${bank} left</small></span></button>`; }).join('')}</div>`;
    }
    h += `<button class="acqbtn" id="buy">${st.cart.length ? `Buy for ${money(total)} and end turn` : 'End turn without buying'}</button>`;
    if (A.canEnd(pub)) h += `<button class="acqbtn end" id="endgame">${st.cart.length ? 'Buy and end the game' : 'End the game now'}</button><div class="pdesc muted">The game can end: ${A.activeCorps(pub).some((c) => sizes(c) >= A.END_SIZE) ? 'a corporation has 41 or more tiles.' : 'every corporation on the board is safe.'}</div>`;
  } else {
    h += `<div class="ptitle muted">${statusLine()}</div>`;
    if (seat != null) h += `<div class="sub">Your tiles</div>` + handHTML(false);
  }
  el.innerHTML = h;
  el.querySelectorAll('.htile:not([disabled])').forEach((b) => (b.onclick = () => { const t = +b.dataset.t; st.sel = st.sel === t ? null : t; renderBoard(); renderPanel(); }));
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  on('place', () => send({ t: 'place', tile: st.sel }));
  on('pass', () => send({ t: 'pass' }));
  el.querySelectorAll('[data-found]').forEach((b) => (b.onclick = () => send({ t: 'found', corp: b.dataset.found })));
  el.querySelectorAll('[data-survivor]').forEach((b) => (b.onclick = () => send({ t: 'survivor', corp: b.dataset.survivor })));
  el.querySelectorAll('[data-defunct]').forEach((b) => (b.onclick = () => send({ t: 'defunct', corp: b.dataset.defunct })));
  el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { st.disp[b.dataset.d] += (b.dataset.d === 'trade' ? 2 : 1) * +b.dataset.v; renderPanel(); }));
  on('dispose', () => send({ t: 'dispose', sell: st.disp.sell, trade: st.disp.trade }));
  el.querySelectorAll('[data-un]').forEach((b) => (b.onclick = () => { st.cart.splice(+b.dataset.un, 1); renderLedger(); renderPanel(); }));
  el.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => { st.cart.push(b.dataset.buy); renderLedger(); renderPanel(); }));
  on('buy', () => send({ t: 'buy', corps: st.cart }));
  on('endgame', () => C.confirmSheet('End the game now? Final bonuses are paid and every share is sold to the bank.', 'End the game', () => send({ t: 'buy', corps: st.cart, end: true })));
}

async function send(cmd) {
  if (st.sending) return;
  st.sending = true;
  renderPanel();
  try {
    await call('act', { gameId: st.id, cmd });
    st.sel = null; st.cart = []; st.disp = { sell: 0, trade: 0 };
    // Do not wait for the live update: fetch the new state now so your own move animates at once.
    const { data } = await C.sb.from('acq_games').select('*').eq('id', st.id).single();
    st.sending = false;
    if (data && st && data.pub.seq >= st.pub.seq) { st.pub = data.pub; st.row = data; }
    await loadHands();
    play();
  } catch (e) {
    st.sending = false;
    C.toast(e.message);
    renderPanel();
  }
}

// ================================================================ animations
// Each event in the game log plays in turn. Your own moves play a little faster.
async function play() {
  if (!st || st.busy) return;
  if (st.shown >= st.pub.seq) { finish(); return; }
  st.busy = true; st.skip = false;
  const id = st.id;
  const pending = st.pub.log.filter((e) => e.n > st.shown);
  const important = pending.filter((e) => !['draw', 'turn'].includes(e.t)).length;
  st.catching = important > 3 ? important : 0;
  renderPanel();
  while (st && st.id === id && !st.dead && st.shown < st.pub.seq) {
    const e = st.pub.log[st.shown];
    if (!e || e.n !== st.shown + 1) { st.model = A.modelAt(st.pub, st.pub.seq); st.shown = st.pub.seq; break; }
    if (st.skip || reduce()) { A.applyEvent(st.model, e); st.shown = e.n; continue; }
    await animate(e);
    if (!st || st.dead) return;
    st.shown = e.n;
    if (st.catching) { st.catching = Math.max(0, st.pub.log.filter((x) => x.n > st.shown && !['draw', 'turn'].includes(x.t)).length); renderPanel(); }
  }
  if (!st || st.id !== id) return;
  st.busy = false; st.catching = 0;
  finish();
  if (st.shown < st.pub.seq) play();
}

function finish() {
  if (!st) return;
  try { localStorage.setItem('acq-seen-' + st.id, String(st.shown)); } catch {}
  renderBoard(); renderLedger(); renderPanel(); setCap(statusLine(), canAct() ? 'you' : '');
  const f = document.querySelector('.acqfoot');
  if (f) f.textContent = `${st.pub.seats.length} players · ${st.pub.bagCount} tiles left in the pile${st.row.test ? ' · test table' : ''}`;
}

const svgEl = () => document.querySelector('#acqboard svg');
const tileEl = (t) => svgEl()?.querySelector(`.tile[data-t="${t}"]`);
function anim(el, frames, o) { if (!el) return Promise.resolve(); return el.animate(frames, { fill: 'none', ...o }).finished.catch(() => {}); }

async function animate(e) {
  const mine = mySeats(st.pub).includes(e.seat) && !st.catching;
  const k = mine ? 0.7 : 1;
  const m = st.model;
  const name = (s) => esc(seatName(s));
  const cname = (c) => `<b style="color:${A.CORP[c].dark}">${corpName(c)}</b>`;
  switch (e.t) {
    case 'start': {
      setCap('Each player draws a tile. The one nearest 1A goes first.', 'big');
      renderBoard({ ghost: null });
      for (const d of e.draws) {
        A.applyEvent(m, { t: 'place', tile: d.tile });
        renderBoard({ ghost: null });
        await dropTile(d.tile);
        setCap(`${name(d.seat)} drew ${A.tileName(d.tile)}.`);
        await sleep(450 * k);
      }
      A.applyEvent(m, e);
      renderLedger({ '[data-cash]': 'pulse' });
      setCap(`Everyone starts with ${money(e.money)}. ${name(e.first)} drew closest to 1A and goes first.`, 'big');
      await sleep(1800 * k);
      return;
    }
    case 'place': {
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      setCap(`${name(e.seat)} placed ${A.tileName(e.tile)}.`);
      await dropTile(e.tile);
      await sleep(350 * k);
      return;
    }
    case 'pass': setCap(`${name(e.seat)} has no tile that can be played.`); await sleep(1000 * k); return;
    case 'found': {
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      setCap(`${name(e.seat)} founded ${cname(e.corp)}${e.stock ? ' and gets a free share' : ` and gets ${money(e.cash)} since no shares were left`}.`, 'big');
      await ripple(e.tiles, e.hq, 90 * k);
      await anim(svgEl()?.querySelector(`.tw[data-corp="${e.corp}"]`), [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.12)', offset: 0.7 }, { transform: 'scaleY(1)' }], { duration: 700 * k, easing: 'cubic-bezier(.3,.8,.3,1)' });
      if (e.stock) { renderLedger(); await flyShare(e.corp, `[data-bank="${e.corp}"]`, `[data-st="${e.seat}-${e.corp}"]`, 650 * k); }
      renderLedger({ [`[data-st="${e.seat}-${e.corp}"]`]: 'pulse', [`[data-bank="${e.corp}"]`]: 'pulse' });
      if (e.cash) floatMoney(e.seat, e.cash);
      await sleep(700 * k);
      return;
    }
    case 'grow': {
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      renderLedger({ [`.ch[data-corp="${e.corp}"]`]: 'pulse' });
      if (e.tiles.length) await ripple(e.tiles, e.tiles[0], 70 * k);
      setCap(`${cname(e.corp)} grows to ${A.chainSize(m.board, e.corp)} tiles.`);
      await sleep(500 * k);
      return;
    }
    case 'merge': {
      setCap(`<b>Merger!</b> ${cname(e.survivor)} acquires ${e.defuncts.map((d) => `${cname(d.corp)} (${d.size} tiles)`).join(' and ')}.`, 'big merge');
      await mergeCard(e, 2000 * k);
      return;
    }
    case 'bonus': {
      A.applyEvent(m, e);
      const role = { first: 'primary', second: 'secondary', both: 'primary and secondary', tiedfirst: 'tied for primary', tiedsecond: 'tied for secondary' };
      setCap(e.pays.length ? `${cname(e.corp)} bonuses: ${e.pays.map((p) => `${name(p.seat)} ${money(p.amt)} (${role[p.role]})`).join(', ')}.` : `Nobody held ${cname(e.corp)} shares, so no bonuses.`, 'big');
      renderLedger();
      e.pays.forEach((p, i) => setTimeout(() => floatMoney(p.seat, p.amt), i * 260));
      await sleep((1400 + e.pays.length * 300) * k);
      return;
    }
    case 'absorb': {
      await anim(svgEl()?.querySelector(`.tw[data-corp="${e.from}"]`), [{ transform: 'none', opacity: 1 }, { transform: 'scaleY(0.05)', opacity: 0.2 }], { duration: 650 * k, easing: 'ease-in', fill: 'forwards' });
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      setCap(`${cname(e.from)} tiles become part of ${cname(e.corp)}.`);
      await ripple(e.tiles, e.tiles[0], 55 * k);
      renderLedger();
      await sleep(350 * k);
      return;
    }
    case 'dispose': {
      A.applyEvent(m, e);
      const bits = [];
      if (e.sell) bits.push(`sold ${e.sell} for ${money(e.sell * e.price)}`);
      if (e.trade) bits.push(`traded ${e.trade} for ${e.trade / 2} ${corpName(e.survivor)}`);
      if (e.keep) bits.push(`kept ${e.keep}`);
      setCap(`${name(e.seat)} ${bits.join(', ') || 'kept their shares'}.`);
      renderLedger();
      if (e.trade) await flyShare(e.survivor, `[data-bank="${e.survivor}"]`, `[data-st="${e.seat}-${e.survivor}"]`, 600 * k);
      if (e.sell) floatMoney(e.seat, e.sell * e.price);
      renderLedger({ [`[data-st="${e.seat}-${e.corp}"]`]: 'pulse', [`[data-st="${e.seat}-${e.survivor}"]`]: 'pulse' });
      await sleep(900 * k);
      return;
    }
    case 'buy': {
      setCap(`${name(e.seat)} bought ${countList(e.buys.map((b) => b.corp))} for ${money(e.total)}.`);
      for (const b of e.buys) {
        A.applyEvent(m, { t: 'buy', seat: e.seat, buys: [b] });
        renderLedger();
        await flyShare(b.corp, `[data-bank="${b.corp}"]`, `[data-st="${e.seat}-${b.corp}"]`, 520 * k);
        renderLedger({ [`[data-st="${e.seat}-${b.corp}"]`]: 'pulse' });
      }
      floatMoney(e.seat, -e.total);
      await sleep(500 * k);
      return;
    }
    case 'draw': {
      A.applyEvent(m, e);
      if (e.dead.length) { setCap(`${name(e.seat)} swapped out ${e.dead.map(A.tileName).join(', ')}: ${e.dead.length > 1 ? 'they' : 'it'} would merge two safe corporations.`); await sleep(1500 * k); }
      return;
    }
    case 'turn': {
      setCap(`${name(e.seat)}'s turn.`);
      renderLedger();
      await sleep(400 * k);
      return;
    }
    case 'endcall': {
      setCap(e.seat == null ? 'No one can play another tile. The game ends.' : `${name(e.seat)} ends the game!`, 'big merge');
      await sleep(1600);
      return;
    }
    case 'final': {
      setCap('Final bonuses are paid for every corporation on the board.', 'big');
      for (const b of e.bonuses) {
        A.applyEvent(m, { t: 'bonus', pays: b.pays });
        renderLedger({ [`.ch[data-corp="${b.corp}"]`]: 'pulse' });
        b.pays.forEach((p) => floatMoney(p.seat, p.amt));
        await sleep(900);
      }
      setCap('Everyone sells their shares back to the bank.', 'big');
      for (const s of e.sales) { m.money[s.seat] += s.n * s.price; m.stock[s.seat][s.corp] -= s.n; m.bank[s.corp] += s.n; }
      renderLedger({ '[data-cash]': 'pulse' });
      await sleep(1500);
      return;
    }
  }
  A.applyEvent(m, e);
}

function countList(list) {
  const n = {};
  list.forEach((c) => (n[c] = (n[c] || 0) + 1));
  return Object.entries(n).map(([c, k]) => `${k} ${corpName(c)}`).join(', ');
}

async function dropTile(t) {
  const el = tileEl(t);
  await anim(el, [{ transform: 'translateY(-34px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.75 }, { transform: 'translateY(-3px)', offset: 0.88 }, { transform: 'translateY(0)' }], { duration: 520, easing: 'cubic-bezier(.4,0,.6,1)' });
}

// Tiles flash into their new colour one after another, outward from where it started.
async function ripple(tiles, from, step) {
  const r0 = A.tileRow(from), c0 = A.tileCol(from);
  const d = (t) => Math.abs(A.tileRow(t) - r0) + Math.abs(A.tileCol(t) - c0);
  const max = Math.max(0, ...tiles.map(d));
  tiles.forEach((t) => {
    const el = tileEl(t);
    if (el) el.animate([{ transform: 'translateY(0)', filter: 'brightness(1.6)' }, { transform: 'translateY(-4px)', filter: 'brightness(1.25)', offset: 0.4 }, { transform: 'translateY(0)', filter: 'none' }], { duration: 420, delay: d(t) * step, easing: 'ease-out' });
  });
  await sleep(max * step + 420);
}

// A share card flies from the bank to a player's row.
async function flyShare(corp, fromSel, toSel, ms) {
  const a = document.querySelector(fromSel), b = document.querySelector(toSel);
  if (!a || !b) return;
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
  const c = A.CORP[corp];
  const card = document.createElement('div');
  card.className = 'acqfly';
  card.style.cssText = `left:${ra.left + ra.width / 2 - 15}px;top:${ra.top + ra.height / 2 - 20}px;--c:${c.color};--d:${c.dark}`;
  card.innerHTML = `<span>${c.name.slice(0, 1)}</span>`;
  document.body.appendChild(card);
  await card.animate([
    { transform: 'translate(0,0) scale(.6) rotate(-10deg)', opacity: 0 },
    { transform: `translate(${(rb.left - ra.left) / 2}px, ${(rb.top - ra.top) / 2 - 30}px) scale(1.15) rotate(6deg)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${rb.left - ra.left + (rb.width - ra.width) / 2}px, ${rb.top - ra.top + (rb.height - ra.height) / 2}px) scale(.7) rotate(0)`, opacity: 0.9 },
  ], { duration: ms, easing: 'cubic-bezier(.4,0,.3,1)' }).finished.catch(() => {});
  card.remove();
}

// +$5,000 rises from a player's cash.
function floatMoney(seat, amt) {
  const cell = document.querySelector(`[data-cash="${seat}"]`);
  if (!cell) return;
  cell.classList.remove('pulse'); void cell.offsetWidth; cell.classList.add('pulse');
  const r = cell.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'acqfly money' + (amt < 0 ? ' neg' : '');
  f.textContent = (amt < 0 ? '-' : '+') + money(Math.abs(amt));
  f.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top}px`;
  document.body.appendChild(f);
  f.animate([{ transform: 'translate(-50%,0)', opacity: 0 }, { transform: 'translate(-50%,-14px)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-40px)', opacity: 0 }], { duration: 1600, easing: 'ease-out' }).finished.then(() => f.remove(), () => f.remove());
}

// The merger announcement: the survivor's tower stands tall, the acquired ones bow out.
async function mergeCard(e, ms) {
  const board = document.getElementById('acqboard');
  if (!board) return sleep(ms);
  const o = document.createElement('div');
  o.className = 'mergecard';
  o.innerHTML = `<div class="mc"><div class="mct">Merger</div><div class="mcrow">
    <div class="mcs win">${towerIcon(e.survivor, 72)}<b>${corpName(e.survivor)}</b><small>survives</small></div>
    ${e.defuncts.map((d) => `<div class="mcs lose">${towerIcon(d.corp, 52)}<b>${corpName(d.corp)}</b><small>${d.size} tiles, acquired</small></div>`).join('')}</div></div>`;
  board.appendChild(o);
  await anim(o.firstChild, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  o.querySelectorAll('.lose .tower').forEach((t) => t.animate([{ transform: 'none' }, { transform: 'translateY(6px) scale(.9)', opacity: 0.45 }], { duration: 700, delay: 600, fill: 'forwards' }));
  await sleep(ms - 700);
  await anim(o, [{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' });
  o.remove();
}

function resultsHTML() {
  const r = st.pub.result;
  const fin = st.pub.log.find((x) => x.t === 'final');
  return `<div class="results"><div class="ptitle">Final standings</div>${r.standings.map((s, i) => `<div class="rrow${r.winners.includes(s.seat) ? ' win' : ''}"><span class="rk">${i + 1}</span><b>${esc(seatName(s.seat))}</b><span>${money(s.money)}</span></div>`).join('')}
    ${fin && fin.bonuses.length ? `<div class="sub">Final bonuses</div><div class="pdesc">${fin.bonuses.map((b) => `${corpName(b.corp)} (${b.size}): ${b.pays.map((p) => `${esc(seatName(p.seat))} ${money(p.amt)}`).join(', ') || 'no holders'}`).join('<br>')}</div>` : ''}
    <a class="acqbtn" href="#acquire">Back to the lobby</a></div>`;
}

// The information card, as printed: prices and bonuses by corporation and size.
function infoCard() {
  const rows = [];
  for (let p = 2; p <= 12; p++) {
    const sizeFor = (tier) => { const b = p - 2 - tier; return b < 0 || b > 8 ? '-' : ['2', '3', '4', '5', '6-10', '11-20', '21-30', '31-40', '41+'][b]; };
    rows.push(`<tr><td>${sizeFor(0)}</td><td>${sizeFor(1)}</td><td>${sizeFor(2)}</td><td class="pr">${(p * 100).toLocaleString('en-US')}</td><td>${(p * 1000).toLocaleString('en-US')}</td><td>${(p * 500).toLocaleString('en-US')}</td></tr>`);
  }
  const grp = (tier) => A.CORPS.filter((c) => c.tier === tier).map((c) => `<span class="tag" style="--c:${c.color}">${c.name}</span>`).join('');
  C.openSheet(`<div class="acqinfo"><h3>Information card</h3><table><thead><tr><th>${grp(0)}</th><th>${grp(1)}</th><th>${grp(2)}</th><th>Price per share</th><th>Majority</th><th>Minority</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p class="muted small">Tiles in the corporation on the board. A corporation of 11 or more tiles is safe. Classic Mode: the majority and minority bonuses go to the top two stockholders.</p>
    <button class="acqbtn" id="infoclose">Close</button></div>`, (sh) => { sh.querySelector('#infoclose').onclick = C.closeSheet; });
}

// ================================================================ lobby
function miniBoard(pub, w = 72) {
  const cs = w / 12;
  let s = `<svg class="mini" viewBox="0 0 ${w} ${cs * 9}" width="${w}" height="${cs * 9}"><rect width="${w}" height="${cs * 9}" rx="2" fill="#e9e3f1"/>`;
  if (pub) pub.board.forEach((x, t) => { if (x != null) s += `<rect x="${A.tileCol(t) * cs + 0.4}" y="${A.tileRow(t) * cs + 0.4}" width="${cs - 0.8}" height="${cs - 0.8}" rx=".8" fill="${x ? A.CORP[x].color : '#b9ad92'}"/>`; });
  return s + '</svg>';
}

export async function acqLobby(ctx) {
  C = ctx;
  document.body.classList.add('inacq');
  const me = C.player.id;
  const [{ data: games }, { data: players }] = await Promise.all([
    C.sb.from('acq_games').select('id, host, status, test, invites, seats, pub, waiting_pid, updated_at').contains('pids', [me]).neq('status', 'cancelled').order('updated_at', { ascending: false }).limit(40),
    C.sb.from('players').select('id, name').order('name'),
  ]);
  if (!document.body.classList.contains('inacq') || location.hash !== '#acquire') return;
  const all = games || [];
  const invites = all.filter((g) => g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'));
  const pending = all.filter((g) => g.status === 'waiting' && g.host === me);
  const active = all.filter((g) => g.status === 'active');
  const yourMove = active.filter((g) => g.waiting_pid === me);
  const others = active.filter((g) => g.waiting_pid !== me);
  const over = all.filter((g) => g.status === 'over').slice(0, 8);
  const friends = (players || []).filter((p) => p.id !== me);
  const pick = new Set();
  const names = (g) => (g.seats || g.invites).map((s) => (s.pid === me && !g.test ? 'You' : s.name));
  const gameCard = (g, label) => {
    const pub = g.pub;
    const big = pub ? A.activeCorps(pub).map((c) => `<span class="tag" style="--c:${A.CORP[c].color}">${A.CORP[c].name} ${A.chainSize(pub.board, c)}</span>`).join('') : '';
    return `<a class="gcard" href="#acq/${g.id}">${miniBoard(pub)}<div class="gi"><b>${esc(names(g).join(', '))}</b><small>${label}</small><div class="tags">${big}</div></div>${g.waiting_pid === me && g.status === 'active' ? '<span class="go">Go</span>' : ''}</a>`;
  };
  const waitWho = (g) => { const w = A.waitingOn(g.pub); return w == null ? '' : g.test ? `${g.pub.seats[w].name} to move` : `Waiting on ${g.pub.seats[w].name}`; };
  const skyline = ['zeta', 'sackson', 'hydra', 'phoenix', 'quantum', 'america', 'fusion'].map((c, i) => `<div class="sk" style="--i:${i}">${towerIcon(c, [46, 42, 58, 86, 80, 56, 54][i])}</div>`).join('');
  C.$app.innerHTML = `<div class="acqlobby">
    <div class="ahero"><a class="back" href="#" aria-label="Back to the shelf"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 2.5 L4 21.5 M19 2.5 L20 21.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.6 8 H19.4 M4.3 14 H19.7 M4 20 H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="3.6" width="2.2" height="4" rx=".4" fill="currentColor"/><rect x="10" y="4.4" width="2" height="3.2" rx=".4" fill="currentColor" opacity=".7"/><rect x="13" y="10" width="2.2" height="3.6" rx=".4" fill="currentColor"/><circle cx="8" cy="18.2" r="1.5" fill="currentColor"/></svg></a>
      <div class="skyline">${skyline}</div><h1>ACQUIRE<small>CLASSIC</small></h1></div>
    <div class="abody">
    ${invites.map((g) => `<div class="ainv"><div><b>${esc(g.invites.find((i) => i.status === 'host')?.name || 'Someone')}</b> invited you to play${g.invites.length > 2 ? ` with ${esc(g.invites.filter((i) => i.pid !== me && i.status !== 'host').map((i) => i.name).join(', '))}` : ''}.</div><div class="row"><button class="acqbtn" data-yes="${g.id}">Accept</button><button class="acqbtn ghost" data-no="${g.id}">Not now</button></div></div>`).join('')}
    ${yourMove.length ? `<h2>Your move</h2>${yourMove.map((g) => gameCard(g, g.test ? `${waitWho(g)} · test table` : 'Your move')).join('')}` : ''}
    ${others.length ? `<h2>In play</h2>${others.map((g) => gameCard(g, waitWho(g))).join('')}` : ''}
    ${pending.map((g) => { const yes = g.invites.filter((i) => i.status === 'accepted'); const wait = g.invites.filter((i) => i.status === 'invited'); return `<div class="apend"><b>Your table</b><small>${yes.length ? `In: ${esc(yes.map((i) => i.name).join(', '))}. ` : ''}${wait.length ? `Waiting on ${esc(wait.map((i) => i.name).join(', '))}.` : ''}${g.invites.some((i) => i.status === 'declined') ? ` Passed: ${esc(g.invites.filter((i) => i.status === 'declined').map((i) => i.name).join(', '))}.` : ''}</small><div class="row">${yes.length ? `<button class="acqbtn" data-start="${g.id}">Start with ${yes.length + 1} players</button>` : ''}<button class="acqbtn ghost" data-cancel="${g.id}">Call it off</button></div></div>`; }).join('')}
    <h2>New game</h2>
    <div class="anew"><div class="sub">Invite up to five friends</div><div class="fchips">${friends.map((p) => `<button class="fchip" data-f="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      <button class="acqbtn" id="invite" disabled>Send invites</button>
      <div class="testrow"><div><b>Test table</b><small>Play every seat yourself</small></div><div class="step"><button id="tminus">-</button><span id="tn">3</span><button id="tplus">+</button></div><button class="acqbtn ghost" id="test">Start</button></div></div>
    ${over.length ? `<h2>Finished</h2>${over.map((g) => gameCard(g, `${g.pub.result.winners.map((s) => g.pub.seats[s].name).join(' and ')} won with ${money(g.pub.result.standings[0].money)}`)).join('')}` : ''}
    </div></div>`;
  window.scrollTo(0, 0);
  const inv = document.getElementById('invite');
  document.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.f;
    if (pick.has(id)) pick.delete(id); else if (pick.size < 5) pick.add(id);
    b.classList.toggle('on', pick.has(id));
    inv.disabled = !pick.size;
    inv.textContent = pick.size ? `Send ${pick.size} invite${pick.size > 1 ? 's' : ''}` : 'Send invites';
  }));
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { C.toast(e.message); btn.disabled = false; } };
  inv.onclick = () => busy(inv, async () => { await call('create', { invite: [...pick] }); C.toast('Invites sent.'); acqLobby(C); });
  let tn = 3;
  const tl = document.getElementById('tn');
  document.getElementById('tminus').onclick = () => { tn = Math.max(2, tn - 1); tl.textContent = tn; };
  document.getElementById('tplus').onclick = () => { tn = Math.min(6, tn + 1); tl.textContent = tn; };
  const tb = document.getElementById('test');
  tb.onclick = () => busy(tb, async () => { const r = await call('create', { test: tn }); location.hash = '#acq/' + r.game.id; });
  document.querySelectorAll('[data-yes]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('answer', { gameId: b.dataset.yes, accept: true }); if (r.game.status === 'active') location.hash = '#acq/' + r.game.id; else { C.toast('You are in. The game starts when everyone has answered.'); acqLobby(C); } })));
  document.querySelectorAll('[data-no]').forEach((b) => (b.onclick = () => busy(b, async () => { await call('answer', { gameId: b.dataset.no, accept: false }); acqLobby(C); })));
  document.querySelectorAll('[data-start]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('start', { gameId: b.dataset.start }); location.hash = '#acq/' + r.game.id; })));
  document.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => C.confirmSheet('Call off this table? The invites are withdrawn.', 'Call it off', async () => { try { await call('delete', { gameId: b.dataset.cancel }); acqLobby(C); } catch (e) { C.toast(e.message); } })));
  // Refresh when an invite arrives or a game changes.
  if (!lobbyCh) lobbyCh = C.sb.channel('acq-lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'acq_games' }, (p) => {
    const g = p.new || {};
    if (location.hash === '#acquire' && (g.pids || []).includes(me)) { clearTimeout(acqLobby._t); acqLobby._t = setTimeout(() => acqLobby(C), 400); }
  }).subscribe();
}

// For the shelf: how many Acquire games want something from you.
export async function acqBadge(sb, me) {
  const { data } = await sb.from('acq_games').select('status, invites, waiting_pid').contains('pids', [me]).in('status', ['waiting', 'active']);
  return (data || []).filter((g) => (g.status === 'active' && g.waiting_pid === me) || (g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'))).length;
}
