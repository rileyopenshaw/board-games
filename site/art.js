// Original artwork drawn as SVG: map tiles, card illustrations, unit tokens, dice.
import { CARD_TYPES, ACTION_NAME, UNIT_DEFENCE } from './engine.js';

export const SIDE_INK = { US: '#3f7a3a', DE: '#2e6f7e' };
export const SQUAD_WASH = { A: '#7fae5a', B: '#cf6a52', C: '#5c93c4' };
const INK = '#2b2a24';

function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ terrain
function tree(x, y, r, dark = '#3f5f2a', light = '#6f9447') {
  return `<circle cx="${x + 1.5}" cy="${y + 2}" r="${r}" fill="rgba(20,30,10,.35)"/><circle cx="${x}" cy="${y}" r="${r}" fill="${dark}"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.3}" r="${r * 0.55}" fill="${light}" opacity=".8"/>`;
}

function hedge(x1, y1, x2, y2, R) {
  const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.floor(len / 7));
  let s = '';
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t, r = 4 + R() * 3;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${R() < 0.5 ? '#4c6c31' : '#56783a'}"/>`;
  }
  return s;
}

function rows(id, poly, angle, color, gap = 6) {
  // crop rows clipped to a field polygon
  const pts = poly.map((p) => p.join(',')).join(' ');
  let lines = '';
  for (let i = -200; i < 400; i += gap) lines += `<line x1="${i}" y1="-50" x2="${i}" y2="250" stroke="${color}" stroke-width="1.6"/>`;
  return `<clipPath id="${id}"><polygon points="${pts}"/></clipPath><g clip-path="url(#${id})"><g transform="rotate(${angle} 75 75)">${lines}</g></g>`;
}

// A stream across the tile. ends are the points on the tile edge where the river meets its
// neighbours, so it flows unbroken from tile to tile; without them it runs straight across.
function river(W, H, R, feat, ends) {
  let P = ends && ends.length >= 2 ? ends.slice(0, 2) : null;
  if (!P) { const y0 = H * (0.42 + R() * 0.16); P = [[0, y0], [W, y0]]; }
  const inward = ([x, y]) => (x <= 0.5 ? [1, 0] : x >= W - 0.5 ? [-1, 0] : y <= 0.5 ? [0, 1] : [0, -1]);
  const k = W * 0.42, [a, b] = P, na = inward(a), nb = inward(b);
  const c1 = [a[0] + na[0] * k, a[1] + na[1] * k], c2 = [b[0] + nb[0] * k, b[1] + nb[1] * k];
  const bez = (t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * b[i]); };
  const ph = R() * 6, amp = 3 + R() * 4;
  const pts = [];
  // start and finish a little past the edge so neighbouring tiles overlap seamlessly
  pts.push([a[0] - na[0] * 6, a[1] - na[1] * 6]);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, [x, y] = bez(t), [x2, y2] = bez(Math.min(1, t + 0.01)), [x1, y1] = bez(Math.max(0, t - 0.01));
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, w = Math.sin(Math.PI * t) * Math.sin(t * 9 + ph) * amp;
    pts.push([+(x - (dy / len) * w).toFixed(1), +(y + (dx / len) * w).toFixed(1)]);
  }
  pts.push([b[0] - nb[0] * 6, b[1] - nb[1] * 6]);
  const d = 'M' + pts.map((p) => p.join(',')).join(' L');
  let s = `<path d="${d}" stroke="#6f7f45" stroke-width="30" fill="none" stroke-linejoin="round"/><path d="${d}" stroke="#4f9fb0" stroke-width="22" fill="none" stroke-linejoin="round"/><path d="${d}" stroke="#86c6d2" stroke-width="7" fill="none" stroke-dasharray="14 18" stroke-linecap="round" opacity=".8"/>`;
  const [bx, by] = pts[13], [px, py] = pts[12], [qx, qy] = pts[14];
  const ang = (Math.atan2(qy - py, qx - px) * 180) / Math.PI;
  if (feat === 'bridge') s += `<g transform="rotate(${ang.toFixed(1)} ${bx} ${by})"><rect x="${bx - 9 + 3}" y="${by - 26 + 3}" width="18" height="52" fill="rgba(0,0,0,.3)"/><rect x="${bx - 9}" y="${by - 26}" width="18" height="52" fill="#a6a39b" stroke="#6b6861" stroke-width="2"/><line x1="${bx - 9}" y1="${by - 26}" x2="${bx - 9}" y2="${by + 26}" stroke="#7d7a72" stroke-width="3"/><line x1="${bx + 9}" y1="${by - 26}" x2="${bx + 9}" y2="${by + 26}" stroke="#7d7a72" stroke-width="3"/></g>`;
  if (feat === 'footbridge') { s += `<g transform="rotate(${(ang + 8).toFixed(1)} ${bx} ${by})">`; for (let i = -3; i <= 3; i++) s += `<rect x="${bx - 7}" y="${by + i * 7 - 3}" width="14" height="5" fill="#8a6a3d" stroke="#5e4524"/>`; s += '</g>'; }
  return s;
}

