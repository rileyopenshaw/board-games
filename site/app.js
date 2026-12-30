import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, DEV_FUNCTION, VAPID_PUBLIC } from './config.js';
import * as E from './engine.js';
import * as A from './art.js';
import { battleStats, unitName, sergeantLuck } from './stats.js';
import { narrate, inspireLead } from './narrative.js';
import * as R from './recap.js';
import { attackFx, blastFx, resultFx } from './attackfx.js';
import { acqLobby, acqGame, acqCleanup, acqBadge } from './acquire.js';
import { crewLobby, crewGame, crewCleanup, crewBadge } from './crew.js';
import { carcLobby, carcGame, carcCleanup, carcBadge } from './carc.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// No logins: you pick your name on the home page and this device remembers it.
let player = null;
try { player = JSON.parse(localStorage.getItem('un-player') || 'null'); } catch {}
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
  const { data, error } = await sb.functions.invoke(FN, { body: { ...body, player: player?.id } });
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
  if (!player) { who.innerHTML = ''; return; }
  // The bar over a battle only needs the way back; switching player lives in the shelf drawer.
  who.innerHTML = '';
}
function choosePlayer(p) {
  player = p;
  try { p ? localStorage.setItem('un-player', JSON.stringify(p)) : localStorage.removeItem('un-player'); } catch {}
  setWho();
  syncPush();
  if (!p) { if (location.hash) location.hash = ''; else route(); return; }
  // Picked: the card goes away and you are already looking at the shelf (or the game a link opened).
  closePicker(true).then(() => { if (location.hash) route(); else shelfBadges(); });
}

