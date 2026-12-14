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

function building(x, y, w, h, rot) {
  return `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})"><rect x="${x + 3}" y="${y + 4}" width="${w}" height="${h}" fill="rgba(0,0,0,.3)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#80858c" stroke="#4d5157"/><line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" stroke="#5c6066" stroke-width="2"/><rect x="${x}" y="${y}" width="${w}" height="${h / 2}" fill="#9aa0a7" opacity=".6"/></g>`;
}

export function tileArt(t, W, H) {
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
  if (t.bld) s += building(W * 0.2 + R() * 20, H * 0.18 + R() * 20, 44, 26, R() * 30 - 15) + (R() < 0.6 ? building(W * 0.55, H * 0.5, 26, 20, R() * 30 - 15) : '');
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
