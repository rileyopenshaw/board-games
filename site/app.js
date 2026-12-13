import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, DEV_FUNCTION } from './config.js';
import * as E from './engine.js';
import * as A from './art.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let session = null;
let channel = null;
let current = { game: null, view: null };
let ui = { mode: null, sel: null };

function toast(msg, ms = 3200) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}

// The dev preview (dev--*.netlify.app) and local testing use DEV_FUNCTION from config.js.
// Set it to 'game-dev' while rules changes are being tried, so live games are not affected.
const IS_DEV = location.hostname.startsWith('dev--') || location.hostname === 'localhost';
const FN = IS_DEV ? DEV_FUNCTION || 'game' : 'game';

async function call(body) {
  const { data, error } = await sb.functions.invoke(FN, { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function setWho() {
  const who = document.getElementById('who');
  if (!session) { who.innerHTML = ''; return; }
  const name = session.user.user_metadata?.display_name || session.user.email;
  who.innerHTML = `<span class="name">${esc(name)}</span> <a href="#" id="signout">Sign out</a>`;
  document.getElementById('signout').onclick = async (e) => { e.preventDefault(); await sb.auth.signOut(); };
}

// ------------------------------------------------------------------ routing
function route() {
  if (channel) { sb.removeChannel(channel); channel = null; }
  ui = { mode: null, sel: null };
  if (!session) return renderAuth();
  const m = location.hash.match(/^#game\/(.+)$/);
  if (m) return openGame(m[1]);
  return renderLobby();
}
window.addEventListener('hashchange', route);
if (IS_DEV) document.querySelector('.brand').insertAdjacentHTML('beforeend', ' <small class="devtag">Dev</small>');
document.getElementById('brand').onclick = () => { location.hash = ''; };

let booted = false;
sb.auth.onAuthStateChange((_e, s) => {
  const changed = !booted || (s?.user?.id || null) !== (session?.user?.id || null);
  booted = true;
  session = s;
  setWho();
  if (changed) route();
});

// ------------------------------------------------------------------ auth
function renderAuth(mode = 'in') {
  $app.innerHTML = `
  <div class="panel" style="max-width:420px;margin:30px auto">
    <h2>${mode === 'in' ? 'Sign in' : 'Create account'}</h2>
    ${mode === 'up' ? '<label>Your name</label><input id="name" autocomplete="nickname" placeholder="What your opponent sees">' : ''}
    <label>Email</label><input id="email" type="email" autocomplete="email">
    <label>Password</label><input id="pw" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}">
    <div class="err" id="err"></div>
    <div class="row" style="margin-top:8px"><button class="btn us" id="go">${mode === 'in' ? 'Sign in' : 'Create account'}</button></div>
    <p class="muted center" style="margin-top:14px"><a href="#" id="swap">${mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</a></p>
  </div>`;
  document.getElementById('swap').onclick = (e) => { e.preventDefault(); renderAuth(mode === 'in' ? 'up' : 'in'); };
  const err = document.getElementById('err');
  document.getElementById('go').onclick = async () => {
    err.textContent = '';
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('pw').value;
    if (mode === 'in') {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) err.textContent = error.message;
    } else {
      const name = document.getElementById('name').value.trim() || email.split('@')[0];
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: name }, emailRedirectTo: location.origin } });
      if (error) err.textContent = error.message;
      else if (!data.session) {
        $app.innerHTML = `<div class="panel" style="max-width:420px;margin:30px auto"><h2>Check your email</h2><p>We sent a confirmation link to <b>${esc(email)}</b>. Click it, then come back here and sign in.</p><button class="btn ghost" id="back">Back to sign in</button></div>`;
        document.getElementById('back').onclick = () => renderAuth('in');
      }
    }
  };
}

// ------------------------------------------------------------------ lobby
async function renderLobby() {
  $app.innerHTML = `
  <div class="panel">
    <h2>New battle</h2>
    <div class="row">
      <div><label>Scenario</label><select id="scen">${Object.entries(E.SCENARIOS).map(([k, s]) => `<option value="${k}">${k}. ${esc(s.name)}</option>`).join('')}</select></div>
      <div><label>Your side</label><select id="side"><option value="US">US</option><option value="DE">Germany</option></select></div>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn us" id="create">Create game</button></div>
  </div>
  <div class="panel">
    <h2>Join a battle</h2>
    <div class="row"><input id="code" placeholder="Game code" style="text-transform:uppercase" maxlength="6"><button class="btn de" id="join" style="flex:0 0 auto">Join</button></div>
    <div class="err" id="jerr"></div>
  </div>
  <div class="panel"><h2>Your games</h2><ul class="games" id="games"><li class="muted">Loading…</li></ul></div>`;
  document.getElementById('create').onclick = async (e) => {
    e.target.disabled = true;
    try {
      const { game } = await call({ op: 'create', scenario: document.getElementById('scen').value, side: document.getElementById('side').value });
      location.hash = `#game/${game.id}`;
    } catch (er) { toast(er.message); e.target.disabled = false; }
  };
  document.getElementById('join').onclick = async () => {
    try {
      const { game } = await call({ op: 'join', code: document.getElementById('code').value });
      location.hash = `#game/${game.id}`;
    } catch (er) { document.getElementById('jerr').textContent = er.message; }
  };
  const { data: games, error } = await sb.from('games').select('*').order('updated_at', { ascending: false });
  const ul = document.getElementById('games');
  if (error) { ul.innerHTML = `<li class="err">${esc(error.message)}</li>`; return; }
  if (!games.length) { ul.innerHTML = '<li class="muted">No games yet.</li>'; return; }
  const me = session.user.id;
  ul.innerHTML = games.map((g) => {
    const mySide = g.us_player === me ? 'US' : 'DE';
    const opp = mySide === 'US' ? g.de_name : g.us_name;
    let st = '<span class="pill">Waiting for opponent</span>';
    if (g.status === 'active') st = g.phase === 'bid' ? '<span class="pill go">Choose initiative</span>' : g.active_side === mySide ? '<span class="pill go">Your turn</span>' : '<span class="pill">Their turn</span>';
    if (g.status === 'over') st = `<span class="pill">${g.winner === mySide ? 'You won' : 'You lost'}</span>`;
    return `<li><div><b>${g.scenario}. ${esc(E.SCENARIOS[g.scenario]?.name || '')}</b><br><span class="muted">You: ${E.SIDE_NAME[mySide]}${opp ? ' vs ' + esc(opp) : ''} · code ${g.code}</span></div><div class="row" style="flex:0 0 auto">${st}<a class="btn small" href="#game/${g.id}">Open</a></div></li>`;
  }).join('');
}