// ------------------------------------------------------------------ routing
function route() {
  if (channel) { sb.removeChannel(channel); channel = null; }
  cancelPlayback();
  seen = { gameId: null, logN: null, points: null };
  play.pendingFrom = null;
  ui = { mode: null, sel: null };
  document.body.classList.remove('onshelf', 'inlobby');
  acqCleanup();
  crewCleanup();
  carcCleanup();
  closePicker();
  // Nobody remembered on this device: show the shelf with the name card over it.
  if (!player) { renderShelf(); return renderPicker(); }
  const m = location.hash.match(/^#game\/(.+)$/);
  if (m) return openGame(m[1]);
  if (location.hash === '#undaunted') return renderLobby();
  const acq = location.hash.match(/^#acq\/(.+)$/);
  if (acq) return acqGame(acqCtx(), acq[1]);
  if (location.hash === '#acquire') return acqLobby(acqCtx());
  const crew = location.hash.match(/^#crew\/(.+)$/);
  if (crew) return crewGame(acqCtx(), crew[1]);
  if (location.hash === '#crew') return crewLobby(acqCtx());
  const carc = location.hash.match(/^#carc\/(.+)$/);
  if (carc) return carcGame(acqCtx(), carc[1]);
  if (location.hash === '#carcassonne') return carcLobby(acqCtx());
  return renderShelf();
}
window.addEventListener('hashchange', route);
// What the Acquire screens borrow from this page.
function acqCtx() { return { sb, player, $app, esc, toast, openSheet, closeSheet, confirmSheet, IS_DEV }; }
if (IS_DEV) document.querySelector('.brand').insertAdjacentHTML('beforeend', ' <small class="devtag">Dev</small>');
document.getElementById('brand').onclick = () => { location.hash = '#undaunted'; };

// Old sign-ins from before players picked their names are cleared from this device.
sb.auth.signOut({ scope: 'local' }).catch(() => {});
// Start once the whole page script has loaded.
setTimeout(() => { setWho(); route(); }, 0);
// Check the remembered player still exists (for example after a reset).
if (player) sb.from('players').select('id, name').eq('id', player.id).maybeSingle().then(({ data }) => {
  if (!data) choosePlayer(null);
  else if (data.name !== player.name) { player = data; try { localStorage.setItem('un-player', JSON.stringify(data)); } catch {} setWho(); }
});

// ------------------------------------------------------------------ the game shelf
// Home page: a walnut ladder bookcase drawn as one picture. Each game built for the site stands on
// it as a box; tap one to open that game's lobby. Add new games to SHELF_GAMES.
const SHELF_GAMES = [
  { id: 'undaunted', href: '#undaunted', title: 'Undaunted', sub: 'Normandy', color: '#4b5a3a', dark: '#2f3a24', ink: '#f3e9cf', accent: '#e0b04a', icon: 'icons/undaunted-192.png', h: 196, w: 54 },
  { id: 'acquire', href: '#acquire', title: 'Acquire', sub: '', color: '#5a2d91', dark: '#371a5c', ink: '#f6efff', accent: '#e8c35a', icon: 'icons/acquire.svg', h: 186, w: 58 },
  { id: 'crew', href: '#crew', title: 'The Crew', sub: 'Planet Nine', color: '#1b2260', dark: '#0e1338', ink: '#e8ecff', accent: '#f0bd2a', icon: 'icons/crew.svg', h: 118, w: 29, shelf: 3 }, // a smaller box, as on the real shelf
  { id: 'carcassonne', href: '#carcassonne', title: 'Carcassonne', sub: '', color: '#2b3f86', dark: '#18244f', ink: '#fff4d6', accent: '#e8c35a', icon: 'icons/carcassonne.svg', h: 176, w: 36 },
];

// A bonsai in a glazed pot: gnarled trunk, cloud-shaped foliage pads, moss on the soil.
// A bonsai in a glazed pot. The trunk and every branch are one tapered shape, so each limb grows
// out of the trunk and ends under its pad of foliage. k scales the whole tree.
function bonsaiSVG(x, y, k = 0.82) {
  // A smooth tapered limb through points [x, y, width].
  const limb = (pts) => {
    const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
    const sm = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let j = 0; j < 6; j++) { const t = j / 6; sm.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t), p1[2] + (p2[2] - p1[2]) * t]); }
    }
    sm.push(pts[pts.length - 1]);
    const L = [], R = [];
    sm.forEach((p, i) => {
      const a = sm[Math.max(0, i - 1)], b = sm[Math.min(sm.length - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      L.push([p[0] - ty * p[2] / 2, p[1] + tx * p[2] / 2]); R.push([p[0] + ty * p[2] / 2, p[1] - tx * p[2] / 2]);
    });
    const f = (q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    const tip = sm[sm.length - 1];
    return { d: `M${L.map(f).join(' L')} Q${f([tip[0] + (tip[0] - sm[sm.length - 2][0]) * 0.6, tip[1] + (tip[1] - sm[sm.length - 2][1]) * 0.6])} ${R.slice().reverse().map(f).join(' L')} Z`, left: L };
  };
  const pad = (cx, cy, rx, ry) => {
    // A flat-bottomed cloud of foliage: dark underside, then lighter puffs toward the light (upper left).
    let s = `<ellipse cx="${cx + 2}" cy="${cy + ry * 0.55}" rx="${rx * 1.02}" ry="${ry * 0.5}" fill="#1f3a17" opacity=".35"/>`;
    const blobs = [[0, 0.05, 0.95], [-0.62, 0.18, 0.6], [0.62, 0.16, 0.64], [-0.3, -0.32, 0.62], [0.32, -0.28, 0.6], [0, -0.45, 0.5], [-0.82, 0.3, 0.42], [0.84, 0.3, 0.44]];
    for (const [dx, dy, kk] of blobs) s += `<circle cx="${cx + dx * rx}" cy="${cy + dy * ry}" r="${ry * kk}" fill="#3a6526"/>`;
    for (const [dx, dy, kk] of blobs.slice(0, 6)) s += `<circle cx="${cx + dx * rx - ry * 0.16}" cy="${cy + dy * ry - ry * 0.2}" r="${ry * kk * 0.62}" fill="#55863a"/>`;
    for (const [dx, dy, kk] of blobs.slice(0, 6)) s += `<circle cx="${cx + dx * rx - ry * 0.28}" cy="${cy + dy * ry - ry * 0.34}" r="${ry * kk * 0.28}" fill="#88b45a" opacity=".85"/>`;
    return s;
  };
  // Trunk: a gentle S rising from a flared base, then branches that start inside it.
  const trunk = limb([[0, -44, 22], [-2, -56, 15], [-10, -74, 13], [-16, -92, 11.5], [-11, -110, 10], [1, -124, 8.5], [6, -140, 7], [1, -156, 5], [-3, -168, 3.2]]);
  const branches = [
    [[-15, -90, 7], [-28, -96, 5.2], [-42, -102, 3.6], [-52, -106, 2.4]],
    [[-6, -116, 6.5], [10, -120, 5], [26, -124, 3.6], [38, -128, 2.4]],
    [[4, -144, 4.6], [16, -150, 3.4], [28, -155, 2.2]],
    [[1, -152, 3.8], [-12, -157, 2.8], [-24, -160, 1.8]],
  ].map(limb);
  // A lit strip down the left of the trunk, inside its outline.
  const highlight = limb([[-4, -50, 4], [-6, -60, 3.6], [-13, -76, 3.4], [-18.5, -92, 3], [-14, -108, 2.6], [-3, -122, 2.2], [3, -138, 1.8], [-1, -152, 1.2]]);
  const roots = `<path d="M-10 -46 Q-20 -48 -30 -47 Q-20 -51 -9 -52 Z M10 -46 Q22 -48 32 -46 Q22 -51 9 -52 Z" fill="#4d3524"/>`;
  return `<g class="bonsai" transform="translate(${x} ${y}) scale(${k})">
    <ellipse cx="0" cy="2" rx="64" ry="6" fill="rgba(40,20,5,.28)"/>
    <g class="btree">${branches.map((b) => `<path d="${b.d}" fill="#53392a"/>`).join('')}
    <path d="${trunk.d}" fill="#5a3f2a"/>${roots}
    <path d="${highlight.d}" fill="#8a6646" opacity=".55"/>
    ${pad(-52, -114, 26, 13)}${pad(40, -136, 28, 14)}${pad(30, -162, 19, 10)}${pad(-26, -167, 18, 9.5)}${pad(-2, -180, 26, 14)}</g>
    <path d="M-60 -48 H60 L54 -14 H-54 Z" fill="#2f5d73"/>
    <path d="M-60 -48 H60 L59 -41 H-59 Z" fill="#4f86a0"/>
    <path d="M-54 -14 H54 L52 -8 H-52 Z" fill="#244a5c"/>
    <rect x="-48" y="-8" width="12" height="8" rx="2" fill="#244a5c"/><rect x="36" y="-8" width="12" height="8" rx="2" fill="#244a5c"/>
    <path d="M-54 -38 Q0 -30 54 -38" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3"/>
    <ellipse cx="0" cy="-48" rx="58" ry="5" fill="#3b2a1b"/>
    <ellipse cx="-24" cy="-49" rx="20" ry="3.4" fill="#5d8a35"/><ellipse cx="26" cy="-49" rx="17" ry="3.1" fill="#6f9b3f"/>
    <circle cx="38" cy="-50" r="2.6" fill="#9a9488"/><circle cx="-40" cy="-50" r="2" fill="#9a9488"/>
  </g>`;
}

// A model aluminium canoe on two little wooden cradles, seen side on: silver hull, one blue stripe and
// rivets. The outline follows a classic canoe silhouette: a long, nearly flat bottom, full rounded ends
// that rise into upturned pointed tips, and a gunwale that sags gently through the middle.
function canoeSVG(cx, y, k = 1) {
  const hull = 'M-108 -51 C-100 -36 -90 -28 -70 -26 C-40 -24 40 -24 70 -26 C90 -28 100 -36 108 -51'
    + ' C114 -40 120 -26 116 -15 C111 -4 97 0 80 0 L-80 0 C-97 0 -111 -4 -116 -15 C-120 -26 -114 -40 -108 -51 Z';
  const gunwale = (dy) => `M-104 ${-47 + dy} C-97 ${-35 + dy} -88 ${-28 + dy} -70 ${-26 + dy} C-40 ${-24 + dy} 40 ${-24 + dy} 70 ${-26 + dy} C88 ${-28 + dy} 97 ${-35 + dy} 104 ${-47 + dy}`;
  let rivets = '';
  for (let x = -84; x <= 84; x += 8) rivets += `<circle cx="${x}" cy="${(-21.6 - 2.2 * Math.pow(Math.abs(x) / 84, 4)).toFixed(1)}" r=".75" fill="#79818a"/>`;
  for (const rx of [-60, -30, 0, 30, 60]) for (let yy = -17; yy <= -3; yy += 4.6) rivets += `<circle cx="${rx}" cy="${yy.toFixed(1)}" r=".65" fill="#8b929a"/>`;
  return `<g class="canoe" transform="translate(${cx} ${y}) scale(${k})">
    <defs><linearGradient id="hullg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9ecee"/><stop offset=".3" stop-color="#d3d8dc"/><stop offset=".55" stop-color="#f4f6f7"/><stop offset=".8" stop-color="#b9c0c6"/><stop offset="1" stop-color="#8e969d"/></linearGradient></defs>
    <ellipse cx="0" cy="1" rx="104" ry="4.5" fill="rgba(40,20,5,.25)"/>
    <path d="${hull}" fill="url(#hullg)" stroke="#7d858c" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="${gunwale(0)}" fill="none" stroke="#8f979e" stroke-width="2.4" stroke-linecap="round"/>
    <path d="${gunwale(-0.9)}" fill="none" stroke="#f7f8f9" stroke-width=".9"/>
    <path d="M-104 -12 C-98 -5 -90 -2.4 -78 -2.4 H78 C90 -2.4 98 -5 104 -12" fill="none" stroke="#7d858c" stroke-width="1.6"/>
    <path d="M-86 -19 C-60 -17.6 60 -17.6 86 -19" fill="none" stroke="#2f5fb3" stroke-width="1.7"/>
    ${rivets}
    <path d="M-72 1 L-70 -7 Q-57 -4 -44 -5 L-42 1 Z M42 1 L44 -5 Q57 -4 70 -7 L72 1 Z" fill="#7a4a24"/>
    <path d="M-72 1 H-44 M44 1 H72" stroke="#5a3417" stroke-width="2"/>
  </g>`;
}

// A baseball on a little wooden display stand. The seam is the real baseball curve traced on a
// sphere and turned to a good angle, with its 108 red stitches drawn in 3D so they shrink, turn and
// fade as the seam wraps round. Leather grain, soft shading and a highlight finish it.
function baseballSVG(x, y, o = {}) {
  const R = o.r || 23, rx = o.rx ?? 0.3, ry = o.ry ?? -0.4, rz = o.rz ?? 1.2, uid = o.uid || 'bb';
  const rot = (p) => {
    let [a, b, c] = p;
    [b, c] = [b * Math.cos(rx) - c * Math.sin(rx), b * Math.sin(rx) + c * Math.cos(rx)];
    [a, c] = [a * Math.cos(ry) + c * Math.sin(ry), -a * Math.sin(ry) + c * Math.cos(ry)];
    [a, b] = [a * Math.cos(rz) - b * Math.sin(rz), a * Math.sin(rz) + b * Math.cos(rz)];
    return [a, b, c];
  };
  // The classic baseball seam: a curve that winds round the sphere in two lobes.
  const A = 0.7, B = 0.3, C = 2 * Math.sqrt(A * B);
  const seam = (t) => { const p = [A * Math.cos(t) + B * Math.cos(3 * t), A * Math.sin(t) - B * Math.sin(3 * t), C * Math.sin(2 * t)]; const l = Math.hypot(...p); return rot(p.map((v) => v / l)); };
  const N = 432, P = Array.from({ length: N }, (_, i) => seam((i / N) * Math.PI * 2));
  const f = (n) => n.toFixed(2);
  // Visible runs of the seam line (z > 0 faces you).
  let runs = [], cur = [];
  P.forEach((p) => { if (p[2] > 0.02) cur.push(p); else if (cur.length) { runs.push(cur); cur = []; } });
  if (cur.length) { if (runs.length && P[0][2] > 0.02) runs[0] = cur.concat(runs[0]); else runs.push(cur); }
  const line = runs.map((r) => 'M' + r.map((p) => `${f(p[0] * R)} ${f(p[1] * R)}`).join(' L')).join(' ');
  // 108 stitches, each a V crossing the seam, drawn in 3D so they turn with the ball.
  let st = '', holes = '';
  for (let k = 0; k < 108; k++) {
    const i = Math.round((k / 108) * N), p = P[i], q = P[(i + 1) % N], m = P[(i - 1 + N) % N];
    if (p[2] < 0.1) continue;
    const T = [q[0] - m[0], q[1] - m[1], q[2] - m[2]], tl = Math.hypot(...T), t = T.map((v) => v / tl);
    const b = [p[1] * t[2] - p[2] * t[1], p[2] * t[0] - p[0] * t[2], p[0] * t[1] - p[1] * t[0]];
    const w = 0.105, bk = 0.06;
    const e1 = [p[0] + b[0] * w - t[0] * bk, p[1] + b[1] * w - t[1] * bk], e2 = [p[0] - b[0] * w - t[0] * bk, p[1] - b[1] * w - t[1] * bk];
    const d = `M${f(e1[0] * R)} ${f(e1[1] * R)} L${f(p[0] * R)} ${f(p[1] * R)} L${f(e2[0] * R)} ${f(e2[1] * R)}`;
    const z = p[2], op = (0.35 + 0.65 * z).toFixed(2);
    st += `<path d="${d}" stroke="#8e1418" stroke-width="${f(1.5 * (0.5 + z / 2))}" opacity="${op}"/><path d="${d}" stroke="#e0383a" stroke-width="${f(0.8 * (0.5 + z / 2))}" opacity="${op}" transform="translate(-.25 -.3)"/>`;
    holes += `<circle cx="${f(e1[0] * R)}" cy="${f(e1[1] * R)}" r="${f(0.42 * z)}"/><circle cx="${f(e2[0] * R)}" cy="${f(e2[1] * R)}" r="${f(0.42 * z)}"/>`;
  }
  return `<g class="baseball" transform="translate(${x} ${y})">
    <defs>
      <radialGradient id="${uid}g" cx=".34" cy=".28" r=".85"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#f7f2e8"/><stop offset=".72" stop-color="#e2d9c7"/><stop offset="1" stop-color="#b8ab92"/></radialGradient>
      <radialGradient id="${uid}s" cx=".75" cy=".8" r=".6"><stop offset="0" stop-color="#7a6a50" stop-opacity=".32"/><stop offset="1" stop-color="#7a6a50" stop-opacity="0"/></radialGradient>
      <filter id="${uid}t" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .28  0 0 0 .22 0"/></filter>
      <filter id="${uid}b"><feGaussianBlur stdDeviation="1.6"/></filter>
      <clipPath id="${uid}c"><circle r="${R}"/></clipPath>
      <linearGradient id="${uid}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6234"/><stop offset="1" stop-color="#5a3216"/></linearGradient>
    </defs>
    <ellipse cx="5" cy="0.5" rx="${R + 9}" ry="4.5" fill="rgba(40,20,5,.32)" filter="url(#${uid}b)"/>
    <path d="M-16 0 L-12.5 -7 H12.5 L16 0 Z" fill="url(#${uid}w)"/><ellipse cx="0" cy="-7" rx="12.5" ry="2.2" fill="#3e220e"/><path d="M-16 0 H16" stroke="#3e220e" stroke-width="1"/>
    <g transform="translate(0 ${-7 - R + 4.5})">
      <circle r="${R}" fill="url(#${uid}g)"/>
      <g clip-path="url(#${uid}c)">
        <rect x="${-R}" y="${-R}" width="${2 * R}" height="${2 * R}" filter="url(#${uid}t)"/>
        <path d="${line}" fill="none" stroke="rgba(120,95,65,.45)" stroke-width="1.6" stroke-linecap="round"/>
        <path d="${line}" fill="none" stroke="rgba(255,255,255,.7)" stroke-width=".6" transform="translate(-.5 -.6)"/>
        <g fill="rgba(90,60,40,.55)">${holes}</g>
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">${st}</g>
        <circle r="${R}" fill="url(#${uid}s)"/>
        <ellipse cx="${-R * 0.34}" cy="${-R * 0.42}" rx="${R * 0.3}" ry="${R * 0.17}" fill="#fff" opacity=".75" transform="rotate(-32 ${-R * 0.34} ${-R * 0.42})" filter="url(#${uid}b)"/>
      </g>
      <circle r="${R - 0.4}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".8" stroke-dasharray="0 ${R * 3.2} ${R * 1.6} 100" transform="rotate(150)"/>
      <circle r="${R}" fill="none" stroke="rgba(100,80,50,.4)" stroke-width=".7"/>
    </g>
  </g>`;
}

function bookcaseSVG(games) {
  const W = 360, H = 820;
  // Leaning side rails, wider apart at the floor, like the real one.
  const railL = (y) => 34 - (y / H) * 18, railR = (y) => W - railL(y), RW = 16;
  const inL = (y) => railL(y) + RW / 2, inR = (y) => railR(y) - RW / 2;
  const shelves = [70, 174, 420, 584, 702]; // top back rail, then shelf tops; the last is the cabinet top
  const wood = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  let s = `<svg class="bookcase" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><defs>
    ${wood('wtop', '#c27b40', '#a8642f')}${wood('wfront', '#9a5828', '#6f3b17')}${wood('wcab', '#a8632f', '#7a4219')}${wood('wdraw', '#b56d35', '#94552a')}
    <linearGradient id="wrail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6e3c19"/><stop offset=".45" stop-color="#b0692f"/><stop offset="1" stop-color="#7e461c"/></linearGradient>
    <linearGradient id="bay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(60,40,20,.16)"/><stop offset=".25" stop-color="rgba(60,40,20,.06)"/><stop offset="1" stop-color="rgba(60,40,20,.03)"/></linearGradient>
    <pattern id="grain" width="40" height="8" patternUnits="userSpaceOnUse"><path d="M0 4 Q10 2 20 4 T40 4" stroke="rgba(60,30,10,.14)" fill="none"/></pattern>
  </defs>`;
  // Shadow the bookcase casts on the wall, and the open bays.
  s += `<path d="M${railL(10) + 14} 20 H${railR(10) + 4} L${railR(H) + 10} ${H - 6} H${railL(H) + 14} Z" fill="rgba(60,40,20,.07)"/>`;
  for (let i = 1; i < shelves.length; i++) {
    const y0 = shelves[i - 1] + (i === 1 ? 0 : 16), y1 = shelves[i];
    s += `<path d="M${inL(y0)} ${y0} H${inR(y0)} L${inR(y1)} ${y1} H${inL(y1)} Z" fill="url(#bay)"/>`;
  }
  // Back posts and the thin back rail under each shelf (you see them through the open shelving).
  s += `<rect x="${inL(300) + 6}" y="${shelves[1]}" width="9" height="${shelves[4] - shelves[1]}" fill="#7a431c" opacity=".55"/><rect x="${inR(300) - 15}" y="${shelves[1]}" width="9" height="${shelves[4] - shelves[1]}" fill="#7a431c" opacity=".55"/>`;
  // Top back rail with the rounded post tops above it.
  s += `<rect x="${inL(70) - 2}" y="64" width="${inR(70) - inL(70) + 4}" height="12" rx="3" fill="url(#wfront)"/>`;
  // Shelf boards: a lit top surface with depth, then the front edge.
  const board = (y, isCab) => {
    const l = inL(y) - 4, r = inR(y) + 4, d = 10;
    return `<path d="M${l + 6} ${y - d} H${r - 6} L${r} ${y} H${l} Z" fill="url(#wtop)"/><path d="M${l + 6} ${y - d} H${r - 6} L${r} ${y} H${l} Z" fill="url(#grain)"/>
      ${isCab ? '' : `<rect x="${l}" y="${y}" width="${r - l}" height="14" rx="2" fill="url(#wfront)"/><rect x="${l}" y="${y + 14}" width="${r - l}" height="6" fill="rgba(50,25,8,.18)"/>`}`;
  };
  // Items stand on shelves: games from the left of the second shelf, the bonsai in the open space.
  const items = { 2: [], 3: [], 4: [] };
  games.forEach((g, i) => items[g.shelf || (i < 5 ? 2 : 4)].push(g));
  const bonsaiShelf = 3; // the bonsai stands at the right end of The Crew's shelf
  const itemSVG = (shelf) => {
    const y = shelves[shelf] - 4;
    let x = inL(y) + 14, out = '';
    for (const g of items[shelf] || []) {
      if (g.flat) {
        // Lying on its side: the spine faces out, reading left to right.
        const L = g.h, T = g.w, top = y - T;
        out += `<a href="${g.href}" class="gbox" aria-label="Open ${esc(g.title)} ${esc(g.sub || '')}"><g>
          <ellipse cx="${x + L / 2 + 3}" cy="${y + 1}" rx="${L / 2 + 6}" ry="3.5" fill="rgba(40,20,5,.3)"/>
          <path d="M${x + 2} ${top - 6} H${x + L + 6} L${x + L} ${top} H${x} Z" fill="${g.dark}"/>
          <path d="M${x + L} ${top} L${x + L + 6} ${top - 6} V${y - 5} L${x + L} ${y} Z" fill="${g.dark}" opacity=".85"/>
          <rect x="${x}" y="${top}" width="${L}" height="${T}" rx="2" fill="${g.color}"/>
          <rect x="${x}" y="${top}" width="${L}" height="${T}" rx="2" fill="url(#grain)" opacity=".35"/>
          <rect x="${x + L - 14}" y="${top}" width="14" height="${T}" fill="${g.accent}" opacity=".9"/>
          <image href="${g.icon}" x="${x + 4}" y="${top + 4}" width="${T - 8}" height="${T - 8}"/>
          <text x="${x + T + 2}" y="${top + T / 2 + 1}" font-family="Oswald, sans-serif" font-weight="600" font-size="15" letter-spacing="1.5" fill="${g.ink}">${esc(g.title.toUpperCase())}</text>
          <text x="${x + T + 2}" y="${top + T / 2 + 12}" font-family="Oswald, sans-serif" font-size="7.5" letter-spacing="1.6" fill="${g.accent}">${esc((g.sub || '').toUpperCase())}</text>
          <g class="gbadge" data-badge="${g.id}" transform="translate(${x + L + 2} ${top - 4})"></g>
        </g></a>`;
        x += L + 12;
        continue;
      }
      const h = g.h, w = g.w, top = y - h;
      out += `<a href="${g.href}" class="gbox" aria-label="Open ${esc(g.title)} ${esc(g.sub || '')}"><g>
        <ellipse cx="${x + w / 2 + 3}" cy="${y + 1}" rx="${w / 2 + 6}" ry="3.5" fill="rgba(40,20,5,.3)"/>
        <path d="M${x + 2} ${top - 6} H${x + w + 6} L${x + w} ${top} H${x} Z" fill="${g.dark}"/>
        <path d="M${x + w} ${top} L${x + w + 6} ${top - 6} V${y - 5} L${x + w} ${y} Z" fill="${g.dark}" opacity=".85"/>
        <rect x="${x}" y="${top}" width="${w}" height="${h}" rx="2" fill="${g.color}"/>
        <rect x="${x}" y="${top}" width="${w}" height="${h}" rx="2" fill="url(#grain)" opacity=".35"/>
        <rect x="${x}" y="${top}" width="5" height="${h}" fill="rgba(255,255,255,.08)"/>
        <rect x="${x}" y="${y - 16}" width="${w}" height="16" fill="${g.accent}" opacity=".9"/>
        <image href="${g.icon}" x="${x + (w - Math.min(38, w - 6)) / 2}" y="${top + 7}" width="${Math.min(38, w - 6)}" height="${Math.min(38, w - 6)}"/>
        <text transform="translate(${x + w / 2 + (g.sub ? -(w < 50 ? 2 : 3) : (w < 50 ? 4.5 : 6.5))} ${y - 22}) rotate(-90)" font-family="Oswald, sans-serif" font-weight="600" font-size="${w < 50 ? 13 : 19}" letter-spacing="2" fill="${g.ink}" textLength="${w < 50 ? h - 64 : h - 82}" lengthAdjust="spacingAndGlyphs">${esc(g.title.toUpperCase())}</text>
        <text transform="translate(${x + w / 2 + (w < 50 ? 9 : 12)} ${y - 22}) rotate(-90)" font-family="Oswald, sans-serif" font-size="${w < 50 ? 7.5 : 10}" letter-spacing="${w < 50 ? 1.4 : 3}" fill="${g.accent}">${esc((g.sub || '').toUpperCase())}</text>
        <g class="gbadge" data-badge="${g.id}" transform="translate(${x + w + 2} ${top - 4})"></g>
      </g></a>`;
      x += w + 8;
    }
    // A baseball at the left end of the bottom shelf, just above the drawer.
    if (shelf === 4) out += baseballSVG(inR(y) - 40, y); // the baseball sits at the right end of the bottom shelf
    if (shelf === bonsaiShelf) out += bonsaiSVG(Math.max(inR(y) - 54, x + 58), y, 0.58);
    return out;
  };
  // The model canoe sits on the top shelf, in the middle.
  s += canoeSVG(W / 2, shelves[1] - 9, 0.72);
  for (let i = 1; i < 4; i++) s += board(shelves[i]) + itemSVG(i + 1);
  // Cabinet with one big drawer and a long dark pull, on short splayed feet.
  const cy = shelves[4], cl = inL(cy) - 4, cr = inR(H - 40) + 4;
  s += board(cy, true);
  s += `<path d="M${cl} ${cy} H${inR(cy) + 4} L${cr} ${H - 40} H${inL(H - 40) - 4} Z" fill="url(#wcab)"/>
    <rect x="${cl + 12}" y="${cy + 12}" width="${cr - cl - 24}" height="${H - 40 - cy - 26}" rx="3" fill="#3a2010" opacity=".75"/>
    <g class="drawerbtn" id="drawer" role="button" tabindex="0" aria-label="Settings">
    <rect x="${cl + 12}" y="${cy + 12}" width="${cr - cl - 24}" height="${H - 40 - cy - 26}" rx="3" fill="url(#wdraw)" stroke="rgba(60,30,10,.45)" stroke-width="2"/>
    <rect x="${cl + 12}" y="${cy + 12}" width="${cr - cl - 24}" height="${H - 40 - cy - 26}" rx="3" fill="url(#grain)"/>
    <rect x="${(cl + cr) / 2 - 52}" y="${(cy + H - 40) / 2 + 6}" width="104" height="8" rx="4" fill="#2f2119"/><rect x="${(cl + cr) / 2 - 52}" y="${(cy + H - 40) / 2 + 6}" width="104" height="3" rx="2" fill="#5a4436"/>
    <g transform="translate(${(cl + cr) / 2} ${(cy + H - 40) / 2 - 14})"><rect x="-30" y="-9" width="60" height="16" rx="2" fill="#c9a24a" stroke="#8a6a24" stroke-width="1.2"/><rect x="-27" y="-6.5" width="54" height="11" rx="1" fill="#efe3c2"/><text y="2.6" text-anchor="middle" font-family="Oswald, sans-serif" font-size="8" letter-spacing="1.6" fill="#4a3a20">SETTINGS</text><circle cx="-33" cy="-1" r="1.6" fill="#8a6a24"/><circle cx="33" cy="-1" r="1.6" fill="#8a6a24"/></g>
    </g>
    <rect x="${inL(H - 40) - 4}" y="${H - 42}" width="${cr - inL(H - 40) + 4}" height="8" fill="#6f3b17"/>
    <path d="M${inL(H - 34) + 8} ${H - 34} h14 l2 26 h-12 Z" fill="#7a421b"/><path d="M${inR(H - 34) - 22} ${H - 34} h14 l-4 26 h-12 Z" fill="#7a421b"/>`;
  // The side rails go in front of everything, with rounded tops.
  const rail = (f) => `<path d="M${f(14) - RW / 2} 22 Q${f(14)} 8 ${f(14) + RW / 2} 22 L${f(H) + RW / 2} ${H - 8} Q${f(H)} ${H - 2} ${f(H) - RW / 2} ${H - 8} Z" fill="url(#wrail)"/>`;
  s += rail(railL) + rail(railR);
  s += `<ellipse cx="${W / 2}" cy="${H - 4}" rx="${W / 2 - 10}" ry="6" fill="rgba(40,30,20,.18)"/>`;
  return s + '</svg>';
}

// The bookcase is sized to the visible screen. iPhone can report the wrong height for a moment
// when the Home Screen app opens, so it is measured again as the screen settles.
function fitShelf() {
  const svg = document.querySelector('svg.bookcase');
  if (!svg) return;
  const room = svg.parentElement, cs = getComputedStyle(room);
  const h = (window.visualViewport?.height || innerHeight) - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 8;
  const w = Math.min(room.clientWidth * 0.94, 420, (h * 360) / 820);
  svg.style.width = Math.max(200, w) + 'px';
}
addEventListener('resize', fitShelf);
window.visualViewport?.addEventListener('resize', fitShelf);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function renderShelf() {
  document.body.classList.add('onshelf');
  $app.innerHTML = `<div class="room">${bookcaseSVG(SHELF_GAMES)}</div>`;
  window.scrollTo(0, 0);
  fitShelf();
  [60, 250, 600, 1200].forEach((t) => setTimeout(fitShelf, t));
  document.querySelectorAll('svg.bookcase .gbox').forEach((a) => (a.onclick = (e) => {
    e.preventDefault();
    const g = SHELF_GAMES.find((x) => x.href === a.getAttribute('href'));
    pullFromShelf(a, g);
  }));
  // Tap the bonsai and it shakes a little, like brushing past it.
  const tree = document.querySelector('svg.bookcase .bonsai');
  if (tree) tree.onclick = () => {
    if (reduceMotion()) return;
    const t = tree.querySelector('.btree');
    t.getAnimations().forEach((x) => x.cancel());
    t.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-3.2deg)' }, { transform: 'rotate(2.6deg)' }, { transform: 'rotate(-1.8deg)' }, { transform: 'rotate(1deg)' }, { transform: 'rotate(-.4deg)' }, { transform: 'rotate(0)' }], { duration: 900, easing: 'ease-out' });
  };
  // Tap the baseball: it hops, then opens the attack animation lab (a hidden page for testing effects).
  const ball = document.querySelector('svg.bookcase .baseball');
  if (ball) {
    ball.style.cursor = 'pointer';
    ball.onclick = () => {
      if (reduceMotion()) { location.href = 'fxlab.html'; return; }
      const [x, y] = (ball.getAttribute('transform').match(/-?[\d.]+/g) || [0, 0]).map(Number);
      const at = (dy) => ({ transform: `translate(${x}px, ${y + dy}px)` });
      const a = ball.animate([at(0), at(-16), at(0), at(-5), at(0)], { duration: 520, easing: 'ease-out' });
      a.onfinish = () => { location.href = 'fxlab.html'; };
    };
  }
  const d = document.getElementById('drawer');
  const open = () => {
    d.classList.remove('opening'); void d.getBoundingClientRect(); d.classList.add('opening');
    setTimeout(openSettings, 380);
  };
  d.onclick = open;
  if (player) shelfBadges();
  d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
}

// Tapping a game: the box tips forward off the shelf, comes up to you and turns, then opens
// out to fill the screen in its own colour, and the game's lobby rises into view.
async function pullFromShelf(a, g) {
  if (document.body.classList.contains('pulling')) return;
  const go = () => { location.hash = g.href; };
  const box = a.querySelector('g');
  if (!box || reduceMotion()) return go();
  document.body.classList.add('pulling');
  // A copy of the box exactly as drawn on the shelf flies off it (without its shadow or badge), so it
  // looks the same whatever its size; the one on the shelf leaves an empty space.
  const copy = box.cloneNode(true);
  copy.querySelectorAll('ellipse, .gbadge').forEach((e) => e.remove());
  const hide = [...box.querySelectorAll('ellipse, .gbadge')];
  hide.forEach((e) => (e.style.display = 'none'));
  const bb = box.getBBox(), r = box.getBoundingClientRect();
  hide.forEach((e) => (e.style.display = ''));
  const grain = box.ownerSVGElement.querySelector('#grain');
  const fly = document.createElement('div');
  fly.className = 'flybox';
  fly.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  fly.innerHTML = `<svg viewBox="${bb.x} ${bb.y} ${bb.width} ${bb.height}" width="100%" height="100%" preserveAspectRatio="none"><defs>${grain ? grain.outerHTML : ''}</defs>${copy.outerHTML}</svg>`;
  document.body.appendChild(fly);
  box.style.visibility = 'hidden';
  const cx = innerWidth / 2 - (r.left + r.width / 2), cy = innerHeight / 2 - (r.top + r.height / 2);
  // 1. Tip it forward and slide it up off the shelf.
  await fly.animate([
    { transform: 'translate(0,0) rotate(0)' },
    { transform: 'translate(-2px,6px) rotate(3deg)', offset: 0.3 },
    { transform: `translate(${r.width * 0.3}px,-${r.height * 0.22}px) rotate(-10deg) scale(1.08)` },
  ], { duration: 420, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' }).finished;
  // 2. Bring it to you and turn it to face you.
  await fly.animate([
    { transform: `translate(${r.width * 0.3}px,-${r.height * 0.22}px) rotate(-10deg) scale(1.08)` },
    { transform: `translate(${cx}px,${cy}px) rotate(90deg) scale(${Math.min(2.4, (innerWidth * 0.82) / r.height).toFixed(2)})` },
  ], { duration: 560, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).finished;
  // 3. The lid comes off: its colour opens out to fill the screen.
  const cover = document.createElement('div');
  cover.className = 'flycover';
  cover.style.cssText = `--c:${g.color};--x:${innerWidth / 2}px;--y:${innerHeight / 2}px`;
  document.body.appendChild(cover);
  const at = `at ${innerWidth / 2}px ${innerHeight / 2}px`;
  await cover.animate([{ clipPath: `circle(0px ${at})` }, { clipPath: `circle(${Math.hypot(innerWidth, innerHeight)}px ${at})` }], { duration: 420, easing: 'ease-in', fill: 'forwards' }).finished;
  fly.remove();
  go();
  await new Promise((res) => setTimeout(res, 60));
  // 4. The lobby rises in as the colour fades away.
  $app.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' });
  await cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' }).finished;
  cover.remove();
  document.body.classList.remove('pulling');
}

// A red badge on a game's box when a challenge or your move is waiting in it.
const badgeSVG = (n) => `<circle r="13" fill="#c8321f" stroke="#fff" stroke-width="2.5"/><text y="5" text-anchor="middle" font-family="Oswald, sans-serif" font-size="15" font-weight="600" fill="#fff">${n}</text>`;
async function shelfBadges() {
  const me = player.id;
  acqBadge(sb, me).then((k) => { const a = document.querySelector('[data-badge="acquire"]'); if (a && k) a.innerHTML = badgeSVG(k); }).catch(() => {});
  crewBadge(sb, me).then((k) => { const a = document.querySelector('[data-badge="crew"]'); if (a && k) a.innerHTML = badgeSVG(k); }).catch(() => {});
  carcBadge(sb, me).then((k) => { const a = document.querySelector('[data-badge="carcassonne"]'); if (a && k) a.innerHTML = badgeSVG(k); }).catch(() => {});
  const { data: games } = await sb.from('games').select('id, status, phase, active_side, us_player, de_player, invited_player').or(`us_player.eq.${me},de_player.eq.${me},invited_player.eq.${me}`).neq('status', 'over');
  if (!games) return;
  const act = games.filter((g) => g.status === 'active' && g.us_player !== g.de_player);
  const ids = act.filter((g) => g.phase === 'bid').map((g) => g.id);
  const { data: vrows } = ids.length ? await sb.from('game_views').select('game_id, view').in('game_id', ids).eq('user_id', me) : { data: [] };
  const bidDone = Object.fromEntries((vrows || []).map((r) => [r.game_id, !!r.view?.bids?.mineDone]));
  const n = games.filter((g) => g.status === 'waiting' && g.invited_player === me).length
    + act.filter((g) => (g.phase === 'bid' ? !bidDone[g.id] : g.active_side === (g.us_player === me ? 'US' : 'DE'))).length;
  const b = document.querySelector('[data-badge="undaunted"]');
  if (b && n) b.innerHTML = `<circle r="13" fill="#c8321f" stroke="#fff" stroke-width="2.5"/><text y="5" text-anchor="middle" font-family="Oswald, sans-serif" font-size="15" font-weight="600" fill="#fff">${n}</text>`;
}

// Everything that used to be in the top bar or the lobby lives in the drawer.
// The settings live in the bookcase drawer: a wooden tray seen from above, with the settings on a
// card and spare pieces from old games rattling around it. They jostle as the drawer slides open,
// and again when you tap the tray.
const DRAWER_PARTS = [ // [kind, colour, right px, top px, rotation, size]: a small heap in the back right corner
  ['meeple', '#c8392e', 14, 10, -18, 34], ['die', '#f7f3ea', 46, 8, 14, 28], ['disc', '#e8c35a', 30, 38, 0, 26],
  ['cube', '#2f6fd6', 66, 30, 8, 20], ['meeple', '#3f9b45', 6, 48, 24, 28], ['die', '#c8392e', 52, 50, -12, 24], ['pawn', '#8d6ad6', 84, 10, 0, 28],
];
function drawerPart([kind, col, , , , size]) {
  const dk = `rgba(0,0,0,.28)`;
  switch (kind) {
    case 'meeple': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="M12 2.5a3.6 3.6 0 0 1 3.6 3.6c0 1-.4 1.8-1 2.4 3.2.6 7.4 2 7.4 3.8 0 1-1.6 1.3-3.6 1l2.3 6.4c.3.9-.3 1.8-1.3 1.8h-3.6L12 16.4l-3.8 5.1H4.6c-1 0-1.6-.9-1.3-1.8L5.6 13.3c-2 .3-3.6 0-3.6-1 0-1.8 4.2-3.2 7.4-3.8-.6-.6-1-1.4-1-2.4A3.6 3.6 0 0 1 12 2.5z" fill="${col}" stroke="${dk}" stroke-width=".8"/><path d="M9.6 4.4c.8-.9 2.4-1.1 3.3-.4" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1" stroke-linecap="round"/></svg>`;
    case 'die': {
      const pip = col === '#f7f3ea' ? '#2b2b2b' : '#fff';
      return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><rect x="2.5" y="4.5" width="17" height="17" rx="3.5" fill="${dk}"/><rect x="2" y="2" width="18" height="18" rx="3.5" fill="${col}" stroke="${dk}" stroke-width=".7"/>${[[6.5, 6.5], [11, 11], [15.5, 15.5], [15.5, 6.5], [6.5, 15.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${pip}"/>`).join('')}</svg>`;
    }
    case 'cube': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="M12 2 L21 7 L21 17 L12 22 L3 17 L3 7 Z" fill="${col}"/><path d="M12 12 L21 7 L21 17 L12 22 Z" fill="rgba(0,0,0,.22)"/><path d="M12 12 L3 7 L12 2 L21 7 Z" fill="rgba(255,255,255,.22)"/></svg>`;
    case 'disc': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><ellipse cx="12" cy="14" rx="10" ry="8" fill="${dk}"/><ellipse cx="12" cy="12" rx="10" ry="8" fill="${col}"/><ellipse cx="12" cy="12" rx="6.5" ry="5" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.2" stroke-dasharray="2 1.6"/></svg>`;
    case 'pawn': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><ellipse cx="12" cy="20" rx="7" ry="2.6" fill="${dk}"/><path d="M7 20 C7 15 9.5 13 10 11 H14 C14.5 13 17 15 17 20 Z" fill="${col}"/><circle cx="12" cy="7.5" r="4.2" fill="${col}"/><circle cx="10.6" cy="6.2" r="1.3" fill="rgba(255,255,255,.45)"/></svg>`;
    case 'card': return `<svg viewBox="0 0 24 32" width="${size * 0.75}" height="${size}"><rect x="1.5" y="2.5" width="21" height="28" rx="2.5" fill="${dk}"/><rect x="1" y="1" width="21" height="28" rx="2.5" fill="#f3e9cf"/><rect x="3" y="3" width="17" height="24" rx="1.5" fill="${col}"/><path d="M11.5 9 v12 M5.5 15 h12" stroke="#f3e9cf" stroke-width="2.4"/></svg>`;
    case 'hex': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="M7 3.5 H17 L22 12.5 L17 21.5 H7 L2 12.5 Z" fill="${dk}" transform="translate(0 1.4)"/><path d="M7 3 H17 L22 12 L17 21 H7 L2 12 Z" fill="${col}"/><path d="M8 6 H16 L19.6 12 L16 18 H8 L4.4 12 Z" fill="#6f9b3f" opacity=".75"/><circle cx="11" cy="11" r="2.4" fill="#3a6526"/></svg>`;
  }
  return '';
}
// The pieces ride along with the drawer, then as it stops they carry on a few pixels into the back
// wall, bounce off once and settle. Timed to the drawer's slide (.dtray: .5s, slowing to a stop).
// A tap on the pile gives a small rattle.
function jostle(tray, opening) {
  if (reduceMotion()) return;
  tray.querySelectorAll('.dpart').forEach((p, i) => {
    const r = +p.dataset.r, k = 0.7 + (i % 3) * 0.15; // each piece a little different
    const at = (y, rot) => `translateY(${(y * k).toFixed(1)}px) rotate(${(r + rot * k).toFixed(1)}deg)`;
    if (opening) {
      p.animate([
        { offset: 0, transform: at(0, 0) },
        { offset: 0.2, transform: at(0, 0) },
        { offset: 0.4, transform: at(-10, 6) },
        { offset: 0.62, transform: at(3, -2.5) },
        { offset: 0.8, transform: at(-0.8, 0.8) },
        { offset: 1, transform: at(0, 0) },
      ], { duration: 820 + i * 25, easing: 'ease-out' });
    } else {
      p.animate([
        { transform: at(0, 0) }, { transform: at(-5, 7) }, { transform: at(2.5, -4) }, { transform: at(0, 0) },
      ], { duration: 380, delay: i * 18, easing: 'ease-out' });
    }
  });
}
function openSettings() {
  const parts = DRAWER_PARTS.map((d) => `<span class="dpart" data-r="${d[4]}" style="right:${d[2]}px;top:${d[3]}px;transform:rotate(${d[4]}deg)">${drawerPart(d)}</span>`).join('');
  $sheet.classList.add('drawersheet');
  openSheet(`<div class="dtray"><div class="dparts" aria-hidden="true">${parts}</div>
    <div class="dnote settings"><h2>Settings</h2>
    <div class="setrow"><div><span class="muted small">Playing as</span><b>${esc(player.name)}</b></div><button class="btn ghost small" id="swp">Switch player</button></div>
    <div class="alerts" id="alerts"></div></div>
    <div class="dfront"><button class="dpull" id="sclose" aria-label="Close the drawer"><span></span></button><span class="dlabel">Close the drawer</span></div></div>`, (sh) => {
    const tray = sh.querySelector('.dtray');
    sh.querySelector('#swp').onclick = () => { closeSheet(); choosePlayer(null); };
    sh.querySelector('#sclose').onclick = () => closeSheet();
    sh.querySelector('.dparts').onclick = () => jostle(tray, false);
    jostle(tray, true);
    renderAlerts();
  });
}

// ------------------------------------------------------------------ choose your player
// A small walnut-framed card that opens over the bookcase when this device has no player yet.
// Each player is a brass nameplate; a new name can be added at the bottom.
function closePicker(animate) {
  const el = document.getElementById('picker');
  if (!el) return Promise.resolve();
  if (!animate || reduceMotion()) { el.remove(); return Promise.resolve(); }
  el.classList.add('leaving');
  return new Promise((res) => setTimeout(() => { el.remove(); res(); }, 320));
}
async function renderPicker() {
  closePicker();
  const el = document.createElement('div');
  el.id = 'picker';
  el.className = 'pickwrap';
  el.innerHTML = `<div class="pickcard" role="dialog" aria-modal="true" aria-labelledby="pickh">
    <div class="pickin">
      <h2 id="pickh">Who's playing?</h2>
      <p class="picksub">Pick your name. This device will remember you.</p>
      <div class="plates" id="players"><p class="pickmuted">Loading…</p></div>
      <div class="pickadd"><label for="pname">New player</label>
        <div class="pickrow"><input id="pname" maxlength="24" placeholder="Your name" autocomplete="nickname"><button id="padd">Add</button></div>
        <div class="pickerr" id="perr"></div></div>
    </div></div>`;
  document.body.appendChild(el);
  const { data, error } = await sb.from('players').select('id, name').order('name');
  const box = el.querySelector('#players');
  if (error) { box.innerHTML = `<p class="pickerr">${esc(error.message)}</p>`; return; }
  box.innerHTML = data.map((p) => `<button class="plate" data-pid="${p.id}"><span>${esc(p.name)}</span></button>`).join('');
  box.querySelectorAll('[data-pid]').forEach((b) => (b.onclick = () => {
    b.classList.add('picked');
    choosePlayer(data.find((p) => p.id === b.dataset.pid));
  }));
  const add = async () => {
    const name = el.querySelector('#pname').value.trim();
    const err = el.querySelector('#perr');
    err.textContent = '';
    if (!name) { err.textContent = 'Enter a name.'; return; }
    if (data.some((p) => p.name.toLowerCase() === name.toLowerCase())) { err.textContent = 'That name is already here. Tap it above.'; return; }
    const { data: row, error: e2 } = await sb.from('players').insert({ name }).select('id, name').single();
    if (e2) { err.textContent = /duplicate|unique/i.test(e2.message) ? 'That name is already taken.' : e2.message; return; }
    choosePlayer(row);
  };
  el.querySelector('#padd').onclick = add;
  el.querySelector('#pname').onkeydown = (e) => { if (e.key === 'Enter') add(); };
}

// ------------------------------------------------------------------ lobby
// ------------------------------------------------------------------ app install and turn alerts
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let swReg = null;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then((r) => (swReg = r)).catch(() => {});

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function currentSub() {
  const reg = swReg || (await navigator.serviceWorker?.ready);
  return reg ? reg.pushManager.getSubscription() : null;
}
// This device's alerts follow whoever is picked here. Sent on every start and every switch, so a
// phone that once played as someone else never keeps getting their alerts.
async function syncPush() {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const sub = await currentSub();
    if (sub && player) await call({ op: 'pushsub', sub: sub.toJSON() });
  } catch {}
}
syncPush();
async function renderAlerts() {
  const el = document.getElementById('alerts');
  if (!el) return;
  const pushOK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let html = '<h2>Turn alerts</h2>';
  if (isIOS() && !isStandalone()) {
    html += `<p>Get a notification when it is your turn. On iPhone, alerts work once the game is on your Home Screen:</p>
      <ol><li>Tap the Share button in Safari.</li><li>Choose Add to Home Screen, then Add.</li><li>Open the game from the new icon and turn alerts on in the drawer.</li></ol>`;
  } else if (!pushOK) {
    html += '<p class="muted">This browser cannot show notifications.</p>';
  } else if (Notification.permission === 'denied') {
    html += '<p>Notifications are blocked for this site. Turn them back on in your phone or browser settings, then reload.</p>';
  } else {
    const sub = await currentSub().catch(() => null);
    if (sub && Notification.permission === 'granted') {
      // Keep the server's copy in step with this device (for example after switching player).
      call({ op: 'pushsub', sub: sub.toJSON() }).catch(() => {});
      html += `<p class="on">Alerts are on for this device.</p><div class="row"><button class="btn ghost small" id="testpush">Send a test</button><button class="btn ghost small" id="pushoff">Turn off</button></div>`;
    } else {
      html += `<p>Get a notification on this device when it is your turn or a new round starts.</p><button class="btn us" id="pushon">Turn on turn alerts</button>`;
    }
  }
  el.innerHTML = html;
  const on = document.getElementById('pushon');
  if (on) on.onclick = async () => {
    on.disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error('Notifications were not allowed.');
      const reg = swReg || (await navigator.serviceWorker.ready);
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
      await call({ op: 'pushsub', sub: sub.toJSON() });
      toast('Turn alerts are on.');
    } catch (e) { toast(e.message); }
    renderAlerts();
  };
  const off = document.getElementById('pushoff');
  if (off) off.onclick = async () => {
    const sub = await currentSub();
    if (sub) { await call({ op: 'pushoff', endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    renderAlerts();
  };
  const test = document.getElementById('testpush');
  if (test) test.onclick = async () => {
    test.disabled = true;
    try { await call({ op: 'testpush' }); toast('Test sent. It should arrive in a few seconds.'); } catch (e) { toast(e.message); }
    test.disabled = false;
  };
}

// ------------------------------------------------------------------ the Undaunted lobby (War Room)
// A small map of a scenario drawn from its real tiles, for cards and the header.
const miniCache = new Map();
function miniMap(n, maxW, maxH) {
  const key = `${n}:${maxW}:${maxH}`;
  if (miniCache.has(key)) return miniCache.get(key);
  const sc = E.SCENARIOS[n], h = sc.orient === 'h';
  const pos = {};
  for (const t of sc.tiles) pos[t.id] = h ? { x: (t.row * TW) / 2, y: t.col * TH } : { x: t.col * TW, y: (t.row * TH) / 2 };
  const ends = A.riverEnds(sc.tiles, pos, TW, TH);
  const W = Math.max(...Object.values(pos).map((p) => p.x)) + TW, H = Math.max(...Object.values(pos).map((p) => p.y)) + TH;
  let g = '';
  for (const t of sc.tiles) {
    g += `<g transform="translate(${pos[t.id].x} ${pos[t.id].y})">${A.tileArt(t, TW, TH, ends[t.id])}<rect x="1" y="1" width="${TW - 2}" height="${TH - 2}" fill="none" stroke="rgba(30,30,20,.35)" stroke-width="3"/>`;
    if (t.obj) g += `<g transform="translate(${TW - 30} 30)"><circle r="20" fill="#f2c14e" stroke="#7a5a10" stroke-width="4"/><text y="9" text-anchor="middle" font-family="Oswald" font-size="26" font-weight="600" fill="#3a2a05">${t.obj}</text></g>`;
    g += '</g>';
  }
  const k = Math.min(maxW / W, maxH / H);
  const out = `<svg class="minimap" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  miniCache.set(key, out);
  return out;
}
const objText = (o) => (o.type === 'pin' ? 'Pin the enemy' : `First to ${o.points} points`);
// Small inline marking for text: the US star and ring in the given colour, the German cross as painted.
const sideIcon = (side, c = '#f3e9cf', sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="-60 -60 120 120" style="vertical-align:-2px">${A.emblem(side, 120, c)}</svg>`;
const AV_COLORS = ['#3f5a33', '#2f4b56', '#7a4a2a', '#5a3f6b', '#6b5a2a', '#2a5a5a'];
const avColor = (name) => AV_COLORS[[...String(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % AV_COLORS.length];
const avatar = (name) => `<span class="av" style="background:${avColor(name)}">${esc(String(name || '?').slice(0, 1).toUpperCase())}</span>`;
function lobbyPrefs() { try { return { scen: 1, side: 'US', opp: null, ...JSON.parse(localStorage.getItem('un-lobby') || '{}') }; } catch { return { scen: 1, side: 'US', opp: null }; } }
function saveLobbyPrefs(p) { try { localStorage.setItem('un-lobby', JSON.stringify(p)); } catch {} }

// What the other side did last, told as a line of the battle story.
function lastLine(view) {
  const opp = E.other(view.you);
  const skip = /ended their turn|initiative card|took back|Round \d+ begins|shuffled/;
  const l = [...(view.log || [])].reverse().find((x) => x.side === opp && !skip.test(x.text));
  if (!l) return view.phase === 'bid' ? 'Choosing initiative cards.' : '';
  try { const t = narrate(l, view.tiles); return t.length > 120 ? t.slice(0, 117).replace(/\s+\S*$/, '') + '…' : t; } catch { return l.text; }
}

async function renderLobby() {
  document.body.classList.add('inlobby');
  const me = player.id, prefs = lobbyPrefs();
  $app.innerHTML = '<div class="warroom"><p class="muted center" style="padding:40px">Loading the war room…</p></div>';
  const [{ data: games }, { data: players }] = await Promise.all([
    sb.from('games').select('*').or(`us_player.eq.${me},de_player.eq.${me},invited_player.eq.${me}`).order('updated_at', { ascending: false }),
    sb.from('players').select('id, name').order('name'),
  ]);
  if (location.hash !== '#undaunted') return;
  const all = games || [];
  const live = all.filter((g) => g.status === 'active' && g.us_player !== g.de_player);
  const ids = all.filter((g) => g.status !== 'waiting').map((g) => g.id);
  const { data: vrows } = ids.length ? await sb.from('game_views').select('game_id, view').in('game_id', ids).eq('user_id', me) : { data: [] };
  const views = Object.fromEntries((vrows || []).map((r) => [r.game_id, r.view.solo ? r.view.US : r.view]));
  if (location.hash !== '#undaunted') return;

  const mySide = (g) => (g.us_player === me ? 'US' : 'DE');
  const oppName = (g) => (mySide(g) === 'US' ? g.de_name : g.us_name);
  const myMove = (g) => g.status === 'active' && (g.us_player === g.de_player || (g.phase === 'bid' ? !views[g.id]?.bids?.mineDone : g.active_side === mySide(g)));
  const invites = all.filter((g) => g.status === 'waiting' && g.invited_player === me);
  const sent = all.filter((g) => g.status === 'waiting' && g.invited_player !== me);
  const active = all.filter((g) => g.status === 'active');
  const mine = active.filter(myMove), theirs = active.filter((g) => !myMove(g));
  const done = all.filter((g) => g.status === 'over');

  const bar = (n, of, col) => `<div class="segbar">${Array.from({ length: Math.max(1, of) }, (_, i) => `<span style="background:${i < n ? col : 'rgba(255,255,255,.16)'}"></span>`).join('')}</div>`;
  const scoreRows = (g, v) => {
    if (!v) return '';
    const me2 = v.you, op = E.other(me2), o1 = v.objectives[me2], o2 = v.objectives[op];
    const row = (who, side, o, col) => o.type === 'pin' ? `<div class="dscore"><span class="os">${who}</span><span class="pin">Pin the enemy</span></div>` : `<div class="dscore"><span class="os">${who}</span>${bar(v.points[side], o.points, col)}<span class="os">${v.points[side]}/${o.points}</span></div>`;
    return row('You', me2, o1, '#f2c14e') + row('Them', op, o2, '#c9775a');
  };
  const dispatch = (g, hot) => {
    const v = views[g.id], solo = g.us_player === g.de_player, side = mySide(g);
    const status = solo ? 'Test game' : g.phase === 'bid' ? (hot ? 'Pick your initiative card' : `${esc(oppName(g))} is bidding`) : hot ? `Round ${g.round}` : `${esc(oppName(g))} is moving`;
    return `<a class="disp ${hot ? 'hot' : ''}${solo ? ' solo' : ''}" href="#game/${g.id}">
      <div class="dmap">${miniMap(g.scenario, 104, 118)}</div>
      <div class="dbody">
        <div class="os dtop">${g.scenario}. ${esc(E.SCENARIOS[g.scenario]?.name || '')}</div>
        <div class="dvs">${solo ? '<span>You vs yourself</span>' : `${avatar(oppName(g))}<span>vs <b>${esc(oppName(g))}</b></span>`}${solo ? '' : `<span class="side">${sideIcon(side, '#f3e9cf', 11)} ${side === 'US' ? 'America' : 'Germany'}</span>`}</div>
        ${scoreRows(g, v)}
        ${v && !solo ? `<div class="dlast">${esc(lastLine(v))}</div>` : ''}
      </div>
      ${hot ? `<div class="stamp os">${g.phase === 'bid' ? 'Bid now' : 'Your move'}</div>` : `<div class="wait os">${status}</div>`}
      ${solo ? `<button class="gdel" data-del="${g.id}" aria-label="Delete this test game">Delete</button>` : ''}
    </a>`;
  };
  const invite = (g) => {
    const host = g.us_player ? g.us_name : g.de_name, side = g.us_player ? 'DE' : 'US', sc = E.SCENARIOS[g.scenario];
    return `<div class="invite"><div class="ihead">${avatar(host)}<div><b>${esc(host)}</b> challenges you<div class="isub">${g.scenario}. ${esc(sc?.name || '')} · you play ${sideIcon(side, '#2b3424', 12)} ${side === 'US' ? 'America' : 'Germany'}</div></div></div>
      <div class="imap">${miniMap(g.scenario, 300, 120)}</div>
      <div class="ibtns"><button class="btn ghost" data-decline="${g.id}">Not now</button><button class="btn accept" data-accept="${g.id}">Accept the challenge</button></div></div>`;
  };
  const sentCard = (g) => {
    const who = (players || []).find((p) => p.id === g.invited_player)?.name || 'your friend';
    return `<div class="sentinv">${avatar(who)}<div><b>Waiting for ${esc(who)}</b> to accept<div class="isub">${g.scenario}. ${esc(E.SCENARIOS[g.scenario]?.name || '')}</div></div><button class="btn ghost small" data-cancel="${g.id}">Cancel</button></div>`;
  };
  const others = (players || []).filter((p) => p.id !== me);
  if (!prefs.opp || (prefs.opp !== 'self' && !others.some((p) => p.id === prefs.opp))) prefs.opp = others[0]?.id || 'self';
  const openNew = !invites.length && !mine.length && !theirs.length && !sent.length;
  const scenCards = Object.entries(E.SCENARIOS).map(([n, sc]) => `<button class="scard ${Number(n) === Number(prefs.scen) ? 'sel' : ''}" data-scen="${n}"><span class="snum os">${n}</span><div class="smap">${miniMap(n, 150, 104)}</div><div class="os sname">${esc(sc.name)}</div><div class="sobj">${sideIcon('US', '#2f5486', 10)} ${objText(sc.objectives.US)}<br>${sideIcon('DE', '#8e2f2a', 10)} ${objText(sc.objectives.DE)}</div></button>`).join('');
  const record = {};
  for (const g of done) { if (g.us_player === g.de_player) continue; const o = oppName(g) || '?'; record[o] ||= [0, 0]; record[o][g.winner === mySide(g) ? 0 : 1]++; }
  const heroScen = (mine[0] || theirs[0] || {}).scenario || prefs.scen || 3;

  $app.innerHTML = `<div class="warroom">
  <div class="hero"><div class="herobg">${miniMap(heroScen, 520, 300)}</div><a class="back" href="#" aria-label="Back to the shelf" title="Back to the shelf"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 2.5 L4 21.5 M19 2.5 L20 21.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.6 8 H19.4 M4.3 14 H19.7 M4 20 H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="3.6" width="2.2" height="4" rx=".4" fill="currentColor"/><rect x="10" y="4.4" width="2" height="3.2" rx=".4" fill="currentColor" opacity=".7"/><rect x="13" y="10" width="2.2" height="3.6" rx=".4" fill="currentColor"/><path d="M15.8 13.6 L17.6 10.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="18.2" r="1.5" fill="currentColor"/></svg></a>
    <h1>Undaunted<small>Normandy 1944</small></h1><img class="helm" src="icons/undaunted-192.png" alt=""></div>
  ${invites.length ? `<h2><span class="dot"></span>Challenges for you</h2>${invites.map(invite).join('')}` : ''}
  ${mine.length ? `<h2><span class="dot"></span>Your move</h2>${mine.map((g) => dispatch(g, true)).join('')}` : ''}
  ${theirs.length || sent.length ? `<h2>Waiting on them</h2>${sent.map(sentCard).join('')}${theirs.map((g) => dispatch(g, false)).join('')}` : ''}
  <button class="foldhead" id="newbattle" aria-expanded="${openNew}" aria-controls="newbody"><span>New battle</span><span class="fold-ic" aria-hidden="true"></span></button>
  <div class="foldbody${openNew ? ' open' : ''}" id="newbody"><div class="foldin">
  <div class="scroller" id="scens">${scenCards}</div>
  <div class="opts">
    <div class="lbl">Fight as</div>
    <div class="sides"><button class="sb us ${prefs.side === 'US' ? 'on' : ''}" data-side="US">${sideIcon('US', '#f3e9cf', 20)} America</button><button class="sb de ${prefs.side === 'DE' ? 'on' : ''}" data-side="DE">${sideIcon('DE', '#f3e9cf', 20)} Germany</button></div>
    <div class="lbl">Against</div>
    <div class="chips">${others.map((p) => `<button class="chip ${prefs.opp === p.id ? 'on' : ''}" data-opp="${p.id}">${avatar(p.name)}${esc(p.name)}</button>`).join('')}<button class="chip ${prefs.opp === 'self' ? 'on' : ''}" data-opp="self"><span class="av" style="background:#8a826c">🎲</span>Myself</button></div>
  </div>
  <button class="deploy" id="deploy">Deploy ${sideIcon('US', '#fff', 20)}</button>
  <div class="deployhint" id="dhint"></div>
  </div></div>
  ${Object.keys(record).length ? `<h2>Service record</h2><div class="record">${Object.entries(record).map(([o, [w, l]]) => `<div class="rrow">${avatar(o)}<span>vs ${esc(o)}</span><span class="os">${w} – ${l}</span><span class="medals">${'🎖️'.repeat(Math.min(w, 5))}</span></div>`).join('')}</div>` : ''}
  ${done.length ? `<details class="past"><summary class="os">Past battles (${done.length})</summary><ul class="games">${done.map((g) => { const solo = g.us_player === g.de_player; return `<li><div><b>${g.scenario}. ${esc(E.SCENARIOS[g.scenario]?.name || '')}</b><br><span class="muted">${solo ? 'Test game' : `vs ${esc(oppName(g))} · ${g.winner === mySide(g) ? 'Victory' : 'Defeat'}`}</span></div><div class="row" style="flex:0 0 auto"><button class="btn small ghost" data-del="${g.id}">Delete</button><a class="btn small ghost" href="#game/${g.id}" data-watch="${g.id}">Watch</a><a class="btn small" href="#game/${g.id}">Open</a></div></li>`; }).join('')}</ul></details>` : ''}
  </div>`;

  // Keep the chosen mission in view in the carousel.
  const centreScen = () => { const selCard = document.querySelector('.scard.sel'); if (selCard) document.getElementById('scens').scrollLeft = selCard.offsetLeft - 16 - 6; };
  centreScen();
  // New battle folds away behind its heading; it starts open only when there is nothing else here.
  const nb = document.getElementById('newbattle'), body = document.getElementById('newbody');
  nb.onclick = () => {
    const open = !body.classList.contains('open');
    body.classList.toggle('open', open);
    nb.setAttribute('aria-expanded', open);
    if (open) { centreScen(); setTimeout(() => nb.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }), 60); }
  };
  const hint = () => {
    const o = prefs.opp === 'self' ? null : others.find((p) => p.id === prefs.opp);
    document.getElementById('dhint').textContent = o ? `${o.name} gets a notification and an invite to accept.` : 'A test game: you play both sides.';
  };
  hint();
  const pick = (attr, key) => document.querySelectorAll(`[data-${attr}]`).forEach((b) => (b.onclick = () => {
    prefs[key] = b.dataset[attr]; saveLobbyPrefs(prefs);
    document.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle('sel', attr === 'scen' && x === b));
    hint();
  }));
  pick('scen', 'scen'); pick('side', 'side'); pick('opp', 'opp');
  document.getElementById('deploy').onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const body = prefs.opp === 'self' ? { op: 'create', solo: true, scenario: prefs.scen } : { op: 'create', scenario: prefs.scen, side: prefs.side, opponent: prefs.opp };
      const { game } = await call(body);
      if (body.solo) location.hash = `#game/${game.id}`;
      else { toast('Invite sent.'); renderLobby(); }
    } catch (er) { toast(er.message); btn.disabled = false; }
  };
  document.querySelectorAll('[data-accept]').forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { const { game } = await call({ op: 'join', gameId: b.dataset.accept }); location.hash = `#game/${game.id}`; } catch (er) { toast(er.message); renderLobby(); }
  }));
  document.querySelectorAll('[data-decline]').forEach((b) => (b.onclick = async () => {
    try { await call({ op: 'decline', gameId: b.dataset.decline }); renderLobby(); } catch (er) { toast(er.message); renderLobby(); }
  }));
  document.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => confirmSheet('Cancel this invite?', 'Cancel invite', async () => {
    try { await call({ op: 'resign', gameId: b.dataset.cancel }); renderLobby(); } catch (er) { toast(er.message); }
  })));
  document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); confirmSheet('Delete this game for good? This cannot be undone.', 'Delete game', async () => {
    try { await call({ op: 'delete', gameId: b.dataset.del }); renderLobby(); } catch (er) { toast(er.message); }
  }); }));
  // Invites, accepts and moves show up here by themselves.
  if (!channel) {
    channel = sb.channel('lobby-' + me).on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, (p) => {
      const r = p.new && Object.keys(p.new).length ? p.new : p.old || {};
      if (!r.id || [r.us_player, r.de_player, r.invited_player].includes(me) || all.some((g) => g.id === r.id)) { clearTimeout(renderLobby._t); renderLobby._t = setTimeout(() => { if (location.hash === '#undaunted') renderLobby(); }, 400); }
    }).subscribe();
  }
}

