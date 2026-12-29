// Undaunted Normandy rules engine. Pure JS, no dependencies.
// Used by the Supabase Edge Function (authoritative) and by the browser (for hints only).

export const SIDES = ['US', 'DE'];
export const SIDE_NAME = { US: 'US', DE: 'Germany' };
export const other = (s) => (s === 'US' ? 'DE' : 'US');

export const CARD_TYPES = {
  PlatoonSergeant: { name: 'Platoon Sergeant', init: 9, command: true, actions: [{ k: 'bolster', x: 3 }, { k: 'command', x: 2 }] },
  PlatoonGuide: { name: 'Platoon Guide', init: 8, command: true, actions: [{ k: 'bolster', x: 1 }, { k: 'guide', x: 1 }] },
  SquadLeader: { name: 'Squad Leader', init: 7, command: true, squadActions: true, actions: [{ k: 'bolster', x: 2, squad: true }, { k: 'inspire', x: 1, squad: true }] },
  Scout: { name: 'Scout', init: 6, unit: true, actions: [{ k: 'scout', x: 2 }, { k: 'attack', x: 1 }, { k: 'recon' }, { k: 'conceal' }] },
  Rifleman: { name: 'Rifleman', init: 5, unit: true, actions: [{ k: 'move', x: 1 }, { k: 'attack', x: 1 }, { k: 'control' }] },
  Sniper: { name: 'Sniper', init: 4, unit: true, actions: [{ k: 'stalk', x: 1 }, { k: 'attack', x: 3 }] },
  MachineGunner: { name: 'Machine Gunner', init: 3, unit: true, actions: [{ k: 'move', x: 1 }, { k: 'attack', x: 2 }, { k: 'suppress', x: 4 }] },
  Mortar: { name: 'Mortar', init: 2, unit: true, actions: [{ k: 'move', x: 1 }, { k: 'blast', x: 1 }, { k: 'target' }] },
  FogOfWar: { name: 'Fog of War', init: 1, actions: [] },
};

export const UNIT_DEFENCE = { Rifleman: 4, MachineGunner: 4, Scout: 5, Mortar: 4, Sniper: 6 };
export const UNIT_NAME = { Rifleman: 'Riflemen', MachineGunner: 'Machine Gunners', Scout: 'Scouts', Mortar: 'Mortar', Sniper: 'Snipers' };

export const ACTION_NAME = {
  move: 'Move', guide: 'Guide', scout: 'Scout', stalk: 'Stalk', bolster: 'Bolster', command: 'Command',
  conceal: 'Conceal', control: 'Control', inspire: 'Inspire', recon: 'Recon', target: 'Target',
  attack: 'Attack', suppress: 'Suppress', blast: 'Blast', hunker: 'Hunker down',
};

// ------------------------------------------------------------------ tiles
// Every map tile, by its printed id (number + side). cover is the tile's cover bonus ('hill' is 3/1).
// feat drives the artwork and the battle story: bld (farmhouse), village, church, river, bridge, footbridge.
export const TILES = {
  '1A': { cover: 0, feat: 'haystacks' }, '1B': { cover: 1, feat: 'church' },
  '2A': { cover: 'hill' }, '2B': { cover: 2 },
  '3A': { cover: 3 }, '3B': { cover: 0 },
  '4A': { cover: 3 }, '4B': { cover: 0 },
  '5A': { cover: 1, feat: 'bld' }, '5B': { cover: 1, feat: 'village' },
  '6A': { cover: 1, feat: 'bld' }, '6B': { cover: 1, feat: 'village' },
  '7A': { cover: 2 }, '7B': { cover: 1, feat: 'village' },
  '8A': { cover: 2 }, '8B': { cover: 1, feat: 'village' },
  '9A': { cover: 'hill' }, '9B': { cover: 0 },
  '10A': { cover: 1, feat: 'village' }, '10B': { cover: 0 },
  '11A': { cover: 1, feat: 'village' }, '11B': { cover: 0 },
  '12A': { cover: 1, feat: 'village' }, '12B': { cover: 0 },
  '13A': { cover: 0, feat: 'river' }, '13B': { cover: 1, feat: 'bld' },
  '14A': { cover: 0, feat: 'river' }, '14B': { cover: 1, feat: 'bld' },
  '15A': { cover: 0, feat: 'river' }, '15B': { cover: 2 },
  '16A': { cover: 'hill' }, '16B': { cover: 2 },
  '17A': { cover: 0, feat: 'footbridge' }, '17B': { cover: 3 },
  '18A': { cover: 0, feat: 'bridge' }, '18B': { cover: 3 },
};

// Starting cards, written the way the scenario book's tables read: PS:D = Platoon Sergeant in the
// deck, RA:D1S4 = one Rifleman A in the deck and four in the supply.
const CARD_CODES = { PS: 'PlatoonSergeant', PG: 'PlatoonGuide', SL: 'SquadLeader', R: 'Rifleman', Sc: 'Scout', MG: 'MachineGunner', Mo: 'Mortar', Sn: 'Sniper', F: 'FogOfWar' };
function cards(str) {
  const out = {};
  for (const part of str.trim().split(/\s+/)) {
    const [code, counts] = part.split(':');
    const m = code.match(/^(PS|PG|SL|R|Sc|MG|Mo|Sn|F)([ABC]?)$/);
    const key = CARD_CODES[m[1]] + (m[2] ? ':' + m[2] : '');
    const c = {};
    for (const [, z, n] of counts.matchAll(/([DS])(\d*)/g)) c[z] = n ? Number(n) : 1;
    out[key] = c;
  }
  return out;
}
// Map tiles as 'id col row [objective points]'. On a vertical map, col is the column and row counts
// half tiles downwards; on a horizontal map (orient 'h'), col is the row of tiles from the top and
// row counts half tiles to the right.
function tiles(str) {
  return str.trim().split(/\s*;\s*/).map((t) => {
    const [id, col, row, obj] = t.split(/\s+/);
    const d = TILES[id];
    return { id, col: Number(col), row: Number(row), cover: d.cover, obj: Number(obj || 0), feat: d.feat || null, bld: ['bld', 'village', 'church'].includes(d.feat) ? 1 : 0 };
  });
}
// Control markers: 'US scouted 2B 17B' style lists.
function markers(list) {
  const out = [];
  for (const [side, state, ids] of list) for (const tile of ids.split(/\s+/)) out.push({ tile, side, state });
  return out;
}
// Starting units: 'US RA SA @13B; DE MGA RA @14A'
const UNIT_CODES = { R: 'Rifleman', Sc: 'Scout', MG: 'MachineGunner', Mo: 'Mortar', Sn: 'Sniper' };
function units(str) {
  const out = [];
  for (const grp of str.trim().split(/\s*;\s*/)) {
    const [, side, list, tile] = grp.match(/^(US|DE)\s+(.+?)\s*@(\w+)$/);
    for (const u of list.split(/\s+/)) {
      const m = u.match(/^(R|Sc|MG|Mo|Sn)([ABC]?)$/);
      out.push({ side, type: UNIT_CODES[m[1]], squad: m[2] || undefined, tile });
    }
  }
  return out;
}
// Spawn markers: all units, certain squads, or certain unit types.
const all = (side, tile) => ({ side, tile, filter: 'all' });
const squads = (side, tile, sq) => ({ side, tile, squads: sq.split('') });
const types = (side, tile, ...ts) => ({ side, tile, types: ts });
const control = (n) => ({ type: 'control', points: n });
const pin = { type: 'pin' };