// ------------------------------------------------------------------ game
async function openGame(id) {
  $app.innerHTML = '<p class="muted center">Loading battle…</p>';
  const { data: game, error } = await sb.from('games').select('*').eq('id', id).maybeSingle();
  if (error || !game) { $app.innerHTML = '<div class="panel">Game not found. <a href="#">Back</a></div>'; return; }
  current = { game, view: null };
  ui.rot = undefined;
  channel = sb.channel('game-' + id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_views', filter: `game_id=eq.${id}` }, (p) => {
      if (p.new && p.new.user_id === session.user.id) applyView(p.new.view);
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` }, async (p) => {
      const wasWaiting = current.game.status === 'waiting';
      current.game = p.new;
      if (wasWaiting && p.new.status !== 'waiting') await loadView();
    })
    .subscribe();
  if (game.status === 'waiting') return renderWaiting();
  await loadView();
}

async function loadView() {
  const { data } = await sb.from('game_views').select('view').eq('game_id', current.game.id).eq('user_id', session.user.id).maybeSingle();
  if (data) applyView(data.view);
  else renderWaiting();
}

// Refresh when returning to the tab (in case realtime dropped).
document.addEventListener('visibilitychange', () => { if (!document.hidden && current.game && location.hash.startsWith('#game/') && session) loadView(); });

function renderWaiting() {
  const g = current.game;
  $app.innerHTML = `<div class="panel center" style="max-width:480px;margin:30px auto">
    <h2>Waiting for your opponent</h2>
    <p>Send your friend this code. They sign in, choose <b>Join a battle</b> and enter it.</p>
    <div class="code">${g.code}</div>
    <p class="muted">Scenario ${g.scenario}: ${esc(E.SCENARIOS[g.scenario]?.name || '')} · You play ${g.us_player === session.user.id ? 'US' : 'Germany'}</p>
    <p class="muted">This page updates by itself when they join.</p>
    <button class="btn ghost small" id="cancel">Cancel game</button>
  </div>`;
  document.getElementById('cancel').onclick = async () => { await call({ op: 'resign', gameId: g.id }); location.hash = ''; };
}

async function send(cmd) {
  try {
    const res = await call({ op: 'act', gameId: current.game.id, cmd });
    ui = { mode: null, sel: null };
    applyView(res.view);
  } catch (e) {
    toast(e.message);
  }
}

// Every new view goes through here: it triggers dice animations and objective effects.
let seen = { gameId: null, logN: null, points: null };
function applyView(v) {
  if (!v) return;
  if (current.view && v.seq < current.view.seq) return; // stale realtime message
  const gid = current.game.id;
  if (seen.gameId !== gid) seen = { gameId: gid, logN: null, points: null };
  const maxN = Math.max(0, ...v.log.map((l) => l.n));
  if (seen.logN !== null) {
    const rolls = v.log.filter((l) => l.n > seen.logN && l.dice).sort((a, b) => a.n - b.n);
    rolls.forEach(queueDice);
  }
  seen.logN = maxN;
  current.view = v;
  renderGame();
  seen.points = { ...v.points };
}

const myTurn = () => current.view.phase === 'turn' && current.view.active === current.view.you && !current.view.winner;

function tinyCard(c) {
  if (!c) return '<span class="muted">none</span>';
  const t = E.CARD_TYPES[c.type];
  return `<div class="card tiny ${c.side} ${c.type === 'FogOfWar' ? 'fog' : ''}"><div class="init">${t.init}</div>${c.squad ? `<div class="sq sq${c.squad}">${c.squad}</div>` : ''}${A.cardArt(c)}<div class="t">${esc(t.name)}</div></div>`;
}

// Supply and play areas drawn as fanned stacks of cards, one stack per card kind.
function clusters(cards) {
  if (!cards.length) return '<p class="muted">Empty</p>';
  const groups = {};
  for (const c of cards) (groups[E.cardLabel(c)] ||= []).push(c);
  const order = Object.values(groups).sort((a, b) => E.CARD_TYPES[b[0].type].init - E.CARD_TYPES[a[0].type].init || (a[0].squad || '').localeCompare(b[0].squad || ''));
  return `<div class="clusters">${order.map((g) => {
    const shown = g.slice(0, 4);
    return `<div class="stack" style="--n:${shown.length}">${shown.map((c, i) => `<div class="fan" style="--i:${i};--r:${(i - (shown.length - 1) / 2) * 5}deg">${tinyCard(c)}</div>`).join('')}<span class="count">×${g.length}</span></div>`;
  }).join('')}</div>`;
}

// ------------------------------------------------------------------ board svg
const TW = 150, TH = 150;

function rotKey() { return 'un-rot-' + current.game.id; }
function getRot(v) {
  try { const r = localStorage.getItem(rotKey()); if (r !== null) return Number(r); } catch {}
  // Default: put your own entry point at the bottom of the screen.
  const sp = v.spawns.find((s) => s.side === v.you);
  if (!sp) return 0;
  let best = 0, bestY = -Infinity;
  for (const r of [0, 90, 180, 270]) {
    const L = layout(v, r);
    const y = L.pos[sp.tile].y;
    if (y > bestY + 1) { bestY = y; best = r; }
  }
  return best;
}
function setRot(r) { try { localStorage.setItem(rotKey(), String(r)); } catch {} }

function layout(v, rot) {
  const rotP = (x, y) => (rot === 90 ? [-y, x] : rot === 180 ? [-x, -y] : rot === 270 ? [y, -x] : [x, y]);
  const c = {};
  for (const t of v.tiles) c[t.id] = rotP(t.col * TW + TW / 2, t.row * (TH / 2) + TH / 2);
  const xs = Object.values(c).map((p) => p[0]), ys = Object.values(c).map((p) => p[1]);
  const minX = Math.min(...xs) - TW / 2, minY = Math.min(...ys) - TH / 2;
  const pos = {};
  for (const [id, [x, y]] of Object.entries(c)) pos[id] = { x: x - minX - TW / 2, y: y - minY - TH / 2, cx: x - minX, cy: y - minY };
  return { pos, W: Math.max(...xs) - minX + TW / 2, H: Math.max(...ys) - minY + TH / 2 };
}

function boardSVG(v) {
  const rot = ui.rot ?? (ui.rot = getRot(v));
  const L = layout(v, rot);
  const mode = ui.mode;
  const hlTiles = new Set(mode?.hlTiles || []);
  const pathTiles = new Set(mode?.path || []);
  const pickUnits = new Map(mode?.pickUnits || []);
  let s = `<svg class="board${mode?.onTile && !mode?.onUnit ? ' tilepick' : ''}" viewBox="-6 -6 ${L.W + 12} ${L.H + 12}" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  for (const t of v.tiles) {
    const { x, y } = L.pos[t.id];
    const cls = ['tile', hlTiles.has(t.id) ? 'hl' : '', pathTiles.has(t.id) ? 'path' : '', mode?.hlTiles && !hlTiles.has(t.id) && !pathTiles.has(t.id) ? 'dim' : ''].join(' ');
    s += `<g class="${cls}" data-tile="${t.id}" transform="translate(${x},${y})">`;
    s += A.tileArt(t, TW, TH);
    s += `<rect class="base" x="2" y="2" width="${TW - 4}" height="${TH - 4}" rx="6" fill="none"/>`;
    // cover shield
    s += `<path d="M10 ${TH - 32} h24 v11 q0 11 -12 15 q-12 -4 -12 -15z" fill="#2b2a24" stroke="#fff" stroke-width="1.5"/><text x="22" y="${TH - 14}" font-size="13" fill="#fff" text-anchor="middle" font-family="Oswald">${t.cover === 'hill' ? '3/1' : t.cover}</text>`;
    s += `<text x="${TW - 10}" y="${TH - 10}" font-size="15" fill="#fff" stroke="rgba(0,0,0,.45)" stroke-width="3" paint-order="stroke" text-anchor="end" font-family="Oswald">${t.id}</text>`;
    // objective flag: gold and glowing when someone controls it
    if (t.obj) {
      const owner = E.SIDES.find((sd) => v.control[t.id][sd] === 'controlled');
      s += `<g class="flag ${owner ? 'held ' + owner : ''}" transform="translate(${TW - 48} 8)"><path d="M0 0 h40 l-9 13 l9 13 h-40z" fill="${owner ? '#e9b842' : '#c9895b'}" stroke="${owner ? A.SIDE_INK[owner] : '#7d4b27'}" stroke-width="${owner ? 3 : 1.5}" ${owner ? 'filter="url(#glow)"' : ''}/><text x="15" y="19" font-size="17" fill="${owner ? '#2b2a24' : '#fff'}" text-anchor="middle" font-family="Oswald">${t.obj}</text></g>`;
    }
    // control markers
    let mx = 8;
    for (const side of E.SIDES) {
      const st = v.control[t.id][side];
      if (!st) continue;
      const col = A.SIDE_INK[side];
      if (st === 'controlled') s += `<g transform="translate(${mx + 12} 20)"><circle r="12" fill="${col}" stroke="#fff" stroke-width="2"/><g transform="scale(.5)">${side === 'US' ? '<path d="M0 -15L3.5 -4.6 14.3 -4.6 5.6 1.8 8.8 12.1 0 5.7 -8.8 12.1 -5.6 1.8 -14.3 -4.6 -3.5 -4.6Z" fill="#fff"/>' : '<path d="M-14 -4h10v-10h8v10h10v8h-10v10h-8v-10h-10z" fill="#fff"/>'}</g></g>`;
      else s += `<g transform="translate(${mx + 12} 20)"><circle r="11" fill="#fff" stroke="${col}" stroke-width="3"/><g transform="scale(.42)">${A.icon('Scout', col)}</g></g>`;
      mx += 27;
    }
    const sp = v.spawns.filter((p) => p.tile === t.id);
    sp.forEach((p, i) => {
      const col = A.SIDE_INK[p.side];
      const label = p.filter === 'all' ? 'ALL' : (p.squads || p.types || []).join('/');
      s += `<rect x="${TW / 2 - 30 + i * 62}" y="${TH - 17}" width="60" height="14" rx="7" fill="${col}" stroke="#fff" stroke-width="1.5"/><text x="${TW / 2 + i * 62}" y="${TH - 6.5}" font-size="9.5" text-anchor="middle" fill="#fff" font-family="Oswald" letter-spacing=".4">ENTRY ${esc(label)}</text>`;
    });
    E.SIDES.forEach((side, i) => {
      if (v.targets[side] === t.id) {
        const col = A.SIDE_INK[side];
        s += `<g transform="translate(${TW / 2 + (i ? 26 : -26)},${TH / 2})" class="target"><circle r="22" fill="rgba(255,255,255,.25)" stroke="${col}" stroke-width="3"/><circle r="10" fill="none" stroke="${col}" stroke-width="3"/><path d="M-28 0h14M14 0h14M0 -28v14M0 14v14" stroke="${col}" stroke-width="3"/></g>`;
      }
    });
    s += `</g>`;
  }
  // units
  const byTile = {};
  for (const u of Object.values(v.units)) if (u.tile) (byTile[u.tile] ||= []).push(u);
  for (const [tid, us] of Object.entries(byTile)) {
    const P = L.pos[tid];
    us.sort((a, b) => (a.side === b.side ? 0 : a.side === v.you ? 1 : -1));
    const n = us.length, cols = n <= 4 ? 2 : 3, r = n <= 2 ? 31 : n <= 4 ? 25 : 19;
    const gap = r * 2 + 3;
    const rows = Math.ceil(n / cols);
    us.forEach((u, i) => {
      const inRow = Math.min(cols, n - Math.floor(i / cols) * cols);
      const cx = P.cx + ((i % cols) - (inRow - 1) / 2) * gap;
      const cy = P.cy + 5 + (Math.floor(i / cols) - (rows - 1) / 2) * gap;
      const pick = pickUnits.has(u.key);
      const sel = ui.sel === u.key;
      s += `<g class="unit ${pick ? 'pick' : ''} ${sel ? 'sel' : ''}" data-unit="${u.key}" transform="translate(${cx},${cy})">${A.token(u, r)}`;
      if (pick && pickUnits.get(u.key)) s += `<g transform="translate(0,${-r - 9})"><rect x="-24" y="-11" width="48" height="20" rx="10" fill="#2b2a24" stroke="#f2c14e" stroke-width="2"/><text y="4" font-size="13" text-anchor="middle" fill="#fff" font-family="Oswald">${pickUnits.get(u.key)}</text></g>`;
      s += `</g>`;
    });
  }
  s += '</svg>';
  return s;
}

// ------------------------------------------------------------------ objective bars
function objectiveBar(v, side) {
  const o = v.objectives[side];
  const name = E.SIDE_NAME[side] + (side === v.you ? ' (you)' : '');
  const init = v.initiative === side ? '<span class="initpill">Initiative</span>' : '';
  if (o.type !== 'control') {
    const enemy = E.other(side);
    const left = Object.values(v.units).filter((u) => u.side === enemy && u.type === 'Rifleman' && u.tile).length;
    return `<div class="obj ${side}"><div class="objhead"><b>${name}</b>${init}</div><div class="objgoal">Goal: pin the enemy. ${E.SIDE_NAME[enemy]} Riflemen on the board: <b>${left}</b></div></div>`;
  }
  const had = seen.points && seen.gameId === current.game.id ? seen.points[side] : v.points[side];
  const segs = Array.from({ length: o.points }, (_, i) => {
    const on = i < v.points[side];
    const fresh = on && i >= had;
    const lost = !on && i < had;
    return `<span class="seg ${on ? 'on' : ''} ${fresh ? 'fresh' : ''} ${lost ? 'lost' : ''}" style="--d:${(i - had) * 0.12}s"></span>`;
  }).join('');
  const gained = v.points[side] - had;
  return `<div class="obj ${side} ${v.points[side] >= o.points ? 'won' : ''}"><div class="objhead"><b>${name}</b>${init}<span class="objnum">${v.points[side]} / ${o.points}</span></div>
    <div class="segs">${segs}</div>${gained > 0 ? `<div class="gain">+${gained}</div>` : ''}</div>`;
}

// ------------------------------------------------------------------ render game
function statusLine(v) {
  const opp = E.SIDE_NAME[E.other(v.you)];
  if (v.winner) return { cls: 'over', text: v.winner === v.you ? `Victory! ${v.winReason}` : `Defeat. ${v.winReason}` };
  if (v.phase === 'bid') {
    if (!v.bids.mineDone) return { cls: 'mine', text: 'Choose a card to bid for initiative' };
    return { cls: 'wait', text: `Bid placed. Tap another card to change it until ${opp} bids.` };
  }
  if (v.active === v.you) return { cls: 'mine', text: 'Your turn: play cards' };
  return { cls: 'wait', text: `${opp} is taking their turn` };
}

function renderGame() {
  const v = current.view;
  if (!v) return;
  const g = current.game;
  const st = statusLine(v);
  const oppName = v.you === 'US' ? g.de_name : g.us_name;
  const lastLog = v.log.slice().reverse();
  const handCls = (c) => [ui.cardSel === c.id ? 'sel' : '', v.phase === 'bid' && v.bids.mine === c.id ? 'bid' : ''].join(' ');
  $app.innerHTML = `
  <div class="game">
    <div>
      <div class="status ${st.cls}"><span>${esc(st.text)}</span><span class="statright"><span>Round ${v.round}</span><button class="rotbtn" id="rotate" title="Rotate map" aria-label="Rotate map"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></span></div>
      <div class="board-wrap" id="board">
        ${boardSVG(v)}
      </div>
      <div class="objectives">${[v.you, E.other(v.you)].map((s) => objectiveBar(v, s)).join('')}</div>
      ${ui.mode ? `<div class="actionbar"><div class="msg">${ui.mode.msg}</div>${ui.mode.confirm ? `<button class="btn small us" id="mconfirm" ${ui.mode.canConfirm === false ? 'disabled' : ''}>${ui.mode.confirmLabel || 'Confirm'}</button>` : ''}<button class="btn small ghost" style="color:#fff" id="mcancel">Cancel</button></div>` : ''}
      <div class="panel" style="margin-top:12px">
        <div class="row handhead"><h3>Your hand (${v.me.hand.length})</h3>
          ${v.canUndo ? '<button class="btn small ghost" id="undo">Undo</button>' : ''}
          ${myTurn() ? '<button class="btn small" id="endturn">End turn</button>' : ''}</div>
        <div class="hand" id="hand">${v.me.hand.map((c) => A.cardFace(c, handCls(c))).join('') || '<p class="muted">No cards in hand.</p>'}</div>
        ${v.me.play.length ? `<h3 style="margin:8px 0 4px">Played this turn</h3>${clusters(v.me.play)}` : ''}
      </div>
    </div>
    <div class="side">
      <div class="panel">
        <h3>Battle</h3>
        <div class="kv">
          <span>Scenario</span><span>${v.scenario}. ${esc(v.scenarioName)}</span>
          <span>Opponent</span><span>${esc(oppName || '')} (${E.SIDE_NAME[E.other(v.you)]})</span>
          <span>Your deck / discard</span><span>${v.me.deckCount} / ${v.me.discard.length}</span>
          <span>Their hand / deck / discard</span><span>${v.them.handCount} / ${v.them.deckCount} / ${v.them.discardCount}</span>
          <span>Your casualties</span><span>${v.me.removed.filter((c) => c.type !== 'FogOfWar').length}</span>
          <span>Their removed cards</span><span>${v.them.removedCount}</span>
        </div>
        ${v.lastReveal ? `<h3 style="margin-top:12px">Round ${v.lastReveal.round} bids</h3><div class="reveal">${tinyCard(v.lastReveal.US)}<span>vs</span>${tinyCard(v.lastReveal.DE)}</div>` : ''}
        ${v.them.play.length ? `<h3 style="margin-top:12px">${E.SIDE_NAME[E.other(v.you)]} played</h3>${clusters(v.them.play)}` : ''}
      </div>
      <div class="panel"><h3>Your supply</h3>${clusters(v.me.supply)}<h3 style="margin-top:12px">${E.SIDE_NAME[E.other(v.you)]} supply</h3>${clusters(v.them.supply)}</div>
      <div class="panel"><h3>Battle log</h3><div class="log">${lastLog.map((l) => `<div class="${l.side || ''}">${l.dice ? `<span class="logdice">${l.dice.map((d) => `<b class="${d === 0 || d >= l.need ? 'ok' : ''}">${d}</b>`).join('')}</span> ` : ''}${esc(l.text)}</div>`).join('')}</div></div>
      <div class="row"><a class="btn ghost small" href="#">All games</a>${!v.winner ? '<button class="btn ghost small" id="resign">Withdraw</button>' : ''}</div>
    </div>
  </div>`;
  wireGame();
}

function wireGame() {
  const v = current.view;
  document.querySelectorAll('#hand .card').forEach((el) => (el.onclick = () => onCardTap(el.dataset.card)));
  const et = document.getElementById('endturn');
  if (et) et.onclick = () => {
    const playable = v.me.hand.filter((c) => c.type !== 'FogOfWar').length;
    confirmSheet(playable ? `End your turn with ${playable} playable card${playable > 1 ? 's' : ''} left? They will be discarded.` : 'End your turn?', 'End turn', () => send({ type: 'endTurn' }));
  };
  const un = document.getElementById('undo');
  if (un) un.onclick = () => send({ type: 'undo' });
  document.getElementById('rotate').onclick = () => { ui.rot = ((ui.rot ?? 0) + 90) % 360; setRot(ui.rot); renderGame(); };
  const rs = document.getElementById('resign');
  if (rs) rs.onclick = () => confirmSheet('Withdraw from this battle? Your opponent wins.', 'Withdraw', () => call({ op: 'resign', gameId: current.game.id }));
  const mc = document.getElementById('mcancel');
  if (mc) mc.onclick = () => { ui.mode = null; ui.sel = null; ui.cardSel = null; renderGame(); };
  const mk = document.getElementById('mconfirm');
  if (mk) mk.onclick = () => ui.mode.confirm();
  document.querySelectorAll('#board [data-tile]').forEach((el) => (el.onclick = (e) => { if (ui.mode?.onTile) { e.stopPropagation(); ui.mode.onTile(el.dataset.tile); } }));
  document.querySelectorAll('#board [data-unit]').forEach((el) => (el.onclick = (e) => {
    if (ui.mode?.onUnit && ui.mode.pickUnits?.some(([k]) => k === el.dataset.unit)) { e.stopPropagation(); ui.mode.onUnit(el.dataset.unit); }
  }));
}

// ------------------------------------------------------------------ dice animation
const diceQueue = [];
let diceBusy = false;
function queueDice(entry) { diceQueue.push(entry); if (!diceBusy) nextDice(); }
function nextDice() {
  const e = diceQueue.shift();
  if (!e) { diceBusy = false; return; }
  diceBusy = true;
  const ov = document.createElement('div');
  ov.className = 'diceov';
  const headline = e.text.split(':')[0];
  ov.innerHTML = `<div class="dicebox"><div class="dicehead">${esc(headline)}</div><div class="diceneed">Needs ${e.need}+ (a 0 always hits)</div>
    <div class="dicerow">${e.dice.map(() => `<div class="dwrap rolling">${A.die(Math.floor(Math.random() * 10))}</div>`).join('')}</div>
    <div class="diceres"></div></div>`;
  document.body.appendChild(ov);
  const wraps = [...ov.querySelectorAll('.dwrap')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ticks = 0;
  const spin = setInterval(() => {
    wraps.forEach((w) => (w.querySelector('.die-num').textContent = Math.floor(Math.random() * 10)));
    if (++ticks > (reduce ? 1 : 14)) settle();
  }, 70);
  let done = false;
  function settle() {
    clearInterval(spin);
    e.dice.forEach((d, i) => {
      const w = wraps[i];
      w.classList.remove('rolling');
      w.querySelector('.die-num').textContent = d;
      w.classList.add(d === 0 || d >= e.need ? 'hit' : 'miss');
    });
    const res = ov.querySelector('.diceres');
    res.textContent = e.hit ? (e.text.includes('Suppressed') ? 'Suppressed!' : 'Hit!') : 'Miss';
    res.className = 'diceres show ' + (e.hit ? 'hit' : 'miss');
    setTimeout(close, 2600);
  }
  function close() {
    if (done) return;
    done = true;
    ov.classList.add('out');
    setTimeout(() => { ov.remove(); nextDice(); }, 250);
  }
  ov.onclick = () => { if (ov.querySelector('.diceres.show')) close(); };
}

// ------------------------------------------------------------------ sheets
function openSheet(html, wire) {
  $sheet.innerHTML = `<div class="box">${html}</div>`;
  $sheet.classList.remove('hidden');
  $sheet.onclick = (e) => { if (e.target === $sheet) closeSheet(); };
  wire && wire($sheet);
}
function closeSheet() { $sheet.classList.add('hidden'); $sheet.innerHTML = ''; }
function confirmSheet(text, label, fn) {
  openSheet(`<p>${esc(text)}</p><button class="opt" id="ok"><b>${esc(label)}</b></button><button class="opt" id="no">Cancel</button>`, (s) => {
    s.querySelector('#ok').onclick = () => { closeSheet(); fn(); };
    s.querySelector('#no').onclick = closeSheet;
  });
}

function onCardTap(id) {
  const v = current.view;
  const card = v.me.hand.find((c) => c.id === id);
  if (!card || v.winner) return;
  const label = E.cardLabel(card);
  if (v.phase === 'bid') {
    if (v.bids.mine === id) return toast('This is already your bid. Tap another card to change it.');
    const change = v.bids.mineDone;
    openSheet(`<h3>${change ? 'Change bid to' : 'Bid'} ${esc(label)}?</h3><p>Initiative value <b>${E.CARD_TYPES[card.type].init}</b>. You can change your bid until your opponent bids. The card is discarded after the reveal.</p>
      <button class="opt" id="ok"><b>${change ? 'Change bid' : 'Bid this card'}</b></button><button class="opt" id="no">Cancel</button>`, (s) => {
      s.querySelector('#ok').onclick = () => { closeSheet(); send({ type: 'bid', card: id }); };
      s.querySelector('#no').onclick = closeSheet;
    });
    return;
  }
  if (!myTurn()) return toast('Wait for your turn.');
  if (card.type === 'FogOfWar') return toast('Fog of War cards cannot be played. They can only be used to bid for initiative.');
  const ct = E.CARD_TYPES[card.type];
  const unit = ct.unit ? v.units[E.cardUnitKey(card)] : null;
  const opts = ct.actions.map((a) => {
    const why = actionBlocked(card, unit, a);
    return `<button class="opt" data-act="${a.k}" ${why ? 'disabled' : ''}><b>${E.ACTION_NAME[a.k]}${a.x ? ' ' + a.x : ''}${a.squad ? ' ' + card.squad : ''}</b><small>${why || actionHelp(a, card)}</small></button>`;
  }).join('');
  const note = unit && unit.suppressed ? '<p><b>This unit is suppressed.</b> Choosing any action only rallies it (flips it to ready) without taking the action.</p>' : unit && !unit.tile ? `<p>This unit is off the board. Playing an action places it at ${E.spawnTile(v, unit) || '?'} first.</p>` : '';
  openSheet(`<h3>${esc(label)}</h3>${note}${opts}
    <button class="opt" data-act="hunker"><b>Hunker down</b><small>Return this card to your supply. No action.</small></button>
    <button class="opt" data-act="cancel">Cancel</button>`, (s) => {
    s.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
      closeSheet();
      const k = b.dataset.act;
      if (k === 'cancel') return;
      if (k === 'hunker') return send({ type: 'play', card: id, action: 'hunker' });
      if (unit && unit.suppressed) return send({ type: 'play', card: id, action: k });
      startAction(card, unit, ct.actions.find((a) => a.k === k));
    }));
  });
}