// ------------------------------------------------------------------ game
async function openGame(id) {
  $app.innerHTML = '<p class="muted center">Loading battle…</p>';
  const { data: game, error } = await sb.from('games').select('*').eq('id', id).maybeSingle();
  if (error || !game) { $app.innerHTML = '<div class="panel">Game not found. <a href="#undaunted">Back</a></div>'; return; }
  current = { game, view: null };
  ui.rot = undefined;
  channel = sb.channel('game-' + id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_views', filter: `game_id=eq.${id}` }, (p) => {
      if (p.new && p.new.user_id === player.id && !ui.sending) applyView(p.new.view); // your own move comes back with its reply
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` }, async (p) => {
      const wasWaiting = current.game.status === 'waiting';
      current.game = p.new;
      if (wasWaiting && p.new.status !== 'waiting') await loadView();
      // Every action touches the game row, so this also catches anything the view feed missed.
      else liveRefresh();
    })
    .subscribe();
  if (game.status === 'waiting') return renderWaiting();
  await loadView();
}

// Battery: looping animations rest after 30 seconds without a touch, unless something is playing
// out on screen (a replay, your move on its way). Any touch, scroll or key wakes them.
let idleT = null;
function wake() {
  document.documentElement.classList.remove('idle');
  clearTimeout(idleT);
  idleT = setTimeout(function rest() {
    // Something playing out on screen (an Undaunted replay or move on its way, an Acquire turn
    // replaying) keeps everything moving.
    if (play.active || ui.sending || window.acqBusy?.() || window.crewBusy?.() || window.carcBusy?.() || document.querySelector('.dwrap.rolling, .victory')) { idleT = setTimeout(rest, 5000); return; }
    document.documentElement.classList.add('idle');
  }, 30000);
}
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(ev, wake, { passive: true, capture: true });
wake();
window.bgWake = wake; // Acquire wakes the animations when its screen changes

// Live updates: a short debounce so a burst of changes is fetched once, plus a slow poll while
// you are waiting on your opponent, in case the live feed drops.
let liveT = null;
function liveRefresh() { clearTimeout(liveT); liveT = setTimeout(() => { if (current.game && location.hash.startsWith('#game/')) loadView(); }, 300); }
setInterval(() => {
  if (document.hidden || !player || !current.game || !current.view || !location.hash.startsWith('#game/')) return;
  const v = current.view;
  if (current.solo || v.winner) return;
  const waiting = (v.phase === 'turn' && v.active !== v.you) || (v.phase === 'bid' && v.bids.mineDone);
  if (waiting) loadView();
}, 12000);

async function loadView() {
  const { data } = await sb.from('game_views').select('view').eq('game_id', current.game.id).eq('user_id', player.id).maybeSingle();
  // While your own move is on its way, its reply brings the new view: leave the screen alone,
  // so animations playing on it (a bolster, a card flight) aren't wiped by the waiting page.
  if (ui.sending) return;
  if (data) applyView(data.view);
  else if (current.game.status === 'waiting' || !current.view) renderWaiting();
}


function renderWaiting() {
  const g = current.game, me = player.id;
  const sc = E.SCENARIOS[g.scenario];
  if (g.invited_player === me) {
    const host = g.us_player ? g.us_name : g.de_name, side = g.us_player ? 'DE' : 'US';
    $app.innerHTML = `<div class="warroom"><div class="invite solo"><div class="ihead">${avatar(host)}<div><b>${esc(host)}</b> challenges you<div class="isub">${g.scenario}. ${esc(sc?.name || '')} · you play ${side === 'US' ? 'America' : 'Germany'}</div></div></div>
      <div class="imap">${miniMap(g.scenario, 320, 200)}</div>
      <div class="ibtns"><button class="btn ghost" id="decl">Not now</button><button class="btn accept" id="acc">Accept the challenge</button></div></div></div>`;
    document.getElementById('acc').onclick = async (e) => { e.target.disabled = true; try { await call({ op: 'join', gameId: g.id }); route(); } catch (er) { toast(er.message); location.hash = '#undaunted'; } };
    document.getElementById('decl').onclick = async () => { try { await call({ op: 'decline', gameId: g.id }); } catch {} location.hash = '#undaunted'; };
    return;
  }
  const who = g.invited_player ? 'your opponent' : 'an opponent';
  $app.innerHTML = `<div class="warroom"><div class="invite solo">
    <h2 style="margin:0 0 6px">Invite sent</h2>
    <p>Waiting for ${who} to accept. They got a notification, and the invite is waiting at the top of their lobby. This page starts the battle by itself when they accept.</p>
    <div class="imap">${miniMap(g.scenario, 320, 200)}</div>
    <p class="muted">${g.scenario}. ${esc(sc?.name || '')} · you play ${g.us_player === me ? 'America' : 'Germany'}</p>
    <div class="ibtns"><a class="btn ghost" href="#undaunted">Back to the war room</a><button class="btn ghost" id="cancel">Cancel invite</button></div></div></div>`;
  document.getElementById('cancel').onclick = async () => { await call({ op: 'resign', gameId: g.id }); location.hash = '#undaunted'; };
}

async function send(cmd, opts = {}) {
  // A move you already watched on the map (path preview) isn't replayed; its path stays drawn.
  const pv = cmd.path && ui.mode && ui.mode.preview ? { side: ui.mode.preview.side, tiles: ui.mode.preview.tiles.slice() } : null;
  ui.sending = true;
  try {
    ui.lastCmd = cmd.type;
    const res = await call({ op: 'act', gameId: current.game.id, cmd, side: current.solo ? current.view.you : undefined });
    if (opts.beforeApply) await opts.beforeApply();
    ui.mode = null; ui.sel = null; ui.cardSel = null; ui.focus = null; ui.endArm = null;
    trails = pv ? [pv] : [];
    ui.forceRender = true;
    ui.previewed = !!pv;
    ui.skipAnim = !!opts.skipAnim;
    applyView(res.view);
    if (opts.afterApply) await opts.afterApply();
  } catch (e) {
    if (ui.mode) { ui.mode.locked = false; ui.mode.firing = false; }
    toast(e.message);
  } finally {
    ui.sending = false; ui.forceRender = false; ui.previewed = false; ui.skipAnim = false; ui.holdOppFlip = false;
  }
}

// ------------------------------------------------------------------ incoming views
// Every new view goes through here. New log entries are played as animations: live while you watch,
// or as a catch-up replay when you come back to the game. The last entry you have seen is kept per
// game on this device, so the catch-up only plays once; the Replay button plays it again.
// In a test game each side keeps its own memory, as if two people were sharing the game.
const seat = () => (current.solo && current.view ? '-' + current.view.you : '');
const SEEN_KEY = (gid, side) => 'un-seen-' + gid + (side ? '-' + side : seat());
const RANGE_KEY = (gid) => 'un-replay-' + gid + seat();
const SOLO_SIDE_KEY = (gid) => 'un-solo-side-' + gid;
const lsGet = (k) => { try { const x = localStorage.getItem(k); return x === null ? null : JSON.parse(x); } catch { return null; } };
const lsSet = (k, val) => { try { localStorage.setItem(k, JSON.stringify(val)); } catch {} };

let seen = { gameId: null, logN: null, points: null };
const play = { active: false, board: null, queue: [], recap: false, label: '', skip: false, wake: null, closeOverlay: null, pendingFrom: null, token: 0, idx: 0, total: 0, lastN: 0 };

const maxLogN = (v) => Math.max(0, ...v.log.map((l) => l.n));
const isTheirs = (v, l) => l.side === E.other(v.you) || !!l.reveal;
// Fog of War moving from a supply to a discard pile: Conceal, or Scout entering new tiles.
const fogMove = (l) => (/used Conceal: .* takes a Fog of War card\.$/.test(l.text) ? { side: E.other(l.side), n: 1 } : (m => (m ? { side: l.side, n: +m[1] } : null))(/scouted to .*, adding (\d+) Fog of War/.exec(l.text)));
// A hit that cost the target a card: which side, and whether it came from the hand, discard or deck.
function casualtyOf(v, l) {
  const m = l.dice && l.hit && l.tgt && /lost a card \(from (hand|discard pile|deck)\)/.exec(l.text);
  if (!m) return null;
  const u = v.units[l.tgt];
  if (!u) return null;
  return { n: l.n, side: u.side, zone: m[1] === 'discard pile' ? 'discard' : m[1], card: { id: 'cas' + l.n, side: u.side, type: u.type, squad: u.squad || null } };
}
// Steps that play without a slide of their own: dealing a new round, and a deck being reshuffled.
const isDeal = (l) => /^Round \d+ begins/.test(l.text);
const isShuffle = (l) => /shuffled their discard pile into a new deck\.$/.test(l.text);
const silentStep = (l) => isDeal(l) || isShuffle(l);
const sameCard = (a, b) => a && b && a.type === b.type && (a.squad || null) === (b.squad || null) && (!a.side || !b.side || a.side === b.side);
const cardKey = (c) => c.type + '-' + (c.squad || '');
const isHunker = (l) => /hunkered down with .+ \(returned to supply\)\.$/.test(l.text);
// ------------------------------------------------------------------ replay table
// Every log entry lists the cards it moved (mv: card, side, from, to, place). A replay starts from the
// table as it is now and undoes those moves backwards to get the table as it stood before any entry,
// then plays each entry's moves forward, one animation per move. Older entries without moves fall
// back to showing the cards where they are now.
// Replayed moves play at half speed, so they are easy to follow.
const REPLAY_SLOW = 2;
const ZONES = ['hand', 'play', 'discard', 'supply', 'removed', 'deck'];
const moveCard = (m) => ({ id: m.c, side: m.s, type: m.ty, squad: m.q || null });
function tableNow(v) {
  const me = v.you, opp = E.other(me);
  const blank = (sd, k) => Array.from({ length: k || 0 }, () => ({ id: null, side: sd }));
  return {
    [me]: { hand: v.me.hand.slice(), play: v.me.play.slice(), discard: v.me.discard.slice(), supply: v.me.supply.slice(), removed: (v.me.removed || []).slice(), deck: blank(me, v.me.deckCount) },
    [opp]: { hand: v.them.hand ? v.them.hand.slice() : blank(opp, v.them.handCount), play: v.them.play.slice(), discard: (v.them.discard || []).slice(), supply: v.them.supply.slice(), removed: (v.them.removed || []).slice(), deck: blank(opp, v.them.deckCount) },
  };
}
// Take a card out of a zone: by id, at its recorded place if that matches, else any unknown card.
function takeOut(list, id, at) {
  // A secret draw names no card: it takes the card at its place (the top of the deck).
  let i = at != null && list[at] && (list[at].id === id || id == null) ? at : list.findIndex((c) => c.id === id);
  if (i < 0) i = list.findIndex((c) => c.id === null);
  // An opponent's secret draw has no id, so which card left their deck (or which card was drawn) can
  // be guessed wrong. Keep the counts right anyway: take the card at its place, else the last one.
  if (i < 0) i = at != null && list[at] ? at : list.length - 1;
  return i >= 0 ? list.splice(i, 1)[0] : null;
}
// A secret draw (no card named) carries whichever card it took: when the table knows that card
// (their hand is open on their turn), it stays face up instead of turning into a blank.
const carried = (m, got) => (m.c == null && got && got.id ? got : moveCard(m));
function applyMove(T, m) {
  const z = T[m.s];
  if (!z) return;
  const got = takeOut(z[m.f], m.c, m.c == null && m.i == null ? z[m.f].length - 1 : m.i);
  z[m.t].push(carried(m, got));
}
function undoMove(T, m) {
  const z = T[m.s];
  if (!z) return;
  const got = takeOut(z[m.t], m.c, z[m.t].length - 1);
  const at = Math.min(m.i ?? z[m.f].length, z[m.f].length);
  z[m.f].splice(at, 0, carried(m, got));
}
// Whether every entry from n on records its moves (games played before the moves were recorded don't).
const tableReplayable = (v, n) => v.log.filter((x) => x.n >= n).every((x) => Array.isArray(x.mv));
// The cards as they were just before entry n.
function tableAt(v, n) {
  const T = tableNow(v);
  const later = v.log.filter((x) => x.n >= n).sort((x, y) => y.n - x.n);
  for (const x of later) for (const m of (x.mv || []).slice().reverse()) undoMove(T, m);
  return T;
}
// The view with its card zones replaced by the replay's table.
function tableView(v, T) {
  const me = v.you, opp = E.other(me), A_ = T[me], B = T[opp];
  const known = (list) => list.filter((c) => c.id);
  return {
    ...v,
    me: { ...v.me, hand: known(A_.hand), play: known(A_.play), discard: known(A_.discard), supply: known(A_.supply), removed: known(A_.removed), deckCount: A_.deck.length },
    them: {
      ...v.them,
      handCount: B.hand.length,
      hand: play.oppOpen && B.hand.every((c) => c.id) ? B.hand.slice() : null,
      handIds: B.hand.map((c) => c.id),
      play: known(B.play), discard: known(B.discard), discardCount: B.discard.length, supply: known(B.supply),
      removed: known(B.removed), removedCount: B.removed.length, deckCount: B.deck.length,
    },
  };
}

// Where a card is on screen in a zone: the card itself, or the pile it sits in.
const zoneEl = (side, z) => document.querySelector(`#app [data-zone="${side}-${z}"]`);
function cardSpot(m, zone, card) {
  const z = zoneEl(m.s, zone);
  if (!z) return null;
  if (zone === 'discard' || zone === 'deck') return z.querySelector('.card, .cardback, .pileempty') || z;
  const el = z.querySelector(`[data-card="${m.c}"]`) || z.querySelector(`[data-mid="${m.c}"]`);
  if (el) return el.closest('.ohc') || el;
  if (zone === 'supply') return supplySpot(m.s, card)?.el || z;
  if (zone === 'hand') { const all = z.querySelectorAll('.card, .cardback'); return all.length ? all[all.length - 1] : z; }
  return z;
}
// A card that goes into, or comes out of, a hand nobody may look at (or a deck) travels face down.
const hiddenHand = (side) => side !== current.view.you && !play.oppOpen;
const faceDownMove = (m) => m.f === 'deck' || m.t === 'deck' || (m.t === 'hand' && hiddenHand(m.s));

// Play an entry's card moves in order. Moves of the same kind in a row (a bolster, a deal, the end
// of a turn) go together, one card after another.
async function playMoves(moves) {
  if (!play.table || !moves.length) return;
  if (play.skip || reduceMotion()) { moves.forEach((m) => applyMove(play.table, m)); renderGame(); return; }
  // Your own order watched live: the card you played already left your hand on your screen, so
  // that settles at once. Everything it caused (a card your hit destroys, cards drawn, Fog of War)
  // still plays out.
  if (play.instant) {
    const you = current.view.you;
    const quick = moves.filter((m) => m.s === you && m.f === 'hand');
    if (quick.length) { quick.forEach((m) => applyMove(play.table, m)); renderGame(); }
    moves = moves.filter((m) => !quick.includes(m));
    if (!moves.length) return;
  }
  const groups = [];
  for (const m of moves) {
    const g = groups[groups.length - 1];
    if (g && g[0].s === m.s && g[0].f === m.f && g[0].t === m.t) g.push(m);
    else groups.push([m]);
  }
  for (const g of groups) {
    if (play.skip) { g.forEach((m) => applyMove(play.table, m)); renderGame(); continue; }
    if (g[0].f === 'discard' && g[0].t === 'deck') {
      await deckShuffleFx(g[0].s, true);
      g.forEach((m) => applyMove(play.table, m));
      renderGame();
      continue;
    }
    if (g[0].t === 'removed' && g[0].ty !== 'FogOfWar') {
      for (const m of g) await casualtyFx({ n: 0, side: m.s, zone: m.f, card: moveCard(m) }, () => { applyMove(play.table, m); renderGame(); });
      continue;
    }
    await flyMoves(g);
  }
}
// One group of moves: bring both ends on screen, then each card lifts from where it is and lands
// where it goes.
async function flyMoves(g) {
  const { s, f, t } = g[0];
  const slow = f === 'deck' ? 0.8 : REPLAY_SLOW; // cards dealt or drawn off the deck go quicker than other replayed moves
  await showEls(zoneEl(s, f) || cardSpot(g[0], f, moveCard(g[0])), zoneEl(s, t));
  const from = g.map((m) => cardSpot(m, f, moveCard(m))?.getBoundingClientRect());
  const back = g.map(faceDownMove);
  g.forEach((m) => applyMove(play.table, m));
  renderGame();
  // If the redraw moved the landing spot off screen, bring it back before anything flies.
  const firstTo = cardSpot(g[0], t, moveCard(g[0]));
  if (firstTo) { const r = firstTo.getBoundingClientRect(), c = clearArea(); if (r.top < c.top || r.bottom > c.bottom) await showEls(firstTo); }
  const lands = g.map((m) => cardSpot(m, t, moveCard(m)));
  const hidden = new Set(lands.filter(Boolean));
  hidden.forEach((el) => (el.style.visibility = 'hidden'));
  await Promise.all(g.map((m, i) => {
    const el = lands[i];
    const r0 = from[i];
    const to = el ? el.getBoundingClientRect() : r0 ? { left: r0.left, top: r0.top - 90, width: r0.width } : null;
    const src = r0 || to;
    if (!src || !to) return Promise.resolve();
    return flyCard(moveCard(m), src, to, { delay: (i * 160 * slow) / watchSpeed(), dur: (640 * slow) / watchSpeed(), back: back[i], fade: !el }).then(() => {
      if (el && hidden.has(el)) { el.style.visibility = ''; hidden.delete(el); pop(el); }
    });
  }));
  hidden.forEach((el) => (el.style.visibility = ''));
  await wait(120 * slow);
}

const roundTrip = (l) => !!(l.card && l.ctx && Array.isArray(l.ctx.path) && l.ctx.path.length && l.ctx.from === l.ctx.to);
const worthAnimating = (v, l) => roundTrip(l) || isTheirs(v, l) || !!l.dice || R.hasBoardFx(l) || !!fogMove(l);

// In a test game the server sends both sides. You pick which side to look at, like handing the
// device to the other player; that side then catches up on whatever it has not seen yet.
function soloSide() {
  return ui.soloPin || lsGet(SOLO_SIDE_KEY(current.game.id)) || 'US';
}
function applyView(v) {
  if (!v) return;
  if (v.solo) {
    current.solo = v;
    const gid0 = current.game.id;
    // First time this test game is opened here: both sides start out up to date.
    for (const s of E.SIDES) if (lsGet(SEEN_KEY(gid0, s)) === null) lsSet(SEEN_KEY(gid0, s), maxLogN(v[s]));
    const side = soloSide();
    if (current.view && current.view.you !== side) {
      // Switching seats: stop anything still playing and treat it like the other player arriving.
      cancelPlayback();
      ui.rot = undefined;
      current.view = null;
      seen.logN = null;
    }
    v = v[side];
  } else current.solo = null;
  // A finished battle being watched keeps its whole log.
  if (current.fullLog && current.fullLog.gid === current.game.id && v.winner) v = { ...v, log: current.fullLog.log };
  if (current.view && v.seq < current.view.seq) return; // stale realtime message
  if (!ui.forceRender && current.view && v.seq === current.view.seq && v.you === current.view.you && maxLogN(v) === maxLogN(current.view)) return; // nothing new
  const gid = current.game.id;
  if (seen.gameId !== gid) seen = { gameId: gid, logN: null, points: null };
  const maxN = maxLogN(v);
  let fromN = seen.logN;
  let recap = false;
  if (fromN === null) {
    const stored = lsGet(SEEN_KEY(gid, current.solo ? v.you : null));
    fromN = typeof stored === 'number' ? stored : maxN;
    recap = true;
  }
  seen.logN = maxN;
  current.view = v;

  // Page not visible: hold the news until they look at it.
  if (document.hidden) {
    if (maxN > fromN) play.pendingFrom = Math.min(play.pendingFrom ?? fromN, fromN);
    if (!play.active) { renderGame(); seen.points = { ...v.points }; }
    return;
  }
  if (play.pendingFrom !== null) { fromN = Math.min(fromN, play.pendingFrom); recap = true; play.pendingFrom = null; }
  // A catch-up never goes back past the last thing you did (say you last played on another device).
  if (recap && !current.solo) fromN = Math.max(fromN, ...v.log.filter((l) => played(v, l)).map((l) => l.n));
  lsSet(SEEN_KEY(gid, current.solo ? v.you : null), maxN);

  const fresh = v.log.filter((l) => l.n > fromN).sort((a, b) => a.n - b.n);
  if (play.active) {
    const more = fresh.filter((l) => l.n > play.lastN);
    if (more.length) { play.queue.push(...more); play.total += more.filter((l) => !silentStep(l)).length; play.lastN = maxLogN({ log: more }); rememberRange(v, more); }
    return;
  }
  // Your own move that you already watched while choosing the path: just settle the board.
  if (ui.previewed && !recap && fresh.length && fresh.every((l) => l.side === v.you && !l.dice)) {
    renderGame();
    markerDrops(fresh.flatMap((l) => (l.fx || []).filter((f) => f.c && f.a[v.you] === 'scouted' && !f.b[v.you]).map((f) => [f.c, v.you])));
    seen.points = { ...v.points };
    (async () => { for (const f of fresh.map(fogMove).filter(Boolean)) await flyFog(f.side, f.n); })();
    return;
  }
  // Your turn ended by itself (no card left to play, nothing to take back): play out what you drew,
  // any reshuffle, and the cards going to the discard pile, so you see why it ended.
  const autoEnded = !recap && ui.lastCmd && ui.lastCmd !== 'endTurn' && fresh.some((l) => l.side === v.you && / ended their turn\.$/.test(l.text));
  if (autoEnded) { ui.lastCmd = null; play.autoEnd = true; }
  const show = autoEnded || (recap ? fresh.some((l) => isTheirs(v, l)) : fresh.some((l) => worthAnimating(v, l)));
  // First look at a brand new game: shuffle the decks and deal the opening hands.
  const dealKey = 'un-dealt-' + gid + (current.solo ? '-' + v.you : '');
  if (v.round === 1 && v.phase === 'bid' && !v.bids.mineDone && !lsGet(dealKey) && !reduceMotion()) {
    lsSet(dealKey, 1);
    ui.dealing = true;
    renderGame();
    seen.points = { ...v.points };
    forcesOverlay(v).then(shuffleIntro).then(async () => {
      ui.dealing = false;
      renderGame();
      await sleep(600 + v.me.hand.length * 270 + 450);
      if (show && current.view === v) { rememberRange(v, fresh); startPlayback(fresh, recap, recap ? 'Catching you up' : ''); }
    });
    return;
  }
  if (show) {
    rememberRange(v, fresh);
    startPlayback(fresh, recap, recap ? 'Catching you up' : autoEnded ? 'Your turn is ending' : '');
  } else if (fresh.some(isShuffle) && !document.hidden) {
    // A reshuffle: show it on the deck first, then the screen catches up (and any draws deal out).
    (async () => { for (const l of fresh.filter(isShuffle)) await deckShuffleFx(l.side); renderGame(); seen.points = { ...v.points }; })();
  } else {
    renderGame();
    seen.points = { ...v.points };
    maybeVictory();
  }
}

// The Replay button replays your opponent's latest stretch of play: consecutive entries with
// nothing of yours in between are merged into one range.
function rememberRange(v, entries) {
  if (!entries.some((l) => isTheirs(v, l))) return;
  const gid = current.game.id;
  const from = entries[0].n - 1, to = entries[entries.length - 1].n;
  const old = lsGet(RANGE_KEY(gid));
  const mineBetween = old && v.log.some((l) => played(v, l) && l.n > old.to && l.n <= from);
  const merged = old && !mineBetween && from >= old.from && from <= old.to + 50 ? { from: old.from, to } : { from, to };
  lsSet(RANGE_KEY(gid), merged);
}

// Something you did yourself (an initiative bid counts; a deck reshuffling on its own does not).
const played = (v, l) => l.side === v.you && !isShuffle(l);
function replayRange(v) {
  let r = lsGet(RANGE_KEY(current.game.id));
  if (!r || !v.log.length) return null;
  // Never replay anything from before the last thing you did.
  const mine = Math.max(-1, ...v.log.filter((l) => played(v, l) && l.n <= r.to).map((l) => l.n));
  if (mine > r.from) r = { from: mine, to: r.to };
  const minN = Math.min(...v.log.map((l) => l.n));
  if (r.from < minN - 1) return null;
  return v.log.some((l) => l.n > r.from && l.n <= r.to) ? r : null;
}

// ------------------------------------------------------------------ watch the whole battle
// A finished battle can be watched again from the first move: the server sends its whole log, the
// board and cards rewind to the start, and it plays on its own with both hands shown. The caption
// bar becomes the controls: pause, speed, next round, close.
async function startWatch() {
  const v = current.view;
  if (!v || !v.winner || play.active) return;
  document.querySelector('.victory')?.remove();
  let log = current.fullLog && current.fullLog.gid === current.game.id ? current.fullLog.log : null;
  if (!log) {
    try { log = (await call({ op: 'history', gameId: current.game.id, side: current.solo ? soloSide() : undefined })).log; }
    catch (e) { toast(e.message); return; }
    current.fullLog = { gid: current.game.id, log };
  }
  current.view = { ...current.view, log };
  // Only what happens on the map: units moving, shooting, taking ground. No cards, deals or bids.
  const entries = log.filter((l) => l.dice || R.hasBoardFx(l) || roundTrip(l)).sort((x, y) => x.n - y.n);
  if (!entries.length) { toast('Nothing happened on the map in this battle.'); return; }
  Object.assign(play, { watch: true, speed: play.speed || 1, paused: false, ff: null });
  window.scrollTo({ top: 0 });
  startPlayback(entries, true, 'Battle replay');
}
document.addEventListener('click', (e) => { const w = e.target.closest('[data-watch]'); if (w) ui.watchNext = w.dataset.watch; }, true);
const watchSpeed = () => (play.watch ? play.speed || 1 : 1);

function startReplay() {
  const v = current.view;
  const r = replayRange(v);
  if (!r || play.active) return;
  const entries = v.log.filter((l) => l.n > r.from && l.n <= r.to).sort((a, b) => a.n - b.n);
  startPlayback(entries, true, 'Replay');
}

// Alerts for the game on screen are old news: clear them when you open that game, come back to it,
// or when one arrives while you are already looking at it. (Works for every game on the shelf.)
async function clearAlerts() {
  try {
    if (document.visibilityState !== 'visible' || !('serviceWorker' in navigator) || !location.hash) return;
    const reg = await navigator.serviceWorker.getRegistration();
    for (const n of reg ? await reg.getNotifications() : []) {
      const u = n.data?.url || '';
      if (u.includes('#') && u.slice(u.indexOf('#')) === location.hash) n.close();
    }
  } catch {}
}
addEventListener('hashchange', clearAlerts);
document.addEventListener('visibilitychange', clearAlerts);
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.t === 'pushed') setTimeout(clearAlerts, 1200); });
clearAlerts();

// Coming back to the tab: play anything held back, then fetch in case realtime dropped.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !current.game || !location.hash.startsWith('#game/') || !player) return;
  loadView();
});


// The story line for a log entry. If the storyteller ever fails on an entry, the plain log text is
// shown instead, so one odd entry can never stop the game screen from drawing.
function tell(l, tiles) {
  try { return narrate(l, tiles); } catch (e) { console.error(e); return l.text; }
}

const myTurn = () => current.view.phase === 'turn' && current.view.active === current.view.you && !current.view.winner;

function tinyCard(c) {
  if (!c) return '<span class="muted">none</span>';
  const t = E.CARD_TYPES[c.type];
  return `<div class="card tiny ${c.side} ${c.type === 'FogOfWar' ? 'fog' : ''}"${c.id ? ` data-card="${c.id}"` : ''}><div class="init">${t.init}</div>${c.squad ? `<div class="sq sq${c.squad}">${c.squad}</div>` : ''}${A.cardArt(c)}<div class="t">${esc(t.name)}</div></div>`;
}

// The supply, laid out in rows: one row per squad, one for platoon-wide cards, and Fog of War as a
// single counted pile. Within a row, cards run from highest initiative to lowest.
const TYPE_ORDER = ['SquadLeader', 'Scout', 'Rifleman', 'MachineGunner', 'PlatoonSergeant', 'PlatoonGuide', 'Sniper', 'Mortar'];
function supplyRows(cards, stack, fogRow) {
  const rowOf = (list, label, cls) => {
    const groups = {};
    for (const c of list) (groups[c.type] ||= []).push(c);
    const order = Object.values(groups).sort((x, y) => TYPE_ORDER.indexOf(x[0].type) - TYPE_ORDER.indexOf(y[0].type));
    return `<div class="suprow ${cls}"><div class="suplabel">${label}</div><div class="supstacks">${order.map(stack).join('')}</div></div>`;
  };
  const fog = cards.filter((c) => c.type === 'FogOfWar');
  const rest = cards.filter((c) => c.type !== 'FogOfWar');
  const squads = [...new Set(rest.filter((c) => c.squad).map((c) => c.squad))].sort();
  const platoon = rest.filter((c) => !c.squad);
  let out = squads.map((q) => rowOf(rest.filter((c) => c.squad === q), `Squad ${q}`, 'sq' + q)).join('');
  if (platoon.length) out += rowOf(platoon, 'Platoon', 'plt');
  if (fog.length) out += fogRow(fog);
  return `<div class="supgrid">${out}</div>`;
}
const fanStack = (g, shown, count) => `<div class="stack" style="--n:${shown.length}">${shown.map((c, i) => `<div class="fan" style="--i:${i}">${tinyCard(c)}</div>`).join('') || '<div class="pileempty"></div>'}${count > 1 || count === 0 ? `<span class="count">×${count}</span>` : ''}</div>`;
const fogRowHtml = (fog, cls = '') => `<div class="suprow fogrow ${cls}"><div class="fogstack"><div class="fogchip">${tinyCard(fog[fog.length - 1])}</div></div><div class="fogcount"><b>${fog.length}</b><span>Fog of War</span></div></div>`;
// Cards lost to casualties, greyed and stamped, in the same squad rows as the supply.
// Fog of War removed by Recon is not a casualty, so it is left out.
function casualtyRow(list, label) {
  const lost = (list || []).filter((c) => c.type !== 'FogOfWar');
  if (!lost.length) return '';
  return `<div class="zrow casrow"><div class="zlabel">${label} <span class="cascount">${lost.length}</span></div><div class="caslist">${supplyRows(lost.map((c) => ({ ...c, id: '' })), (g) => fanStack(g, g.slice(0, 4), g.length), () => '')}</div></div>`;
}
const lostCount = (list) => (list || []).filter((c) => c.type !== 'FogOfWar').length;

function clusters(cards) {
  if (!cards.length) return '<p class="muted">Empty</p>';
  return supplyRows(cards, (g) => fanStack(g, g.slice(0, 4), g.length), (fog) => fogRowHtml(fog));
}

// ------------------------------------------------------------------ board svg
const TW = 150, TH = 150;

function rotKey() { return 'un-rot-' + current.game.id + (current.solo ? '-' + current.view.you : ''); }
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
  // Vertical maps are columns of tiles offset by half a tile; horizontal maps are rows offset sideways.
  const horiz = v.orient === 'h';
  for (const t of v.tiles) c[t.id] = horiz ? rotP(t.row * (TW / 2) + TW / 2, t.col * TH + TH / 2) : rotP(t.col * TW + TW / 2, t.row * (TH / 2) + TH / 2);
  const xs = Object.values(c).map((p) => p[0]), ys = Object.values(c).map((p) => p[1]);
  const minX = Math.min(...xs) - TW / 2, minY = Math.min(...ys) - TH / 2;
  const pos = {};
  for (const [id, [x, y]] of Object.entries(c)) pos[id] = { x: x - minX - TW / 2, y: y - minY - TH / 2, cx: x - minX, cy: y - minY };
  return { pos, W: Math.max(...xs) - minX + TW / 2, H: Math.max(...ys) - minY + TH / 2 };
}