const FULL = 'PS:D PG:S SLA:D SLB:D SLC:S RA:D1S4 RB:D1S4 RC:S5 ScA:D1S2 ScB:D1S2 ScC:S3 MGA:S3 MGB:S3 MGC:S3 Mo:S3 Sn:S3 F:D2S8';

export const SCENARIOS = {
  1: {
    name: 'La Raye', initiative: 'US', objectives: { US: control(5), DE: control(5) },
    tiles: tiles('2B 0 2 1; 16B 0 4 1; 6A 0 6 2; 17B 1 1; 13B 1 3 2; 3B 1 5; 7A 2 0 1; 12B 2 2; 8A 2 4; 4B 3 1; 5B 3 3 3; 11B 3 5'),
    control: markers([['US', 'scouted', '2B 17B'], ['DE', 'scouted', '8A'], ['DE', 'controlled', '5B']]),
    spawns: [all('US', '17B'), all('DE', '5B')],
    units: units('US RA RB ScA ScB @17B; DE RA RB ScA ScB @5B'),
    cards: { US: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 F:D2S8'), DE: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 F:D2S8') },
  },
  2: {
    name: 'Montmartin-en-Graignes', initiative: 'US', objectives: { US: control(1), DE: pin },
    tiles: tiles('7A 0 3; 3B 0 5; 6B 0 7 1; 15B 1 0; 10B 1 2; 2B 1 4; 12B 1 6; 5B 1 8 1; 4A 2 1; 16B 2 3; 11B 2 5; 18B 2 7; 9B 3 2; 8A 3 4; 1B 3 6 1'),
    control: markers([['US', 'scouted', '15B 10B 4A 9B'], ['DE', 'scouted', '18B']]),
    spawns: [squads('US', '15B', 'A'), squads('US', '4A', 'B'), all('DE', '18B')],
    units: units('US RA ScA @15B; US RB ScB @4A; DE MGA RA ScA @18B'),
    cards: { US: cards('PS:D SLA:D SLB:D RA:D2S3 RB:D2S3 ScA:D1S2 ScB:D1S2 F:D2S8'), DE: cards('PS:D SLA:D RA:D2S3 ScA:D1S2 MGA:D1S2 F:D3S7') },
  },
  3: {
    name: 'Raid Across the Canal', initiative: 'DE', orient: 'h', objectives: { US: control(6), DE: control(6) },
    tiles: tiles('1A 0 1 2; 7A 0 3; 10B 0 5; 5A 0 7 2; 6A 1 0 2; 3B 1 2; 12B 1 4; 9B 1 6; 17B 1 8; 13A 2 1 1; 15A 2 3 1; 14A 2 5 1; 18A 2 7 3; 4A 3 2; 11B 3 4; 2B 3 6'),
    control: markers([['US', 'controlled', '1A'], ['US', 'scouted', '7A 3B'], ['DE', 'scouted', '14A 11B 2B']]),
    spawns: [all('US', '1A'), all('DE', '11B')],
    units: units('US RA RB ScA ScB @1A; DE RA RB ScA ScB @11B'),
    cards: { US: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 F:D2S8'), DE: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 F:D2S8') },
  },
  4: {
    name: 'Behind Enemy Lines', initiative: 'US', orient: 'h', objectives: { US: control(5), DE: control(5) },
    tiles: tiles('13B 0 1 1; 4A 0 3; 10A 0 5 2; 2B 1 0; 7A 1 2; 8A 1 4; 5A 1 6; 14A 2 1 1; 17A 2 3 2; 15A 2 5 1; 3B 3 0; 12B 3 2; 11B 3 4; 9B 3 6; 6A 4 1; 1B 4 3 1; 18B 4 5'),
    control: markers([['US', 'controlled', '13B 10A'], ['US', 'scouted', '2B 5A'], ['DE', 'controlled', '14A 17A 15A']]),
    spawns: [squads('US', '13B', 'A'), squads('US', '10A', 'B'), types('US', '6A', 'Sniper'), squads('DE', '14A', 'A'), squads('DE', '15A', 'B')],
    units: units('US RA ScA @13B; US RB ScB @10A; US Sn @6A; DE MGA RA ScA @14A; DE MGB RB ScB @15A'),
    cards: { US: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 Sn:D3 F:D2S8'), DE: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:D1S2 MGB:D1S2 F:D2S8') },
  },
  5: {
    name: 'Crossing the Vire', initiative: 'US', orient: 'h', objectives: { US: control(2), DE: pin },
    tiles: tiles('1A 0 3; 5A 1 2; 3A 1 4; 10B 2 1; 9B 2 3; 12B 2 5; 14A 3 0; 18A 3 2 1; 15A 3 4; 17A 3 6 1; 7A 4 1; 8B 4 3; 16B 4 5; 4A 5 2; 6A 5 4; 2B 6 3'),
    control: markers([['US', 'scouted', '1A 5A 3A'], ['DE', 'scouted', '18A 17A 7A 8B 16B 4A 6A 2B']]),
    spawns: [squads('US', '1A', 'B'), types('US', '1A', 'Sniper'), squads('US', '5A', 'A'), all('DE', '2B')],
    units: units('US ScB RB @1A; US RA ScA @5A; DE RA RB Mo @2B'),
    cards: { US: cards('PS:D PG:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 Sn:S3 F:D2S8'), DE: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:S3 ScB:S3 MGA:S3 MGB:S3 Mo:D2S1 Sn:S3 F:D3S7') },
  },
  6: {
    name: 'Desperate Withdrawal', initiative: 'DE', orient: 'h', objectives: { US: control(1), DE: pin },
    tiles: tiles('1A 0 0 1; 6A 0 2; 7A 0 4; 5A 1 1; 4B 1 3; 14B 1 5; 9B 2 2; 12B 2 4; 13B 2 6; 16B 3 1; 11B 3 3; 10B 3 5; 18B 4 2; 2B 4 4; 15B 4 6; 17B 5 1; 3A 5 3; 8A 5 5'),
    control: markers([['US', 'scouted', '10B 2B 15B'], ['DE', 'scouted', '18B 2B 17B 3A']]),
    spawns: [all('US', '15B'), types('DE', '17B', 'Sniper', 'Mortar'), squads('DE', '3A', 'AB')],
    units: units('US RA RB ScA ScB @15B; DE RA RB @3A'),
    cards: { US: cards('PS:D PG:D SLA:D SLB:D RA:D2S3 RB:D2S3 ScA:D1S2 ScB:D1S2 F:D2S8'), DE: cards('PS:D SLA:D SLB:D RA:D2S3 RB:D2S3 ScA:S3 ScB:S3 MGA:S3 MGB:S3 Mo:S3 Sn:S3 F:D2S8') },
  },
  7: {
    name: 'La Huberderie', initiative: 'US', orient: 'h', objectives: { US: control(10), DE: control(10) },
    tiles: tiles('13B 0 0 1; 2B 0 2 2; 16B 0 4 2; 18B 0 6 1; 17B 1 1 1; 8A 1 3 2; 15B 1 5 1; 7A 2 0 2; 3B 2 2; 9B 2 4; 5B 2 6 2; 1B 3 1 2; 6B 3 3 3; 12B 3 5; 11B 4 0; 10B 4 2; 4B 4 4; 14B 4 6 1'),
    control: markers([['US', 'controlled', '13B 18B'], ['US', 'scouted', '2B 16B'], ['DE', 'controlled', '6B'], ['DE', 'scouted', '7A 3B 14B']]),
    spawns: [squads('US', '13B', 'A'), squads('US', '16B', 'C'), types('US', '16B', 'Sniper', 'Mortar'), squads('US', '18B', 'B'), types('DE', '7A', 'Sniper'), squads('DE', '6B', 'ABC'), types('DE', '14B', 'Mortar')],
    units: units('US RA ScA @13B; US RB ScB @18B; DE RA RB ScA ScB @6B'),
    cards: { US: cards(FULL), DE: cards(FULL) },
  },
  8: {
    name: 'Streets of Tessy-sur-Vire', initiative: 'US', objectives: { US: control(7), DE: control(7) },
    tiles: tiles('12A 0 4 1; 17A 0 6; 7B 1 3 1; 8B 1 5 1; 14A 1 7; 6B 2 2 2; 1B 2 4 2; 10A 2 6 1; 15A 2 8; 4B 3 1; 11B 3 3; 5B 3 5 2; 18A 3 7; 16A 4 0; 2A 4 2; 3B 4 4; 13A 4 6; 9A 4 8'),
    control: markers([['DE', 'scouted', '12A 7B 10A 9A'], ['US', 'scouted', '4B 11B 16A 2A 3B']]),
    spawns: [squads('DE', '12A', 'C'), types('DE', '12A', 'Sniper'), squads('DE', '7B', 'B'), squads('DE', '10A', 'A'), types('DE', '9A', 'Mortar'), squads('US', '16A', 'BC'), types('US', '16A', 'Sniper', 'Mortar'), squads('US', '2A', 'A')],
    units: units('DE RC @12A; DE RB @7B; DE RA MGA @10A; DE Mo @9A; US RB ScB @16A; US RA ScA @2A'),
    cards: { US: cards(FULL), DE: cards('PS:D PG:S SLA:D SLB:D SLC:S RA:D1S4 RB:D1S4 RC:D1S4 ScA:S3 ScB:S3 ScC:S3 MGA:D2S1 MGB:S3 MGC:S3 Mo:D2S1 Sn:S3 F:D2S8') },
  },
  9: {
    name: 'Reinforcements', initiative: 'DE', orient: 'h', objectives: { US: control(1), DE: pin },
    tiles: tiles('1B 0 2; 8B 0 4; 14B 1 1; 6B 1 3; 5B 1 5; 7B 2 0; 12B 2 2; 4B 2 4; 11B 3 1; 3B 3 3; 10B 3 5; 18B 4 0; 17B 4 2; 15B 4 4; 9A 5 1 1; 2A 5 3 1; 16A 5 5 1'),
    control: markers([['US', 'scouted', '1B 8B 6B 5B'], ['DE', 'scouted', '14B 7B 18B']]),
    spawns: [all('US', '8B'), squads('DE', '14B', 'A'), types('DE', '7B', 'Sniper', 'Mortar'), squads('DE', '18B', 'B')],
    units: units('US RA RB ScA ScB @8B; DE RA ScA MGA @14B; DE RB ScB MGB @18B'),
    cards: { US: cards('PS:D PG:D SLA:D SLB:D RA:D2S3 RB:D2S3 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 Mo:S3 Sn:S3 F:D1S9'), DE: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:D1S2 MGB:D1S2 Mo:S3 Sn:S3 F:D3S7') },
  },
  10: {
    name: 'Critical Intelligence', initiative: 'DE', objectives: { US: control(5), DE: control(5) }, radio: '6B',
    tiles: tiles('18B 0 1; 4B 0 3; 9B 0 5; 10B 0 7; 15B 1 0; 3B 1 2; 6B 1 4 1; 12B 1 6; 2B 1 8; 16B 2 1; 5B 2 3 1; 1B 2 5 2; 11A 2 7 1; 17B 3 0; 14B 3 2; 7B 3 4 1; 8B 3 6 1; 13B 3 8'),
    control: markers([['US', 'scouted', '4B 6B'], ['DE', 'scouted', '14B 7B 8B 13B']]),
    spawns: [all('US', '4B'), squads('DE', '14B', 'A'), squads('DE', '13B', 'B'), types('DE', '13B', 'Sniper', 'Mortar')],
    units: units('US RA RB ScA ScB @4B; DE RA ScA @14B; DE RB ScB Mo @13B'),
    cards: { US: cards('PS:D SLA:D SLB:D RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 F:D4S6'), DE: cards('PS:D SLA:S SLB:S RA:D1S4 RB:D1S4 ScA:D1S2 ScB:D1S2 MGA:S3 MGB:S3 Mo:D1S2 F:D2S8') },
  },
  11: {
    name: 'Hill 314', initiative: 'DE', orient: 'h', objectives: { US: pin, DE: control(1) },
    tiles: tiles('1B 0 0; 6A 0 2; 15B 0 4; 12A 1 1; 18B 1 3; 2A 1 5 1; 8A 2 0; 3A 2 2; 4A 2 4; 9A 2 6 1; 11A 3 1; 17B 3 3; 16A 3 5 1; 14B 4 0; 5A 4 2; 7A 4 4'),
    control: markers([['DE', 'scouted', '1B 6A 12A 8A 11A 14B 5A'], ['US', 'controlled', '2A 9A 16A'], ['US', 'scouted', '15B 4A 7A']]),
    spawns: [squads('DE', '1B', 'A'), squads('DE', '8A', 'B'), types('DE', '8A', 'Sniper', 'Mortar'), squads('DE', '14B', 'C'), squads('US', '2A', 'A'), squads('US', '9A', 'B'), types('US', '9A', 'Sniper', 'Mortar'), squads('US', '16A', 'C')],
    units: units('DE RA @1B; DE RB @8A; DE RC @14B; US RA @2A; US RB @9A; US RC @16A'),
    cards: { US: cards('PS:D PG:S SLA:D SLB:D SLC:D RA:D1S4 RB:D1S4 RC:D1S4 ScA:S3 ScB:S3 ScC:S3 MGA:S3 MGB:S3 MGC:S3 Mo:S3 Sn:S3 F:D2S8'), DE: cards('PS:D PG:S SLA:D SLB:D SLC:D RA:D1S4 RB:D1S4 RC:D1S4 ScA:S3 ScB:S3 ScC:S3 MGA:S3 MGB:S3 MGC:S3 Mo:S3 Sn:S3 F:D2S8') },
  },
  12: {
    name: 'Mortain', initiative: 'DE', objectives: { US: control(10), DE: control(10) },
    tiles: tiles('4A 0 0 2; 16A 0 2 2; 17B 0 4 2; 12A 1 1; 10A 1 3; 13B 1 5; 7B 2 0 1; 5B 2 2 1; 1B 2 4 2; 6A 2 6 1; 8B 3 1; 11A 3 3; 14B 3 5; 3A 4 0 2; 2A 4 2 2; 18B 4 4 2'),
    control: markers([['US', 'controlled', '4A 16A 17B'], ['US', 'scouted', '10A'], ['DE', 'controlled', '3A 2A 18B'], ['DE', 'scouted', '11A']]),
    spawns: [all('US', '16A'), all('DE', '2A')],
    units: units('US RA RB ScA ScB @4A; DE RA RB ScA ScB @3A'),
    cards: { US: cards(FULL), DE: cards(FULL) },
  },
};

export function tileMap(state) {
  const m = {};
  for (const t of state.tiles) m[t.id] = t;
  return m;
}
export function distance(a, b) {
  const dc = Math.abs(a.col - b.col);
  const dr = Math.abs(a.row - b.row);
  return dc + Math.max(0, (dr - dc) / 2);
}
export function tileDistance(state, id1, id2) {
  const m = tileMap(state);
  return distance(m[id1], m[id2]);
}
export function neighbours(state, id) {
  const m = tileMap(state);
  return state.tiles.filter((t) => t.id !== id && distance(t, m[id]) === 1).map((t) => t.id);
}

export const unitKey = (side, type, squad) => `${side}-${type}${squad ? '-' + squad : ''}`;
export function cardUnitKey(card) {
  return CARD_TYPES[card.type].unit ? unitKey(card.side, card.type, card.squad) : null;
}
export function cardLabel(card) {
  const t = CARD_TYPES[card.type];
  return card.squad ? `${t.name} ${card.squad}` : t.name;
}
export function unitLabel(u) {
  return `${SIDE_NAME[u.side]} ${UNIT_NAME[u.type]}${u.squad ? ' ' + u.squad : ''}`;
}
export function cardActions(card) {
  return CARD_TYPES[card.type].actions;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function coverFor(tile, attackerTile, isBlast) {
  if (tile.cover === 'hill') {
    if (isBlast) return 1;
    if (attackerTile && attackerTile.cover === 'hill') return 1;
    return 3;
  }
  return tile.cover;
}

export function defenceValue(state, attackerUnit, targetUnit, isBlast) {
  const m = tileMap(state);
  const tt = m[targetUnit.tile];
  const at = attackerUnit && attackerUnit.tile ? m[attackerUnit.tile] : null;
  const range = isBlast ? 0 : distance(at, tt);
  return UNIT_DEFENCE[targetUnit.type] + coverFor(tt, at, isBlast) + range;
}

export function hitChance(dice, def) {
  const p = Math.min(1, (Math.max(0, 10 - def) + 1) / 10);
  return 1 - Math.pow(1 - p, dice);
}

export function objectivePoints(state, side) {
  let pts = 0;
  for (const t of state.tiles) {
    if (t.obj && state.control[t.id] && state.control[t.id][side] === 'controlled') pts += t.obj;
  }
  return pts;
}

export function isPinned(state, side) {
  return !Object.values(state.units).some((u) => u.side === side && u.type === 'Rifleman' && u.tile);
}

// Cards a side could still play some day: those in hand, deck, discard pile or play area, plus
// those in supply that a leader who can itself still be played could bolster back (Platoon Sergeant
// and Platoon Guide bolster any card, a Squad Leader only its own squad). Removed cards never return.
function playableCards(state, side) {
  const P = state.players[side], C = state.cards;
  const live = new Set([...P.hand, ...P.deck, ...P.discard, ...P.play]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of live) {
      const t = C[id].type;
      if (t !== 'PlatoonSergeant' && t !== 'PlatoonGuide' && t !== 'SquadLeader') continue;
      for (const sid of P.supply) {
        if (live.has(sid) || (t === 'SquadLeader' && C[sid].squad !== C[id].squad)) continue;
        live.add(sid); grew = true;
      }
    }
  }
  return live;
}

// Beyond All Hope: a side whose objective is to control points can never reach its target. That is
// certain in two cases:
// 1. No Rifleman card can ever be played again, so it can never take another tile.
// 2. No Scout card can ever be played again, so the tiles it has scouted are all it will ever have
//    (Riflemen, guided or not, only move onto scouted tiles, and scouted tiles never lose the mark).
//    If the objectives its playable Riflemen could ever walk to add up to less than its target, it
//    can never get there. (On the radio scenario the US can keep raising a radio tile it can reach,
//    so then there is no ceiling.)
export function beyondHope(state, side) {
  const o = state.objectives[side];
  if (!o || o.type !== 'control') return false;
  const C = state.cards, live = playableCards(state, side);
  const has = (pred) => [...live].some((id) => pred(C[id]));
  if (!has((c) => c.type === 'Rifleman')) return true;
  if (has((c) => c.type === 'Scout')) return false;
  const m = tileMap(state);
  const mine = (t) => state.control[t] && state.control[t][side];
  const seen = new Set();
  const queue = [];
  for (const u of Object.values(state.units)) {
    if (u.side !== side || u.type !== 'Rifleman') continue;
    if (!has((c) => c.type === 'Rifleman' && c.squad === u.squad)) continue;
    const t = effectiveTile(state, u);
    if (t && !seen.has(t)) { seen.add(t); queue.push(t); }
  }
  while (queue.length) {
    const t = queue.shift();
    for (const n of Object.keys(m)) {
      if (seen.has(n) || !mine(n) || distance(m[t], m[n]) !== 1) continue;
      seen.add(n); queue.push(n);
    }
  }
  if (side === 'US' && state.radio && seen.has(state.radio)) return false;
  const most = [...seen].reduce((a, t) => a + (m[t].obj || 0), 0);
  return most < o.points;
}
// Nobody is beyond all hope in the middle of their own turn: until they end it, they can still take
// back what they just did.
const hopeless = (state, side) => !(state.phase === 'turn' && state.active === side) && beyondHope(state, side);
// Pinned for the purpose of winning: no Riflemen on the board, or beyond all hope.
const outOfIt = (state, side) => isPinned(state, side) || hopeless(state, side);

export function spawnTile(state, unit) {
  for (const s of state.spawns) {
    if (s.side !== unit.side) continue;
    if (s.filter === 'all') return s.tile;
    if (s.squads && unit.squad && s.squads.includes(unit.squad)) return s.tile;
    if (s.types && s.types.includes(unit.type)) return s.tile;
  }
  return null;
}

export function effectiveTile(state, unit) {
  return unit.tile || spawnTile(state, unit);
}

export function newGame(scenarioId, rng = Math.random) {
  const sc = SCENARIOS[scenarioId];
  if (!sc) throw new Error('Unknown scenario');
  const state = {
    scenario: Number(scenarioId),
    scenarioName: sc.name,
    objectives: sc.objectives,
    orient: sc.orient || 'v',
    radio: sc.radio || null,
    tiles: sc.tiles.map((t) => ({ ...t })),
    spawns: sc.spawns.map((s) => ({ ...s })),
    control: {},
    targets: { US: null, DE: null },
    units: {},
    cards: {},
    players: {},
    round: 0,
    phase: 'bid',
    initiative: sc.initiative,
    active: null,
    turnsTaken: 0,
    bids: { US: null, DE: null },
    lastReveal: null,
    winner: null,
    winReason: null,
    log: [],
    seq: 0,
  };
  for (const t of state.tiles) state.control[t.id] = { US: null, DE: null };
  for (const c of sc.control) state.control[c.tile][c.side] = c.state;

  let n = 0;
  for (const side of SIDES) {
    state.players[side] = { deck: [], hand: [], discard: [], play: [], supply: [], removed: [] };
    for (const [key, counts] of Object.entries(sc.cards[side])) {
      const [type, squad] = key.split(':');
      for (const zone of ['D', 'S']) {
        for (let i = 0; i < (counts[zone] || 0); i++) {
          const id = `${side}${++n}`;
          state.cards[id] = { id, side, type, squad: squad || null };
          state.players[side][zone === 'D' ? 'deck' : 'supply'].push(id);
        }
      }
      if (CARD_TYPES[type].unit) {
        const k = unitKey(side, type, squad);
        state.units[k] = { key: k, side, type, squad: squad || null, tile: null, suppressed: false };
      }
    }
    shuffle(state.players[side].deck, rng);
  }
  for (const u of sc.units) {
    const k = unitKey(u.side, u.type, u.squad);
    if (state.units[k]) state.units[k].tile = u.tile;
  }
  log(state, null, `Scenario ${scenarioId}: ${sc.name}. ${SIDE_NAME[sc.initiative]} starts with the initiative.`);
  startRound(state, rng);
  return state;
}

// Board snapshot for the current command, so each log entry can record exactly what it changed.
// The client uses these changes (fx) to rewind the board and replay the opponent's turn.
const FX = new WeakMap();
function boardSnap(state) {
  const units = {};
  for (const [k, u] of Object.entries(state.units)) units[k] = { tile: u.tile || null, sup: !!u.suppressed };
  const control = {};
  for (const [t, c] of Object.entries(state.control)) control[t] = { US: c.US || null, DE: c.DE || null };
  return { units, control, targets: { US: state.targets.US || null, DE: state.targets.DE || null } };
}
function beginFx(state, card) { FX.set(state, { snap: boardSnap(state), card }); }
function takeFx(state) {
  const f = FX.get(state);
  if (!f) return null;
  const now = boardSnap(state);
  const fx = [];
  for (const [k, u] of Object.entries(now.units)) {
    const b = f.snap.units[k] || { tile: null, sup: false };
    if (b.tile !== u.tile || b.sup !== u.sup) fx.push({ u: k, t: [b.tile, u.tile], s: [b.sup, u.sup] });
  }
  for (const [t, c] of Object.entries(now.control)) {
    const b = f.snap.control[t] || { US: null, DE: null };
    if (b.US !== c.US || b.DE !== c.DE) fx.push({ c: t, b, a: c });
  }
  for (const sd of SIDES) if (f.snap.targets[sd] !== now.targets[sd]) fx.push({ tg: sd, b: f.snap.targets[sd], a: now.targets[sd] });
  f.snap = now;
  return { fx, card: f.card || undefined };
}

// Every card that changes zone is recorded, in order, on the next log entry: which card, whose,
// from where and to where, and its place in the zone it left. Replays use these to rewind the table
// and show each card move as it happened.
function moveCard(state, side, id, from, to, at) {
  const p = state.players[side];
  const i = at ?? p[from].indexOf(id);
  if (i < 0) return false;
  p[from].splice(i, 1);
  p[to].push(id);
  const c = state.cards[id];
  (state.moves ||= []).push({ c: id, s: side, f: from, t: to, i, ty: c.type, q: c.squad || null });
  return true;
}
// Moves made after an entry was logged belong to that entry.
function attachMoves(state) {
  if (!state.moves || !state.moves.length) return;
  const last = state.log[state.log.length - 1];
  if (last) last.mv = (last.mv || []).concat(state.moves);
  state.moves = [];
}

function log(state, side, text, extra) {
  state.logSeq = (state.logSeq || state.log.length) + 1;
  const fx = takeFx(state) || {};
  state.log.push({ n: state.logSeq, round: state.round, side, text, q: state.seq, mv: state.moves || [], ...fx, ...(extra || {}) });
  state.moves = [];
  if (state.log.length > 3000) state.log.splice(0, state.log.length - 3000); // the whole battle, for its replay
}

function drawCards(state, side, count, rng) {
  const p = state.players[side];
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (p.deck.length === 0) {
      if (p.discard.length === 0) break;
      while (p.discard.length) moveCard(state, side, p.discard[0], 'discard', 'deck', 0);
      p.deck = shuffle(p.deck, rng);
      log(state, side, `${SIDE_NAME[side]} shuffled their discard pile into a new deck.`);
    }
    moveCard(state, side, p.deck[p.deck.length - 1], 'deck', 'hand', p.deck.length - 1);
    drawn++;
  }
  return drawn;
}

