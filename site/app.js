import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, DEV_FUNCTION } from './config.js';
import * as E from './engine.js';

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
  who.innerHTML = `${esc(name)} <a href="#" id="signout">Sign out</a>`;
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
  channel = sb.channel('game-' + id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_views', filter: `game_id=eq.${id}` }, (p) => {
      if (p.new && p.new.user_id === session.user.id) { current.view = p.new.view; renderGame(); }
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
  if (data) { current.view = data.view; renderGame(); }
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
    current.view = res.view;
    renderGame();
  } catch (e) {
    toast(e.message);
  }
}

// --- state helpers built from the view
function vstate() {
  // shape the view so engine helpers work on it
  return current.view;
}
const myTurn = () => current.view.phase === 'turn' && current.view.active === current.view.you && !current.view.winner;

function cardHTML(c, extra = '') {
  const t = E.CARD_TYPES[c.type];
  const acts = t.actions.map((a) => `${E.ACTION_NAME[a.k]}${a.x ? ' ' + a.x : ''}`).join(' · ');
  return `<div class="card ${c.side} ${c.type === 'FogOfWar' ? 'fog' : ''} ${extra}" data-card="${c.id}">
    <div class="init">${t.init}</div>${c.squad ? `<div class="sq sq${c.squad}">${c.squad}</div>` : ''}
    <div class="t">${esc(t.name)}</div><div class="acts">${acts || 'No actions'}</div></div>`;
}
function miniCard(c) {
  if (!c) return '<span class="muted">none</span>';
  const t = E.CARD_TYPES[c.type];
  return `<div class="card mini ${c.side}"><div class="init">${t.init}</div>${c.squad ? `<div class="sq sq${c.squad}">${c.squad}</div>` : ''}<div class="t">${esc(t.name)}</div></div>`;
}

function groupCount(cards) {
  const m = {};
  for (const c of cards) { const k = E.cardLabel(c); m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).map(([k, n]) => `<span>${esc(k)} ×${n}</span>`).join('') || '<span class="muted">empty</span>';
}

// ------------------------------------------------------------------ board svg
const TW = 150, TH = 150;
const COVER_FILL = { 0: '#cdbb7c', 1: '#a9b66d', 2: '#7d9650', 3: '#5c7a3c', hill: '#9a8459' };
const UNIT_ABBR = { Rifleman: 'RIF', Scout: 'SCT', MachineGunner: 'MG', Mortar: 'MTR', Sniper: 'SNP' };

