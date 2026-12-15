// Turns plain battle-log facts into short scenes based on terrain, unit and action.
// The same entry always gets the same wording, so both players read the same story.

const ADJ = { US: 'American', Germany: 'German' };
const UNIT_RE = '(US|Germany) (Riflemen|Scouts|Machine Gunners|Mortar|Snipers)(?: ([ABC]))?';

function pick(list, n) { return list[Math.abs(n * 2654435761) % list.length]; }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Wording by terrain, falling back to the nearest kind when a table has no line for it
// (a village or church reads like the farm buildings, a riverbank like the pasture).
const NEAR = { village: 'farm', church: 'farm', river: 'meadow' };
const byKind = (table, k) => table[k] || table[NEAR[k]] || table.field;

export function unitName(side, name, squad) {
  const crew = { Riflemen: 'riflemen', Scouts: 'scouts', 'Machine Gunners': 'machine gunners', Mortar: 'mortar crew', Snipers: 'snipers' }[name];
  return `${ADJ[side]} ${crew}${squad ? ` of squad ${squad}` : ''}`;
}

function kind(t) {
  if (!t) return 'field';
  if (t.feat === 'village') return 'village';
  if (t.feat === 'church') return 'church';
  if (t.feat === 'river' || t.feat === 'bridge' || t.feat === 'footbridge') return 'river';
  if (t.bld) return 'farm';
  if (t.cover === 'hill') return 'hill';
  return ['field', 'meadow', 'hedge', 'woods'][t.cover] || 'field';
}

const PLACE = {
  farm: ['the farmhouse', 'the stone farm buildings', 'the farmyard', 'the cluster of houses'],
  woods: ['the woods', 'the dense trees', 'the forest edge', 'the dark stand of oaks'],
  hedge: ['the hedgerows', 'the sunken lane between the hedgerows', 'the bocage', 'the hedge-lined fields'],
  meadow: ['the hedged pasture', 'the orchard meadow', 'the cow pasture', 'the grassy paddock'],
  field: ['the open pasture', 'the exposed field', 'the open ground', 'the flat farmland'],
  hill: ['the hilltop', 'the high ground', 'the ridge'],
  village: ['the village street', 'the cluster of stone cottages', 'the hamlet', 'the narrow lane between the houses'],
  church: ['the church', 'the churchyard', 'the bell tower', 'the old stone church'],
  river: ['the riverbank', 'the stream', 'the reeds along the water', 'the canal bank'],
};

const MOVE = {
  farm: ['{u} dash between the farm buildings and drop behind a stone wall.', '{u} kick in a farmhouse door and clear the rooms one by one.', '{u} slip into the farmyard, rifles trained on the upstairs windows.'],
  woods: ['{u} push into the woods, moving tree to tree.', '{u} vanish under the canopy of {p}.', '{u} pick their way through the undergrowth of {p}.'],
  hedge: ['{u} squeeze through a gap in the hedgerow.', '{u} creep down the sunken lane, hedges towering on both sides.', '{u} hack through the bocage and come out in the next field.'],
  meadow: ['{u} cross the pasture, hugging the hedges.', '{u} move through the orchard, apples crunching underfoot.', '{u} hurry across the paddock past startled cows.'],
  field: ['{u} sprint across the open pasture, exposed the whole way.', '{u} crawl along a cattle track through the long grass, heads down.', '{u} cross the open ground in short rushes.'],
  hill: ['{u} scramble up the slope and take the high ground.', '{u} climb the ridge and look out over the fields below.'],
  village: ['{u} move house to house down the village street.', '{u} slip between the cottages, covering every window.', '{u} kick open a door and push through a back garden.'],
  church: ['{u} dash across the churchyard between the gravestones.', '{u} push into the church, boots loud on the flagstones.'],
  river: ['{u} wade the stream, rifles held over their heads.', '{u} slide down the muddy bank and splash across.', '{u} cross at the bridge, running hard.'],
};
const UNIT_MOVE = {
  'machine gunners': ['{u} haul their gun into {p} and set up the bipod.', '{u} lug the heavy gun and ammo boxes into {p}.'],
  'mortar crew': ['{u} drag the tube and baseplate into {p}.', '{u} hump the mortar and shells into {p}.'],
};
const SCOUT = {
  farm: ['{u} creep up to the farmhouse and peer through the shutters.', '{u} check the barns and outbuildings and wave the platoon forward.'],
  woods: ['{u} slip into the woods and mark a path through the trees.', '{u} edge through the trees, listening for movement.'],
  hedge: ['{u} glass the hedgerows with binoculars, then signal all clear.', '{u} find a hidden gap in the bocage and mark it.'],
  meadow: ['{u} sweep the pasture and mark it safe.', '{u} scout the orchard, checking behind every trunk.'],
  field: ['{u} crawl through the long grass to scout the far edge of the field.', '{u} dart across the open field and signal from a ditch.'],
  hill: ['{u} crest the hill and scan the countryside.'],
  village: ['{u} creep down the lane, checking doorways and lofts.', '{u} peer around a cottage corner and wave the platoon on.'],
  church: ['{u} climb the bell tower for a look across the fields.', '{u} check the church and signal it clear.'],
  river: ['{u} scout the riverbank for a crossing point.', '{u} test the ford and mark a way across.'],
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
  village: ['{u} fortify the houses and knock firing holes through the walls.', '{u} hold the village, a man in every upstairs window.'],
  church: ['{u} take the church and post a spotter in the bell tower.', '{u} hold the churchyard behind the stone wall.'],
  river: ['{u} dig in along the bank and cover the crossing.', '{u} hold the bridge.'],
};
const TARGET = ['{u} zero in on {p}. Rounds are ready.', '{u} range their tube on {p}.', '{u} take bearings on {p} and wait for the order.'];

