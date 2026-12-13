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
  // ---- combat
  if ((m = text.match(new RegExp(`^${UNIT_RE} (attacked|fired suppressing fire at|shelled) ${UNIT_RE}: needs (\\d+)\\+, rolled ([\\d, ]+)\\. (.*)$`)))) {
    const [, aSide, aName, aSq, verb, tSide, tName, tSq, need, rolled, result] = m;
    const A = unitName(aSide, aName, aSq), T = unitName(tSide, tName, tSq);
    const nums = ` (needed ${need}+, rolled ${rolled})`;
    let open;
    if (verb === 'shelled') open = pick(['{a} walk mortar rounds onto {t}', '{a} drop a salvo on {t}', 'Mortar rounds whistle down on {t}'], n);
    else if (verb.startsWith('fired')) open = pick(['{a} rake {t} with long bursts', '{a} pin down {t} with a wall of fire', '{a} hose down {t}'], n);
    else if (aName === 'Snipers') open = pick(['{a} take aim at {t}', 'A rifle cracks from cover as {a} pick out {t}'], n);
    else open = pick(['{a} open fire on {t}', '{a} engage {t}', '{a} trade shots with {t}'], n);
    open = cap(open.replace('{a}', A).replace('{t}', T)) + nums + '.';
    let after;
    if (/^Miss/.test(result)) after = pick(['Rounds snap overhead and thud into the earth.', 'Dirt kicks up short. They keep their heads down.', 'Every shot goes wide.', 'Splinters fly from the hedge, but nobody is hit.'], n);
    else if (/already suppressed/.test(result)) after = `Hit, but the ${T} were already flat in the dirt.`;
    else if (/Suppressed/.test(result)) after = pick([`Hit! The ${T} hug the mud and cannot lift their heads.`, `Hit! Tracers skip over the ${T}, and nobody dares move.`, `Hit! The ${T} are pinned, faces pressed into the dirt.`], n);
    else if (/removed from the board/.test(result)) after = pick([`Hit! The ${T} are cut to pieces. The last survivors drag their wounded back off the field.`, `Hit! That was the last of the ${T}. Nobody is left standing at their position.`], n);
    else if (verb === 'shelled') after = pick([`Hit! The shell lands square among the ${T}. When the smoke clears, one of them is gone.`, `Hit! Shrapnel tears through the ${T}. A man is thrown into the ditch, bleeding badly.`, `Hit! The blast lifts a man off his feet. The ${T} scream for a medic.`], n);
    else if (aName === 'Snipers') after = pick([`Hit! One of the ${T} drops without a sound, shot through the head.`, `Hit! A man among the ${T} jerks back and does not move again.`], n);
    else after = pick([`Hit! One of the ${T} takes a round in the chest and crumples into the mud.`, `Hit! A burst catches the ${T} in the open. One man spins and goes down screaming.`, `Hit! A bullet finds the ${T}' point man. He is dead before he hits the ground.`, `Hit! One of the ${T} clutches his gut and slumps against the hedge. Someone yells for a medic.`], n);
    return `${open} ${after}`;
  }

  // ---- command and support cards
  const SIDE_OF = entry.side === 'US' ? 'US' : entry.side === 'DE' ? 'Germany' : null;
  const leader = (label) => {
    const lm = label.match(/^(Platoon Sergeant|Platoon Guide|Squad Leader)(?: ([ABC]))?$/);
    if (!lm) return label;
    const adj = SIDE_OF ? ADJ[SIDE_OF] + ' ' : '';
    return lm[1] === 'Squad Leader' ? `The leader of ${adj}squad ${lm[2]}` : `The ${adj}${lm[1].toLowerCase()}`;
  };
  if ((m = text.match(/^(.+?) bolstered: (.+)\.$/))) {
    const [, label, list] = m;
    if (list === 'nothing') return `${leader(label)} calls for reinforcements, but nobody comes.`;
    const who = describeCards(list);
    return pick([`${leader(label)} radios battalion. ${cap(who)} ${who.includes(' and ') || /^\d|^two|^three/.test(who) ? 'are' : 'is'} sent up to the line.`, `${leader(label)} rounds up stragglers from the rear: ${who}.`, `${leader(label)} calls up reinforcements: ${who} move forward.`], n);
  }
  if ((m = text.match(/^(.+?) drew (\d+) cards?\.$/))) {
    const [, label, d] = m;
    return pick([`${leader(label)} barks orders down the line, and the platoon surges into action (${d} card${d === '1' ? '' : 's'} drawn).`, `${leader(label)} runs from foxhole to foxhole, getting the men moving (${d} card${d === '1' ? '' : 's'} drawn).`], n);
  }
  if ((m = text.match(/^(.+?) inspired: (.+) returned to hand\.$/))) {
    const [, label, list] = m;
    if (list === 'nothing') return `${leader(label)} shouts encouragement, but nobody answers.`;
    return pick([`${leader(label)} stands up under fire and waves the ${describeCards(list, true)} forward again.`, `${leader(label)} shouts the ${describeCards(list, true)} back to their feet for another push.`], n);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} used Recon: .*$`)))) {
    const [, side, name, squad] = m;
    return pick([`The ${unitName(side, name, squad)} run a message back to headquarters, and the confusion clears (1 Fog of War removed, 1 card drawn).`, `The ${unitName(side, name, squad)} reestablish contact with the platoon on the radio (1 Fog of War removed, 1 card drawn).`], n);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} used Conceal(, but .+)?: ?(.*)$`))) || (m = text.match(new RegExp(`^${UNIT_RE} used Conceal(, but .+)\\.$`)))) {
    const [, side, name, squad, none] = m;
    const enemy = side === 'US' ? 'German' : 'American';
    if (none) return `The ${unitName(side, name, squad)} try to sow confusion, but the ${enemy} lines are already in chaos.`;
    return pick([`The ${unitName(side, name, squad)} cut ${enemy} phone lines and light smoke. ${enemy} orders go astray (1 Fog of War added).`, `The ${unitName(side, name, squad)} feed false movements to the ${enemy}s, who chase shadows (1 Fog of War added).`], n);
  }
  if ((m = text.match(/^(US|Germany) hunkered down with (.+) \(returned to supply\)\.$/))) {
    const [, side, label] = m;
    const who = cap(describeCards(label, false, side));
    return pick([`${who} finds a deep ditch and stays down (returned to supply).`, `${who} heads to the rear to wait it out (returned to supply).`], n);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} recovered from suppression`)))) {
    const [, side, name, squad] = m;
    return pick([`The ${unitName(side, name, squad)} shake off the shock, check their weapons and get ready to fight again.`, `A sergeant kicks the ${unitName(side, name, squad)} back into action. They are ready again.`], n);
  }
  if ((m = text.match(/^(US|Germany) ended their turn\.$/))) return `${ADJ[m[1]]} orders are carried out. The ${ADJ[m[1]]}s wait for the enemy's move.`;
  if ((m = text.match(/^(US|Germany) (chose an|changed their) initiative card\.$/))) return m[2] === 'chose an' ? `The ${ADJ[m[1]]} commander makes a plan.` : `The ${ADJ[m[1]]} commander changes the plan.`;
  if ((m = text.match(/^(US|Germany) took back their last action\.$/))) return `The ${ADJ[m[1]]} commander countermands the last order.`;
  if ((m = text.match(/^(US|Germany) shuffled their discard pile into a new deck\.$/))) return `The ${ADJ[m[1]]} platoon regroups (discard pile shuffled into a new deck).`;
  if ((m = text.match(/^Round (\d+) begins/))) return `Round ${m[1]}. ${pick(['Mist hangs low over the hedgerows.', 'Artillery rumbles somewhere to the north.', 'The smell of cordite drifts across the fields.', 'A church bell tolls in the distance.', 'Smoke rises from a burning farmhouse.', 'Somewhere a dog is barking at the guns.'], n)} Both sides draw 4 cards.`;

  // Anything else: keep the facts, swap in friendlier unit names.
  return text.replace(new RegExp(UNIT_RE, 'g'), (_, side, name, squad) => unitName(side, name, squad)).replace(/^./, (c) => c.toUpperCase());
}

