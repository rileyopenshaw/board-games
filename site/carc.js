// Carcassonne: lobby and table. Rules live in carc-engine.js; the server is the carc function; tile art and
// the shapes of every feature come from carc-art.js. Each move goes to the server once it is confirmed; the
// table then plays the log forward, so everyone (and anyone catching up) sees each tile land and score.
import * as E from './carc-engine.js';
import { tileInfo, meepleSVG, meepleImg } from './carc-art.js';
import { heroSVG } from './carc-hero.js';
import { CARC_DEV_FUNCTION } from './config.js';

let C = null; // { sb, player, $app, esc, toast, openSheet, closeSheet, confirmSheet, IS_DEV }
let st = null; // the open game
let lobbyCh = null;
const esc = (s) => C.esc(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const TS = 100; // a tile is 100 world units, the same units its art is drawn in
const COL = { red: '#d8392b', blue: '#2c6fd6', green: '#3a9b3e', yellow: '#f1c21b', black: '#3a3a3e' };
const KIND_NAME = { city: 'city', road: 'road', field: 'farm', cloister: 'cloister' };

async function call(op, body = {}) {
  const fn = C.IS_DEV ? CARC_DEV_FUNCTION || 'carc-dev' : 'carc';
  const { data, error } = await C.sb.functions.invoke(fn, { body: { op, ...body, player: C.player.id } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function carcCleanup() {
  if (lobbyCh) { C.sb.removeChannel(lobbyCh); lobbyCh = null; }
  if (st) { st.dead = true; if (st.ch) C.sb.removeChannel(st.ch); st = null; }
  document.body.classList.remove('incarc');
  document.querySelectorAll('.cc-intro, .cc-results').forEach((e) => e.remove());
}
window.carcBusy = () => !!(st && (st.busy || st.draft || st.sending));

// ================================================================ tile pictures
// Each tile (kind, turn, copy) is painted once to a bitmap, so a full board pans smoothly on a phone.
const imgs = new Map();
const queue = [];
let painting = 0;
const ART_V = 'v5'; // bump when the tile art changes, so saved pictures are redrawn
const store = (() => { try { return 'caches' in window ? caches.open('carc-tiles-' + ART_V) : null; } catch { return null; } })();
function tileImg(t, r, c) {
  const k = `${t}:${r}:${c}`;
  const v = imgs.get(k);
  if (typeof v === 'string' && v !== 'pending') return v;
  if (!v) { imgs.set(k, 'pending'); queue.unshift([k, t, r, c]); setTimeout(paintNext, 0); }
  return null;
}
function paintNext() {
  while (painting < 4 && queue.length) paintOne(queue.shift());
}
async function paintOne([k, t, r, c]) {
  painting++;
  const done = (src) => {
    imgs.set(k, src);
    painting--;
    document.querySelectorAll(`img[data-tk="${k}"]`).forEach((e) => { e.src = src; e.classList.add('ok', 'art'); });
    paintNext();
  };
  const req = `/carc-tile/${ART_V}/${k}.png`;
  try {
    const cache = store && (await store);
    const hit = cache && (await cache.match(req));
    if (hit) { done(URL.createObjectURL(await hit.blob())); return; }
  } catch {}
  const info = tileInfo(t, r, c);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${info.svg}</svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const im = new Image();
  im.onload = () => {
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      cv.getContext('2d').drawImage(im, 0, 0, 256, 256);
      cv.toBlob(async (b) => {
        URL.revokeObjectURL(url);
        if (!b) { done(url); return; }
        done(URL.createObjectURL(b));
        try { const cache = store && (await store); if (cache) await cache.put(req, new Response(b, { headers: { 'Content-Type': 'image/png' } })); } catch {}
      }, 'image/png');
    } catch { done(url); }
  };
  im.onerror = () => done(url);
  im.src = url;
}
// A quick sketch of a tile (field, city, road, river) shown until its painting is ready.
const sketches = new Map();
function sketch(t, r) {
  const k = t + ':' + r;
  if (sketches.has(k)) return sketches.get(k);
  const ek = [0, 1, 2, 3].map((e) => E.edgeKindAt(t, r, e));
  const mid = [[50, 0], [100, 50], [50, 100], [0, 50]], cor = [[[0, 0], [100, 0]], [[100, 0], [100, 100]], [[100, 100], [0, 100]], [[0, 100], [0, 0]]];
  let g = '<rect width="100" height="100" fill="#7aa548"/>';
  ek.forEach((k2, e) => {
    if (k2 === 'C') g += `<path d="M${cor[e][0]}L${cor[e][1]}L50,50Z" fill="#cdb488"/>`;
    if (k2 === 'R') g += `<path d="M${mid[e]}L50,50" stroke="#a07a4a" stroke-width="9"/>`;
    if (k2 === 'V') g += `<path d="M${mid[e]}L50,50" stroke="#4f91bc" stroke-width="10"/>`;
  });
  if (E.TILES[t].cloister) g += '<rect x="38" y="36" width="24" height="22" fill="#e9d6ae"/><path d="M36,36h28l-4,-8h-20z" fill="#b8532f"/>';
  const url = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="64" height="64">${g}</svg>`);
  sketches.set(k, url);
  return url;
}
const imgTag = (t, r, c, cls = '', style = '') => {
  const k = `${t}:${r}:${c}`, src = tileImg(t, r, c);
  return `<img class="ctile ${cls} ok${src ? ' art' : ''}" data-tk="${k}" src="${src || sketch(t, r)}" style="${style}" alt="" draggable="false">`;
};

// ================================================================ the table as it stood at a point in the log
function modelAt(pub, seq) {
  const startK = Object.keys(pub.board).find((k) => pub.board[k].n === 0);
  const full = pub.log.length && pub.log[0].n === 1;
  if (!full) return { board: pub.board, meeples: pub.meeples, scores: [...pub.scores], seq: pub.seq };
  const m = { board: { [startK]: pub.board[startK] }, meeples: [], scores: pub.seats.map(() => 0), seq: 0 };
  for (const e of pub.log) { if (e.n > seq) break; applyEv(m, e); }
  return m;
}
function applyEv(m, e) {
  m.seq = e.n;
  if (e.t === 'place') {
    const [t, c] = e.tile.split('#');
    m.board = { ...m.board, [e.k]: { t, c: +c, r: e.r } };
    if (e.meeple) m.meeples = [...m.meeples, e.meeple];
  }
  if (e.t === 'place' || e.t === 'final') {
    for (const s of e.scored || []) {
      for (const w of s.who) m.scores[w] += s.pts;
      if (e.t === 'place') m.meeples = m.meeples.filter((x) => !s.back.some((b) => b.k === x.k && b.f === x.f));
    }
    if (e.t === 'final') m.meeples = m.meeples.filter((x) => { const t = m.board[x.k]; return E.featsAt(t.t, t.r)[x.f].type === 'field'; });
  }
}
// The next tile to be placed at the shown moment.
function tileAt(seq) {
  const nx = st.pub.log.find((e) => e.n > seq && e.t === 'place');
  if (nx) return { tile: nx.tile, seat: nx.seat };
  if (st.pub.phase === 'place' && seq >= st.pub.seq) return { tile: st.pub.current, seat: st.pub.turn };
  return null;
}
const seatName = (s) => st.pub.seats[s]?.name ?? 'Someone';
const seatCol = (s) => COL[st.pub.seats[s]?.color] || '#888';
// The seat shown as yours in the bottom bar (on a test table: whoever's turn it is), or null for a watcher.
function meSeat() {
  const mine = mySeats();
  if (mine.length > 1) { const cur = tileAt(st.shown); return cur ? cur.seat : st.pub.turn; }
  return mine.length ? mine[0] : null;
}
const mySeats = () => st.pub.seats.map((x, i) => (x.pid === C.player.id ? i : -1)).filter((i) => i >= 0);
const idle = () => st && !st.busy && !st.sending && st.shown === st.pub.seq;
const myTurn = () => idle() && st.pub.phase === 'place' && mySeats().includes(st.pub.turn);

// ================================================================ open a game
export async function carcGame(ctx, id) {
  C = ctx;
  document.body.classList.add('incarc');
  C.$app.innerHTML = `<div class="carc"><div class="cc-load">Laying out the land…</div></div>`;
  const { data: row } = await C.sb.from('carc_games').select('*').eq('id', id).maybeSingle();
  if (!row) { C.$app.innerHTML = `<div class="carc"><div class="cc-load">That game was not found. <a href="#carcassonne">Back to the lobby</a></div></div>`; return; }
  if (row.status === 'waiting' || row.status === 'cancelled') { location.hash = '#carcassonne'; return; }
  st = { id, row, pub: row.pub, shown: 0, model: null, busy: false, draft: null, rot: 0, hl: null, cam: null };
  const seen = Number(localStorage.getItem('carc-seen-' + id) || 0);
  st.shown = row.test ? st.pub.seq : Math.min(Math.max(seen, 0), st.pub.seq);
  if (!st.pub.log.length || st.pub.log[0].n !== 1) st.shown = st.pub.seq;
  st.model = modelAt(st.pub, st.shown);
  st.shownSig = JSON.stringify(st.pub.log.find((x) => x.n === st.shown) || null);
  renderShell();
  fitView(false);
  renderAll();
  listen(id);
  play();
}
function listen(id) {
  if (st.ch) C.sb.removeChannel(st.ch);
  st.ch = C.sb.channel('carc-' + id + '-' + Date.now())
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'carc_games', filter: `id=eq.${id}` }, (p) => {
      if (!st || st.id !== id || !p.new.pub || p.new.version <= st.row.version) return;
      st.row = p.new; st.pub = p.new.pub;
      play();
    })
    .subscribe();
}
// Refresh: fetch the latest from the server and catch up, and reconnect the live updates in case the
// connection dropped (a phone asleep in a pocket, say).
async function refreshGame() {
  const b = document.getElementById('ccrefresh');
  if (!st || b?.classList.contains('spin')) return;
  if (st.hist) histExit();
  b?.classList.add('spin');
  try {
    const { data, error } = await C.sb.from('carc_games').select('*').eq('id', st.id).single();
    if (error) throw error;
    listen(st.id);
    if (data && data.version > st.row.version) { st.row = data; st.pub = data.pub; play(); }
    else C.toast('Up to date.');
  } catch (e) { C.toast('Could not reach the server. Check your connection.'); }
  setTimeout(() => b?.classList.remove('spin'), 400);
}

function renderShell() {
  C.$app.innerHTML = `<div class="carc">
    <div class="cc-top"><a class="cc-back" href="#carcassonne" aria-label="Back to the lobby"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
      <div class="cc-seats" id="ccseats"></div></div>
    <div class="cc-prog" id="ccprog" role="img"><div class="riv"></div><div class="fill"><i></i></div></div>
    <div class="cc-board" id="ccboard">
      <div class="cc-world" id="ccworld"><div class="cc-tiles" id="cctiles"></div><svg class="cc-over" id="ccover" width="1" height="1"></svg><div class="cc-meeps" id="ccmeeps"></div></div>
      <div class="cc-cap" id="cccap" hidden></div><div class="cc-status" id="ccstatus"></div>
      <div class="cc-tools"><div class="cc-open" id="ccopen"></div><button class="cc-fit" id="ccrefresh" aria-label="Refresh the game"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 12a8 8 0 1 1-2.4-5.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M20.5 4.5v4h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
      <button class="cc-step prev" id="ccprev" aria-label="Back one move"><svg viewBox="0 0 24 24" width="24" height="24"><path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button class="cc-step next" id="ccnext" aria-label="Forward one move" disabled><svg viewBox="0 0 24 24" width="24" height="24"><path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </div>
    <div class="cc-foot"><div class="cc-left"><div class="cc-myrow"><div class="cc-me" id="ccme"></div><div class="cc-mine" id="ccmine"></div></div><div class="cc-acts" id="ccacts"></div></div>
      <div class="cc-dock" id="ccdock"></div></div>
  </div>`;
  wireStep('ccprev', -1); wireStep('ccnext', 1);
  document.getElementById('ccrefresh').onclick = refreshGame;
  setupGestures();
}

// ================================================================ camera: pan and zoom
function bounds(board) {
  const ks = Object.keys(board).map(E.unkey);
  const xs = ks.map((p) => p[0]), ys = ks.map((p) => p[1]);
  return { x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 2, y0: Math.min(...ys) - 1, y1: Math.max(...ys) + 2 };
}
function fitView(anim) {
  const el = document.getElementById('ccboard');
  if (!el) return;
  const b = bounds(st.model.board), W = el.clientWidth, H = el.clientHeight;
  const s = Math.min(1.6, Math.max(0.25, Math.min(W / ((b.x1 - b.x0) * TS), (H - 40) / ((b.y1 - b.y0) * TS))));
  st.cam = { s, x: W / 2 - ((b.x0 + b.x1) / 2) * TS * s, y: (H - 20) / 2 - ((b.y0 + b.y1) / 2) * TS * s };
  applyCam(anim, false, true);
}
// Keep the map from getting lost: you can move and zoom freely as long as a good piece of it (about 140px, or
// all of it when it is smaller) stays on screen. Past that a drag gets springy, and it glides back on release.
function camLimits() {
  const el = document.getElementById('ccboard');
  if (!el || !st.model) return null;
  const b = bounds(st.model.board), W = el.clientWidth, H = el.clientHeight, s = st.cam.s;
  const lim = (lo, hi, view) => { const a = lo * TS * s, z = hi * TS * s, m = Math.min(140, (z - a) * 0.6, view * 0.4); return [m - z, view - m - a]; };
  return { x: lim(b.x0 + 1, b.x1 - 1, W), y: lim(b.y0 + 1, b.y1 - 1, H) };
}
function clampCam(soft) {
  const L = camLimits();
  if (!L) return;
  const f = (v, [lo, hi]) => {
    if (v < lo) return soft ? lo - (1 - 1 / ((lo - v) / 260 + 1)) * 260 : lo;
    if (v > hi) return soft ? hi + (1 - 1 / ((v - hi) / 260 + 1)) * 260 : hi;
    return v;
  };
  st.cam.x = f(st.cam.x, L.x);
  st.cam.y = f(st.cam.y, L.y);
}
// soft: while a finger is moving the map, being out of bounds only adds resistance
function applyCam(anim, soft, fade = false) {
  const w = document.getElementById('ccworld');
  if (!w) return;
  clampCam(soft);
  w.style.transition = anim && !reduce() ? 'transform .45s cubic-bezier(.3,.8,.3,1)' : 'none';
  // glows would be stretched from their old size while the camera glides, so they fade out for the move and
  // come back drawn sharp at the new zoom
  const ov = w.querySelector('.cc-over');
  if (ov && anim && fade && !reduce()) {
    ov.classList.add('moving');
    clearTimeout(st.ovT);
    st.ovT = setTimeout(() => ov.classList.remove('moving'), 470);
  }
  w.style.transform = `translate(${st.cam.x}px, ${st.cam.y}px) scale(${st.cam.s})`;
}
// Keep a cell in view (for a tile landing off screen).
function showCell(k) {
  const el = document.getElementById('ccboard');
  const [x, y] = E.unkey(k), c = st.cam;
  const px = c.x + (x + 0.5) * TS * c.s, py = c.y + (y + 0.5) * TS * c.s;
  const m = 60;
  if (px > m && px < el.clientWidth - m && py > m && py < el.clientHeight - m) return;
  // looking back, slide just far enough to see the tile, at the zoom you chose
  if (st.hist) { const by = (v, max) => Math.max(m, Math.min(max - m, v)) - v; c.x += by(px, el.clientWidth); c.y += by(py, el.clientHeight - 40); applyCam(true); return; }
  fitView(true);
}
function setupGestures() {
  const el = document.getElementById('ccboard');
  const pts = new Map();
  let start = null, moved = 0, pinch = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.cc-fit, .cc-cap, .cc-open, .cc-step')) return;
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { start = { x: e.clientX, y: e.clientY, cx: st.cam.x, cy: st.cam.y, target: e.target }; moved = 0; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: st.cam.s, cx: st.cam.x, cy: st.cam.y, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; moved = 99; }
  });
  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const r = el.getBoundingClientRect();
    if (pts.size >= 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const s = Math.min(3, Math.max(0.2, (pinch.s * d) / pinch.d));
      const mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
      const wx = (pinch.mx - r.left - pinch.cx) / pinch.s, wy = (pinch.my - r.top - pinch.cy) / pinch.s;
      st.cam = { s, x: mx - wx * s, y: my - wy * s };
      applyCam(false, true);
    } else if (start) {
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      if (moved > 6) { st.cam.x = start.cx + dx; st.cam.y = start.cy + dy; applyCam(false, true); }
    }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 1 && start) {
      // one finger still down after a pinch: keep dragging from here, not from where the pinch began
      const [x, y] = [...pts.values()][0];
      start = { ...start, x, y, cx: st.cam.x, cy: st.cam.y };
      return;
    }
    if (!pts.size && start) {
      const t = start.target;
      if (moved <= 6) tapBoard(e, t);
      else applyCam(true);
      start = null;
    }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); start = null; pinch = null; applyCam(true); });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const s = Math.min(3, Math.max(0.2, st.cam.s * Math.exp(-e.deltaY * 0.0015)));
    const wx = (mx - st.cam.x) / st.cam.s, wy = (my - st.cam.y) / st.cam.s;
    st.cam = { s, x: mx - wx * s, y: my - wy * s };
    applyCam(false, true);
    clearTimeout(st.wheelT);
    st.wheelT = setTimeout(() => applyCam(true), 220);
  }, { passive: false });
  window.addEventListener('resize', onResize);
}
function onResize() { if (st && document.getElementById('ccboard')) { fitView(false); const b = document.getElementById('ccseats'); if (b) fitFigs(b); } }
function worldAt(e) {
  const r = document.getElementById('ccboard').getBoundingClientRect();
  return [(e.clientX - r.left - st.cam.x) / st.cam.s, (e.clientY - r.top - st.cam.y) / st.cam.s];
}

// ================================================================ taps
function tapBoard(e, target) {
  // while a meeple's holding is lit, any tap that is not on a meeple just puts the highlight away
  if (st.hl && !target.closest?.('[data-mi]')) { clearHL(); return; }
  // looking back: meeples can still be tapped to see what they held, but nothing can be placed
  if (st.hist && !target.closest?.('.cc-m')) return;
  const d = st.draft;
  // step 2: choosing where the meeple goes
  if (d && d.stage === 'meeple') {
    const sp = target.closest?.('.cc-spotm, .cc-m.mine');
    if (sp) { const f = +sp.dataset.f; d.f = d.f === f ? null : f; renderDraft(); renderFoot(); }
    return;
  }
  const mp = target.closest?.('[data-mi]');
  if (mp && !d) { highlightMeeple(+mp.dataset.mi); return; }
  const [wx, wy] = worldAt(e);
  const k = E.key(Math.floor(wx / TS), Math.floor(wy / TS));
  // step 1: putting the tile down
  if (myTurn() && st.spots && st.spots[k]) {
    if (d && d.k === k) { rotateDraft(); return; }
    const rs = st.spots[k];
    st.draft = { k, rs, r: rs.includes(st.rot) ? st.rot : rs[0], f: null, stage: 'tile' };
    clearHL();
    renderDraft(); renderFoot(); renderDock();
    return;
  }
  // a tap on a placed tile with meeples: show the first meeple's holding there
  const onTile = st.model.meeples.findIndex((m) => m.k === k);
  if (onTile >= 0 && !d) { highlightMeeple(onTile); return; }
  clearHL();
}
function rotateDraft() {
  if (!st.draft) { st.rot = (st.rot + 1) % 4; renderDock(); return; }
  if (st.draft.stage === 'meeple') return;
  const d = st.draft, i = d.rs.indexOf(d.r);
  d.r = d.rs[(i + 1) % d.rs.length];
  d.f = null;
  st.rot = d.r;
  renderDraft(); renderFoot(); renderDock();
}

// ================================================================ drawing
// The most recent tile laid (at the moment shown) is outlined in the colour of the player who laid it.
function renderLast() {
  const world = document.getElementById('ccworld');
  if (!world || !st.model) return;
  let box = document.getElementById('ccown');
  if (!box) { document.getElementById('cctiles').insertAdjacentHTML('afterend', '<div class="cc-ownl" id="ccown"></div>'); box = document.getElementById('ccown'); }
  let e = null;
  for (const x of st.pub.log) { if (x.n > st.shown) break; if (x.t === 'place') e = x; }
  if (!e || !st.model.board[e.k]) { box.innerHTML = ''; return; }
  const [x, y] = E.unkey(e.k);
  box.innerHTML = `<div class="cc-own now" style="left:${x * TS}px;top:${y * TS}px;--c:${seatCol(e.seat)}"></div>`;
}
function renderAll() {
  renderLast();
  renderTiles(); renderMeeples(); renderSeats(); renderDock(); renderSpots(); renderDraft(); renderFoot(); renderHL();
}
function renderTiles() {
  const box = document.getElementById('cctiles');
  if (!box) return;
  const b = st.model.board;
  box.innerHTML = Object.entries(b).map(([k, t]) => { const [x, y] = E.unkey(k); return imgTag(t.t, t.r, t.c, '', `left:${x * TS}px;top:${y * TS}px`); }).join('');
}
const anchorOf = (k, f, board = st.model.board) => { const t = board[k], [x, y] = E.unkey(k); const a = tileInfo(t.t, t.r, t.c).feats[f].anchor; return [x * TS + a[0], y * TS + a[1]]; };
function meepleEl(m, i, extra = '') {
  const t = st.model.board[m.k];
  const lying = E.featsAt(t.t, t.r)[m.f].type === 'field';
  const [x, y] = anchorOf(m.k, m.f);
  return `<div class="cc-m${lying ? ' lie' : ' up'}${extra}" data-mi="${i}" style="left:${x}px;top:${y}px">${meepleImg(st.pub.seats[m.seat].color, lying ? 'lie' : 'up', lying ? 26 : 30)}</div>`;
}
function renderMeeples() {
  const box = document.getElementById('ccmeeps');
  if (!box) return;
  const pv = preview();
  const gone = new Set(pv.flatMap((x) => x.reg.meeples.map((m) => m.k + '|' + m.f)));
  let h = st.model.meeples.map((m, i) => (gone.has(m.k + '|' + m.f) ? '' : meepleEl(m, i))).join('');
  // the points, shown where the meeples stood
  for (const x of pv) {
    // on the new tile's part of it when there is one (that is where the view is), else where the meeple stood
    const own = x.reg.parts.find((q) => q[0] === st.draft.k), m = x.reg.meeples[0];
    const [ax, ay] = own && x.reg.type !== 'cloister' ? anchorOf(own[0], own[1], x.board) : anchorOf(m.k, m.f, x.board);
    h += `<div class="cc-pts still" style="left:${ax}px;top:${ay}px;--c:${x.who.length ? seatCol(x.who[0]) : '#fff'}">+${x.pts}</div>`;
  }
  box.innerHTML = h + draftMeeps();
}
// Where a meeple could go on the tile just placed (none if you have none left).
// What the tile finishes scores first and its meeples come home, so those count too (house rule).
function claimOpts() {
  const d = st.draft;
  if (!d) return { spots: [], left: 0, home: 0 };
  const [x, y] = E.unkey(d.k);
  return E.placeOptions(st.pub, st.pub.current, x, y, d.r, st.pub.turn);
}
const claimSpots = () => claimOpts().spots;
// What the tile just placed finishes, with its meeples: scored on the spot, undone if the tile is picked up.
function preview() {
  const d = st.draft;
  if (!d || d.stage !== 'meeple') return [];
  const t = st.pub.current.split('#');
  const p2 = { ...st.pub, board: { ...st.pub.board, [d.k]: { t: t[0], c: +t[1], r: d.r } } };
  return E.finished(p2, d.k).filter((reg) => reg.meeples.length).map((reg) => ({ reg, who: E.owners(reg.meeples), pts: E.value(reg), board: p2.board }));
}
function draftMeeps() {
  const d = st.draft;
  if (!d) return '';
  const [x, y] = E.unkey(d.k);
  const t = st.pub.current.split('#');
  if (d.stage !== 'meeple') {
    // a faint turn arrow over the tile when it can sit another way here (tap the tile to turn it)
    return d.rs && d.rs.length > 1 ? `<div class="cc-rotico" style="left:${x * TS + TS / 2}px;top:${y * TS + TS / 2}px" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M19.4 3.6v4.2h-4.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>` : '';
  }
  const info = tileInfo(t[0], d.r, +t[1]);
  const col = st.pub.seats[st.pub.turn].color;
  let h = '';
  for (const f of claimSpots()) {
    const a = info.feats[f].anchor, lying = info.feats[f].type === 'field', px = x * TS + a[0], py = y * TS + a[1];
    if (d.f === f) h += `<button class="cc-m mine${lying ? ' lie' : ' up'}" data-f="${f}" style="left:${px}px;top:${py}px" aria-label="Take the meeple back">${meepleImg(col, lying ? 'lie' : 'up', lying ? 26 : 30)}</button>`;
    else h += `<button class="cc-spotm" data-f="${f}" style="left:${px}px;top:${py}px;--c:${COL[col]}" aria-label="Put a meeple on the ${KIND_NAME[info.feats[f].type]}"></button>`;
  }
  return h;
}
function renderDraft() {
  document.querySelectorAll('.cc-draftimg').forEach((e) => e.remove());
  const box = document.getElementById('cctiles');
  if (st.draft && box) {
    const [x, y] = E.unkey(st.draft.k), t = st.pub.current.split('#');
    box.insertAdjacentHTML('beforeend', imgTag(t[0], st.draft.r, +t[1], 'cc-draftimg', `left:${x * TS}px;top:${y * TS}px`));
  }
  renderMeeples();
  renderSpots();
  // light up what the chosen meeple would claim
  const sv = document.getElementById('ccover');
  sv?.querySelector('.claim')?.remove();
  const d = st.draft;
  sv?.querySelector('.pv')?.remove();
  const pv = preview();
  if (sv && pv.length) sv.insertAdjacentHTML('beforeend', `<g class="pv">${pv.map((x, i) => regionGlow(x.reg, seatCol(x.who[0]), x.board, false, 'pv' + i)).join('')}</g>`);
  if (sv && d && d.stage === 'meeple' && d.f != null) {
    const t = st.pub.current.split('#');
    const board = { ...st.pub.board, [d.k]: { t: t[0], c: +t[1], r: d.r } };
    const reg = E.region({ ...st.pub, board }, d.k, d.f);
    sv.insertAdjacentHTML('beforeend', `<g class="claim">${regionGlow(reg, seatCol(st.pub.turn), board, false, 'cl')}</g>`);
  }
}
function renderSpots() {
  const sv = document.getElementById('ccover');
  if (!sv) return;
  st.spots = myTurn() ? E.legalSpots(st.pub, st.pub.current.split('#')[0]) : null;
  let s = '', cells = '';
  const seen = new Set();
  if (st.spots && !(st.draft && st.draft.stage === 'meeple')) for (const k of Object.keys(st.spots)) {
    if (st.draft && st.draft.k === k) continue;
    const [x, y] = E.unkey(k);
    cells += `<rect x="${x * TS + 3}" y="${y * TS + 3}" width="${TS - 6}" height="${TS - 6}" rx="6"/>`;
    [[0, -1, [0, 0], [1, 0]], [1, 0, [1, 0], [1, 1]], [0, 1, [0, 1], [1, 1]], [-1, 0, [0, 0], [0, 1]]].forEach(([dx, dy, a, b]) => {
      if (!st.pub.board[E.key(x + dx, y + dy)]) return;
      const id = [x + a[0], y + a[1], x + b[0], y + b[1]].join(',');
      if (seen.has(id)) return;
      seen.add(id);
      s += `M${(x + a[0]) * TS},${(y + a[1]) * TS}L${(x + b[0]) * TS},${(y + b[1]) * TS}`;
    });
  }
  sv.querySelector('.spots')?.remove();
  sv.insertAdjacentHTML('afterbegin', `<g class="spots">${s ? `<g class="cc-cell">${cells}</g><path class="cc-edge glow" d="${s}"/><path class="cc-edge mid" d="${s}"/><path class="cc-edge" d="${s}"/>` : ''}</g>`);
}
// Squeeze each row of meeples into its card: if they don't fit side by side, they overlap evenly, like pieces
// standing in a line, so none spill past the card.
function fitFigs(box) {
  box.querySelectorAll('.figs').forEach((row) => {
    const its = [...row.children];
    its.forEach((x) => (x.style.marginLeft = ''));
    if (its.length < 2) return;
    const over = row.scrollWidth - row.clientWidth;
    if (over <= 0) return;
    const m = -Math.ceil(over / (its.length - 1));
    its.slice(1).forEach((x) => (x.style.marginLeft = m + 'px'));
  });
}
function renderSeats() {
  const box = document.getElementById('ccseats');
  if (!box) return;
  const n = st.pub.seats.length - (meSeat() != null ? 1 : 0);
  box.classList.toggle('many', n > 3);
  const cur = tileAt(st.shown);
  const me = meSeat();
  box.innerHTML = st.pub.seats.map((s, i) => {
    if (i === me) return '';
    const pv = preview();
    const back = pv.reduce((a, x) => a + x.reg.meeples.filter((m) => m.seat === i).length, 0);
    const left = E.supply(st.model, i) + back;
    const figs = [...Array(left)].map(() => `<i>${meepleImg(s.color, 'front', n > 4 ? 11 : n > 3 ? 12 : n > 2 ? 13 : 14)}</i>`).join('');
    const turn = cur && cur.seat === i && st.pub.phase === 'place';
    return `<div class="cc-seat${turn ? ' turn' : ''}${st.pub.result?.winners?.includes(i) && st.shown === st.pub.seq ? ' won' : ''}" style="--c:${COL[s.color]}" data-seat="${i}">
      <div class="nm">${esc(s.name)}</div><div class="sc" data-score="${i}">${st.model.scores[i]}</div><div class="figs">${figs}</div></div>`;
  }).join('');
  fitFigs(box);
}
// How far through the tiles the game is, at the moment being shown: tiles placed or set aside so far, and how
// many are still in the bag (not counting the one in hand).
function tileCount() {
  const p = st.pub, cut = (e) => e.t === 'discard' && e.n <= st.shown;
  const total = p.placed + p.left + (p.current ? 1 : 0) + p.log.filter((e) => e.t === 'discard').length;
  const played = Object.keys(st.model.board).length + p.log.filter(cut).length;
  const river = p.river ? E.RIVER.reduce((a, k) => a + E.TILES[k].n, 0) : 0;
  return { total, played, left: Math.max(0, total - played - (tileAt(st.shown) ? 1 : 0)), river };
}
// The thin bar under the scores: gold for tiles played, blue for the river stretch, glowing near the end.
function renderProg() {
  const el = document.getElementById('ccprog');
  if (!el) return;
  const c = tileCount(), f = Math.min(1, c.played / c.total);
  el.querySelector('.riv').style.width = (c.river / c.total) * 100 + '%';
  el.querySelector('.fill').style.width = f * 100 + '%';
  el.querySelector('.fill i').style.width = c.river && f ? Math.min(100, (c.river / c.total / f) * 100) + '%' : '0';
  el.classList.toggle('end', c.left <= 10 && st.pub.phase !== 'over');
  el.setAttribute('aria-label', `${c.played} of ${c.total} tiles played, ${c.left} left`);
  el.onclick = showLibrary;
}
function renderDock() {
  renderProg();
  const d = document.getElementById('ccdock');
  if (!d) return;
  const cur = tileAt(st.shown);
  if (!cur || st.pub.phase === 'over' && st.shown >= st.pub.seq) { d.innerHTML = st.pub.phase === 'over' ? `<button class="cc-resbtn" id="ccres">Final scores</button>` : ''; const rb = document.getElementById('ccres'); if (rb) rb.onclick = showResults; return; }
  const [t, c] = cur.tile.split('#');
  const mine = mySeats().includes(cur.seat) && st.shown === st.pub.seq;
  const r = st.draft ? st.draft.r : mine ? st.rot : 0;
  const left = tileCount().left;
  const layers = Math.min(8, Math.ceil(left / 9));
  const stack = [...Array(layers)].map((_, i) => `<b style="--i:${layers - i}"></b>`).join('');
  d.innerHTML = `<div class="cc-dk" style="--c:${seatCol(cur.seat)}"><div class="who">${mine ? (st.pub.seats.filter((x) => x.pid === C.player.id).length > 1 ? esc(seatName(cur.seat)) + '’s tile' : 'Your tile') : esc(seatName(cur.seat)) + '’s tile'}</div>
    <div class="stk">${stack}</div><div class="pic" id="ccpic">${imgTag(t, r, +c)}</div>
    <button class="left" id="cclib" style="margin-top:${3 + layers * 2.2}px" aria-label="See the tiles still to come"><b>${left}</b> left <span class="li">›</span></button></div>`;
  // tap the tile in the dock to see it big again
  document.getElementById('ccpic').onclick = () => intro(true);
  const lb = document.getElementById('cclib');
  if (lb) lb.onclick = showLibrary;
}
function renderFoot() {
  const s = document.getElementById('ccstatus'), a = document.getElementById('ccacts');
  if (!s) return;
  let text = '', acts = '';
  const cur = tileAt(st.shown);
  if (st.pub.phase === 'over' && st.shown >= st.pub.seq) {
    const r = st.pub.result;
    text = r.withdrew != null ? `${esc(seatName(r.withdrew))} withdrew. ${r.winners.map(seatName).map(esc).join(' and ')} won.` : `Game over. ${r.winners.map(seatName).map(esc).join(' and ')} won with ${Math.max(...r.scores)}.`;
  } else if (st.sending) text = 'Placing…';
  else if (!idle()) text = cur ? `${esc(seatName(cur.seat))} is playing` : '';
  else if (myTurn()) {
    const d = st.draft;
    if (!d) text = 'Tap next to a glowing edge to place your tile.';
    else if (d.stage !== 'meeple') {
      text = d.rs.length > 1 ? 'Tap the tile to turn it, then place it.' : 'It only fits this way. Place it?';
      acts = `<button class="cc-btn ghost" id="ccpick">Pick up</button><button class="cc-btn" id="ccplace">Place tile</button>`;
    } else {
      const t = st.pub.current.split('#'), info = tileInfo(t[0], d.r, +t[1]);
      const o = claimOpts(), none = !o.spots.length;
      const back = o.home ? `${o.home > 1 ? o.home + ' meeples come' : 'Your meeple comes'} home from what this tile finishes. ` : '';
      text = none ? (o.left < 1 ? 'You have no meeples left. Confirm to end your turn.' : back + 'No meeple can go on this tile. Confirm to end your turn.') : d.f == null ? back + 'Tap a glowing ring to place a meeple, or confirm without one.' : `Meeple on the ${KIND_NAME[info.feats[d.f].type]}.`;
      acts = `<button class="cc-btn ghost" id="ccback">Back</button><button class="cc-btn" id="ccgo">Confirm</button>`;
    }
  } else text = cur ? `Waiting on ${esc(seatName(cur.seat))}` : '';
  // your meeples, standing in front of you (on a test table: the seat whose turn it is)
  const me = meSeat();
  const row = document.getElementById('ccmine'), mb = document.getElementById('ccme');
  if (mb) {
    mb.hidden = me == null;
    if (me != null) {
      const turn = cur && cur.seat === me && st.pub.phase === 'place', won = st.pub.result?.winners?.includes(me) && st.shown === st.pub.seq;
      mb.className = 'cc-me' + (turn ? ' turn' : '') + (won ? ' won' : '');
      mb.style.setProperty('--c', COL[st.pub.seats[me].color]);
      mb.innerHTML = `<div class="nm">${mySeats().length > 1 ? esc(seatName(me)) : 'You'}</div><div class="sc" data-score="${me}">${st.model.scores[me]}</div>`;
    }
  }
  if (row && me != null) {
    const choosing = st.draft && st.draft.stage === 'meeple' && me === st.pub.turn;
    const n = (choosing ? claimOpts().left : E.supply(st.model, me)) - (choosing && st.draft.f != null ? 1 : 0);
    const draw = (size) => (row.innerHTML = [...Array(Math.max(0, n))].map(() => meepleImg(st.pub.seats[me].color, 'front', size)).join('') || '<span class="none">No meeples left</span>');
    draw(30);
    // shrink (never stack) so the whole row fits beside your score
    if (row.scrollWidth > row.clientWidth && row.clientWidth > 0) draw(Math.floor(30 * row.clientWidth / row.scrollWidth));
  }
  s.innerHTML = text;
  s.hidden = !text;
  renderStep();
  a.innerHTML = acts;
  const go = document.getElementById('ccgo'), pk = document.getElementById('ccpick'), pl = document.getElementById('ccplace'), bk = document.getElementById('ccback');
  if (go) go.onclick = confirmMove;
  if (pk) pk.onclick = () => { st.draft = null; renderDraft(); renderFoot(); renderDock(); renderSeats(); };
  if (pl) pl.onclick = placeTile;
  if (bk) bk.onclick = () => { st.draft.stage = 'tile'; st.draft.f = null; if (st.camBack) { st.cam = st.camBack; st.camBack = null; applyCam(true); } renderDraft(); renderFoot(); renderDock(); renderSeats(); };
}

// ================================================================ highlight what a meeple holds
function highlightMeeple(i) {
  const m = st.model.meeples[i];
  if (!m) return;
  if (st.hl && st.hl.k === m.k && st.hl.f === m.f) { clearHL(); return; }
  st.hl = { k: m.k, f: m.f, seat: m.seat };
  if (st.open) st.open.clear();
  renderHL();
}
function clearHL() { st.hl = null; renderHL(); }
// ---------------------------------------------------------------- show what is still open to claim
// The Unclaimed button on the map opens into Roads, Cities and Farms. Each lights up every road, city or farm that nobody holds yet (and, for roads and cities, that
// is not finished), so you can see at a glance where a meeple could still go.
const OPEN_KINDS = [['road', 'Roads'], ['city', 'Cities'], ['field', 'Farms']];
// Empty spots on the map that at least one tile still to come (or the one in hand) could fill.
function fillable() {
  const p = st.pub, board = st.model.board;
  const ck = st.shown + ':' + Object.keys(board).length;
  if (st.fillC && st.fillC.k === ck) return st.fillC.cells;
  const gone = new Set(Object.values(board).map((t) => t.t + '#' + t.c));
  for (const e of p.log) if (e.t === 'discard' && e.n <= st.shown) gone.add(e.tile);
  const kinds = new Set();
  for (const id of Object.keys(E.TILES)) {
    if (E.TILES[id].river && !p.river) continue;
    for (let c = 0; c < E.TILES[id].n; c++) if (!gone.has(id + '#' + c)) kinds.add(id);
  }
  const view = { ...p, board };
  const cells = new Set();
  for (const id of kinds) for (const k of Object.keys(E.legalSpots(view, id))) cells.add(k);
  st.fillC = { k: ck, cells };
  return cells;
}
const SIDE = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// A structure can still be claimed only through an empty spot next to its open side that some tile can fill.
function reachable(reg, cells) {
  for (const [pk, pf] of reg.parts) {
    const t = st.model.board[pk], [x, y] = E.unkey(pk);
    for (const sl of E.featsAt(t.t, t.r)[pf].slots || []) {
      const d = SIDE[Math.floor(sl / 3)], nk = x + d[0] + ',' + (y + d[1]);
      if (!st.model.board[nk] && cells.has(nk)) return true;
    }
  }
  return false;
}
function openRegions() {
  const by = { road: [], city: [], field: [] }, seen = new Set(), cells = fillable();
  for (const k of Object.keys(st.model.board)) {
    const t = st.model.board[k];
    E.featsAt(t.t, t.r).forEach((f, fi) => {
      if (!by[f.type] || seen.has(k + '|' + fi)) return;
      const reg = E.region(st.model, k, fi);
      for (const [pk, pf] of reg.parts) seen.add(pk + '|' + pf);
      if (reg.meeples.length || reg.done || !reachable(reg, cells)) return;
      by[f.type].push(reg);
    });
  }
  return by;
}
function renderOpen() {
  const box = document.getElementById('ccopen'), sv = document.getElementById('ccover');
  if (!box || !sv || !st.model) return;
  st.open = st.open || new Set();
  const by = openRegions();
  box.innerHTML = `<button class="all" id="ccopenall" aria-expanded="${!!st.openList}">Unclaimed<svg viewBox="0 0 24 24" width="14" height="14"><path d="${st.openList ? 'M5 15l7-7 7 7' : 'M5 9l7 7 7-7'}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` + (!st.openList ? '' : OPEN_KINDS.map(([k, name]) => `<button class="${st.open.has(k) ? 'on' : ''}" data-open="${k}" aria-pressed="${st.open.has(k)}">${name}<b>${by[k].length}</b></button>`).join(''));
  // folding the list away also turns its lights off
  document.getElementById('ccopenall').onclick = () => { st.openList = !st.openList; if (!st.openList) st.open.clear(); renderHL(); };
  box.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => {
    const k = b.dataset.open;
    if (st.open.has(k)) st.open.delete(k); else st.open.add(k);
    if (st.open.size && st.hl) st.hl = null;
    renderHL();
  });
  const on = OPEN_KINDS.map(([k]) => k).filter((k) => st.open.has(k) && by[k].length);
  const key = on.join() + '|' + st.shown + '|' + Object.keys(st.model.board).length + '|' + st.model.meeples.length;
  if (key === st.openKey && sv.querySelector('.open')) return;
  st.openKey = key;
  if (!on.length) { dropLayer('open'); return; }
  glowLayer('open', on.map((k) => [by[k], '#f6d77e', k]), 0.5);
}
function shapesFor(reg, board) {
  if (reg.type === 'cloister') return reg.tiles.map((k) => { const [x, y] = E.unkey(k); return `<rect x="${x * TS}" y="${y * TS}" width="${TS}" height="${TS}"/>`; }).join('');
  return reg.parts.map(([k, f]) => { const t = board[k], [x, y] = E.unkey(k); return `<path transform="translate(${x * TS} ${y * TS})" d="${tileInfo(t.t, t.r, t.c).feats[f].shape}"/>`; }).join('');
}
// A soft light over a feature, with the rest of the map dimmed. The pieces of a feature are merged first, so
// the bright rim runs only round its true outline (walls, road sides, the edge of the map), never along the
// seams between tiles. Farms come from a fine grid, so they are smoothed into one rounded shape.
// Pass several colors for a feature that players share: it is lit in diagonal stripes of all of them.
function regionGlow(reg, color, board, dim = true, id = 'hl') {
  const cols = [].concat(color), shared = cols.length > 1;
  color = shared ? '#fff' : cols[0];
  const shapes = shapesFor(reg, board);
  const blur = reg.type === 'field' ? 2.4 : 0.7;
  const merge = `<feGaussianBlur in="SourceAlpha" stdDeviation="${blur}" result="b"/><feComponentTransfer in="b" result="s"><feFuncA type="linear" slope="7" intercept="-3"/></feComponentTransfer>`;
  // shared: the light is made in white and used as a mask over the stripes, with the bright rim drawn on top
  const box = glowBox([reg]), area = `x="${box.x0}" y="${box.y0}" width="${box.w}" height="${box.h}"`, band = 15;
  const stripes = () => `
    <pattern id="${id}p" patternUnits="userSpaceOnUse" width="${band * cols.length}" height="${band * cols.length}" patternTransform="rotate(45)">${cols.map((c, i) => `<rect x="${i * band}" width="${band + 0.3}" height="${band * cols.length}" fill="${c}"/>`).join('')}</pattern>
    <mask id="${id}s" maskUnits="userSpaceOnUse" ${area}><g filter="url(#${id}f)">${shapes}</g></mask>
    <filter id="${id}r" x="-5%" y="-5%" width="110%" height="110%">${merge}<feMorphology in="s" operator="erode" radius="1.3" result="e"/><feComposite in="s" in2="e" operator="out" result="r0"/><feGaussianBlur in="r0" stdDeviation=".35" result="ring"/><feFlood flood-color="#fff6dc"/><feComposite in2="ring" operator="in"/></filter>`;
  return `<defs>
    <filter id="${id}f" x="-5%" y="-5%" width="110%" height="110%">${merge}
      <feFlood flood-color="${color}" flood-opacity="${shared ? 0.55 : 0.3}"/><feComposite in2="s" operator="in" result="fill"/>
      <feMorphology in="s" operator="erode" radius="1.3" result="e"/><feComposite in="s" in2="e" operator="out" result="r0"/><feGaussianBlur in="r0" stdDeviation=".35" result="ring"/>
      <feFlood flood-color="#fff6dc"/><feComposite in2="ring" operator="in" result="ringc"/>
      <feMorphology in="s" operator="dilate" radius="3" result="d2"/><feGaussianBlur in="d2" stdDeviation="3.5" result="g"/><feComposite in="g" in2="s" operator="out" result="g2"/>
      <feFlood flood-color="${color}" flood-opacity=".95"/><feComposite in2="g2" operator="in" result="glow"/>
      <feMerge><feMergeNode in="glow"/><feMergeNode in="fill"/>${shared ? '' : '<feMergeNode in="ringc"/>'}</feMerge></filter>${shared ? stripes() : ''}
    <filter id="${id}k" x="-5%" y="-5%" width="110%" height="110%">${merge}<feFlood flood-color="#000"/><feComposite in2="s" operator="in"/></filter>
    <mask id="${id}m" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><rect x="-100000" y="-100000" width="200000" height="200000" fill="#fff"/><g filter="url(#${id}k)">${shapes}</g></mask></defs>
    ${dim ? `<rect x="-100000" y="-100000" width="200000" height="200000" fill="#120c04" opacity=".55" mask="url(#${id}m)"/>` : ''}
    ${shared ? `<rect ${area} fill="url(#${id}p)" mask="url(#${id}s)"/><g filter="url(#${id}r)">${shapes}</g>` : `<g filter="url(#${id}f)">${shapes}</g>`}`;
}
// Big glows (a whole farm, every open road) are expensive to filter, and the phone would redo the filter every
// time the zoom changed. So they are drawn once into a picture, and the map just scales that picture.
function glowBox(regs) {
  const ks = regs.flatMap((r) => r.parts.map((p) => p[0]).concat(r.tiles || []));
  const xy = ks.map(E.unkey), xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const x0 = Math.min(...xs) * TS - 24, y0 = Math.min(...ys) * TS - 24;
  return { x0, y0, w: (Math.max(...xs) + 1) * TS + 24 - x0, h: (Math.max(...ys) + 1) * TS + 24 - y0 };
}
async function glowPicture(inner, b) {
  const sc = Math.min(3, 4096 / Math.max(b.w, b.h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(b.w * sc)}" height="${Math.round(b.h * sc)}" viewBox="${b.x0} ${b.y0} ${b.w} ${b.h}">${inner}</svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.round(b.w * sc); c.height = Math.round(b.h * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res, rej) => { try { c.toBlob((x) => (x ? res(x) : rej(new Error('no bitmap')))); } catch (e) { rej(e); } });
    URL.revokeObjectURL(url);
    return URL.createObjectURL(blob);
  } catch (e) {
    // a browser that will not hand back the bitmap still gets the glow, drawn from the picture directly
    return url;
  }
}
// Dims everything but the given shapes (plain shapes, no filter, so it costs nothing to zoom) and lays the glow
// picture on top once it is ready. tag keeps a late picture from landing after the view has moved on.
function glowLayer(cls, regsByColor, dim) {
  const sv = document.getElementById('ccover');
  const all = regsByColor.flatMap(([regs]) => regs);
  const tag = cls + Math.random().toString(36).slice(2, 8);
  sv.insertAdjacentHTML(cls === 'open' ? 'afterbegin' : 'beforeend', `<g class="${cls}" data-tag="${tag}"></g>`);
  // the picture covers the whole map (plus a margin) when it dims, else just the lit structures
  const bb = bounds(st.model.board);
  const b = dim ? { x0: bb.x0 * TS, y0: bb.y0 * TS, w: (bb.x1 - bb.x0) * TS, h: (bb.y1 - bb.y0) * TS } : glowBox(all);
  const holes = all.map((r) => shapesFor(r, st.model.board)).join('');
  const shade = dim ? `<defs><mask id="${tag}m" maskUnits="userSpaceOnUse" x="${b.x0}" y="${b.y0}" width="${b.w}" height="${b.h}"><g fill="#fff">${Object.keys(st.model.board).map((k) => { const [x, y] = E.unkey(k); return `<rect x="${x * TS}" y="${y * TS}" width="${TS}" height="${TS}"/>`; }).join('')}</g><g fill="#000">${holes}</g></mask></defs>
    <rect x="${b.x0}" y="${b.y0}" width="${b.w}" height="${b.h}" fill="#120c04" opacity="${dim}" mask="url(#${tag}m)"/>` : '';
  const inner = shade + regsByColor.map(([regs, color, type], i) => regionGlow({ type, parts: regs.flatMap((r) => r.parts), tiles: regs.flatMap((r) => r.tiles) }, color, st.model.board, false, tag + 'g' + i)).join('');
  glowPicture(inner, b).then((src) => {
    const g = sv.querySelector(`[data-tag="${tag}"]`);
    if (!g) { URL.revokeObjectURL(src); return; }
    g.innerHTML = `<image href="${src}" x="${b.x0}" y="${b.y0}" width="${b.w}" height="${b.h}" preserveAspectRatio="none"/>`;
    g.dataset.src = src;
    // swap in without a gap: the old picture stays until the new one is ready
    sv.querySelectorAll(`.${cls}`).forEach((o) => { if (o !== g) { if (o.dataset.src) URL.revokeObjectURL(o.dataset.src); o.remove(); } });
  }).catch(() => {});
}
function dropLayer(cls) {
  document.querySelectorAll(`#ccover .${cls}`).forEach((g) => { if (g.dataset.src) URL.revokeObjectURL(g.dataset.src); g.remove(); });
}
function renderHL() {
  const sv = document.getElementById('ccover'), cap = document.getElementById('cccap');
  if (!sv) return;
  renderOpen();
  const hlKey = st.hl && st.model.board[st.hl.k] ? [st.hl.k, st.hl.f, st.hl.seat, st.shown, Object.keys(st.model.board).length].join('|') : '';
  const keep = hlKey && hlKey === st.hlKey && sv.querySelector('.hl');
  if (!keep && !(st.hl && st.model.board[st.hl.k])) dropLayer('hl');
  st.hlKey = hlKey;
  document.querySelectorAll('.cc-m.lit').forEach((e) => e.classList.remove('lit'));
  if (!st.hl || !st.model.board[st.hl.k]) { cap.hidden = true; return; }
  const reg = E.region(st.model, st.hl.k, st.hl.f);
  // lit in the color of whoever holds it, or striped in all their colors when it is shared
  const who = E.owners(reg.meeples);
  if (!keep) glowLayer('hl', [[[reg], (who.length ? who : [st.hl.seat]).map(seatCol), reg.type]], 0.55);
  // light up every meeple on it
  st.model.meeples.forEach((m, i) => { if (reg.meeples.some((x) => x.k === m.k && x.f === m.f)) document.querySelector(`.cc-m[data-mi="${i}"]`)?.classList.add('lit'); });
  cap.hidden = false;
  cap.innerHTML = st.hl.cap || describe(reg);
  cap.onclick = clearHL;
}
function describe(reg) {
  const who = E.owners(reg.meeples);
  const names = who.map((s) => `<b style="color:${seatCol(s)}">${esc(seatName(s))}</b>`).join(', ').replace(/, (?!.*, )/, ' and ');
  const held = who.length > 1 ? `${names} share this` : `${names}’s`;
  const over = st.pub.phase === 'over' && st.shown >= st.pub.seq;
  if (reg.type === 'field') {
    const cities = E.finishedCitiesBy(st.model, reg).length;
    return `${held} farm<small>${reg.tiles.length} tile${reg.tiles.length > 1 ? 's' : ''} · touches ${cities} finished cit${cities === 1 ? 'y' : 'ies'} · ${over ? 'scored' : 'worth'} ${3 * cities} at the end</small>`;
  }
  const n = reg.tiles.length;
  if (reg.type === 'cloister') return `${held} cloister<small>${n} of 9 tiles · ${reg.done ? 'complete, 9 points' : `${n} if the game ended now`}</small>`;
  const pens = reg.type === 'city' && reg.pens ? ` · ${reg.pens} shield${reg.pens > 1 ? 's' : ''}` : '';
  const done = E.value(reg, false), end = E.value(reg, true);
  return `${held} ${reg.type}<small>${n} tile${n > 1 ? 's' : ''}${pens} · ${reg.done ? `complete, ${done} points` : reg.type === 'city' ? `${2 * n + 2 * reg.pens} if finished, ${end} if not` : `${n} so far`}</small>`;
}

// ================================================================ your move
// Step 1 done: the tile is down. Zoom in on it to choose a meeple spot; the player always confirms, even when
// there is nowhere a meeple can go.
function placeTile() {
  const d = st.draft;
  if (!d) return;
  d.stage = 'meeple';
  d.f = null;
  st.camBack = { ...st.cam };
  zoomTo(d.k);
  renderDraft(); renderFoot(); renderDock(); renderSeats();
}
function zoomTo(k) {
  const el = document.getElementById('ccboard');
  const [x, y] = E.unkey(k), W = el.clientWidth, H = el.clientHeight;
  const s = Math.min(2.4, (Math.min(W, H) * 0.48) / TS);
  st.cam = { s, x: W / 2 - (x + 0.5) * TS * s, y: H / 2 - (y + 0.5) * TS * s };
  applyCam(true, false, true);
}
async function confirmMove() {
  if (!st.draft || st.sending) return;
  const d = st.draft, [x, y] = E.unkey(d.k);
  st.sending = true;
  // set before sending: the table's update can arrive before the reply does
  st.mineSent = { k: d.k };
  st.ownShown = preview().length ? d.k : null;
  renderFoot();
  try {
    await call('act', { gameId: st.id, seq: st.pub.seq, cmd: { x, y, r: d.r, f: d.f } });
    // the update arrives through the subscription; fetch it too in case it is slow
    const { data } = await C.sb.from('carc_games').select('*').eq('id', st.id).single();
    if (data && data.version > st.row.version) { st.row = data; st.pub = data.pub; }
    st.draft = null;
    st.sending = false;
    if (st.camBack) { st.cam = st.camBack; st.camBack = null; applyCam(true); }
    play();
  } catch (e) {
    st.sending = false;
    st.mineSent = null;
    st.ownShown = null;
    C.toast(e.message);
    renderFoot();
  }
}

// ================================================================ going back through the game
// The two arrows at the bottom of the map step through every tile laid so far (hold one to run through them).
// The map shows the game as it stood after that move, with that tile outlined in its player's colour. Stepping
// forward to the latest move brings you back to the live game. Live moves wait until then.
function histMoves() { return st.pub.log.filter((e) => e.t === 'place' || e.t === 'discard'); }
function histEnter() {
  document.querySelector('.cc-lib')?.remove();
  st.hist = { i: 0, back: { shown: st.shown, draft: st.draft, hl: st.hl, cam: { ...st.cam } } };
  st.draft = null; st.hl = null;
  document.querySelector('.carc')?.classList.add('histmode');
}
// One step; false when there is nowhere further to go.
function histStep(d) {
  if (!st || st.busy || st.sending) return false;
  // moves that arrive while you look back are not counted: they play out when you return
  const last = histMoves().filter((e) => e.n <= (st.hist ? st.hist.back.shown : st.shown)).length - 1;
  if (!st.hist) {
    if (d > 0 || last < 1) return false;
    histEnter();
    histGo(last - 1, true);
    return true;
  }
  const i = st.hist.i + d;
  if (i < 0) return false;
  if (i >= last) { histExit(); return false; }
  histGo(i, true);
  return true;
}
function wireStep(id, d) {
  const b = document.getElementById(id);
  let t = null, held = false;
  const stop = () => { clearTimeout(t); t = null; };
  const run = () => { held = true; t = b.isConnected && histStep(d) ? setTimeout(run, 170) : null; };
  b.addEventListener('pointerdown', () => { stop(); held = false; t = setTimeout(run, 450); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, stop);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.onclick = () => { stop(); if (!held) histStep(d); held = false; };
}
function renderStep() {
  const p = document.getElementById('ccprev'), n = document.getElementById('ccnext');
  if (!p || !n) return;
  p.disabled = st.hist ? st.hist.i <= 0 : histMoves().filter((e) => e.n <= st.shown).length < 2;
  n.disabled = !st.hist;
}
function histGo(i, follow) {
  const moves = histMoves();
  st.hist.i = i = Math.max(0, Math.min(moves.length - 1, i));
  const e = moves[i];
  st.shown = e.n;
  st.model = modelAt(st.pub, e.n);
  renderTiles(); renderMeeples(); renderSeats(); renderHL(); renderProg();
  const sv = document.getElementById('ccover');
  sv.querySelector('.spots')?.remove();
  renderLast();
  renderStep();
  const lbl = document.getElementById('ccstatus');
  if (lbl) {
    const name = esc(seatName(e.seat)), dot = `<i style="background:${seatCol(e.seat)}"></i>`;
    const pts = (e.scored || []).reduce((a, x) => a + (x.who.includes(e.seat) ? x.pts : 0), 0);
    lbl.hidden = false;
    lbl.innerHTML = `<b>Move ${i + 1} of ${moves.length}</b> ${dot}${name} ${e.t === 'discard' ? 'set aside a tile that fit nowhere' : `placed a tile${e.meeple ? ' and a meeple' : ''}${pts ? `, scoring ${pts}` : ''}`}`;
  }
  if (follow && e.t === 'place') showCell(e.k);
}
function histExit() {
  if (!st.hist) return;
  const back = st.hist.back;
  st.hist = null;
  document.querySelector('.carc')?.classList.remove('histmode');
  st.shown = back.shown; st.draft = back.draft; st.hl = back.hl;
  st.model = modelAt(st.pub, st.shown);
  st.cam = back.cam; applyCam(true);
  renderAll();
  play();
}

// ================================================================ playing the log forward
async function play() {
  if (!st || st.busy || st.hist) return;
  st.busy = true;
  try {
    // A game that was rewound (a move undone by hand) can hand us a different move under a number we
    // already showed: step back and show the board as the server has it.
    const sig = (n) => JSON.stringify(st.pub.log.find((x) => x.n === n) || null);
    if (st.shown > st.pub.seq || (st.shownSig && st.shown > 0 && sig(st.shown) !== 'null' && sig(st.shown) !== st.shownSig)) {
      st.shown = Math.max(0, Math.min(st.shown, st.pub.seq) - (st.shown > st.pub.seq ? 0 : 1));
      st.model = modelAt(st.pub, st.shown);
      renderAll();
    }
    while (st && !st.dead && st.shown < st.pub.seq) {
      const e = st.pub.log.find((x) => x.n === st.shown + 1);
      if (!e) { st.shown = st.pub.seq; st.shownSig = sig(st.shown); st.model = modelAt(st.pub, st.shown); renderAll(); break; }
      await showEvent(e);
      st.shown = e.n;
      st.shownSig = JSON.stringify(e);
      renderLast();
      try { localStorage.setItem('carc-seen-' + st.id, String(st.shown)); } catch {}
    }
  } finally {
    if (st) st.busy = false;
  }
  if (!st || st.dead) return;
  renderAll();
  if (myTurn() && st.introFor !== st.pub.seq) { st.introFor = st.pub.seq; intro(); }
  if (st.pub.phase === 'over' && !st.resultsShown) { st.resultsShown = true; setTimeout(showResults, 500); }
}
const fast = () => reduce() || document.hidden;

async function showEvent(e) {
  const prev = st.model;
  const next = { ...prev, board: { ...prev.board }, meeples: [...prev.meeples], scores: [...prev.scores] };
  applyEv(next, e);
  if (e.t === 'discard') { C.toast('A tile that fit nowhere was set aside.'); return; }
  if (e.t === 'withdraw') { st.model = next; return; }
  if (e.t === 'place') {
    const mine = st.mineSent && st.mineSent.k === e.k;
    st.mineSent = null;
    clearHL();
    st.draft = null;
    // the tile lands: from the dock for others, straight into place for your own
    st.model = { ...prev, board: next.board };
    showCell(e.k);
    renderTiles(); renderSpots();
    if (!mine && !fast()) await landTile(e.k);
    st.model = { ...st.model, meeples: [...prev.meeples, ...(e.meeple ? [e.meeple] : [])] };
    renderMeeples();
    if (e.meeple && !fast()) { const el = document.querySelector(`.cc-m[data-mi="${st.model.meeples.length - 1}"]`); el?.animate([{ transform: 'translate(-50%,-140%) scale(1.3)', opacity: 0 }, { transform: 'translate(-50%,-85%) scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.3,1.5,.5,1)' }); await sleep(380); }
  }
  if (!(e.t === 'place' && st.ownShown === e.k)) for (const s of e.scored || []) await scoreFx(s, e.t === 'final');
  else for (const s of e.scored || []) for (const w of s.who) { const sc = document.querySelector(`[data-score="${w}"]`); if (sc) { sc.textContent = +sc.textContent + s.pts; sc.animate([{ transform: 'scale(1.5)', color: '#fff' }, { transform: 'scale(1)' }], { duration: 600 }); } }
  st.ownShown = null;
  st.model = next;
  renderAll();
  if (e.t === 'place' && !fast()) await sleep(mySeats().includes(e.seat) ? 150 : 350);
}
// A tile flies from the dock to its place on the map.
async function landTile(k) {
  const img = [...document.querySelectorAll('#cctiles img')].pop();
  const pic = document.querySelector('#ccpic img');
  if (!img || !pic) return;
  const a = pic.getBoundingClientRect(), b = img.getBoundingClientRect();
  const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2), sc = a.width / b.width;
  await img.animate([{ transform: `translate(${dx / st.cam.s}px, ${dy / st.cam.s}px) scale(${sc})`, boxShadow: '0 30px 40px rgba(0,0,0,.5)' }, { transform: 'none', boxShadow: '0 0 0 rgba(0,0,0,0)' }], { duration: 650, easing: 'cubic-bezier(.4,.1,.25,1)' }).finished.catch(() => {});
}
// Show a scoring: light up what scored, float the points, and send meeples home.
async function scoreFx(s, final) {
  if (!s.who.length && !final) {
    if (fast()) return;
    const reg = { type: s.type, parts: s.parts, tiles: [...new Set(s.parts.map((p) => p[0]))] };
    flashRegion(reg, '#fff2c4');
    await sleep(600);
    return;
  }
  const col = s.who.length ? seatCol(s.who[0]) : '#fff';
  const reg = { type: s.type, parts: s.parts, tiles: s.type === 'cloister' ? cloisterRing(s.parts[0][0]) : [...new Set(s.parts.map((p) => p[0]))] };
  if (!fast()) flashRegion(reg, s.who.length ? s.who.map(seatCol) : col);
  // points float up from the feature
  const anc = s.back[0] ? anchorOf(s.back[0].k, s.back[0].f) : null;
  if (anc && !fast()) {
    const box = document.getElementById('ccmeeps');
    box.insertAdjacentHTML('beforeend', `<div class="cc-pts" style="left:${anc[0]}px;top:${anc[1]}px;--c:${col}">+${s.pts}</div>`);
    const el = box.lastElementChild;
    el.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-120%) scale(1.15)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-190%) scale(1)', opacity: 0 }], { duration: 1500, easing: 'ease-out' });
    setTimeout(() => el.remove(), 1500);
  }
  for (const w of s.who) {
    const sc = document.querySelector(`[data-score="${w}"]`);
    if (sc) { sc.textContent = +sc.textContent + s.pts; sc.animate([{ transform: 'scale(1.5)', color: '#fff' }, { transform: 'scale(1)' }], { duration: 600 }); }
  }
  if (!final && !fast()) {
    // meeples go back to their owner's spot at the top
    for (const b of s.back) {
      const i = st.model.meeples.findIndex((m) => m.k === b.k && m.f === b.f);
      const el = document.querySelector(`.cc-m[data-mi="${i}"]`), to = document.querySelector(`.cc-seat[data-seat="${b.seat}"] .figs`);
      if (!el || !to) continue;
      const a = el.getBoundingClientRect(), t = to.getBoundingClientRect();
      const ghost = el.cloneNode(true);
      ghost.classList.add('cc-fly');
      ghost.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`;
      document.body.appendChild(ghost);
      el.style.visibility = 'hidden';
      ghost.animate([{ transform: 'none' }, { transform: `translate(${t.left + t.width / 2 - a.left - a.width / 2}px, ${t.top - a.top}px) scale(.4)`, opacity: 0.2 }], { duration: 800, delay: 500, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
      setTimeout(() => ghost.remove(), 1350);
    }
  }
  await sleep(fast() ? 0 : final ? 1100 : 1400);
}
const cloisterRing = (k) => { const [x, y] = E.unkey(k), out = []; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (st.model.board[E.key(x + dx, y + dy)]) out.push(E.key(x + dx, y + dy)); return out; };
function flashRegion(reg, col) {
  const sv = document.getElementById('ccover');
  if (!sv) return;
  sv.insertAdjacentHTML('beforeend', `<g class="flash">${regionGlow(reg, col, st.model.board, false, 'fl' + Math.random().toString(36).slice(2, 7))}</g>`);
  const g = sv.lastElementChild;
  g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1400 });
  setTimeout(() => g.remove(), 1400);
}

// Your turn starts: your tile shows up big, then settles into its spot below the map.
async function intro(again = false) {
  // once the tile settles into the dock the whole map comes into view, so you can see everywhere it could go
  if (reduce() && !again) { fitView(false); return; }
  const cur = tileAt(st.shown);
  if (!cur) return;
  const [t, c] = cur.tile.split('#');
  const mine = mySeats().includes(cur.seat);
  const lbl = !mine ? esc(seatName(cur.seat)) + '’s tile' : mySeats().length > 1 ? esc(seatName(cur.seat)) + ', your tile' : 'Your tile';
  const r = st.draft && cur.seat === st.pub.turn ? st.draft.r : st.rot;
  document.querySelectorAll('.cc-intro').forEach((e) => e.remove());
  document.body.insertAdjacentHTML('beforeend', `<div class="cc-intro"><div class="lbl">${lbl}</div><div class="big">${imgTag(t, r, +c)}</div>${again ? '<div class="tap">Tap anywhere to put it back</div>' : ''}</div>`);
  const ov = document.querySelector('.cc-intro'), big = ov.querySelector('.big');
  if (!reduce()) big.animate([{ transform: 'scale(.4) rotate(-12deg)', opacity: 0 }, { transform: 'scale(1.05) rotate(2deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'ease-out' });
  let closing = false;
  const close = async () => {
    if (!ov.isConnected || closing) return;
    closing = true;
    if (!st.draft && !again) fitView(true);
    const pic = document.getElementById('ccpic');
    if (pic && !reduce()) {
      ov.querySelector('.tap')?.remove();
      const a = big.getBoundingClientRect(), b = pic.getBoundingClientRect();
      ov.querySelector('.lbl').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
      ov.animate([{ background: 'rgba(10,8,4,.55)' }, { background: 'rgba(10,8,4,0)' }], { duration: 520, fill: 'forwards' });
      await big.animate([{ transform: 'none' }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})` }], { duration: 520, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    }
    ov.remove();
  };
  ov.onclick = close;
  if (!again) setTimeout(close, 1400);
}