function fill(tpl, u, p) { return cap(tpl.replace(/\{u\}/g, u).replace(/\{p\}/g, p)); }

// Rewrite one log entry. Falls back to the plain text with friendlier unit names.
export function narrate(entry, tiles) {
  const tileOf = (id) => tiles.find((t) => t.id === id);
  const n = entry.n || 1;
  const text = entry.text;
  let m;

  const ctx = entry.ctx;
  const enemyAdjOf = (side) => (side === 'US' ? 'German' : 'American');

  if ((m = text.match(new RegExp(`^${UNIT_RE} (moved|stalked|scouted) to (\\w+)(?:, adding (\\d+) Fog of War)?\\.$`)))) {
    const [, side, name, squad, verb, id, fog] = m;
    const u = unitName(side, name, squad);
    const story = ctx ? moveStory({ verb, u, crewKey: name, side, ctx, tileOf, n }) : null;
    const fogNote = fog ? ` Orders get muddled as the platoon spreads out (${fog} Fog of War).` : '';
    if (story) return story + fogNote;
    const t = tileOf(id), k = kind(t), p = pick(PLACE[k], n + 3);
    if (verb === 'scouted') return fill(pick(SCOUT[k], n), u, p) + obj(t) + fogNote;
    if (verb === 'stalked') return fill(pick(STALK, n), u, p) + obj(t);
    const crew = u.split(' ').slice(1).join(' ').replace(/ of squad.*/, '');
    const pool = UNIT_MOVE[crew] && n % 2 ? UNIT_MOVE[crew] : MOVE[k];
    return fill(pick(pool, n), u, p) + obj(t);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} entered the board at (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id), u = unitName(side, name, squad), p = pick(PLACE[kind(t)], n);
    if (ctx && ctx.enemies && ctx.enemies.length) return `${cap(u)} arrive at ${p} and walk straight into a firefight with ${group(ctx.enemies, enemyAdjOf(side))}.`;
    return fill(pick(ENTER, n), u, p);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} radioed intelligence from (\\w+): it is now worth (\\d+) objective points\\.$`)))) {
    const [, side, name, squad, , pts] = m;
    return pick([`${cap(unitName(side, name, squad))} crouch over the radio set and pass the prisoners' answers back to division. The position is now worth ${pts} objective points.`, `${cap(unitName(side, name, squad))} get through to headquarters with fresh intelligence. The position is now worth ${pts} objective points.`], n);
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} took control of (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id), k = kind(t), u = unitName(side, name, squad), p = pick(PLACE[k], n);
    const pts = t && t.obj ? ` ${t.obj} objective point${t.obj > 1 ? 's' : ''} taken.` : '';
    const cover = ctx && ctx.friends && ctx.friends.length ? ` ${cap(group(ctx.friends, ''))} cover them as they work.` : '';
    if (ctx && ctx.flipped) {
      const foe = enemyAdjOf(side);
      return pick([`${cap(u)} tear down the ${foe} flag at ${p} and raise their own.`, `${cap(u)} drive the last ${foe} stragglers out of ${p} and claim it.`, `${cap(u)} retake ${p}. The ${foe} hold on it is broken.`], n) + cover + pts;
    }
    return fill(pick(CONTROL[k], n), u, '') + cover + pts;
  }
  if ((m = text.match(new RegExp(`^${UNIT_RE} targeted (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id), u = unitName(side, name, squad), p = pick(PLACE[kind(t)], n);
    let tail = '';
    if (ctx && ctx.enemies && ctx.enemies.length) tail += ` ${cap(group(ctx.enemies, enemyAdjOf(side)))} are bunched up there.`;
    if (ctx && ctx.friends && ctx.friends.length) tail += ` Dangerously close to their own ${group(ctx.friends, '')}.`;
    return fill(pick(TARGET, n), u, p) + tail;
  }
  if ((m = text.match(new RegExp(`^Platoon Guide guided ${UNIT_RE} to (\\w+)\\.$`)))) {
    const [, side, name, squad, id] = m;
    const t = tileOf(id);
    const u = unitName(side, name, squad);
    const story = ctx ? moveStory({ verb: 'moved', u, crewKey: name, side, ctx, tileOf, n }) : null;
    return `The platoon guide takes charge. ` + (story || `He leads the ${u} to ${pick(PLACE[kind(t)], n)}.` + obj(t));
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
    const nums = ` (needed ${need}+, rolled ${rolled.split(', ').map((r) => (r === '0' ? '10' : r)).join(', ')})`;
    let open;
    if (verb === 'shelled') open = pick(['{a} walk mortar rounds onto {t}', '{a} drop a salvo on {t}', 'Mortar rounds whistle down on {t}'], n);
    else if (verb.startsWith('fired')) open = pick(['{a} rake {t} with long bursts', '{a} pin down {t} with a wall of fire', '{a} hose down {t}'], n);
    else if (aName === 'Snipers') open = pick(['{a} take aim at {t}', 'A rifle cracks from cover as {a} pick out {t}'], n);
    else open = pick(['{a} open fire on {t}', '{a} engage {t}', '{a} trade shots with {t}'], n);
    open = cap(open.replace('{a}', A).replace('{t}', T)) + (ctx ? fireSetting(ctx, tileOf, n) : '') + nums + '.';
    let after;
    const tk = ctx ? kind(tileOf(ctx.to)) : 'field';
    const open0 = ctx ? ctx.cover === 0 : false;
    if (/^Miss/.test(result)) after = pick(byKind({
      farm: ['Bullets chew into the stone walls, but nobody is hit.', 'Glass shatters and plaster sprays, but the men inside are unhurt.', 'Rounds smack into the barn timbers. All miss.'],
      woods: ['Bark and splinters fly from the trees. Nobody is hit.', 'The shots thud into tree trunks.', 'Branches snap overhead, but every shot misses.'],
      hedge: ['Leaves and splinters fly from the hedge, but nobody is hit.', 'The hedgerow soaks up every round.', 'Rounds snap overhead and thud into the earth bank.'],
      meadow: ['Clods of turf kick up short. Nobody is hit.', 'Rounds snap overhead and thud into the grass.', 'Every shot goes wide.'],
      field: ['Dirt kicks up short. The men flatten into the furrows.', 'Rounds snap through the long grass just over their heads.', 'Every shot goes wide.'],
      hill: ['Rounds kick up dust along the slope. All miss.', 'Firing at the hill, every shot goes high.'],
    }, tk), n);
    else if (/already suppressed/.test(result)) after = `Hit, but the ${T} were already flat in the dirt.`;
    else if (/Suppressed/.test(result)) after = pick([`Hit! The ${T} hug the mud and cannot lift their heads.`, `Hit! Tracers skip over the ${T}, and nobody dares move.`, `Hit! The ${T} are pinned, faces pressed into the dirt.`], n);
    else if (/removed from the board/.test(result)) after = pick([`Hit! The ${T} are cut to pieces. The last survivors drag their wounded back off the field.`, `Hit! That was the last of the ${T}. Nobody is left standing at their position.`], n);
    else if (verb === 'shelled') after = pick([`Hit! The shell lands square among the ${T}. When the smoke clears, one of them is gone.`, `Hit! Shrapnel tears through the ${T}. A man is thrown into the ditch, bleeding badly.`, `Hit! The blast lifts a man off his feet. The ${T} scream for a medic.`], n);
    else if (aName === 'Snipers') after = pick([`Hit! One of the ${T} drops without a sound, shot through the head.`, `Hit! A man among the ${T} jerks back and does not move again.`], n);
    else if (open0) after = pick([`Hit! A burst catches the ${T} in the open. One man spins and goes down screaming.`, `Hit! One of the ${T} takes a round in the chest and crumples into the dirt.`, `Hit! A bullet finds the ${T}' point man. He is dead before he hits the ground.`], n);
    else after = pick(byKind({
      farm: [`Hit! A round punches through a window and one of the ${T} falls back from it, bleeding.`, `Hit! One of the ${T} is caught in a doorway and drops in a spray of plaster.`],
      woods: [`Hit! One of the ${T} is hit behind a tree trunk and slides down it, clutching his neck.`, `Hit! A man among the ${T} cries out and falls into the ferns.`],
      hedge: [`Hit! One of the ${T} clutches his gut and slumps against the hedge. Someone yells for a medic.`, `Hit! A round tears through the hedge and one of the ${T} topples into the ditch.`],
      meadow: [`Hit! One of the ${T} is knocked flat in the grass and does not get up.`, `Hit! A man among the ${T} drops, his rifle cartwheeling away.`],
      field: [`Hit! One of the ${T} takes a round in the chest and crumples into the dirt.`],
      hill: [`Hit! One of the ${T} is hit and rolls down the slope.`, `Hit! A man on the hill jerks back and falls among the rocks.`],
    }, tk), n);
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
  if ((m = text.match(/^(US|Germany) took back their initiative card\.$/))) return `The ${ADJ[m[1]]} commander tears up the plan and starts over.`;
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
    return `${side ? ADJ[side] + ' ' : ''}${qty}${word}${lm[2] ? ` of squad ${lm[2]}` : ''}`.replace(/^(American|German) a /, (x, a) => (a === 'American' ? 'an American ' : 'a German ')).replace(/^(American|German) /, (x) => (side ? 'the ' + x : x));
  });
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0];
}