// "Rifleman A, Rifleman A, Scout B" -> "two riflemen of squad A and a scout of squad B"
const CARD_WORD = { 'Rifleman': ['rifleman', 'riflemen'], 'Scout': ['scout', 'scouts'], 'Machine Gunner': ['machine gunner', 'machine gunners'], 'Sniper': ['sniper', 'snipers'], 'Mortar': ['mortar team', 'mortar teams'], 'Platoon Sergeant': ['platoon sergeant', 'platoon sergeants'], 'Platoon Guide': ['platoon guide', 'platoon guides'], 'Squad Leader': ['squad leader', 'squad leaders'], 'Fog of War': ['confused messenger', 'confused messengers'] };
const NUMW = ['no', 'a', 'two', 'three', 'four', 'five', 'six'];
function describeCards(list, plural = false, side = null) {
  const counts = {};
  for (const raw of list.split(', ')) counts[raw] = (counts[raw] || 0) + 1;
  const parts = Object.entries(counts).map(([label, c]) => {
    const lm = label.match(/^(.+?)(?: ([ABC]))?$/);
    const w = CARD_WORD[lm[1]] || [lm[1].toLowerCase(), lm[1].toLowerCase()];
    const word = c > 1 || plural ? w[1] : w[0];
    const qty = plural ? '' : (NUMW[c] || c) + ' ';
    return `${side ? ADJ[side] + ' ' : ''}${qty}${word}${lm[2] ? ` of squad ${lm[2]}` : ''}`.replace(/^(American|German) a /, 'an $1 ').replace(/^(American|German) /, (x) => (side ? 'the ' + x : x));
  });
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0];
}

function obj(t) {
  return t && t.obj ? ` They are on a ${t.obj}-point objective.` : '';
}