function boardSVG(v) {
  const maxC = Math.max(...v.tiles.map((t) => t.col)), maxR = Math.max(...v.tiles.map((t) => t.row));
  const W = (maxC + 1) * TW, H = (maxR + 2) * (TH / 2);
  const mode = ui.mode;
  const hlTiles = new Set(mode?.hlTiles || []);
  const pathTiles = new Set(mode?.path || []);
  const pickUnits = new Map(mode?.pickUnits || []);
  let s = `<svg class="board${mode?.onTile && !mode?.onUnit ? ' tilepick' : ''}" viewBox="-6 -6 ${W + 12} ${H + 12}" xmlns="http://www.w3.org/2000/svg">`;
  for (const t of v.tiles) {
    const x = t.col * TW, y = t.row * (TH / 2);
    const cls = ['tile', hlTiles.has(t.id) ? 'hl' : '', pathTiles.has(t.id) ? 'path' : '', mode?.hlTiles && !hlTiles.has(t.id) && !pathTiles.has(t.id) ? 'dim' : ''].join(' ');
    s += `<g class="${cls}" data-tile="${t.id}" transform="translate(${x},${y})">`;
    s += `<rect class="base" x="2" y="2" width="${TW - 4}" height="${TH - 4}" rx="6" fill="${COVER_FILL[t.cover]}"/>`;
    // texture lines for cover
    if (t.cover >= 2 || t.cover === 'hill') s += `<circle cx="${TW - 30}" cy="${TH - 60}" r="14" fill="rgba(40,60,25,.35)"/><circle cx="26" cy="${TH - 44}" r="10" fill="rgba(40,60,25,.3)"/>`;
    // cover shield
    s += `<path d="M10 ${TH - 30} h22 v10 q0 10 -11 14 q-11 -4 -11 -14z" fill="#2b2a24"/><text x="21" y="${TH - 13}" font-size="13" fill="#fff" text-anchor="middle" font-family="Oswald">${t.cover === 'hill' ? '3/1' : t.cover}</text>`;
    // id
    s += `<text x="${TW - 10}" y="${TH - 10}" font-size="16" fill="rgba(255,255,255,.85)" text-anchor="end" font-family="Oswald">${t.id}</text>`;
    // objective
    if (t.obj) s += `<path d="M${TW - 46} 8 h38 l-8 12 l8 12 h-38z" fill="#c9895b" stroke="#7d4b27"/><text x="${TW - 31}" y="26" font-size="16" fill="#fff" text-anchor="middle" font-family="Oswald">${t.obj}</text>`;
    // control markers
    let mx = 10;
    for (const side of E.SIDES) {
      const st = v.control[t.id][side];
      if (!st) continue;
      const col = side === 'US' ? 'var(--us)' : 'var(--de)';
      if (st === 'controlled') s += `<circle cx="${mx + 11}" cy="19" r="11" fill="${col}"/><text x="${mx + 11}" y="24" font-size="13" fill="#fff" text-anchor="middle">${side === 'US' ? '★' : '✚'}</text>`;
      else s += `<circle cx="${mx + 11}" cy="19" r="10" fill="#fff" stroke="${col}" stroke-width="3"/><text x="${mx + 11}" y="23" font-size="10" fill="${col}" text-anchor="middle" font-family="Oswald">S</text>`;
      mx += 26;
    }
    // spawn markers
    const sp = v.spawns.filter((x) => x.tile === t.id);
    sp.forEach((x, i) => {
      const col = x.side === 'US' ? 'var(--us)' : 'var(--de)';
      const label = x.filter === 'all' ? 'ALL' : (x.squads || x.types || []).join('/');
      s += `<rect x="${TW / 2 - 18 + i * 40}" y="8" width="36" height="18" rx="3" fill="${x.side === 'US' ? '#fff' : col}" stroke="${col}" stroke-width="2"/><text x="${TW / 2 + i * 40}" y="22" font-size="11" text-anchor="middle" fill="${x.side === 'US' ? col : '#fff'}" font-family="Oswald">${esc(label)}</text>`;
    });
    // target markers
    E.SIDES.forEach((side, i) => {
      if (v.targets[side] === t.id) {
        const col = side === 'US' ? '#3f7a3a' : '#2e6f7e';
        s += `<g transform="translate(${TW / 2 + (i ? 22 : -22)},${TH / 2})" opacity=".9"><circle r="20" fill="none" stroke="${col}" stroke-width="3"/><circle r="9" fill="none" stroke="${col}" stroke-width="3"/><path d="M-26 0h12M14 0h12M0 -26v12M0 14v12" stroke="${col}" stroke-width="3"/></g>`;
      }
    });
    s += `</g>`;
  }
  // units
  const byTile = {};
  for (const u of Object.values(v.units)) if (u.tile) (byTile[u.tile] ||= []).push(u);
  const m = {};
  for (const t of v.tiles) m[t.id] = t;
  for (const [tid, us] of Object.entries(byTile)) {
    const t = m[tid];
    us.sort((a, b) => (a.side === b.side ? 0 : a.side === 'US' ? -1 : 1));
    const n = us.length, cols = n <= 4 ? 2 : 3, r = n <= 4 ? 22 : 18;
    const gap = r * 2 + 4;
    const rows = Math.ceil(n / cols);
    us.forEach((u, i) => {
      const cx = t.col * TW + TW / 2 + ((i % cols) - (cols - 1) / 2) * gap;
      const cy = t.row * (TH / 2) + TH / 2 + 4 + (Math.floor(i / cols) - (rows - 1) / 2) * gap;
      const col = u.side === 'US' ? '#3f7a3a' : '#2e6f7e';
      const pick = pickUnits.has(u.key);
      const sel = ui.sel === u.key;
      s += `<g class="unit ${pick ? 'pick' : ''} ${sel ? 'sel' : ''}" data-unit="${u.key}" transform="translate(${cx},${cy})">`;
      s += `<circle class="ring" r="${r}" fill="${u.suppressed ? '#9a9a90' : u.side === 'US' ? '#f4f1e6' : col}" stroke="${col}" stroke-width="3"/>`;
      s += `<text y="${-2}" font-size="${r > 20 ? 12 : 10}" text-anchor="middle" font-family="Oswald" fill="${u.side === 'US' || u.suppressed ? '#222' : '#fff'}">${UNIT_ABBR[u.type]}</text>`;
      s += `<text y="${r > 20 ? 13 : 11}" font-size="${r > 20 ? 11 : 9}" text-anchor="middle" font-family="Oswald" fill="${u.side === 'US' || u.suppressed ? '#222' : '#fff'}">${u.squad || ''} ${E.UNIT_DEFENCE[u.type]}</text>`;
      if (u.suppressed) s += `<line x1="${-r + 5}" y1="${r - 5}" x2="${r - 5}" y2="${-r + 5}" stroke="#b23a2e" stroke-width="3"/>`;
      if (pick && pickUnits.get(u.key)) s += `<g transform="translate(0,${-r - 10})"><rect x="-22" y="-10" width="44" height="18" rx="9" fill="#222"/><text y="4" font-size="12" text-anchor="middle" fill="#fff" font-family="Oswald">${pickUnits.get(u.key)}</text></g>`;
      s += `</g>`;
    });
  }
  s += '</svg>';
  return s;
}