function startRound(state, rng) {
  state.round += 1;
  state.phase = 'bid';
  state.bids = { US: null, DE: null };
  state.active = null;
  state.turnsTaken = 0;
  state.undo = [];
  for (const side of SIDES) drawCards(state, side, 4, rng);
  log(state, null, `Round ${state.round} begins. Both sides draw 4 cards.`);
  for (const side of SIDES) if (state.players[side].hand.length === 0) state.bids[side] = 'none';
  if (state.bids.US && state.bids.DE) resolveBids(state, rng);
}

function removeFrom(arr, id) {
  const i = arr.indexOf(id);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}

function resolveBids(state) {
  const val = (side) => (state.bids[side] && state.bids[side] !== 'none' ? CARD_TYPES[state.cards[state.bids[side]].type].init : 0);
  const us = val('US'), de = val('DE');
  const prev = state.initiative;
  if (us > de) state.initiative = 'US';
  else if (de > us) state.initiative = 'DE';
  state.lastReveal = { round: state.round, US: state.bids.US === 'none' ? null : state.bids.US, DE: state.bids.DE === 'none' ? null : state.bids.DE };
  const desc = (side) => (state.bids[side] && state.bids[side] !== 'none' ? `${cardLabel(state.cards[state.bids[side]])} (${val(side)})` : 'nothing');
  const bidCard = (side) => (state.bids[side] && state.bids[side] !== 'none' ? state.cards[state.bids[side]] : null);
  log(state, null, `Initiative bids: US ${desc('US')}, Germany ${desc('DE')}. ${SIDE_NAME[state.initiative]} ${state.initiative === prev && us === de ? 'keeps' : 'takes'} the initiative.`, { reveal: { US: bidCard('US'), DE: bidCard('DE'), init: state.initiative, prev } });
  for (const side of SIDES) {
    const id = state.bids[side];
    if (id && id !== 'none') moveCard(state, side, id, 'hand', 'discard');
  }
  attachMoves(state);
  state.phase = 'turn';
  state.active = state.initiative;
}

