// Sky Team: lobby and cockpit. Rules live in sky-engine.js; the server is the sky function.
// Seat 0 is the Pilot (blue), seat 1 the Co-Pilot (orange). Your dice stay behind your screen:
// the other pilot sees only how many you have left, and the values once they land on the panel.
import * as K from './sky-engine.js';
import { SKY_DEV_FUNCTION } from './config.js';

let C = null; // { sb, player, $app, esc, toast, openSheet, closeSheet, confirmSheet, IS_DEV }
let st = null;
let lobbyCh = null;
const esc = (s) => C.esc(s);

async function call(op, body = {}) {
  const fn = C.IS_DEV ? SKY_DEV_FUNCTION || 'sky-dev' : 'sky';
  const { data, error } = await C.sb.functions.invoke(fn, { body: { op, ...body, player: C.player.id } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function skyCleanup() {
  if (lobbyCh) { C.sb.removeChannel(lobbyCh); lobbyCh = null; }
  if (st) { st.dead = true; if (st.ch) C.sb.removeChannel(st.ch); st = null; }
  document.body.classList.remove('insky');
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc && tc.dataset.site) tc.content = tc.dataset.site;
  document.querySelectorAll('.skbanner').forEach((e) => e.remove());
}

// ================================================================ pictures
const ICON = {
  radio: '<path d="M6 13a6 6 0 0 1 12 0" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="12" width="4" height="7" rx="1.6" fill="currentColor"/><rect x="16" y="12" width="4" height="7" rx="1.6" fill="currentColor"/><path d="M12 4v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  axis: '<path d="M3 15 L21 9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
  eng: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12 L12 5 M12 12 L18 15.5 M12 12 L6 15.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  conc: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z" fill="currentColor"/><path d="M16 10.5h1.6a2.4 2.4 0 0 1 0 4.8H15.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 3.5c-1 1.2 1 2 0 3.4M11.6 3.5c-1 1.2 1 2 0 3.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  plane: '<path d="M12 2.5c.9 0 1.4 1 1.4 2.2v5.1l7.6 4.5v2l-7.6-2.3v4.6l2.2 1.7V22L12 21l-3.6 1v-1.7l2.2-1.7v-4.6L3 15.3v-2l7.6-4.5V4.7c0-1.2.5-2.2 1.4-2.2z" fill="currentColor"/>',
  runway: '<path d="M8 21 L10.4 3 h3.2 L16 21z" fill="currentColor" opacity=".9"/><path d="M12 5v2.4M12 10v2.4M12 15v2.4" stroke="#0b1220" stroke-width="1.3"/>',
  reroll: '<path d="M19 12a7 7 0 1 1-2.05-4.95M19 4.5V9h-4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  cup: '<path d="M4.5 8h12v5.5a5.5 5.5 0 0 1-5.5 5.5h-1A5.5 5.5 0 0 1 4.5 13.5z" fill="currentColor"/><path d="M16.5 9.6h1.5a2.6 2.6 0 0 1 0 5.2h-2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  gear: '<circle cx="8" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4v8M8 14l4-2 4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  flap: '<path d="M3 10 L16 8 L21 10 L16 12 Z" fill="currentColor"/><path d="M13 13 L20 17" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  brake: '<rect x="3" y="9" width="18" height="6" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="12" r="1.6" fill="currentColor"/><circle cx="16" cy="12" r="1.6" fill="currentColor"/>',
};
const ic = (k, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${ICON[k]}</svg>`;
const dieHTML = (v, seat, cls = '') => `<div class="skdie d${seat} ${cls}">${v ?? ''}</div>`;
const backHTML = (seat) => `<div class="skdie d${seat} back"></div>`;

// ================================================================ the open game
const mySeats = (pub = st.pub) => pub.seats.map((x, i) => (x.pid === C.player.id ? i : -1)).filter((i) => i >= 0);
const idle = () => st && !st.sending;
const P = () => st.pub;
function pickView() {
  const mine = mySeats();
  if (mine.length === 1) return mine[0];
  const w = K.waitingOn(P()).filter((s) => mine.includes(s));
  if (P().phase === 'place') return P().turn;
  return w.length ? w[0] : st.view ?? 0;
}
const isTest = () => mySeats().length > 1;
const myTurn = () => P().phase === 'place' && P().turn === st.view;

export async function skyGame(ctx, id) {
  C = ctx;
  document.body.classList.add('insky');
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc && !tc.dataset.site) tc.dataset.site = tc.content;
  if (tc) tc.content = '#0d1014';
  C.$app.innerHTML = `<div class="sky"><div class="skload">Boarding…</div></div>`;
  const { data: row } = await C.sb.from('sky_games').select('*').eq('id', id).maybeSingle();
  if (!row) { C.$app.innerHTML = `<div class="sky"><div class="skload">That flight was not found. <a href="#skyteam">Back to the lobby</a></div></div>`; return; }
  if (row.status === 'waiting' || row.status === 'cancelled') { location.hash = '#skyteam'; return; }
  st = { id, row, pub: row.pub, dice: {}, view: null, sel: null, ghost: null, rpick: new Set(), sending: false, lastSeen: row.pub.seq };
  st.view = pickView();
  await loadDice();
  renderShell();
  st.ch = C.sb.channel('sky-' + id)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sky_games', filter: `id=eq.${id}` }, (p) => {
      if (!st || st.id !== id || !p.new.pub || p.new.version <= st.row.version) return;
      st.row = p.new; arrive(p.new.pub, true);
    })
    .subscribe();
}
async function loadDice() {
  const { data } = await C.sb.from('sky_dice').select('seat, dice').eq('game_id', st.id);
  if (!st) return;
  for (const d of data || []) if (mySeats().includes(d.seat)) st.dice[d.seat] = d.dice || [];
}
// A new cockpit from the server: remember what changed so it can be shown, then draw.
async function arrive(pub, fetchDice) {
  const old = st.pub;
  st.prev = old; st.pub = pub;
  st.fresh = pub.log.filter((e) => e.n > (old?.seq ?? 0));
  if (fetchDice) await loadDice();
  if (!st) return;
  const v = pickView();
  if (v !== st.view) { st.view = v; st.sel = null; st.ghost = null; }
  if (pub.phase !== 'reroll') st.rpick = new Set();
  if (!myTurn()) { st.sel = null; st.ghost = null; }
  renderAll();
  announce();
}
async function refreshNow() {
  const btn = document.getElementById('skrefresh');
  if (!st || !btn || btn.classList.contains('spin')) return;
  btn.classList.add('spin');
  try {
    const { data } = await C.sb.from('sky_games').select('*').eq('id', st.id).single();
    if (data && data.version > st.row.version) { st.row = data; await arrive(data.pub, true); } else C.toast('Up to date: nothing new yet.');
  } catch { C.toast('Could not reach the server. Try again.'); }
  setTimeout(() => btn?.classList.remove('spin'), 400);
}
async function send(cmd) {
  if (!st || st.sending) return;
  st.sending = true; renderTray();
  try {
    const r = await call('act', { gameId: st.id, seat: st.view, cmd });
    if (!st) return;
    st.sending = false;
    st.sel = null; st.ghost = null;
    for (const [s, d] of Object.entries(r.dice || {})) st.dice[s] = d;
    if (r.version > st.row.version) { st.row = { ...st.row, pub: r.pub, version: r.version }; await arrive(r.pub, false); } else renderAll();
  } catch (e) {
    if (!st) return;
    st.sending = false;
    C.toast(e.message);
    renderAll();
  }
}
window.skyBusy = () => !!(st && st.sending);

// ================================================================ drawing
function renderShell() {
  const sc = K.SCENARIOS[P().scenario];
  C.$app.innerHTML = `<div class="sky">
    <div class="sktop"><a class="skback" href="#skyteam" aria-label="Back to the lobby"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 4 L7 12 L15 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
      <div class="skflight"><b>${sc.code}</b><span>${esc(sc.name)}</span></div>
      <button class="skrefresh" id="skrefresh" aria-label="Check for new moves"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
    <div class="skscreens" id="skscreens"></div>
    <div class="skpanel" id="skpanel"></div>
    <div class="sknote" id="sknote"></div>
    <div class="sktray" id="sktray"></div>
  </div>`;
  document.getElementById('skrefresh').onclick = refreshNow;
  renderAll();
}
function renderAll() {
  if (!st || !document.getElementById('skpanel')) return;
  window.bgWake?.();
  renderScreens(); renderPanel(); renderNote(); renderTray();
  st.fresh = [];
}
const freshPlace = () => new Set((st.fresh || []).filter((e) => e.t === 'place').map((e) => e.space));
const freshFx = (t) => (st.fresh || []).flatMap((e) => (e.t === 'place' ? e.fx : [])).filter((f) => f.t === t);

// The two screens: the approach ahead of you, and your altitude.
function renderScreens() {
  const p = P(), removed = new Set(freshFx('radio').filter((f) => !f.none).map((f) => f.at));
  const moved = freshFx('move')[0];
  const cells = p.track.map((n, i) => {
    const cls = ['skcell', i < p.pos ? 'past' : '', i === p.pos ? 'here' : '', i === K.airport(p) ? 'apt' : '', removed.has(i) ? 'cleared' : '', moved && i === p.pos ? 'arrive' : ''].join(' ');
    const planes = [...Array(n)].map(() => `<i class="skpl">${ic('plane', 13)}</i>`).join('') + (removed.has(i) ? `<i class="skpl gone">${ic('plane', 13)}</i>` : '');
    return `<div class="${cls}">${i === K.airport(p) ? `<span class="skrw">${ic('runway', 16)}</span>` : ''}<div class="skpls">${planes}</div>${i === p.pos ? '<span class="skyou">' + ic('plane', 15) + '</span>' : ''}</div>`;
  }).join('');
  const alts = p.alt.map((a, i) => `<div class="skalt ${i < p.round ? 'past' : ''} ${i === p.round ? 'now' : ''}"><b>${a.alt ? a.alt / 1000 : ic('plane', 12)}</b><i class="f${a.first}"></i>${a.reroll && !a.rerollTaken ? `<span class="skrr">${ic('reroll', 10)}</span>` : ''}</div>`).join('');
  document.getElementById('skscreens').innerHTML = `<div class="sklcd trk"><div class="sklab">Approach<span>${p.pos === K.airport(p) ? 'over the airport' : `${K.airport(p) - p.pos} to go`}</span></div><div class="skcells">${cells}</div></div>
    <div class="sklcd alt"><div class="sklab">Altitude<span>${p.alt[p.round].alt ? p.alt[p.round].alt.toLocaleString() + ' ft' : 'touchdown'}</span></div><div class="skalts">${alts}</div></div>`;
}

function spaceHTML(id, extra = '') {
  const p = P(), s = K.SPACES[id], f = p.spaces[id], fresh = freshPlace().has(id);
  const col = s.who === 'any' ? 'both' : 'c' + s.who;
  const legal = st.legal?.get(id);
  const ghost = st.ghost?.space === id;
  let inner = '';
  if (f) inner = dieHTML(f.v, f.seat, fresh ? 'land' : '');
  else if (ghost) inner = dieHTML(st.ghost.value, st.view, 'ghost');
  else inner = `<span class="sklbl">${extra}</span>`;
  const cls = ['sksock', col, legal != null && !f ? 'ok' : '', legal ? 'cost' : '', ghost ? 'gh' : '', st.sel != null && legal == null && !f ? 'no' : ''].join(' ');
  return `<button class="${cls}" data-space="${id}" aria-label="${s.label}">${inner}${legal && !f && !ghost ? `<em class="skcost">${ic('cup', 9)}${legal}</em>` : ''}</button>`;
}
const light = (on, fresh) => `<i class="sklight ${on ? 'on' : ''} ${fresh ? 'flip' : ''}"></i>`;

function horizonSVG(axis) {
  const a = Math.max(-3, Math.min(3, axis)) * 18;
  let ticks = '';
  for (let k = -3; k <= 3; k++) {
    const t = (k * 18 - 90) * Math.PI / 180, r1 = 44, r2 = k === 0 ? 37 : 40;
    if (Math.abs(k) === 3) ticks += `<g transform="translate(${50 + 41 * Math.cos(t)} ${50 + 41 * Math.sin(t)})"><rect x="-4" y="-4" width="8" height="8" rx="1.4" fill="#d63a2f"/><path d="M-2.2 -2.2 L2.2 2.2 M2.2 -2.2 L-2.2 2.2" stroke="#fff" stroke-width="1.3"/></g>`;
    else ticks += `<path d="M${50 + r1 * Math.cos(t)} ${50 + r1 * Math.sin(t)} L${50 + r2 * Math.cos(t)} ${50 + r2 * Math.sin(t)}" stroke="#e9eef5" stroke-width="${k === 0 ? 2.4 : 1.6}"/>`;
  }
  return `<svg viewBox="0 0 100 100" class="skhz"><defs><clipPath id="skhzc"><circle cx="50" cy="50" r="35"/></clipPath>
    <linearGradient id="skhsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b78c9"/><stop offset="1" stop-color="#8cc3ee"/></linearGradient>
    <linearGradient id="skhgnd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a4663a"/><stop offset="1" stop-color="#5b3519"/></linearGradient></defs>
    <circle cx="50" cy="50" r="48" fill="#15181d" stroke="#3a4049" stroke-width="1.5"/>
    <g clip-path="url(#skhzc)"><g class="skbank" style="transform:rotate(${-a}deg)"><rect x="0" y="0" width="100" height="50" fill="url(#skhsky)"/><rect x="0" y="50" width="100" height="50" fill="url(#skhgnd)"/><path d="M0 50 H100" stroke="#fff" stroke-width="1"/>
      ${[-10, 10, 20].map((y) => `<path d="M${42 - Math.abs(y) / 5} ${50 + y * .8} H${58 + Math.abs(y) / 5}" stroke="#fff" stroke-width=".8" opacity=".7"/>`).join('')}</g></g>
    <circle cx="50" cy="50" r="35" fill="none" stroke="#0b0d10" stroke-width="2"/>
    ${ticks}
    <g class="skptr" style="transform:rotate(${a}deg)"><path d="M50 11 L46.6 17 H53.4Z" fill="#ffcc33"/></g>
    <path d="M30 51 H43 L46 55 L50 51 L54 55 L57 51 H70" fill="none" stroke="#ffcc33" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="51" r="1.8" fill="#ffcc33"/>
  </svg>`;
}

function gaugeSVG(p) {
  // a 240 degree arc from 1 to 13: speed numbers 2 to 12, with the Aerodynamics markers between them
  const ang = (v) => (-210 + (v - 1) * 20) * Math.PI / 180, R = 40, cx = 50, cy = 52;
  const pt = (v, r) => [cx + r * Math.cos(ang(v)), cy + r * Math.sin(ang(v))];
  let nums = '';
  for (let v = 2; v <= 12; v++) { const [x, y] = pt(v, R - 9); nums += `<text x="${x.toFixed(1)}" y="${(y + 2.4).toFixed(1)}" text-anchor="middle" font-size="6.4" fill="#cfd6df" font-weight="700">${v}</text>`; }
  const [a0x, a0y] = pt(1.5, R), [a1x, a1y] = pt(12.5, R);
  const mk = (v, c, cls) => { const [x, y] = pt(v, R), [x2, y2] = pt(v, R - 4); return `<g class="${cls}"><path d="M${x.toFixed(1)} ${y.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${c}" stroke-width="5" stroke-linecap="round"/></g>`; };
  const fin = K.finalRound(p);
  const zone = (from, to, c) => { const [x0, y0] = pt(from, R + 3), [x1, y1] = pt(to, R + 3); return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${R + 3} ${R + 3} 0 ${to - from > 9 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${c}" stroke-width="2.2" opacity=".75"/>`; };
  const b = K.blueMark(p), o = K.orangeMark(p), br = K.brakeMark(p);
  const sp = p.speed;
  return `<svg viewBox="0 0 100 82" class="skgauge">
    <path d="M${a0x.toFixed(1)} ${a0y.toFixed(1)} A${R} ${R} 0 1 1 ${a1x.toFixed(1)} ${a1y.toFixed(1)}" fill="none" stroke="#2a2f37" stroke-width="7" stroke-linecap="round"/>
    ${fin ? zone(1.5, Math.min(br, 12.5), '#d63a2f') : zone(1.5, b, '#8391a3') + zone(b, Math.min(o, 12.5), '#3aa0ff') + (o < 12.5 ? zone(o, 12.5, '#ffb347') : '')}
    ${nums}
    ${fin ? mk(br, '#e5483d', 'skmk') : mk(b, '#3a86ff', 'skmk') + mk(o, '#ff9f1c', 'skmk')}
    <text x="50" y="57" text-anchor="middle" font-size="13" font-weight="800" fill="${sp == null ? '#4a525d' : '#ffe08a'}" class="skspd">${sp ?? '—'}</text>
    <text x="50" y="66" text-anchor="middle" font-size="4.6" fill="#8c96a3" letter-spacing=".6">${fin ? `BRAKES ${Math.floor(br) || 0}` : 'SPEED'}</text>
  </svg>`;
}

function renderPanel() {
  const p = P(), sel = st.sel;
  st.legal = null;
  if (myTurn() && sel != null && st.dice[st.view]?.[sel] != null) st.legal = new Map(K.options(p, st.view, st.dice[st.view][sel]).map((o) => [o.id, o.cost]));
  const fx = (t) => new Set(freshFx(t).map((f) => f.k));
  const gearF = fx('gear'), flapF = fx('flap'), brakeF = fx('brake');
  const cups = [0, 1, 2].map((i) => `<i class="skcup ${i < p.coffee ? 'on' : ''}">${ic('cup', 15)}</i>`).join('');
  const rr = [...Array(p.rerolls)].map(() => `<i class="skrrtok">${ic('reroll', 13)}</i>`).join('');
  document.getElementById('skpanel').innerHTML = `
    <div class="skrowA">
      <div class="skcol"><div class="skcap">${ic('radio', 12)} Radio</div>${spaceHTML('radioP', ic('radio'))}</div>
      <div class="skaxis">
        <div class="skcap">${ic('axis', 12)} Axis <b class="skman">!</b></div>
        <div class="skaxrow">${spaceHTML('axisP', ic('axis'))}<div class="skhzw ${freshFx('axis').length ? 'tilt' : ''}">${horizonSVG(p.axis)}</div>${spaceHTML('axisC', ic('axis'))}</div>
      </div>
      <div class="skcol"><div class="skcap">${ic('radio', 12)} Radio</div>${spaceHTML('radioC1', ic('radio'))}${spaceHTML('radioC2', ic('radio'))}</div>
    </div>
    <div class="skrowB">
      <div class="skcol sys"><div class="skcap">${ic('gear', 12)} Gear</div>${[0, 1, 2].map((k) => `<div class="sksys">${spaceHTML('gear' + k, ['1·2', '3·4', '5·6'][k])}${light(p.gear[k], gearF.has(k))}</div>`).join('')}</div>
      <div class="skeng">
        ${gaugeSVG(p)}
        <div class="skcap">${ic('eng', 12)} Engines <b class="skman">!</b></div>
        <div class="skengrow">${spaceHTML('engP', ic('eng'))}<span class="skplus">+</span>${spaceHTML('engC', ic('eng'))}</div>
      </div>
      <div class="skcol sys"><div class="skcap">${ic('flap', 12)} Flaps</div>${[0, 1, 2, 3].map((k) => `<div class="sksys r">${light(p.flaps[k], flapF.has(k))}${spaceHTML('flap' + k, ['1·2', '2·3', '3·4', '4·5'][k])}</div>`).join('')}</div>
    </div>
    <div class="skrowC">
      <div class="skbrakes"><div class="skcap">${ic('brake', 12)} Brakes</div><div class="skbrow">${[0, 1, 2].map((k) => `<div class="sksys v">${spaceHTML('brake' + k, ['2', '4', '6'][k])}${light(p.brakes > k, brakeF.has(k))}</div>`).join('<span class="skarr">›</span>')}</div></div>
      <div class="skconc"><div class="skcap">${ic('conc', 12)} Concentration</div><div class="skbrow">${[0, 1, 2].map((k) => spaceHTML('conc' + k, ic('conc', 16))).join('')}</div></div>
    </div>
    <div class="skrowD"><div class="skcups" aria-label="${p.coffee} coffee">${cups}</div><div class="skrrs">${rr ? `<span>Rerolls</span>${rr}` : ''}</div></div>`;
  document.querySelectorAll('#skpanel [data-space]').forEach((b) => (b.onclick = () => tapSpace(b.dataset.space)));
}

function lastLine() {
  const p = P();
  for (let i = p.log.length - 1; i >= 0; i--) {
    const e = p.log[i];
    if (e.t === 'place') {
      const who = K.ROLE[e.seat], s = K.SPACES[e.space];
      const coffee = e.cost ? ` (a ${e.raw} plus ${e.cost} coffee)` : '';
      const fx = e.fx.map((f) => ({ axis: `the plane now leans ${f.to === 0 ? 'level' : Math.abs(f.to) + ' toward the ' + (f.to < 0 ? 'Pilot' : 'Co-Pilot')}`, speed: f.steps != null ? `speed ${f.speed}, ${['no movement', 'forward 1', 'forward 2'][f.steps]}` : `touchdown at speed ${f.speed}`, radio: f.none ? 'no plane there' : 'a plane cleared', gear: 'gear down', flap: 'flaps out', brake: 'brakes set', coffee: 'coffee brewed' }[f.t])).filter(Boolean);
      return `${who} put a ${e.v}${coffee} on ${s.label}${fx.length ? ': ' + fx.join(', ') : ''}.`;
    }
    if (e.t === 'rerolled') return `${K.ROLE[e.seat]} rerolled ${e.k} ${e.k === 1 ? 'die' : 'dice'}.`;
    if (e.t === 'reroll') return `${K.ROLE[e.seat]} used a Reroll token.`;
    if (e.t === 'round' || e.t === 'attempt') return '';
  }
  return '';
}
function renderNote() {
  document.getElementById('sknote').innerHTML = P().phase === 'over' ? '' : esc(lastLine());
}
function otherSeat() { return isTest() ? 1 - st.view : 1 - mySeats()[0]; }
function renderTray() {
  const el = document.getElementById('sktray');
  if (!el) return;
  const p = P(), me = st.view, them = otherSeat(), mine = st.dice[me] || [];
  const who = (s) => `<span class="skrole r${s}">${K.ROLE[s]}${isTest() ? '' : s === me ? ' (you)' : ': ' + esc(p.seats[s].name)}</span>`;
  const theirs = `<div class="skthem">${who(them)}<div class="skbacks">${p.phase === 'brief' ? '' : [...Array(p.left[them])].map(() => backHTML(them)).join('')}</div></div>`;
  let body = '';
  if (p.phase === 'over') {
    body = `<div class="skover ${p.result.win ? 'win' : ''}"><b>${p.result.win ? 'Landed!' : 'Flight lost'}</b><span>${esc(p.result.reason)}</span></div>
      <div class="skbtns"><button class="skbtn" id="skagain">Fly again</button><a class="skbtn ghost" href="#skyteam">Lobby</a></div>`;
  } else if (p.phase === 'brief') {
    const ready = p.ready[me];
    body = `<div class="skmsg"><b>Briefing at ${p.alt[p.round].alt ? p.alt[p.round].alt.toLocaleString() + ' feet' : 'touchdown'}</b><span>Talk over the plan. Once you both roll, no more talking about dice. The ${K.ROLE[p.turn]} places first.</span></div>
      <div class="skbtns">${ready ? `<span class="skwait">Waiting for the ${K.ROLE[them]} to roll</span>` : `<button class="skbtn" id="skready">Roll the dice</button>`}${p.ready[them] && !ready ? `<span class="skwait sm">${K.ROLE[them]} is ready</span>` : ''}</div>`;
  } else if (p.phase === 'reroll') {
    const done = p.reroll.done[me];
    body = `<div class="skmsg"><b>Reroll</b><span>${done ? `Waiting for the ${K.ROLE[them]}.` : 'Tap the dice you want to roll again.'}</span></div>
      <div class="skdice">${mine.map((v, i) => `<button class="skdb ${st.rpick.has(i) ? 'pick' : ''}" data-rr="${i}" ${done ? 'disabled' : ''}>${dieHTML(v, me)}</button>`).join('')}</div>
      ${done ? '' : `<div class="skbtns"><button class="skbtn" id="skrrgo">${st.rpick.size ? `Reroll ${st.rpick.size}` : 'Keep them all'}</button></div>`}`;
  } else {
    const turn = myTurn();
    const g = st.ghost;
    let action = '';
    if (turn && g) {
      const raw = mine[st.sel], vals = K.reach(raw, p.coffee).filter((x) => K.canPlace(p, me, g.space, x));
      const i = vals.indexOf(g.value);
      const cost = Math.abs(g.value - raw);
      action = `<div class="skplace"><div class="skstep">${vals.length > 1 ? `<button id="skminus" ${i <= 0 ? 'disabled' : ''}>−</button>` : ''}<span>${dieHTML(g.value, me)}${cost ? `<em>${ic('cup', 10)} ${cost}</em>` : ''}</span>${vals.length > 1 ? `<button id="skplus" ${i >= vals.length - 1 ? 'disabled' : ''}>+</button>` : ''}</div>
        <button class="skbtn" id="skgo">Place on ${K.SPACES[g.space].label}</button><button class="skbtn ghost sm" id="skcancel">Cancel</button></div>`;
    }
    body = `<div class="skmsg"><b>${turn ? (g ? 'Confirm your die' : st.sel != null ? 'Tap a lit space' : 'Your die') : `${K.ROLE[p.turn]} is placing`}</b><span>${turn ? (st.sel != null ? '' : 'Pick one of your dice.') : 'Watch the panel. No talking about dice.'}</span></div>
      <div class="skdice">${mine.map((v, i) => `<button class="skdb ${st.sel === i ? 'sel' : ''}" data-die="${i}" ${turn ? '' : 'disabled'}>${dieHTML(v, me)}</button>`).join('')}</div>
      ${action}
      ${p.rerolls > 0 && !g ? `<div class="skbtns"><button class="skbtn ghost sm" id="skreroll">${ic('reroll', 13)} Use a Reroll token</button></div>` : ''}`;
  }
  el.innerHTML = `${theirs}<div class="skme">${who(me)}${body}</div>`;
  el.classList.toggle('busy', st.sending);
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  on('skready', () => send({ t: 'ready' }));
  on('skagain', () => send({ t: 'again' }));
  on('skreroll', () => C.confirmSheet('Use a Reroll token? Both of you may then roll any of your dice again, once.', 'Use it', () => send({ t: 'reroll' })));
  on('skrrgo', () => send({ t: 'rerollPick', idx: [...st.rpick] }));
  on('skcancel', () => { st.ghost = null; renderPanel(); renderTray(); });
  on('skgo', () => { const g = st.ghost; send({ t: 'place', die: st.sel, space: g.space, value: g.value }); });
  const stepV = (d) => { const raw = mine[st.sel], vals = K.reach(raw, p.coffee).filter((x) => K.canPlace(p, me, st.ghost.space, x)); const i = vals.indexOf(st.ghost.value) + d; if (vals[i] != null) { st.ghost.value = vals[i]; renderPanel(); renderTray(); } };
  on('skminus', () => stepV(-1));
  on('skplus', () => stepV(1));
  el.querySelectorAll('[data-die]').forEach((b) => (b.onclick = () => { const i = +b.dataset.die; st.sel = st.sel === i ? null : i; st.ghost = null; renderPanel(); renderTray(); }));
  el.querySelectorAll('[data-rr]').forEach((b) => (b.onclick = () => { const i = +b.dataset.rr; if (st.rpick.has(i)) st.rpick.delete(i); else st.rpick.add(i); renderTray(); }));
}
function tapSpace(id) {
  if (!myTurn() || st.sel == null || !idle()) return;
  if (P().spaces[id]) return;
  const raw = st.dice[st.view][st.sel];
  const vals = K.reach(raw, P().coffee).filter((x) => K.canPlace(P(), st.view, id, x)).sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw));
  if (!vals.length) { C.toast(why(id, raw)); return; }
  st.ghost = { space: id, value: vals[0] };
  renderPanel(); renderTray();
}
function why(id, v) {
  const p = P(), s = K.SPACES[id];
  if (s.who !== 'any' && s.who !== st.view) return `Only the ${K.ROLE[s.who]} can use that space.`;
  if (s.group === 'flap' && s.k > 0 && !p.flaps[s.k - 1]) return 'Flaps go out in order, top to bottom.';
  if (s.group === 'brake' && s.k > p.brakes) return 'Brakes go on in order: 2, then 4, then 6.';
  return `A ${v} cannot go there${p.coffee ? ', even with coffee' : ''}.`;
}

