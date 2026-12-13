// Turns plain battle-log facts into short scenes based on terrain, unit and action.
// The same entry always gets the same wording, so both players read the same story.

const ADJ = { US: 'American', Germany: 'German' };
const UNIT_RE = '(US|Germany) (Riflemen|Scouts|Machine Gunners|Mortar|Snipers)(?: ([ABC]))?';

function pick(list, n) { return list[Math.abs(n * 2654435761) % list.length]; }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function unitName(side, name, squad) {
  const crew = { Riflemen: 'riflemen', Scouts: 'scouts', 'Machine Gunners': 'machine gunners', Mortar: 'mortar crew', Snipers: 'snipers' }[name];
  return `${ADJ[side]} ${crew}${squad ? ` of squad ${squad}` : ''}`;
}

function kind(t) {
  if (!t) return 'field';
  if (t.bld) return 'farm';
  if (t.cover === 'hill') return 'hill';
  return ['field', 'meadow', 'hedge', 'woods'][t.cover] || 'field';
}

const PLACE = {
  farm: ['the farmhouse', 'the stone farm buildings', 'the farmyard', 'the cluster of houses'],
  woods: ['the woods', 'the dense trees', 'the forest edge', 'the dark stand of oaks'],
  hedge: ['the hedgerows', 'the sunken lane between the hedgerows', 'the bocage', 'the hedge-lined fields'],
  meadow: ['the hedged pasture', 'the orchard meadow', 'the cow pasture', 'the grassy paddock'],
  field: ['the open wheat field', 'the exposed field', 'the open ground', 'the flat farmland'],
  hill: ['the hilltop', 'the high ground', 'the ridge'],
};

const MOVE = {
  farm: ['{u} dash between the farm buildings and drop behind a stone wall.', '{u} kick in a farmhouse door and clear the rooms one by one.', '{u} slip into the farmyard, rifles trained on the upstairs windows.'],
  woods: ['{u} push into the woods, moving tree to tree.', '{u} vanish under the canopy of {p}.', '{u} pick their way through the undergrowth of {p}.'],
  hedge: ['{u} squeeze through a gap in the hedgerow.', '{u} creep down the sunken lane, hedges towering on both sides.', '{u} hack through the bocage and come out in the next field.'],
  meadow: ['{u} cross the pasture, hugging the hedges.', '{u} move through the orchard, apples crunching underfoot.', '{u} hurry across the paddock past startled cows.'],
  field: ['{u} sprint across the open wheat field, exposed the whole way.', '{u} crawl through the tall wheat, heads down.', '{u} cross the open ground in short rushes.'],
  hill: ['{u} scramble up the slope and take the high ground.', '{u} climb the ridge and look out over the fields below.'],
};
const UNIT_MOVE = {
  'machine gunners': ['{u} haul their gun into {p} and set up the bipod.', '{u} lug the heavy gun and ammo boxes into {p}.'],
  'mortar crew': ['{u} drag the tube and baseplate into {p}.', '{u} hump the mortar and shells into {p}.'],
};
const SCOUT = {
  farm: ['{u} creep up to the farmhouse and peer through the shutters. Clear.', '{u} check the barns and outbuildings and wave the platoon forward.'],
  woods: ['{u} slip into the woods and mark a path through the trees.', '{u} edge through the trees, listening for movement.'],
  hedge: ['{u} glass the hedgerows with binoculars, then signal all clear.', '{u} find a hidden gap in the bocage and mark it.'],
  meadow: ['{u} sweep the pasture and mark it safe.', '{u} scout the orchard, checking behind every trunk.'],
  field: ['{u} crawl through the wheat to scout the far edge of the field.', '{u} dart across the open field and signal from a ditch.'],
  hill: ['{u} crest the hill and scan the countryside.'],
};
const STALK = ['{u} slip unseen into {p} and settle into a hide.', '{u} ghost into {p}, scopes catching no light.', '{u} find a firing position in {p} and go still.'];
const ENTER = ['{u} arrive at {p}, ready for orders.', '{u} move up to the line at {p}.', 'Fresh {u} reinforce the position at {p}.'];
const CONTROL = {
  farm: ['{u} secure the farmhouse and post lookouts at the windows.', '{u} raise their flag over the farmyard.'],
  woods: ['{u} dig in among the trees and hold the woods.', '{u} cut foxholes between the roots and hold the treeline.'],
  hedge: ['{u} take the hedgerow and dig fighting holes into the bank.', '{u} lock down the sunken lane.'],
  meadow: ['{u} secure the pasture and dig in along the hedges.', '{u} hold the orchard.'],
  field: ['{u} hold the open field, scraping shallow foxholes in the dirt.', '{u} claim the field and dig in where they can.'],
  hill: ['{u} dig in on the hilltop with a clear field of fire.'],
};
const TARGET = ['{u} zero in on {p}. Rounds are ready.', '{u} range their tube on {p}.', '{u} take bearings on {p} and wait for the order.'];