// A turn ends by itself once the player has nothing left to do: no card they could play (only Fog of
// War, or none at all) and nothing they could take back. Several turns can end this way in a row.
function autoEndTurns(state, rng) {
  for (let guard = 0; guard < 4; guard++) {
    if (state.winner || state.phase !== 'turn' || !state.active) return;
    const p = state.players[state.active];
    if (p.hand.some((id) => state.cards[id].type !== 'FogOfWar') || (state.undo && state.undo.length)) return;
    endTurn(state, state.active, rng);
    state.seq++;
  }
}

function endTurn(state, side, rng) {
  const p = state.players[side];
  while (p.hand.length) moveCard(state, side, p.hand[0], 'hand', 'discard', 0);
  while (p.play.length) moveCard(state, side, p.play[0], 'play', 'discard', 0);
  state.undo = [];
  log(state, side, `${SIDE_NAME[side]} ended their turn.`);
  state.turnsTaken += 1;
  if (state.turnsTaken >= 2) startRound(state, rng);
  else state.active = other(side);
  checkVictory(state); // a side can go beyond all hope only once its turn is over
}

function checkVictory(state) {
  if (state.winner) return;
  const results = {};
  for (const side of SIDES) {
    const o = state.objectives[side];
    if (o.type === 'control') results[side] = objectivePoints(state, side) >= o.points;
    else if (o.type === 'pin') results[side] = outOfIt(state, other(side));
  }
  // Say so once when a side goes beyond all hope, even if the battle carries on.
  state.hopeless = state.hopeless || {};
  for (const side of SIDES) {
    if (!state.hopeless[side] && !isPinned(state, side) && hopeless(state, side)) {
      state.hopeless[side] = true;
      log(state, side, `${SIDE_NAME[side]} is beyond all hope: ${SIDE_NAME[side]} can never reach its objective points and counts as pinned.`);
    }
  }
  const winners = SIDES.filter((s) => results[s]);
  if (winners.length === 1) {
    const s = winners[0];
    const o = state.objectives[s];
    return finish(state, s, o.type === 'control' ? `${SIDE_NAME[s]} controls ${objectivePoints(state, s)} objective points.`
      : isPinned(state, other(s)) ? `${SIDE_NAME[other(s)]} has no Riflemen on the board.` : `${SIDE_NAME[other(s)]} is beyond all hope: it can never reach its objective points.`);
  }
  if (winners.length === 2) {
    return bothPinnedWinner(state, 'Both sides met their objective at once.');
  }
  // A side beyond all hope can never gain points, and with no Rifleman to play it can never take a
  // tile back either, so the other side's points can only grow. Once the hopeless side is behind on
  // points, the only way it could win (both sides pinned, more points) is gone: the battle is over.
  for (const s of SIDES) {
    const o = other(s);
    if (hopeless(state, s) && !outOfIt(state, o) && objectivePoints(state, s) < objectivePoints(state, o)) {
      return finish(state, o, `${SIDE_NAME[s]} is beyond all hope and behind on points (${SIDE_NAME[o]} ${objectivePoints(state, o)}, ${SIDE_NAME[s]} ${objectivePoints(state, s)}), so it can no longer win.`);
    }
  }
  if (outOfIt(state, 'US') && outOfIt(state, 'DE')) {
    return bothPinnedWinner(state, isPinned(state, 'US') && isPinned(state, 'DE') ? 'Both sides are pinned.' : 'Both sides are pinned or beyond all hope.');
  }
}