// Where a shot happens: range, the target's ground, uphill or downhill.
function fireSetting(ctx, tileOf, n) {
  const tt = tileOf(ctx.to), at = ctx.from ? tileOf(ctx.from) : null;
  const p = pick(PLACE[kind(tt)], n + 1);
  let s = '';
  if (ctx.range === 0) s = ` at point-blank range in ${p}`;
  else if (ctx.range >= 2) s = ` at long range in ${p}`;
  else s = ` in ${p}`;
  if (at && tt && at.cover !== 'hill' && tt.cover === 'hill') s += ', firing uphill';
  else if (at && tt && at.cover === 'hill' && tt.cover !== 'hill') s += ', firing down from the high ground';
  if (ctx.cover >= 3) s += ', where they are well dug in';
  else if (ctx.cover === 0) s += ', caught in the open';
  return s;
}

// A movement scene that knows where the unit came from and who is waiting there.
function moveStory({ verb, u, crewKey, side, ctx, tileOf, n }) {
  u = String(u);
  const foe = side === 'US' ? 'German' : 'American';
  const to = tileOf(ctx.to), from = ctx.from ? tileOf(ctx.from) : null;
  if (!to) return null;
  const k = kind(to), p = pick(PLACE[k], n + 3);
  const fromK = from ? kind(from) : null;
  // Only the tiles the unit left, crossed and reached matter to the story.
  const E = ctx.enemies || [], F = ctx.friends || [], LE = ctx.leftEnemies || [];
  const parts = [];

  const extra = [];
  if (LE.length && from && ctx.from !== ctx.to) { parts.push(`${cap(u)} break contact with the ${group(LE, foe)} in ${pick(PLACE[fromK], n)} and pull back.`); u = 'they'; }

  if (E.length) {
    const e = group(E, foe);
    let line;
    if (verb === 'stalked') line = pick([`{u} creep into {p} right under the noses of the ${e}.`, `{u} slip into {p} while the ${e} look the other way.`], n);
    else if (verb === 'scouted') line = pick([`{u} stumble onto the ${e} while checking {p}. Too late to back out now.`, `{u} push into {p} and find the ${e} waiting for them.`], n);
    else line = byKind({
      farm: pick([`{u} storm {p} with the ${e} still inside. It becomes a brutal room-to-room fight.`, `{u} burst through the farmyard gate and come face to face with the ${e}.`], n),
      woods: pick([`{u} push into {p} and run straight into the ${e}. Muzzle flashes light up the gloom between the trees.`, `{u} and the ${e} collide in {p}, close enough to hear each other shouting.`], n),
      hedge: pick([`{u} crash through the hedge and land almost on top of the ${e} on the other side.`, `{u} fight their way into {p}, the ${e} just one hedge away.`], n),
      meadow: pick([`{u} charge across {p} straight at the ${e}, with nowhere to hide.`, `{u} rush the ${e} across {p}.`], n),
      field: pick([`{u} charge across {p} straight at the ${e}, completely exposed.`, `{u} run at the ${e} across the open pasture, bullets kicking up turf around them.`], n),
      hill: pick([`{u} charge up the slope into the ${e} holding the high ground.`, `{u} fight their way up the hill toward the ${e}.`], n),
    }, k);
    parts.push(fill(line, u, p));
  } else {
    let line;
    const up = from && fromK !== 'hill' && k === 'hill', down = from && fromK === 'hill' && k !== 'hill', ridge = from && fromK === 'hill' && k === 'hill';
    if (up) line = pick(['{u} climb the slope to {p}, lungs burning.', '{u} scramble uphill and take {p}.'], n);
    else if (down) line = pick(['{u} slide down the slope into {p}.', '{u} come down off the high ground into {p}.'], n);
    else if (ridge) line = '{u} move along the ridge to {p}.';
    else if (verb === 'scouted') line = pick(SCOUT[k], n);
    else if (verb === 'stalked') line = pick(STALK, n);
    else {
      const crew = { 'Machine Gunners': 'machine gunners', Mortar: 'mortar crew' }[crewKey];
      line = crew && n % 2 ? pick(UNIT_MOVE[crew], n) : pick(MOVE[k], n);
    }
    parts.push(fill(line, u, p));
    if (ctx.path && ctx.path.length > 1) extra.push([5, `They pass through ${pick(PLACE[kind(tileOf(ctx.path[0]))], n + 5)} on the way.`]);
    const cf = from ? (from.cover === 'hill' ? 2 : from.cover) : null, ct = to.cover === 'hill' ? 2 : to.cover;
    if (cf !== null && cf - ct >= 2) extra.push([4, pick(['They leave good cover behind and feel exposed.', 'Out of cover now, every man feels naked.'], n)]);
    else if (cf !== null && ct - cf >= 2) extra.push([4, pick(['They finally have solid cover.', 'Good cover at last. They catch their breath.'], n)]);
  }
  if (F.length) extra.push([2, pick([`They join the ${group(F, '')} already there.`, `The ${group(F, '')} wave them in.`], n)]);
  if (to.obj && !E.length) extra.push([3, `This ground is worth ${to.obj} objective point${to.obj > 1 ? 's' : ''}.`]);
  extra.sort((a, b) => a[0] - b[0]);
  return parts.concat(extra.slice(0, 2).map((x) => x[1])).join(' ');
}