function fill(tpl, u, p) { return cap(tpl.replace(/\{u\}/g, u).replace(/\{p\}/g, p)); }

// Rewrite one log entry. Falls back to the plain text with friendlier unit names.
export function narrate(entry, tiles) {
  const tileOf = (id) => tiles.find((t) => t.id === id);
  const n = entry.n || 1;
  const text = entry.text;
  let m;

  if ((m = text.match(new RegExp(`^${UNIT_RE} (moved|stalked) to (\\w+)\\.$`)))) {
    const [, side, name, squad, verb, id] = m;
    const t = tileOf(id), k = kind(t), u = unitName(side, name, squad), p = pick(PLACE[k], n + 3);
    const crew = u.split(' ').slice(1).join(' ').replace(/ of squad.*/, '');
    if (verb === 'stalked') return fill(pick(STALK, n), u, p) + obj(t);
    const pool = UNIT_MOVE[crew] && n % 2 ? UNIT_MOVE[crew] : MOVE[k];
    return fill(pick(pool, n), u, p) + obj(t);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} scouted to (\\w+)(?:, adding (\\d+) Fog of War)?\\.$`)))) {
    const [, side, name, squad, id, fog] = m;
    const t = tileOf(id), u = unitName(side, name, squad);
    const extra = fog ? ` Orders get muddled as the platoon spreads out (${fog} Fog of War).` : '';
    return fill(pick(SCOUT[kind(t)], n), u, pick(PLACE[kind(t)], n)) + obj(t) + extra;
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} entered the board at (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id);
    return fill(pick(ENTER, n), unitName(side, name, squad), pick(PLACE[kind(t)], n));
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} took control of (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id);
    const pts = t && t.obj ? ` ${t.obj} objective point${t.obj > 1 ? 's' : ''} taken.` : '';
    return fill(pick(CONTROL[kind(t)], n), unitName(side, name, squad), '') + pts;
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} targeted (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id);
    return fill(pick(TARGET, n), unitName(side, name, squad), pick(PLACE[kind(t)], n));
  }
  if ((m = text.match(new RegExp(`^Platoon Guide guided ${UNIT_RE} to (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id);
    return `The platoon guide leads the ${unitName(side, name, squad)} to ${pick(PLACE[kind(t)], n)}.` + obj(t);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} shelled (\\w+), but no units were there\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id);
    return `${cap(unitName(side, name, squad))} shell ${pick(PLACE[kind(t)], n)}, but nobody is there.`;
  }
  // Attacks and everything else: keep the facts, swap in friendlier unit names and battle verbs.
  return text
    .replace(/ attacked /, () => pick([' open fire on ', ' engage ', ' trade shots with '], n))
    .replace(/ fired suppressing fire at /, () => pick([' rake ', ' pin down ', ' hose down '], n) + '')
    .replace(/ shelled /, ' drop mortar rounds on ')
    .replace(/: needs (\d+)\+, rolled ([\d, ]+)\. /, ' (needed $1+, rolled $2). ')
    .replace(/Hit! Suppressed\./, () => pick(['Hit! They hug the dirt, suppressed.', 'Hit! Heads down, they are suppressed.'], n))
    .replace(/Hit, but it was already suppressed\./, 'Hit, but they were already pinned down.')
    .replace(/Miss\./, () => pick(['Miss. Rounds snap overhead.', 'Miss. Dirt kicks up short.', 'Miss.'], n))
    .replace(new RegExp(`${UNIT_RE} lost a card \\(from [a-z ]+\\)\\.`), (_, side, name, squad) => pick([`The ${unitName(side, name, squad)} take a casualty.`, `A man goes down among the ${unitName(side, name, squad)}.`], n))
    .replace(new RegExp(`${UNIT_RE} had no cards left to lose and was removed from the board\\.`), (_, side, name, squad) => `The ${unitName(side, name, squad)} are wiped out and fall back off the field.`)
    .replace(new RegExp(UNIT_RE, 'g'), (_, side, name, squad) => unitName(side, name, squad))
    .replace(/^./, (c) => c.toUpperCase());
}

function obj(t) {
  return t && t.obj ? ` They are on a ${t.obj}-point objective.` : '';
}