function bothPinnedWinner(state, why) {
  const us = objectivePoints(state, 'US'), de = objectivePoints(state, 'DE');
  const w = us > de ? 'US' : de > us ? 'DE' : state.initiative;
  finish(state, w, `${why} US ${us} points, Germany ${de} points${us === de ? ', tie goes to the initiative holder' : ''}.`);
}

function finish(state, side, reason) {
  state.winner = side;
  state.winReason = reason;
  state.phase = 'over';
  log(state, null, `${SIDE_NAME[side]} wins! ${reason}`);
}

export class RuleError extends Error {}
function req(cond, msg) {
  if (!cond) throw new RuleError(msg);
}

function validPath(state, start, path, maxLen, side, needMarker) {
  req(Array.isArray(path), 'Missing path.');
  req(path.length <= maxLen, `You can move at most ${maxLen} tile${maxLen > 1 ? 's' : ''}.`);
  const m = tileMap(state);
  let cur = start;
  for (const t of path) {
    req(m[t], 'Unknown tile.');
    req(distance(m[cur], m[t]) === 1, 'Each step must be to an adjacent tile.');
    if (needMarker) req(state.control[t][side], `Tile ${t} has not been scouted by your side.`);
    cur = t;
  }
  return cur;
}

// Situation around a unit, recorded in the log so the story can describe it.
function unitsOn(state, tile, side, exceptKey) {
  return Object.values(state.units).filter((u) => u.tile === tile && u.side === side && u.key !== exceptKey).map((u) => ({ type: u.type, squad: u.squad }));
}
function moveCtx(state, unit, from, path) {
  const to = path.length ? path[path.length - 1] : from;
  const opp = other(unit.side);
  const m = tileMap(state);
  const near = Object.values(state.units).filter((u) => u.side === opp && u.tile && u.tile !== to && distance(m[u.tile], m[to]) === 1).map((u) => ({ type: u.type, squad: u.squad, tile: u.tile }));
  return { from, to, path, enemies: unitsOn(state, to, opp), friends: unitsOn(state, to, unit.side, unit.key), leftEnemies: from ? unitsOn(state, from, opp) : [], near };
}