function actionHelp(a, card) {
  return {
    move: 'Move up to ' + a.x + ' tile into tiles your side has scouted.',
    stalk: 'Move up to ' + a.x + ' tile anywhere.',
    scout: 'Move up to ' + a.x + ' tiles anywhere. New tiles get your scouted marker and add Fog of War to your discard.',
    guide: 'Move any of your units ' + a.x + ' tile into a scouted tile.',
    attack: 'Roll ' + a.x + ' dice at an enemy unit.',
    suppress: 'Roll ' + a.x + ' dice. A hit suppresses instead of causing a casualty.',
    blast: 'Roll ' + a.x + ' die against every unit on your target tile.',
    target: 'Aim your mortar at a tile 3 or more tiles away.',
    control: 'Take control of the tile this unit is on.',
    recon: 'Remove a Fog of War in your hand from the game, then draw a card.',
    conceal: 'Your opponent takes a Fog of War card into their discard pile.',
    bolster: `Add up to ${a.x} card${a.x > 1 ? 's' : ''}${a.squad ? ' from squad ' + card.squad : ''} from your supply to your discard pile.`,
    inspire: `Return up to ${a.x} card${a.x > 1 ? 's' : ''}${a.squad ? ' from squad ' + card.squad : ''} from your play area to your hand.`,
    command: `Draw up to ${a.x} cards and play them this turn.`,
  }[a.k] || '';
}