function boardSVG(v) {
  // While you choose a path, your unit is shown where the path ends, with the path drawn behind it.
  // A unit that hasn't entered the board yet shows up on its entry tile as soon as you open its
  // card (or pick it for an action), so you can see where it will come in.
  if (!play.active && v.phase === 'turn') {
    const fc = ui.focus && v.me.hand.find((c) => c.id === ui.focus);
    const key = (fc && E.CARD_TYPES[fc.type].unit && E.cardUnitKey(fc)) || (ui.mode && ui.sel) || null;
    const u = key && v.units[key];
    if (u && !u.tile && u.side === v.you) {
      const tile = E.effectiveTile(v, u);
      if (tile) v = { ...v, units: { ...v.units, [key]: { ...u, tile, entering: true } } };
      if (ui.enterShown !== key) { ui.enterShown = key; ui.enterDrop = key; } else ui.enterDrop = null;
    } else ui.enterShown = null;
  }
  const pv = !play.active && ui.mode && ui.mode.preview;
  if (pv && v.units[pv.key] && pv.tiles.length > 1) v = { ...v, units: { ...v.units, [pv.key]: { ...v.units[pv.key], tile: pv.tiles[pv.tiles.length - 1] } } };
  const rot = ui.rot ?? (ui.rot = getRot(v));
  const L = layout(v, rot);
  const L0 = rot ? layout(v, 0) : L;
  const rivers = A.riverEnds(v.tiles.map((t) => ({ ...t, feat: t.feat || E.TILES?.[t.id]?.feat })), L0.pos, TW, TH);
  const mode = ui.mode;
  const hlTiles = new Set(mode?.hlTiles || []);
  const pathTiles = new Set(mode?.path || []);
  const pickUnits = new Map(mode?.pickUnits || []);
  let s = `<svg class="board${mode?.onTile && !mode?.onUnit ? ' tilepick' : ''}" style="--ar:${(L.W + 12) / (L.H + 12)}" viewBox="-6 -6 ${L.W + 12} ${L.H + 12}" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  let tgts = ''; // mortar target sights, drawn above the tokens so a crowded tile can't hide them
  for (const t of v.tiles) {
    const { x, y } = L.pos[t.id];
    const cls = ['tile', hlTiles.has(t.id) ? 'hl' : '', pathTiles.has(t.id) ? 'path' : '', mode?.hlTiles && !hlTiles.has(t.id) && !pathTiles.has(t.id) ? 'dim' : ''].join(' ');
    s += `<g class="${cls}" data-tile="${t.id}" transform="translate(${x},${y})">`;
    // The terrain turns with the map, so rivers and roads still line up from tile to tile.
    s += rot ? `<g transform="rotate(${rot} ${TW / 2} ${TH / 2})">${A.tileArt(t, TW, TH, rivers[t.id])}</g>` : A.tileArt(t, TW, TH, rivers[t.id]);
    s += `<rect class="base" x="2" y="2" width="${TW - 4}" height="${TH - 4}" rx="6" fill="none"/>`;
    // cover shield
    s += `<path d="M10 ${TH - 32} h24 v11 q0 11 -12 15 q-12 -4 -12 -15z" fill="#2b2a24" stroke="#fff" stroke-width="1.5"/><text x="22" y="${TH - 14}" font-size="13" fill="#fff" text-anchor="middle" font-family="Oswald">${t.cover === 'hill' ? '3/1' : t.cover}</text>`;
    // objective flag: gold and glowing when someone controls it
    if (t.obj) {
      const owner = E.SIDES.find((sd) => v.control[t.id][sd] === 'controlled');
      s += `<g class="flag ${owner ? 'held ' + owner : ''}" transform="translate(${TW - 48} 8)"><path d="M0 0 h40 l-9 13 l9 13 h-40z" fill="${owner ? '#e9b842' : '#c9895b'}" stroke="${owner ? A.SIDE_INK[owner] : '#7d4b27'}" stroke-width="${owner ? 3 : 1.5}" ${owner ? 'filter="url(#glow)"' : ''}/><text x="15" y="19" font-size="17" fill="${owner ? '#2b2a24' : '#fff'}" text-anchor="middle" font-family="Oswald">${t.obj}</text></g>`;
    }
    // radio marker (Critical Intelligence)
    if (v.radio === t.id) s += `<g transform="translate(${TW - 30} ${t.obj ? 40 : 10})"><rect x="0" y="0" width="22" height="24" rx="4" fill="#fff" stroke="#2b2a24" stroke-width="1.5"/><path d="M11 21 V8 M6 21 L11 8 L16 21 M7 6 Q11 2 15 6 M5 4 Q11 -2 17 4" stroke="#2b2a24" stroke-width="1.6" fill="none"/></g>`;
    // control markers
    let mx = 8;
    for (const side of E.SIDES) {
      const st = v.control[t.id][side];
      if (!st) continue;
      const col = A.SIDE_INK[side];
      if (st === 'controlled') s += `<g transform="translate(${mx + 12} 20)"><g class="cmark" data-cm="${t.id}-${side}"><circle r="12" fill="${col}" stroke="#fff" stroke-width="2"/>${A.emblem(side, side === 'US' ? 21 : 17)}</g></g>`;
      else s += `<g transform="translate(${mx + 12} 20)"><g class="cmark" data-cm="${t.id}-${side}"><circle r="11" fill="#fff" stroke="${col}" stroke-width="3"/><g transform="scale(.42)">${A.icon('Scout', col)}</g></g></g>`;
      mx += 27;
    }
    // Entry markers: one pill per side on this tile, listing every squad and specialist that enters here.
    const SHORT = { Sniper: 'SNIPER', Mortar: 'MORTAR' };
    E.SIDES.forEach((side) => {
      const sp = v.spawns.filter((p) => p.tile === t.id && p.side === side);
      if (!sp.length) return;
      const label = sp.some((p) => p.filter === 'all') ? 'ALL' : sp.flatMap((p) => p.squads || (p.types || []).map((x) => SHORT[x] || x)).join(' ');
      // Long lists shrink their lettering so the pill stays inside the tile, clear of the cover shield.
      const room = TW - 46, want = 40 + label.length * 5.6;
      const w = Math.min(room, want), fs = want > room ? 9.5 * room / want : 9.5;
      s += `<g transform="translate(${TW - 6 - w / 2} ${TH - 11})"><rect x="${-w / 2}" y="-8" width="${w}" height="15" rx="7.5" fill="${A.SIDE_INK[side]}" stroke="#fff" stroke-width="1.5"/><text y="${3 + fs * 0.05}" font-size="${fs.toFixed(1)}" text-anchor="middle" fill="#fff" font-family="Oswald" letter-spacing=".3" ${want > room ? `textLength="${w - 12}" lengthAdjust="spacingAndGlyphs"` : ''}>ENTRY ${esc(label)}</text></g>`;
    });
    // Mortar target: a large sight centered on the tile (side by side only if both sides aim at the same tile).
    const both = E.SIDES.every((sd) => v.targets[sd] === t.id);
    E.SIDES.forEach((side, i) => {
      if (v.targets[side] === t.id) {
        const col = A.SIDE_INK[side], dx = both ? (i ? 30 : -30) : 0;
        tgts += `<g transform="translate(${x + TW / 2 + dx},${y + TH / 2})" pointer-events="none"><g class="target" data-tg="${side}" opacity=".8">${['#fff', col].map((c, k) => `<g stroke="${c}" fill="none" stroke-linecap="round"${k ? '' : ' opacity=".55"'}><circle r="40" stroke-width="${k ? 2.5 : 5}"/><circle r="18" stroke-width="${k ? 2 : 4.5}"/><path d="M-52 0h24M28 0h24M0 -52v24M0 28v24" stroke-width="${k ? 2.5 : 5}"/><circle r="${k ? 2.5 : 4}" fill="${c}" stroke="none"/></g>`).join('')}</g></g>`;
      }
    });
    s += `</g>`;
  }
  // units
  // Paths of the latest move stay drawn until you continue.
  for (const tr of pv && pv.tiles.length > 1 ? [...trails, { side: pv.side, tiles: pv.tiles }] : trails) {
    const pts = tr.tiles.map((t) => tileCenter(L, t));
    if (pts.length < 2 || pts.some((p) => !p)) continue;
    const ink = A.SIDE_INK[tr.side] || '#2b2a24';
    // Each leg is drawn on its own. A leg that goes back over ground already covered curves off
    // to one side, so an out-and-back path shows both legs.
    const used = {};
    let d = '', tail = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const key = [tr.tiles[i], tr.tiles[i + 1]].sort().join('|');
      const c = (used[key] = (used[key] || 0) + 1) - 1;
      if (!c) { d += `M${p.x},${p.y} L${q.x},${q.y} `; tail = p; continue; }
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const bend = 60 * Math.ceil(c / 2) * (c % 2 ? 1 : -1);
      const cx = (p.x + q.x) / 2 + (-(q.y - p.y) / len) * bend, cy = (p.y + q.y) / 2 + ((q.x - p.x) / len) * bend;
      d += `M${p.x},${p.y} Q${cx},${cy} ${q.x},${q.y} `;
      tail = { x: cx, y: cy };
    }
    const last = pts[pts.length - 1];
    const ang = Math.atan2(last.y - tail.y, last.x - tail.x);
    s += `<g class="pathtrail"><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 10"/><circle cx="${pts[0].x}" cy="${pts[0].y}" r="7" fill="#fff" stroke="${ink}" stroke-width="3"/><path d="M-9 -9 L9 0 L-9 9 Z" fill="${ink}" stroke="#fff" stroke-width="2" transform="translate(${last.x - Math.cos(ang) * 30},${last.y - Math.sin(ang) * 30}) rotate(${ang * 180 / Math.PI})"/></g>`;
  }
  const slots = unitSlots(v, L);
  let top = '';
  if (play.active && play.aim) {
    const p = play.aim, a = slots[p.att] ? { x: slots[p.att].cx, y: slots[p.att].cy } : tileCenter(L, p.from), t = slots[p.tgt] ? { x: slots[p.tgt].cx, y: slots[p.tgt].cy } : tileCenter(L, p.to);
    if (a && t) {
      const d = p.kind === 'blast' ? `M${a.x},${a.y} Q${(a.x + t.x) / 2},${Math.min(a.y, t.y) - 120} ${t.x},${t.y}` : `M${a.x},${a.y} L${t.x},${t.y}`;
      s += `<g class="aimline" pointer-events="none"><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="10" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${A.SIDE_INK[p.side] || '#b5361f'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="12 8"/><circle cx="${t.x}" cy="${t.y}" r="30" fill="none" stroke="#b5361f" stroke-width="4"/></g>`;
    }
  }
  for (const u of Object.values(v.units)) {
    const sl = slots[u.key];
    if (!sl) continue;
    const pick = pickUnits.has(u.key);
    const sel = ui.sel === u.key;
    // The unit doing the shooting glows too, so both ends of the attack stand out.
    const firing = play.active ? play.attacker === u.key : ui.mode?.attacker === u.key;
    const ready = !play.active && !ui.mode && !!readyCard(u.key);
    const ent = u.entering ? ` entering${ui.enterDrop === u.key ? ' enterdrop' : ''}` : '';
    s += `<g class="unit ${pick ? 'pick' : ''} ${sel ? 'sel' : ''} ${firing ? 'firing' : ''} ${ready ? 'ready' : ''}${ent}" data-unit="${u.key}" transform="translate(${sl.cx},${sl.cy})">${firing ? `<circle class="firering" r="${sl.r + 7}"/>` : ''}${ready ? `<circle class="readyring" r="${sl.r + 5}"/>` : ''}${u.entering ? `<circle class="enterring" r="${sl.r + 5}"/>` : ''}<g class="tk">${A.token(u, sl.r)}</g>`;
    s += `</g>`;
    // Labels go in a layer above every token, so a crowded tile can't hide them. They shrink with
    // the tokens so neighbouring labels don't overlap.
    const k = Math.min(1, (sl.r * 2 + 1) / 48);
    if (firing) top += `<g class="unitlabel" transform="translate(${sl.cx},${sl.cy - sl.r - 8 * k}) scale(${k})" pointer-events="none"><rect x="-30" y="-11" width="60" height="20" rx="10" fill="#c0281b" stroke="#fff" stroke-width="2"/><text y="4" font-size="12" text-anchor="middle" fill="#fff" font-family="Oswald" letter-spacing="1">FIRING</text></g>`;
    if (pick && pickUnits.get(u.key)) top += `<g class="unitlabel" transform="translate(${sl.cx},${sl.cy - sl.r + 2 * k}) scale(${k})" pointer-events="none"><rect x="-24" y="-11" width="48" height="20" rx="10" fill="#2b2a24" stroke="#f2c14e" stroke-width="2"/><text y="4" font-size="13" text-anchor="middle" fill="#fff" font-family="Oswald">${pickUnits.get(u.key)}</text></g>`;
  }
  s += tgts + top + '<g id="fxlayer"></g></svg>';
  return s;
}

// Where each unit token sits: tokens sharing a tile are laid out in a small grid.
function unitSlots(v, L) {
  const out = {};
  const byTile = {};
  for (const u of Object.values(v.units)) if (u.tile) (byTile[u.tile] ||= []).push(u);
  for (const [tid, us] of Object.entries(byTile)) {
    const P = L.pos[tid];
    if (!P) continue;
    us.sort((a, b) => (a.side === b.side ? a.key.localeCompare(b.key) : a.side === v.you ? 1 : -1));
    const n = us.length, cols = n <= 4 ? 2 : 3, r = n <= 2 ? 31 : n <= 4 ? 25 : 19;
    const gap = r * 2 + 3;
    const rows = Math.ceil(n / cols);
    us.forEach((u, i) => {
      const inRow = Math.min(cols, n - Math.floor(i / cols) * cols);
      out[u.key] = { cx: P.cx + ((i % cols) - (inRow - 1) / 2) * gap, cy: P.cy + 5 + (Math.floor(i / cols) - (rows - 1) / 2) * gap, r };
    });
  }
  return out;
}

// ------------------------------------------------------------------ objective bars
const SIDE_LABEL = { US: 'America', DE: 'Germany' };
// A small red tally of cards this side has lost to casualties. Tap it to jump to the list.
function casChip(v, side) {
  const n = lostCount(side === v.you ? v.me.removed : v.them.removed);
  return n ? `<button class="caschip" data-cas="${side}" title="Casualties"><svg viewBox="0 0 12 12" width="11" height="11"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>${n}</button>` : '';
}
function objectiveBar(v, side) {
  const o = v.objectives[side];
  const name = SIDE_LABEL[side];
  const init = (ui.initOverride ?? v.initiative) === side ? '<span class="initpill">Initiative</span>' : '';
  if (o.type !== 'control') {
    const enemy = E.other(side);
    const left = Object.values(v.units).filter((u) => u.side === enemy && u.type === 'Rifleman' && u.tile).length;
    return `<div class="obj compact ${side}"><b class="objname">${name}</b>${init}<span class="objgoal">Pin the enemy. Riflemen left: <b>${left}</b></span>${casChip(v, side)}</div>`;
  }
  // Beyond all hope: the bar turns to a charred, flickering banner. The points it holds still count
  // if both sides end up pinned, so they stay, struck through.
  if (v.hopeless && v.hopeless[side] && !v.winner) {
    return `<div class="obj compact ${side} doomed"><b class="objname">${name}</b>${init}<span class="doomtxt">Beyond all hope</span><span class="objnum">${v.points[side]}/${o.points}</span>${casChip(v, side)}</div>`;
  }
  const had = seen.points && seen.gameId === current.game.id ? seen.points[side] : v.points[side];
  const segs = Array.from({ length: o.points }, (_, i) => {
    const on = i < v.points[side];
    const fresh = on && i >= had;
    const lost = !on && i < had;
    return `<span class="seg ${on ? 'on' : ''} ${fresh ? 'fresh' : ''} ${lost ? 'lost' : ''}" style="--d:${(i - had) * 0.12}s"></span>`;
  }).join('');
  const gained = v.points[side] - had;
  return `<div class="obj compact ${side} ${v.points[side] >= o.points ? 'won' : ''}"><b class="objname">${name}</b>${init}<div class="segs">${segs}</div><span class="objnum">${v.points[side]}/${o.points}</span>${casChip(v, side)}${gained > 0 ? `<div class="gain">+${gained}</div>` : ''}</div>`;
}

// ------------------------------------------------------------------ render game
function statusLine(v) {
  const opp = SIDE_LABEL[E.other(v.you)];
  if (v.winner) return { cls: 'over', text: v.winner === v.you ? `Victory! ${v.winReason}` : `Defeat. ${v.winReason}` };
  if (v.phase === 'bid') {
    if (!v.bids.mineDone) return { cls: 'mine bidding', text: 'Initiative bidding: pick a card from your hand' };
    return { cls: 'wait bidding', text: `Bid placed. Waiting for ${opp} to bid` };
  }
  if (v.active === v.you) return { cls: 'mine', text: 'Your turn: play cards' };
  return { cls: 'wait', text: `${opp} is taking their turn` };
}

// While a replay runs, the board and objective bars show the replayed moment, not the latest state.
function boardView() {
  const v = current.view;
  if (!play.active || !play.board) return v;
  const b = play.board;
  let bv = { ...v, units: b.units, control: b.control, targets: b.targets, round: play.round || v.round };
  bv.points = { US: E.objectivePoints(bv, 'US'), DE: E.objectivePoints(bv, 'DE') };
  if (play.table) bv = tableView(bv, play.table);
  return bv;
}

function bidTray(v) {
  if (v.phase !== 'bid' || v.winner) return '';
  const opp = E.other(v.you);
  const mine = v.bids.mine ? v.me.hand.find((c) => c.id === v.bids.mine) : null;
  const theirs = v.bids.theirsDone && !(play.active && play.pendingTheirBid);
  const fresh = theirs && !ui.theirBidShown && !play.active;
  ui.theirBidShown = theirs;
  return `<div class="bidtray">
    <div class="bidslot ${v.you}" id="bidmine">${mine ? `<div class="cardwrap">${A.cardFace(mine, 'traycard' + (ui.bidPick === mine.id ? ' raised' : '') + (ui.flyingBid === mine.id ? ' landing' : ''))}${ui.bidPick === mine.id ? `<button class="cardact remove" data-bidact="remove" data-id="${mine.id}">Remove bid</button>` : ''}</div>` : '<div class="slotempty">Tap a card<br>to bid</div>'}<span>Your bid</span></div>
    <div class="bidvs">VS</div>
    <div class="bidslot ${opp}" id="bidtheirs">${theirs ? cardBack(opp, 'full' + (fresh ? ' drop' : '')) : '<div class="slotempty wait">Thinking…</div>'}<span>${SIDE_LABEL[opp]}</span></div>
  </div>`;
}

function cardBack(side, cls = '') {
  return `<div class="cardback ${side} ${cls}"><svg viewBox="-60 -60 120 120" style="overflow:visible">${A.emblem(side, side === 'US' ? 132 : 92)}</svg></div>`;
}

// The bottom of the game screen: the scenario, then a tidy row of places to go, then the actions
// that end or remove a battle, kept apart and quieter.
const FICON = {
  forces: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
  flag: '<path d="M6 21V4M6 4c4-2 6 2 10 0v8c-4 2-6-2-10 0"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  luck: '<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>',
};
const ficon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${FICON[k]}</svg>`;
function footPanel(v) {
  const tiles = [
    `<button class="ftile" id="forces">${ficon('forces')}<span>Starting forces</span></button>`,
    `<button class="ftile" id="luckb">${ficon('luck')}<span>Luck so far</span></button>`,
    v.winner ? `<button class="ftile" id="seewin">${ficon('trophy')}<span>Victory screen</span></button>` : '',
  ].filter(Boolean);
  const quiet = [
    !v.winner && !current.solo ? `<button class="fquiet" id="resign">${ficon('flag')}Withdraw</button>` : '',
    current.solo || v.winner ? `<button class="fquiet" id="delgame">${ficon('trash')}Delete game</button>` : '',
  ].filter(Boolean);
  return `<div class="footpanel">
    <div class="fhead"><span class="fnum">${v.scenario}</span><div><small>Scenario</small><b>${esc(v.scenarioName)}</b></div></div>
    <div class="fgrid">${tiles.join('')}</div>
    ${quiet.length ? `<div class="fquietrow">${quiet.join('')}</div>` : ''}
  </div>`;
}

// Test game seat switcher. The side that has to act next is marked, so you know when to hand over.
function soloBar(v) {
  const s = current.solo;
  const needs = (sd) => !s[sd].winner && ((s[sd].phase === 'bid' && !s[sd].bids.mineDone) || (s[sd].phase === 'turn' && s[sd].active === sd));
  return `<div class="solobar"><span>Test game. You are playing</span>${E.SIDES.map((sd) => `<button class="btn small ${v.you === sd ? (sd === 'US' ? 'us' : 'de') : 'ghost'} ${needs(sd) && v.you !== sd ? 'needs' : ''}" data-solo="${sd}">${SIDE_LABEL[sd]}${needs(sd) && v.you !== sd ? '<i>their move</i>' : ''}</button>`).join('')}<small>Switching sides is like handing over the device: the other side catches up on what it missed.</small></div>`;
}

// One side's cards, laid out as on a table: supply, piles and hand, play area.
// Your side sits below the map; the opponent's is mirrored above it.
function pile(kind, side, v) {
  const mine = side === v.you;
  if (kind === 'deck') {
    const held = ui.dealing ? (mine ? v.me.hand.length : v.them.handCount) : play.active && play.hold ? (mine ? play.hold.mine.length : play.hold.opp) : 0; // cards not dealt yet
    const n = (mine ? v.me.deckCount : v.them.deckCount) + held;
    return `<div class="pile" data-zone="${side}-deck">${n ? cardBack(side, 'pileback') : '<div class="pileempty"></div>'}<b class="pcount">${n}</b><span>Deck</span></div>`;
  }
  if (kind === 'discard') {
    const list = mine ? v.me.discard : v.them.discard || [];
    const n = mine ? v.me.discard.length : v.them.discardCount;
    const top = list[list.length - 1];
    // Both discard piles show their top card; only yours opens to show everything in it.
    if (!mine) return `<div class="pile" data-zone="${side}-discard">${top ? tinyCard(top) : n ? cardBack(side, 'pileback') : '<div class="pileempty"></div>'}<b class="pcount">${n}</b><span>Discard</span></div>`;
    return `<button class="pile pilebtn" data-zone="${side}-discard" id="mydiscard" ${n ? '' : 'disabled'}>${top ? tinyCard(top) : '<div class="pileempty"></div>'}<b class="pcount">${n}</b><span>Discard</span></button>`;
  }
  return '';
}

function playRow(cards, side) {
  return `<div class="playrow" data-zone="${side}-play">${cards.length ? cards.map((c) => tinyCard(c)).join('') : '<span class="muted small">Nothing played yet</span>'}</div>`;
}

// Inspire on the main screen: your play area, with the cards you may return glowing.
function inspirePicker(v) {
  const ins = ui.mode.inspire;
  const n = ins.picked.length;
  const cards = v.me.play.map((c) => {
    const ok = ins.choices.includes(c.id);
    const on = ins.picked.includes(c.id);
    return `<div class="ipick ${ok ? 'can' : 'nope'} ${on ? 'on' : ''}" ${ok ? `data-ipick="${c.id}"` : ''}>${A.cardFace(c)}${on ? '<b class="icheck">Back to hand</b>' : ''}</div>`;
  }).join('');
  return `<div class="zrow bolsterpick inspirepick" id="inspirepick"><div class="zlabel">Inspire from your play area</div>
    <p class="bhint">${ins.choices.length ? (ins.x > 1 ? `Tap glowing cards to return up to ${ins.x} to your hand, then lock in.` : 'Tap a glowing card to return it to your hand.') : 'No cards in your play area can be inspired by this card.'}</p>
    <div class="iplay">${cards || '<p class="muted">Nothing played yet.</p>'}</div>
    <div class="bactions"><button class="btn bcancel" data-bcancel>Cancel</button>${ins.x > 1 ? `<button class="btn ${v.you === 'US' ? 'us' : 'de'} block" data-block ${n ? '' : 'disabled'}>Lock in inspire${n ? ` (${n})` : ''}</button>` : ''}</div></div>`;
}

// Bolster on the main screen: your supply laid out as clusters; tap a cluster to take one card from it.
function bolsterPicker(v) {
  const b = ui.mode.bolster;
  const full = b.picked.length >= b.x;
  const stack = (g) => {
    const ok = g.filter((c) => b.choices.some((x) => x.id === c.id));
    const picked = g.filter((c) => b.picked.includes(c.id)).length;
    const left = g.length - picked;
    const can = ok.length > picked && !full;
    const shown = g.filter((c) => !b.picked.includes(c.id)).slice(0, 4).map((c) => ({ ...c, id: '' }));
    return `<div class="bstack ${ok.length ? '' : 'nope'} ${can ? 'can' : ''} ${picked ? 'has' : ''}" ${ok.length ? `data-bgroup="${esc(E.cardLabel(g[0]))}"` : ''}>${fanStack(g, shown, left)}</div>`;
  };
  const stacks = v.me.supply.length ? supplyRows(v.me.supply, stack, (fog) => fogRowHtml(fog.map((c) => ({ ...c, id: '' })), 'nope')) : '';
  const chosen = b.picked.map((id) => v.me.supply.find((c) => c.id === id)).filter(Boolean);
  // The lineup: one slot per card you may take. Chosen cards line up here; tap one to put it back.
  const slots = Array.from({ length: b.x }, (_, i) => chosen[i]
    ? `<div class="bslot filled" data-bunpick="${chosen[i].id}">${A.cardFace(chosen[i])}</div>`
    : `<div class="bslot"><span>${i + 1}</span></div>`).join('');
  return `<div class="zrow bolsterpick" id="bolsterpick"><div class="zlabel">Bolster from your supply <span class="bcount">${b.picked.length} of ${b.x}</span></div>
    <p class="bhint">Tap a glowing stack to line a card up. Tap a lined-up card to put it back.</p>
    <div class="blineup">${slots}</div>
    ${stacks || '<p class="muted">Your supply is empty.</p>'}
    <div class="bactions"><button class="btn bcancel" data-bcancel>Cancel</button><button class="btn ${v.you === 'US' ? 'us' : 'de'} block" data-block ${b.picked.length ? '' : 'disabled'}>Bolster</button></div></div>`;
}

const pendingCas = (side) => (play.active && play.pendingCas ? play.pendingCas.filter((c) => c.side === side) : []);

function oppZone(v) {
  const opp = E.other(v.you);
  const g = current.game;
  const name = (opp === 'US' ? g.us_name : g.de_name) || SIDE_LABEL[opp];
  const extra = pendingCas(opp);
  const n = ui.dealing ? 0 : (v.them.hand ? v.them.hand.length : Math.max(0, v.them.handCount - (play.active && play.hold ? play.hold.opp : 0))) + extra.length;
  // Mirrors your side: supply on the outside, then piles, hand, and the play area nearest the map.
  return `<section class="zone them ${opp}">
    <div class="zonehead"><b>${SIDE_LABEL[opp]}</b><span>${esc(name)}</span></div>
    <div class="zrow"><div class="zlabel">Supply</div><div data-zone="${opp}-supply">${clusters(v.them.supply)}</div></div>
    ${casualtyRow(v.them.removed, 'Casualties')}
    <div class="zrow piles">${pile('deck', opp, v)}${pile('discard', opp, v)}</div>
    <div class="row handhead"><h3>Their hand</h3></div>
    ${oppHand(v, opp, n)}
    <div class="zrow"><div class="zlabel">Their play area</div>${playRow(v.them.play, opp)}</div>
  </section>`;
}

// Their hand, at the same size as yours: face down, or face up while they are taking their turn.
function oppHand(v, opp, n) {
  if (v.them.hand) {
    // The hand turns face up once per turn: every card is a two-sided card that flips over in place.
    // The flip's progress is kept, so a redraw partway through carries on instead of starting over.
    if (play.table) return `<div class="hand opp open" data-zone="${opp}-hand">${v.them.hand.map((c, i) => `<div class="ohc" style="--i:${i}"><div class="flip">${A.cardFace(c)}${cardBack(opp, 'full ohback')}</div></div>`).join('') || '<p class="muted">No cards in hand.</p>'}</div>`;
    const key = current.game.id + '-' + v.round + '-' + v.active;
    if (!ui.oppFlip || ui.oppFlip.key !== key) ui.oppFlip = { key, state: ui.holdOppFlip ? 'hold' : 'go', t0: performance.now() };
    const f = ui.oppFlip;
    const gone = performance.now() - f.t0;
    const cls = f.state === 'hold' ? 'flipback' : f.state === 'go' && gone < 2000 && !reduceMotion() ? 'flipping' : '';
    if (f.state === 'go' && gone >= 2000) f.state = 'done';
    const cards = v.them.hand.concat(pendingCas(opp).map((c) => c.card));
    return `<div class="hand opp open ${cls}" style="--off:${cls === 'flipping' ? -Math.round(gone) : 0}ms" data-zone="${opp}-hand">${cards.map((c, i) => `<div class="ohc" style="--i:${i}"><div class="flip">${A.cardFace(c)}${cardBack(opp, 'full ohback')}</div></div>`).join('') || '<p class="muted">No cards in hand.</p>'}</div>`;
  }
  // During a replay each face-down card carries its id, so a card can fly from its own place.
  const ids = v.them.handIds || [];
  const backs = Array.from({ length: n }, (_, i) => (ids[i] ? cardBack(opp, 'full').replace('class="cardback', `data-mid="${ids[i]}" class="cardback`) : cardBack(opp, 'full')));
  return `<div class="hand opp" data-zone="${opp}-hand">${backs.join('') || '<p class="muted">No cards in hand.</p>'}</div>`;
}

// You went first and ended your turn: glide down to your opponent's hand and turn it face up there.
async function showOppHandFlip() {
  ui.holdOppFlip = false;
  const f = ui.oppFlip;
  if (!f || f.state !== 'hold') return;
  const go = () => {
    f.state = 'go'; f.t0 = performance.now();
    const h = document.querySelector('#app .hand.opp');
    if (!h) return;
    h.classList.remove('flipback');
    if (reduceMotion()) return;
    h.style.setProperty('--off', '0ms');
    h.classList.add('flipping');
  };
  if (reduceMotion()) return go();
  await sleep(450); // your played cards head to the discard pile first
  const h = document.querySelector('#app .hand.opp');
  if (h) { const r = h.getBoundingClientRect(); await bringIntoView(r.top - 30, r.bottom + 10); }
  go();
}

// Your discard pile, laid out so you can see every card in it.
function showDiscard() {
  const v = current.view;
  if (!v || !v.me.discard.length) return;
  const ov = document.createElement('div');
  ov.className = 'discardview';
  const cards = v.me.discard.slice().reverse();
  ov.innerHTML = `<div class="dvhead"><b>Your discard pile (${cards.length})</b></div><p class="muted small">Newest first. Tap anywhere outside the cards to close.</p><div class="dvgrid">${cards.map((c) => A.cardFace(c)).join('')}</div><button class="dvclose">Close</button>`;
  ov.querySelectorAll('[data-card]').forEach((el) => el.removeAttribute('data-card'));
  const close = () => ov.remove();
  // Close sits at the bottom, under your thumb; tapping the background closes it too.
  ov.onclick = (e) => { if (!e.target.closest('.card') || e.target.closest('.dvclose')) close(); };
  document.body.appendChild(ov);
}

// Hands shrink so four cards (or more, if you hold more) fit in one row without scrolling.
// Cards are shrunk with the standard scale property plus negative margins (not CSS zoom, which
// iPhone Safari handles differently), so every browser measures and animates them the same way.
function fitHands() {
  // Reset every card, measure them all in one go, then size them. Reading a width straight after
  // changing a card's style makes the browser lay the page out again, once per card, so the reads
  // and writes are kept in separate passes.
  const cardOf = (it) => (it.matches('.cardwrap') ? it.querySelector('.card') || it : it); // with a Bid button, only the card shrinks
  const rows = [...document.querySelectorAll('#app .hand')]
    .map((h) => ({ h, els: [...h.children].filter((c) => c.matches('.card, .ohc, .cardback, .cardwrap')).map(cardOf) }))
    .filter((r) => r.els.length);
  for (const r of rows) for (const el of r.els) { el.style.scale = ''; el.style.marginRight = el.style.marginBottom = ''; }
  for (const r of rows) {
    r.w = r.els.map((el) => el.offsetWidth);
    r.hh = r.els.map((el) => el.offsetHeight);
    const cs = getComputedStyle(r.h);
    r.width = r.h.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
  }
  const size = (el, z, w, h) => {
    if (z >= 0.999) return;
    el.style.transformOrigin = 'top left';
    el.style.scale = z.toFixed(3);
    el.style.marginRight = (-(1 - z) * w).toFixed(1) + 'px';
    el.style.marginBottom = (-(1 - z) * h).toFixed(1) + 'px';
  };
  for (const r of rows) {
    const gap = 6, n = Math.max(4, r.els.length);
    const natural = Math.max(...r.w.map((w) => w || 132)) || 132;
    const fi = r.els.findIndex((el) => el.classList.contains('focus'));
    if (fi < 0) {
      const z = Math.min(1, (r.width - gap * (n - 1)) / (n * natural));
      r.els.forEach((el, i) => size(el, z, r.w[i], r.hh[i]));
      continue;
    }
    // The opened card takes most of the row; the rest shrink beside it so nothing is pushed off.
    const fw = r.w[fi], others = r.els.length - 1;
    const avail = r.width - gap * (r.els.length - 1);
    const fz = Math.min(1, (others ? avail * 0.62 : avail) / fw);
    const ow = others ? Math.max(...r.w.filter((_, i) => i !== fi)) : natural;
    const oz = others ? Math.min(1, (avail - fw * fz) / (others * ow)) : 1;
    r.els.forEach((el, i) => size(el, i === fi ? fz : oz, r.w[i], r.hh[i]));
  }
}
addEventListener('resize', () => fitHands());

let trails = []; // [{ side, tiles: [from, ...path] }]
// Map zoom levels: 1 shows the whole map, the others enlarge it inside a scrolling frame.
const ZOOMS = [1, 1.7, 2.5];
const SIDE_SCROLLERS = ['#hand', '.hand.opp', '#board', '.iplay', '.blineup', '.zone.mine .playrow', '.zone.them .playrow'];