// [{type:'Rifleman'},{type:'Scout'}] -> "German riflemen and scouts"
const PLURAL = { Rifleman: 'riflemen', Scout: 'scouts', MachineGunner: 'machine gunners', Mortar: 'mortar crew', Sniper: 'snipers' };
function group(list, adj) {
  const kinds = [...new Set(list.map((u) => PLURAL[u.type]))];
  const words = kinds.length > 1 ? kinds.slice(0, -1).join(', ') + ' and ' + kinds.at(-1) : kinds[0];
  return (adj ? adj + ' ' : '') + words;
}

function obj(t) {
  return t && t.obj ? ` They are on a ${t.obj}-point objective.` : '';
}

// Lead-in for an action that a Squad Leader's Inspire made possible, used when a catch-up
// tells the two together.
export function inspireLead(entry) {
  const m = entry.text.match(/^(.+?) inspired: (.+) returned to hand\.$/);
  if (!m) return '';
  const [, label, list] = m;
  const side = entry.side === 'US' ? 'US' : 'Germany';
  const lm = label.match(/^Squad Leader(?: ([ABC]))?$/);
  const who = lm ? `The ${ADJ[side]} leader of squad ${lm[1]}` : `The ${ADJ[side]} ${label.toLowerCase()}`;
  const units = describeCards(list, true);
  const n = entry.n || 0;
  const lines = [
    `${who} barks at the ${units} to get up, the fight is not over.`,
    `${who} grabs the ${units} by the webbing and points them back at the enemy.`,
    `${who} runs the line under fire, shouting until the ${units} are back on their feet.`,
    `${who} slaps a helmet and roars an order, and the ${units} go again.`,
  ];
  return lines[n % lines.length];
}