function placeIfNeeded(state, unit) {
  if (!unit.tile) {
    const t = spawnTile(state, unit);
    req(t, 'This unit has no spawn point in this scenario.');
    unit.tile = t;
    unit.suppressed = false;
    log(state, unit.side, `${unitLabel(unit)} entered the board at ${t}.`, { ctx: moveCtx(state, unit, null, [t]) });
  }
}

function inflictCasualty(state, unit, rng) {
  const p = state.players[unit.side];
  const match = (id) => {
    const c = state.cards[id];
    return c.type === unit.type && (c.squad || null) === (unit.squad || null);
  };
  for (const zone of ['hand', 'discard', 'deck']) {
    const id = p[zone].find(match);
    if (id) {
      moveCard(state, unit.side, id, zone, 'removed');
      if (zone === 'deck') shuffle(p.deck, rng);
      return `${unitLabel(unit)} lost a card (from ${zone === 'hand' ? 'hand' : zone === 'discard' ? 'discard pile' : 'deck'}).`;
    }
  }
  unit.tile = null;
  unit.suppressed = false;
  if (unit.type === 'Mortar') state.targets[unit.side] = null;
  return `${unitLabel(unit)} had no cards left to lose and was removed from the board.`;
}

function resolveAttack(state, side, kind, dice, attacker, target, rng) {
  const isBlast = kind === 'blast';
  const def = defenceValue(state, attacker, target, isBlast);
  const rolls = Array.from({ length: dice }, () => Math.floor(rng() * 10));
  // Running tally of every die each side rolls, for the end of game report (a 0 reads as 10).
  if (!state.dice) {
    // A game started before the tally: count what it has rolled so far from its log.
    state.dice = { US: { n: 0, sum: 0 }, DE: { n: 0, sum: 0 } };
    for (const l of state.log) if (l.dice && state.dice[l.side]) { state.dice[l.side].n += l.dice.length; state.dice[l.side].sum += l.dice.reduce((s, r) => s + (r === 0 ? 10 : r), 0); }
  }
  const tally = (state.dice[side] ||= { n: 0, sum: 0 });
  tally.n += rolls.length;
  tally.sum += rolls.reduce((s, r) => s + (r === 0 ? 10 : r), 0);
  const hit = rolls.some((r) => r === 0 || r >= def);
  const m = tileMap(state);
  const ctx = { from: attacker.tile, to: target.tile, range: isBlast ? null : distance(m[attacker.tile], m[target.tile]), cover: coverFor(m[target.tile], attacker.tile ? m[attacker.tile] : null, isBlast) };
  let text = `${unitLabel(attacker)} ${kind === 'suppress' ? 'fired suppressing fire at' : isBlast ? 'shelled' : 'attacked'} ${unitLabel(target)}: needs ${def}+, rolled ${rolls.join(', ')}. `;
  if (!hit) text += 'Miss.';
  else if (kind === 'suppress') {
    text += target.suppressed ? 'Hit, but it was already suppressed.' : 'Hit! Suppressed.';
    target.suppressed = true;
  } else text += 'Hit! ' + inflictCasualty(state, target, rng);
  log(state, side, text, { dice: rolls, need: def, hit, ctx, att: attacker.key, tgt: target.key, kind });
}