// The battle log, one fold per round (newest round on top, entries in the order they happened).
// Bookkeeping that tells you nothing about the battle stays out of the log: bids being placed or
// changed, actions taken back, decks reshuffling, the start-of-round draw and the end of each turn.
const LOG_NOISE = /initiative card\.$|took back their last action\.$|shuffled their discard pile|^Round \d+ begins| ended their turn\.$/;
function logRounds(v) {
  const rounds = new Map();
  for (const l of v.log) {
    if (LOG_NOISE.test(l.text)) continue;
    if (!rounds.has(l.round)) rounds.set(l.round, []);
    rounds.get(l.round).push(l);
  }
  const open = (ui.logRounds ||= {});
  const line = (l) => `<div class="${l.side || ''}">${l.dice ? `<span class="logdice">${l.dice.map((d) => `<b class="${d === 0 || d >= l.need ? 'ok' : ''}">${d === 0 ? 10 : d}</b>`).join('')}</span> ` : ''}${esc(tell(l, v.tiles))}</div>`;
  return `<div class="logrounds">${[...rounds.entries()].sort((a, b) => b[0] - a[0]).map(([r, ls]) => {
    const rev = ls.find((l) => l.reveal);
    const acts = ls.filter((l) => l.card && !/entered the board/.test(l.text)).length;
    const isOpen = open[r] ?? (r === current.view.round); // the current round starts open
    const sub = r ? [rev ? `${SIDE_LABEL[rev.reveal.init]} initiative` : r === v.round && v.phase === 'bid' ? 'Bidding' : '', acts ? `${acts} action${acts === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') : '';
    return `<details class="loground" data-round="${r}" ${isOpen ? 'open' : ''}><summary><b>${r ? `Round ${r}` : 'Setup'}</b><span>${sub}</span></summary><div class="log">${ls.map(line).join('')}</div></details>`;
  }).join('')}</div>`;
}

// The moment a side goes beyond all hope, once per side per game: a dark, smoky card across the screen.
function maybeDoom(v) {
  if (!v || !v.hopeless || v.winner || play.active) return;
  for (const side of E.SIDES) {
    if (!v.hopeless[side]) continue;
    const key = `un-doom-${current.game.id}-${side}`;
    if (lsGet(key)) continue;
    lsSet(key, 1);
    const you = side === v.you && !current.solo;
    const ov = document.createElement('div');
    ov.className = `doomov ${side}`;
    ov.innerHTML = `<div class="doomsmoke"></div><div class="doombox">
      <div class="doomkick">${you ? 'Your platoon' : esc(SIDE_LABEL[side])}</div>
      <div class="doomtitle">Beyond all hope</div>
      <p>${you ? 'You can never reach your objective points: your Riflemen can no longer take or reach enough ground.' : `${esc(SIDE_LABEL[side])} can never reach its objective points: its Riflemen can no longer take or reach enough ground.`} ${you ? 'You now count' : 'They now count'} as pinned. Fall behind on points and the battle is lost. If both sides end up pinned, objective points decide it.</p>
      <span class="doomhint">Tap to continue</span></div>`;
    document.body.appendChild(ov);
    const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 400); };
    ov.onclick = close;
    setTimeout(close, 6500);
    return;
  }
}

function renderGame() {
  if (current.view) A.setNameScenario(current.view.scenario);
  wake(); // anything new on screen wakes the looping animations
  const v0 = current.view;
  if (!v0) return;
  if (v0.hopeless && (v0.hopeless.US || v0.hopeless.DE)) setTimeout(() => maybeDoom(current.view), 400);
  const v = boardView();
  const g = current.game;
  const before = captureCards();
  const sideScroll = SIDE_SCROLLERS.map((q) => document.querySelector('#app ' + q)?.scrollLeft || 0);
  const boardTop = document.querySelector('#app #board')?.scrollTop || 0;
  const st = play.active && (play.recap || play.side !== v.you) ? { cls: 'wait replay', text: play.watch ? 'Battle replay' : play.recap ? 'Catching you up' : `${SIDE_LABEL[E.other(v.you)]} is taking their turn` } : statusLine(v);
  const canReplay = !play.active && replayRange(v0);
  const lastLog = v.log.slice().reverse();
  const bidding = v.phase === 'bid' && !v.winner && !play.active;
  if (!bidding) ui.bidPick = null;
  if (!myTurn() || play.active || !v.me.hand.some((c) => c.id === ui.focus)) ui.focus = null;
  const handCls = (c) => [ui.cardSel === c.id ? 'sel' : '', v.phase === 'bid' && v.bids.mine === c.id ? 'bid' : '', bidding && ui.bidPick === c.id ? 'raised' : ''].join(' ');
  const handCard = (c) => {
    if (ui.focus === c.id) return focusCard(c, v);
    if (!bidding || ui.bidPick !== c.id) return A.cardFace(c, handCls(c));
    const act = v.bids.mine === c.id ? ['remove', 'Remove bid'] : v.bids.mineDone ? ['change', 'Change bid'] : ['bid', 'Bid'];
    return `<div class="cardwrap">${A.cardFace(c, handCls(c))}<button class="cardact ${act[0]}" data-bidact="${act[0]}" data-id="${c.id}">${act[1]}</button></div>`;
  };
  const me = v.you, opp = E.other(me);
  // The map is most of the page. When its drawing has not changed (tapping a card, arming End turn,
  // opening the log) the map already on screen is kept instead of being rebuilt, so taps stay quick.
  // It is rebuilt whenever a replay is playing or anything has drawn on it since (see svgEl).
  const boardStr = boardSVG(v);
  const oldSvg = document.querySelector('#app #board svg.board');
  const keepBoard = !play.active && oldSvg && !oldSvg.__touched && oldSvg.__str === boardStr;
  const handList = ui.dealing ? [] : v.me.hand.filter((c) => !(bidding && c.id === v.bids.mine) && !(play.active && play.hold && play.hold.mine.includes(c.id))).concat(pendingCas(me).map((c) => c.card));
  $app.innerHTML = `
  <div class="table ${ui.mode && !ui.mode.noBar ? 'hasmode' : ''}">
    ${current.solo ? soloBar(v) : ''}
    <div class="status ${st.cls}"><span>${esc(st.text)}</span><span class="statright">${canReplay ? '<button class="replaybtn" id="replay" title="Replay what your opponent did">Replay</button>' : ''}${v.winner && !play.active ? '<button class="replaybtn" id="watchall" title="Watch the whole battle from the start">Watch battle</button>' : ''}<span>Round ${v.round}</span></span></div>
    ${oppZone(v)}
    <div class="objectives one">${objectiveBar(v, opp)}</div>
    <div class="boardbox"><div class="mapbar"><button class="rotbtn" id="rotate" title="Rotate map" aria-label="Rotate map"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button class="rotbtn" id="zoomin" title="Zoom in" aria-label="Zoom in" ${(ui.zoom || 1) >= ZOOMS[ZOOMS.length - 1] ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button><button class="rotbtn" id="zoomout" title="Show the whole map" aria-label="Zoom out" ${(ui.zoom || 1) <= 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button></div><div class="board-wrap ${ui.zoom > 1 ? 'zoomed' : 'fit'}" id="board" style="--z:${ui.zoom || 1}">${keepBoard ? '' : boardStr}</div></div>
    <div class="objectives one">${objectiveBar(v, me)}</div>
    ${ui.mode && !ui.mode.noBar ? `<div class="actionbar"><div class="msg">${ui.mode.msg}</div>${ui.mode.confirm ? (ui.mode.confirmLabel === 'Fire'
      ? `<button class="firebtn${ui.mode.fireShown ? '' : ' first'}" id="mconfirm"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><span>Fire</span></button>`
      : `<button class="btn small us" id="mconfirm" ${ui.mode.canConfirm === false ? 'disabled' : ''}>${ui.mode.confirmLabel || 'Confirm'}</button>`) : ''}<button class="btn small ghost" style="color:#fff" id="mcancel">Cancel</button></div>` : ''}
    <section class="zone mine ${me} ${bidding ? 'bidpanel' : ''}">
      ${bidTray(v)}
      <div class="row handhead"><h3>Your hand</h3>
        ${v.canUndo ? '<button class="btn small ghost" id="undo">Undo</button>' : ''}
        ${myTurn() ? `<button class="btn small ${ui.endArm ? 'armed' : ''}" id="endturn">${ui.endArm ? 'Tap to confirm' : 'End turn'}</button>` : ''}</div>
      ${myTurn() && ui.endArm ? `<div class="endwarn">End your turn? ${ui.endArm > 0 ? `Your ${ui.endArm} unplayed card${ui.endArm > 1 ? 's go' : ' goes'} to your discard pile. ` : ''}Tap again to confirm.</div>` : ''}
      ${myTurn() && !ui.focus && !ui.mode ? '<div class="hint">Tap a card to see what it can do.</div>' : ''}
      <div class="hand ${bidding ? 'bidhand' : ''} ${ui.focus ? 'focushand' : ''} ${myTurn() || (bidding && !v.bids.mineDone) ? 'yourmove' : ''}" id="hand" data-zone="${me}-hand">${handList.map(handCard).join('') || '<p class="muted">No cards in hand.</p>'}</div>
      <div class="zrow piles">${pile('deck', me, v)}${pile('discard', me, v)}</div>
      ${bidding ? `<div class="bidhead"><b>Initiative bidding</b><span>Bid one card. The higher number goes first this round${v.initiative ? `, and a tie stays with ${v.initiative === v.you ? 'you' : SIDE_LABEL[v.initiative]}` : ''}. Your bid card is discarded. ${v.bids.mineDone ? 'Tap a card in your hand to swap it in, or tap your bid card to take it back.' : 'Tap a card to raise it, then tap Bid.'}</span></div>` : ''}
      ${ui.mode && ui.mode.inspire ? inspirePicker(v) : `<div class="zrow"><div class="zlabel">Your play area</div>${playRow(v.me.play, me)}</div>`}
      ${ui.mode && ui.mode.bolster ? bolsterPicker(v) : `<div class="zrow"><div class="zlabel">Your supply</div><div data-zone="${me}-supply">${clusters(v.me.supply)}</div></div>`}
      ${casualtyRow(v.me.removed, 'Your casualties')}
    </section>
    <details class="panel logpanel" ${ui.logOpen ? 'open' : ''}><summary>Battle log</summary>${logRounds(v)}</details>
    ${footPanel(v)}
  </div>`;
  const nb = document.getElementById('board');
  if (keepBoard) nb.appendChild(oldSvg);
  else { const s = nb.querySelector('svg.board'); if (s) s.__str = boardStr; }
  wireGame();
  // Rows that scroll sideways keep their place when the screen redraws.
  SIDE_SCROLLERS.forEach((q, i) => { const el = document.querySelector('#app ' + q); if (el && sideScroll[i]) el.scrollLeft = sideScroll[i]; });
  if (boardTop) document.querySelector('#app #board').scrollTop = boardTop;
  fitHands();
  animateCards(before);
  if (ui.centeredFor !== g.id + v.you) {
    ui.centeredFor = g.id + v.you;
    const b = document.getElementById('board');
    if (b) b.scrollIntoView({ block: 'center' });
  }
}

// ------------------------------------------------------------------ focused card
// Tapping a card in your hand enlarges it; its actions become buttons.
function focusCard(c, v) {
  const t = E.CARD_TYPES[c.type];
  const unit = t.unit ? v.units[E.cardUnitKey(c)] : null;
  const note = c.type === 'FogOfWar' ? '<p class="fnote">Fog of War cannot be played. Use it to bid for initiative, or remove it with a Scout’s Recon.</p>'
    : unit && unit.suppressed ? '<p class="fnote warn">This unit is suppressed. Any action only rallies it (flips it back to ready).</p>'
    : unit && !unit.tile ? '<p class="fnote">Off the board. Playing an action brings it on at its entry tile first.</p>' : '';
  const btns = t.actions.map((a) => {
    const why = actionBlocked(c, unit, a);
    return `<button class="fact" data-fact="${a.k}" ${why ? 'disabled' : ''}><b>${E.ACTION_NAME[a.k]}${a.x ? ` <span class="num">${a.x}</span>` : ''}${a.squad ? ` <b class="sqi sq${c.squad}">${c.squad}</b>` : ''}</b><small>${esc(why || actionHelp(a, c))}</small></button>`;
  }).join('');
  const active = ui.mode && ui.cardSel === c.id;
  // A suppressed unit's card can only rally it: the card shows greyed, with one big Unsuppress button.
  if (unit && unit.suppressed) {
    return `<div class="card focus suppcard ${c.side} ${active ? 'busy' : ''}" data-card="${c.id}">
    <button class="fclose" data-fclose aria-label="Close">✕</button>
    <div class="init">${t.init}</div>${c.squad ? `<div class="sq sq${c.squad}">${c.squad}</div>` : ''}
    <div class="suppwrap"><div class="suppart">${A.cardArt(c)}</div><span class="suppstamp">Suppressed</span></div><div class="t">${esc(t.name)}</div>
    <div class="facts"><button class="fact unsupp" data-fact="${t.actions[0].k}"><b>Unsuppress</b><small>Play this card to rally the unit. It takes no other action.</small></button>
    <button class="fact hunker" data-fact="hunker"><b>Hunker down</b><small>Return this card to your supply. No action.</small></button></div>
  </div>`;
  }
  return `<div class="card focus ${c.side} ${active ? 'busy' : ''}" data-card="${c.id}">
    <button class="fclose" data-fclose aria-label="Close">✕</button>
    <div class="init">${t.init}</div>${c.squad ? `<div class="sq sq${c.squad}">${c.squad}</div>` : ''}
    ${A.cardArt(c)}<div class="t">${esc(t.name)}</div>${note}
    <div class="facts">${btns}${c.type === 'FogOfWar' ? '' : '<button class="fact hunker" data-fact="hunker"><b>Hunker down</b><small>Return this card to your supply. No action.</small></button>'}</div>
  </div>`;
}

// ------------------------------------------------------------------ card movement
// Before each redraw the position of every visible card is noted. After it, cards that moved
// glide from where they were; cards that left the screen fly into the pile they went to.
function captureCards() {
  const out = { cards: {}, zones: {}, oppHand: 0 };
  if (!current.view) return out;
  document.querySelectorAll('#app [data-card]').forEach((el) => {
    if (el.closest('.revealov') || el.classList.contains('flying')) return;
    const r = el.getBoundingClientRect();
    if (r.width && el.dataset.card) out.cards[el.dataset.card] = { r, dz: el.closest('[data-zone]')?.dataset.zone, z: czoom(el), html: el.outerHTML, fogSupply: !!el.closest('.supgrid') && el.classList.contains('fog') };
  });
  document.querySelectorAll('#app [data-zone]').forEach((el) => (out.zones[el.dataset.zone] = el.getBoundingClientRect()));
  // Where every known card was, so a card that appears can come from its real pile.
  const cv = current.view;
  out.where = {};
  const opp = E.other(cv.you);
  for (const z of ['hand', 'play', 'discard', 'supply']) {
    for (const c of cv.me[z] || []) out.where[c.id] = `${cv.you}-${z}`;
    for (const c of cv.them[z] || []) out.where[c.id] = `${opp}-${z}`;
  }
  out.oppHand = document.querySelectorAll('#app .hand.opp > .cardback, #app .hand.opp .ohc').length;
  out.you = current.view.you;
  out.oppRemoved = current.view.them ? current.view.them.removedCount || 0 : 0;
  return out;
}

function zoneOf(v, id) {
  const me = v.you, opp = E.other(me);
  for (const z of ['hand', 'play', 'discard', 'supply', 'removed']) if ((v.me[z] || []).some((c) => c.id === id)) return `${me}-${z}`;
  for (const z of ['hand', 'play', 'discard', 'supply']) if ((v.them[z] || []).some((c) => c.id === id)) return `${opp}-${z}`;
  return id.startsWith(me) ? `${me}-deck` : `${opp}-hand`;
}

// A card leaving the game is flung off the side of the screen, spinning as it goes.
function flingAway(info) {
  const g = document.createElement('div');
  g.innerHTML = info.html;
  const el = g.firstElementChild;
  el.classList.add('flying');
  Object.assign(el.style, { position: 'fixed', left: info.r.left + 'px', top: info.r.top + 'px', width: info.r.width + 'px', margin: 0, zIndex: 60, transformOrigin: 'center', pointerEvents: 'none' });
  document.body.appendChild(el);
  const dx = window.innerWidth - info.r.left + info.r.width;
  el.animate([
    { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
    { transform: 'translate(-12px,-18px) rotate(-6deg) scale(1.05)', opacity: 1, offset: 0.15 },
    { transform: `translate(${dx}px,-140px) rotate(48deg) scale(.9)`, opacity: 0.9 },
  ], { duration: 650, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }).onfinish = () => el.remove();
}

// A discard pile shuffled into a new deck: the discards slide over onto the deck, which riffles.
async function deckShuffleFx(side, stay) {
  const deck = document.querySelector(`#app [data-zone="${side}-deck"]`);
  const disc = document.querySelector(`#app [data-zone="${side}-discard"]`);
  if (!deck || reduceMotion()) return;
  const back = scrollAnchor();
  await showEls(deck, disc);
  const d = deck.getBoundingClientRect();
  const s0 = disc ? disc.getBoundingClientRect() : d;
  const N = 7;
  const cards = Array.from({ length: N }, (_, i) => {
    const g = document.createElement('div');
    g.innerHTML = cardBack(side, 'pileback');
    const el = g.firstElementChild;
    Object.assign(el.style, { position: 'fixed', left: d.left + 'px', top: d.top + 'px', margin: 0, zIndex: 62 + i, pointerEvents: 'none', transition: 'transform .3s cubic-bezier(.3,.7,.3,1)', transform: `translate(${s0.left - d.left}px,${s0.top - d.top}px)` });
    document.body.appendChild(el);
    return el;
  });
  const tag = document.createElement('div');
  tag.className = 'fogtag';
  tag.textContent = side === current.view.you ? 'Shuffling your deck' : 'Shuffling their deck';
  Object.assign(tag.style, { left: d.left + d.width / 2 + 'px', top: d.top - 8 + 'px', animationDuration: '2.1s' });
  document.body.appendChild(tag);
  // Gather the discards onto the deck.
  await sleep(30);
  cards.forEach((c, i) => setTimeout(() => (c.style.transform = `translate(0, ${-i * 1.5}px)`), i * 56));
  await sleep(N * 56 + 280);
  // Riffle twice.
  for (let r = 0; r < 2; r++) {
    cards.forEach((c, i) => (c.style.transform = `translate(${i % 2 ? 34 : -34}px, ${-(i >> 1) * 2}px) rotate(${i % 2 ? 10 : -10}deg)`));
    await sleep(260);
    for (let i = 0; i < N; i++) { cards[i].style.transform = `translate(0, ${-i * 1.5}px)`; await sleep(36); }
    await sleep(160);
  }
  cards.forEach((c) => c.remove());
  deck.classList.remove('fogland'); void deck.offsetWidth; deck.classList.add('fogland');
  setTimeout(() => tag.remove(), 400);
  if (!stay) await returnTo(back);
}

// Opening shuffle: your deck riffles in the middle of the screen, squares up, and drops onto
// your deck pile. The opening hands are then dealt from the decks.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The starting forces of both sides: what is in each deck and each supply at the start of the
// scenario. Shown once when a game begins (before the shuffle), and from the Starting forces button.
function startingCards(scn, side) {
  const out = { deck: [], supply: [] };
  for (const [key, n] of Object.entries(E.SCENARIOS[scn].cards[side])) {
    const [type, squad] = key.split(':');
    for (let i = 0; i < (n.D || 0); i++) out.deck.push({ side, type, squad: squad || null, id: '' });
    for (let i = 0; i < (n.S || 0); i++) out.supply.push({ side, type, squad: squad || null, id: '' });
  }
  return out;
}
function forcesOverlay(v) {
  return new Promise((resolve) => {
    const block = (side) => {
      const c = startingCards(v.scenario, side);
      return `<section class="forces ${side}"><h3><span>${SIDE_LABEL[side]}</span>${side === v.you ? '<i>You</i>' : ''}</h3>
        <div class="fhead">Starting deck <b>${c.deck.length} cards</b></div>${clusters(c.deck)}
        <div class="fhead">Supply <b>${c.supply.length} cards</b></div>${clusters(c.supply)}</section>`;
    };
    const ov = document.createElement('div');
    ov.className = 'forcesov';
    ov.innerHTML = `<div class="forcesbox"><div class="ftitle">${esc(v.scenarioName)}<small>Starting forces</small></div>${block(v.you)}${block(E.other(v.you))}</div><div class="fbar"><button class="btn ${v.you === 'US' ? 'us' : 'de'} block" id="fdismiss">Dismiss</button></div>`;
    document.body.appendChild(ov);
    ov.querySelector('#fdismiss').onclick = () => { ov.classList.add('out'); setTimeout(() => { ov.remove(); resolve(); }, 220); };
  });
}

async function shuffleIntro() {
  const v = current.view;
  const me = v.you;
  const piles = document.querySelector(`#app [data-zone="${me}-deck"]`);
  const hand = document.getElementById('hand');
  if (hand) hand.scrollIntoView({ block: 'center' });
  const ov = document.createElement('div');
  ov.className = 'shuffleov';
  const N = 10;
  ov.innerHTML = `<div class="shufbox"><div class="shuftitle">Shuffling your deck</div><div class="shufdeck">${Array.from({ length: N }, (_, i) => `<div class="sc" style="--i:${i}">${cardBack(me, 'full')}</div>`).join('')}</div></div>`;
  document.body.appendChild(ov);
  const cards = [...ov.querySelectorAll('.sc')];
  const riffle = async () => {
    // Split into two halves, then let them fall back together, interleaved.
    cards.forEach((c, i) => { c.style.transform = `translate(${i % 2 ? 62 : -62}px, ${-(i >> 1) * 2}px) rotate(${i % 2 ? 9 : -9}deg)`; });
    await sleep(300);
    for (let i = 0; i < N; i++) { cards[i].style.transform = `translate(0, ${-i * 1.5}px) rotate(0)`; cards[i].style.zIndex = i; await sleep(36); }
    await sleep(200);
  };
  await sleep(150);
  await riffle();
  await riffle();
  // Bridge: the deck bows up and snaps flat.
  ov.querySelector('.shufdeck').classList.add('bridge');
  await sleep(400);
  ov.querySelector('.shuftitle').textContent = 'Dealing your hand';
  const dst = piles && piles.getBoundingClientRect();
  const box = ov.querySelector('.shufdeck').getBoundingClientRect();
  if (dst) {
    const sx = 70 / box.width;
    ov.querySelector('.shufdeck').animate([{ transform: 'none' }, { transform: `translate(${dst.left - box.left}px, ${dst.top - box.top}px) scale(${sx})` }], { duration: 440, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
  }
  ov.classList.add('fade');
  await sleep(450);
  ov.remove();
}

// Cards drawn into a hand: each one leaves the deck face down, glides to its place and turns over.
// They come one at a time, after anything leaving the hand has gone.
async function drawCardsFx(draws, delay) {
  draws.forEach(([el]) => (el.style.visibility = 'hidden'));
  const mine = draws.filter(([, sd]) => sd === current.view.you);
  let lead = delay;
  if (mine.length) {
    if (delay) { await sleep(delay); lead = 0; }
    // Keep both your deck and your hand on screen while the cards come off the deck.
    const h = document.getElementById('hand'), dk = document.querySelector(`#app [data-zone="${current.view.you}-deck"]`);
    const r = h && h.getBoundingClientRect(), d = dk && dk.getBoundingClientRect();
    if (r) await bringIntoView(Math.min(r.top, d ? d.top : r.top), Math.max(r.bottom, d ? d.bottom : r.bottom), 110);
  }
  draws.forEach(([el, side], i) => setTimeout(() => {
    if (!el.isConnected) return;
    const deck = document.querySelector(`#app [data-zone="${side}-deck"]`);
    const b = el.getBoundingClientRect();
    if (!deck) { el.style.visibility = ''; return; }
    const d = deck.getBoundingClientRect();
    const g = document.createElement('div');
    g.innerHTML = cardBack(side, 'full');
    const back = g.firstElementChild;
    Object.assign(back.style, { position: 'fixed', left: b.left + 'px', top: b.top + 'px', margin: 0, zIndex: 60, pointerEvents: 'none', transformOrigin: 'top left', boxSizing: 'border-box', width: b.width + 'px', height: b.height + 'px' });
    const mark = back.querySelector('svg');
    if (mark) Object.assign(mark.style, { width: b.width * 0.5 + 'px', height: b.width * 0.5 + 'px' });
    document.body.appendChild(back);
    const sx = Math.min(d.width, 70) / b.width;
    back.animate([
      { transform: `translate(${d.left - b.left}px,${d.top - b.top}px) scale(${sx})` },
      { transform: `translate(${(d.left - b.left) * 0.4}px,${(d.top - b.top) * 0.4 - 30}px) scale(${(sx + 1) / 2}) rotate(-4deg)`, offset: 0.5 },
      { transform: 'translate(0,0) scale(1)' },
    ], { duration: 500, easing: 'cubic-bezier(.3,.7,.3,1)' }).onfinish = () => {
      back.remove();
      el.style.visibility = '';
      if (!el.classList.contains('cardback')) el.animate([{ transform: 'perspective(600px) rotateY(90deg)' }, { transform: 'perspective(600px) rotateY(0)' }], { duration: 220, easing: 'ease-out' });
    };
  }, lead + i * 270));
}

// Bring a vertical band of the page (screen coordinates) into view and wait until scrolling has
// really stopped, so animations measure positions that won't move under them.
// The part of the screen that isn't covered: below the sticky header and status line, above the
// caption bar or action bar at the bottom.
function clearArea() {
  let top = 0, bottom = innerHeight;
  for (const q of ['.top', '.table .status']) {
    const el = document.querySelector(q);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.height && r.top < 140) top = Math.max(top, r.bottom);
  }
  for (const q of ['.recapbar.show', '.actionbar']) {
    const el = document.querySelector(q);
    if (el && el.offsetHeight) bottom = Math.min(bottom, innerHeight - el.offsetHeight - 14);
  }
  return { top: top + 8, bottom: bottom - 8 };
}
// Scroll so the stretch of page from top to bottom (screen coordinates) sits in the clear area, and
// wait until the scroll has finished, so nothing starts moving while the page is still gliding.
async function bringIntoView(top, bottom) {
  const c = clearArea();
  if (top >= c.top && bottom <= c.bottom) return false;
  const room = c.bottom - c.top;
  const dy = bottom - top <= room ? (top + bottom) / 2 - (c.top + c.bottom) / 2 : top - c.top;
  if (Math.abs(dy) < 4) return false;
  window.scrollBy({ top: dy, behavior: reduceMotion() ? 'auto' : 'smooth' });
  await settleScroll();
  return true;
}
const rectOf = (els) => {
  const rs = els.filter(Boolean).map((e) => e.getBoundingClientRect()).filter((r) => r.width || r.height);
  if (!rs.length) return null;
  return { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)), left: Math.min(...rs.map((r) => r.left)), right: Math.max(...rs.map((r) => r.right)) };
};
async function showEls(...els) {
  const r = rectOf(els);
  if (r) await bringIntoView(r.top, r.bottom);
}

// How much an element is shrunk by CSS zoom (hand and supply cards are). Transforms on a zoomed
// element are scaled by the same amount, so animation distances are divided by it.
const czoom = (el) => (el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1) || 1;

function animateCards(before) {
  if (ui.skipAnim || play.table) return; // a replay animates its own card moves
  const v = current.view;
  if (!v || reduceMotion() || before.you !== v.you || !Object.keys(before.cards).length) return;
  const zoneRect = (z) => { const el = document.querySelector(`#app [data-zone="${z}"]`); return el ? el.getBoundingClientRect() : before.zones[z]; };
  const moves = [];
  const draws = []; // [element, side] for cards arriving in a hand from that side's deck
  let outs = 0;
  const now = {};
  document.querySelectorAll('#app [data-card]').forEach((el) => { if (!el.closest('.revealov')) now[el.dataset.card] = el; });
  for (const [id, el] of Object.entries(now)) {
    if (el.classList.contains('landing') || el.closest('.bidtray') || id.startsWith('cas')) continue;
    const b = el.getBoundingClientRect();
    let a = before.cards[id] ? before.cards[id].r : null;
    if (!a && el.closest('#hand')) { draws.push([el, v.you]); continue; }
    if (!a && el.closest('.hand.opp')) {
      // Their hand turning face up isn't a draw: only cards beyond what they held come off the deck.
      const faces = [...document.querySelectorAll('#app .hand.opp .ohc .flip > .card')];
      if (faces.indexOf(el) >= before.oppHand) draws.push([el, E.other(v.you)]);
      continue;
    }
    if (!a && el.closest('.bolsterpick')) continue; // lined up for a bolster: it drops in on its own
    // A supply card still in the same supply only shifted with the page layout: nothing to show.
    // The same goes for a card still on the same pile or in the same play area: the page moved, not the card.
    if (a && el.closest('.supgrid, .pile, .playrow') && before.cards[id].dz && before.cards[id].dz === el.closest('[data-zone]')?.dataset.zone) continue;
    if (!a) {
      // New on screen: it came from the pile it was in, or a deck or hidden hand.
      const z = (before.where && before.where[id]) || (id.startsWith(v.you) ? `${v.you}-deck` : `${E.other(v.you)}-hand`);
      a = before.zones[z] || null;
      if (!a) continue;
    }
    if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) < 6) continue;
    const z = czoom(el);
    moves.push(() => el.animate([
      { transform: `translate(${(a.left - b.left) / z}px,${(a.top - b.top) / z}px) scale(${a.width / b.width})`, transformOrigin: 'top left', zIndex: 30 },
      { transform: 'translate(0,0) scale(1)', transformOrigin: 'top left', zIndex: 30 },
    ], { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)' }));
  }
  // Cards that are no longer drawn individually fly to the pile that now holds them.
  for (const [id, info] of Object.entries(before.cards)) {
    if (now[id] || info.fogSupply || id.startsWith('cas')) continue;
    const z = zoneOf(v, id);
    const gone = z === `${v.you}-removed` || (!id.startsWith(v.you) && z === `${E.other(v.you)}-hand` && (v.them.removedCount || 0) > before.oppRemoved);
    if (gone) { if (!play.active) { outs++; moves.push(() => flingAway(info)); } continue; } // during a replay the casualty is shown with its hit
    const to = zoneRect(z);
    if (!to) continue;
    moves.push(() => {
      const g = document.createElement('div');
      g.innerHTML = info.html;
      const el = g.firstElementChild;
      el.classList.add('flying');
      const z = info.z || 1, wN = info.r.width / z;
      Object.assign(el.style, { position: 'fixed', left: info.r.left + 'px', top: info.r.top + 'px', width: wN + 'px', margin: 0, zIndex: 60, transformOrigin: 'top left', pointerEvents: 'none' });
      document.body.appendChild(el);
      el.animate([
        { transform: `translate(0,0) scale(${z})`, opacity: 1 },
        { transform: `translate(${to.left - info.r.left}px,${to.top - info.r.top}px) scale(${Math.min(info.r.width, 70) / wN})`, opacity: 0.35 },
      ], { duration: 560, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' }).onfinish = () => el.remove();
    });
  }
  // The opponent drew face-down cards: the newest backs in their hand come from their deck.
  const backs = [...document.querySelectorAll('#app .hand.opp > .cardback')];
  const drawnBacks = backs.length && !v.them.hand ? Math.max(0, backs.length - before.oppHand) : 0;
  backs.slice(backs.length - drawnBacks).forEach((el) => draws.push([el, E.other(v.you)]));
  // A huge redraw (new game) only deals the cards; the rest just appears.
  if (moves.length > 40) moves.length = 0;
  if (draws.length > 16) return;
  moves.forEach((f) => f());
  if (draws.length) drawCardsFx(draws, outs ? 750 : moves.length ? 350 : 0);
}


function wireGame() {
  const v = current.view;
  document.querySelectorAll('#hand .card').forEach((el) => (el.onclick = () => { if (!play.active) onCardTap(el.dataset.card); }));
  const trayCard = document.querySelector('#bidmine .card');
  if (trayCard) trayCard.onclick = () => { if (play.active) return; ui.bidPick = ui.bidPick === trayCard.dataset.card ? null : trayCard.dataset.card; renderGame(); };
  const sw = document.getElementById('seewin');
  if (sw) sw.onclick = showVictory;
  const md = document.getElementById('mydiscard');
  if (md) md.onclick = () => { if (!play.active) showDiscard(); };
  const rp = document.getElementById('replay');
  if (rp) rp.onclick = () => startReplay();
  const wa = document.getElementById('watchall');
  if (wa) wa.onclick = () => startWatch();
  if (ui.watchNext && current.game && ui.watchNext === current.game.id && current.view && current.view.winner && !play.active) { ui.watchNext = null; setTimeout(startWatch, 400); }
  const et = document.getElementById('endturn');
  if (et) et.onclick = () => {
    if (play.active) return;
    // Two taps on the button itself: the first arms it, the second ends the turn.
    if (ui.endArm) { ui.endArm = null; clearTimeout(ui.endArmT); ui.holdOppFlip = true; return send({ type: 'endTurn' }, { afterApply: showOppHandFlip }); }
    const playable = v.me.hand.filter((c) => c.type !== 'FogOfWar').length;
    ui.endArm = playable || -1;
    clearTimeout(ui.endArmT);
    ui.endArmT = setTimeout(() => { if (ui.endArm) { ui.endArm = null; renderGame(); } }, 5000);
    renderGame();
  };
  document.querySelectorAll('[data-solo]').forEach((b) => (b.onclick = () => {
    if (b.dataset.solo === current.view.you) return;
    ui.soloPin = b.dataset.solo;
    lsSet(SOLO_SIDE_KEY(current.game.id), ui.soloPin);
    ui.mode = null; ui.sel = null; ui.cardSel = null; ui.bidPick = null;
    applyView(current.solo);
  }));
  document.querySelectorAll('[data-cas]').forEach((b) => (b.onclick = () => {
    const row = b.dataset.cas === current.view.you ? document.querySelector('.zone.mine .casrow') : document.querySelector('.zone.them .casrow');
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row?.classList.remove('flash'); void row?.offsetWidth; row?.classList.add('flash');
  }));
  const lk = document.getElementById('luckb');
  if (lk) lk.onclick = () => showLuck();
  const fb = document.getElementById('forces');
  if (fb) fb.onclick = () => forcesOverlay(current.view);
  const dg = document.getElementById('delgame');
  if (dg) dg.onclick = () => confirmSheet('Delete this game for good? This cannot be undone.', 'Delete game', async () => {
    try { await call({ op: 'delete', gameId: current.game.id }); location.hash = '#undaunted'; } catch (er) { toast(er.message); }
  });
  document.querySelectorAll('[data-bidact]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const id = b.dataset.id;
    ui.bidPick = null;
    if (b.dataset.bidact === 'remove') return send({ type: 'unbid' });
    // Get the bid slots and your hand on screen together first, then the card flies up.
    (async () => {
      const tray = document.querySelector('#bidmine'), hand = document.getElementById('hand');
      if (tray && hand) await bringIntoView(tray.getBoundingClientRect().top, hand.getBoundingClientRect().bottom, 110);
      flyBid(id);
      send({ type: 'bid', card: id });
    })();
  }));
  document.querySelectorAll('[data-fclose]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); ui.focus = null; ui.mode = null; ui.sel = null; ui.cardSel = null; renderGame(); }));
  document.querySelectorAll('[data-fact]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const id = b.closest('[data-card]').dataset.card;
    const card = v.me.hand.find((c) => c.id === id);
    if (!card) return;
    const ct = E.CARD_TYPES[card.type];
    const unit = ct.unit ? v.units[E.cardUnitKey(card)] : null;
    const k = b.dataset.fact;
    if (k === 'hunker') return send({ type: 'play', card: id, action: 'hunker' });
    if (unit && unit.suppressed) return send({ type: 'play', card: id, action: k });
    startAction(card, unit, ct.actions.find((x) => x.k === k));
  }));
  const lp = document.querySelector('.logpanel');
  if (lp) lp.ontoggle = (e) => { if (e.target === lp) ui.logOpen = lp.open; };
  // Remember only the folds you open or close yourself.
  document.querySelectorAll('.loground > summary').forEach((sm) => (sm.onclick = () => { const d = sm.parentElement; setTimeout(() => ((ui.logRounds ||= {})[d.dataset.round] = d.open)); }));
  const un = document.getElementById('undo');
  if (un) un.onclick = () => { if (!play.active) send({ type: 'undo' }); };
  const zoomTo = (z) => {
    const b = document.getElementById('board'), fx = (b.scrollLeft + b.clientWidth / 2) / b.scrollWidth, fy = (b.scrollTop + b.clientHeight / 2) / b.scrollHeight;
    ui.zoom = z; renderGame();
    const nb = document.getElementById('board');
    nb.scrollLeft = fx * nb.scrollWidth - nb.clientWidth / 2; nb.scrollTop = fy * nb.scrollHeight - nb.clientHeight / 2;
  };
  document.getElementById('zoomin').onclick = () => zoomTo(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(ui.zoom || 1) + 1)]);
  document.getElementById('zoomout').onclick = () => zoomTo(ZOOMS[Math.max(0, ZOOMS.indexOf(ui.zoom || 1) - 1)]);
  document.getElementById('rotate').onclick = () => { ui.rot = ((ui.rot ?? 0) + 90) % 360; setRot(ui.rot); renderGame(); };
  const rs = document.getElementById('resign');
  if (rs) rs.onclick = () => confirmSheet('Withdraw from this battle? Your opponent wins.', 'Withdraw', () => call({ op: 'resign', gameId: current.game.id }));
  const mc = document.getElementById('mcancel');
  if (mc) mc.onclick = () => { ui.mode = null; ui.sel = null; ui.cardSel = null; renderGame(); };
  if (ui.mode && ui.mode.inspire) {
    const ins = ui.mode.inspire;
    document.querySelectorAll('[data-ipick]').forEach((el) => (el.onclick = () => {
      const id = el.dataset.ipick;
      if (ins.x === 1) { ins.picked = [id]; return ui.mode.confirm(); } // one card: the tap is the choice
      if (ins.picked.includes(id)) ins.picked = ins.picked.filter((x) => x !== id);
      else if (ins.picked.length < ins.x) ins.picked.push(id);
      else if (ins.x === 1) ins.picked = [id];
      renderGame();
    }));
    const lk = document.querySelector('[data-block]');
    if (lk) lk.onclick = () => { if (ins.picked.length) ui.mode.confirm(); };
    const bc = document.querySelector('[data-bcancel]');
    if (bc) bc.onclick = () => { ui.mode = null; ui.sel = null; ui.cardSel = null; renderGame(); };
  }
  if (ui.mode && ui.mode.bolster) {
    const b = ui.mode.bolster;
    const inGroup = (lbl) => b.choices.filter((c) => E.cardLabel(c) === lbl);
    document.querySelectorAll('[data-bgroup]').forEach((el) => (el.onclick = (e) => {
      if (e.target.closest('[data-bminus]') || b.picked.length >= b.x) return;
      const next = inGroup(el.dataset.bgroup).find((c) => !b.picked.includes(c.id));
      if (!next) return;
      b.picked.push(next.id); ui.mode.sync(); renderGame();
    }));
    document.querySelectorAll('[data-bunpick]').forEach((el) => (el.onclick = () => {
      b.picked = b.picked.filter((id) => id !== el.dataset.bunpick); ui.mode.sync(); renderGame();
    }));
    const lk = document.querySelector('[data-block]');
    if (lk) lk.onclick = () => { if (b.picked.length && !ui.sending) ui.mode.confirm({ beforeApply: flyBolster, afterApply: backToHand, skipAnim: true }); };
    const bc = document.querySelector('[data-bcancel]');
    if (bc) bc.onclick = () => { ui.mode = null; ui.sel = null; ui.cardSel = null; renderGame(); };
    document.querySelectorAll('[data-bminus]').forEach((el) => (el.onclick = (e) => {
      e.stopPropagation();
      const ids = inGroup(el.dataset.bminus).map((c) => c.id);
      const i = b.picked.map((id) => ids.includes(id)).lastIndexOf(true);
      if (i >= 0) { b.picked.splice(i, 1); ui.mode.sync(); renderGame(); }
    }));
  }
  const mk = document.getElementById('mconfirm');
  if (mk) {
    // The tap is kept to the button itself, and only the first one counts, so a quick double tap
    // can't send the order twice or land on whatever sits under the bar once it closes.
    const stop = (e) => { e.stopPropagation(); };
    mk.addEventListener('pointerdown', stop);
    mk.addEventListener('touchstart', stop, { passive: true });
    mk.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (ui.sending || !ui.mode || ui.mode.firing) return;
      if (mk.classList.contains('firebtn')) { ui.mode.firing = true; mk.disabled = true; mk.classList.add('fired'); }
      ui.mode.confirm();
    };
  }
  document.querySelectorAll('#board [data-tile]').forEach((el) => (el.onclick = (e) => { if (ui.mode?.onTile) { e.stopPropagation(); ui.mode.onTile(el.dataset.tile); } }));
  document.querySelectorAll('#board [data-unit]').forEach((el) => (el.onclick = (e) => {
    if (ui.mode?.onUnit && ui.mode.pickUnits?.some(([k]) => k === el.dataset.unit)) { e.stopPropagation(); ui.mode.onUnit(el.dataset.unit); return; }
    // Tokens sit on top of tiles, so a tap on a token while choosing a tile means its tile.
    const pv = ui.mode?.preview;
    const t = pv && pv.key === el.dataset.unit ? pv.tiles[pv.tiles.length - 1] : current.view.units[el.dataset.unit]?.tile;
    if (ui.mode?.onTile && t) { e.stopPropagation(); ui.mode.onTile(t); return; }
    // On your turn, tapping a unit you hold a card for opens that card, just like tapping it in your hand.
    const card = readyCard(el.dataset.unit);
    if (card && !ui.mode && !play.active) {
      ui.focus = card.id;
      renderGame();
      requestAnimationFrame(() => document.querySelector('#hand .card.focus')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center', inline: 'center' }));
    }
  }));
}

