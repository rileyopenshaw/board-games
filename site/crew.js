// The Crew: lobby and table. Rules live in crew-engine.js; the server is the crew function.
// Every move goes to the server at once; the table on screen then plays the game log forward, one
// event at a time, so everyone (and anyone catching up) sees each card travel to where it went.
import * as K from './crew-engine.js';
import { CREW_DEV_FUNCTION } from './config.js';

let C = null; // { sb, player, $app, esc, toast, openSheet, closeSheet, confirmSheet, IS_DEV }
let st = null; // the open game
let lobbyCh = null;
const esc = (s) => C.esc(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function call(op, body = {}) {
  const fn = C.IS_DEV ? CREW_DEV_FUNCTION || 'crew-dev' : 'crew';
  const { data, error } = await C.sb.functions.invoke(fn, { body: { op, ...body, player: C.player.id } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function crewCleanup() {
  if (lobbyCh) { C.sb.removeChannel(lobbyCh); lobbyCh = null; }
  if (st) { st.dead = true; if (st.ch) C.sb.removeChannel(st.ch); st = null; }
  document.body.classList.remove('increw');
  { const tc = document.querySelector('meta[name="theme-color"]'); if (tc && tc.dataset.site) tc.content = tc.dataset.site; }
  document.querySelectorAll('.cfly, .cbanner, .cbrief, .cfigview').forEach((e) => e.remove());
}

// ================================================================ cards
const SYM = {
  circle: '<circle cx="12" cy="12" r="6.5"/>',
  square: '<rect x="5.8" y="5.8" width="12.4" height="12.4" rx="1.4"/>',
  triangle: '<path d="M12 4.6 L19.6 18.4 H4.4 Z"/>',
  diamond: '<path d="M12 3.6 L19.4 12 L12 20.4 L4.6 12 Z"/>',
  rocket: '<path d="M12 2.6c3.4 2.8 4.4 7.2 3.7 11.6H8.3C7.6 9.8 8.6 5.4 12 2.6z"/><path d="M8.3 12.4 5 17.6h3.6zM15.7 12.4 19 17.6h-3.6z"/><path d="M10 15.4h4l-2 5.6z" fill="#f0bd2a"/><circle cx="12" cy="8.4" r="1.6" fill="#2a2e45"/>',
};
// Each rocket card has its own ship, growing from a little probe (1) to a heavy launcher (4).
// Drawn on a 40 x 60 field with the same base line, so a bigger number is a bigger rocket.
const RK = { hull: '#eef0fb', shade: '#b9bfe0', line: '#0d1238', red: '#e5483d', gold: '#f0bd2a', glass: '#5fb8f0', flame: '#ffb03a', flame2: '#ffe27a' };
const flame = (x, y, w, h) => `<path d="M${x - w / 2} ${y}q${w / 2} ${h * 1.1} ${w} 0z" fill="${RK.flame}"/><path d="M${x - w / 4} ${y}q${w / 4} ${h * .7} ${w / 2} 0z" fill="${RK.flame2}"/>`;
const ROCKET_ART = {
  1: `${flame(20, 47, 6, 7)}<path d="M20 30c3.6 2.6 4.6 7.4 4 12.6l-1 4.4h-6l-1-4.4c-.6-5.2.4-10 4-12.6z" fill="${RK.hull}" stroke="${RK.line}" stroke-width="1.1"/><path d="M16.2 42.6 13 47.4h4.4M23.8 42.6 27 47.4h-4.4" fill="${RK.red}" stroke="${RK.line}" stroke-width="1"/><circle cx="20" cy="38" r="2" fill="${RK.glass}" stroke="${RK.line}" stroke-width=".9"/>`,
  2: `${flame(20, 49, 7, 8)}<path d="M20 20c4.4 3.6 5.6 10.6 5 19l-.8 10h-8.4l-.8-10c-.6-8.4.6-15.4 5-19z" fill="${RK.hull}" stroke="${RK.line}" stroke-width="1.2"/><path d="M15.6 25.4c1.2-2.4 2.6-4.2 4.4-5.4 1.8 1.2 3.2 3 4.4 5.4z" fill="${RK.red}" stroke="${RK.line}" stroke-width="1"/><path d="M15.4 40 11 49.4h5M24.6 40 29 49.4h-5" fill="${RK.red}" stroke="${RK.line}" stroke-width="1.1"/><path d="M20 41v8.4" stroke="${RK.line}" stroke-width="1"/><circle cx="20" cy="32" r="2.4" fill="${RK.glass}" stroke="${RK.line}" stroke-width="1"/>`,
  3: `${flame(20, 51, 9, 9)}<path d="M20 10c5.4 4.4 7 12.6 6.4 22.4l-.4 18.6h-12l-.4-18.6C13 22.6 14.6 14.4 20 10z" fill="${RK.hull}" stroke="${RK.line}" stroke-width="1.3"/><path d="M13.8 34h12.4M13.9 38h12.2" stroke="${RK.gold}" stroke-width="2"/><path d="M15 16.6c1.4-2.8 3-5 5-6.6 2 1.6 3.6 3.8 5 6.6z" fill="${RK.gold}" stroke="${RK.line}" stroke-width="1"/><circle cx="20" cy="22.6" r="2.6" fill="${RK.glass}" stroke="${RK.line}" stroke-width="1"/><circle cx="20" cy="29" r="1.8" fill="${RK.glass}" stroke="${RK.line}" stroke-width=".9"/><path d="M14 41 9 51h5.4M26 41l5 10h-5.4" fill="${RK.red}" stroke="${RK.line}" stroke-width="1.1"/><path d="M17.6 51h4.8l-.6 2h-3.6z" fill="${RK.shade}" stroke="${RK.line}" stroke-width=".9"/>`,
  4: `${flame(20, 54, 10, 7)}${flame(10.4, 53, 6, 6)}${flame(29.6, 53, 6, 6)}<path d="M10.4 24c2.6 2.2 3.4 6 3.2 10.6V53H7.2V34.6c-.2-4.6.6-8.4 3.2-10.6zM29.6 24c2.6 2.2 3.4 6 3.2 10.6V53h-6.4V34.6c-.2-4.6.6-8.4 3.2-10.6z" fill="${RK.shade}" stroke="${RK.line}" stroke-width="1.1"/><path d="M8.4 27.6c.6-1.4 1.2-2.6 2-3.6.8 1 1.4 2.2 2 3.6zM27.6 27.6c.6-1.4 1.2-2.6 2-3.6.8 1 1.4 2.2 2 3.6z" fill="${RK.red}" stroke="${RK.line}" stroke-width=".9"/><path d="M20 3c5 4.2 6.6 11.4 6.2 20.6V54H13.8V23.6C13.4 14.4 15 7.2 20 3z" fill="${RK.hull}" stroke="${RK.line}" stroke-width="1.3"/><path d="M15.6 9.6C16.8 7 18.2 4.8 20 3c1.8 1.8 3.2 4 4.4 6.6z" fill="${RK.red}" stroke="${RK.line}" stroke-width="1"/><path d="M13.9 30h12.2M13.9 44h12.2" stroke="${RK.red}" stroke-width="2.2"/><path d="M13.9 34h12.2" stroke="${RK.gold}" stroke-width="1.6"/><circle cx="20" cy="16" r="2.8" fill="${RK.glass}" stroke="${RK.line}" stroke-width="1"/><circle cx="20" cy="23" r="2" fill="${RK.glass}" stroke="${RK.line}" stroke-width=".9"/><path d="M17.4 54h5.2l-.6 2h-4z" fill="${RK.shade}" stroke="${RK.line}" stroke-width=".9"/>`,
};
const rocketArt = (v) => `<svg class="csym rkt" viewBox="0 0 40 60" aria-hidden="true">${ROCKET_ART[v] || ROCKET_ART[1]}</svg>`;
const symSVG = (s, cls = '') => `<svg class="csym ${cls}" viewBox="0 0 24 24" aria-hidden="true">${SYM[K.SUIT[s].sym]}</svg>`;
// A playing card. size: '' (hand), 'sm' (table), 'xs' (communicated / won).
export function cardHTML(card, cls = '') {
  const s = K.suitOf(card), v = K.valOf(card);
  return `<div class="ccard s-${s} ${cls}" data-card="${card}" aria-label="${K.cardName(card)}"><i class="cv tl">${v}</i>${s === 'r' ? rocketArt(+v) : symSVG(s, 'mini') + symSVG(s)}<i class="cv br">${v}</i></div>`;
}
const backHTML = (cls = '') => `<div class="ccard back ${cls}"><span class="bplanet"></span></div>`;
// Order chevrons are drawn one by one, with a gap between them, so two, three and four read at a glance.
const chevrons = (n) => `<svg viewBox="0 0 ${n * 5 + 2} 8" width="${n * 5 + 2}" height="8" aria-label="${n} chevron${n > 1 ? 's' : ''}">${[...Array(n)].map((_, i) => `<path d="M${i * 5 + 1} 1 L${i * 5 + 4} 4 L${i * 5 + 1} 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;
const tokenHTML = (t) => (t ? `<span class="ctok${t === 'O' ? ' om' : t.startsWith('>') ? ' ar' : ''}">${t.startsWith('>') ? chevrons(t.length) : K.tokenLabel(t)}</span>` : '');
function taskHTML(t, cls = '', i = null) {
  if (!t.card) return `<div class="ctask hidden ${cls}"${i != null ? ` data-pi="${i}"` : ''}><span class="q">?</span>${tokenHTML(t.token)}</div>`;
  const s = K.suitOf(t.card);
  return `<div class="ctask s-${s} ${t.done ? 'done' : ''} ${cls}"${i != null ? ` data-pi="${i}"` : ''} aria-label="Task: ${K.cardName(t.card)}"><b${[6, 9].includes(+K.valOf(t.card)) ? ' class="u"' : ''}>${K.valOf(t.card)}</b>${tokenHTML(t.token)}</div>`;
}

// The commander's astronaut: a rendered 3D figurine on a moon-rock stand, seen from above, beside the commander's cards.
// Rendered from six sides so the figurine always faces the middle of the table from its seat.
const ASTRO_FACING = { top: 'down', left: 'right', right: 'left', me: 'up', tl: 'downright', tr: 'downleft' };
const ASTRO = (sp) => `<img class="castro" role="button" tabindex="0" src="icons/astronaut-${ASTRO_FACING[sp] || 'down'}.webp" alt="Commander" title="Commander" draggable="false">`;

// ================================================================ the open game
const mySeats = (pub = st.pub) => pub.seats.map((x, i) => (x.pid === C.player.id ? i : -1)).filter((i) => i >= 0);
const N = () => st.pub.seats.length;
const seatName = (s) => st.pub.seats[s]?.name ?? 'Someone';
const M = () => st.model;
const rel = (s) => (s - st.view + N()) % N();
const spot = (s) => (N() === 4 ? ['me', 'left', 'top', 'right'] : ['me', 'tl', 'tr'])[rel(s)];
const lastDealN = () => { for (let i = st.pub.log.length - 1; i >= 0; i--) if (st.pub.log[i].t === 'deal') return st.pub.log[i].n; return 0; };
const idle = () => st && !st.busy && !st.sending && st.shown === st.pub.seq;

// Your seat: on a test table you sit everywhere, so the view follows whoever the table waits on.
function pickView() {
  const mine = mySeats();
  if (mine.length === 1) return mine[0];
  const w = K.waitingOn(st.pub).filter((s) => mine.includes(s));
  if (st.pub.phase === 'play' && w.includes(st.pub.turn) && !st.pub.proposal) return st.pub.turn;
  return w.length ? w[0] : st.view ?? mine[0];
}
// The cards a seat held at the moment shown on screen: its hand now, plus anything it has played since.
function handAt(seat) {
  const cur = [...(st.hands[seat] || [])];
  if (st.shown < lastDealN()) return K.sortCards(cur);
  for (const e of st.pub.log) if (e.n > st.shown && e.t === 'play' && e.seat === seat) cur.push(e.card);
  return K.sortCards(cur);
}

export async function crewGame(ctx, id) {
  C = ctx;
  document.body.classList.add('increw');
  // the browser's own top bar and fade take the table's colour instead of the site's green
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc && !tc.dataset.site) tc.dataset.site = tc.content;
  if (tc) tc.content = '#07091f';
  C.$app.innerHTML = `<div class="crew"><div class="cload">Opening the mission…</div></div>`;
  const { data: row, error } = await C.sb.from('crew_games').select('*').eq('id', id).maybeSingle();
  if (!row || error) { C.$app.innerHTML = `<div class="crew"><div class="cload">That game was not found. <a href="#crew">Back to the lobby</a></div></div>`; return; }
  if (row.status === 'waiting' || row.status === 'cancelled') { location.hash = '#crew'; return; }
  st = { id, row, pub: row.pub, hands: {}, shown: 0, model: null, busy: false, sel: null, mode: null, view: null, picks: [] };
  st.view = pickView();
  // Catch up from where this device last looked (but never from before this attempt's deal).
  const seen = Number(localStorage.getItem('crew-seen-' + id) || 0);
  st.shown = Math.min(Math.max(seen, lastDealN() - 1), st.pub.seq);
  if (row.test) st.shown = st.pub.seq;
  st.model = K.modelAt(st.pub, st.shown);
  await loadHands();
  renderShell();
  st.online = new Set();
  st.ch = C.sb.channel('crew-' + id, { config: { presence: { key: C.player.id } } })
    // Who is in the app right now: their seat gets a green nebula behind its cards.
    .on('presence', { event: 'sync' }, () => { if (!st || st.id !== id) return; try { seenLive(st.ch.presenceState()); } catch {} markLive(); })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'crew_games', filter: `id=eq.${id}` }, (p) => {
      if (!st || st.id !== id || !p.new.pub || p.new.version <= st.row.version) return;
      // Plays only take cards out of hands, so those are applied here and the table moves at once.
      // Anything that deals or trades cards still fetches the hands first.
      const fresh = p.new.pub.log.filter((e) => e.n > (st.handsN ?? 0));
      st.row = p.new; st.pub = p.new.pub;
      const gap = !st.pub.log.length || st.pub.log[0].n > (st.handsN ?? 0) + 1;
      if (st.handsN != null && !gap && fresh.every((e) => !['deal', 'swap', 'passed', 'distress'].includes(e.t))) {
        for (const e of fresh) if (e.t === 'play' && st.hands[e.seat]) st.hands[e.seat] = st.hands[e.seat].filter((x) => x !== e.card);
        st.handsN = st.pub.seq;
        play();
      } else loadHands().then(play);
    })
    .subscribe((status) => { if (status === 'SUBSCRIBED') here(); });
  play();
}
// Tell the others this player is in the app, again every 20 seconds while it is open; stop when it
// goes to the background. A phone that sleeps or closes the app can't always say goodbye, so a
// player only counts as live while their 20-second beat keeps arriving.
const BEAT = 20000, STALE = 50000;
function here() {
  if (!st?.ch?.track) return;
  try { if (document.visibilityState === 'visible') st.ch.track({ at: Date.now() }); else st.ch.untrack(); } catch {}
}
// st.beats: player id -> [their last beat value, when it arrived here]. Arrival time on this device is
// used, so clocks that disagree between phones do not matter.
function seenLive(state) {
  const now = Date.now(), beats = (st.beats ||= {});
  for (const k of Object.keys(beats)) if (!state[k]) delete beats[k];
  for (const [k, metas] of Object.entries(state)) {
    const at = Math.max(0, ...metas.map((m) => +m.at || 0));
    if (!beats[k] || beats[k][0] !== at) beats[k] = [at, now];
  }
  st.online = new Set(Object.keys(beats).filter((k) => now - beats[k][1] < STALE));
}
setInterval(() => {
  if (!st?.ch) return;
  if (document.visibilityState === 'visible') here();
  if (st.beats) { try { seenLive(st.ch.presenceState()); } catch {} markLive(); }
}, BEAT);
document.addEventListener('visibilitychange', () => { if (st) here(); });
window.addEventListener('pagehide', () => { try { st?.ch?.untrack(); } catch {} });
const isLive = (s) => !!st?.online?.has(st.pub.seats[s]?.pid);
function markLive() { document.querySelectorAll('.cseat[data-seat]').forEach((el) => el.classList.toggle('live', isLive(+el.dataset.seat))); }
// The refresh button: ask the server for the table right now, in case an update was missed.
async function refreshNow() {
  const btn = document.getElementById('crefresh');
  if (!st || !btn || btn.classList.contains('spin')) return;
  btn.classList.add('spin');
  try {
    const { data } = await C.sb.from('crew_games').select('*').eq('id', st.id).single();
    if (!st) return;
    if (data && data.version > st.row.version) {
      st.row = data; st.pub = data.pub;
      await loadHands();
      play();
    } else C.toast('Up to date: nothing new yet.');
  } catch { C.toast('Could not reach the server. Try again.'); }
  setTimeout(() => btn.classList.remove('spin'), 400);
}
async function loadHands() {
  const seq = st.pub.seq;
  const { data } = await C.sb.from('crew_hands').select('seat, cards, pre').eq('game_id', st.id);
  if (!st) return;
  for (const h of data || []) setHand(h.seat, h.cards);
  // On opening the game, pick up anything this player queued earlier (maybe on another device).
  if (!st.preLoaded) {
    st.preLoaded = true;
    const mine = mySeats(), row = mine.length === 1 && (data || []).find((h) => h.seat === mine[0]);
    if (row && row.pre) { st.premove = row.pre.play || null; st.pretake = row.pre.take || null; st.precomm = row.pre.comm || null; }
  }
  st.handsN = seq;
}
// Store a hand. When one of yours gains a card it did not have (mission 12's swap), remember what
// went and what came, so the swap can show it.
function setHand(seat, cards) {
  const old = st.hands[seat];
  if (old && mySeats().includes(+seat) && st.pub.log.some((e) => e.t === 'swap')) {
    const played = new Set(st.pub.log.filter((e) => e.t === 'play').map((e) => e.card));
    const got = cards.filter((c) => !old.includes(c)), lost = old.filter((c) => !cards.includes(c) && !played.has(c));
    if (got.length && lost.length) st.delta = { ...(st.delta || {}), [seat]: { got, lost } };
  }
  st.hands[seat] = cards;
}

function renderShell() {
  C.$app.innerHTML = `<div class="crew">
    <div class="ctop"><a class="cback" href="#crew" aria-label="Back to the lobby"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 4 L7 12 L15 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
      <div class="cmis" id="cmis"></div><div class="crules" id="crules"></div><button class="crefresh" id="crefresh" aria-label="Check for new moves"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button class="cbtn sm ghost" id="cinfo">Mission</button></div>
    <div class="ctable" id="ctable"></div>
    <div class="ccap" id="ccap"></div>
    <div class="cpanel" id="cpanel"></div>
    <div class="chand" id="chand"></div>
  </div>`;
  document.getElementById('cinfo').onclick = missionSheet;
  document.getElementById('crefresh').onclick = refreshNow;
  renderAll();
}
window.crewBusy = () => !!(st && (st.busy || st.sending));
function renderAll() {
  if (!st) return;
  window.bgWake?.();
  const m = M();
  document.getElementById('cmis').innerHTML = `Mission <b>${m.mission}</b><small>Attempt ${m.attempt}</small>`;
  renderRules();
  renderTable(); renderMe(); renderPanel(); renderHand();
  // The turn banner: a calm pill while others act, a bright one when the table waits on you.
  const cap = document.getElementById('ccap'), text = statusLine(), mine = isWaiting(st.view);
  const key = (mine ? '1' : '0') + text;
  if (cap.dataset.k !== key) {
    cap.dataset.k = key;
    // Whose turn it is shows as a glow on their spot at the table, so this line only speaks while catching up.
    cap.className = 'ccap';
    cap.innerHTML = text === 'Catching up…' ? `<span class="cpill">${text}</span>` : '';
  }
}

// ---------------------------------------------------------------- the table
function seatBadges(s) {
  const m = M(), r = m.roles, out = [];
  if (r.chosen === s) out.push(`<span class="cbadge role">${{ sick: 'Sick: no tricks', one: 'Wins 1 trick', firstlast: 'First and last', decision: 'All the tasks' }[K.MISSIONS[m.mission].special] || 'Chosen'}</span>`);
  if (r.mute === s) out.push('<span class="cbadge role">No radio</span>');
  if (r.four === s) out.push('<span class="cbadge role">First 4 tricks</span>');
  if (r.last === s) out.push('<span class="cbadge role">Last trick</span>');
  if (r.pink === s) out.push('<span class="cbadge role pink">All the pinks</span>');
  return out.join('');
}
// Is the radio on yet? On missions with a disruption nobody may communicate before that trick.
const radioUp = (m = M()) => { const d = K.MISSIONS[m.mission].disrupt; return !d || (m.phase === 'play' || m.phase === 'over' ? m.trickNo + 1 >= d : false); };
// A communicated card lies in front of its player with their token on it.
function commCardHTML(s) {
  const c = M().crew[s];
  if (st.pending?.t === 'comm' && s === st.view && !c.comm) {
    const pos = K.MISSIONS[M().mission].dead ? 'hidden' : K.commPos(handAt(s), st.pending.card);
    return `<div class="ccommcard pending">${cardHTML(st.pending.card, 'cm')}<span class="radio ${pos === 'hidden' ? 'red' : 'green'} at-${pos}"></span></div>`;
  }
  if (!c.comm) return '';
  const pos = c.comm.pos, played = c.comm.played;
  // Once played it stays where it was, faded and marked, so the crew still remembers what was said.
  return `<div class="ccommcard${played ? ' played' : ''}" title="${played ? 'Communicated, already played' : ''}">${cardHTML(c.comm.card, 'cm')}<span class="radio ${pos === 'hidden' || played ? 'red' : 'green'} at-${pos}" title="${pos === 'hidden' ? 'Dead zone: nobody knows if it is the highest, lowest or only card' : `Their ${pos === 'only' ? 'only' : pos === 'top' ? 'highest' : 'lowest'} card of this color`}"></span>${played ? '<span class="cplayed">Played</span>' : ''}</div>`;
}
// The communication token next to a name: green while they still can, faded red once used, none while it sits on a card.
function radioHTML(s) {
  const m = M(), c = m.crew[s];
  if (c.comm) return '';
  if (m.roles.mute === s) return '';
  if (c.commUsed) return '<span class="radio red used" title="Has communicated"></span>';
  if (!radioUp(m)) return '';
  return '<span class="radio green" title="Can still communicate"></span>';
}
const astroHTML = (s) => (M().commander === s ? ASTRO(spot(s)) : '');
// Trick counts only matter on some missions; there each player gets a counter where their tasks lie.
const COUNT_TRICKS = new Set(['sick', 'one', 'balance', 'balancecmd']);
const wonHTML = () => '';
const trickCountHTML = (s) => {
  if (!COUNT_TRICKS.has(K.MISSIONS[M().mission].special)) return '';
  const n = M().crew[s].won;
  return `<span class="ctricks${n ? '' : ' zero'}" title="Tricks won: ${n}"><b>${n}</b><i>tricks</i></span>`;
};
// Their hand, face down and fanned out on the table.
function fanHTML(s) {
  const n = M().crew[s].n, k = n - 1;
  return `<div class="cbacks" data-n="${n}">${[...Array(n)].map((_, i) => `<i style="left:calc(50% + ${((i - k / 2) * 5 - 11).toFixed(1)}px);transform:rotate(${((i - k / 2) * 6).toFixed(1)}deg)"></i>`).join('')}</div>`;
}
// Did this seat communicate during the check that is open now?
function lastCommIn(s) {
  const log = st.pub.log.filter((e) => e.n <= st.shown);
  for (let i = log.length - 1; i >= 0; i--) { const e = log[i]; if (e.t === 'check') return false; if (e.t === 'comm' && e.seat === s) return true; }
  return false;
}
function bubble(s) {
  const m = M();
  let t = null;
  // Answers stay up while the commander decides, so everyone (the commander most of all) can see them.
  if (['ask', 'choose', 'roles'].includes(m.phase) && m.ask && m.ask.answers[s]) t = { yes: 'Yes', no: 'No', good: 'Feeling good', bad: 'Feeling bad' }[m.ask.answers[s]];
  if (m.phase === 'cask' && m.cdist.answers[s]) t = m.cdist.answers[s] === 'yes' ? 'I want it' : 'Not me';
  if (m.phase === 'play' && m.proposal) t = m.proposal.yes.includes(s) ? (m.proposal.by === s ? 'Distress signal?' : 'Agreed') : null;
  if (m.phase === 'pass' && m.passed.includes(s)) t = 'Card ready';
  if (m.phase === 'play' && m.check && m.check.ok.includes(s) && !lastCommIn(s)) t = 'Good to go';
  return t ? `<span class="cbub">${esc(t)}</span>` : '';
}
function isWaiting(s) { return st.shown === st.pub.seq && K.waitingOn(M()).includes(s); }
// A seat at the table: the name stays upright, while the cards in front of them turn to face the middle.
function seatHTML(s) {
  const c = M().crew[s];
  return `<div class="cseat sp-${spot(s)}${isWaiting(s) ? ' turn' : ''}${isLive(s) ? ' live' : ''}" data-seat="${s}">
    <div class="cwho"><div class="cplate"><b>${esc(seatName(s))}</b></div>
    ${wonHTML(s)}<div class="cbadges">${seatBadges(s)}</div>${bubble(s)}</div>
    ${astroHTML(s)}<div class="cset"><div class="cneb"></div><div class="cfront">${trickCountHTML(s)}${commCardHTML(s)}<div class="ctasks">${c.tasks.filter((t) => !t.done).map((t) => taskHTML(t, 'sm')).join('')}</div></div>${fanHTML(s)}</div>${radioHTML(s)}
  </div>`;
}
// The words over the task cards while they are handed out.
function poolCap() {
  const m = M();
  if (!m.pool.length) return '';
  let t = '';
  if (m.phase === 'draft') {
    if (m.turn !== st.view || !idle()) t = `${esc(seatName(m.turn))} is choosing a task`;
    else if (st.pending) t = 'Press End turn to keep it';
    else if (st.poolSel != null) { const x = m.pool[st.poolSel]; t = `Tap again to take ${x && x.card ? 'the ' + esc(K.cardName(x.card)) : 'it'}`; }
    else t = 'Your pick: tap a task';
  } else if (m.phase === 'ask' || m.phase === 'choose') t = 'Tasks for this mission';
  else if (m.phase === 'cask') t = 'Who takes this task?';
  else if (m.phase === 'tweak') t = 'Task tokens';
  return t ? `<div class="cpoolcap${m.phase === 'draft' && m.turn === st.view ? ' mine' : ''}">${t}</div>` : '';
}
// Stars scattered over the table, each twinkling on its own clock.
let starsHTML = '';
function tableStars() {
  if (starsHTML) return starsHTML;
  let seed = 23;
  const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let i = 0; i < 60; i++) {
    const dur = 9 + r() * 12;
    starsHTML += `<i style="left:${(r() * 100).toFixed(1)}%;top:${(r() * 100).toFixed(1)}%;--s:${(0.8 + r() * 1.2).toFixed(1)}px;--o:${(0.3 + r() * 0.3).toFixed(2)};animation-duration:${dur.toFixed(1)}s;animation-delay:${(-r() * dur).toFixed(1)}s"></i>`;
  }
  return starsHTML;
}
// The last trick lies in a loose pile in the lower left of the table. Each card keeps
// the side of the pile its player sits on, with a little jitter so it looks tossed.
const PILE_DIR = { top: [0, -1], left: [-1, 0], right: [1, 0], me: [0, 1], tl: [-0.75, -0.75], tr: [0.75, -0.75] };
function pileSpot(seat, card) {
  let h = 0; for (const ch of card) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  const [dx, dy] = PILE_DIR[spot(seat)] || [0, 0];
  return { x: dx * 26 + ((h % 5) - 2) * 1.2, y: dy * 22 + (((h >> 3) % 5) - 2) * 1.1, r: ((h % 13) - 6) * 0.9 };
}
function lastTrickHTML() {
  const last = M().history[M().history.length - 1];
  const cards = last ? last.cards.map((x, i) => {
    const p = pileSpot(x.seat, x.card);
    // A big number on each card so the values read at a glance, even where cards overlap.
    return `<div class="clastcard${x.seat === last.winner ? ' won' : ''}" style="transform:translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) rotate(${p.r.toFixed(1)}deg);z-index:${i + 1}">${cardHTML(x.card, 'sm')}</div>`;
  }).join('') : '';
  return `<div class="clast" id="clast" role="button" aria-label="Show the tricks played">${last ? `<span class="clastcap">Last trick · ${esc(seatName(last.winner))}</span>` : ''}${cards}</div>`;
}
// Tap the pile to see every trick of this attempt, oldest at the top and the last one at the bottom.
function showLastTrick() {
  const h = M().history;
  if (!h.length) return;
  const el = document.createElement('div');
  el.className = 'cbrief clastbig';
  el.innerHTML = `<div class="cbbox"><div class="cbkick">Tricks played</div><div class="ctricklist">${h.map((t, k) => `
    <div class="ctrickrow${k === h.length - 1 ? ' last' : ''}"><div class="ctrickhd">Trick ${k + 1}<span>${esc(seatName(t.winner))} won it</span></div>
    <div class="clastrow">${t.cards.map((x) => `<div class="clastone${x.seat === t.winner ? ' won' : ''}">${cardHTML(x.card, 'sm')}<span>${esc(seatName(x.seat))}</span></div>`).join('')}</div></div>`).join('')}</div>
    <button class="cbtn" id="cbgo">Close</button></div>`;
  document.body.appendChild(el);
  const list = el.querySelector('.ctricklist');
  list.scrollTop = list.scrollHeight;
  const close = () => el.remove();
  el.querySelector('#cbgo').onclick = close;
  el.onclick = (ev) => { if (ev.target === el) close(); };
}
// Tap the commander's figurine: it rises off the table, grows, and turns slowly on its stand so you can see it.
const SPIN = { w: 185, h: 260, n: 24 };
function showFigure(img) {
  if (document.querySelector('.cfigview')) return;
  const from = img.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'cfigview';
  el.innerHTML = `<div class="cfigglow"></div><div class="cfig" style="--fw:${SPIN.w}px;--fh:${SPIN.h}px;--fn:${SPIN.n}"></div><div class="cfigname">Commander ${esc(seatName(M().commander))}</div><div class="cfighint">Tap to put it back</div>`;
  document.body.appendChild(el);
  const fig = el.querySelector('.cfig'), to = fig.getBoundingClientRect();
  const sx = from.width / to.width, dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  if (!reduce()) fig.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sx})`, opacity: .6 }, { transform: 'translate(0,-30px) scale(1.08)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.3,.8,.3,1)' });
  img.style.visibility = 'hidden';
  el.onclick = async () => {
    const back = img.getBoundingClientRect(), now = fig.getBoundingClientRect();
    el.classList.add('out');
    if (!reduce()) await fig.animate([{ transform: 'none' }, { transform: `translate(${back.left + back.width / 2 - (now.left + now.width / 2)}px,${back.top + back.height / 2 - (now.top + now.height / 2)}px) scale(${back.width / now.width})`, opacity: .7 }], { duration: 450, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' }).finished.catch(() => {});
    img.style.visibility = ''; el.remove();
  };
}
function renderTable() {
  const m = M(), el = document.getElementById('ctable');
  if (!el) return;
  const others = [...Array(N()).keys()].filter((s) => s !== st.view);
  let center = '';
  const slots = [...Array(N()).keys()].map((s) => `<div class="cslot sl-${spot(s)}" data-slot="${s}"></div>`).join('');
  if (['play', 'over', 'pass'].includes(m.phase)) {
    center = slots + m.trick.map((x, i) => `<div class="cslotcard sl-${spot(x.seat)}" style="z-index:${i + 1}">${cardHTML(x.card, 'tr')}</div>`).join('');
    // Your turn to play: your empty spot in the middle glows, showing where your card will go.
    if (m.phase === 'play' && m.turn === st.view && idle() && !st.pending && !m.proposal && st.mode !== 'comm') center += '<div class="cslot sl-me cmyslot"></div>';
    if (st.pending?.t === 'play') center += `<div class="cslotcard sl-me pending" style="z-index:9">${cardHTML(st.pending.card, 'tr')}</div>`;
    if (m.check) {
      // The note in the middle says who called it and who the crew is still waiting on.
      const wt = [...Array(N()).keys()].filter((x) => !m.check.ok.includes(x)), sub = wt.includes(st.view) ? `Called by ${esc(m.check.by === st.view && mySeats().length === 1 ? 'you' : seatName(m.check.by))}` : `Waiting for ${wt.map((s) => esc(seatName(s))).join(' and ')}`;
      center += `<div class="cnote ccheckon">Comm check<small>${sub}</small></div>`;
    }
    else if (m.phase === 'play' && !m.trick.length && m.history.length) center += `<div class="cnote">Trick ${m.trickNo + 1} of ${m.totalTricks}</div>`;
    else if (m.phase === 'play' && !m.trick.length && !m.history.length) center += `<div class="cnote">${esc(seatName(m.turn))} leads the first trick</div>`;
  } else {
    // Before play: the task cards wait in the middle.
    const pick = st.mode === 'tweak' ? st.picks : m.phase === 'draft' && st.poolSel != null ? [st.poolSel] : [];
    center = slots + `<div class="cpool${m.phase === 'draft' && m.turn === st.view && idle() && !st.pending ? ' go' : ''}">${poolCap()}${m.pool.map((t, i) => taskHTML(t, `${st.pending?.t === 'take' && st.pending.i === i ? 'gone ' : ''}${pick.includes(i) ? 'picked' : ''}${m.phase === 'cask' && i === 0 ? ' up' : ''}${t.card && st.stage?.t === 'take' && st.stage.card === t.card ? ' staged' : ''}${t.card && st.pretake === t.card ? ' queued' : ''}`, i)).join('')}</div>`;
    if (!m.pool.length && m.phase === 'ask') center += `<div class="cnote">${esc(seatName(m.commander))} is asking the crew</div>`;
  }
  el.className = `ctable n${N()}`;
  // The table itself is drawn once so its stars keep twinkling through every redraw.
  let ring = el.querySelector('.cring');
  if (!ring) { el.innerHTML = `<div class="cring"><div class="cstars">${tableStars()}</div></div>`; ring = el.firstChild; }
  [...el.children].forEach((x) => x !== ring && x.remove());
  ring.insertAdjacentHTML('afterend', `${others.map(seatHTML).join('')}<div class="ccenter" id="ccenter">${center}</div>${lastTrickHTML()}<div class="cme" id="cme"></div>`);
  renderMe();
  el.querySelectorAll('[data-pi]').forEach((t) => (t.onclick = () => tapPool(+t.dataset.pi)));
  const pile = document.getElementById('clast'); if (pile) pile.onclick = showLastTrick;
  document.querySelectorAll('#ctable .castro').forEach((img) => (img.onclick = () => showFigure(img)));
}
function toggleTalk() { st.mode = st.mode === 'comm' ? null : 'comm'; st.sel = null; renderMe(); renderPanel(); renderHand(); }
function renderMe() {
  const s = st.view, c = M().crew[s], el = document.getElementById('cme');
  if (!el) return;
  el.className = `cme${isWaiting(s) ? ' turn' : ''}`;
  // Your own seat sits at the bottom of the table; your hand is below it.
  const extra = st.pending?.t === 'take' && M().pool[st.pending.i] ? taskHTML(M().pool[st.pending.i], 'sm pending') : '';
  const canTalk = idle() && !st.pending && K.canComm(M(), s);
  // No name plate here: just your token, the commander's astronaut, a communicated card and your tasks.
  const idleTok = !canTalk && /radio green/.test(radioHTML(s));
  const tok = idleTok ? `<button class="radio green${st.mode === 'precomm' ? ' on' : ''}${st.precomm ? ' queued' : ''}" id="cnotalk" aria-label="Communicate a card when you can"></button>` : canTalk ? `<button class="radio green tap${st.mode === 'comm' ? ' on' : ''}" id="ctalk" aria-label="${st.mode === 'comm' ? 'Cancel communicating' : 'Communicate a card'}"></button>` : radioHTML(s);
  const who = [wonHTML(s), seatBadges(s) ? `<div class="cbadges">${seatBadges(s)}</div>` : ''].join('');
  el.innerHTML = `${astroHTML(s)}${tok}<div class="cfront">${trickCountHTML(s)}${commCardHTML(s)}<div class="ctasks">${c.tasks.filter((t) => !t.done).map((t) => taskHTML(t, 'sm')).join('')}${extra}</div></div>
    <div class="cwho">${who}${bubble(s)}</div>`;
  el.querySelector('#ctalk')?.addEventListener('click', toggleTalk);
  const fig = el.querySelector('.castro'); if (fig) fig.onclick = () => showFigure(fig);
  el.querySelector('#cnotalk')?.addEventListener('click', () => {
    const m = M();
    if (canPreComm(m)) { st.mode = st.mode === 'precomm' ? null : 'precomm'; st.sel = null; st.stage = null; renderMe(); renderPanel(); renderHand(); return; }
    C.toast(m.phase === 'play' && m.trick.length ? "Can't communicate now: a trick is under way" : m.phase !== 'play' ? "Can't communicate until play starts" : "Can't communicate now");
  });
}

function statusLine() {
  const m = M(), w = K.waitingOn(m), me = st.view;
  if (st.pub.seq - st.shown > 6) return 'Catching up…';
  const who = (s) => (s === me && mySeats().length === 1 ? 'You' : seatName(s));
  switch (m.phase) {
    case 'ask': return w.includes(me) ? `${esc(seatName(m.commander))} asks the crew` : `Waiting for ${w.map((s) => esc(seatName(s))).join(' and ')} to answer`;
    case 'choose': return `${esc(who(m.commander))} ${(m.commander === me && mySeats().length === 1) ? 'pick' : 'is picking'} a crew member`;
    case 'roles': return `${esc(who(m.commander))} ${(m.commander === me && mySeats().length === 1) ? 'hand' : 'is handing'} out the roles`;
    case 'tweak': return `${esc(who(m.commander))} may change the task tokens`;
    case 'draft': return m.turn === me ? 'Your pick' : `${esc(seatName(m.turn))} is taking a task`;
    case 'cask': return !K.cdistReady(m) ? 'Who wants this task?' : `${esc(who(m.commander))} ${(m.commander === me && mySeats().length === 1) ? 'hand' : 'is handing'} it out`;
    case 'pass': return 'Distress signal: everyone passes one card';
    case 'play':
      if (m.proposal) return `${esc(seatName(m.proposal.by))} wants to send a distress signal`;
      if (m.check) return 'Comm check';
      return m.turn === me ? (m.trick.length ? 'Your turn' : 'Your lead') : `${esc(seatName(m.turn))} to play`;
    case 'over': return m.result.win ? 'Mission complete!' : 'Mission failed';
  }
  return '';
}

// ---------------------------------------------------------------- your panel
// Yes / no style answers: tap one to pick it, then End turn sends it (tap the other to change your mind).
const answerRow = (kind, opts) => {
  const p = st.pending && (st.pending.t === (kind === 'ans' ? 'answer' : 'cans')) ? st.pending.ans : null;
  return `<div class="crow2">${opts.map(([v, l]) => `<button class="cbtn ${p === v ? 'picked' : 'ghost'}" data-${kind}="${v}">${l}</button>`).join('')}</div>${p ? '<div class="crow2 cend"><button class="cbtn" id="endturn">End turn</button></div>' : ''}`;
};
const confirmHTML = (go) => `<div class="crow2"><button class="cbtn" id="endturn">${go === 'Communicate' ? 'Communicate' : 'End turn'}</button><button class="cbtn ghost" id="undo">Take back</button></div>`;
function renderPanel() {
  const el = document.getElementById('cpanel');
  if (!el) return;
  const m = M(), me = st.view, w = K.waitingOn(m), commander = m.commander === me;
  let h = '';
  if (!idle()) { el.innerHTML = st.sending ? '<div class="cpin"><div class="cwait">Sending…</div></div>' : ''; return; }
  // A premove set up and waiting for its Confirm comes first; queued ones show as a strip.
  if (st.stage) {
    const sg = st.stage, nm = esc(K.cardName(sg.card));
    const q = sg.t === 'play' ? `Play the <b>${nm}</b> on your turn?` : sg.t === 'take' ? `Take the <b>${nm}</b> task on your turn?` : `Communicate the <b>${nm}</b> as soon as you can?`;
    el.innerHTML = `<div class="cpin"><div class="crow2 cpre cstage"><span>${q}</span><button class="cbtn sm" id="cstageok">Confirm</button><button class="cbtn ghost sm" id="cstagex">Cancel</button></div></div>`;
    el.querySelector('#cstageok').onclick = () => { const key = sg.t === 'play' ? 'premove' : sg.t === 'take' ? 'pretake' : 'precomm'; st[key] = sg.card; st.stage = null; renderAll(); syncPre(key, sg.card); };
    el.querySelector('#cstagex').onclick = () => { st.stage = null; renderAll(); };
    return;
  }
  const seatBtns = (ok, data) => `<div class="cchips">${[...Array(N()).keys()].filter(ok).map((s) => `<button class="cchip" data-${data}="${s}">${esc(seatName(s))}${s === me && mySeats().length === 1 ? ' (you)' : ''}</button>`).join('')}</div>`;
  switch (m.phase) {
    case 'ask':
      if (w.includes(me)) h = m.ask.kind === 'well'
        ? `<p>${esc(seatName(m.commander))} asks: how are you feeling?</p>${answerRow('ans', [['good', 'Good'], ['bad', 'Bad']])}`
        : `<p>${esc(seatName(m.commander))} asks: are you up for ${m.pool.length ? 'all of these tasks' : 'this'}?</p>${answerRow('ans', [['yes', 'Yes'], ['no', 'No']])}`;
      break;
    case 'choose':
      if (commander) {
        const sp = K.MISSIONS[m.mission].special;
        const q = { sick: 'Who is sick? They must not win a single trick.', decision: 'Who takes on every task?', one: 'Who must win exactly one trick?', firstlast: 'Who must win the first and the last trick?', mute: 'Who must not communicate this mission?' }[sp];
        h = `<p>${q}</p>${seatBtns((s) => sp === 'mute' || s !== m.commander, 'choose')}`;
      }
      break;
    case 'roles':
      if (commander) h = `<p>${st.picks.length ? `Now: who wins only the last trick?` : 'Who wins only the first four tricks?'}</p>${seatBtns((s) => !st.picks.includes(s), 'role')}`;
      break;
    case 'tweak':
      if (commander) {
        const sp = K.MISSIONS[m.mission].special;
        st.mode = 'tweak';
        h = `<p>${sp === 'swaptokens' ? 'You may swap two task tokens: tap two tasks with tokens.' : 'You may move one task token: tap a task with a token, then one without.'}</p><div class="crow2"><button class="cbtn" id="tweakok" ${st.picks.length === 2 ? '' : 'disabled'}>${sp === 'swaptokens' ? 'Swap them' : 'Move it'}</button><button class="cbtn ghost" id="tweakskip">Leave them</button></div>`;
      }
      break;
    case 'draft': if (st.pending && m.turn === me) { const x = m.pool[st.pending.i]; h = confirmHTML(`Take ${x && x.card ? 'the ' + esc(K.cardName(x.card)) : 'this task'}?`); } break;
    case 'cask':
      if (!K.cdistReady(m) && w.includes(me)) h = `<p>Do you want this task?</p>${answerRow('cans', [['yes', 'Yes'], ['no', 'No']])}`;
      else if (K.cdistReady(m) && commander) h = `<p>Who gets this task?</p>${seatBtns((s) => K.canAssign(m, s), 'assign')}`;
      break;
    case 'pass':
      if (w.includes(me)) h = `<p>Pass one card ${m.passDir > 0 ? 'to the left' : 'to the right'} (not a rocket). Tap it twice.</p>`;
      break;
    case 'play': {
      if (m.proposal) {
        if (!m.proposal.yes.includes(me)) h = `<p>${esc(seatName(m.proposal.by))} wants to send a distress signal: everyone passes one card ${m.proposal.dir > 0 ? 'to the left' : 'to the right'}${m.distress ? '' : ', and this mission counts one extra attempt'}.</p><div class="crow2"><button class="cbtn" data-vote="1">Agree</button><button class="cbtn ghost" data-vote="0">No thanks</button></div>`;
        else h = '<p>Waiting for the rest of the crew to agree.</p>';
        break;
      }
      const tools = [];
      if (st.mode === 'precomm') h = `<p class="ctalkcap">Communicate a card as soon as you can</p>`;
      else if (st.mode === 'comm') h = `<p class="ctalkcap">Communicate a card</p>${K.MISSIONS[m.mission].dead ? '<p>Dead zone: the crew will not see whether it is your highest, lowest or only card.</p>' : ''}`;
      else if (st.mode === 'sos') h = `<p>Send a distress signal? Everyone passes one card the same way.${m.distress ? '' : ' It adds one attempt to this mission.'}</p><div class="crow2"><button class="cbtn" data-sos="1">Pass left</button><button class="cbtn" data-sos="-1">Pass right</button></div>`;
      else if (st.pending?.t === 'comm') h = confirmHTML('Communicate');
      else if ((st.premove && m.turn !== me) || st.precomm) h = queuedHTML();
      else if (m.turn === me && st.pending) { h = confirmHTML(`Play the ${esc(K.cardName(st.pending.card))}?`); tools.length = 0; }
      // A check: tap your token to communicate, or say you are good to go. No box, so your token stays in reach.
      if (!h && m.check && !m.check.ok.includes(me)) h = '<div class="crow2"><button class="cbtn" id="cready">Good to go</button></div>';
      if (!h && K.canCheck(m, me)) h = '<div class="crow2"><button class="cbtn ghost sm" id="ccheck">Comm check</button></div>';
      if (tools.length) h += `<div class="ctools">${tools.join('')}</div>`;
      break;
    }
    case 'over': {
      const win = m.result.win, crew = !!st.row.crew_id;
      h = `<div class="cres ${win ? 'win' : 'lose'}"><b>${win ? 'Mission complete!' : 'Mission failed'}</b><p>${esc(m.result.reason)}</p></div><div class="crow2">`
        + (win ? (m.mission < K.LAST_MISSION ? `<button class="cbtn" data-again="${m.mission + 1}">Next mission</button>` : '') + `<button class="cbtn ghost" data-again="${m.mission}">Play it again</button>` : `<button class="cbtn" data-again="${m.mission}">Try again</button>`)
        + `<button class="cbtn ghost" id="pickmis">${crew ? 'Another mission' : 'Pick a mission'}</button></div>`;
      break;
    }
  }
  if (!h && (st.pretake || st.precomm) && m.phase !== 'over') h = queuedHTML();
  if (!h && st.mode === 'precomm') h = `<p class="ctalkcap">Communicate a card as soon as you can</p>`;
  // The result floats over the table instead of pushing it smaller.
  // Everything here floats over a fixed strip, so nothing that pops up can resize the table.
  el.innerHTML = !h ? '' : m.phase === 'over' ? `<div class="cresult">${h}</div>` : `<div class="cpin${/<p|cchips|<dl/.test(h) ? ' cbox' : ''}">${h}</div>`;
  const on = (sel, fn) => el.querySelectorAll(sel).forEach((b) => (b.onclick = () => fn(b)));
  on('[data-ans]', (b) => { st.pending = { t: 'answer', ans: b.dataset.ans }; renderPanel(); });
  on('[data-choose]', (b) => send({ t: 'choose', target: +b.dataset.choose }));
  on('[data-role]', (b) => { st.picks.push(+b.dataset.role); if (st.picks.length === 2) { const [four, last] = st.picks; st.picks = []; send({ t: 'roles', four, last }); } else renderPanel(); });
  on('[data-cans]', (b) => { st.pending = { t: 'cans', ans: b.dataset.cans }; renderPanel(); });
  on('[data-assign]', (b) => send({ t: 'assign', target: +b.dataset.assign }));
  on('[data-vote]', (b) => send({ t: 'vote', yes: b.dataset.vote === '1' }));
  on('[data-sos]', (b) => { st.mode = null; send({ t: 'distress', dir: +b.dataset.sos }); });
  on('[data-again]', (b) => send({ t: 'again', mission: +b.dataset.again }));
  on('#endturn', endTurn);
  on('#ccheck', () => send({ t: 'check' }));
  on('#cready', () => send({ t: 'ready' }));
  on('[data-unq]', (b) => { st[b.dataset.unq] = null; renderAll(); syncPre(b.dataset.unq, null); });
  on('#undo', takeBack);
  on('#sosbtn', () => { st.mode = st.mode === 'sos' ? null : 'sos'; renderPanel(); });
  on('#tweakok', () => { const [a, b] = st.picks; st.picks = []; st.mode = null; send(K.MISSIONS[m.mission].special === 'swaptokens' ? { t: 'tweak', swap: [a, b] } : { t: 'tweak', move: [a, b] }); });
  on('#tweakskip', () => { st.picks = []; st.mode = null; send({ t: 'tweak', skip: true }); });
  on('#pickmis', pickMission);
}
// Premoves are kept on the server, which plays them the moment they can go, app open or not.
const PRE_KIND = { premove: 'play', pretake: 'take', precomm: 'comm' };
async function syncPre(key, card) {
  try { await call('premove', { gameId: st.id, seat: st.view, kind: PRE_KIND[key], card: card || null }); }
  catch (e) { if (st) { C.toast(e.message || 'Could not save that premove.'); st[key] = null; renderAll(); } }
}
// Everything queued to happen by itself, each with its own Cancel.
function queuedHTML() {
  const rows = [];
  if (st.precomm) rows.push(['precomm', 'Communicates as soon as it can', st.precomm]);
  if (st.pretake) rows.push(['pretake', 'Takes on your turn', st.pretake]);
  if (st.premove) rows.push(['premove', 'Plays on your turn', st.premove]);
  return rows.map(([k, label, c]) => `<div class="crow2 cpre"><span>${label}: <b>${esc(K.cardName(c))}</b></span><button class="cbtn ghost sm" data-unq="${k}">Cancel</button></div>`).join('');
}
// A communication can be queued when your token is unused but you can't communicate this moment.
const canPreComm = (m) => mySeats().length === 1 && !['over', 'pass'].includes(m.phase) && !m.crew[st.view].commUsed && m.roles.mute !== st.view && !K.canComm(m, st.view) && !m.result;
function tapPool(i) {
  const m = M();
  if (!idle()) return;
  // A task premove: while someone else is picking, tap a task twice, then Confirm, to take it on your turn.
  if (m.phase === 'draft' && m.turn !== st.view && mySeats().length === 1 && m.pool[i]?.card) {
    const c = m.pool[i].card;
    if (st.pretake === c) { st.pretake = null; st.poolSel = null; syncPre('pretake', null); }
    else if (st.poolSel === i) { st.poolSel = null; st.stage = { t: 'take', card: c }; }
    else { st.poolSel = i; st.stage = null; }
    renderTable(); renderPanel(); return;
  }
  if (m.phase === 'draft' && m.turn === st.view) {
    if (st.pending) return;
    if (st.poolSel === i) {
      const from = rectOf(document.querySelector(`.cpool [data-pi="${i}"]`));
      st.poolSel = null; st.pending = { t: 'take', i }; renderAll();
      const el = document.querySelector('#cme .ctask.pending'), to = rectOf(el);
      if (from && to) { el.style.visibility = 'hidden'; fly(taskHTML(M().pool[i]), from, to, { ms: 380 }).then((f) => { done(f); el.style.visibility = ''; }); }
      return;
    }
    st.poolSel = i; renderTable(); renderPanel(); return;
  }
  if (m.phase === 'tweak' && m.commander === st.view) {
    const sp = K.MISSIONS[m.mission].special, t = m.pool[i];
    const p = st.picks;
    if (p.includes(i)) st.picks = p.filter((x) => x !== i);
    else if (sp === 'swaptokens' && t.token && p.length < 2) p.push(i);
    else if (sp === 'movetoken' && !p.length && t.token) p.push(i);
    else if (sp === 'movetoken' && p.length === 1 && !t.token) p.push(i);
    renderTable(); renderPanel();
  }
}
async function pickMission() {
  const crew = st.row.crew_id, game = st;
  if (crew && !st.crewReached) {
    const { data } = await C.sb.from('crew_crews').select('progress').eq('id', crew).single();
    if (st !== game) return;
    if (!data) return C.toast('Could not load your crew. Try again.');
    st.crewReached = data.progress.reached; st.crewLog = data.progress.log;
  }
  let n = M().mission;
  C.openSheet('<div class="cpick"><h3>Pick a mission</h3><div id="mpick"></div><div class="mgo"><button class="cbtn" id="mgo"></button></div></div>', (s) => {
    const go = s.querySelector('#mgo');
    const name = () => (go.textContent = `Play mission ${n}`);
    missionPicker(s.querySelector('#mpick'), { sel: n, reached: crew ? st.crewReached : K.LAST_MISSION, log: st.crewLog || {}, onPick: (x) => { n = x; name(); } });
    name();
    go.onclick = () => { C.closeSheet(); send({ t: 'again', mission: n }); };
  });
}
// The mission briefing: shown at the start of every attempt, and closed only with its button.
function briefing(force) {
  if (!st) return;
  const m = M(), key = `crew-brief-${st.id}-${m.mission}-${m.attempt}`;
  if (!force) { if (m.phase === 'over' || m.phase === 'none' || document.querySelector('.cbrief')) return; try { if (localStorage.getItem(key)) return; } catch {} }
  const el = document.createElement('div');
  el.className = 'cbrief';
  el.innerHTML = `<div class="cbbox" role="dialog" aria-modal="true"><div class="cbkick">${m.attempt > 1 ? `Attempt ${m.attempt}` : 'New mission'}</div><div class="mbrief">${missionBrief(m.mission)}</div>
    <details class="cbhow"><summary>How a trick works</summary><ul><li>Follow the color that was led if you can. Otherwise play anything.</li><li>The highest card of the led color wins, unless a rocket was played: the highest rocket always wins.</li><li>Win a trick holding your task card to complete that task. If anyone else wins it, the mission fails.</li><li>Once per attempt you may communicate one color card before a trick: your highest, lowest or only card of that color.</li></ul></details>
    <button class="cbtn" id="cbgo">${force ? 'Close' : 'Start the mission'}</button></div>`;
  document.body.appendChild(el);
  el.querySelector('.cbbox').animate([{ transform: 'translateY(40px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'ease-out' });
  el.querySelector('#cbgo').onclick = () => { try { localStorage.setItem(key, '1'); } catch {} el.remove(); };
}
function missionSheet() { briefing(true); }
// ---------------------------------------------------------------- your hand
function renderHand() {
  const el = document.getElementById('chand');
  if (!el) return;
  const m = M(), me = st.view, hand = handAt(me).filter((c) => !(st.pending?.t === 'play' && st.pending.card === c));
  let ok = new Set();
  const live = idle();
  if (live && m.phase === 'play' && !m.proposal) {
    if (st.mode === 'comm' || st.mode === 'precomm') ok = new Set(hand.filter((c) => K.commPos(hand, c)));
    else if (m.turn === me) ok = new Set(K.legal(m, hand));
    // Already played to this trick: the queued card is for the next one, whose lead nobody knows yet,
    // so any card can be queued. It plays on your turn only if it is still allowed then.
    else if (canPremove(m)) ok = new Set(m.trick.some((x) => x.seat === me) ? hand : K.legal(m, hand));
  } else if (live && m.phase === 'pass' && !m.passed.includes(me)) ok = new Set(hand.filter((c) => !K.isRocket(c)));
  else if (live && st.mode === 'precomm') ok = new Set(hand.filter((c) => K.commPos(hand, c)));
  const choosing = ok.size > 0;
  // A soft glow behind your hand when it is up to you to play from it.
  el.classList.toggle('go', choosing && !st.pending && m.turn === me);
  const commCard = m.crew[me].comm && !m.crew[me].comm.played ? m.crew[me].comm.card : null;
  // Overlap the cards so the whole hand fits the width.
  const w = Math.min(560, el.clientWidth || 360), cw = 58, gap = hand.length > 1 ? Math.min(cw + 4, (w - cw - 8) / (hand.length - 1)) : 0;
  el.innerHTML = `<div class="chandrow" style="width:${cw + gap * Math.max(0, hand.length - 1)}px">${hand.map((c, i) => {
    const pre = m.turn !== me && !st.mode;
    const staged = st.stage && st.stage.t !== 'take' && st.stage.card === c;
    const cls = [choosing && !pre ? (ok.has(c) ? 'can' : 'dim') : '', st.sel === c ? 'sel' : '', commCard === c ? 'shown' : '', st.premove === c ? 'queued' : '', st.precomm === c ? 'cqueued' : '', staged ? 'staged' : '', st.newCard === c ? 'fresh' : ''].join(' ');
    return `<button class="hslot ${cls}" data-c="${c}" style="left:${i * gap}px;z-index:${i + 1}">${cardHTML(c)}</button>`;
  }).join('')}</div>`;
  el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => tapCard(b.dataset.c, ok)));
}
// A premove: while a teammate is still to play, pick the card you will play when your turn comes.
// It goes out by itself on your turn, if it is still allowed then.
const canPremove = (m) => m.phase === 'play' && !m.proposal && m.turn !== st.view && mySeats().length === 1;
function tapCard(c, ok) {
  if (!ok.has(c) || !idle() || st.pending) return;
  const m0 = M();
  // Premoves: tap once to raise the card, again to set it up, then Confirm in the panel.
  if (st.mode === 'precomm') {
    if (st.sel !== c) { st.sel = c; renderHand(); return; }
    st.sel = null; st.mode = null; st.stage = { t: 'comm', card: c }; renderMe(); renderHand(); renderPanel(); return;
  }
  if (!st.mode && m0.phase === 'play' && m0.turn !== st.view) {
    if (st.premove === c) { st.premove = null; st.sel = null; renderHand(); renderPanel(); syncPre('premove', null); return; }
    if (st.sel !== c) { st.sel = c; st.stage = null; renderHand(); renderPanel(); return; }
    st.sel = null; st.stage = { t: 'play', card: c }; renderHand(); renderPanel(); return;
  }
  if (st.sel !== c) { st.sel = c; renderHand(); return; }
  st.sel = null;
  const m = M();
  if (m.phase === 'pass') return send({ t: 'pass', card: c });
  // Communicating also waits for a confirm: the card is laid out with its token first.
  if (st.mode === 'comm') { st.mode = null; st.sel = null; st.pending = { t: 'comm', card: c }; renderAll(); return; }
  // The card goes to the middle, but the turn only ends when they press End turn.
  const from = handCardRect(c);
  st.pending = { t: 'play', card: c };
  renderAll();
  const to = rectOf(document.querySelector('.cslotcard.pending'));
  if (from && to) { const el = document.querySelector('.cslotcard.pending'); el.style.visibility = 'hidden'; fly(cardHTML(c, 'tr'), from, to, { ms: 380 }).then((f) => { done(f); el.style.visibility = ''; }); }
}
// End turn sends the move they set up; Take back puts it back.
function endTurn() { const p = st.pending; if (!p || !idle()) return; if (p.t === 'comm') { st.pending = null; return send({ t: 'comm', card: p.card }); } if (p.t === 'answer' || p.t === 'cans') { st.pending = null; return send({ t: p.t, ans: p.ans }); } send(p.t === 'play' ? { t: 'play', card: p.card } : { t: 'take', i: p.i }); }
function takeBack() {
  const p = st.pending; if (!p) return;
  if (p.t === 'comm') { st.pending = null; renderAll(); return; }
  const from = rectOf(document.querySelector(p.t === 'play' ? '.cslotcard.pending' : '#cme .ctask.pending'));
  st.pending = null; if (p.t === 'take') st.poolSel = p.i;
  renderAll();
  const to = p.t === 'play' ? handCardRect(p.card) : rectOf(document.querySelector(`.cpool [data-pi="${p.i}"]`));
  const el = p.t === 'play' ? document.querySelector(`#chand [data-c="${p.card}"]`) : document.querySelector(`.cpool [data-pi="${p.i}"]`);
  if (from && to && el) { el.style.visibility = 'hidden'; fly(p.t === 'play' ? cardHTML(p.card, 'tr') : taskHTML(M().pool[p.i]), from, to, { ms: 320 }).then((f) => { done(f); el.style.visibility = ''; }); }
}
// A tap anywhere else puts a raised card back down.
document.addEventListener('click', (ev) => {
  if (!st) return;
  // While choosing a card to communicate, a tap anywhere but your hand or token cancels it.
  if ((st.mode === 'comm' || st.mode === 'precomm') && !ev.target.closest('.hslot, #ctalk, #cnotalk')) { st.mode = null; st.sel = null; renderMe(); renderPanel(); renderHand(); return; }
  if (st.sel == null || ev.target.closest('.hslot')) return;
  st.sel = null; renderHand();
});