const WATER = new Set(['river', 'bridge', 'footbridge']);
// Where each river tile's stream meets the neighbouring river tiles, in the tile's own unrotated
// coordinates. pos holds each tile's top left corner on the unrotated board. A river that ends at
// a tile carries straight on through it to the far side.
export function riverEnds(tiles, pos, W, H) {
  const out = {};
  const wet = tiles.filter((t) => WATER.has(t.feat));
  for (const t of wet) {
    const p = pos[t.id], ends = [];
    for (const u of wet) {
      if (u === t) continue;
      const q = pos[u.id], dx = q.x - p.x, dy = q.y - p.y;
      if (Math.abs(dx) === W && Math.abs(dy) < H) ends.push([dx > 0 ? W : 0, (Math.max(0, dy) + Math.min(H, dy + H)) / 2]);
      else if (Math.abs(dy) === H && Math.abs(dx) < W) ends.push([(Math.max(0, dx) + Math.min(W, dx + W)) / 2, dy > 0 ? H : 0]);
    }
    if (ends.length === 1) ends.push([W - ends[0][0], H - ends[0][1]]);
    if (ends.length) out[t.id] = ends;
  }
  return out;
}

function building(x, y, w, h, rot) {
  return `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})"><rect x="${x + 3}" y="${y + 4}" width="${w}" height="${h}" fill="rgba(0,0,0,.3)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#80858c" stroke="#4d5157"/><line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" stroke="#5c6066" stroke-width="2"/><rect x="${x}" y="${y}" width="${w}" height="${h / 2}" fill="#9aa0a7" opacity=".6"/></g>`;
}