// The card in your hand for a unit, when it is your turn and that unit can act.
function readyCard(key) {
  const v = current.view;
  if (!v || v.winner || v.phase !== 'turn' || v.active !== v.you || (current.solo && v.you !== soloSide())) return null;
  return v.me.hand.find((c) => E.cardUnitKey(c) === key) || null;
}

// ------------------------------------------------------------------ playback
// Rewinds the board to before the first entry, then plays each entry forward: tokens slide along
// their paths, shots trace across the map before the dice roll, bids flip over, and a caption card
// explains each step. Your own actions animate without captions.

function wait(ms) {
  if (play.skip) return Promise.resolve();
  return new Promise((res) => {
    const done = () => { clearTimeout(t); if (play.wake === done) play.wake = null; res(); };
    const t = setTimeout(done, ms / watchSpeed());
    play.wake = done;
  });
}
const readTime = (text) => (play.autoEnd ? 1700 : Math.min(6500, 1700 + text.length * 30));
// In a catch-up or replay you step through at your own pace, so captions don't time out.
const readPause = (ms) => (play.recap ? Promise.resolve() : wait(ms));
function dropLinger() { if (play.linger) { play.linger(); play.linger = null; } }
function gate() {
  if (play.skip) return Promise.resolve();
  const b = document.querySelector('.recapbar');
  if (b) b.classList.add('waiting');
  return new Promise((res) => {
    const done = () => { if (play.wake === done) play.wake = null; document.querySelector('.recapbar')?.classList.remove('waiting'); dropLinger(); res(); };
    play.wake = done;
  });
}
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function skipPlayback() {
  play.skip = true;
  if (play.wake) play.wake();
  if (play.closeOverlay) play.closeOverlay();
}

// Leaving the game page stops any playback.
function cancelPlayback() {
  if (!play.active) return;
  play.token++;
  skipPlayback();
  hideBar();
  play.active = false; play.autoEnd = false;
  play.board = null; play.aim = null; play.attacker = null;
  play.pendingCas = [];
  play.hold = null;
  play.table = null;
  play.watch = false; play.paused = false; play.ff = null;
}

function startPlayback(entries, recap, label, start = 0) {
  return (play.running = runPlayback(entries, recap, label, start));
}

// Step back one action in a catch-up or replay: stop where we are and play again from the step before.
async function playBack() {
  if (!play.active || !play.recap || !play.all || play.idx < 2) return;
  const { all, label } = play;
  let k = play.cur - 1;
  while (k > 0 && silentStep(all[k])) k--;
  skipPlayback();
  await play.running;
  startPlayback(all, true, label, k);
}

async function runPlayback(entries, recap, label, start) {
  const v = current.view;
  // Your own bid choices play no step of their own, so they don't count toward the step numbers.
  entries = entries.filter((l) => !(l.side === v.you && /initiative card\.$/.test(l.text)));
  // When every entry records its card moves, the cards are replayed too (see tableAt).
  const tableOk = !play.watch && entries.length > 0 && tableReplayable(v, entries[0].n);
  // A catch-up skips the bidding back-and-forth and any orders that were taken back. The end of a
  // turn stays when cards are replayed: that is when the played and unplayed cards are discarded.
  if (recap) entries = entries.filter((l) => !/initiative card\.$/.test(l.text) && !/took back their last action\.$/.test(l.text) && (tableOk || !/ ended their turn\.$/.test(l.text)));
  // In an older game an Inspire is told together with what the inspired unit then did.
  play.merged = start > 0 && play.merged ? play.merged : {}; // going Back keeps the pairing
  if (recap && !tableOk) {
    const drop = new Set();
    entries.forEach((l, i) => {
      const m = l.text.match(/inspired: (.+) returned to hand\.$/);
      if (!m) return;
      const labels = m[1].split(', ');
      const j = entries.findIndex((x, k) => k > i && x.side === l.side && x.card && labels.includes(E.cardLabel(x.card)) && !x.reveal);
      if (j < 0 || entries.slice(i + 1, j).some((x) => / ended their turn\.$/.test(x.text) || isDeal(x))) return;
      play.merged[entries[j].n] = l;
      drop.add(l.n);
    });
    entries = entries.filter((l) => !drop.has(l.n));
  }
  if (!entries.length || start >= entries.length) { renderGame(); seen.points = { ...v.points }; return; }
  const token = ++play.token;
  const queue = entries.slice(start);
  Object.assign(play, { active: true, recap, label, skip: false, all: entries, start, table: tableOk ? tableAt(v, queue[0].n) : null, oppOpen: false, queue: queue.slice(), pos: start - 1, cur: -1, idx: entries.slice(0, start).filter((l) => !silentStep(l)).length, total: entries.filter((l) => !silentStep(l)).length, lastN: entries[entries.length - 1].n });
  play.pendingTheirBid = !recap && queue.some((l) => l.side === E.other(v.you) && /initiative card\.$/.test(l.text));
  play.board = R.boardBefore(v, queue[0].n);
  play.round = queue[0].round;
  play.side = queue[0].reveal ? null : queue[0].side;
  trails = [];
  // Cards lost from a hand stay in view until their hit is shown, so the dice aren't spoiled.
  // Older games: cards lost from a hand stay in view until their hit is shown, and a new round's
  // hands are held back until it is dealt. (With replayed cards the table already shows both.)
  play.pendingCas = tableOk || play.watch ? [] : queue.map((l) => casualtyOf(v, l)).filter((c) => c && c.zone === 'hand');
  play.hold = !tableOk && queue.some((l) => /^Round \d+ begins/.test(l.text)) ? { mine: v.me.hand.map((c) => c.id), opp: v.them.handCount } : null;
  seen.points = { ...boardView().points };
  ui.mode = null; ui.sel = null; ui.cardSel = null;
  renderGame();
  if (recap) {
    const b = document.getElementById('board');
    if (b && b.getBoundingClientRect().top < 0) { b.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }); await settleScroll(); }
  }
  while (play.queue.length && token === play.token) {
    const l = play.queue.shift();
    play.pos++;
    if (!current.view.log.some((x) => x.n === l.n)) continue; // taken back with Undo
    // Watching: Next round skips ahead without animating until the next round starts.
    if (play.ff) { if (l.round < play.ff) { play.round = l.round; continue; } play.ff = null; }
    if (silentStep(l)) {
      if (play.skip) { if (isDeal(l)) play.hold = null; continue; }
      if (play.table) { try { await playEntry(l); } catch (e) { console.error(e); } continue; }
      try {
        if (isDeal(l)) { if (play.hold) { play.round = l.round; play.hold = null; renderGame(); await wait(1500); } }
        else await deckShuffleFx(l.side);
      } catch (e) { console.error(e); }
      continue;
    }
    play.idx++;
    play.cur = play.pos;
    // One blast shells every unit on the tile: those entries play as one volley, their dice rolling together.
    const sibs = [];
    if (l.kind === 'blast') while (play.queue.length && play.queue[0].kind === 'blast' && play.queue[0].att === l.att && play.queue[0].q === l.q) { sibs.push(play.queue.shift()); play.pos++; play.idx++; }
    if (play.skip) continue;
    try { await playEntry(l, sibs); } catch (e) { console.error(e); }
    // One Next per card played: the entries of one order (a unit entering the board, then its
    // action) play straight through, and the end of a turn plays on its own. The reveal has its own Done.
    const next = play.queue.find((x) => current.view.log.some((y) => y.n === x.n) && !silentStep(x));
    const sameOrder = play.table && next && l.q != null && next.q === l.q && next.side === l.side;
    const routine = play.table && / ended their turn\.$/.test(l.text);
    if (play.watch) {
      // Watching a whole battle: a short beat between orders, then on to the next.
      if (!sameOrder && token === play.token && !play.skip && !play.ff) await wait(routine ? 500 : 1400);
      while (play.paused && !play.skip && token === play.token) await sleep(150);
    } else if (play.recap && !l.reveal && !sameOrder && !routine && token === play.token && !play.skip && document.querySelector('.recapbar.show')) await gate();
    // Only silent steps left (a deal or a shuffle): put the caption away so they play on a clear screen.
    if (play.recap && play.queue.length && play.queue.every(silentStep)) hideBar();
  }
  if (token !== play.token) return;
  hideBar();
  play.active = false; play.autoEnd = false;
  play.board = null; play.aim = null; play.attacker = null;
  play.pendingCas = [];
  play.hold = null;
  play.table = null;
  play.oppOpen = false;
  play.watch = false; play.paused = false; play.ff = null;
  dropLinger();
  if (token !== play.token) return;
  play.skip = false; // later animations outside a replay run in full
  renderGame();
  seen.points = { ...current.view.points };
  maybeVictory();
}

// ------------------------------------------------------------------ victory
// Once per game on each device (and per seat in a test game), the end of the battle gets a
// full-screen moment: fireworks and a gold wreath for the winner, falling ash for the loser.
function maybeVictory() {
  const v = current.view;
  if (!v || !v.winner || play.active) return;
  const key = 'un-won-' + current.game.id + (current.solo ? '-' + v.you : '');
  if (lsGet(key)) return;
  lsSet(key, 1);
  showVictory();
}

// Average of every die rolled by each side (a 0 on the ten-sided die counts as 10). Newer games keep
// a running tally; older ones are counted from the battle log.
function diceAverages(v) {
  const t = { US: { n: 0, sum: 0 }, DE: { n: 0, sum: 0 } };
  if (v.dice) {
    for (const s of ['US', 'DE']) if (v.dice[s]) t[s] = { ...v.dice[s] };
    return t;
  }
  for (const l of v.log) if (l.dice && t[l.side]) { t[l.side].n += l.dice.length; t[l.side].sum += l.dice.reduce((s, r) => s + (r === 0 ? 10 : r), 0); }
  return t;
}
function diceReport(v) {
  const t = diceAverages(v);
  const cell = (s) => `<div class="vdie ${s}"><b>${t[s].n ? (t[s].sum / t[s].n).toFixed(1) : 'none'}</b><span>${esc(SIDE_LABEL[s])}, ${t[s].n} ${t[s].n === 1 ? 'die' : 'dice'}</span></div>`;
  const S = v.shots || E.shotStats(v.log);
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  // How far above or below the odds each side hit: 0 means they hit exactly as often as expected.
  const shot = (s) => {
    const k = S[s];
    if (!k.n) return `<div class="vdie ${s}"><b>none</b><span>${esc(SIDE_LABEL[s])}, no attacks</span></div>`;
    const d = (k.hits - k.exp).toFixed(1); // extra hits: how many more (or fewer) hits than the odds promised
    return `<div class="vdie ${s}"><b>${+d > 0 ? '+' : ''}${d} hits</b><span>${esc(SIDE_LABEL[s])}, hit ${pct(k.hits / k.n)} against odds of ${pct(k.exp / k.n)}</span></div>`;
  };
  return `<div class="vdice"><div class="vdlabel">Average die roll</div><div class="vdrow">${cell('US')}${cell('DE')}</div>
    <div class="vdlabel">Luck: hits above or below the odds</div><div class="vdrow">${shot('US')}${shot('DE')}</div></div>`;
}

// ------------------------------------------------------------------ battle stats
async function battleLog() {
  const done = !!current.view?.winner;
  if (done && current.fullLog && current.fullLog.gid === current.game.id) return current.fullLog.log;
  const log = (await call({ op: 'history', gameId: current.game.id, side: current.solo ? soloSide() : undefined })).log;
  if (done) current.fullLog = { gid: current.game.id, log };
  return log;
}
// When each side's Platoon Sergeant arrived after each shuffle, in hands, against the average: a graph under the
// hits graph, on the same rounds. Each side's line is its running total of hands early (above 0) or late
// (below), stepping at the round the Sergeant arrived, with a dot there showing the hand number.
function sergeantChart(log, v, gname) {
  const L = sergeantLuck(log), rounds = Math.max(1, battleStats(log).rounds);
  const hidden = (sd) => !v.winner && !current.solo && sd !== v.you;
  const sides = ['US', 'DE'].filter((sd) => !hidden(sd));
  const run = { US: [0], DE: [0] };
  for (const sd of ['US', 'DE']) for (let r = 1; r <= rounds; r++) run[sd][r] = run[sd][r - 1] + L[sd].filter((e) => e.round === r).reduce((a, e) => a + e.early, 0);
  const W = 520, H = 200, Lm = 40, Rm = 16, T = 16, B = 30, n = rounds;
  const vals = sides.flatMap((sd) => run[sd]);
  const top = Math.max(1, Math.ceil(Math.max(0, ...vals) * 2) / 2), bot = Math.min(-1, Math.floor(Math.min(0, ...vals) * 2) / 2);
  const x = (r) => Lm + (r / n) * (W - Lm - Rm), y = (val) => T + ((top - val) / (top - bot)) * (H - T - B);
  const step = top - bot > 6 ? 2 : top - bot > 3 ? 1 : 0.5;
  const ticks = [];
  for (let t = Math.ceil(bot / step) * step; t <= top + 1e-9; t += step) ticks.push(+t.toFixed(2));
  const bw = (W - Lm - Rm) / n;
  const xt = [], xs = n > 20 ? 5 : n > 10 ? 2 : 1;
  for (let r = xs; r <= n; r += xs) xt.push(r);
  // a step line: flat through each round, stepping where the Sergeant arrived
  const line = (sd) => { let d = `M${x(0).toFixed(1)} ${y(0).toFixed(1)}`; for (let r = 1; r <= n; r++) { if (run[sd][r] !== run[sd][r - 1]) d += ` L${x(r - 0.5).toFixed(1)} ${y(run[sd][r - 1]).toFixed(1)} L${x(r - 0.5).toFixed(1)} ${y(run[sd][r]).toFixed(1)}`; } return d + ` L${x(n).toFixed(1)} ${y(run[sd][n]).toFixed(1)}`; };
  const dots = (sd) => L[sd].map((e) => { const cx = x(e.round - 0.5), cy = y(run[sd][e.round]); return `<g class="sgdot ${sd}"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9"/><text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}">${e.hand}</text></g>`; }).join('');
  const fmt = (val) => (Math.abs(val) < 0.05 ? '0' : `${val > 0 ? '+' : '−'}${Math.abs(val).toFixed(1)}`);
  const tot = (sd) => run[sd][n];
  const svg = `<svg class="lchart sgchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Platoon Sergeant timing, hands early by round. ${sides.map((sd) => `${esc(gname(sd))} ${fmt(tot(sd))}`).join(', ')}.">
    ${ticks.map((t) => `<line x1="${Lm}" x2="${W - Rm}" y1="${y(t)}" y2="${y(t)}" class="${t === 0 ? 'lzero' : 'lgrid'}"/><text x="${Lm - 6}" y="${y(t) + 5}" class="lyt">${t > 0 ? '+' : ''}${t}</text>`).join('')}
    ${xt.map((r) => `<text x="${x(r) - bw / 2}" y="${H - 8}" class="lxt">${r}</text>`).join('')}
    ${sides.slice().reverse().map((sd) => `<path d="${line(sd)}" class="lline ${sd}"/>`).join('')}
    ${sides.map(dots).join('')}
    <line class="lcursor" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/>
  </svg>`;
  const key = ['US', 'DE'].map((sd) => hidden(sd) ? `<span class="${sd} hid"><i></i>${esc(gname(sd))}: hidden until the end</span>` : `<span class="${sd}"><i></i>${esc(gname(sd))} <b class="${tot(sd) > 0.05 ? 'good' : tot(sd) < -0.05 ? 'bad' : ''}">${fmt(tot(sd))}</b></span>`).join('');
  return {
    html: `<div class="sgbox"><h4>Platoon Sergeant timing</h4><p class="sgsub">Hands early (above 0) or late (below) against when the Sergeant arrives on average. Each dot is an arrival, showing which hand after the shuffle it came in.</p>
      <div class="lkey sgkey">${key}</div><div class="lwrap">${svg}</div><div class="lread sgread" aria-live="polite" aria-atomic="true"></div></div>`,
    wire(root) {
      const el = root.querySelector('.sgchart'), cur = el.querySelector('.lcursor'), out = root.querySelector('.sgread');
      const pick = (ev) => {
        const b = el.getBoundingClientRect();
        const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - b.left) * (W / b.width);
        const r = Math.max(1, Math.min(n, Math.ceil(((px - Lm) / (W - Lm - Rm)) * n)));
        cur.setAttribute('x1', x(r - 0.5)); cur.setAttribute('x2', x(r - 0.5)); cur.style.display = '';
        const said = sides.map((sd) => { const e = L[sd].find((q) => q.round === r); return e ? `${gname(sd)}'s Sergeant came in hand ${e.hand} of ${e.hands} (average ${e.avg.toFixed(1)}), ${fmt(e.early)} hands` : `${gname(sd)} ${fmt(run[sd][r])} so far`; });
        out.textContent = `Round ${r}: ${said.join('. ')}.`;
      };
      el.addEventListener('pointerdown', pick);
      el.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') pick(e); });
    },
  };
}
// The luck graph and the dice summary, any time during a battle.
async function showLuck() {
  const v = current.view;
  if (!v) return;
  document.querySelector('.statsov')?.remove();
  const gname = (sd) => (current.game && (sd === 'US' ? current.game.us_name : current.game.de_name)) || SIDE_LABEL[sd];
  const ov = document.createElement('div');
  ov.className = 'statsov';
  ov.innerHTML = `<div class="sbox">
    <button class="sclose" aria-label="Close">✕</button>
    <h3>Luck so far</h3>
    <p class="ssub">${esc(v.scenarioName || '')}, round ${v.round}.</p>
    <div class="sluck"><h4>Hits above expected</h4><div class="lin"><p class="lwait">Loading…</p></div></div>
    <div class="lksum"></div>
    <div class="lksg"></div>
  </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 250); };
  ov.querySelector('.sclose').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
  try {
    const log = await battleLog();
    const box = ov.querySelector('.lin');
    if (!box) return;
    const st = battleStats(log);
    if (!log.some((l) => l.dice)) { box.innerHTML = '<p class="lwait">No shots fired yet.</p>'; { const sg = sergeantChart(log, v, gname); ov.querySelector('.lksg').innerHTML = sg.html; sg.wire(ov.querySelector('.lksg')); } return; }
    const ch = luckChart(st.timeline, gname);
    box.innerHTML = ch.html;
    ch.wire(box);
    // each side's shots, extra hits and average die
    const sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1);
    const side = (sd) => { const S = st.S[sd]; return `<div class="lkside ${sd}"><h5>${esc(gname(sd))}</h5>
      <div><b>${S.shots ? sign(S.extraHits) : '0'}</b><span>extra hits</span></div>
      <div><b>${S.shots}</b><span>shot${S.shots === 1 ? '' : 's'}, ${S.hits} hit${S.hits === 1 ? '' : 's'}</span></div>
      <div><b>${S.dice ? (S.rollSum / S.dice).toFixed(1) : 'none'}</b><span>average die</span></div></div>`; };
    ov.querySelector('.lksum').innerHTML = side('US') + side('DE');
    { const sg = sergeantChart(log, v, gname); ov.querySelector('.lksg').innerHTML = sg.html; sg.wire(ov.querySelector('.lksg')); }
  } catch (e) {
    const box = ov.querySelector('.lin');
    if (box) box.innerHTML = `<p class="lwait">${esc(e.message || 'Could not load the battle record.')}</p>`;
  }
}
// Luck over the battle: each side's running extra hits by round, over bands showing who held the
// initiative each round, with an initiative strip underneath. Tap or drag across it to read a round.
function luckChart(timeline, gname) {
  const W = 520, H = 240, L = 40, R = 16, T = 12, B = 46;
  const pts = [{ r: 0, US: 0, DE: 0, init: null }, ...timeline];
  const n = Math.max(1, pts.length - 1);
  const vals = pts.flatMap((p) => [p.US, p.DE]);
  const top = Math.max(1, Math.ceil(Math.max(...vals) * 2) / 2), bot = Math.min(-1, Math.floor(Math.min(...vals) * 2) / 2);
  const x = (r) => L + (r / n) * (W - L - R);
  const y = (v) => T + ((top - v) / (top - bot)) * (H - T - B);
  const step = top - bot > 6 ? 2 : top - bot > 3 ? 1 : 0.5;
  const ticks = [];
  for (let v = Math.ceil(bot / step) * step; v <= top + 1e-9; v += step) ticks.push(+v.toFixed(2));
  const bw = (W - L - R) / n, base = H - B;
  // The initiative tracker runs right along the x axis: one tile per round, in the colour of whoever held it.
  const tiles = timeline.map((p) => `<rect x="${(x(p.r) - bw + 1).toFixed(1)}" y="${base + 8}" width="${Math.max(1, bw - 2).toFixed(1)}" height="10" rx="2" class="itile ${p.init || 'none'}"/>`).join('');
  const line = (sd) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.r).toFixed(1)} ${y(p[sd]).toFixed(1)}`).join(' ');
  const fmt = (v) => `${v > 0.05 ? '+' : ''}${(Math.abs(v) < 0.05 ? 0 : v).toFixed(1)}`;
  const xt = [];
  const xs = n > 20 ? 5 : n > 10 ? 2 : 1;
  for (let r = xs; r <= n; r += xs) xt.push(r);
  const last = pts[pts.length - 1];
  const held = (sd) => timeline.filter((p) => p.init === sd).length;
  const svg = `<svg class="lchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hits above expected, by round. ${esc(gname('US'))} ended at ${fmt(last.US)}, ${esc(gname('DE'))} at ${fmt(last.DE)}. Initiative: ${esc(gname('US'))} ${held('US')} rounds, ${esc(gname('DE'))} ${held('DE')}.">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'lzero' : 'lgrid'}"/><text x="${L - 6}" y="${y(v) + 5}" class="lyt">${v > 0 ? '+' : ''}${v}</text>`).join('')}
    ${tiles}
    ${xt.map((r) => `<text x="${x(r) - bw / 2}" y="${H - 8}" class="lxt">${r}</text>`).join('')}
    <path d="${line('DE')}" class="lline DE"/><path d="${line('US')}" class="lline US"/>
    <line class="lcursor" x1="0" x2="0" y1="${T}" y2="${base + 18}" style="display:none"/>
  </svg>`;
  return {
    html: `<div class="lkey"><span class="US"><i></i>${esc(gname('US'))}</span><span class="DE"><i></i>${esc(gname('DE'))}</span>
        <span class="ini">Initiative <b class="US">${held('US')}</b> <b class="DE">${held('DE')}</b></span></div>
      <div class="lwrap">${svg}</div>
      <div class="lread" aria-live="polite" aria-atomic="true"></div>`,
    wire(root) {
      const el = root.querySelector('.lchart'), cur = el.querySelector('.lcursor'), out = root.querySelector('.lread');
      const pick = (ev) => {
        const b = el.getBoundingClientRect();
        const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - b.left) * (W / b.width);
        const r = Math.max(1, Math.min(n, Math.round(((px - L) / (W - L - R)) * n)));
        const p = pts[r];
        cur.setAttribute('x1', x(r)); cur.setAttribute('x2', x(r)); cur.style.display = '';
        out.textContent = `Round ${r}: ${gname('US')} ${fmt(p.US)}, ${gname('DE')} ${fmt(p.DE)}.${p.init ? ` ${SIDE_LABEL[p.init]} initiative.` : ''}`;
      };
      el.addEventListener('pointerdown', pick);
      el.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') pick(e); });
    },
  };
}

async function showStats() {
  const v = current.view;
  let log;
  try { log = await battleLog(); } catch (e) { toast(e.message); return; }
  const { rounds, S } = battleStats(log);
  const gname = (sd) => (current.game && (sd === 'US' ? current.game.us_name : current.game.de_name)) || SIDE_LABEL[sd];
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const sign = (x, f) => `${x > 0 ? '+' : ''}${f(x)}`;
  const row = (label, f, best) => {
    const a = f(S.US), b = f(S.DE);
    const na = typeof best === 'function' ? best(S.US) : null, nb = typeof best === 'function' ? best(S.DE) : null;
    const win = na == null || na === nb ? '' : na > nb ? 'US' : 'DE';
    return `<tr><td class="${win === 'US' ? 'lead' : ''}">${a}</td><th>${esc(label)}</th><td class="${win === 'DE' ? 'lead' : ''}">${b}</td></tr>`;
  };
  const sec = (title, rows) => `<tr class="ssec"><th colspan="3">${esc(title)}</th></tr>${rows.join('')}`;
  const hl = (sd) => {
    const s = S[sd], out = [];
    if (s.longShot) out.push(['Longest shot', `${unitName(s.longShot.att)} hit ${unitName(s.longShot.tgt, true)} at ${pct(s.longShot.p)} odds, round ${s.longShot.round}.`]);
    if (s.sureMiss) out.push(['Cruelest miss', `${unitName(s.sureMiss.att)} missed ${unitName(s.sureMiss.tgt, true)} at ${pct(s.sureMiss.p)} odds, round ${s.sureMiss.round}.`]);
    if (s.deadliest) out.push(['Deadliest unit', `${unitName(s.deadliest.key)}, ${s.deadliest.n} hit${s.deadliest.n > 1 ? 's' : ''}.`]);
    if (s.busiest) out.push(['Busiest unit', `${unitName(s.busiest.key)}, ${s.busiest.n} action${s.busiest.n > 1 ? 's' : ''}.`]);
    const shotAt = s.mostShot; // this side's unit the enemy aimed at most
    if (shotAt) out.push(['Drew the most fire', `${unitName(shotAt.key)}, shot at ${shotAt.n} time${shotAt.n > 1 ? 's' : ''}.`]);
    if (s.bloodiest) out.push(['Best round', `Round ${s.bloodiest.key}, ${s.bloodiest.n} card${s.bloodiest.n > 1 ? 's' : ''} knocked out.`]);
    return `<div class="shl ${sd}"><h4>${esc(gname(sd))} <small>${esc(SIDE_LABEL[sd])}</small></h4>${out.map(([k, t]) => `<p><b>${k}</b>${esc(t)}</p>`).join('') || '<p>No highlights.</p>'}</div>`;
  };
  const n = (x) => String(x);
  const chart = luckChart(battleStats(log).timeline, gname);
  const ov = document.createElement('div');
  ov.className = 'statsov';
  ov.innerHTML = `<div class="sbox">
    <button class="sclose" aria-label="Close">✕</button>
    <h3>Battle stats</h3>
    <p class="ssub">${esc(v.scenarioName || '')}, ${rounds} round${rounds === 1 ? '' : 's'}. ${esc(gname(v.winner))} won.</p>
    <div class="sluck"><h4>Hits above expected</h4>${chart.html}</div>
    <div class="lksg"></div>
    <div class="shls">${hl('US')}${hl('DE')}</div>
    <table class="stab"><thead><tr><th>${esc(gname('US'))}</th><th></th><th>${esc(gname('DE'))}</th></tr></thead><tbody>
    ${sec('Shooting', [
      row('Shots fired', (s) => n(s.shots), (s) => s.shots),
      row('Hits', (s) => n(s.hits), (s) => s.hits),
      row('Hit rate', (s) => (s.shots ? pct(s.rate) : 'none'), (s) => s.rate),
      row('Average odds', (s) => (s.shots ? pct(s.avgOdds) : 'none'), (s) => s.avgOdds),
      row('Extra hits (luck)', (s) => (s.shots ? sign(s.extraHits, (x) => x.toFixed(1)) : 'none'), (s) => s.extraHits),
      row('Luck per shot', (s) => (s.shots ? sign(s.luck * 100, (x) => x.toFixed(1) + '%') : 'none'), (s) => s.luck),
      row('Attacks, blasts, suppressing fire', (s) => `${s.attacks}, ${s.blasts}, ${s.suppress}`),
      row('Dice rolled', (s) => n(s.dice), (s) => s.dice),
      row('Average roll', (s) => (s.dice ? s.avgRoll.toFixed(1) : 'none'), (s) => s.avgRoll),
      row('Tens rolled', (s) => n(s.tens), (s) => s.tens),
      row('Ones rolled', (s) => n(s.ones), (s) => -s.ones),
      row('Longest run of hits', (s) => n(s.hitStreak), (s) => s.hitStreak),
      row('Longest run of misses', (s) => n(s.missStreak), (s) => -s.missStreak),
      row('Shells on empty ground', (s) => n(s.emptyShells), (s) => -s.emptyShells),
    ])}
    ${sec('Damage', [
      row('Cards knocked out', (s) => n(s.cards), (s) => s.cards),
      row('Units wiped out', (s) => n(s.wiped), (s) => s.wiped),
      row('Units suppressed', (s) => n(s.suppressed), (s) => s.suppressed),
      row('Rallies from suppression', (s) => n(s.rallies)),
    ])}
    ${sec('Ground', [
      row('Moves', (s) => n(s.moves), (s) => s.moves),
      row('Tiles covered', (s) => n(s.tiles), (s) => s.tiles),
      row('Scouting runs', (s) => n(s.scouts), (s) => s.scouts),
      row('Fog of War added by scouting', (s) => n(s.fogAdded)),
      row('Tiles taken', (s) => n(s.controls), (s) => s.controls),
      row('Recon, Conceal', (s) => `${s.recon}, ${s.conceal}`),
    ])}
    ${sec('Command', [
      row('Rounds with initiative', (s) => n(s.initiative), (s) => s.initiative),
      row('Cards bolstered', (s) => n(s.bolstered), (s) => s.bolstered),
      row('Cards drawn by command', (s) => n(s.drawn), (s) => s.drawn),
      row('Cards inspired', (s) => n(s.inspired), (s) => s.inspired),
      row('Times hunkered down', (s) => n(s.hunkers)),
      row('Actions taken', (s) => n(s.actions), (s) => s.actions),
    ])}
    </tbody></table>
    <p class="snote">Odds are each shot's chance of at least one hit. Extra hits is how many more (or fewer) hits a side got than the odds promised. Luck per shot is the hit rate minus the average odds.</p>
  </div>`;
  document.body.appendChild(ov);
  chart.wire(ov);
  { const sg = sergeantChart(log, v, gname); const box = ov.querySelector('.lksg'); box.innerHTML = sg.html; sg.wire(box); }
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 250); };
  ov.querySelector('.sclose').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
}

function showVictory() {
  const v = current.view;
  if (!v || !v.winner) return;
  document.querySelector('.victory')?.remove();
  const won = v.winner === v.you || current.solo;
  const w = v.winner, l = E.other(w);
  const title = won ? 'Victory' : 'Defeat';
  const ink = A.SIDE_INK[w];
  // A battle won because the other side withdrew says so plainly: the points did not decide it.
  const quit = /withdrew/.test(v.winReason || '');
  const gname = (sd) => (current.game && (sd === 'US' ? current.game.us_name : current.game.de_name)) || SIDE_LABEL[sd];
  const reason = quit ? `${l === v.you && !current.solo ? 'You' : gname(l)} withdrew from the battle, so it ended before either side reached its target.` : v.winReason || '';
  const ov = document.createElement('div');
  ov.className = `victory ${won ? 'won' : 'lost'} ${w}`;
  ov.style.setProperty('--ink', ink);
  const letters = [...title].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
  const leaves = (flip) => Array.from({ length: 9 }, (_, i) => {
    const a = (200 + i * 17) * Math.PI / 180;
    const x = 60 + Math.cos(a) * 46 * (flip ? -1 : 1), y = 64 + Math.sin(a) * 46;
    const rot = (200 + i * 17 + 90) * (flip ? -1 : 1) + (flip ? 180 : 0);
    return `<ellipse cx="${x}" cy="${y}" rx="5" ry="11" transform="rotate(${rot} ${x} ${y})"/>`;
  }).join('');
  ov.innerHTML = `<canvas class="vfx"></canvas><button class="vclose" aria-label="Close">✕</button>
    <div class="vbox">
      <svg class="wreath" viewBox="0 0 120 120" aria-hidden="true"><g class="leaves">${leaves(false)}${leaves(true)}</g>
        <circle cx="60" cy="58" r="30" class="medal"/><circle cx="60" cy="58" r="24" class="medalin"/>
        <g class="star" transform="translate(60 58)">${A.emblem(w, w === 'US' ? 44 : 36)}</g>
        <path class="ribbon" d="M44 84 L36 112 L48 106 L54 116 L58 88 Z M76 84 L84 112 L72 106 L66 116 L62 88 Z"/></svg>
      <div class="vtitle">${letters}</div>
      <div class="vsub">${esc(SIDE_LABEL[w])} takes ${esc(v.scenarioName)}</div>
      <div class="vreason${quit ? ' quit' : ''}">${esc(reason)}</div>
      <div class="vstats">
        <div class="vstat ${w}"><b>${v.points[w]}</b><span>${esc(SIDE_LABEL[w])} points</span></div>
        <div class="vstat"><b>${v.round}</b><span>Round${v.round > 1 ? 's' : ''} fought</span></div>
        <div class="vstat ${l}"><b>${v.points[l]}</b><span>${esc(SIDE_LABEL[l])} points</span></div>
      </div>
      <div class="sluck vluck"><h4>Hits above expected</h4><div class="vluckin"><p class="lwait">Loading…</p></div></div>
      ${diceReport(v)}
      <div class="vbtns"><button class="btn vstatsb">Battle stats</button></div>
    </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 400); stop = true; };
  ov.querySelector('.vclose').onclick = close;
  ov.querySelector('.vstatsb').onclick = () => showStats();
  // The luck chart needs the whole battle, which comes from the server once.
  battleLog().then((log) => {
    const box = ov.querySelector('.vluckin');
    if (!box) return;
    const gname = (sd) => (current.game && (sd === 'US' ? current.game.us_name : current.game.de_name)) || SIDE_LABEL[sd];
    const ch = luckChart(battleStats(log).timeline, gname);
    box.innerHTML = ch.html;
    ch.wire(box);
  }).catch(() => ov.querySelector('.vluck')?.remove());
  
  // Fireworks for a win, drifting ash for a loss.
  const cv = ov.querySelector('.vfx');
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
  size();
  let stop = reduceMotion();
  const parts = [];
  const golds = ['#f2c14e', '#ffe08a', '#fff4cf', ink, '#ffffff'];
  const burst = () => {
    const x = innerWidth * (0.15 + Math.random() * 0.7), y = innerHeight * (0.12 + Math.random() * 0.35);
    const col = golds[Math.floor(Math.random() * golds.length)];
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4.5;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 60 + Math.random() * 40, age: 0, col, r: 1.5 + Math.random() * 1.8, g: 0.06 });
    }
  };
  const ash = () => parts.push({ x: Math.random() * innerWidth, y: -10, vx: (Math.random() - 0.5) * 0.6, vy: 0.6 + Math.random() * 1.2, life: 600, age: 0, col: Math.random() < 0.15 ? '#e0703a' : '#8a8478', r: 1.2 + Math.random() * 2.4, g: 0, sway: Math.random() * 6 });
  let frame = 0;
  const tick = () => {
    if (stop || !ov.isConnected) return;
    frame++;
    if (won && frame % 38 === 1 && frame < 60 * 9) burst();
    if (won && frame > 60 * 9 && frame % 90 === 1) burst();
    if (!won && frame % 3 === 0) ash();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age++;
      p.vy += p.g; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx + (p.sway ? Math.sin((frame + i) / 30) * 0.3 : 0); p.y += p.vy;
      const k = 1 - p.age / p.life;
      if (k <= 0 || p.y > innerHeight + 20) { parts.splice(i, 1); continue; }
      ctx.globalAlpha = won ? k : Math.min(1, k * 3) * 0.8;
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Redraw only the board and objective bars for the replayed moment.
function refreshBoard(opts = {}) {
  const bv = boardView();
  const b = document.getElementById('board');
  if (!b) return;
  b.innerHTML = boardSVG(bv);
  if (opts.bars === false) return; // the score bars catch up after the marker animation
  for (const sd of E.SIDES) {
    const el = document.querySelector(`#app .obj.${sd}`);
    if (el) el.outerHTML = objectiveBar(bv, sd);
  }
  const rd = document.querySelector('.statright > span:not(.replaybtn)');
  if (rd) rd.textContent = 'Round ' + bv.round;
  seen.points = { ...bv.points };
}

// Anything that reaches for the map to draw on it marks it, so the next redraw builds a fresh one.
const svgEl = () => { const s = document.querySelector('#board svg.board'); if (s) s.__touched = true; return s; };
function unitPos(el) {
  const m = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(el.getAttribute('transform') || '');
  return m ? { x: +m[1], y: +m[2] } : { x: 0, y: 0 };
}
function tileCenter(L, t) { const p = L.pos[t]; return p ? { x: p.cx, y: p.cy + 5 } : null; }

// Keep the action on screen when the map is wider than the phone.
function focusOn(pt) {
  const wrap = document.getElementById('board');
  const svg = svgEl();
  if (!wrap || !svg || !pt || wrap.scrollWidth <= wrap.clientWidth + 4) return;
  const vb = svg.viewBox.baseVal;
  const scale = svg.getBoundingClientRect().width / vb.width;
  const x = (pt.x - vb.x) * scale;
  wrap.scrollTo({ left: Math.max(0, x - wrap.clientWidth / 2), behavior: reduceMotion() ? 'auto' : 'smooth' });
}

function tween(el, from, to, ms) {
  if (play.skip || reduceMotion()) { el.setAttribute('transform', `translate(${to.x},${to.y})`); return Promise.resolve(); }
  return new Promise((res) => {
    const t0 = performance.now();
    const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = ease(k);
      el.setAttribute('transform', `translate(${from.x + (to.x - from.x) * e},${from.y + (to.y - from.y) * e})`);
      if (k < 1 && !play.skip) requestAnimationFrame(step);
      else { el.setAttribute('transform', `translate(${to.x},${to.y})`); res(); }
    };
    requestAnimationFrame(step);
  });
}