async function send(cmd) {
  if (!st || st.sending) return;
  if (cmd.t === 'play' && cmd.card === st.newCard) st.newCard = null;
  st.sending = true; renderPanel();
  try {
    const r = await call('act', { gameId: st.id, seat: st.view, cmd });
    if (!st) return;
    if (r && r.pub) {
      // The server sends the new table back, so no second round trip is needed.
      st.sending = false;
      if (r.version > st.row.version) { st.row = { ...st.row, pub: r.pub, version: r.version }; st.pub = r.pub; }
      for (const [s, cards] of Object.entries(r.hands || {})) setHand(s, cards);
      for (const e of st.pub.log) if (e.n > (st.handsN ?? 0) && e.t === 'play' && !(e.seat in (r.hands || {})) && st.hands[e.seat]) st.hands[e.seat] = st.hands[e.seat].filter((x) => x !== e.card);
      if (!st.pub.log.length || st.pub.log[0].n > (st.handsN ?? 0) + 1 || st.pub.log.some((e) => e.n > (st.handsN ?? 0) && ['deal', 'swap', 'passed', 'distress'].includes(e.t))) await loadHands(); else st.handsN = st.pub.seq;
      play();
      return;
    }
    const { data } = await C.sb.from('crew_games').select('*').eq('id', st.id).single();
    await loadHands();
    if (!st) return;
    st.sending = false;
    if (data && data.version > st.row.version) { st.row = data; st.pub = data.pub; }
    play();
  } catch (e) {
    if (!st) return;
    st.sending = false;
    C.toast(e.message);
    renderAll();
  }
}