function actionBlocked(card, unit, a) {
  const v = current.view;
  const opp = E.other(v.you);
  if (unit && unit.suppressed) return null;
  const t = unit ? E.effectiveTile(v, unit) : null;
  if (unit && !t) return 'This unit has no way onto the board.';
  switch (a.k) {
    case 'recon': return v.me.hand.some((c) => c.type === 'FogOfWar') ? null : 'No Fog of War card in your hand.';
    case 'control': return Object.values(v.units).some((u) => u.side === opp && u.tile === t) ? 'An enemy unit is on this tile.' : v.control[t][v.you] === 'controlled' ? 'You already control this tile.' : null;
    case 'attack': case 'suppress': return Object.values(v.units).some((u) => u.side === opp && u.tile) ? null : 'No enemy units on the board.';
    case 'blast': return v.targets[v.you] ? null : 'Your mortar has no target yet.';
    case 'inspire': return v.me.play.some((c) => c.squad === card.squad) ? null : `No squad ${card.squad} cards in your play area.`;
    case 'bolster': return bolsterChoices(card, a).length ? null : 'Nothing in your supply to add.';
    case 'guide': return Object.values(v.units).some((u) => u.side === v.you && u.tile && !u.suppressed) ? null : 'No ready units on the board.';
    default: return null;
  }
}