// A unit loses its last card: the token is struck through, blows apart in a burst of flame,
// debris and smoke, and topples off the map, with WIPED OUT stamped over the spot.
async function wipeOutFx(tk) {
  const g = tk.closest('[data-unit]');
  const m = (g?.getAttribute('transform') || '').match(/-?[\d.]+/g);
  if (!m || reduceMotion()) { tk.classList.add('gone'); return wait(650); }
  const [x, y] = m.map(Number);
  const r = Number(g.querySelector('.ring')?.getAttribute('r')) || 28;
  // 1. A red X slashes across the token.
  const slash = fxAdd(`<g class="wipex" transform="translate(${x},${y})"><path d="M${-r * 0.8} ${-r * 0.8} L${r * 0.8} ${r * 0.8}" pathLength="1"/><path d="M${r * 0.8} ${-r * 0.8} L${-r * 0.8} ${r * 0.8}" pathLength="1" style="animation-delay:.16s"/></g>`);
  await wait(420);
  // 2. The blast: flash, shock ring, flames, flying debris and smoke.
  const bits = Array.from({ length: 12 }, (_, k) => {
    const a = (k / 12) * Math.PI * 2 + Math.random() * 0.4, d = r * (1.6 + Math.random() * 1.4);
    return `<rect class="wdebris" x="-3" y="-2" width="${4 + Math.random() * 5}" height="${3 + Math.random() * 3}" style="--dx:${(Math.cos(a) * d).toFixed(1)}px;--dy:${(Math.sin(a) * d).toFixed(1)}px;--rot:${Math.round(Math.random() * 720 - 360)}deg;fill:${k % 3 ? '#3b3a33' : '#8a5a2b'}"/>`;
  }).join('');
  const smoke = Array.from({ length: 5 }, (_, k) => `<circle class="wsmoke" cx="${(Math.random() * 2 - 1) * r * 0.6}" cy="${(Math.random() * 2 - 1) * r * 0.4}" r="${r * 0.55}" style="animation-delay:${0.15 + k * 0.08}s"/>`).join('');
  const flames = Array.from({ length: 7 }, (_, k) => { const a = (k / 7) * Math.PI * 2; return `<circle class="wflame" cx="${(Math.cos(a) * r * 0.5).toFixed(1)}" cy="${(Math.sin(a) * r * 0.5).toFixed(1)}" r="${r * 0.45}" style="fill:${k % 2 ? '#ffb02e' : '#ff5a1f'};animation-delay:${k * 0.03}s"/>`; }).join('');
  const blast = fxAdd(`<g transform="translate(${x},${y})"><circle class="wflash" r="${r}"/><circle class="wring" r="${r}"/>${flames}${smoke}${bits}</g>`);
  tk.classList.add('wiped');
  document.getElementById('board')?.classList.add('boardshake');
  await wait(380);
  slash && slash.remove();
  // 3. The stamp.
  const stamp = fxAdd(`<g class="wstamp" transform="translate(${x},${y - r - 6})"><g><rect x="-62" y="-14" width="124" height="26" rx="4"/><text y="6" text-anchor="middle" textLength="108" lengthAdjust="spacingAndGlyphs">WIPED OUT</text></g></g>`);
  await wait(1100);
  document.getElementById('board')?.classList.remove('boardshake');
  blast && blast.remove(); stamp && stamp.remove();
}

function fxAdd(markup) {
  const layer = document.getElementById('fxlayer');
  if (!layer) return null;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.innerHTML = markup;
  layer.appendChild(g);
  return g;
}
function ping(pt, color, cls = 'ping') {
  if (!pt) return;
  const g = fxAdd(`<circle class="${cls}" cx="${pt.x}" cy="${pt.y}" r="40" fill="none" stroke="${color}" stroke-width="6"/>`);
  setTimeout(() => g && g.remove(), 1400);
}

// Slide tokens from where the board shows them to where the board stood just before an entry.
// Normally nothing moves; it matters after an Undo, which puts units back.
async function syncBoard(target) {
  const svg = svgEl();
  const cur = play.board;
  const moved = Object.keys(target.units).filter((k) => (cur.units[k]?.tile || null) !== (target.units[k].tile || null));
  if (svg && moved.length) {
    const L = layout(current.view, ui.rot);
    const slots = unitSlots({ ...current.view, units: target.units }, L);
    await Promise.all(moved.map((k) => {
      const el = svg.querySelector(`[data-unit="${k}"]`);
      if (!el || !slots[k]) return null;
      return tween(el, unitPos(el), { x: slots[k].cx, y: slots[k].cy }, 450);
    }));
  }
  if (JSON.stringify(cur) !== JSON.stringify(target)) { play.board = target; refreshBoard(); }
}

async function playEntry(l, sibs = []) {
  const v = current.view;
  const mine = l.side === v.you;
  const captions = !mine || play.recap || play.autoEnd;
  const ins = !play.table && play.merged && play.merged[l.n];
  const text = (ins ? inspireLead(ins) + ' ' : '') + tell(l, v.tiles);
  dropLinger();
  if (play.aim) { play.aim = null; play.attacker = null; refreshBoard({ bars: false }); }
  play.round = l.round;
  play.side = l.reveal ? null : l.side;
  trails = [];
  const moves = play.table ? (l.mv || []).slice() : [];
  play.instant = mine && !play.recap;
  if (play.table) {
    // Their hand is face up while they are taking their turn, face down for a reveal or a deal.
    // Their initiative bid is not part of their turn: the hand stays face down.
    if (!isShuffle(l)) play.oppOpen = play.watch || (l.side === E.other(v.you) && !l.reveal && !isDeal(l) && !/initiative card\.$/.test(l.text));
    // A reshuffle in the middle of a new round's deal carries the cards drawn before it: keep them face down.
    else if ((play.all || []).some((x) => x.q === l.q && x.n > l.n && isDeal(x))) play.oppOpen = play.watch;
    play.table = tableAt(v, l.n);
    renderGame();
  }
  await syncBoard(R.boardBefore(v, l.n));

  if (l.reveal) {
    hideBar(); // the reveal screen carries its own Done button
    await showReveal(l);
    document.querySelector('.bidtray.temp')?.remove();
    await afterFx(l);
    // The bid cards go to the discard piles without a flight of their own.
    if (play.table && moves.length) { moves.forEach((m) => applyMove(play.table, m)); renderGame(); }
    return;
  }
  if (/initiative card\.$/.test(l.text)) {
    if (mine) return;
    dropTheirBid(l);
    setCaption({ side: l.side, text: `${SIDE_LABEL[l.side]} ${/changed/.test(l.text) ? 'switched their' : /took back/.test(l.text) ? 'took back their' : 'placed an'} initiative bid${/took back/.test(l.text) ? '' : ', face down'}.` });
    return wait(2200);
  }
  if (play.table && (isDeal(l) || isShuffle(l))) {
    if (captions && isDeal(l)) setCaption({ side: null, text: `Round ${l.round} begins. Both sides draw 4 cards.` });
    await playMoves(moves);
    return isDeal(l) ? wait(400) : null;
  }
  if (/^Round \d+ begins/.test(l.text) && play.hold) {
    if (captions) setCaption({ side: null, text: `Round ${l.round} begins. Both sides draw 4 cards.` });
    play.hold = null;
    renderGame();
    return wait(play.recap ? 1400 : 2200);
  }
  const ended = / ended their turn\.$/.test(l.text);
  const say = ended && l.side !== v.you ? `${SIDE_LABEL[l.side]} ended their turn. Their played and unplayed cards go to their discard pile.`
    : ended && !play.recap ? 'No cards left to play, so your turn ends. Your cards go to your discard pile.' : text;
  if (captions) setCaption({ side: l.side, text: l.dice ? say.split(' (needed')[0] + '.' : say });
  const t0 = performance.now();
  // The card leaves the hand first: into the play area, or back to the supply when hunkering down.
  if (moves.length && moves[0].s === l.side && moves[0].f === 'hand' && (moves[0].t === 'play' || moves[0].t === 'supply')) await playMoves([moves.shift()]);

  if (l.dice) {
    const es = [l, ...sibs];
    await showBoard([...new Set(es.flatMap(entryTiles))]);
    play.attacker = l.att || null;
    refreshBoard({ bars: false });
    // The attack plays out on the map while the dice roll; each target's result lands with its dice.
    // The dice roll first and quickly; then the attack plays out on the map, each result landing with it.
    const shot = startAttack(es);
    await showDice(es, { after: () => shot.play() });
    // In a catch-up the line of fire stays drawn, with the shooter marked, until you tap Next.
    if (play.recap) play.aim = { att: l.att, tgt: l.tgt, side: l.side, kind: l.kind, from: l.ctx?.from, to: l.ctx?.to };
    else play.attacker = null;
    for (const e of es) await afterFx(e, true, shot.shown);
    // Now the outcome can be told: the whole story, without the dice numbers.
    if (captions) setCaption({ side: l.side, text: es.map((e, i) => (i ? tell(e, v.tiles) : say)).join(' ').replace(/ \(needed [^)]*\)/g, '') });
    for (const e of es) {
      const mv = e === l ? moves : play.table ? (e.mv || []).slice() : [];
      if (play.table) await playMoves(mv); // a lost card is destroyed in front of you
      else {
        const cas = !play.watch && casualtyOf(v, e);
        if (cas && !play.skip) await casualtyFx(cas);
      }
    }
    return captions ? readPause(700) : null;
  }
  const fog = !play.table && !play.watch && fogMove(l);
  if (R.hasBoardFx(l) || roundTrip(l)) {
    await showBoard(entryTiles(l));
    await animateFx(l, mine && !play.recap ? 750 : 1500 / watchSpeed());
    if (fog) await flyFog(fog.side, fog.n);
  } else if (fog) await flyFog(fog.side, fog.n);
  await playMoves(moves);
  if (!captions) return;
  return readPause(Math.max(ended ? 900 : 600, readTime(say) - (performance.now() - t0)));
}