// ================================================================ playing the log forward
async function play() {
  if (!st || st.busy) return;
  if (st.shown >= st.pub.seq) { finish(); return; }
  st.busy = true;
  const id = st.id;
  // A new attempt started since: jump to just before its deal.
  const ld = lastDealN();
  if (st.shown < ld - 1) { st.shown = ld - 1; st.model = K.modelAt(st.pub, st.shown); }
  renderAll();
  while (st && st.id === id && !st.dead && st.shown < st.pub.seq) {
    const e = st.pub.log.find((x) => x.n === st.shown + 1);
    if (!e) { st.shown = st.pub.seq; st.model = K.modelAt(st.pub, st.shown); break; }
    if (reduce()) { K.applyEvent(st.model, e); st.shown = e.n; continue; }
    try { await animate(e); } catch (err) { console.error(err); K.applyEvent(st.model, e); }
    if (!st || st.dead) return;
    st.shown = e.n;
  }
  if (!st || st.id !== id) return;
  st.busy = false;
  finish();
}
function finish() {
  if (!st) return;
  try { localStorage.setItem('crew-seen-' + st.id, String(st.shown)); } catch {}
  const v = pickView();
  if (v !== st.view) { st.view = v; st.sel = null; st.mode = null; }
  if (M().phase !== 'tweak' && M().phase !== 'roles') st.picks = [];
  if (st.mode && M().phase !== 'play') st.mode = null;
  if (M().phase !== 'draft') st.poolSel = null;
  if (st.pending) {
    const p = st.pending, m = M();
    const ok = p.t === 'comm' ? m.phase === 'play' && K.canComm(m, st.view) : p.t === 'answer' ? m.phase === 'ask' && K.waitingOn(m).includes(st.view) : p.t === 'cans' ? m.phase === 'cask' && K.waitingOn(m).includes(st.view) : m.turn === st.view && (p.t === 'play' ? m.phase === 'play' : m.phase === 'draft');
    if (!ok) st.pending = null;
  }
  {
    const m = M(), me = st.view, hand = handAt(me);
    // A set-up premove that no longer makes sense is dropped.
    const sg = st.stage;
    if (sg && (sg.t === 'play' ? m.phase !== 'play' || m.turn === me || !hand.includes(sg.card) : sg.t === 'take' ? m.phase !== 'draft' || m.turn === me || !m.pool.some((t) => t.card === sg.card) : m.crew[me].commUsed || K.canComm(m, me))) st.stage = null;
    if (st.mode === 'precomm' && !canPreComm(m)) st.mode = null;
    // A queued communication goes out the moment communicating opens, before anything else.
    if (st.precomm) {
      if (m.crew[me].commUsed || m.roles.mute === me || m.phase === 'over') st.precomm = null;
      else if (K.canComm(m, me) && !st.pending) {
        const c = st.precomm; st.precomm = null;
        if (hand.includes(c) && K.commPos(hand, c)) { renderAll(); send({ t: 'comm', card: c }); return; }
        C.toast('Queued communication cancelled: that card can no longer be communicated.');
      }
    }
    // A queued task is taken as soon as it is your turn to pick, if it is still there.
    // (The server does this itself; this is only for when it did not have the premove.)
    if (st.pretake) {
      if (m.phase !== 'draft' || !m.pool.some((t) => t.card === st.pretake)) st.pretake = null;
      else if (m.turn === me && !st.pending) {
        const c = st.pretake, i = m.pool.findIndex((t) => t.card === c); st.pretake = null;
        if (i >= 0) { renderAll(); send({ t: 'take', i }); return; }
        C.toast('Premove cancelled: someone else took that task.');
      }
    }
  }
  // A premove goes out as soon as it is your turn, if the card is still allowed.
  if (st.premove) {
    const m = M();
    if (m.phase !== 'play' || !handAt(st.view).includes(st.premove)) st.premove = null;
    else if (m.turn === st.view && !m.proposal && !st.pending) {
      const c = st.premove; st.premove = null;
      if (K.legal(m, handAt(st.view)).includes(c)) { renderAll(); send({ t: 'play', card: c }); return; }
      C.toast(`Premove cancelled: you have to follow ${K.SUIT[K.suitOf(m.trick[0].card)].name}.`);
    }
  }
  renderAll();
  if (!st.busy) briefing();
}