export function tileArt(t, W, H, ends) {
  const R = rng(t.id);
  const cid = 'tc' + t.id;
  let s = `<clipPath id="${cid}"><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="6"/></clipPath><g clip-path="url(#${cid})">`;
  const cover = t.cover;
  const base = { 0: '#d6bf74', 1: '#b3c06e', 2: '#94ad5c', 3: '#5d7d3c', hill: '#b6a56f' }[cover];
  s += `<rect x="0" y="0" width="${W}" height="${H}" fill="${base}"/>`;
  // split into two or three fields
  const mx = W * (0.35 + R() * 0.3), my = H * (0.35 + R() * 0.3);
  const f1 = [[0, 0], [mx + (R() - 0.5) * 20, 0], [mx, my], [0, my + (R() - 0.5) * 20]];
  const f2 = [[mx + (R() - 0.5) * 20, 0], [W, 0], [W, H], [mx, H], [mx, my]];
  const f3 = [[0, my + (R() - 0.5) * 20], [mx, my], [mx, H], [0, H]];
  const shades = { 0: ['#cfb35f', '#e0cb85', '#c7aa55'], 1: ['#a4b660', '#bccb7c', '#9caf58'], 2: ['#8aa553', '#a2b968', '#c9b56a'], 3: ['#5d7d3c', '#5d7d3c', '#5d7d3c'], hill: ['#a8975f', '#c1b07a', '#9f8d57'] }[cover];
  [f1, f2, f3].forEach((f, i) => {
    s += `<polygon points="${f.map((p) => p.join(',')).join(' ')}" fill="${shades[i]}"/>`;
    if (cover === 0 || (cover === 2 && i === 2) || (cover === 1 && i === 1)) s += rows(`${cid}r${i}`, f, R() * 180, 'rgba(120,90,30,.25)');
  });
  if (cover === 'hill') {
    for (let i = 0; i < 5; i++) s += `<ellipse cx="${W * 0.55}" cy="${H * 0.5}" rx="${18 + i * 16}" ry="${13 + i * 12}" fill="none" stroke="rgba(90,70,30,.35)" stroke-width="1.5"/>`;
  }
  // hedgerows along field boundaries
  if (cover === 1 || cover === 2) {
    s += hedge(mx, 0, mx, my, R) + hedge(0, my, mx, my, R);
    if (cover === 2) s += hedge(mx, my, mx, H, R) + hedge(6, 6, W - 6, 6, R) + hedge(6, H - 6, W - 6, H - 6, R);
  }
  if (cover >= 2 && cover !== 3) for (let i = 0; i < 3; i++) s += tree(15 + R() * (W - 30), 15 + R() * (H - 30), 7 + R() * 5);
  if (cover === 3) for (let i = 0; i < 26; i++) s += tree(R() * W, R() * H, 9 + R() * 8, R() < 0.5 ? '#3a5426' : '#47652f', '#6b8f45');
  if (cover === 1) for (let i = 0; i < 2; i++) s += tree(15 + R() * (W - 30), 15 + R() * (H - 30), 5 + R() * 4);
  const feat = t.feat || (t.bld ? 'bld' : null);
  if (feat === 'river' || feat === 'bridge' || feat === 'footbridge') s += river(W, H, R, feat, ends);
  if (feat === 'village') {
    // a lane with small houses on both sides
    s += `<path d="M${W * 0.48} 0 Q${W * 0.56} ${H * 0.5} ${W * 0.46} ${H}" stroke="#c9b48a" stroke-width="12" fill="none" opacity=".85"/>`;
    for (let i = 0; i < 6; i++) {
      const left = i % 2 === 0, row = Math.floor(i / 2);
      s += building(left ? W * 0.14 + R() * 10 : W * 0.6 + R() * 10, H * 0.12 + row * H * 0.29 + R() * 6, 22 + R() * 8, 15 + R() * 5, R() * 20 - 10);
    }
  } else if (feat === 'church') {
    const cx = W * 0.48, cy = H * 0.46;
    s += `<g transform="rotate(${-30 + R() * 10} ${cx} ${cy})"><rect x="${cx - 46 + 3}" y="${cy - 11 + 4}" width="92" height="22" fill="rgba(0,0,0,.3)"/><rect x="${cx - 12 + 3}" y="${cy - 36 + 4}" width="24" height="70" fill="rgba(0,0,0,.3)"/>
      <rect x="${cx - 46}" y="${cy - 11}" width="92" height="22" fill="#7d838b" stroke="#4d5157"/><rect x="${cx - 12}" y="${cy - 36}" width="24" height="70" fill="#8a9098" stroke="#4d5157"/>
      <line x1="${cx - 46}" y1="${cy}" x2="${cx + 46}" y2="${cy}" stroke="#5c6066" stroke-width="2"/><line x1="${cx}" y1="${cy - 36}" x2="${cx}" y2="${cy + 34}" stroke="#5c6066" stroke-width="2"/>
      <rect x="${cx + 40}" y="${cy - 9}" width="14" height="18" fill="#6c7279" stroke="#4d5157"/></g>`;
    for (let i = 0; i < 4; i++) s += `<rect x="${W * 0.66 + (i % 2) * 14}" y="${H * 0.62 + Math.floor(i / 2) * 12}" width="9" height="6" fill="#9aa0a7" opacity=".7"/>`;
  } else if (feat === 'haystacks') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, x = W * 0.5 + Math.cos(a) * 38, y = H * 0.5 + Math.sin(a) * 34;
      s += `<circle cx="${x + 2}" cy="${y + 3}" r="9" fill="rgba(60,40,10,.3)"/><circle cx="${x}" cy="${y}" r="9" fill="#d8b24c" stroke="#a7832e" stroke-width="1.5"/>`;
    }
  } else if (feat === 'bld') {
    s += building(W * 0.2 + R() * 20, H * 0.18 + R() * 20, 44, 26, R() * 30 - 15) + (R() < 0.6 ? building(W * 0.55, H * 0.5, 26, 20, R() * 30 - 15) : '');
  }
  s += `</g>`;
  return s;
}

