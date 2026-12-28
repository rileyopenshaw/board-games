// Original artwork drawn as SVG: map tiles, card illustrations, unit tokens, dice.
import { CARD_TYPES, ACTION_NAME, UNIT_DEFENCE, SCENARIOS } from './engine.js';

export const SIDE_INK = { US: '#2f5486', DE: '#8e2f2a' };
// The two emblems, drawn in a 120 unit box centred on 0 so they scale from a card corner to the
// end screen medal. US: the star and bars (below). Germany: the Iron Cross.
const PAPER = '#e9e4d2';
let embId = 0;
// The cross pattée (Iron Cross): black, flaring arms with curved sides, a white outline and a thin
// black edge outside that.
function crossPath() {
  // Measured from the classic Iron Cross: arms 50 long whose ends are about 40% of the full width,
  // narrowing to under 20% where they meet, their sides bowing gently inward.
  const e = 50, f = 19.5, c = 9;
  const p = (x, y) => `${x.toFixed(2)},${y.toFixed(2)}`;
  // One side of an arm from the inner corner out to the end (v: an up or down arm), and back.
  const m1 = c + (f - c) * 0.18, m2 = c + (f - c) * 0.55; // a gentle inward bow
  const out = (sx, sy, v) => (v ? `C${p(sx * m1, sy * e * 0.42)} ${p(sx * m2, sy * e * 0.8)} ${p(sx * f, sy * e)}` : `C${p(sx * e * 0.42, sy * m1)} ${p(sx * e * 0.8, sy * m2)} ${p(sx * e, sy * f)}`);
  const back = (sx, sy, v) => (v ? `C${p(sx * m2, sy * e * 0.8)} ${p(sx * m1, sy * e * 0.42)} ${p(sx * c, sy * c)}` : `C${p(sx * e * 0.8, sy * m2)} ${p(sx * e * 0.42, sy * m1)} ${p(sx * c, sy * c)}`);
  return `M${p(-c, -c)} ${out(-1, -1, 1)} L${p(f, -e)} ${back(1, -1, 1)} ${out(1, -1, 0)} L${p(e, f)} ${back(1, 1, 0)} `
    + `${out(1, 1, 1)} L${p(-f, e)} ${back(-1, 1, 1)} ${out(-1, 1, 0)} L${p(-e, -f)} ${back(-1, -1, 0)} Z`;
}
// The outline is drawn as strokes so it keeps an even width all round: a black edge, a cream band,
// then the black cross itself.
function ironCross() {
  const d = crossPath();
  return `<path d="${d}" fill="#141414" stroke="#141414" stroke-width="10.5" stroke-linejoin="miter" stroke-miterlimit="10"/>`
    + `<path d="${d}" fill="#141414" stroke="#ecebe4" stroke-width="5.6" stroke-linejoin="miter" stroke-miterlimit="10"/>`
    + `<path d="${d}" fill="#141414" stroke="#a9a8a0" stroke-width="2.2" stroke-linejoin="miter" stroke-miterlimit="10"/>`
    + `<path d="${d}" fill="#141414"/>`
    + `<path d="${d}" fill="none" stroke="#3a3a3a" stroke-width=".8" transform="scale(.9)"/>`;
}
// The US national insignia of 1943 to 1945, the star and bars: a white star whose points touch a
// blue disc, white bars either side, the whole outlined in insignia blue. Proportions follow the
// regulation drawing (disc radius R, bars 1R long and R/2 tall, their top edge level with the star's
// upper arms, a blue border of R/8), with a red stripe through the middle of each bar. Below 40
// units only the disc and star are drawn.
const INSIGNIA_BLUE = '#1b2c4e';
function starAndBars(R, bars = true) {
  const o = R / 8, top = -0.309 * R, h = R / 2;
  const star = `<path d="${STAR_PATH}" transform="scale(${(R / 52).toFixed(4)}) translate(0 2.5)" fill="#f6f3ea"/>`;
  if (!bars) return `<circle r="${R + o}" fill="#f6f3ea"/><circle r="${R}" fill="${INSIGNIA_BLUE}"/>${star}`;
  return `<rect x="${-2 * R - o}" y="${top - o}" width="${4 * R + 2 * o}" height="${h + 2 * o}" fill="${INSIGNIA_BLUE}"/>
    <circle r="${R + o}" fill="${INSIGNIA_BLUE}"/>
    <rect x="${-2 * R}" y="${top}" width="${4 * R}" height="${h}" fill="#f6f3ea"/>
    <rect x="${-2 * R}" y="${top + h / 3}" width="${4 * R}" height="${h / 3}" fill="#b5262b"/>
    <rect x="${-2 * R}" y="${top + h - R / 22}" width="${4 * R}" height="${R / 22}" fill="#000" opacity=".18"/>
    <circle r="${R}" fill="${INSIGNIA_BLUE}"/><circle r="${R - R / 14}" fill="none" stroke="#3a5488" stroke-width="${R / 26}" opacity=".9"/>${star}`;
}
const STAR_PATH = 'M0,-52 L12.2,-16.8 L49.5,-16.1 L19.8,6.4 L30.6,42 L0,20.8 L-30.6,42 L-19.8,6.4 L-49.5,-16.1 L-12.2,-16.8 Z';
// emblem(side, size): the emblem alone, size units across.
export function emblem(side, size) {
  const k = size / 120;
  if (side === 'US') return size < 40 ? `<g transform="scale(${k * 2})">${starAndBars(26, false)}</g>` : `<g transform="scale(${k})">${starAndBars(26)}</g>`;
  return `<g transform="scale(${k})">${ironCross()}</g>`;
}
// The marking on a disc of the side's colour, r units in radius.
export function emblemDisc(side, r) {
  return `<circle r="${r}" fill="${SIDE_INK[side]}"/>${emblem(side, r * (side === 'US' ? 1.75 : 1.5))}`;
}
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