export function applyCommand(state, side, cmd, rng = Math.random) {
  state.moves = [];
  try {
    applyCommandInner(state, side, cmd, rng);
    autoEndTurns(state, rng);
    return state;
  } finally {
    attachMoves(state);
    delete state.moves;
  }
}
function applyCommandInner(state, side, cmd, rng) {
  req(!state.winner, 'The game is over.');
  req(SIDES.includes(side), 'Unknown side.');
  const p = state.players[side];
  const opp = other(side);
  beginFx(state, cmd.type === 'play' && state.cards[cmd.card] ? (({ type, squad, side: cs }) => ({ type, squad, side: cs }))(state.cards[cmd.card]) : null);

  if (cmd.type === 'bid') {
    req(state.phase === 'bid', 'It is not time to bid.');
    req(p.hand.includes(cmd.card), 'That card is not in your hand.');
    const changed = !!state.bids[side];
    state.bids[side] = cmd.card;
    log(state, side, `${SIDE_NAME[side]} ${changed ? 'changed their' : 'chose an'} initiative card.`);
    if (state.bids[opp]) resolveBids(state, rng);
    state.seq++;
    return state;
  }

  if (cmd.type === 'unbid') {
    req(state.phase === 'bid', 'It is not time to bid.');
    req(state.bids[side] && state.bids[side] !== 'none', 'You have no bid to take back.');
    state.bids[side] = null;
    log(state, side, `${SIDE_NAME[side]} took back their initiative card.`);
    state.seq++;
    return state;
  }

  req(state.phase === 'turn', 'Wait for both initiative cards to be revealed.');
  req(state.active === side, "It is not your turn.");

  if (cmd.type === 'endTurn') {
    endTurn(state, side, rng);
    state.seq++;
    return state;
  }

  if (cmd.type === 'undo') {
    req(state.undo && state.undo.length, 'There is nothing to undo.');
    const snap = state.undo.pop();
    const keep = { undo: state.undo, log: state.log.filter((l) => l.n <= snap.logSeq), logSeq: state.logSeq, seq: state.seq };
    for (const k of Object.keys(snap.data)) state[k] = snap.data[k];
    Object.assign(state, keep);
    beginFx(state, null); // the undone entries are gone from the log, so this entry records no board change
    log(state, side, `${SIDE_NAME[side]} took back their last action.`);
    state.seq++;
    return state;
  }

  // Snapshot for undo, taken before anything changes.
  const snap = { logSeq: state.logSeq || state.log.length, data: snapshotData(state) };

  req(cmd.type === 'play', 'Unknown command.');
  const card = state.cards[cmd.card];
  req(card && p.hand.includes(card.id), 'That card is not in your hand.');
  const ct = CARD_TYPES[card.type];
  req(card.type !== 'FogOfWar', 'Fog of War cards cannot be played.');

  const unit = ct.unit ? state.units[cardUnitKey(card)] : null;

  if (cmd.action === 'hunker') {
    moveCard(state, side, card.id, 'hand', 'supply');
    log(state, side, `${SIDE_NAME[side]} hunkered down with ${cardLabel(card)} (returned to supply).`);
    pushUndo(state, snap);
    checkVictory(state); // hunkering the last playable Rifleman card puts a side beyond all hope
    if (state.winner) state.undo = [];
    state.seq++;
    return state;
  }

  const actDef = ct.actions.find((a) => a.k === cmd.action);
  req(actDef, 'That card does not have that action.');
  const X = actDef.x;

  moveCard(state, side, card.id, 'hand', 'play');

  if (unit) {
    placeIfNeeded(state, unit);
    if (unit.suppressed) {
      unit.suppressed = false;
      log(state, side, `${unitLabel(unit)} recovered from suppression (${cardLabel(card)} used to rally, no action taken).`);
      pushUndo(state, snap);
      checkVictory(state);
      state.seq++;
      return state;
    }
  }
  doAction(state, side, card, unit, cmd, actDef, X, rng);
  // Dice rolls and card draws reveal new information, so nothing before them can be undone.
  if (REVEALING.includes(actDef.k)) state.undo = [];
  else pushUndo(state, snap);
  checkVictory(state);
  if (state.winner) state.undo = [];
  state.seq++;
  return state;
}

const REVEALING = ['attack', 'suppress', 'blast', 'command', 'recon'];
const SNAP_SKIP = ['log', 'undo', 'logSeq', 'seq', 'moves'];
function snapshotData(state) {
  const d = {};
  for (const [k, v] of Object.entries(state)) if (!SNAP_SKIP.includes(k)) d[k] = v;
  return JSON.parse(JSON.stringify(d));
}
function pushUndo(state, snap) {
  state.undo = state.undo || [];
  state.undo.push(snap);
}