// ------------------------------------------------------------------ icons (centred on 0,0, about 40 units wide)
export function icon(type, color = INK) {
  const c = color;
  switch (type) {
    case 'Rifleman':
      return `<g fill="${c}" transform="rotate(-24)"><rect x="-6" y="-3.2" width="30" height="3.4" rx="1.2"/><path d="M-24 -1 h20 l3 -3 h8 v7 h-12 l-6 5 h-11 q-3 0 -3 -3z"/><rect x="2" y="2" width="2.5" height="6" rx="1"/><path d="M24 -2.5 l7 1 l-7 1z"/></g>`;
    case 'Scout':
      return `<g fill="${c}"><rect x="-17" y="-10" width="13" height="20" rx="5"/><rect x="4" y="-10" width="13" height="20" rx="5"/><rect x="-5" y="-6" width="10" height="7" rx="2"/><circle cx="-10.5" cy="8" r="5" fill="#fff" opacity=".35"/><circle cx="10.5" cy="8" r="5" fill="#fff" opacity=".35"/></g>`;
    case 'MachineGunner':
      return `<g fill="${c}"><rect x="-22" y="-6" width="40" height="5" rx="1.5"/><rect x="-6" y="-11" width="14" height="10" rx="2"/><rect x="-24" y="-8" width="8" height="9" rx="2"/><rect x="2" y="-1" width="6" height="10" rx="1"/><path d="M12 -2 l-6 16 h2.5 l5.5 -13z M14 -2 l6 16 h-2.5 l-5.5 -13z"/></g>`;
    case 'Mortar':
      return `<g fill="${c}"><rect x="-4" y="-22" width="8" height="34" rx="3" transform="rotate(20)"/><ellipse cx="-4" cy="14" rx="14" ry="4"/><path d="M2 -2 l10 16 h-3 l-9 -13z"/></g>`;
    case 'Sniper':
      return `<g fill="none" stroke="${c}" stroke-width="3"><circle r="15"/><circle r="5"/><path d="M0 -21v10M0 11v10M-21 0h10M11 0h10"/></g><circle r="1.8" fill="${c}"/>`;
    case 'PlatoonSergeant':
      return `<g fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"><path d="M-16 -14 l16 -9 l16 9"/><path d="M-16 -4 l16 -9 l16 9"/><path d="M-16 6 l16 -9 l16 9"/><path d="M-16 12 q16 10 32 0"/></g>`;
    case 'PlatoonGuide':
      return `<g><circle r="19" fill="none" stroke="${c}" stroke-width="3"/><path d="M0 -16 l5 16 l-5 16 l-5 -16z" fill="${c}"/><path d="M0 -16 l5 16 h-10z" fill="#b23a2e"/><circle r="2.5" fill="#fff"/></g>`;
    case 'SquadLeader':
      return `<g fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"><path d="M-16 -8 l16 -9 l16 9"/><path d="M-16 2 l16 -9 l16 9"/></g><g fill="${c}"><circle cx="0" cy="13" r="5"/><rect x="3" y="11" width="12" height="4" rx="2"/></g>`;
    case 'FogOfWar':
      return `<g fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" opacity=".7"><path d="M-22 -6 q8 -8 16 0 t16 0 t14 0"/><path d="M-18 4 q8 -8 16 0 t16 0 t12 0"/><path d="M-22 14 q8 -8 16 0 t16 0 t14 0"/></g>`;
    default:
      return '';
  }
}

function insignia(side, x, y, r) {
  if (side === 'US') return `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#fff" stroke="${SIDE_INK.US}" stroke-width="1.5"/><path d="${star(r * 0.75)}" fill="${SIDE_INK.US}"/></g>`;
  const a = r * 0.7, b = r * 0.22;
  return `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${SIDE_INK.DE}"/><path d="M${-a} ${-b}h${a - b}v${-(a - b)}h${2 * b}v${a - b}h${a - b}v${2 * b}h${-(a - b)}v${a - b}h${-2 * b}v${-(a - b)}h${-(a - b)}z" fill="#fff"/></g>`;
}
function star(r) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.42 : r, a = -Math.PI / 2 + (i * Math.PI) / 5;
    d += (i ? 'L' : 'M') + (Math.cos(a) * rr).toFixed(2) + ' ' + (Math.sin(a) * rr).toFixed(2);
  }
  return d + 'Z';
}

// Card illustration: a watercolour wash in the squad colour with the unit emblem in ink.
export function cardArt(card) {
  const R = rng(card.type + (card.squad || '') + card.side);
  const wash = card.type === 'FogOfWar' ? '#c9c9bf' : card.squad ? SQUAD_WASH[card.squad] : CARD_TYPES[card.type].command ? '#d7b36a' : '#b9a77d';
  let blobs = '';
  for (let i = 0; i < 6; i++) blobs += `<ellipse cx="${30 + R() * 40}" cy="${22 + R() * 26}" rx="${14 + R() * 18}" ry="${9 + R() * 12}" fill="${wash}" opacity="${0.18 + R() * 0.25}"/>`;
  return `<svg viewBox="0 0 100 70" class="art" aria-hidden="true">${blobs}<g transform="translate(50 37) scale(1.25)">${icon(card.type, card.type === 'FogOfWar' ? '#6f6f66' : INK)}</g>${card.type === 'FogOfWar' ? '' : insignia(card.side, 89, 10, 7)}</svg>`;
}