function bolsterChoices(card, a) {
  const v = current.view;
  return v.me.supply.filter((c) => c.type !== 'FogOfWar' && (!a.squad || c.squad === card.squad));
}

// ------------------------------------------------------------------ action flows
function startAction(card, unit, a) {
  const v = current.view;
  const base = { type: 'play', card: card.id, action: a.k };
  const label = `${E.cardLabel(card)}: ${E.ACTION_NAME[a.k]}${a.x ? ' ' + a.x : ''}`;
  ui.cardSel = card.id;

  if (['move', 'stalk', 'scout'].includes(a.k)) return pathMode(label, unit, E.effectiveTile(v, unit), a.x, a.k === 'move', (path) => send({ ...base, path }));
  if (a.k === 'guide') {
    const mine = Object.values(v.units).filter((u) => u.side === v.you && u.tile && !u.suppressed);
    ui.mode = {
      msg: `${label}. Tap one of your units to move.`, pickUnits: mine.map((u) => [u.key, '']),
      onUnit: (k) => { ui.sel = k; const u = v.units[k]; pathMode(label, u, u.tile, a.x, true, (path) => send({ ...base, unit: k, path })); },
    };
    return renderGame();
  }
  if (a.k === 'attack' || a.k === 'suppress') {
    const attackerTile = E.effectiveTile(v, unit);
    const att = { ...unit, tile: attackerTile };
    const targets = Object.values(v.units).filter((u) => u.side !== v.you && u.tile);
    const pick = targets.map((u) => {
      const def = E.defenceValue(v, att, u, false);
      return [u.key, Math.round(E.hitChance(a.x, def) * 100) + '%'];
    });
    ui.mode = {
      msg: `${label}. Tap an enemy unit. Labels show the chance to hit.`, pickUnits: pick,
      onUnit: (k) => {
        ui.sel = k;
        const u = v.units[k];
        const def = E.defenceValue(v, att, u, false);
        ui.mode.msg = `${label} at ${E.unitLabel(u)}: need ${def}+ on ${a.x} ${a.x > 1 ? 'dice' : 'die'} (${Math.round(E.hitChance(a.x, def) * 100)}% to ${a.k === 'suppress' ? 'suppress' : 'hit'}).`;
        ui.mode.confirm = () => send({ ...base, target: k });
        ui.mode.confirmLabel = 'Fire';
        renderGame();
      },
    };
    return renderGame();
  }
  if (a.k === 'blast') {
    const tile = v.targets[v.you];
    const victims = Object.values(v.units).filter((u) => u.tile === tile);
    const desc = victims.map((u) => `${E.unitLabel(u)} ${Math.round(E.hitChance(a.x, E.defenceValue(v, null, u, true)) * 100)}%`).join(', ') || 'nobody is there';
    ui.mode = { msg: `${label} on ${tile}: ${desc}.`, hlTiles: [tile], confirm: () => send(base), confirmLabel: 'Fire' };
    return renderGame();
  }
  if (a.k === 'target') {
    const from = E.effectiveTile(v, unit);
    const tiles = v.tiles.filter((t) => E.tileDistance(v, from, t.id) >= 3).map((t) => t.id);
    ui.mode = {
      msg: `${label}. Tap a tile at least 3 away.`, hlTiles: tiles,
      onTile: (t) => { if (tiles.includes(t)) send({ ...base, tile: t }); },
    };
    return renderGame();
  }
  if (a.k === 'bolster' || a.k === 'inspire') {
    const choices = a.k === 'bolster' ? bolsterChoices(card, a) : v.me.play.filter((c) => c.squad === card.squad);
    openSheet(`<h3>${esc(label)}</h3><p class="muted">Choose up to ${a.x}.</p>
      ${choices.map((c) => `<label class="chk"><input type="checkbox" value="${c.id}"> ${esc(E.cardLabel(c))} <span class="muted">(${E.CARD_TYPES[c.type].init})</span></label>`).join('')}
      <button class="opt" id="ok"><b>${E.ACTION_NAME[a.k]}</b></button><button class="opt" id="no">Cancel</button>`, (s) => {
      const boxes = [...s.querySelectorAll('input')];
      boxes.forEach((b) => (b.onchange = () => { const n = boxes.filter((x) => x.checked).length; boxes.forEach((x) => (x.disabled = !x.checked && n >= a.x)); }));
      s.querySelector('#ok').onclick = () => { const ids = boxes.filter((x) => x.checked).map((x) => x.value); closeSheet(); send({ ...base, cards: ids }); };
      s.querySelector('#no').onclick = () => { closeSheet(); ui.cardSel = null; };
    });
    return;
  }
  if (a.k === 'command') {
    openSheet(`<h3>${esc(label)}</h3>${Array.from({ length: a.x }, (_, i) => a.x - i).map((n) => `<button class="opt" data-n="${n}"><b>Draw ${n}</b></button>`).join('')}<button class="opt" id="no">Cancel</button>`, (s) => {
      s.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => { closeSheet(); send({ ...base, count: Number(b.dataset.n) }); }));
      s.querySelector('#no').onclick = closeSheet;
    });
    return;
  }
  // control, recon, conceal
  send(base);
}

function pathMode(label, unit, start, max, needMarker, done) {
  const v = current.view;
  const path = [];
  const update = () => {
    const last = path.length ? path[path.length - 1] : start;
    const next = path.length < max ? E.neighbours(v, last).filter((t) => !needMarker || v.control[t][v.you]) : [];
    ui.sel = unit.key;
    ui.mode = {
      msg: `${label} ${E.unitLabel(unit)}${unit.tile ? '' : ' (enters at ' + start + ')'}. ${path.length ? 'Path: ' + path.join(' → ') + '. ' : ''}${next.length ? 'Tap a highlighted tile.' : path.length ? 'Confirm the move.' : 'No legal tiles to move to.'}`,
      hlTiles: next, path: [start, ...path],
      onTile: (t) => {
        if (t === path[path.length - 1]) { path.pop(); return update(); }
        if (next.includes(t)) { path.push(t); if (path.length >= max) return done(path); return update(); }
      },
      confirm: () => done(path), canConfirm: path.length > 0, confirmLabel: 'Move here',
    };
    renderGame();
  };
  update();
}