function doAction(state, side, card, unit, cmd, actDef, X, rng) {
  const p = state.players[side];
  const opp = other(side);
  const k = actDef.k;
  const label = cardLabel(card);

  switch (k) {
    case 'move':
    case 'stalk': {
      const from = unit.tile;
      const end = validPath(state, unit.tile, cmd.path || [], X, side, k === 'move');
      if (end !== unit.tile && unit.type === 'Mortar') state.targets[side] = null;
      unit.tile = end;
      log(state, side, `${unitLabel(unit)} ${k === 'stalk' ? 'stalked' : 'moved'} to ${end}.`, { ctx: moveCtx(state, unit, from, cmd.path || []) });
      break;
    }
    case 'guide': {
      const u = state.units[cmd.unit];
      req(u && u.side === side && u.tile, 'Choose one of your units on the board.');
      req(!u.suppressed, 'You cannot guide a suppressed unit.');
      const from = u.tile;
      const end = validPath(state, u.tile, cmd.path || [], X, side, true);
      if (end !== u.tile && u.type === 'Mortar') state.targets[side] = null;
      u.tile = end;
      log(state, side, `${label} guided ${unitLabel(u)} to ${end}.`, { ctx: moveCtx(state, u, from, cmd.path || []) });
      break;
    }
    case 'scout': {
      const from = unit.tile;
      let cur = unit.tile;
      const m = tileMap(state);
      const path = cmd.path || [];
      req(path.length <= X, `You can move at most ${X} tiles.`);
      let fog = 0;
      for (const t of path) {
        req(m[t] && distance(m[cur], m[t]) === 1, 'Each step must be to an adjacent tile.');
        if (!state.control[t][side]) {
          state.control[t][side] = 'scouted';
          const f = p.supply.find((id) => state.cards[id].type === 'FogOfWar');
          if (f) {
            moveCard(state, side, f, 'supply', 'discard');
            fog++;
          }
        }
        cur = t;
      }
      unit.tile = cur;
      log(state, side, `${unitLabel(unit)} scouted to ${cur}${fog ? `, adding ${fog} Fog of War` : ''}.`, { ctx: moveCtx(state, unit, from, path) });
      break;
    }
    case 'bolster': {
      const ids = cmd.cards || [];
      req(ids.length <= X, `You can take at most ${X} card${X > 1 ? 's' : ''}.`);
      req(new Set(ids).size === ids.length, 'Duplicate cards.');
      for (const id of ids) {
        req(p.supply.includes(id), 'That card is not in your supply.');
        if (actDef.squad) req(state.cards[id].squad === card.squad, `Only squad ${card.squad} cards can be bolstered with this card.`);
      }
      for (const id of ids) moveCard(state, side, id, 'supply', 'discard');
      log(state, side, `${label} bolstered: ${ids.map((id) => cardLabel(state.cards[id])).join(', ') || 'nothing'}.`);
      break;
    }
    case 'command': {
      const n = Math.max(0, Math.min(X, cmd.count ?? X));
      const d = drawCards(state, side, n, rng);
      log(state, side, `${label} drew ${d} card${d === 1 ? '' : 's'}.`);
      break;
    }
    case 'inspire': {
      const ids = cmd.cards || [];
      req(ids.length <= X, `You can return at most ${X} card${X > 1 ? 's' : ''}.`);
      for (const id of ids) {
        req(id !== card.id, 'A card cannot inspire itself.');
        req(p.play.includes(id), 'That card is not in your play area.');
        if (actDef.squad) req(state.cards[id].squad === card.squad, `Only squad ${card.squad} cards can be inspired with this card.`);
      }
      for (const id of ids) moveCard(state, side, id, 'play', 'hand');
      log(state, side, `${label} inspired: ${ids.map((id) => cardLabel(state.cards[id])).join(', ') || 'nothing'} returned to hand.`);
      break;
    }
    case 'recon': {
      const f = p.hand.find((id) => state.cards[id].type === 'FogOfWar');
      req(f, 'You need a Fog of War card in your hand to Recon.');
      moveCard(state, side, f, 'hand', 'removed');
      drawCards(state, side, 1, rng);
      log(state, side, `${unitLabel(unit)} used Recon: a Fog of War card was removed from the game and a card drawn.`);
      break;
    }
    case 'conceal': {
      const op = state.players[opp];
      const f = op.supply.find((id) => state.cards[id].type === 'FogOfWar');
      req(f, `${SIDE_NAME[opp]} has no Fog of War left in supply to take.`);
      moveCard(state, opp, f, 'supply', 'discard');
      log(state, side, `${unitLabel(unit)} used Conceal: ${SIDE_NAME[opp]} takes a Fog of War card.`);
      break;
    }
    case 'control': {
      const t = unit.tile;
      req(tileMap(state)[t].obj, 'Only tiles worth objective points can be controlled.');
      req(!Object.values(state.units).some((u) => u.side === opp && u.tile === t), 'You cannot take control of a tile with an enemy unit on it.');
      // Radio intel (Critical Intelligence): the US may keep calling in from a radio tile they hold,
      // adding 1 objective point each time. Whoever controls the tile gets the points.
      if (state.radio === t && side === 'US' && state.control[t].US === 'controlled') {
        const tile = tileMap(state)[t];
        tile.obj += 1;
        log(state, side, `${unitLabel(unit)} radioed intelligence from ${t}: it is now worth ${tile.obj} objective points.`, { ctx: { tile: t, radio: true } });
        break;
      }
      const flipped = state.control[t][opp] === 'controlled';
      state.control[t][side] = 'controlled';
      if (flipped) state.control[t][opp] = 'scouted';
      log(state, side, `${unitLabel(unit)} took control of ${t}.`, { ctx: { tile: t, flipped, friends: unitsOn(state, t, side, unit.key) } });
      break;
    }
    case 'target': {
      const m = tileMap(state);
      req(m[cmd.tile], 'Choose a tile.');
      req(distance(m[unit.tile], m[cmd.tile]) >= 3, 'The target must be at least 3 tiles from your Mortar.');
      state.targets[side] = cmd.tile;
      log(state, side, `${unitLabel(unit)} targeted ${cmd.tile}.`, { ctx: { tile: cmd.tile, enemies: unitsOn(state, cmd.tile, opp), friends: unitsOn(state, cmd.tile, side) } });
      break;
    }
    case 'attack':
    case 'suppress': {
      const t = state.units[cmd.target];
      req(t && t.side === opp && t.tile, 'Choose an enemy unit on the board.');
      resolveAttack(state, side, k, X, unit, t, rng);
      break;
    }
    case 'blast': {
      const tile = state.targets[side];
      req(tile, 'Your Mortar has no target. Use a Target action first.');
      const victims = Object.values(state.units).filter((u) => u.tile === tile);
      if (!victims.length) log(state, side, `${unitLabel(unit)} shelled ${tile}, but no units were there.`);
      for (const v of victims) if (v.tile === tile) resolveAttack(state, side, 'blast', X, unit, v, rng);
      break;
    }
    default:
      throw new RuleError('Unknown action.');
  }
}

// A card your opponent draws is secret: in your copy of the log, their draws say only that a card
// went from their deck to their hand, never which one.
function secretLog(log, side) {
  return log.map((l) => {
    if (!l.mv || !l.mv.some((m) => m.s !== side && m.f === 'deck' && m.t === 'hand')) return l;
    return { ...l, mv: l.mv.map((m) => (m.s !== side && m.f === 'deck' && m.t === 'hand' ? { s: m.s, f: m.f, t: m.t, c: null } : m)) };
  });
}
// Each side's attacks (attack, suppress and blast): how many there were, how many hit, and how many
// hits the odds promised (each die hits on a 0 or on the number needed or more).
export function shotStats(log) {
  const t = { US: { n: 0, hits: 0, exp: 0 }, DE: { n: 0, hits: 0, exp: 0 } };
  for (const l of log) {
    if (!l.dice || l.need == null || !t[l.side]) continue;
    const p = (1 + Math.max(0, 10 - Math.max(1, l.need))) / 10;
    t[l.side].n++;
    if (l.hit) t[l.side].hits++;
    t[l.side].exp += 1 - Math.pow(1 - Math.min(1, p), l.dice.length);
  }
  return t;
}

export function viewFor(state, side) {
  const opp = other(side);
  const me = state.players[side];
  const them = state.players[opp];
  const pub = (ids) => ids.map((id) => state.cards[id]);
  return {
    you: side,
    scenario: state.scenario,
    scenarioName: state.scenarioName,
    objectives: state.objectives,
    orient: state.orient || 'v',
    radio: state.radio || null,
    tiles: state.tiles,
    spawns: state.spawns,
    control: state.control,
    targets: state.targets,
    units: state.units,
    round: state.round,
    phase: state.phase,
    initiative: state.initiative,
    active: state.active,
    winner: state.winner,
    winReason: state.winReason,
    seq: state.seq,
    canUndo: state.phase === 'turn' && state.active === side && !!(state.undo && state.undo.length),
    bids: { mine: state.bids[side] && state.bids[side] !== 'none' ? state.bids[side] : null, mineDone: !!state.bids[side], theirsDone: !!state.bids[opp] },
    lastReveal: state.lastReveal
      ? { round: state.lastReveal.round, US: state.lastReveal.US ? state.cards[state.lastReveal.US] : null, DE: state.lastReveal.DE ? state.cards[state.lastReveal.DE] : null }
      : null,
    points: { US: objectivePoints(state, 'US'), DE: objectivePoints(state, 'DE') },
    dice: state.dice || null,
    shots: shotStats(state.log),
    hopeless: { US: !!(state.hopeless && state.hopeless.US), DE: !!(state.hopeless && state.hopeless.DE) },
    me: {
      hand: pub(me.hand),
      play: pub(me.play),
      discard: pub(me.discard),
      supply: pub(me.supply),
      removed: pub(me.removed),
      deckCount: me.deck.length,
    },
    them: {
      handCount: them.hand.length,
      // Their hand is face up while they are taking their turn, whether they go first or second.
      hand: state.phase === 'turn' && state.active === opp ? pub(them.hand) : null,
      play: pub(them.play),
      discard: pub(them.discard),
      discardCount: them.discard.length,
      supply: pub(them.supply),
      removed: pub(them.removed), // casualties are public: the lost card is shown when it is removed
      removedCount: them.removed.length,
      deckCount: them.deck.length,
    },
    log: secretLog(state.log.slice(-120), side),
  };
}