const NUM = (n) => `<span class="num">${n}</span>`;
export function actionGrid(card) {
  const acts = CARD_TYPES[card.type].actions;
  if (!acts.length) return '<div class="acts none">No actions</div>';
  return `<div class="acts g${acts.length}">${acts.map((a) => `<span>${ACTION_NAME[a.k]}${a.x ? ' ' + NUM(a.x) : ''}${a.squad && card.squad ? ' ' + `<b class="sqi sq${card.squad}">${card.squad}</b>` : ''}</span>`).join('')}</div>`;
}

export function cardFace(card, cls = '') {
  const t = CARD_TYPES[card.type];
  return `<div class="card ${card.side} ${card.type === 'FogOfWar' ? 'fog' : ''} ${cls}" data-card="${card.id}">
    <div class="init">${t.init}</div>${card.squad ? `<div class="sq sq${card.squad}">${card.squad}</div>` : ''}
    ${cardArt(card)}
    <div class="t">${t.name}</div>${actionGrid(card)}</div>`;
}

// ------------------------------------------------------------------ unit token
const TOKEN_NAME = { Rifleman: 'RIFLEMEN', Scout: 'SCOUTS', MachineGunner: 'GUNNERS', Mortar: 'MORTAR', Sniper: 'SNIPERS' };
export function token(u, r) {
  const ink = SIDE_INK[u.side];
  const face = u.suppressed ? '#a9a99f' : u.side === 'US' ? '#f3eedf' : '#e2eef0';
  const k = r / 30;
  return `<circle class="ring" r="${r}" fill="${face}" stroke="${ink}" stroke-width="${3.5 * k}"/>
    <g transform="translate(0 ${-7 * k}) scale(${0.6 * k})">${icon(u.type, u.suppressed ? '#55554f' : ink)}</g>
    <rect x="${-r + 3 * k}" y="${6 * k}" width="${2 * r - 6 * k}" height="${11 * k}" rx="${2 * k}" fill="${ink}"/>
    <text y="${14.6 * k}" font-size="${8.2 * k}" text-anchor="middle" fill="#fff" font-family="Oswald" letter-spacing=".3">${TOKEN_NAME[u.type]}</text>
    <g transform="translate(${-13 * k} ${23 * k})"><path d="M-6 -6 h12 v5 q0 6 -6 8 q-6 -2 -6 -8z" transform="scale(${k})" fill="${INK}"/><text y="${3 * k}" font-size="${8 * k}" text-anchor="middle" fill="#fff" font-family="Oswald">${UNIT_DEFENCE[u.type]}</text></g>
    ${u.squad ? `<g transform="translate(${13 * k} ${23 * k})"><circle r="${6.5 * k}" fill="#fff" stroke="${SQUAD_WASH[u.squad]}" stroke-width="${2 * k}"/><text y="${3 * k}" font-size="${8.5 * k}" text-anchor="middle" fill="${SQUAD_WASH[u.squad]}" font-family="Oswald">${u.squad}</text></g>` : ''}
    ${u.suppressed ? `<text y="${-r - 4 * k}" font-size="${9 * k}" text-anchor="middle" fill="#b23a2e" font-family="Oswald">SUPPRESSED</text>` : ''}`;
}

// ------------------------------------------------------------------ dice
// A 0 on the ten-sided die is read as 10.
export function die(value, cls = '') {
  return `<svg viewBox="-30 -32 60 64" class="die ${cls}"><path d="M0 -28 L26 -6 L16 26 L-16 26 L-26 -6Z" class="die-body"/><path d="M0 -28 L0 -18 M-26 -6 L-17 -2 M26 -6 L17 -2 M-16 26 L-11 17 M16 26 L11 17" class="die-edge"/><path d="M0 -18 L17 -2 L11 17 L-11 17 L-17 -2Z" class="die-face"/><text y="9" text-anchor="middle" class="die-num${value === 0 || value === 10 ? ' ten' : ''}">${value === 0 ? 10 : value}</text></svg>`;
}