// A short call-out for big moments: a new round, a landing, a crash.
function announce() {
  const f = st.fresh || [];
  const over = f.find((e) => e.t === 'over');
  if (over) return banner(over.win ? 'Landed!' : 'Flight lost', over.reason, over.win);
  const r = f.find((e) => e.t === 'rolled');
  if (r && !isTest()) return;
  const d = f.find((e) => e.t === 'descend');
  if (d) banner(d.alt ? `${d.alt.toLocaleString()} feet` : 'Final approach', d.alt ? 'New round. Brief, then roll.' : 'Touchdown this round. Watch your brakes.', null);
}
function banner(title, text, win) {
  document.querySelectorAll('.skbanner').forEach((e) => e.remove());
  const el = document.createElement('div');
  el.className = 'skbanner' + (win === true ? ' win' : win === false ? ' lose' : '');
  el.innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`;
  document.body.appendChild(el);
  el.onclick = () => el.remove();
  setTimeout(() => el.classList.add('out'), win == null ? 1800 : 3600);
  setTimeout(() => el.remove(), win == null ? 2300 : 4200);
}

// ================================================================ lobby
export async function skyLobby(ctx) {
  C = ctx;
  document.body.classList.add('insky');
  const me = C.player.id;
  const [{ data: games }, { data: players }] = await Promise.all([
    C.sb.from('sky_games').select('id, host, status, test, scenario, invites, seats, pub, waiting_pids, updated_at').contains('pids', [me]).neq('status', 'cancelled').order('updated_at', { ascending: false }).limit(40),
    C.sb.from('players').select('id, name').order('name'),
  ]);
  if (!document.body.classList.contains('insky') || location.hash !== '#skyteam') return;
  const all = games || [];
  const invites = all.filter((g) => g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'));
  const pending = all.filter((g) => g.status === 'waiting' && g.host === me);
  const live = all.filter((g) => g.status === 'active');
  const done = all.filter((g) => g.status === 'over').slice(0, 6);
  const friends = (players || []).filter((p) => p.id !== me);
  const partner = (g) => (g.test ? 'Test flight' : (g.seats || g.invites).filter((s) => s.pid !== me).map((s) => s.name).join(', '));
  const myRole = (g) => { if (g.test) return 'both seats'; const s = (g.seats || []).findIndex((x) => x.pid === me); return s >= 0 ? K.ROLE[s] : ''; };
  const status = (g) => { const p = g.pub; if (!p) return ''; if (p.phase === 'over') return p.result.win ? 'Landed' : 'Lost'; return `${p.alt[p.round].alt ? p.alt[p.round].alt.toLocaleString() + ' ft' : 'Touchdown'} · ${p.phase === 'brief' ? 'briefing' : p.phase === 'reroll' ? 'rerolling' : K.ROLE[p.turn] + ' to place'}`; };
  const card = (g) => `<a class="skgrow" href="#sky/${g.id}"><span class="skcode">${g.scenario}</span><div class="gi"><b>${esc(partner(g))}</b><small>You fly ${myRole(g)} · ${status(g)}</small></div>${(g.waiting_pids || []).includes(me) && g.status === 'active' ? '<span class="go">Go</span>' : ''}${g.test || g.status === 'over' ? `<button class="gdel" data-del="${g.id}" aria-label="Delete">Delete</button>` : ''}</a>`;
  const scen = K.SCENARIO_LIST.map((k) => K.SCENARIOS[k]);
  C.$app.innerHTML = `<div class="skylobby">
    <div class="skhero"><a class="back" href="#" aria-label="Back to the shelf"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 2.5 L4 21.5 M19 2.5 L20 21.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.6 8 H19.4 M4.3 14 H19.7 M4 20 H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="3.6" width="2.2" height="4" rx=".4" fill="currentColor"/><rect x="10" y="4.4" width="2" height="3.2" rx=".4" fill="currentColor" opacity=".7"/><rect x="13" y="10" width="2.2" height="3.6" rx=".4" fill="currentColor"/><circle cx="8" cy="18.2" r="1.5" fill="currentColor"/></svg></a>
      <div class="skclouds"><i></i><i></i><i></i></div><div class="skjet">${ic('plane', 52)}</div><div class="skrunway"></div>
      <h1>SKY TEAM<small>TWO PILOTS, ONE LANDING</small></h1></div>
    <div class="skbody">
    ${invites.map((g) => { const host = g.invites.find((i) => i.status === 'host'); const mine = g.invites.find((i) => i.pid === me); return `<div class="skinv"><div><b>${esc(host?.name || 'Someone')}</b> wants you as ${K.ROLE[mine.seat]} into ${g.scenario} ${esc(K.SCENARIOS[g.scenario]?.name || '')}.</div><div class="skbtns"><button class="skbtn" data-yes="${g.id}">Board</button><button class="skbtn ghost" data-no="${g.id}">Not now</button></div></div>`; }).join('')}
    ${live.length ? `<h2>In the air</h2>${live.map(card).join('')}` : ''}
    ${pending.map((g) => `<div class="skpend"><b>${g.scenario}: waiting on ${esc(g.invites.find((i) => i.status === 'invited')?.name || '')}</b><button class="skbtn ghost sm" data-cancel="${g.id}">Call it off</button></div>`).join('')}
    <h2>New flight</h2>
    <div class="sknew">
      <div class="sub">Airport</div><div class="skscen">${scen.map((s, i) => `<button class="skap ${i === 0 ? 'on' : ''} lv-${s.level}" data-scen="${s.code}"><b>${s.code}</b><small>${esc(s.name)}</small></button>`).join('')}<div class="skap soon"><b>+20</b><small>More airports coming</small></div></div>
      <div class="sub">Your seat</div><div class="skseat"><button class="on r0" data-seat="0">Pilot<small>Blue: landing gear, brakes</small></button><button class="r1" data-seat="1">Co-Pilot<small>Orange: flaps, 2 radios</small></button></div>
      <div class="sub">Fly with</div><div class="fchips">${friends.map((p) => `<button class="fchip" data-f="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      <button class="skbtn" id="skinvite" disabled>Pick a friend</button>
      <div class="testrow"><div><b>Test flight</b><small>Fly both seats yourself</small></div><button class="skbtn ghost" id="sktest">Start</button></div>
    </div>
    ${done.length ? `<h2>Recent flights</h2>${done.map(card).join('')}` : ''}
    <div class="skhow"><b>How it works</b><span>Each round you both roll 4 dice in secret and take turns placing them on the panel. Keep the wings level, manage your speed, clear the traffic, and get gear, flaps and brakes ready before touchdown. Talk all you like in the briefing, but once the dice roll, the only talking is where you put them.</span></div>
    </div></div>`;
  window.scrollTo(0, 0);
  let scenario = scen[0].code, seat = 0, friend = null;
  const inv = document.getElementById('skinvite');
  const sync = () => { inv.disabled = !friend; inv.textContent = friend ? `Invite ${friends.find((f) => f.id === friend).name}` : 'Pick a friend'; };
  document.querySelectorAll('[data-scen]').forEach((b) => (b.onclick = () => { scenario = b.dataset.scen; document.querySelectorAll('[data-scen]').forEach((x) => x.classList.toggle('on', x === b)); }));
  document.querySelectorAll('[data-seat]').forEach((b) => (b.onclick = () => { seat = +b.dataset.seat; document.querySelectorAll('[data-seat]').forEach((x) => x.classList.toggle('on', x === b)); }));
  document.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { friend = friend === b.dataset.f ? null : b.dataset.f; document.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x.dataset.f === friend)); sync(); }));
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { C.toast(e.message); btn.disabled = false; } };
  inv.onclick = () => busy(inv, async () => { await call('create', { invite: friend, seat, scenario }); C.toast('Invite sent.'); skyLobby(C); });
  const tb = document.getElementById('sktest');
  tb.onclick = () => busy(tb, async () => { const r = await call('create', { test: true, scenario }); location.hash = '#sky/' + r.game.id; });
  document.querySelectorAll('[data-yes]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('answer', { gameId: b.dataset.yes, accept: true }); location.hash = '#sky/' + r.game.id; })));
  document.querySelectorAll('[data-no]').forEach((b) => (b.onclick = () => busy(b, async () => { await call('answer', { gameId: b.dataset.no, accept: false }); skyLobby(C); })));
  document.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => C.confirmSheet('Call off this flight? The invite is withdrawn.', 'Call it off', async () => { try { await call('delete', { gameId: b.dataset.cancel }); skyLobby(C); } catch (e) { C.toast(e.message); } })));
  document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); C.confirmSheet('Delete this flight for good?', 'Delete', async () => { try { await call('delete', { gameId: b.dataset.del }); skyLobby(C); } catch (e) { C.toast(e.message); } }); }));
  if (!lobbyCh) lobbyCh = C.sb.channel('sky-lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'sky_games' }, (p) => {
    const g = p.new || {};
    if (location.hash === '#skyteam' && (g.pids || []).includes(me)) { clearTimeout(skyLobby._t); skyLobby._t = setTimeout(() => skyLobby(C), 400); }
  }).subscribe();
}

// For the shelf: how many Sky Team flights want something from you.
export async function skyBadge(sb, me) {
  const { data } = await sb.from('sky_games').select('status, invites, waiting_pids').contains('pids', [me]).in('status', ['waiting', 'active']);
  return (data || []).filter((g) => (g.status === 'active' && (g.waiting_pids || []).includes(me)) || (g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'))).length;
}