// ------------------------------------------------------------------ render game
function statusLine(v) {
  const opp = E.SIDE_NAME[E.other(v.you)];
  if (v.winner) return { cls: 'over', text: v.winner === v.you ? `Victory! ${v.winReason}` : `Defeat. ${v.winReason}` };
  if (v.phase === 'bid') {
    if (!v.bids.mineDone) return { cls: 'mine', text: 'Choose a card to bid for initiative' };
    return { cls: 'wait', text: `Waiting for ${opp} to bid` };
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
  $app.innerHTML = `
  <div class="game">
    <div>
      <div class="status ${st.cls}"><span>${esc(st.text)}</span><span style="font-size:14px">Round ${v.round}</span></div>
      <div class="board-wrap" id="board">${boardSVG(v)}</div>
      <div class="scorebar">
        ${E.SIDES.map((s) => `<div class="score ${s}"><b>${E.SIDE_NAME[s]}${s === v.you ? ' (you)' : ''}${v.initiative === s ? ' · initiative' : ''}</b>${v.objectives[s].type === 'control' ? `${v.points[s]} / ${v.objectives[s].points} objective points` : `Goal: pin the enemy (${v.points[s]} pts held)`}</div>`).join('')}
      </div>
      ${ui.mode ? `<div class="actionbar"><div class="msg">${ui.mode.msg}</div>${ui.mode.confirm ? `<button class="btn small us" id="mconfirm" ${ui.mode.canConfirm === false ? 'disabled' : ''}>${ui.mode.confirmLabel || 'Confirm'}</button>` : ''}<button class="btn small ghost" style="color:#fff" id="mcancel">Cancel</button></div>` : ''}
      <div class="panel" style="margin-top:12px">
        <div class="row" style="justify-content:space-between"><h3 style="margin:0;flex:0 0 auto">Your hand (${v.me.hand.length})</h3>
          ${myTurn() ? '<button class="btn small" id="endturn" style="flex:0 0 auto">End turn</button>' : ''}</div>
        <div class="hand" id="hand">${v.me.hand.map((c) => cardHTML(c, ui.cardSel === c.id ? 'sel' : '')).join('') || '<p class="muted">No cards in hand.</p>'}</div>
        ${v.me.play.length ? `<h3 style="margin:6px 0">Played this turn</h3><div class="hand">${v.me.play.map(miniCard).join('')}</div>` : ''}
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
        ${v.lastReveal ? `<h3 style="margin-top:12px">Round ${v.lastReveal.round} bids</h3><div class="reveal">${miniCard(v.lastReveal.US)}<span>vs</span>${miniCard(v.lastReveal.DE)}</div>` : ''}
        ${v.them.play.length ? `<h3 style="margin-top:12px">${E.SIDE_NAME[E.other(v.you)]} played</h3><div class="supply">${groupCount(v.them.play)}</div>` : ''}
      </div>
      <div class="panel supply"><h3>Your supply</h3>${groupCount(v.me.supply)}<h3 style="margin-top:10px">Their supply</h3>${groupCount(v.them.supply)}</div>
      <div class="panel"><h3>Battle log</h3><div class="log">${lastLog.map((l) => `<div class="${l.side || ''}">${esc(l.text)}</div>`).join('')}</div></div>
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
    if (playable && !confirm(`End your turn with ${playable} playable card${playable > 1 ? 's' : ''} left? They will be discarded.`)) return;
    send({ type: 'endTurn' });
  };
  const rs = document.getElementById('resign');
  if (rs) rs.onclick = async () => { if (confirm('Withdraw from this battle? Your opponent wins.')) { await call({ op: 'resign', gameId: current.game.id }); } };
  const mc = document.getElementById('mcancel');
  if (mc) mc.onclick = () => { ui = { mode: null, sel: null }; renderGame(); };
  const mk = document.getElementById('mconfirm');
  if (mk) mk.onclick = () => ui.mode.confirm();
  document.querySelectorAll('#board [data-tile]').forEach((el) => (el.onclick = (e) => { if (ui.mode?.onTile) { e.stopPropagation(); ui.mode.onTile(el.dataset.tile); } }));
  document.querySelectorAll('#board [data-unit]').forEach((el) => (el.onclick = (e) => {
    if (ui.mode?.onUnit && ui.mode.pickUnits?.some(([k]) => k === el.dataset.unit)) { e.stopPropagation(); ui.mode.onUnit(el.dataset.unit); }
  }));
}

// ------------------------------------------------------------------ sheets
function openSheet(html, wire) {
  $sheet.innerHTML = `<div class="box">${html}</div>`;
  $sheet.classList.remove('hidden');
  $sheet.onclick = (e) => { if (e.target === $sheet) closeSheet(); };
  wire && wire($sheet);
}
function closeSheet() { $sheet.classList.add('hidden'); $sheet.innerHTML = ''; }

function onCardTap(id) {
  const v = current.view;
  const card = v.me.hand.find((c) => c.id === id);
  if (!card || v.winner) return;
  const label = E.cardLabel(card);
  if (v.phase === 'bid') {
    if (v.bids.mineDone) return toast('You already bid this round.');
    openSheet(`<h3>Bid ${esc(label)}?</h3><p>Initiative value <b>${E.CARD_TYPES[card.type].init}</b>. The card is discarded after the reveal.</p>
      <button class="opt" id="ok"><b>Bid this card</b></button><button class="opt" id="no">Cancel</button>`, (s) => {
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