// ------------------------------------------------------------------ terrain (see terrain.js)
export { tileArt, riverEnds, setHillStyle } from './terrain.js';

// ------------------------------------------------------------------ icons (centred on 0,0, about 40 units wide)
export function icon(type, color = INK) {
  const c = color;
  switch (type) {
    case 'Rifleman':
      return `<g fill="${c}" transform="rotate(-24)"><rect x="-6" y="-3.2" width="30" height="3.4" rx="1.2"/><path d="M-24 -1 h20 l3 -3 h8 v7 h-12 l-6 5 h-11 q-3 0 -3 -3z"/><rect x="2" y="2" width="2.5" height="6" rx="1"/><path d="M24 -2.5 l7 1 l-7 1z"/></g>`;
    case 'Scout':
      return `<g fill="${c}"><rect x="-17" y="-10" width="13" height="20" rx="5"/><rect x="4" y="-10" width="13" height="20" rx="5"/><rect x="-5" y="-6" width="10" height="7" rx="2"/><circle cx="-10.5" cy="8" r="5" fill="#fff" opacity=".35"/><circle cx="10.5" cy="8" r="5" fill="#fff" opacity=".35"/></g>`;
    case 'MachineGunner':
      return `<g fill="${c}" transform="translate(-1 -1)">
<path d="M-29 -4.8 L-13 -6.2 V0.6 L-20 1.2 L-29 4.2Z"/>
<rect x="-14" y="-7" width="15" height="8" rx="1"/>
<rect x="-12" y="-10" width="11" height="3.6" rx="1.2"/>
<path d="M-9.5 1 L-11.8 9.5 H-7.6 L-6 1Z"/>
<rect x="0.5" y="-6.4" width="19" height="6.6" rx="1"/>
<rect x="19" y="-5.2" width="6.5" height="4.2" rx=".6"/>
<rect x="25" y="-4.1" width="4" height="2" rx=".5"/>
<rect x="21.5" y="-8.6" width="1.6" height="3.5"/>
<path d="M15.5 0 L10 13 H12.2 L17 0.6Z M16.5 0 L22.5 13 H20.3 L15.4 0.6Z"/>
</g>
<g fill="#fff" opacity=".55" transform="translate(-1 -1)">${[3,6.5,10,13.5,17].map(x=>`<rect x="${x}" y="-4.6" width="2.2" height="1.4" rx=".7"/><rect x="${x}" y="-2" width="2.2" height="1.4" rx=".7"/>`).join('')}</g>
<path d="M-12.5 1.6 Q-15 9 -9 13.5 Q-4 16.5 1 14.5" fill="none" stroke="${c}" stroke-width="3.4" stroke-dasharray="1.6 1.1" transform="translate(-1 -1)"/>`;
    case 'Mortar':
      return `<g fill="${c}"><rect x="-4" y="-22" width="8" height="34" rx="3" transform="rotate(20)"/><ellipse cx="-4" cy="14" rx="14" ry="4"/><path d="M2 -2 l10 16 h-3 l-9 -13z"/></g>`;
    case 'Sniper':
      return `<g fill="${c}" transform="rotate(-12) translate(-2 2)">
<path d="M-28.5 -6.2 L-6 -3.8 V2 L-10 2 L-12.2 5.6 L-14.8 5 L-14.2 2.6 L-28.5 6Z"/>
<path d="M-6 -3.8 H13 L15 -2 V0.9 H-6Z"/>
<rect x="13" y="-2.7" width="18" height="2.3" rx=".8"/>
<rect x="29.5" y="-3.4" width="3.2" height="3.6" rx=".8"/>
<rect x="-5" y="-11.2" width="17" height="4.2" rx="1.8"/>
<path d="M12 -11.4 L16 -12.4 V-5.8 L12 -6.8Z"/>
<path d="M-5 -11.2 L-7.6 -11.8 V-6.4 L-5 -7Z"/>
<rect x="1.8" y="-14" width="3.4" height="3.4" rx=".6"/>
<rect x="-2.6" y="-7.4" width="2.6" height="3.8"/><rect x="8" y="-7.4" width="2.6" height="3.8"/>
<path d="M-1.5 -2.5 L-5 3.6 L-3.4 4.4 L0.6 -1.8Z"/><circle cx="-4.6" cy="4.6" r="1.9"/>
</g><path d="M-9 2 q1.2 4.6 5.6 2.2" fill="none" stroke="${c}" stroke-width="1.4" transform="rotate(-12) translate(-2 2)"/>`;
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
  return `<g transform="translate(${x} ${y})">${emblemDisc(side, r)}</g>`;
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

// Every soldier card carries the name of the man on it, like the printed cards. These names are made
// up for this site; each card in a deck gets its own, and keeps it for the whole battle.
const SURNAMES = {
  US: ['Kennedy', 'Gallagher', 'Collins', 'Bianchi', 'Kaminski', 'Larson', 'Goldberg', 'Morgan', 'Cooper', 'Stewart', 'Parker', 'Bell', 'Anderson', 'Lewis', 'Olson', 'Nelson', 'Ryan', 'Doyle', 'Mitchell', 'Johansen', 'Campbell', 'Cohen', 'O\'Brien', 'Hall', 'Esposito', 'Thompson', 'Miller', 'Carter', 'Davis', 'Baker', 'Martin', 'Allen', 'Hughes', 'Kowalski', 'Walker', 'Wisniewski', 'Lombardi', 'Romano', 'White', 'Reilly', 'Young', 'Murphy', 'Mancini', 'Turner', 'Clark', 'Sullivan', 'Smith', 'Wilson', 'Moore', 'Peterson', 'Russo', 'Kelly', 'Brown', 'Novak', 'Schultz', 'Taylor', 'Jackson', 'Harris', 'Johnson'],
  DE: ['Schmitt', 'Schäfer', 'Bauer', 'Roth', 'Beck', 'Lorenz', 'Baumann', 'Sommer', 'Graf', 'Ziegler', 'Kuhn', 'Pohl', 'Jung', 'Köhler', 'Weber', 'Meyer', 'Keller', 'Peters', 'Braun', 'Hahn', 'Winkler', 'Hofmann', 'Koch', 'Kaiser', 'Hartmann', 'Lang', 'Herrmann', 'Berger', 'Möller', 'Friedrich', 'Günther', 'Lehmann', 'Schneider', 'Fischer', 'Schulz', 'Vogel', 'Klein', 'Werner', 'König', 'Huber', 'Neumann', 'Richter', 'Becker', 'Krause', 'Fuchs', 'Krüger', 'Müller', 'Walter', 'Lange', 'Zimmermann', 'Wagner', 'Schmidt', 'Schwarz', 'Wolf', 'Frank', 'Hoffmann', 'Schröder', 'Scholz', 'Weiß'],
};
// First names that fit each family name's background (an Italian first name with an Italian surname).
const US_ROOTS = {
  irish: ['Kennedy', 'Gallagher', 'Collins', "O'Brien", 'Murphy', 'Sullivan', 'Kelly', 'Ryan', 'Doyle', 'Reilly', 'Hughes'],
  italian: ['Bianchi', 'Russo', 'Esposito', 'Romano', 'Mancini', 'Lombardi'],
  polish: ['Kaminski', 'Kowalski', 'Novak', 'Wisniewski'],
  scandinavian: ['Larson', 'Olson', 'Anderson', 'Peterson', 'Johansen', 'Nelson'],
  german: ['Schultz'],
  jewish: ['Cohen', 'Goldberg'],
};
// Every US first name belongs to one background only, so no name can turn up twice in a deck.
const US_FIRST = {
  irish: ['Patrick', 'Francis', 'Thomas', 'Michael', 'John', 'Daniel', 'Kevin', 'Martin', 'Dennis', 'Brendan', 'Cornelius'],
  italian: ['Anthony', 'Salvatore', 'Dominic', 'Vincent', 'Carmine', 'Angelo', 'Louis', 'Sal', 'Rocco', 'Nicholas', 'Pasquale'],
  polish: ['Stanley', 'Casimir', 'Chester', 'Thaddeus', 'Leon', 'Stephen'],
  scandinavian: ['Lars', 'Nils', 'Erik', 'Gunnar', 'Arne', 'Oscar', 'Axel', 'Sven'],
  german: ['Fred', 'Otto', 'Herman', 'Gus', 'Ernest'],
  jewish: ['Irving', 'Morris', 'Sidney', 'Abraham', 'Samuel', 'Harry', 'Sol', 'Benjamin', 'Isadore', 'Nathan', 'Max'],
  other: ['James', 'Robert', 'Harold', 'William', 'Charles', 'George', 'Richard', 'Donald', 'Raymond', 'Ralph', 'Howard', 'Earl', 'Roy', 'Clarence', 'Kenneth', 'Lloyd', 'Eugene', 'Norman', 'Jack', 'Arthur', 'Lawrence', 'Herbert', 'Paul', 'Edward', 'Joseph', 'Frank', 'Walter', 'Henry', 'Carl', 'Elmer', 'Leonard', 'Albert', 'Frederick', 'Wilbur', 'Floyd'],
};
// US cards are numbered from 0 in every scenario, so names are handed out once for cards 0 to 58:
// each card takes the next first name of its background that no earlier card has.
let US_NAMES = null;
function usNames() {
  if (US_NAMES) return US_NAMES;
  const used = new Set();
  US_NAMES = [];
  for (let i = 0; i < SURNAMES.US.length; i++) {
    const last = SURNAMES.US[(i * 7 + 3) % SURNAMES.US.length];
    const root = Object.keys(US_ROOTS).find((k) => US_ROOTS[k].includes(last)) || 'other';
    const pickFrom = (list) => { for (let j = 0; j < list.length; j++) { const f = list[(i * 5 + j) % list.length]; if (!used.has(f)) return f; } return null; };
    const first = pickFrom(US_FIRST[root]) || pickFrom(US_FIRST.other) || US_FIRST.other[i % US_FIRST.other.length];
    used.add(first);
    US_NAMES.push(`${first} ${last}`);
  }
  return US_NAMES;
}
const DE_FIRST = ['Bruno', 'Hermann', 'Konrad', 'Wilhelm', 'Georg', 'Ewald', 'Fritz', 'Helmut', 'Rudolf', 'Hans', 'Willi', 'Albert', 'Heinz', 'Ludwig', 'Richard', 'Ernst', 'Dieter', 'Manfred', 'Johann', 'Lothar', 'Kurt', 'Siegfried', 'Max', 'Otto', 'Horst', 'Erich', 'Gerhard', 'Heinrich', 'Reinhold', 'Alfred', 'Paul', 'Herbert', 'Gustav', 'Günter', 'Bernhard', 'Karl', 'Joachim', 'Emil', 'Klaus', 'Josef', 'Rolf', 'Franz', 'Wolfgang', 'Arnold', 'Eduard', 'Friedhelm', 'Hubert', 'Theodor', 'August', 'Anton', 'Erwin', 'Oskar', 'Egon', 'Waldemar', 'Alois', 'Leopold', 'Hugo', 'Adam', 'Matthias'];
// The roster, locked in: every soldier card has its own name, the same in every scenario. Keyed by
// side, card type and squad; the first copy of a card gets the first name, and so on.
const ROSTER = {
  'US-PlatoonSergeant-': ["George Parker"],
  'US-PlatoonGuide-': ["Cornelius Doyle"],
  'US-SquadLeader-A': ["Carmine Esposito"],
  'US-SquadLeader-B': ["Lawrence Allen"],
  'US-SquadLeader-C': ["Frank White"],
  'US-Rifleman-A': ["Dennis Sullivan", "James Brown", "Martin Kennedy", "Howard Morgan", "Erik Olson"],
  'US-Rifleman-B': ["Irving Cohen", "Walter Davis", "Stephen Wisniewski", "Angelo Mancini", "Gunnar Peterson"],
  'US-Rifleman-C': ["Earl Jackson", "Casimir Kaminski", "Herbert Bell", "Henry Mitchell", "Leonard Thompson"],
  'US-Scout-A': ["Kevin Hughes", "Patrick Reilly", "Roy Smith"],
  'US-Scout-B': ["Stanley Novak", "John Gallagher", "Carl Cooper"],
  'US-Scout-C': ["Sven Nelson", "Brendan O'Brien", "Richard Baker"],
  'US-MachineGunner-A': ["Sal Lombardi", "Lloyd Turner", "Louis Russo"],
  'US-MachineGunner-B': ["Elmer Harris", "Arne Larson", "Lars Anderson"],
  'US-MachineGunner-C': ["Oscar Johansen", "Clarence Miller", "Leon Kowalski"],
  'US-Mortar-': ["Paul Young", "Albert Wilson", "Fred Schultz"],
  'US-Sniper-': ["Francis Collins", "Donald Stewart", "Thomas Ryan"],
  'DE-PlatoonSergeant-': ["Kurt Schulz"],
  'DE-PlatoonGuide-': ["Herbert Richter"],
  'DE-SquadLeader-A': ["Wolfgang Lange"],
  'DE-SquadLeader-B': ["Waldemar Hoffmann"],
  'DE-SquadLeader-C': ["Ewald Roth"],
  'DE-Rifleman-A': ["Dieter Kuhn", "Heinrich Peters", "Klaus Hartmann", "Anton Lehmann", "Hermann König"],
  'DE-Rifleman-B': ["Heinz Krüger", "Otto Schwarz", "Bernhard Schmitt", "Friedhelm Sommer", "Hugo Weber"],
  'DE-Rifleman-C': ["Rudolf Hofmann", "Lothar Möller", "Paul Vogel", "Franz Becker", "Egon Zimmermann"],
  'DE-Scout-A': ["Georg Schröder", "Ernst Beck", "Gerhard Pohl"],
  'DE-Scout-B': ["Emil Braun", "August Lang", "Bruno Schneider"],
  'DE-Scout-C': ["Albert Huber", "Max Müller", "Günter Wolf"],
  'DE-MachineGunner-A': ["Eduard Schäfer", "Leopold Graf", "Helmut Meyer"],
  'DE-MachineGunner-B': ["Johann Koch", "Alfred Friedrich", "Rolf Klein"],
  'DE-MachineGunner-C': ["Oskar Krause", "Wilhelm Wagner", "Richard Scholz"],
  'DE-Mortar-': ["Erich Lorenz", "Joachim Jung", "Theodor Hahn"],
  'DE-Sniper-': ["Matthias Herrmann", "Willi Fischer", "Siegfried Neumann"],
};
// Card numbers are handed out per scenario in a fixed order, so the scenario says which copy each card is.
let rosterFor = { sc: null, names: {} };
export function setNameScenario(sc) {
  if (rosterFor.sc === sc) return;
  const names = {}, S = SCENARIOS[sc];
  if (S) {
    let n = 0;
    for (const side of ['US', 'DE']) for (const [key, counts] of Object.entries(S.cards[side])) {
      const [type, squad] = key.split(':');
      const list = ROSTER[`${side}-${type}-${squad || ''}`] || [];
      let copy = 0;
      for (const zone of ['D', 'S']) for (let i = 0; i < (counts[zone] || 0); i++) { const id = `${side}${++n}`; if (list[copy]) names[id] = list[copy]; copy++; }
    }
  }
  rosterFor = { sc, names };
}
export function soldierName(card) {
  if (card?.id && rosterFor.names[card.id]) return rosterFor.names[card.id];
  if (!card?.id || card.type === 'FogOfWar') return '';
  const i = +String(card.id).replace(/\D/g, '');
  if (!Number.isFinite(i)) return '';
  if (card.side === 'US' && i < SURNAMES.US.length) return usNames()[i];
  const last = SURNAMES[card.side][(i * 7 + 3) % SURNAMES[card.side].length];
  const root = card.side === 'US' ? Object.keys(US_ROOTS).find((k) => US_ROOTS[k].includes(last)) || 'other' : null;
  const first = card.side === 'US' ? US_FIRST[root] : DE_FIRST;
  let h = 0;
  for (const ch of last) h = (h * 31 + ch.charCodeAt(0)) % 9973; // the surname mixes in, so a background's names don't repeat
  // German first names: one per card, as many names as cards in the biggest deck, so none repeats.
  if (card.side === 'DE') return `${first[(i * 11 + 5) % first.length]} ${last}`;
  return `${first[(i * 11 + 5 + h) % first.length]} ${last}`;
}

export function cardFace(card, cls = '') {
  const t = CARD_TYPES[card.type];
  const nm = soldierName(card);
  return `<div class="card ${card.side} ${card.type === 'FogOfWar' ? 'fog' : ''} ${cls}" data-card="${card.id}">
    <div class="init">${t.init}</div>${card.squad ? `<div class="sq sq${card.squad}">${card.squad}</div>` : ''}
    <div class="artw">${cardArt(card)}${nm ? `<i class="nm">${nm}</i>` : ''}</div>
    <div class="t">${t.name}</div>${actionGrid(card)}</div>`;
}

// ------------------------------------------------------------------ unit token
const RIM = { US: '#1b2c4e', DE: '#5e1d19' };
const TOKEN_NAME = { Rifleman: 'RIFLEMEN', Scout: 'SCOUTS', MachineGunner: 'GUNNERS', Mortar: 'MORTAR', Sniper: 'SNIPERS' };
export function token(u, r) {
  const sup = u.suppressed;
  const ink = sup ? '#6f6e66' : SIDE_INK[u.side];
  const face = sup ? '#9c9b92' : u.side === 'US' ? '#eef1f7' : '#f6ecea';
  const k = r / 30;
  // A suppressed unit is knocked flat: greyed out, crossed with red hatching and ringed in red.
  // A printed chip: a soft shadow, a dark rim, the side's colour ring and a cream face with a fine
  // inner line.
  const rim = sup ? '#55544d' : RIM[u.side];
  return `${sup ? `<circle r="${r + 4 * k}" fill="none" stroke="#b23a2e" stroke-width="${2.5 * k}" stroke-dasharray="${5 * k} ${3.5 * k}"/>` : ''}<circle r="${r + 0.5 * k}" cy="${2.2 * k}" fill="rgba(0,0,0,.28)"/>
    <circle r="${r + 1.2 * k}" fill="${rim}"/>
    <circle class="ring" r="${r}" fill="${face}" stroke="${ink}" stroke-width="${4.2 * k}"/>
    <circle r="${r - 3.6 * k}" fill="none" stroke="${ink}" stroke-width="${0.7 * k}" opacity=".45"/>
    <g transform="translate(0 ${-7 * k}) scale(${0.6 * k})" opacity="${sup ? 0.55 : 1}">${icon(u.type, sup ? '#45443f' : ink)}</g>
    <rect x="${-r + 3 * k}" y="${6 * k}" width="${2 * r - 6 * k}" height="${11 * k}" rx="${2 * k}" fill="${ink}"/>
    <text y="${14.6 * k}" font-size="${8.2 * k}" text-anchor="middle" fill="#fff" font-family="Oswald" letter-spacing=".3">${TOKEN_NAME[u.type]}</text>
    <g transform="translate(${-13 * k} ${23 * k})"><path d="M-6 -6 h12 v5 q0 6 -6 8 q-6 -2 -6 -8z" transform="scale(${k})" fill="${INK}"/><text y="${3 * k}" font-size="${8 * k}" text-anchor="middle" fill="#fff" font-family="Oswald">${UNIT_DEFENCE[u.type]}</text></g>
    ${u.squad ? `<g transform="translate(${13 * k} ${23 * k})"><circle r="${6.5 * k}" fill="#fff" stroke="${sup ? '#8a8980' : SQUAD_WASH[u.squad]}" stroke-width="${2 * k}"/><text y="${3 * k}" font-size="${8.5 * k}" text-anchor="middle" fill="${sup ? '#6f6e66' : SQUAD_WASH[u.squad]}" font-family="Oswald">${u.squad}</text></g>` : ''}
    ${sup ? `<g stroke="#b23a2e" stroke-width="${2.4 * k}" stroke-linecap="round" opacity=".75"><path d="M${-r * 0.55} ${-r * 0.75}L${r * 0.55} ${r * 0.05}"/><path d="M${r * 0.55} ${-r * 0.75}L${-r * 0.55} ${r * 0.05}"/></g>
    <g transform="translate(0 ${-r - 7 * k})"><rect x="${-25 * k}" y="${-7 * k}" width="${50 * k}" height="${12 * k}" rx="${6 * k}" fill="#b23a2e"/><text y="${2.4 * k}" font-size="${8.4 * k}" text-anchor="middle" fill="#fff" font-family="Oswald" letter-spacing=".4">SUPPRESSED</text></g>` : ''}`;
}

// ------------------------------------------------------------------ dice
// A 0 on the ten-sided die is read as 10.
export function die(value, cls = '') {
  return `<svg viewBox="-30 -32 60 64" class="die ${cls}"><path d="M0 -28 L26 -6 L16 26 L-16 26 L-26 -6Z" class="die-body"/><path d="M0 -28 L0 -18 M-26 -6 L-17 -2 M26 -6 L17 -2 M-16 26 L-11 17 M16 26 L11 17" class="die-edge"/><path d="M0 -18 L17 -2 L11 17 L-11 17 L-17 -2Z" class="die-face"/><text y="9" text-anchor="middle" class="die-num${value === 0 || value === 10 ? ' ten' : ''}">${value === 0 ? 10 : value}</text></svg>`;
}