// Mission 12: each crew member takes a random card from the one on their right. Show this player,
// face up, the card that left their hand and the one that arrived; the new card is marked in the hand.
async function swapReveal() {
  const me = st.view, d = st.delta?.[me];
  st.delta = null;
  if (!d || st.skip) return;
  const left = (me + 1) % N(), right = (me - 1 + N()) % N();
  st.newCard = d.got[0];
  renderHand();
  await new Promise((res) => {
    const ov = document.createElement('div');
    ov.className = 'cswap';
    ov.innerHTML = `<div class="cswapbox"><h3>Card swap</h3><div class="cswaprow">
      <div class="cswapside lost"><div class="cswaplbl">You gave ${esc(seatName(left))}</div>${cardHTML(d.lost[0])}</div>
      <div class="cswaparrow" aria-hidden="true"><svg viewBox="0 0 40 24" width="40" height="24"><path d="M4 8h28l-6-6M36 16H8l6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <div class="cswapside got"><div class="cswaplbl">You took from ${esc(seatName(right))}</div>${cardHTML(d.got[0])}</div></div>
      <button class="cbtn" id="cswapok">Got it</button></div>`;
    document.body.appendChild(ov);
    const close = () => { ov.classList.add('out'); setTimeout(() => { ov.remove(); res(); }, 220); };
    ov.querySelector('#cswapok').onclick = close;
    ov.onclick = (ev) => { if (ev.target === ov) close(); };
  });
}