// ================================================================ the tiles still to come
// Every kind of land tile, how many are still in the bag, and your chance of drawing at least one of them before
// the bag runs out. Turns go round the table, so the draws that will be yours are known: the bag is drawn by
// the next player, then the one after, and so on. (River tiles, drawn first, are left out.)
function libraryData() {
  const p = st.pub, board = st.model.board, n = p.seats.length;
  const gone = {};
  const take = (t) => { const id = String(t).split('#')[0]; gone[id] = (gone[id] || 0) + 1; };
  Object.values(board).forEach((t) => take(t.t));
  p.log.forEach((e) => { if (e.t === 'discard' && e.n <= st.shown) take(e.tile); });
  const hand = tileAt(st.shown);
  if (hand) take(hand.tile);
  const kinds = Object.keys(E.TILES).filter((id) => !E.TILES[id].river).map((id) => {
    const total = E.TILES[id].n - (p.river && id === 'D' ? 1 : 0);
    return { id, total, left: Math.max(0, total - (gone[id] || 0)) };
  }).filter((k) => k.total > 0);
  const land = kinds.reduce((a, k) => a + k.left, 0);
  const riverLeft = p.river ? E.RIVER.reduce((a, id) => a + E.TILES[id].n - (gone[id] || 0), 0) : 0;
  const bag = land + Math.max(0, riverLeft);
  // whose turn draws each tile in the bag: the next player after the one holding a tile, then round
  const me = meSeat(), from = hand ? hand.seat : p.turn;
  let mine = 0;
  if (me != null) for (let i = bag - land; i < bag; i++) if ((from + 1 + i) % n === me) mine++;
  // chance at least one of k such tiles lands among your d draws out of the L land tiles
  const atLeastOne = (k, d, L) => { if (!k || !d) return 0; let none = 1; for (let i = 0; i < d; i++) none *= (L - k - i) / (L - i); return 1 - Math.max(0, none); };
  const view = { ...p, board };
  for (const k of kinds) {
    k.p = me == null ? (land ? k.left / land : 0) : atLeastOne(k.left, mine, land);
    k.fits = k.left ? Object.keys(E.legalSpots(view, k.id)).length > 0 : true;
  }
  return { kinds, hand, land, mine, me };
}
function showLibrary() {
  document.querySelector('.cc-lib')?.remove();
  const d = libraryData();
  const pct = (x) => (!x ? '' : x >= 0.995 ? '100%' : x < 0.01 ? '<1%' : Math.round(x * 100) + '%');
  const cell = (k) => `<div class="cl-t${k.left ? '' : ' out'}"><div class="cl-pic">${imgTag(k.id, 0, 0)}${k.left && !k.fits ? '<span class="cl-nofit">no spot now</span>' : ''}</div>
    <div class="cl-ln"><b>${k.left}</b><small>/${k.total}</small><span class="cl-pc">${pct(k.p)}</span></div><div class="cl-bar">${k.p ? `<i style="width:${Math.max(4, k.p * 100)}%"></i>` : ''}</div></div>`;
  const kinds = d.kinds.sort((a, b) => b.left - a.left || b.total - a.total || a.id.localeCompare(b.id));
  const you = d.me == null ? '' : mySeats().length > 1 ? esc(seatName(d.me)) + ' has' : 'You have';
  const sub = d.me == null
    ? `${d.land} land tiles in the bag. The % is the chance the next one drawn is that kind.`
    : d.mine ? `${d.land} land tiles in the bag. ${you} ${d.mine} more draw${d.mine === 1 ? '' : 's'}; the % is the chance of drawing at least one of that kind before the game ends.`
    : `${d.land} land tiles in the bag. ${you} no more draws this game.`;
  const ov = document.createElement('div');
  ov.className = 'cc-lib';
  ov.innerHTML = `<div class="cl-sheet" role="dialog" aria-label="Tiles still to come">
    <div class="cl-hd"><div><h3>Tiles still to come</h3><small>${sub}</small></div><button class="cl-x" aria-label="Close">×</button></div>
    <div class="cl-grid">${kinds.map(cell).join('')}</div>
  </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => { if (e.target === ov || e.target.closest('.cl-x')) ov.remove(); };
  window.addEventListener('hashchange', () => ov.remove(), { once: true });
}

// ================================================================ end of the game
const KCOL = { city: '#c0603a', road: '#a8834e', cloister: '#d9b25a', field: '#6f9a3e' };
// Highlights pulled from the log: every scoring during play and at the end says what scored, its size,
// its points and who got them.
function gameStats() {
  const ev = [];
  for (const e of st.pub.log) {
    if (e.t === 'place') for (const x of e.scored || []) ev.push({ ...x, n: e.n, seat: e.seat, final: false });
    if (e.t === 'final') for (const x of e.scored || []) ev.push({ ...x, n: e.n, final: true });
  }
  const top = (type, key) => ev.filter((x) => x.type === type).sort((a, b) => (b[key] || 0) - (a[key] || 0) || b.pts - a.pts)[0];
  let turn = null;
  for (const e of st.pub.log) {
    if (e.t !== 'place') continue;
    const per = {};
    for (const x of e.scored || []) for (const w of x.who) per[w] = (per[w] || 0) + x.pts;
    for (const [w, p] of Object.entries(per)) if (!turn || p > turn.pts) turn = { seat: +w, pts: p };
  }
  const done = (type) => ev.filter((x) => x.type === type && !x.final).length;
  const lost = ev.filter((x) => !x.final && !x.who.length).reduce((a, x) => a + x.pts, 0);
  return { city: top('city', 'tiles'), road: top('road', 'tiles'), farm: top('field', 'pts'), turn, cities: done('city'), roads: done('road'), cloisters: done('cloister'), lost };
}
function statsHTML() {
  const g = gameStats(), who = (x) => (x.who.length ? x.who.map((w) => `<b style="color:${seatCol(w)}">${esc(seatName(w))}</b>`).join(' and ') : 'nobody claimed it');
  const card = (key, label, x, big, sub) => x ? `<button class="st tap" data-st="${key}"><small>${label}</small><span class="big">${big}</span><span class="sub">${sub}</span></button>` : '';
  const plain = (label, big, sub) => `<div class="st"><small>${label}</small><span class="big">${big}</span><span class="sub">${sub}</span></div>`;
  const tiles = (n) => `${n} tile${n === 1 ? '' : 's'}`;
  return `<h3 class="hh">Highlights</h3><div class="stats">
    ${card('city', 'Biggest city', g.city, g.city && tiles(g.city.tiles), g.city && `${g.city.pts} pts${g.city.final ? ', unfinished' : ''} · ${who(g.city)}`)}
    ${card('road', 'Longest road', g.road, g.road && tiles(g.road.tiles), g.road && `${g.road.pts} pts${g.road.final ? ', unfinished' : ''} · ${who(g.road)}`)}
    ${card('farm', 'Best farm', g.farm, g.farm && `${g.farm.pts} pts`, g.farm && `${g.farm.cities} cit${g.farm.cities === 1 ? 'y' : 'ies'} · ${who(g.farm)}`)}
    ${g.turn ? plain('Biggest turn', `${g.turn.pts} pts`, `<b style="color:${seatCol(g.turn.seat)}">${esc(seatName(g.turn.seat))}</b> with one tile`) : ''}
    ${plain('Finished', `${g.cities} + ${g.roads}`, `cities + roads · ${g.cloisters} cloister${g.cloisters === 1 ? '' : 's'}`)}
    ${plain('Left on the table', `${g.lost} pts`, 'finished with no one on them')}
  </div>`;
}
function showResults() {
  if (!st || st.pub.phase !== 'over') return;
  document.querySelectorAll('.cc-results').forEach((e) => e.remove());
  const r = st.pub.result, bd = st.pub.breakdown || [];
  const order = st.pub.seats.map((_, i) => i).sort((a, b) => r.scores[b] - r.scores[a]);
  const rows = order.map((i, place) => `<div class="row${r.winners.includes(i) ? ' win' : ''}" style="--c:${seatCol(i)}"><span class="pl">${place + 1}</span>${meepleImg(st.pub.seats[i].color, 'front', 26)}<b>${esc(seatName(i))}</b><span class="tot">${r.scores[i]}</span>
    <div class="split">${['city', 'road', 'cloister', 'field'].map((c) => r.scores[i] ? `<i style="flex:${bd[i]?.[c] ?? 0};background:${KCOL[c]}"></i>` : '').join('')}</div>
    <div class="cats">${['city', 'road', 'cloister', 'field'].map((c) => `<span><small><i style="background:${KCOL[c]}"></i>${{ city: 'Cities', road: 'Roads', cloister: 'Cloisters', field: 'Farms' }[c]}</small>${bd[i]?.[c] ?? 0}</span>`).join('')}</div></div>`).join('');
  const names = r.winners.map(seatName).map(esc).join(' and ');
  document.body.insertAdjacentHTML('beforeend', `<div class="cc-results"><div class="cc-rcard"><button class="x" aria-label="Close">✕</button>
    <div class="crown">${r.winners.map((w) => meepleImg(st.pub.seats[w].color, 'front', 54)).join('')}</div>
    <h2>${names} ${r.winners.length > 1 ? 'share the win' : 'wins'}</h2>${r.withdrew != null ? `<p class="wd">${esc(seatName(r.withdrew))} withdrew.</p>` : ''}
    <div class="tbl">${rows}</div>${statsHTML()}<p class="hint">Tap any farmer or meeple on the map to see what it held.</p></div></div>`);
  const ov = document.querySelector('.cc-results');
  ov.querySelector('.cc-rcard').animate([{ transform: 'translateY(30px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, easing: 'ease-out' });
  ov.querySelector('.x').onclick = () => ov.remove();
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  // tap a highlight: close the card and light that structure up on the map
  const g = gameStats();
  ov.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => {
    const x = g[b.dataset.st];
    const part = x?.parts?.find(([k]) => st.model.board[k]);
    if (!part) return;
    ov.remove();
    const name = { city: 'Biggest city', road: 'Longest road', farm: 'Best farm' }[b.dataset.st];
    st.hl = { k: part[0], f: part[1], seat: x.who[0] ?? -1, cap: `${name}<small>${b.querySelector('.big').textContent} · ${b.querySelector('.sub').innerHTML}</small>` };
    renderHL();
    fitView(true);
  });
}

// ================================================================ lobby
function miniMap(pub) {
  const b = bounds(pub.board), w = b.x1 - b.x0 - 2, h = b.y1 - b.y0 - 2;
  const s = 64 / Math.max(w, h, 1);
  const kinds = Object.entries(pub.board).map(([k, t]) => { const [x, y] = E.unkey(k); const ek = [0, 1, 2, 3].map((e) => E.edgeKindAt(t.t, t.r, e)); const city = ek.filter((e) => e === 'C').length; const fill = city >= 3 ? '#cdb488' : city ? '#a9b46a' : TILES_RIVER(t.t) ? '#6aa0b8' : '#7fae47'; return `<rect x="${(x - b.x0 - 1) * s}" y="${(y - b.y0 - 1) * s}" width="${s}" height="${s}" fill="${fill}" stroke="#2f4419" stroke-width=".4"/>`; }).join('');
  return `<svg class="cc-mini" viewBox="0 0 ${w * s} ${h * s}" width="64" height="64">${kinds}</svg>`;
}
const TILES_RIVER = (t) => !!E.TILES[t]?.river;
// Picking your meeple colour: a row of the five meeples, taken ones faded; your last pick is remembered.
const savedColor = () => { try { return localStorage.getItem('carc-color') || ''; } catch { return ''; } };
const saveColor = (c) => { try { localStorage.setItem('carc-color', c); } catch {} };
function colorRow(name, taken = [], sel = '') {
  if (!sel || taken.includes(sel)) sel = (E.COLORS.includes(savedColor()) && !taken.includes(savedColor()) ? savedColor() : E.COLORS.find((c) => !taken.includes(c))) || '';
  return `<div class="cc-colors" data-cgroup="${name}" role="radiogroup" aria-label="Your color">${E.COLORS.map((c) => `<button type="button" role="radio" class="cc-col${c === sel ? ' on' : ''}" data-col="${c}" aria-checked="${c === sel}" aria-label="${c}"${taken.includes(c) ? ' disabled' : ''} style="--c:${COL[c]}">${meepleImg(c, 'front', 26)}</button>`).join('')}</div>`;
}
const pickedColor = (name) => document.querySelector(`[data-cgroup="${name}"] .cc-col.on`)?.dataset.col;
function wireColors() {
  document.querySelectorAll('.cc-col').forEach((b) => (b.onclick = () => {
    if (b.disabled) return;
    b.parentElement.querySelectorAll('.cc-col').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    saveColor(b.dataset.col);
  }));
}
const seatDot = (i) => (i.color ? meepleImg(i.color, 'front', 15) : '');

export async function carcLobby(ctx) {
  C = ctx;
  document.body.classList.add('incarc');
  const me = C.player.id;
  const [{ data: games }, { data: players }] = await Promise.all([
    C.sb.from('carc_games').select('id, host, status, test, river, invites, seats, pub, waiting_pid, updated_at').contains('pids', [me]).neq('status', 'cancelled').order('updated_at', { ascending: false }).limit(40),
    C.sb.from('players').select('id, name').order('name'),
  ]);
  if (!document.body.classList.contains('incarc') || location.hash !== '#carcassonne') return;
  const all = games || [];
  const invites = all.filter((g) => g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'));
  const pending = all.filter((g) => g.status === 'waiting' && g.host === me);
  const active = all.filter((g) => g.status === 'active');
  const yourMove = active.filter((g) => g.waiting_pid === me);
  const others = active.filter((g) => g.waiting_pid !== me);
  const over = all.filter((g) => g.status === 'over').slice(0, 8);
  const friends = (players || []).filter((p) => p.id !== me);
  const openNew = !invites.length && !active.length && !pending.length;
  const pick = new Set();
  const names = (g) => (g.seats || g.invites).map((s) => (s.pid === me && !g.test ? 'You' : s.name));
  const dots = (g) => (g.seats || []).map((s) => `<i style="background:${COL[s.color]}"></i>`).join('');
  const card = (g, label) => `<a class="cc-gcard" href="#carc/${g.id}">${g.pub ? miniMap(g.pub) : ''}<div class="gi"><b>${esc(names(g).join(', '))}</b><small><span class="dots">${dots(g)}</span>${label}</small></div>${g.waiting_pid === me && g.status === 'active' ? '<span class="go">Go</span>' : ''}${g.test || g.status === 'over' && g.host === me ? `<button class="gdel" data-delg="${g.id}" aria-label="Delete this game">Delete</button>` : g.status === 'active' ? `<button class="gdel" data-wdg="${g.id}" aria-label="Withdraw from this game">Withdraw</button>` : ''}</a>`;
  const waitWho = (g) => { const w = E.waitingOn(g.pub); return w == null ? '' : `${g.test ? g.pub.seats[w].name + ' to play' : 'Waiting on ' + g.pub.seats[w].name} · ${g.pub.left + 1} tiles left`; };
  C.$app.innerHTML = `<div class="cc-lobby">
    <div class="cc-hero"><a class="back" href="#" aria-label="Back to the shelf"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 2.5 L4 21.5 M19 2.5 L20 21.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.6 8 H19.4 M4.3 14 H19.7 M4 20 H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="3.6" width="2.2" height="4" rx=".4" fill="currentColor"/><rect x="10" y="4.4" width="2" height="3.2" rx=".4" fill="currentColor" opacity=".7"/><rect x="13" y="10" width="2.2" height="3.6" rx=".4" fill="currentColor"/><circle cx="8" cy="18.2" r="1.5" fill="currentColor"/></svg></a>${heroSVG()}</div>
    <div class="cc-body">
    ${invites.map((g) => `<div class="cc-inv"><div><b>${esc(g.invites.find((i) => i.status === 'host')?.name || 'Someone')}</b> invited you to Carcassonne${g.invites.length > 2 ? ` with ${esc(g.invites.filter((i) => i.pid !== me && i.status !== 'host').map((i) => i.name).join(', '))}` : ''}${g.river ? ', with the river' : ''}.</div><div class="sub">Your color</div>${colorRow('inv' + g.id, g.invites.filter((i) => i.pid !== me && (i.status === 'host' || i.status === 'accepted') && i.color).map((i) => i.color))}<div class="row"><button class="cc-btn" data-yes="${g.id}">Accept</button><button class="cc-btn ghost" data-no="${g.id}">Not now</button></div></div>`).join('')}
    ${yourMove.length ? `<h2>Your turn</h2>${yourMove.map((g) => card(g, g.test ? waitWho(g) : `Your turn · ${g.pub.left + 1} tiles left`)).join('')}` : ''}
    ${others.length ? `<h2>In play</h2>${others.map((g) => card(g, waitWho(g))).join('')}` : ''}
    ${pending.map((g) => { const yes = g.invites.filter((i) => i.status === 'accepted'); const wait = g.invites.filter((i) => i.status === 'invited'); return `<div class="cc-pend"><b>Your table${g.river ? ' · with the river' : ''}</b><small>${yes.length ? `In: ${yes.map((i) => `${seatDot(i)}${esc(i.name)}`).join(', ')}. ` : ''}${wait.length ? `Waiting on ${esc(wait.map((i) => i.name).join(', '))}.` : ''}</small><div class="row">${yes.length ? `<button class="cc-btn" data-start="${g.id}">Start with ${yes.length + 1} players</button>` : ''}<button class="cc-btn ghost" data-cancel="${g.id}">Call it off</button></div></div>`; }).join('')}
    <button class="foldhead cc-fold" id="ccnew" aria-expanded="${openNew}"><span>New game</span><span class="fold-ic" aria-hidden="true"></span></button>
    <div class="foldbody${openNew ? ' open' : ''}" id="ccnewbody"><div class="foldin"><div class="cc-new">
      <div class="sub">Invite up to four friends</div><div class="fchips">${friends.map((p) => `<button class="fchip" data-f="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      <div class="sub">Your color</div>${colorRow('new')}
      <label class="cc-river"><input type="checkbox" id="ccriver"><span class="sw"></span><span><b>Start with the river</b><small>12 river tiles are laid first, then the land</small></span></label>
      <button class="cc-btn" id="ccinvite" disabled>Send invites</button>
      <div class="cc-test"><div><b>Test table</b><small>Play every seat yourself</small></div><div class="step"><button id="tminus">-</button><span id="tn">2</span><button id="tplus">+</button></div><button class="cc-btn ghost" id="cctest">Start</button></div>
    </div></div></div>
    ${over.length ? `<h2>Finished</h2>${over.map((g) => card(g, `${g.pub.result.winners.map((s) => g.pub.seats[s].name).join(' and ')} won with ${Math.max(...g.pub.result.scores)}`)).join('')}` : ''}
    </div></div>`;
  window.scrollTo(0, 0);
  wireColors();
  const ng = document.getElementById('ccnew'), nbody = document.getElementById('ccnewbody');
  ng.onclick = () => { const open = !nbody.classList.contains('open'); nbody.classList.toggle('open', open); ng.setAttribute('aria-expanded', open); };
  const inv = document.getElementById('ccinvite');
  document.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.f;
    if (pick.has(id)) pick.delete(id); else if (pick.size < 4) pick.add(id);
    b.classList.toggle('on', pick.has(id));
    inv.disabled = !pick.size;
    inv.textContent = pick.size ? `Send ${pick.size} invite${pick.size > 1 ? 's' : ''}` : 'Send invites';
  }));
  const river = () => document.getElementById('ccriver').checked;
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { C.toast(e.message); btn.disabled = false; } };
  inv.onclick = () => busy(inv, async () => { await call('create', { invite: [...pick], river: river(), color: pickedColor('new') }); C.toast('Invites sent.'); carcLobby(C); });
  let tn = 2;
  const tl = document.getElementById('tn');
  document.getElementById('tminus').onclick = () => { tn = Math.max(2, tn - 1); tl.textContent = tn; };
  document.getElementById('tplus').onclick = () => { tn = Math.min(5, tn + 1); tl.textContent = tn; };
  const tb = document.getElementById('cctest');
  tb.onclick = () => busy(tb, async () => { const r = await call('create', { test: tn, river: river(), color: pickedColor('new') }); location.hash = '#carc/' + r.game.id; });
  document.querySelectorAll('[data-yes]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('answer', { gameId: b.dataset.yes, accept: true, color: pickedColor('inv' + b.dataset.yes) }); if (r.game.status === 'active') location.hash = '#carc/' + r.game.id; else { C.toast('You are in. The game starts when everyone has answered.'); carcLobby(C); } })));
  document.querySelectorAll('[data-no]').forEach((b) => (b.onclick = () => busy(b, async () => { await call('answer', { gameId: b.dataset.no, accept: false }); carcLobby(C); })));
  document.querySelectorAll('[data-start]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('start', { gameId: b.dataset.start }); location.hash = '#carc/' + r.game.id; })));
  document.querySelectorAll('[data-delg]').forEach((b) => (b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); C.confirmSheet('Delete this game for good?', 'Delete', async () => { try { await call('delete', { gameId: b.dataset.delg }); carcLobby(C); } catch (e) { C.toast(e.message); } }); }));
  document.querySelectorAll('[data-wdg]').forEach((b) => (b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); C.confirmSheet('Withdraw from this game? The others win.', 'Withdraw', async () => { try { await call('resign', { gameId: b.dataset.wdg }); carcLobby(C); } catch (e) { C.toast(e.message); } }); }));
  document.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => C.confirmSheet('Call off this table? The invites are withdrawn.', 'Call it off', async () => { try { await call('delete', { gameId: b.dataset.cancel }); carcLobby(C); } catch (e) { C.toast(e.message); } })));
  if (!lobbyCh) lobbyCh = C.sb.channel('carc-lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'carc_games' }, (p) => {
    const g = p.new || {};
    if (location.hash === '#carcassonne' && (g.pids || []).includes(me)) { clearTimeout(carcLobby._t); carcLobby._t = setTimeout(() => carcLobby(C), 400); }
  }).subscribe();
}

export async function carcBadge(sb, me) {
  const { data } = await sb.from('carc_games').select('status, invites, waiting_pid').contains('pids', [me]).in('status', ['waiting', 'active']);
  return (data || []).filter((g) => (g.status === 'active' && g.waiting_pid === me) || (g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'))).length;
}