// Their face-down bid drops into the bid tray. If the bids were already revealed, the tray is gone
// from the page, so a temporary one is shown until the reveal.
function dropTheirBid(l) {
  const v = current.view;
  play.pendingTheirBid = false;
  ui.theirBidShown = true;
  const took = /took back/.test(l.text);
  const slot = document.getElementById('bidtheirs');
  if (slot) {
    slot.innerHTML = `${took ? '<div class="slotempty wait">Thinking…</div>' : cardBack(l.side, 'full drop')}<span>${SIDE_LABEL[l.side]}</span>`;
    slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  if (took) return;
  const head = document.querySelector('.handhead');
  if (!head) return;
  const rv = v.log.find((x) => x.reveal && x.n > l.n);
  const myBid = rv ? rv.reveal[v.you] : null;
  head.insertAdjacentHTML('beforebegin', `<div class="bidtray temp">
    <div class="bidslot ${v.you}">${myBid ? A.cardFace(myBid, 'traycard') : '<div class="slotempty">No bid</div>'}<span>Your bid</span></div>
    <div class="bidvs">VS</div>
    <div class="bidslot ${l.side}">${cardBack(l.side, 'full drop')}<span>${SIDE_LABEL[l.side]}</span></div></div>`);
  document.querySelector('.bidtray.temp').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// Bring the map back on screen before something happens on it.
// A casualty: the lost card is pulled from where it was and destroyed in front of you.
// Losing a card from a hand gets the full treatment: shake, red flash, stamp, torn in two.
async function casualtyFx(c, apply) {
  if (reduceMotion()) { if (apply) apply(); else { play.pendingCas = (play.pendingCas || []).filter((x) => x.n !== c.n); renderGame(); } return; }
  const back = scrollAnchor();
  const me = current.view.you;
  const where = { hand: 'hand', discard: 'discard pile', deck: 'deck' }[c.zone];
  let src, html, faceDown = false;
  if (c.zone === 'hand') {
    const own = c.side === me;
    const handEl = document.querySelector(`#app [data-zone="${c.side}-hand"]`);
    if (!handEl) return;
    await showEls(handEl);
    const el = own ? handEl.querySelector(`[data-card="${c.card.id}"]`) : (handEl.querySelector(`[data-card="${c.card.id}"]`) || [...handEl.querySelectorAll('.cardback')].pop());
    if (!el) return;
    src = el.getBoundingClientRect();
    faceDown = el.classList.contains('cardback');
    html = A.cardFace(c.card);
    if (apply) apply();
    else { play.pendingCas = (play.pendingCas || []).filter((x) => x.n !== c.n); renderGame(); }
  } else {
    const pileEl = document.querySelector(`#app [data-zone="${c.side}-${c.zone}"]`);
    if (!pileEl) return;
    await showEls(pileEl);
    src = pileEl.getBoundingClientRect();
    src = { left: src.left, top: src.top, width: 70, height: 98 };
    html = tinyCard(c.card);
    faceDown = c.zone === 'deck';
    if (apply) apply();
  }
  const big = c.zone === 'hand';
  const box = document.createElement('div');
  box.className = 'casfx' + (big ? ' big' : '');
  Object.assign(box.style, { left: src.left + 'px', top: src.top + 'px', width: src.width + 'px', height: src.height + 'px' });
  // A card from a hand is pulled to the middle of the screen so nobody misses it.
  box.style.setProperty('--dx', (big ? innerWidth / 2 - (src.left + src.width / 2) : 0) + 'px');
  box.style.setProperty('--dy', (big ? innerHeight * 0.42 - (src.top + src.height / 2) : -30) + 'px');
  const inner = html.replace('data-card=', 'data-x=');
  box.innerHTML = `<div class="casflip ${faceDown ? 'down' : ''}"><div class="casback">${cardBack(c.side, big ? 'full' : 'pileback')}</div><div class="casface">${inner}<div class="casstamp">${big ? 'Casualty' : 'Lost'}</div></div></div>`;
  document.body.appendChild(box);
  const tag = document.createElement('div');
  tag.className = 'fogtag castag';
  tag.textContent = `${E.cardLabel(c.card)} lost from ${c.side === me ? 'your' : 'their'} ${where}`;
  const tagX = big ? innerWidth / 2 : src.left + src.width / 2;
  const tagY = big ? innerHeight * 0.42 - src.height * 0.62 - 14 : src.top - 40;
  const flip = box.querySelector('.casflip');
  // 1. Lift out (and turn face up if it was hidden).
  await wait(30);
  box.classList.add('lift');
  if (faceDown) { await wait(250); flip.classList.remove('down'); }
  await wait(450);
  // 2. Hit: shake, red flash, stamp.
  document.body.appendChild(tag);
  const tw = tag.offsetWidth;
  Object.assign(tag.style, { left: Math.min(innerWidth - tw / 2 - 8, Math.max(tw / 2 + 8, tagX)) + 'px', top: tagY + 'px' });
  box.classList.add('hit');
  if (big) document.body.classList.add('casshake');
  await wait(big ? 900 : 650);
  document.body.classList.remove('casshake');
  // 3. Destroyed: a hand card tears in two and falls away; others are flung off the table.
  if (big) {
    const face = box.querySelector('.casface');
    const halves = [0, 1].map((i) => {
      const h = face.cloneNode(true);
      h.classList.add('half', i ? 'r' : 'l');
      box.appendChild(h);
      return h;
    });
    flip.style.visibility = 'hidden';
    halves[0].animate([{ transform: 'translate(0,0) rotate(0)' , opacity: 1 }, { transform: 'translate(-90px,260px) rotate(-38deg)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    halves[1].animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(90px,280px) rotate(42deg)', opacity: 0 }], { duration: 950, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    await wait(950);
  } else {
    box.animate([{ transform: 'translate(0,-30px) scale(1.5)', opacity: 1 }, { transform: `translate(${innerWidth - src.left + 40}px,-160px) rotate(50deg) scale(1)`, opacity: .9 }], { duration: 650, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
    await wait(650);
  }
  box.remove();
  setTimeout(() => tag.remove(), 600);
  if (!apply) await returnTo(back);
}

// After a side trip to show something elsewhere on the table, glide back to where you were.
// The spot is remembered by what was on screen (the map, your hand...), since cards coming
// and going above it change the page height.
const ANCHORS = ['#board', '#bolsterpick', '#hand', '.zone.mine .piles', '.zone.mine', '.zone.them'];
function scrollAnchor() {
  for (const q of ANCHORS) {
    const el = document.querySelector('#app ' + q);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight * 0.3 && r.top < innerHeight * 0.7) return { q, top: r.top };
  }
  return { q: null, y: window.scrollY };
}
async function returnTo(a) {
  const el = a.q && document.querySelector('#app ' + a.q);
  const y = el ? window.scrollY + el.getBoundingClientRect().top - a.top : a.y;
  if (Math.abs(window.scrollY - y) < 30) return wait(300);
  window.scrollTo({ top: y, behavior: reduceMotion() ? 'auto' : 'smooth' });
  await wait(550);
}

// Bolster lock-in: the lined-up cards fly to your discard pile while the page glides along with them,
// so they stay in view the whole way.
const easeIO = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function glideScroll(to, dur) {
  const from = window.scrollY, t0 = performance.now();
  return new Promise((res) => {
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); window.scrollTo(0, from + (to - from) * easeIO(k)); k < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  });
}
// After a bolster the lineup is gone: glide back up to your hand to carry on.
async function backToHand() {
  const h = document.getElementById('hand');
  if (!h) return;
  const r = h.getBoundingClientRect();
  await bringIntoView(r.top - 60, r.bottom, 120);
}
// Bolstered cards lift out of the lineup and land one after another on your discard pile.
async function flyBolster() {
  const cards = [...document.querySelectorAll('#bolsterpick .bslot.filled .card')];
  const pileEl = document.querySelector(`#app [data-zone="${current.view.you}-discard"]`);
  if (!cards.length || !pileEl || reduceMotion()) return;
  // Bring the lineup and the pile into view together if they aren't already.
  const top = Math.min(pileEl.getBoundingClientRect().top, cards[0].getBoundingClientRect().top);
  const bottom = Math.max(pileEl.getBoundingClientRect().bottom, cards[cards.length - 1].getBoundingClientRect().bottom);
  await bringIntoView(top, bottom, 70);
  const dst = pileEl.getBoundingClientRect();
  cards.forEach((c, i) => {
    const r = c.getBoundingClientRect(), id = c.dataset.card;
    const card = current.view.me.supply.find((x) => x.id === id);
    const g = document.createElement('div');
    g.innerHTML = card ? tinyCard({ ...card, id: '' }) : c.outerHTML;
    const el = g.firstElementChild;
    el.classList.add('flying', 'fogfly');
    const sc = r.width / 70; // start at the size it shows in the lineup
    Object.assign(el.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', margin: 0, zIndex: 65, pointerEvents: 'none', transformOrigin: 'top left' });
    document.body.appendChild(el);
    c.style.visibility = 'hidden';
    const dx = dst.left - r.left, dy = dst.top - r.top;
    el.animate([
      { transform: `translate(0,0) rotate(0) scale(${sc})`, offset: 0 },
      { transform: `translate(0,-26px) rotate(-8deg) scale(${sc * 1.08})`, offset: 0.25 },
      { transform: `translate(${dx * 0.55}px,${dy * 0.55 - 50}px) rotate(6deg) scale(${(sc + 1) / 2})`, offset: 0.6 },
      { transform: `translate(${dx}px,${dy}px) rotate(0) scale(1)`, offset: 1 },
    ], { duration: 900, delay: i * 220, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => {
      el.remove();
      pileEl.classList.remove('fogland'); void pileEl.offsetWidth; pileEl.classList.add('fogland');
    };
  });
  const tag = document.createElement('div');
  tag.className = 'fogtag';
  tag.textContent = `+${cards.length} bolstered`;
  Object.assign(tag.style, { left: dst.left + dst.width / 2 + 'px', top: dst.top - 6 + 'px' });
  setTimeout(() => { document.body.appendChild(tag); setTimeout(() => tag.remove(), 1400); }, 700 + (cards.length - 1) * 220);
  await wait(1000 + (cards.length - 1) * 220);
}

// ------------------------------------------------------------------ replayed card moves
// A card named in the log ("Rifleman A") as a card object, for drawing it in flight.
function labelCard(side, label) {
  const m = label.trim().match(/^(.*?)(?: ([ABC]))?$/);
  const type = Object.keys(E.CARD_TYPES).find((k) => E.CARD_TYPES[k].name === m[1]);
  return type ? { side, type, squad: m[2] || null, id: '' } : null;
}
// One card flies from one spot to another on a gentle arc, landing at the target's size.
function flyCard(card, from, to, { delay = 0, dur = 700, lift = 40, back = false, fade = false } = {}) {
  const g = document.createElement('div');
  g.innerHTML = back ? cardBack(card.side, 'pileback') : tinyCard({ ...card, id: '' });
  const el = g.firstElementChild;
  el.classList.add('flying', 'playfly');
  Object.assign(el.style, { position: 'fixed', left: from.left + 'px', top: from.top + 'px', margin: 0, zIndex: 65, pointerEvents: 'none', transformOrigin: 'top left', opacity: 0 });
  if (back) Object.assign(el.style, { width: '70px', height: '98px' });
  document.body.appendChild(el);
  const s0 = Math.max(0.5, from.width / 70), s1 = Math.max(0.5, to.width / 70);
  const dx = to.left - from.left, dy = to.top - from.top;
  return new Promise((res) => {
    el.animate([
      { transform: `translate(0,0) rotate(0) scale(${s0})`, opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.15}px,${dy * 0.15 - lift}px) rotate(-6deg) scale(${s0 * 1.08})`, opacity: 1, offset: 0.3 },
      { transform: `translate(${dx * 0.7}px,${dy * 0.7 - lift * 0.6}px) rotate(4deg) scale(${(s0 + s1) / 2})`, opacity: 1, offset: 0.7 },
      { transform: `translate(${dx}px,${dy}px) rotate(0) scale(${s1})`, opacity: fade ? 0 : 1, offset: 1 },
    ], { duration: dur, delay, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => { el.remove(); res(); };
  });
}
const pop = (el) => { if (!el) return; el.classList.remove('cardland'); void el.offsetWidth; el.classList.add('cardland'); };
// Where cards leave a hand from: the face-down hand, or its last card when it is face up.
function handSpot(side) {
  const h = document.querySelector(`#app [data-zone="${side}-hand"]`);
  if (!h) return null;
  const cs = h.querySelectorAll('.cardback, .card');
  const r = (cs.length ? cs[cs.length - 1] : h).getBoundingClientRect();
  return { left: r.left, top: r.top, width: Math.min(r.width, 90), height: r.height };
}
// The stack in a supply that holds cards like this one, or failing that the squad's row.
function supplySpot(side, card) {
  const z = document.querySelector(`#app [data-zone="${side}-supply"]`);
  if (!z) return null;
  const v = current.view;
  const list = side === v.you ? v.me.supply : v.them.supply;
  let el = null;
  for (const c of z.querySelectorAll('.card[data-card]')) {
    const k = list.find((x) => x.id === c.dataset.card);
    if (k && sameCard(k, card)) { el = c.closest('.stack') || c; break; }
  }
  el ||= z.querySelector(card.squad ? `.suprow.sq${card.squad} .supstacks` : '.suprow.plt .supstacks') || z;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: Math.min(r.width, 70), height: r.height, el };
}
// A Fog of War card lifts off a supply and lands face up on that side's discard pile.
async function flyFog(side, n = 1) {
  const pileEl = document.querySelector(`#app [data-zone="${side}-discard"]`);
  const supEl = document.querySelector(`#app [data-zone="${side}-supply"]`);
  if (!pileEl || !supEl || reduceMotion()) return;
  const back = scrollAnchor();
  await showEls(supEl.querySelector('.fogstack') || supEl, pileEl);
  const src = (supEl.querySelector('.fogstack') || supEl).getBoundingClientRect();
  const dst = pileEl.getBoundingClientRect();
  const fogCard = tinyCard({ side, type: 'FogOfWar', squad: null, id: '' });
  for (let i = 0; i < Math.min(n, 4); i++) {
    const g = document.createElement('div');
    g.innerHTML = fogCard;
    const el = g.firstElementChild;
    el.classList.add('flying', 'fogfly');
    Object.assign(el.style, { position: 'fixed', left: src.left + 'px', top: src.top + 'px', margin: 0, zIndex: 65, pointerEvents: 'none' });
    document.body.appendChild(el);
    const dx = dst.left - src.left, dy = dst.top - src.top;
    el.animate([
      { transform: 'translate(0,0) rotate(0) scale(1)', offset: 0 },
      { transform: 'translate(0,-26px) rotate(-8deg) scale(1.15)', offset: 0.25 },
      { transform: `translate(${dx * 0.55}px,${dy * 0.55 - 50}px) rotate(6deg) scale(1.1)`, offset: 0.6 },
      { transform: `translate(${dx}px,${dy}px) rotate(0) scale(1)`, offset: 1 },
    ], { duration: 900, delay: i * 220, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => {
      el.remove();
      pileEl.classList.remove('fogland'); void pileEl.offsetWidth; pileEl.classList.add('fogland');
    };
  }
  const tag = document.createElement('div');
  tag.className = 'fogtag';
  tag.textContent = `+${n} Fog of War`;
  Object.assign(tag.style, { left: dst.left + dst.width / 2 + 'px', top: dst.top - 6 + 'px' });
  setTimeout(() => { document.body.appendChild(tag); setTimeout(() => tag.remove(), 1400); }, 700 + (Math.min(n, 4) - 1) * 220);
  await wait(1250 + (Math.min(n, 4) - 1) * 220);
  await returnTo(back);
}

// The map tiles a log entry involves: where units moved from and to (and the path between), the
// shooter and the target, tiles that changed hands, mortar targets.
function entryTiles(l) {
  const t = new Set();
  const add = (x) => { if (x) t.add(x); };
  for (const f of l.fx || []) {
    if (f.t) { add(f.t[0]); add(f.t[1]); }
    add(f.c);
    if (f.tg) { add(f.a); add(f.b); }
  }
  if (l.ctx) { add(l.ctx.from); add(l.ctx.to); add(l.ctx.tile); (Array.isArray(l.ctx.path) ? l.ctx.path : []).forEach(add); }
  const units = (play.board && play.board.units) || current.view.units || {};
  for (const k of [l.att, l.tgt]) if (k && units[k]) add(units[k].tile);
  return [...t];
}
// Bring the map, and the tiles this step happens on, fully on screen before anything moves.
async function showBoard(tiles = []) {
  const wrap = document.getElementById('board');
  const svg = svgEl();
  if (!wrap || !svg || play.skip) return;
  const els = tiles.map((x) => svg.querySelector(`[data-tile="${x}"]`)).filter(Boolean);
  // A zoomed map scrolls sideways inside its box: centre the tiles there first.
  if (els.length && wrap.scrollWidth > wrap.clientWidth + 4) {
    const r = rectOf(els), w = wrap.getBoundingClientRect();
    const dx = (r.left + r.right) / 2 - (w.left + w.right) / 2;
    if (r.left < w.left + 10 || r.right > w.right - 10) {
      wrap.scrollBy({ left: dx, behavior: reduceMotion() ? 'auto' : 'smooth' });
      await settleScroll(wrap);
    }
  }
  const r = els.length ? rectOf(els) : wrap.getBoundingClientRect();
  await bringIntoView(r.top - 10, r.bottom + 10);
}

// Apply an entry's board changes with effects: hits flash, removed units fade, captures pop.
async function afterFx(l, combat, shown) {
  const v = current.view;
  const L = layout(v, ui.rot);
  const svg = svgEl();
  const fx = l.fx || [];
  if (combat && svg && l.tgt && !(shown && shown.has(l.n))) {
    const el = svg.querySelector(`[data-unit="${l.tgt}"] .tk`);
    if (el && l.hit) {
      el.classList.add('hitfx');
      const gone = fx.find((f) => f.u === l.tgt && f.t[1] === null);
      if (gone) { await wait(350); await wipeOutFx(el); }
      else await wait(600);
    }
  }
  play.board = R.applyFx(R.cloneBoard(play.board), l, 1);
  refreshBoard();
  for (const f of fx) {
    if (f.c) ping(tileCenter(L, f.c), A.SIDE_INK[Object.keys(f.a).find((sd) => f.a[sd] === 'controlled' && f.b[sd] !== 'controlled') || l.side] || '#f2c14e');
    if (f.tg && f.a) ping(tileCenter(L, f.a), A.SIDE_INK[f.tg], 'ping target');
    if (f.u && combat && f.s[1] && !f.s[0]) {
      const el = svgEl()?.querySelector(`[data-unit="${f.u}"] .tk`);
      if (el) el.classList.add('suppfx');
    }
  }
}

async function animateFx(l, perStep) {
  const v = current.view;
  const L = layout(v, ui.rot);
  const after = R.applyFx(R.cloneBoard(play.board), l, 1);
  const slots = unitSlots({ ...v, units: after.units }, L);
  const svg = svgEl();
  const entering = [];
  const moves = (l.fx || []).slice();
  // A unit that went out and came back to the same tile leaves no board change, but its path still plays.
  if (l.card && l.ctx && Array.isArray(l.ctx.path) && l.ctx.path.length && l.ctx.from === l.ctx.to) {
    const key = E.unitKey(l.card.side, l.card.type, l.card.squad);
    if (!moves.some((f) => f.u === key)) moves.push({ u: key, t: [l.ctx.from, l.ctx.to], s: [false, false], round: true });
  }
  for (const f of moves) {
    if (!f.u || (f.t[0] === f.t[1] && !f.round)) continue;
    if (f.t[0] === null) { entering.push(f.u); continue; }
    const el = svg && svg.querySelector(`[data-unit="${f.u}"]`);
    if (!el) continue;
    if (f.t[1] === null) { el.querySelector('.tk')?.classList.add('gone'); await wait(600); continue; }
    const ctx = l.ctx && l.ctx.to === f.t[1] && Array.isArray(l.ctx.path) && l.ctx.path.length ? l.ctx.path : [f.t[1]];
    const pts = ctx.slice(0, -1).map((t) => tileCenter(L, t)).filter(Boolean);
    const end = slots[f.u] ? { x: slots[f.u].cx, y: slots[f.u].cy } : tileCenter(L, f.t[1]);
    pts.push(end);
    let from = unitPos(el);
    const ink = A.SIDE_INK[v.units[f.u]?.side] || '#2b2a24';
    const trail = fxAdd(`<polyline class="trail" points="${[from, ...pts].map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 11"/>`);
    trails.push({ side: v.units[f.u]?.side, tiles: [f.t[0], ...ctx] });
    svg.insertBefore(el, document.getElementById('fxlayer')?.nextSibling || null);
    el.classList.add('moving');
    focusOn(end);
    for (const p of pts) { await tween(el, from, p, perStep); from = p; }
    el.classList.remove('moving');
    if (trail) trail.remove(); // the lasting path is now part of the board
  }
  // Control changes: the tile comes into view with its old markers, they turn over to the new
  // ones, then the score bars move. (Scouting markers just drop in.)
  const ctrl = (l.fx || []).filter((f) => f.c);
  const scored = ctrl.some((f) => E.SIDES.some((sd) => (f.a[sd] === 'controlled') !== (f.b[sd] === 'controlled')));
  const turns = ctrl.filter((f) => E.SIDES.some((sd) => f.a[sd] !== f.b[sd] && f.b[sd] && !(f.a[sd] === 'scouted' && !f.b[sd])));
  if (turns.length && !play.skip && !reduceMotion()) {
    // Units in their new places, markers still as they were.
    play.board = { ...after, control: { ...after.control } };
    for (const f of turns) play.board.control[f.c] = { ...f.b };
    refreshBoard({ bars: false });
    await tileIntoView(turns[0].c);
    focusOn(tileCenter(L, turns[0].c));
    await wait(350);
    const outs = [];
    for (const f of turns) for (const sd of E.SIDES) {
      if (f.a[sd] === f.b[sd] || !f.b[sd]) continue;
      const m = svgEl()?.querySelector(`[data-cm="${f.c}-${sd}"]`);
      if (m) outs.push(m.animate([{ transform: 'scale(1) rotateY(0)' }, { transform: 'scale(2) rotateY(90deg)' }], { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}));
    }
    await Promise.all(outs);
  }
  play.board = after;
  refreshBoard(scored ? { bars: false } : {});
  if (ctrl.length) {
    if (!turns.length) await tileIntoView(ctrl[0].c);
    for (const f of ctrl) {
      focusOn(tileCenter(L, f.c));
      for (const sd of E.SIDES) {
        if (f.a[sd] === f.b[sd] || !f.a[sd]) continue;
        const m = svgEl()?.querySelector(`[data-cm="${f.c}-${sd}"]`);
        if (m && f.a[sd] === 'scouted' && !f.b[sd]) { markerDrops([[f.c, sd]]); continue; }
        if (m && f.b[sd] && !reduceMotion()) { m.classList.add('turnin'); continue; } // the old marker just turned away: the new face turns in
        if (m) m.classList.add(f.a[sd] === 'controlled' ? 'flipup' : f.b[sd] === 'controlled' ? 'flipdown' : 'dropin');
      }
      const flag = svgEl()?.querySelector(`[data-tile="${f.c}"] .flag`);
      if (flag && scored) flag.classList.add('flagwin');
    }
    if (scored) {
      await wait(1100);
      refreshBoard();
      const bar = document.querySelector(`#app .obj.${l.side}`);
      if (bar) { const r = bar.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight) bar.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      await wait(1200);
    }
  }
  for (const k of entering) {
    const el = svgEl()?.querySelector(`[data-unit="${k}"] .tk`);
    if (el) el.classList.add('arrive');
    const sl = slots[k];
    if (sl) { ping({ x: sl.cx, y: sl.cy }, A.SIDE_INK[v.units[k].side]); focusOn({ x: sl.cx, y: sl.cy }); }
  }
  // A new mortar target: the marker drops onto its tile, spinning in like a sight settling.
  const newTargets = (l.fx || []).filter((x) => x.tg && x.a);
  if (!reduceMotion() && !play.skip) newTargets.forEach((f) => svgEl()?.querySelector(`[data-tg="${f.tg}"]`)?.style.setProperty('visibility', 'hidden'));
  for (const f of newTargets) {
    await tileIntoView(f.a);
    focusOn(tileCenter(L, f.a));
    const m = svgEl()?.querySelector(`[data-tg="${f.tg}"]`);
    if (m && !reduceMotion() && !play.skip) {
      m.style.visibility = '';
      m.classList.add('tgdrop');
      setTimeout(() => ping(tileCenter(L, f.a), A.SIDE_INK[f.tg], 'ping target'), 650);
      await wait(1100);
      m.classList.remove('tgdrop');
    }
  }
  for (const f of l.fx || []) {
    if (f.c && !scored) ping(tileCenter(L, f.c), A.SIDE_INK[l.side] || '#f2c14e');
    if (f.u && f.s[0] && !f.s[1]) {
      const el = svgEl()?.querySelector(`[data-unit="${f.u}"] .tk`);
      if (el) el.classList.add('rally');
    }
  }
  if (entering.length) await wait(500);
}

// Bring a map tile on screen (and its column into the map's own scroll) and wait until scrolling stops.
async function tileIntoView(tile) {
  await showBoard([tile]);
}
async function settleScroll(box) {
  let last = -1, still = 0;
  for (let i = 0; i < 40 && still < 3; i++) {
    await sleep(50);
    const at = window.scrollY + (box ? box.scrollLeft * 7 + box.scrollTop * 13 : 0);
    still = at === last ? still + 1 : 0; last = at;
  }
}

// A shot travels from the attacker to the target before the dice roll.
// ------------------------------------------------------------------ attack animations
// Strength follows the best die rolled (a 0 reads as 10).
const rollPower = (dice) => Math.max(...dice.map((d) => (d === 0 ? 10 : d))) / 10;
const ATTACK_MS = 1450; // how long an attack takes to play out on the map
function startAttack(es) {
  const l = es[0], v = current.view, svg = svgEl();
  const shown = new Set();
  const quiet = play.skip || reduceMotion() || !svg;
  const L = layout(v, ui.rot);
  const slots = unitSlots({ ...v, units: play.board.units }, L);
  const at = (k, tile) => (slots[k] ? { x: slots[k].cx, y: slots[k].cy, r: slots[k].r } : { ...(tileCenter(L, tile) || { x: 0, y: 0 }), r: 26 });
  const a = at(l.att, l.ctx?.from);
  const ts = es.map((e) => ({ ...at(e.tgt, e.ctx?.to), power: rollPower(e.dice) }));
  const tks = es.map((e) => svg?.querySelector(`[data-unit="${e.tgt}"] .tk`));
  tks.forEach((tk) => tk && tk.classList.add('aimed'));
  focusOn({ x: (a.x + ts[0].x) / 2, y: (a.y + ts[0].y) / 2 });
  play.afterShot = () => tks.forEach((tk) => tk && tk.classList.remove('aimed'));
  const layer = quiet ? null : document.getElementById('fxlayer');
  // A blast shakes the map; harder for a bigger roll. (A translate, so it adds to the camera's zoom.)
  const shake = (p) => { if (!svg || p < 0.35 || reduceMotion()) return; const m = 2 + p * 6; svg.animate([0, 1, 2, 3, 4, 5].map((i) => ({ translate: i === 5 ? '0px 0px' : `${(Math.random() * 2 - 1) * m * (1 - i / 6)}px ${(Math.random() * 2 - 1) * m * (1 - i / 6)}px` })), { duration: 380 }); };
  // The attack has reached target k: show what it did.
  function land(k) {
    const e = es[k], tk = tks[k];
    if (!e || quiet) return;
    shown.add(e.n);
    tk && tk.classList.remove('aimed');
    const fx = e.fx || [];
    if (e.hit && fx.some((f) => f.u === e.tgt && f.t && f.t[1] === null)) { if (tk) wipeOutFx(tk); return; }
    const sf = fx.find((f) => f.u === e.tgt && f.s);
    const res = !e.hit ? 'miss' : e.kind === 'suppress' ? (sf && sf.s[1] && !sf.s[0] ? 'supp' : 'supp0') : 'hit';
    resultFx(layer, tk, { res, pt: ts[k], r: ts[k].r, power: ts[k].power, from: a });
  }
  return {
    shown,
    // Play the attack; it resolves once every target has taken its result and the dust has settled.
    play() {
      if (quiet) return Promise.resolve();
      return new Promise((done) => {
        let left = es.length;
        const onHit = (k) => { land(k); if (--left === 0) setTimeout(done, 1200); };
        if (l.kind === 'blast') blastFx(layer, { a, targets: ts, dur: ATTACK_MS, shake, onHit });
        else attackFx(layer, (l.att || '').split('-')[1], { a, t: ts[0], r: ts[0].r, power: ts[0].power, dur: ATTACK_MS, kind: l.kind, hit: !!l.hit, onHit });
        setTimeout(done, ATTACK_MS + 2500); // never wait forever
      });
    },
  };
}

// ------------------------------------------------------------------ caption card
function bar() {
  let b = document.querySelector('.recapbar');
  if (!b) {
    b = document.createElement('div');
    b.className = 'recapbar';
    document.body.appendChild(b);
  }
  return b;
}
function setCaption({ side, text, extra = '', done = false }) {
  const b = bar();
  const opp = current.view ? E.other(current.view.you) : null;
  const head = play.label || `${SIDE_LABEL[opp]} is playing`;
  b.className = 'recapbar show ' + (side || 'neutral');
  const last = done || (play.recap && play.idx >= play.total);
  const back = play.recap && play.idx > 1;
  b.innerHTML = `<div class="rbhead"><span>${esc(head)}${play.total > 1 && !done ? ` <small>${Math.min(play.idx, play.total)} of ${play.total}</small>` : ''}</span>${done || last ? '' : '<button class="rbskip">Skip</button>'}</div>
    <div class="rbtext">${extra}<span>${esc(text)}</span></div>
    <div class="rbbtns">${back ? '<button class="rbback">Back</button>' : ''}<button class="rbnext">${last ? 'Done' : 'Next'}</button></div>`;
  if (play.watch && !done) {
    b.querySelector('.rbhead').innerHTML = `<span>Battle replay <small>Round ${play.round || 1}</small></span><button class="rbskip">Close</button>`;
    b.querySelector('.rbbtns').outerHTML = `<div class="rbbtns watch"><button class="rbpause">${play.paused ? 'Play' : 'Pause'}</button><button class="rbspeed">${play.speed}x speed</button><button class="rbround">Next round</button></div>`;
    b.querySelector('.rbpause').onclick = (e) => { play.paused = !play.paused; e.target.textContent = play.paused ? 'Play' : 'Pause'; };
    b.querySelector('.rbspeed').onclick = (e) => { play.speed = play.speed === 1 ? 2 : play.speed === 2 ? 4 : 1; e.target.textContent = `${play.speed}x speed`; };
    b.querySelector('.rbround').onclick = () => { play.ff = (play.round || 1) + 1; play.paused = false; if (play.wake) play.wake(); };
    b.querySelector('.rbskip').onclick = skipPlayback;
    return;
  }
  b.querySelector('.rbnext').onclick = () => play.wake && play.wake();
  const bk = b.querySelector('.rbback');
  if (bk) bk.onclick = playBack;
  const sk = b.querySelector('.rbskip');
  if (sk) sk.onclick = skipPlayback;
}
function hideBar() {
  const b = document.querySelector('.recapbar');
  if (b) { b.classList.remove('show'); setTimeout(() => { if (!b.classList.contains('show')) b.remove(); }, 300); }
}

// ------------------------------------------------------------------ dice
// The dice: one row per target (a blast rolls for every unit on the tile at once). They sit low on
// the screen with the map clear above, so the attack can be watched while they tumble.
// The dice roll quickly and land first; after() then plays the attack, and the total follows it.
function showDice(es, { after } = {}) {
  return new Promise((resolve) => {
    const multi = es.length > 1;
    const unitName = (k) => { const u = (play.board && play.board.units[k]) || current.view.units[k]; return u ? E.unitLabel(u) : ''; };
    const ov = document.createElement('div');
    ov.className = 'diceov rollov' + (multi ? ' multi' : '');
    const rb = document.querySelector('.recapbar.show');
    if (rb) ov.style.setProperty('--rb', rb.offsetHeight + 'px');
    const needTxt = (n) => `Need a ${n === 10 ? '10' : `${n} or more`}`;
    // the attack's odds: the chance at least one of its dice hits (a 10 always hits)
    const odds = (e) => { const p = (1 + Math.max(0, 10 - Math.max(1, e.need))) / 10, q = 1 - Math.pow(1 - p, e.dice.length); return `${Math.round(q * 100)}% chance to hit${e.dice.length > 1 ? ` with ${e.dice.length} dice` : ''}`; };
    ov.innerHTML = `<div class="dicebox">${es.map((e, k) => `<div class="drow" data-k="${k}">${multi ? `<div class="dname">${esc(unitName(e.tgt))}</div>` : ''}<div class="dicerow">${e.dice.map(() => `<div class="dwrap rolling">${A.die(1 + Math.floor(Math.random() * 10))}</div>`).join('')}</div>${multi ? `<div class="dneed">${needTxt(e.need)}<small class="dodds">${odds(e)}</small></div><div class="dres"></div>` : ''}</div>`).join('')}
      ${multi ? '' : `<div class="diceneed">${needTxt(es[0].need)}<small class="dodds">${odds(es[0])}</small></div>`}
      <div class="diceres"></div><button class="btn diceok" hidden>Continue</button></div>`;
    document.body.appendChild(ov);
    const rows = [...ov.querySelectorAll('.drow')];
    const all = [...ov.querySelectorAll('.dwrap')];
    let ticks = 0, done = false, settling = false;
    const spin = setInterval(() => {
      all.forEach((w) => { if (w.classList.contains('rolling')) w.querySelector('.die-num').textContent = 1 + Math.floor(Math.random() * 10); });
      if (++ticks > (reduceMotion() ? 1 : 6) && !settling) settle();
    }, 60);
    let closeT;
    const isHit = (e, d) => d === 0 || d >= e.need;
    const gone = (e) => (e.fx || []).some((f) => f.u === e.tgt && f.t && f.t[1] === null);
    function landDie(e, w, d) {
      w.classList.remove('rolling');
      w.querySelector('.die-num').textContent = d === 0 ? 10 : d;
      w.classList.add(isHit(e, d) ? 'hit' : 'miss', 'landed');
    }
    async function settle() {
      settling = true;
      if (ov.querySelector('.diceres.show')) return;
      const fast = reduceMotion() || play.skip;
      if (multi) {
        // A blast: every target's die lands together, a beat apart, and each result shows at once.
        for (let k = 0; k < es.length; k++) {
          if (k && !fast) await sleep(70);
          if (done) return;
          const e = es[k], ws = [...rows[k].querySelectorAll('.dwrap')];
          e.dice.forEach((d, i) => landDie(e, ws[i], d));
          const r = rows[k].querySelector('.dres');
          r.textContent = e.hit ? (gone(e) ? 'Wiped out' : 'Hit') : 'Miss';
          r.className = 'dres show ' + (e.hit ? 'hit' : 'miss');
        }
      } else {
        // Several dice at one target land one at a time, left to right, for the drama.
        const e = es[0], ws = [...rows[0].querySelectorAll('.dwrap')];
        const gap = fast ? 0 : e.dice.length > 1 ? 200 : 0;
        for (let i = 0; i < e.dice.length; i++) {
          if (i && gap) await sleep(gap);
          if (done) return;
          landDie(e, ws[i], e.dice[i]);
        }
      }
      clearInterval(spin);
      if (!fast) await sleep(250);
      // The dice step aside while the attack plays, so the scope or the shell is not hidden behind them,
      // and come back with the result.
      if (after && !done) { ov.classList.add('aside'); await after(); ov.classList.remove('aside'); }
      if (done) return;
      const res = ov.querySelector('.diceres');
      if (multi) {
        const h = es.filter((e) => e.hit).length;
        res.innerHTML = h ? `${h} hit${h > 1 ? 's' : ''}` : 'All missed';
        res.className = 'diceres show ' + (h ? 'hit' : 'miss');
      } else {
        const e = es[0];
        res.innerHTML = e.hit ? `Hit!${e.kind === 'suppress' ? '<small>Suppressed</small>' : gone(e) ? '<small>Unit wiped out</small>' : ''}` : 'Miss';
        res.className = 'diceres show ' + (e.hit ? 'hit' : 'miss');
      }
      // Your opponent's dice, live or in a replay, clear by themselves: no Continue to press.
      if (!play.recap && (play.watch || (es[0].side && es[0].side !== current.view.you))) {
        closeT = setTimeout(close, 1400);
        return;
      }
      if (play.recap) {
        // In a catch-up the result stays up, and Next is all it takes to move on.
        closeT = setTimeout(() => {
          if (done) return;
          done = true;
          clearInterval(spin);
          if (play.afterShot) { play.afterShot(); play.afterShot = null; }
          const linger = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 250); };
          play.linger = linger;
          if (play.closeOverlay === close) play.closeOverlay = linger;
          resolve();
        }, 1000);
        return;
      }
      // The result stays up until the player dismisses it.
      const ok = ov.querySelector('.diceok');
      ok.hidden = false;
      ok.focus({ preventScroll: true });
    }
    function close() {
      if (done) return;
      done = true;
      clearInterval(spin);
      clearTimeout(closeT);
      if (play.closeOverlay === close) play.closeOverlay = null;
      if (play.afterShot) { play.afterShot(); play.afterShot = null; }
      ov.classList.add('out');
      setTimeout(() => { ov.remove(); resolve(); }, 250);
    }
    play.closeOverlay = close;
    if (play.skip) return close();
    ov.onclick = () => { if (ov.querySelector('.diceres.show')) close(); };
  });
}

// ------------------------------------------------------------------ initiative reveal
function showReveal(l) {
  return new Promise((resolve) => {
    const v = current.view;
    const me = v.you, opp = E.other(me);
    const r = l.reveal;
    const winner = r.init, loser = E.other(winner);
    const val = (sd) => (r[sd] ? E.CARD_TYPES[r[sd].type].init : 0);
    const tie = val('US') === val('DE');
    const changed = winner !== r.prev;
    const name = (sd) => (sd === me ? 'You' : SIDE_LABEL[sd]);
    const cardName = (sd) => (r[sd] ? E.cardLabel(r[sd]) : 'No card');
    const face = (c) => (c ? A.cardFace(c, 'revface') : '<div class="nocard">No card</div>');
    const slot = (sd) => `<div class="revcard ${sd}" data-side="${sd}"><div class="flip"><div class="back">${cardBack(sd, 'full')}</div><div class="front">${face(r[sd])}</div></div><div class="who">${name(sd)}</div></div>`;

    // Keep the initiative marker on its old holder until the winning card lands on it.
    ui.initOverride = r.prev;
    renderGame();

    const ov = document.createElement('div');
    ov.className = 'diceov revealov';
    ov.innerHTML = `<div class="dicebox revbox"><div class="dicehead">Round ${l.round} initiative</div>
      <div class="revstep">Revealing bids</div>
      <div class="revrow">${slot(me)}<div class="bidvs">VS</div>${slot(opp)}</div>
      <div class="diceres"></div><div class="revnote"></div><button class="btn revgo" hidden>Done</button></div>`;
    document.body.appendChild(ov);
    const $ = (q) => ov.querySelector(q);
    const step = (t) => { const s = $('.revstep'); s.textContent = t; s.classList.remove('pop'); void s.offsetWidth; s.classList.add('pop'); };
    let done = false;
    const timers = [];
    const fast = reduceMotion();
    const at = (ms, fn) => timers.push(setTimeout(fn, fast ? 0 : ms));

    // 1. Flip both cards, yours first.
    at(500, () => $(`.revcard.${me}`).classList.add('open'));
    at(1100, () => $(`.revcard.${opp}`).classList.add('open'));
    // Both cards face up: wait for a tap on Done, then the result plays out.
    let waiting = false;
    const proceed = () => {
      if (!waiting) return;
      waiting = false;
      $('.revgo').hidden = true;
      rest();
    };
    at(1800, () => {
      waiting = true;
      step('Both bids revealed');
      const b = $('.revgo');
      b.hidden = false;
      b.onclick = (e) => { e.stopPropagation(); proceed(); };
      if (play.watch) timers.push(setTimeout(proceed, 1600 / watchSpeed()));
    });
    const rest = () => {
    const at = (ms, fn) => timers.push(setTimeout(fn, fast ? 0 : ms - 1800));
    // 2. Show the initiative numbers.
    at(1800, () => {
      step('Comparing initiative');
      ov.querySelectorAll('.revval').forEach((el) => el.classList.add('show'));
      $('.bidvs').textContent = tie ? '=' : val(me) > val(opp) ? '>' : '<';
      $('.bidvs').classList.add('cmp');
    });
    // 3. Highlight the winner.
    at(2700, () => {
      $(`.revcard.${winner}`).classList.add('win');
      $(`.revcard.${loser}`).classList.add('lose');
      step(tie ? 'A tie' : `${name(winner)} ${winner === me ? 'win' : 'wins'} the bid`);
      const res = $('.diceres');
      res.textContent = tie ? `Tie at ${val(winner)}` : `${val(winner)} beats ${val(loser)}`;
      res.className = 'diceres show ' + (winner === me ? 'hit' : 'miss');
      $('.revnote').textContent = tie
        ? `Both bid ${val(winner)}. Ties stay with whoever already holds the initiative: ${name(winner).toLowerCase() === 'you' ? 'you' : SIDE_LABEL[winner]}.`
        : `${cardName(winner)} (${val(winner)}) beats ${cardName(loser)} (${val(loser)}).`;
    });
    // 4. The losing card slides under the winner and disappears.
    at(3900, () => {
      const lc = $(`.revcard.${loser}`), wc = $(`.revcard.${winner}`);
      const a1 = lc.getBoundingClientRect(), b1 = wc.getBoundingClientRect();
      lc.style.setProperty('--tx', `${b1.left - a1.left}px`);
      lc.classList.add('tuck');
      wc.classList.add('ontop');
      $('.bidvs').classList.add('gone');
    });
    // 5. The winning card shrinks and flies to the initiative marker.
    at(5000, () => {
      step(changed ? `Initiative passes to ${name(winner)}` : `${name(winner)} ${winner === me ? 'keep' : 'keeps'} the initiative`);
      // Bring the winner's objective bar into view, whichever side of the map it is on.
      const bar = document.querySelector(`.obj.${winner}`);
      if (bar) bar.scrollIntoView({ behavior: fast ? 'auto' : 'smooth', block: 'center' });
    });
    at(5900, () => {
      const src = $(`.revcard.${winner} .front > *`);
      const head = document.querySelector(`.obj.${winner} .objname`);
      if (!src || !head || fast) return;
      const a1 = src.getBoundingClientRect(), h = head.getBoundingClientRect();
      const ghost = src.cloneNode(true);
      ghost.classList.add('flying');
      Object.assign(ghost.style, { position: 'fixed', left: a1.left + 'px', top: a1.top + 'px', width: a1.width + 'px', margin: 0, zIndex: 70 });
      document.body.appendChild(ghost);
      ov.classList.add('clear');
      const tx = h.left + Math.min(h.width * 0.45, 140) - a1.left - a1.width / 2;
      const ty = h.top + h.height / 2 - a1.top - a1.height / 2;
      ghost.animate([
        { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 },
        { transform: `translate(${tx * 0.45}px,${ty * 0.45 - 30}px) scale(.6) rotate(-6deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${tx}px,${ty}px) scale(.12) rotate(0)`, opacity: 0.2 },
      ], { duration: 900, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' }).onfinish = () => ghost.remove();
    });
    // 6. The marker moves (or stays) with a flourish.
    at(6650, () => finish(true));
    };

    function finish(animate) {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      if (play.closeOverlay === close) play.closeOverlay = null;
      ov.classList.add('out');
      setTimeout(() => ov.remove(), 250);
      const from = document.querySelector(`.obj.${r.prev} .initpill`);
      const fromRect = from ? from.getBoundingClientRect() : null;
      ui.initOverride = null;
      renderGame();
      if (animate && !fast) markerFlourish(winner, changed, fromRect, me);
      setTimeout(resolve, animate && !fast ? 1300 : 250);
    }
    function close() { finish(false); }
    play.closeOverlay = close;
    if (play.skip) return close();
    ov.onclick = () => (waiting ? proceed() : null);
  });
}

// The initiative marker hops to its new holder, or pulses if it stays put.
function markerFlourish(winner, changed, fromRect, me) {
  const pill = document.querySelector(`.obj.${winner} .initpill`);
  const bar = document.querySelector(`.obj.${winner}`);
  if (!pill || !bar) return;
  const label = document.createElement('div');
  label.className = 'initburst';
  label.textContent = changed ? (winner === me ? 'You take the initiative!' : `${SIDE_LABEL[winner]} takes the initiative!`) : (winner === me ? 'You keep the initiative' : `${SIDE_LABEL[winner]} keeps the initiative`);
  bar.appendChild(label);
  setTimeout(() => label.remove(), 2200);
  if (changed && fromRect) {
    const to = pill.getBoundingClientRect();
    const ghost = pill.cloneNode(true);
    Object.assign(ghost.style, { position: 'fixed', left: fromRect.left + 'px', top: fromRect.top + 'px', margin: 0, zIndex: 70 });
    document.body.appendChild(ghost);
    pill.style.visibility = 'hidden';
    ghost.animate([
      { transform: 'translate(0,0) scale(1)' },
      { transform: `translate(${(to.left - fromRect.left) / 2}px,${(to.top - fromRect.top) / 2 - 40}px) scale(1.5)`, offset: 0.5 },
      { transform: `translate(${to.left - fromRect.left}px,${to.top - fromRect.top}px) scale(1)` },
    ], { duration: 750, easing: 'cubic-bezier(.4,0,.3,1)' }).onfinish = () => { ghost.remove(); pill.style.visibility = ''; pill.classList.add('pillpop'); };
  } else pill.classList.add('pillpulse');
}

// ------------------------------------------------------------------ bid card flight
// Your chosen card flies from your hand into the bid slot.
function flyBid(id) {
  const src = document.querySelector(`#hand [data-card="${id}"]`);
  const dst = document.querySelector('#bidmine .slotempty, #bidmine .card');
  if (!src) return;
  // The card leaves your hand right away; the re-render after the server answers keeps it out.
  const wrap = src.closest('.cardwrap') || src;
  if (!dst || reduceMotion()) { wrap.style.visibility = 'hidden'; return; }
  // Measure the card as it sits in the hand, without the raised lift, so the flight starts exactly there.
  src.style.transition = 'none';
  src.classList.remove('raised');
  void src.offsetWidth;
  const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect(), z = czoom(src);
  const ghost = src.cloneNode(true);
  ghost.classList.remove('bid', 'sel', 'raised');
  ghost.classList.add('flying');
  Object.assign(ghost.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: src.offsetWidth + 'px', margin: 0, zIndex: 60, transformOrigin: 'top left', scale: '', zoom: '' });
  document.body.appendChild(ghost);
  wrap.style.visibility = 'hidden';
  ui.flyingBid = id;
  const dx = b.left - a.left, dy = b.top - a.top, end = b.width / (a.width / z);
  ghost.animate([
    { transform: `translate(0,0) rotate(0) scale(${z})` },
    { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 50}px) rotate(-7deg) scale(${(z + end) / 2 * 1.05})`, offset: 0.5 },
    { transform: `translate(${dx}px,${dy}px) rotate(0) scale(${end})` },
  ], { duration: 600, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).onfinish = () => {
    ui.flyingBid = null;
    const landed = document.querySelector('#bidmine .card.landing');
    if (landed) landed.classList.remove('landing');
    setTimeout(() => ghost.remove(), landed ? 60 : 400);
  };
}


// ------------------------------------------------------------------ sheets
function openSheet(html, wire) {
  $sheet.innerHTML = `<div class="box">${html}</div>`;
  $sheet.classList.remove('hidden');
  $sheet.onclick = (e) => { if (e.target === $sheet) closeSheet(); };
  wire && wire($sheet);
}
function closeSheet() { $sheet.classList.add('hidden'); $sheet.classList.remove('drawersheet'); $sheet.innerHTML = ''; document.getElementById('drawer')?.classList.remove('opening'); }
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
    ui.bidPick = ui.bidPick === id ? null : id;
    renderGame();
    return;
  }
  if (!myTurn()) return toast('Wait for your turn.');
  if (ui.mode) return;
  ui.focus = ui.focus === id ? null : id;
  renderGame();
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
    case 'conceal': return v.them.supply.some((c) => c.type === 'FogOfWar') ? null : 'Your opponent has no Fog of War left in supply.';
    // Moving needs your marker on the tile you step onto; with none next door the button is greyed out.
    case 'move': return E.neighbours(v, t).some((n) => v.control[n] && v.control[n][v.you]) ? null : 'No tile next to it has your marker yet. Scout ahead first.';
    case 'control': return !v.tiles.find((x) => x.id === t)?.obj ? 'This tile is worth no objective points.' : Object.values(v.units).some((u) => u.side === opp && u.tile === t) ? 'An enemy unit is on this tile.' : v.control[t][v.you] === 'controlled' && !(v.radio === t && v.you === 'US') ? 'You already control this tile.' : null;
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
    renderGame();
    return scrollToUnit(null, null);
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
      msg: `${label}. Tap an enemy unit. Labels show the chance to hit.`, pickUnits: pick, attacker: unit.key,
      onUnit: (k) => {
        ui.sel = k;
        const u = v.units[k];
        const def = E.defenceValue(v, att, u, false);
        ui.mode.msg = `${label} at ${E.unitLabel(u)}: need ${def}+ on ${a.x} ${a.x > 1 ? 'dice' : 'die'} (${Math.round(E.hitChance(a.x, def) * 100)}% to ${a.k === 'suppress' ? 'suppress' : 'hit'}).`;
        ui.mode.confirm = () => send({ ...base, target: k });
        ui.mode.confirmLabel = 'Fire';
        renderGame();
        ui.mode.fireShown = true;
      },
    };
    renderGame();
    return scrollToUnit(unit && unit.key, E.effectiveTile(v, unit));
  }
  if (a.k === 'blast') {
    const tile = v.targets[v.you];
    const victims = Object.values(v.units).filter((u) => u.tile === tile);
    const desc = victims.map((u) => `${E.unitLabel(u)} ${Math.round(E.hitChance(a.x, E.defenceValue(v, null, u, true)) * 100)}%`).join(', ') || 'nobody is there';
    // Every unit on the target tile gets its chance to be hit on its token, like the labels when aiming an attack.
    const pick = victims.map((u) => [u.key, Math.round(E.hitChance(a.x, E.defenceValue(v, null, u, true)) * 100) + '%']);
    ui.mode = { msg: victims.length ? `${label} on ${tile}. Labels show the chance to hit each unit.` : `${label} on ${tile}: ${desc}.`, hlTiles: [tile], pickUnits: pick, onUnit: () => {}, confirm: () => send(base), confirmLabel: 'Fire' };
    renderGame();
    return scrollToUnit(null, tile);
  }
  if (a.k === 'target') {
    const from = E.effectiveTile(v, unit);
    const tiles = v.tiles.filter((t) => E.tileDistance(v, from, t.id) >= 3).map((t) => t.id);
    ui.mode = {
      msg: `${label}. Tap a tile at least 3 away.`, hlTiles: tiles,
      onTile: (t) => { if (tiles.includes(t)) send({ ...base, tile: t }); },
    };
    renderGame();
    return scrollToUnit(unit && unit.key, E.effectiveTile(v, unit));
  }
  if (a.k === 'bolster') {
    const choices = bolsterChoices(card, a);
    const b = { choices, x: a.x, picked: [] };
    const sync = () => {
      const n = b.picked.length;
      ui.mode.msg = `${label}. ${n} of ${a.x} lined up.`;
      ui.mode.confirmLabel = n ? `Bolster ${n}` : 'Bolster';
      ui.mode.canConfirm = n > 0;
    };
    ui.mode = { msg: '', bolster: b, confirm: (opts) => send({ ...base, cards: b.picked }, opts), sync, noBar: true };
    sync();
    renderGame();
    requestAnimationFrame(() => document.getElementById('bolsterpick')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }));
    return;
  }
  if (a.k === 'inspire') {
    // Chosen right in your play area: eligible cards glow, tap to pick, then lock in.
    const choices = v.me.play.filter((c) => c.id !== card.id && (!a.squad || c.squad === card.squad)).map((c) => c.id);
    const ins = { choices, x: a.x, picked: [] };
    ui.mode = { msg: label, inspire: ins, confirm: () => send({ ...base, cards: ins.picked }), noBar: true };
    renderGame();
    requestAnimationFrame(() => document.getElementById('inspirepick')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }));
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
      msg: `${label} ${E.unitLabel(unit)}${unit.tile ? '' : ' (enters at its entry tile)'}. ${path.length ? `Moving ${path.length} tile${path.length > 1 ? 's' : ''}. ` : ''}${next.length && path.length ? 'Tap another highlighted tile to keep going, or tap Stop here.' : next.length ? `Tap a highlighted tile${max > 1 ? `. You can move 1 to ${max} tiles` : ''}.` : path.length ? 'Confirm the move.' : 'No legal tiles to move to.'}`,
      hlTiles: next, path: [start, ...path],
      onTile: (t) => {
        if (ui.mode.locked) return;
        if (t === path[path.length - 1]) { path.pop(); return update(); }
        if (next.includes(t)) {
          path.push(t);
          update();
          // Last step taken: let the token arrive, then the move goes in.
          if (path.length >= max) { const p = path.slice(); ui.mode.locked = true; setTimeout(() => ui.mode && ui.mode.locked && done(p), 700); }
        }
      },
      confirm: () => done(path), canConfirm: path.length > 0, confirmLabel: path.length && next.length ? 'Stop here' : 'Move here',
      preview: { key: unit.key, side: unit.side, tiles: [start, ...path] },
      // Once the last step is taken the move goes in by itself, so the bar has nothing left to offer.
      noBar: path.length >= max,
    };
    const was = document.querySelector(`#board [data-unit="${unit.key}"]`)?.getAttribute('transform');
    renderGame();
    glideToken(unit.key, was);
  };
  update();
  scrollToUnit(unit.key, start);
}

// Scouting markers slam onto their tiles: they drop from above and kick up a ring of dust.
function markerDrops(pairs) {
  if (reduceMotion()) return;
  pairs.forEach(([tile, side], i) => setTimeout(() => {
    const m = svgEl()?.querySelector(`[data-cm="${tile}-${side}"]`);
    if (!m) return;
    m.classList.remove('dropin'); void m.getBBox(); m.classList.add('dropin');
    const dust = Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * Math.PI * 2; return `<circle class="mdust" r="3" style="--dx:${Math.cos(a) * 26}px;--dy:${Math.sin(a) * 26}px"/>`; }).join('');
    m.parentNode.insertAdjacentHTML('beforeend', `<g class="mburst"><circle class="mring" r="12"/>${dust}</g>`);
    setTimeout(() => m.parentNode?.querySelector('.mburst')?.remove(), 1100);
  }, i * 260));
}

// Slide a token from where it was drawn before to where it is drawn now.
function glideToken(key, was) {
  const el = document.querySelector(`#board [data-unit="${key}"]`);
  const now = el?.getAttribute('transform');
  const num = (t) => (t || '').match(/-?[\d.]+/g)?.map(Number);
  const a = num(was), b = num(now);
  if (!el || !a || !b || (a[0] === b[0] && a[1] === b[1]) || reduceMotion()) return;
  const host = el.closest('svg');
  if (host) host.__touched = true;
  const t0 = performance.now(), dur = 650;
  el.classList.add('moving');
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    if (!el.isConnected) return;
    el.setAttribute('transform', `translate(${a[0] + (b[0] - a[0]) * e},${a[1] + (b[1] - a[1]) * e})`);
    if (k < 1) requestAnimationFrame(step); else el.classList.remove('moving');
  };
  el.setAttribute('transform', was);
  requestAnimationFrame(step);
}

// Bring a unit's token (or the tile it will enter on) to the middle of the screen.
function scrollToUnit(key, tile) {
  requestAnimationFrame(() => {
    const el = (key && document.querySelector(`#board [data-unit="${key}"]`)) || (tile && document.querySelector(`#board [data-tile="${tile}"]`)) || document.getElementById('board');
    if (el) el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center', inline: 'center' });
  });
}