// ---------------------------------------------------------------- animations
const rectOf = (el) => (el ? el.getBoundingClientRect() : null);
const seatEl = (s) => (s === st.view ? document.getElementById('cme') : document.querySelector(`.cseat[data-seat="${s}"]`));
const backsRect = (s) => rectOf(s === st.view ? document.querySelector('#chand .chandrow') || document.getElementById('cme') : document.querySelector(`.cseat[data-seat="${s}"] .cbacks`));
const slotRect = (s) => rectOf(document.querySelector(`.cslot[data-slot="${s}"]`));
const handCardRect = (c) => rectOf(document.querySelector(`#chand [data-c="${c}"] .ccard`));
// Fly a copy of some markup from one place to another on screen.
async function fly(html, from, to, { ms = 520, rot = 0, flip = false, easing = 'cubic-bezier(.3,.7,.3,1)', fade = false } = {}) {
  if (!from || !to) return;
  const f = document.createElement('div');
  f.className = 'cfly';
  f.innerHTML = html;
  f.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${to.height}px`;
  document.body.appendChild(f);
  const sx = from.width / to.width, sy = from.height / to.height;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const frames = [
    { transform: `translate(${dx}px,${dy}px) scale(${sx},${sy}) rotate(${rot}deg)${flip ? ' rotateY(180deg)' : ''}`, opacity: 1 },
    { transform: 'translate(0,0) scale(1,1) rotate(0deg)', opacity: fade ? 0.2 : 1 },
  ];
  await f.animate(frames, { duration: ms, easing, fill: 'forwards' }).finished.catch(() => {});
  return f;
}
const done = (f) => f && f.remove();
function bump(el) { if (el) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' }); }

// The radio comes back on: every crew member's token flies in from the middle of the table.
async function radioIn() {
  const c = rectOf(document.getElementById('ccenter'));
  const toks = [...document.querySelectorAll('.cseat .radio.green, #cme .radio.green')];
  if (!c || !toks.length) return;
  const note = document.createElement('div');
  note.className = 'cnote radioon'; note.textContent = 'Radio back on';
  document.getElementById('ccenter')?.appendChild(note);
  await Promise.all(toks.map((t, i) => {
    const r = rectOf(t);
    const dx = c.left - (r.left + r.width / 2), dy = c.top - (r.top + r.height / 2);
    return t.animate([{ transform: `translate(${dx}px,${dy}px) scale(.4)`, opacity: 0 }, { transform: `translate(${dx}px,${dy}px) scale(1.4)`, opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }],
      { duration: 900, delay: i * 120, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'backwards' }).finished.catch(() => {});
  }));
  note.remove();
}
async function animate(e) {
  const m = st.model;
  const apply = () => { K.applyEvent(m, e); renderAll(); };
  switch (e.t) {
    case 'deal': {
      st.newCard = null; st.pretake = null; st.precomm = null; st.stage = null;
      apply();
      // Cards fan out from the middle to every seat.
      const c = rectOf(document.getElementById('ccenter'));
      if (!c) return;
      const mid = { left: c.left + c.width / 2 - 20, top: c.top + c.height / 2 - 28, width: 40, height: 56 };
      // Dealt one card at a time around the table. Yours land in their own spots in your hand;
      // everyone else's drop onto their fan as small backs.
      const slots = [...document.querySelectorAll('#chand .hslot')];
      slots.forEach((x) => (x.style.visibility = 'hidden'));
      const counts = M().crew.map((x) => x.n), most = Math.max(...counts), gap = Math.max(22, 1500 / (most * N()));
      const jobs = [];
      let order = 0;
      for (let k = 0; k < most; k++) for (let s = 0; s < N(); s++) {
        if (k >= counts[s]) continue;
        const delay = order++ * gap;
        jobs.push(sleep(delay).then(async () => {
          let to;
          if (s === st.view) to = rectOf(slots[k]?.querySelector('.ccard'));
          else { const r = backsRect(s); to = r && { left: r.left + r.width / 2 - 11 + ((k % 5) - 2) * 3, top: r.top + r.height / 2 - 15, width: 22, height: 31 }; }
          const f = await fly(backHTML(s === st.view ? '' : 'tiny'), mid, to || mid, { ms: 340, rot: (s - 1) * 30 });
          done(f);
          if (s === st.view && slots[k]) slots[k].style.visibility = '';
        }));
      }
      await Promise.all(jobs);
      slots.forEach((x) => (x.style.visibility = ''));
      await sleep(300);
      return;
    }
    case 'play': {
      const pend = e.seat === st.view && rectOf(document.querySelector('.cslotcard.pending'));
      if (e.seat === st.view) { st.pending = null; document.querySelector('.cslotcard.pending')?.remove(); }
      const from = pend || (e.seat === st.view ? handCardRect(e.card) || backsRect(e.seat) : backsRect(e.seat));
      if (e.seat === st.view) document.querySelector(`#chand [data-c="${e.card}"]`)?.style.setProperty('visibility', 'hidden');
      const to = slotRect(e.seat);
      const f = await fly(cardHTML(e.card, 'tr'), from, to, { ms: 460, rot: e.seat === st.view ? 0 : (rel(e.seat) === 1 ? -25 : 25) });
      apply(); done(f);
      await sleep(120);
      return;
    }
    case 'trick': {
      await sleep(700);
      // The winning card lights up, then the trick sweeps to whoever won it.
      const win = document.querySelector(`.cslotcard.sl-${spot(e.winner)} .ccard`);
      win?.classList.add('winner');
      await sleep(650);
      // The cards sweep into the last-trick pile, each to its player's side of it.
      const pile = rectOf(document.getElementById('clast'));
      document.querySelectorAll('#clast .clastcard').forEach((x) => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }));
      const cards = [...document.querySelectorAll('.cslotcard .ccard')];
      const bySeat = new Map(e.cards.map((x) => [x.card, x.seat]));
      const flights = cards.map((el, i) => {
        const r = rectOf(el), card = el.dataset.card, p = pileSpot(bySeat.get(card) ?? e.winner, card);
        el.style.visibility = 'hidden';
        const to = pile ? { left: pile.left + pile.width / 2 - 23 + p.x, top: pile.top + pile.height / 2 - 32 + p.y, width: 46, height: 64 } : r;
        return sleep(i * 60).then(() => fly(cardHTML(card, 'sm'), r, to, { ms: 560, easing: 'cubic-bezier(.5,0,.4,1)', rot: 0 }));
      });
      // Flown in reverse: the copies start at the slot and shrink into the winner's pile.
      const fs = await Promise.all(flights.map((p) => p));
      fs.forEach(done);
      // Completed tasks flash green and fade away: done tasks leave the table.
      if (e.done.length) {
        await Promise.all(e.done.map((d) => {
          const t = [...(seatEl(d.seat)?.querySelectorAll('.ctask') || [])].find((x) => x.getAttribute('aria-label') === `Task: ${K.cardName(d.card)}`);
          return t?.animate([{ transform: 'scale(1)', opacity: 1, boxShadow: '0 0 0 0 #7cf0a0' }, { transform: 'scale(1.4)', opacity: 1, boxShadow: '0 0 0 8px rgba(124,240,160,.0)', offset: 0.45 }, { transform: 'scale(.2)', opacity: 0 }], { duration: 750, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
        }));
      }
      const radioWasUp = radioUp(m);
      apply();
      bump(seatEl(e.winner)?.querySelector('.ctricks'));
      if (!radioWasUp && radioUp(m)) await radioIn();
      await sleep(200);
      return;
    }
    case 'take': {
      const pt = e.seat === st.view && document.querySelector('#cme .ctask.pending');
      const from = rectOf(pt) || rectOf(document.querySelector(`.cpool [data-pi="${e.i}"]`));
      if (e.seat === st.view) { st.pending = null; pt?.remove(); }
      const t = m.pool[e.i];
      const dest = seatEl(e.seat)?.querySelector('.ctasks');
      const r = rectOf(dest);
      const to = r ? { left: r.left + (dest.children.length ? Math.min(r.width, dest.children.length * 30) : 0), top: r.top, width: 26, height: 36 } : null;
      document.querySelector(`.cpool [data-pi="${e.i}"]`)?.style.setProperty('visibility', 'hidden');
      const f = await fly(taskHTML(t.card ? t : { card: null, token: t.token }), from, to, { ms: 560 });
      apply(); done(f);
      await sleep(120);
      return;
    }
    case 'comm': {
      const from = e.seat === st.view ? handCardRect(e.card) || backsRect(e.seat) : backsRect(e.seat);
      // The card lands in front of them, then their token drops onto it.
      const tok = [...(seatEl(e.seat)?.querySelectorAll('.radio') || [])].find((r) => !r.closest('.ccommcard')), tr = rectOf(tok), fr = rectOf(seatEl(e.seat)?.querySelector('.cfront'));
      const f = await fly(cardHTML(e.card, 'cm'), from, fr ? { left: fr.left + fr.width / 2 - 19, top: fr.top + fr.height / 2 - 27, width: 38, height: 54 } : null, { ms: 620 });
      if (tok) tok.style.visibility = 'hidden';
      apply(); done(f);
      // The token slides over from beside their name and settles on the card.
      const nt = seatEl(e.seat)?.querySelector('.ccommcard .radio'), nr = rectOf(nt);
      if (nt && tr && nr) await nt.animate([{ transform: `translate(${tr.left - nr.left}px,${tr.top - nr.top}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)' }).finished.catch(() => {});
      await sleep(300);
      return;
    }
    case 'swap': case 'passed': {
      const dir = e.t === 'swap' ? 1 : e.dir;
      // A card back travels from each seat to its neighbour (on mission 12 you take from your right).
      const fl = [...Array(N()).keys()].map((s) => {
        const to = e.t === 'swap' ? s : (s + dir + N()) % N(), from = e.t === 'swap' ? (s - 1 + N()) % N() : s;
        return fly(backHTML('sm'), backsRect(from), backsRect(to), { ms: 700 });
      });
      (await Promise.all(fl)).forEach(done);
      apply();
      await sleep(200);
      if (e.t === 'swap') await swapReveal();
      return;
    }
    case 'result': {
      apply();
      banner(e.win ? 'Mission complete!' : 'Mission failed', e.win);
      await sleep(900);
      return;
    }
    case 'answer': case 'cans': case 'vote': case 'propose': case 'picked': case 'role':
      apply(); await sleep(260); return;
    case 'reveal': apply(); document.querySelectorAll('.cpool .ctask').forEach((t, i) => t.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 400, delay: i * 90 })); await sleep(500); return;
    case 'check': {
      apply();
      if (e.seat !== st.view || mySeats().length > 1) C.toast(`${seatName(e.seat)} called a comm check`);
      bump(document.querySelector('#ccenter .ccheckon'));
      await sleep(300);
      return;
    }
    case 'checked': apply(); if (!e.cut) C.toast('Everyone is good to go'); await sleep(200); return;
    default: apply(); await sleep(e.t === 'set' ? 60 : 160);
  }
}
function banner(text, win) {
  const b = document.createElement('div');
  b.className = `cbanner ${win ? 'win' : 'lose'}`;
  b.innerHTML = `<b>${esc(text)}</b>`;
  document.body.appendChild(b);
  b.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.7)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.2 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.8 }, { opacity: 0, transform: 'translate(-50%,-60%) scale(1)' }], { duration: 2200, easing: 'ease-out', fill: 'forwards' }).finished.then(() => b.remove());
}

// ================================================================ lobby
// A short name for each special mission, for the mission cards.
const SPECIAL_NAME = {
  sick: 'One crew member is sick', ones1: 'Win a trick with a one', mute: 'Radio silence for one', swap: 'Steal a card',
  rockets: 'Every rocket wins', nonine: 'No nines', decision: 'One takes it all', swaptokens: 'Swap two tokens',
  cdist: 'Commander hands out tasks', ones2: 'Two ones win', balance: 'Keep it even', one: 'Exactly one trick',
  balancecmd: 'Commander first and last', movetoken: 'Move a token', firstlast: 'First and last only',
  rocketsorder: 'Rockets in order', pink: 'All the pinks', omegalast: 'Omega in the last trick', fourlast: 'First four, then the last',
};
// A nine under a no-entry sign, for the missions where no trick may be won with a nine.
const noNine = (cls = '') => `<svg class="nonine ${cls}" viewBox="0 0 40 40" aria-hidden="true"><text x="20" y="28.5" text-anchor="middle">9</text><circle cx="20" cy="20" r="16.5"/><path d="M8.4 8.4 31.6 31.6"/></svg>`;
const missionTitle = (n) => {
  const m = K.MISSIONS[n];
  return m.tasks ? `${m.tasks} task${m.tasks > 1 ? 's' : ''}` : SPECIAL_NAME[m.special];
};
// Symbols for the missions without tasks. All drawn on the same 60 x 44 field around its middle (30, 22),
// so they sit dead center on every phone (text glyphs do not).
const pic = (body) => `<svg class="mart" viewBox="0 0 60 44" aria-hidden="true">${body}</svg>`;
const mini = (x, y, fill, label = '', rot = 0, w = 15, h = 21) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="2.6" fill="${fill}" stroke="#0d1238" stroke-width="1.2"/>${label ? `<text y="4.6" text-anchor="middle" font-size="13" fill="#fff">${label}</text>` : ''}</g>`;
const slot = (x, fill, h = 20) => `<rect x="${x - 3}" y="${22 - h / 2}" width="6" height="${h}" rx="1.8" ${fill ? `fill="${fill}"` : 'fill="none" stroke="#7f8ad0" stroke-width="1.2"'}/>`;
const dots = (xs) => xs.map((x) => `<circle cx="${x}" cy="22" r="1.4" fill="#7f8ad0"/>`).join('');
const PINK = '#e0479e', BLUE = '#3f86e0', GREEN = '#35a05c', NAVY = '#4d5685', GOLD = '#f0bd2a';
const scales = (extra = '') => pic(`<g fill="none" stroke="${GOLD}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M30 10V36M22 37H38M13 13H47"/><path d="M13 13 7 27H19ZM47 13 41 27H53Z" stroke-width="1.4"/></g><path d="M6 27H20A7 6 0 0 1 6 27ZM40 27H54A7 6 0 0 1 40 27Z" fill="${GOLD}"/>${extra || `<circle cx="30" cy="9" r="2.6" fill="${GOLD}"/>`}`);
const rocketAt = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k}) translate(-12 -12)" fill="#fff">${SYM.rocket}</g>`;
// A crew member, head and shoulders, centered on (x, y).
const person = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff"><circle cy="-7" r="5"/><path d="M-9 11C-9 3-5 -0.5 0 -0.5S9 3 9 11Z"/></g>`;
const arrow = (x1, x2, y = 22) => `<path d="M${x1} ${y}H${x2}M${x2 - 4} ${y - 4} ${x2} ${y} ${x2 - 4} ${y + 4}" fill="none" stroke="${GOLD}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
// Face-down tasks, as many as the mission has, all going to one crew member.
const decisionPic = (n) => pic([...Array(n)].map((_, i) => { const a = n > 1 ? i / (n - 1) - 0.5 : 0; return `<g transform="translate(${15.5 + a * (n - 1) * 5.6} ${23 + Math.abs(a) * 3}) rotate(${a * 22})"><rect x="-6" y="-9" width="12" height="18" rx="2.2" fill="#2b3a9a" stroke="#c9d1ff" stroke-width="1.1"/><text y="3.8" text-anchor="middle" font-size="9.5" fill="#c9d1ff">?</text></g>`; }).join('') + arrow(32, 41) + person(51, 22));
const SPECIAL_PIC = {
  sick: pic('<rect x="15" y="7" width="30" height="30" rx="8" fill="#fff"/><path d="M30 13V31M21 22H39" stroke="#e5483d" stroke-width="7"/>'),
  ones1: pic(mini(30, 22, BLUE, '1', 0, 20, 28)),
  ones2: pic(mini(19, 22, BLUE, '1', 0, 19, 27) + mini(41, 22, GREEN, '1', 0, 19, 27)),
  rockets: pic([9, 23, 37, 51].map((x) => mini(x, 22, NAVY, '', 0, 12.5, 22) + rocketAt(x, 22, 0.58)).join('')),
  // Like mission 13's rocket cards, climbing 1 to 4 so the order shows.
  rocketsorder: pic([1, 2, 3, 4].map((n, i) => { const x = 9 + i * 14, y = 27 - i * 4; return mini(x, y, NAVY, '', 0, 12.5, 22) + rocketAt(x, y - 3, 0.42) + `<text x="${x}" y="${y + 9}" text-anchor="middle" font-size="7.5" fill="${GOLD}">${n}</text>`; }).join('')),
  // The Omega task goes in the very last trick: a row of tricks with the last one marked.
  omegalast: pic([8, 17, 26, 35, 44].map((x) => slot(x, '', 18)).join('') + slot(54, GOLD, 28) + `<text x="54" y="9" text-anchor="middle" font-size="9" fill="#fff">Ω</text>`),
  balance: scales(),
  balancecmd: scales(`<path d="M30 1.5 32 6 36.8 6.4 33.1 9.6 34.3 14.3 30 11.8 25.7 14.3 26.9 9.6 23.2 6.4 28 6Z" fill="#fff"/>`),
  // One crew member wins exactly one trick.
  one: pic(person(12, 22) + arrow(24, 35) + `<rect x="41" y="9" width="14" height="26" rx="2.6" fill="${GOLD}"/><text x="48" y="27" text-anchor="middle" font-size="14" font-weight="700" fill="#0d1238">1</text>`),
  // A row of tricks, first to last: the filled ones belong to the picked crew member.
  firstlast: pic(slot(8, GOLD, 28) + [19, 30, 41].map((x) => slot(x, '', 18)).join('') + slot(52, GOLD, 28)),
  fourlast: pic([6, 14, 22, 30].map((x) => slot(x, BLUE, 26)).join('') + dots([37.5, 42, 46.5]) + slot(54, GOLD, 26)),
  pink: pic(mini(14, 25, PINK, '', -20, 16, 23) + mini(46, 25, PINK, '', 20, 16, 23) + mini(30, 21, PINK, '9', 0, 21, 30)),
};
// ---------------------------------------------------------------- the rule chips
// Missions with a rule that holds while the tricks are played get a chip in the top bar: a picture, lit up as
// the crew gets there where it has progress, and at most one word (the crew member it is about). Tap for the
// full mission.
const radioOff = () => pic(`<g fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M30 14V36M24 36H36"/><path d="M22 10A11 11 0 0 0 22 24M38 10A11 11 0 0 1 38 24M17 6A17 17 0 0 0 17 28M43 6A17 17 0 0 1 43 28" stroke-width="1.8"/></g><circle cx="30" cy="16" r="3" fill="#fff"/><path d="M12 38 48 4" stroke="#e5483d" stroke-width="3.4" stroke-linecap="round"/>`);
function renderRules() {
  const box = document.getElementById('crules');
  if (!box) return;
  const m = M(), mis = K.MISSIONS[m.mission], sp = mis.special, r = m.roles || {}, h = m.history || [];
  if (!m.crew || m.phase === 'none') { box.innerHTML = ''; return; }
  const first = (s) => (s == null ? '' : esc(String(seatName(s)).split(' ')[0]));
  const chips = [];
  const chip = (art, word = '', label = '') => chips.push(`<button class="crule" aria-label="${esc(label)}">${art}${word ? `<b>${word}</b>` : ''}</button>`);
  const wonBy = (pred) => h.filter((x) => pred(x.by));
  if (sp === 'nonine') chip(noNine('rule'), '', 'No trick may be won with a nine');
  if (sp === 'sick') chip(SPECIAL_PIC.sick, first(r.chosen), `${seatName(r.chosen)} must not win a trick`);
  if (sp === 'mute') chip(radioOff(), first(r.mute), `${seatName(r.mute)} must not communicate`);
  if (sp === 'one') chip(SPECIAL_PIC.one, first(r.chosen), `${seatName(r.chosen)} must win exactly one trick`);
  if (sp === 'firstlast') chip(SPECIAL_PIC.firstlast, first(r.chosen), `${seatName(r.chosen)} must win the first and last trick only`);
  if (sp === 'fourlast') chip(SPECIAL_PIC.fourlast, '', 'One crew member wins the first four tricks, another the last, the rest the ones between');
  if (sp === 'pink') chip(SPECIAL_PIC.pink, first(r.pink), `${seatName(r.pink)} must win every pink card`);
  if (sp === 'omegalast') chip(SPECIAL_PIC.omegalast, '', 'The Omega task must be won in the last trick');
  if (sp === 'rockets' || sp === 'rocketsorder') {
    // each rocket lights up once a trick has been won with it
    const got = new Set(wonBy(K.isRocket).map((x) => K.valOf(x.by)));
    const art = pic([1, 2, 3, 4].map((n, i) => { const x = 9 + i * 14, y = sp === 'rocketsorder' ? 27 - i * 4 : 22, on = got.has(n); return `<g opacity="${on ? 1 : 0.38}">${mini(x, y, on ? GOLD : NAVY, '', 0, 12.5, 22)}${rocketAt(x, y - (sp === 'rocketsorder' ? 3 : 0), sp === 'rocketsorder' ? 0.42 : 0.58)}</g>${sp === 'rocketsorder' ? `<text x="${x}" y="${y + 9}" text-anchor="middle" font-size="7.5" fill="${on ? '#0d1238' : GOLD}">${n}</text>` : ''}`; }).join(''));
    chip(art, '', `Win a trick with each rocket${sp === 'rocketsorder' ? ', in order' : ''}: ${got.size} of 4 so far`);
  }
  if (sp === 'ones1' || sp === 'ones2') {
    const need = sp === 'ones2' ? 2 : 1, got = wonBy((c) => !K.isRocket(c) && K.valOf(c) === 1).length;
    const art = pic([...Array(need)].map((_, i) => { const x = need === 1 ? 30 : 19 + i * 22, on = i < got; return `<g opacity="${on ? 1 : 0.45}">${mini(x, 22, on ? GOLD : [BLUE, GREEN][i], '1', 0, need === 1 ? 20 : 19, need === 1 ? 28 : 27)}</g>`; }).join(''));
    chip(art, '', `Win ${need === 1 ? 'a trick' : 'two tricks'} with a color one: ${Math.min(got, need)} of ${need}`);
  }
  if (sp === 'balance' || sp === 'balancecmd') {
    const w = m.crew.map((c) => c.won), gap = Math.max(...w) - Math.min(...w);
    chip(sp === 'balance' ? SPECIAL_PIC.balance : SPECIAL_PIC.balancecmd, String(gap), `No one may win two tricks more than another: the gap now is ${gap}`);
  }
  // radio down: no communication until the given trick
  if (mis.disrupt && m.trickNo + 1 < mis.disrupt) chip(radioOff(), String(mis.disrupt), `No communication until trick ${mis.disrupt}`);
  box.innerHTML = chips.join('');
  box.querySelectorAll('.crule').forEach((b) => (b.onclick = () => document.getElementById('cinfo')?.click()));
}

// A little picture of what the mission asks: its task cards (with their tokens), or a symbol.
function missionPic(n) {
  const m = K.MISSIONS[n];
  if (!m.tasks) return m.special === 'nonine' ? noNine('big') : (SPECIAL_PIC[m.special] || '');
  if (m.special === 'decision') return decisionPic(m.tasks);
  return `<span class="mtasks${m.tasks > 8 ? ' many' : ''}">${[...Array(m.tasks)].map((_, i) => `<span class="mt">${m.tokens && m.tokens[i] ? `<i>${K.tokenLabel(m.tokens[i])}</i>` : ''}</span>`).join('')}</span>${m.special === 'nonine' ? noNine() : ''}${m.special === 'omegalast' ? SPECIAL_PIC.omegalast : ''}`;
}
// What the task tokens on this mission mean, in words.
function tokenText(tokens) {
  const num = tokens.filter((t) => /^\d$/.test(t)), arr = tokens.filter((t) => t.startsWith('>')), out = [];
  if (num.length === 1) out.push('The task marked 1 must be done first.');
  else if (num.length) out.push(`Tasks marked 1 to ${num.length} must be done in exactly that place.`);
  if (arr.length) out.push(`Tasks marked ${arr.map(K.tokenLabel).join(' ')} must be done in that order. Other tasks may come in between.`);
  if (tokens.includes('O')) out.push('The task marked Ω must be done last.');
  return out;
}
// The whole briefing for the picked mission. Nothing here is ever cut short.
function missionBrief(n, log = {}) {
  const m = K.MISSIONS[n], e = log[n], rows = [];
  const special = K.missionText(n).find((t) => !/^\d+ tasks?$/.test(t) && !/^(Task tokens|Dead zone|Disruption)/.test(t));
  if (m.tasks && m.special !== 'decision') rows.push(['Goal', m.tasks > 1 ? 'Each task card must be won by the crew member who took it.' : 'The task card must be won by the crew member who took it.']);
  if (m.special) rows.push([m.tasks ? SPECIAL_NAME[m.special] : 'Goal', special]);
  if (m.tokens) rows.push(['Order', tokenText(m.tokens).join(' ')]);
  if (m.dead) rows.push(['Dead zone', 'When you communicate a card, nobody sees whether it is your highest, only or lowest.']);
  if (m.disrupt) rows.push(['Radio down', `No communication until trick ${m.disrupt}.`]);
  return `<div class="mbtop"><span class="mnum">${n}</span><div><b>${esc(missionTitle(n))}</b>${e ? `<small>${e.done ? '✓ Done' : 'Not done yet'} · ${e.attempts} attempt${e.attempts === 1 ? '' : 's'}</small>` : ''}</div></div>
    <div class="mpic">${missionPic(n)}</div><dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}
// The mission picker: one row of mission tiles to swipe through, and the full briefing of the picked one.
function missionPicker(box, { sel = 1, reached = K.LAST_MISSION, log = {}, onPick = () => {} }) {
  const tile = (n) => {
    const m = K.MISSIONS[n], done = log[n]?.done, locked = n > reached;
    const extra = [m.special && m.tasks ? SPECIAL_NAME[m.special] : '', m.dead ? 'Dead zone' : '', m.disrupt ? 'Radio down' : ''].filter(Boolean);
    return `<button class="mtile${n === sel ? ' sel' : ''}${done ? ' done' : ''}" data-mis="${n}" aria-pressed="${n === sel}" aria-label="Mission ${n}: ${esc([missionTitle(n), ...extra].join(', '))}${done ? ', done' : ''}${locked ? ', not reached yet' : ''}" ${locked ? 'disabled' : ''}><span class="tn">${n}${done ? ' <u>✓</u>' : ''}</span><span class="tp">${missionPic(n)}</span>${extra.length && m.special !== 'nonine' ? '<span class="tx" aria-hidden="true"></span>' : ''}</button>`;
  };
  box.innerHTML = `<div class="mgrid" tabindex="-1">${[...Array(K.LAST_MISSION)].map((_, i) => tile(i + 1)).join('')}</div>
    <div class="mkey"><span><i class="tx"></i> extra rule &nbsp; <i class="tk"></i> set order</span><button data-rand>Surprise me</button></div>
    <div class="mbrief" aria-live="polite">${missionBrief(sel, log)}</div>`;
  const grid = box.querySelector('.mgrid');
  const show = (smooth) => { const t = grid.querySelector('.mtile.sel'); grid.scrollTo({ left: t.offsetLeft - (grid.clientWidth - t.offsetWidth) / 2, behavior: smooth && !reduce() ? 'smooth' : 'auto' }); };
  const choose = (n) => {
    sel = n;
    grid.querySelectorAll('.mtile').forEach((t) => { const on = +t.dataset.mis === n; t.classList.toggle('sel', on); t.setAttribute('aria-pressed', on); });
    box.querySelector('.mbrief').innerHTML = missionBrief(n, log);
    onPick(n);
  };
  grid.querySelectorAll('[data-mis]').forEach((b) => (b.onclick = () => choose(+b.dataset.mis)));
  box.querySelector('[data-rand]').onclick = () => {
    const open = [...Array(Math.min(reached, K.LAST_MISSION))].map((_, i) => i + 1).filter((n) => n !== sel);
    if (open.length) { choose(open[Math.floor(Math.random() * open.length)]); show(true); }
  };
  show(false);
}
function starfield(k = 70) {
  let s = '';
  let seed = 7;
  const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let i = 0; i < k; i++) s += `<i style="left:${(r() * 100).toFixed(1)}%;top:${(r() * 100).toFixed(1)}%;--s:${(0.6 + r() * 1.8).toFixed(1)}px;--d:${(r() * 4).toFixed(1)}s"></i>`;
  return s;
}
export async function crewLobby(ctx) {
  C = ctx;
  document.body.classList.add('increw');
  const me = C.player.id;
  const [{ data: games }, { data: players }, { data: crews }] = await Promise.all([
    C.sb.from('crew_games').select('id, host, status, test, crew_id, mission, invites, seats, pub, waiting_pids, updated_at').contains('pids', [me]).neq('status', 'cancelled').order('updated_at', { ascending: false }).limit(40),
    C.sb.from('players').select('id, name').order('name'),
    C.sb.from('crew_crews').select('*').contains('pids', [me]).order('updated_at', { ascending: false }),
  ]);
  if (!document.body.classList.contains('increw') || location.hash !== '#crew') return;
  const all = games || [];
  const invites = all.filter((g) => g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'));
  const pending = all.filter((g) => g.status === 'waiting' && g.host === me);
  const active = all.filter((g) => g.status === 'active');
  const yourMove = active.filter((g) => (g.waiting_pids || []).includes(me));
  const others = active.filter((g) => !(g.waiting_pids || []).includes(me));
  const friends = (players || []).filter((p) => p.id !== me);
  const crewName = (id) => (crews || []).find((c) => c.id === id)?.name;
  const names = (g) => (g.seats || g.invites).map((s) => (s.pid === me && !g.test ? 'You' : s.name));
  const gameCard = (g, label) => `<a class="ccardrow" href="#crew/${g.id}"><span class="cmisbadge">${g.mission}</span><div class="gi"><b>${g.crew_id ? esc(crewName(g.crew_id) || 'Crew') + ': ' : ''}${esc(names(g).join(', '))}</b><small>${label}</small></div>${(g.waiting_pids || []).includes(me) ? '<span class="go">Go</span>' : ''}${g.test ? `<button class="gdel" data-delg="${g.id}" aria-label="Delete this test table">Delete</button>` : ''}</a>`;
  const label = (g) => { const p = g.pub; if (!p) return ''; if (p.phase === 'over') return p.result.win ? 'Mission complete' : 'Mission failed'; return `Attempt ${p.attempt}${g.test ? ' · test table' : ''}`; };
  const crewCard = (c) => {
    const p = c.progress || { reached: 1, log: {} };
    const doneN = Object.values(p.log).filter((x) => x.done).length;
    const live = all.find((g) => g.crew_id === c.id && ['waiting', 'active'].includes(g.status));
    return `<div class="ccrew"><div class="cct"><b>${esc(c.name)}</b><small>${esc(c.members.map((m) => (m.pid === me ? 'You' : m.name)).join(', '))}</small></div>
      <div class="ccbar"><i style="width:${(doneN / K.LAST_MISSION) * 100}%"></i></div><small>${doneN} of ${K.LAST_MISSION} missions done · next: mission ${p.reached}</small>
      <div class="crow2">${live ? (live.status === 'active' ? `<a class="cbtn" href="#crew/${live.id}">Open</a>` : '<span class="muted">Waiting for the crew to answer</span>') : `<button class="cbtn" data-crewgo="${c.id}">Start mission ${p.reached}</button>`}<button class="cbtn ghost" data-log="${c.id}">Logbook</button></div></div>`;
  };
  const openNew = !invites.length && !active.length && !pending.length && !(crews || []).length;
  C.$app.innerHTML = `<div class="crewlobby">
    <div class="chero"><a class="back" href="#" aria-label="Back to the shelf"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 2.5 L4 21.5 M19 2.5 L20 21.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.6 8 H19.4 M4.3 14 H19.7 M4 20 H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="3.6" width="2.2" height="4" rx=".4" fill="currentColor"/><rect x="10" y="4.4" width="2" height="3.2" rx=".4" fill="currentColor" opacity=".7"/><rect x="13" y="10" width="2.2" height="3.6" rx=".4" fill="currentColor"/><circle cx="8" cy="18.2" r="1.5" fill="currentColor"/></svg></a>
      <div class="cfield">${starfield()}</div><div class="cplanet"><span class="ring"></span></div><div class="crocket"></div>
      <h1>THE CREW<small>THE QUEST FOR PLANET NINE</small></h1></div>
    <div class="cbody">
    ${invites.map((g) => `<div class="cinv"><div><b>${esc(g.invites.find((i) => i.status === 'host')?.name || 'Someone')}</b> wants you on ${g.crew_id ? `the crew ${esc(crewName(g.crew_id) || '')}` : 'a mission'} (mission ${g.mission}).</div><div class="crow2"><button class="cbtn" data-yes="${g.id}">Accept</button><button class="cbtn ghost" data-no="${g.id}">Not now</button></div></div>`).join('')}
    ${yourMove.length ? `<h2>Your move</h2>${yourMove.map((g) => gameCard(g, label(g))).join('')}` : ''}
    ${others.length ? `<h2>In play</h2>${others.map((g) => gameCard(g, label(g))).join('')}` : ''}
    ${pending.map((g) => { const yes = g.invites.filter((i) => i.status === 'accepted'); const wait = g.invites.filter((i) => i.status === 'invited'); return `<div class="cpend"><b>Your mission ${g.mission}</b><small>${yes.length ? `In: ${esc(yes.map((i) => i.name).join(', '))}. ` : ''}${wait.length ? `Waiting on ${esc(wait.map((i) => i.name).join(', '))}.` : ''}</small><div class="crow2">${!g.crew_id && yes.length >= 2 ? `<button class="cbtn" data-start="${g.id}">Start with ${yes.length + 1}</button>` : ''}<button class="cbtn ghost" data-cancel="${g.id}">Call it off</button></div></div>`; }).join('')}
    ${(crews || []).length ? `<h2>Your crews</h2>${crews.map(crewCard).join('')}` : ''}
    <button class="foldhead cfold" id="newgame" aria-expanded="${openNew}" aria-controls="newbody"><span>New game</span><span class="fold-ic" aria-hidden="true"></span></button>
    <div class="foldbody${openNew ? ' open' : ''}" id="newbody"><div class="foldin"><div class="cnew">
      <div class="cmode"><button class="on" data-mode="campaign">New crew<small>Missions 1 to 50 in order</small></button><button data-mode="quick">Quick game<small>Any mission</small></button></div>
      <div class="sub">Pick 2 or 3 friends</div><div class="fchips">${friends.map((p) => `<button class="fchip" data-f="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      <div id="campopts"><input class="cin" id="cname" maxlength="40" placeholder="Crew name (optional)"></div>
      <div id="quickopts" hidden><div class="sub">Pick a mission</div><div id="mpick"></div></div>
      <button class="cbtn" id="invite" disabled>Send invites</button>
      <div class="testrow"><div><b>Test table</b><small>Play every seat yourself: <span id="tmis">mission 1</span></small></div>
        <div class="step"><button id="tminus">-</button><span id="tn">4</span><button id="tplus">+</button></div><button class="cbtn ghost" id="test">Start</button></div>
    </div></div></div>
    </div></div>`;
  window.scrollTo(0, 0);
  const ng = document.getElementById('newgame'), nbody = document.getElementById('newbody');
  ng.onclick = () => { const open = !nbody.classList.contains('open'); nbody.classList.toggle('open', open); ng.setAttribute('aria-expanded', open); };
  let mode = 'campaign', qm = 1, tn = 4;
  const pick = new Set();
  const inv = document.getElementById('invite');
  const sync = () => { inv.disabled = pick.size < 2; inv.textContent = pick.size >= 2 ? `Send ${pick.size} invites` : 'Pick 2 or 3 friends'; };
  sync();
  document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
    mode = b.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('on', x === b));
    document.getElementById('campopts').hidden = mode !== 'campaign';
    document.getElementById('quickopts').hidden = mode !== 'quick';
  }));
  // The picked mission is used for a quick game and for the test table.
  missionPicker(document.getElementById('mpick'), { sel: qm, onPick: (n) => { qm = n; document.getElementById('tmis').textContent = 'mission ' + n; } });
  document.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.f;
    if (pick.has(id)) pick.delete(id); else if (pick.size < 3) pick.add(id);
    b.classList.toggle('on', pick.has(id));
    sync();
  }));
  const stepper = (minus, plus, get, set, lo, hi, show) => { document.getElementById(minus).onclick = () => { set(Math.max(lo, get() - 1)); show(); }; document.getElementById(plus).onclick = () => { set(Math.min(hi, get() + 1)); show(); }; };
  stepper('tminus', 'tplus', () => tn, (v) => (tn = v), 3, 4, () => (document.getElementById('tn').textContent = tn));
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { C.toast(e.message); btn.disabled = false; } };
  inv.onclick = () => busy(inv, async () => {
    await call('create', mode === 'campaign' ? { invite: [...pick], campaign: true, name: document.getElementById('cname').value } : { invite: [...pick], mission: qm });
    C.toast('Invites sent.'); crewLobby(C);
  });
  const tb = document.getElementById('test');
  tb.onclick = () => busy(tb, async () => { const r = await call('create', { test: tn, mission: qm }); location.hash = '#crew/' + r.game.id; });
  document.querySelectorAll('[data-yes]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('answer', { gameId: b.dataset.yes, accept: true }); if (r.game.status === 'active') location.hash = '#crew/' + r.game.id; else { C.toast('You are in. The mission starts when everyone has answered.'); crewLobby(C); } })));
  document.querySelectorAll('[data-no]').forEach((b) => (b.onclick = () => busy(b, async () => { await call('answer', { gameId: b.dataset.no, accept: false }); crewLobby(C); })));
  document.querySelectorAll('[data-start]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('start', { gameId: b.dataset.start }); location.hash = '#crew/' + r.game.id; })));
  document.querySelectorAll('[data-crewgo]').forEach((b) => (b.onclick = () => busy(b, async () => { await call('create', { crew: b.dataset.crewgo }); C.toast('Invites sent to your crew.'); crewLobby(C); })));
  document.querySelectorAll('[data-log]').forEach((b) => (b.onclick = () => logbook(crews.find((c) => c.id === b.dataset.log))));
  document.querySelectorAll('[data-delg]').forEach((b) => (b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); C.confirmSheet('Delete this test table for good?', 'Delete', async () => { try { await call('delete', { gameId: b.dataset.delg }); crewLobby(C); } catch (e) { C.toast(e.message); } }); }));
  document.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => C.confirmSheet('Call off this mission? The invites are withdrawn.', 'Call it off', async () => { try { await call('delete', { gameId: b.dataset.cancel }); crewLobby(C); } catch (e) { C.toast(e.message); } })));
  if (!lobbyCh) lobbyCh = C.sb.channel('crew-lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'crew_games' }, (p) => {
    const g = p.new || {};
    if (location.hash === '#crew' && (g.pids || []).includes(me)) { clearTimeout(crewLobby._t); crewLobby._t = setTimeout(() => crewLobby(C), 400); }
  }).subscribe();
}
// A campaign crew's logbook: attempts for each mission, with the distress signal counted as one more.
// The crew's logbook: a dark card with a tile for every mission, showing which are done and how many attempts each took.
function logbook(c) {
  const log = c.progress?.log || {}, reached = c.progress?.reached || 1;
  let total = 0, done = 0;
  const tiles = [...Array(K.LAST_MISSION)].map((_, i) => {
    const n = i + 1, e = log[n];
    const tries = e ? e.attempts + (e.distress ? 1 : 0) : 0;
    if (e?.done) { total += tries; done++; }
    const cls = e?.done ? 'done' : n === reached ? 'now' : n > reached ? 'locked' : 'open';
    return `<div class="clt ${cls}"><b>${n}</b><span>${e?.done ? `${tries} ${tries === 1 ? 'try' : 'tries'}` : n === reached ? (tries ? `${tries} so far` : 'next') : tries ? `${tries} so far` : ''}</span></div>`;
  }).join('');
  const el = document.createElement('div');
  el.className = 'cbrief';
  el.innerHTML = `<div class="cbbox clogbox" role="dialog" aria-modal="true"><div class="cbkick">Logbook</div><h3 class="clogname">${esc(c.name)}</h3>
    <div class="clogstats"><div><b>${done}</b><span>of ${K.LAST_MISSION} done</span></div><div><b>${total}</b><span>total attempts</span></div></div>
    <div class="clgrid">${tiles}</div><button class="cbtn" id="cbgo">Close</button></div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.querySelector('#cbgo').onclick = close;
  el.onclick = (ev) => { if (ev.target === el) close(); };
}

// For the shelf: how many Crew games want something from you.
export async function crewBadge(sb, me) {
  const { data } = await sb.from('crew_games').select('status, invites, waiting_pids').contains('pids', [me]).in('status', ['waiting', 'active']);
  return (data || []).filter((g) => (g.status === 'active' && (g.waiting_pids || []).includes(me)) || (g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'))).length;
}
