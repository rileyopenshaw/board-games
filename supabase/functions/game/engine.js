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

const S1_CARDS = {
  PlatoonSergeant: { D: 1 }, 'SquadLeader:A': { D: 1 }, 'SquadLeader:B': { D: 1 },
  'Rifleman:A': { D: 1, S: 4 }, 'Rifleman:B': { D: 1, S: 4 },
  'Scout:A': { D: 1, S: 2 }, 'Scout:B': { D: 1, S: 2 },
  FogOfWar: { D: 2, S: 8 },
};

export const SCENARIOS = {
  1: {
    name: 'La Raye',
    initiative: 'US',
    objectives: { US: { type: 'control', points: 5 }, DE: { type: 'control', points: 5 } },
    tiles: [
      { id: '2B', col: 0, row: 2, cover: 2, obj: 1 },
      { id: '16B', col: 0, row: 4, cover: 2, obj: 1 },
      { id: '6A', col: 0, row: 6, cover: 1, obj: 2, bld: 1 },
      { id: '17B', col: 1, row: 1, cover: 3, obj: 0 },
      { id: '13B', col: 1, row: 3, cover: 1, obj: 2, bld: 1 },
      { id: '3B', col: 1, row: 5, cover: 0, obj: 0 },
      { id: '7A', col: 2, row: 0, cover: 2, obj: 1 },
      { id: '12B', col: 2, row: 2, cover: 0, obj: 0 },
      { id: '8A', col: 2, row: 4, cover: 2, obj: 0 },
      { id: '4B', col: 3, row: 1, cover: 0, obj: 0 },
      { id: '5B', col: 3, row: 3, cover: 1, obj: 3, bld: 1 },
      { id: '11B', col: 3, row: 5, cover: 0, obj: 0 },
    ],
    control: [
      { tile: '2B', side: 'US', state: 'scouted' },
      { tile: '17B', side: 'US', state: 'scouted' },
      { tile: '8A', side: 'DE', state: 'scouted' },
      { tile: '5B', side: 'DE', state: 'controlled' },
    ],
    spawns: [
      { tile: '17B', side: 'US', filter: 'all' },
      { tile: '5B', side: 'DE', filter: 'all' },
    ],
    units: [
      { side: 'US', type: 'Rifleman', squad: 'A', tile: '17B' },
      { side: 'US', type: 'Rifleman', squad: 'B', tile: '17B' },
      { side: 'US', type: 'Scout', squad: 'A', tile: '17B' },
      { side: 'US', type: 'Scout', squad: 'B', tile: '17B' },
      { side: 'DE', type: 'Rifleman', squad: 'A', tile: '5B' },
      { side: 'DE', type: 'Rifleman', squad: 'B', tile: '5B' },
      { side: 'DE', type: 'Scout', squad: 'A', tile: '5B' },
      { side: 'DE', type: 'Scout', squad: 'B', tile: '5B' },
    ],
    cards: { US: S1_CARDS, DE: S1_CARDS },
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

function log(state, side, text, extra) {
  state.logSeq = (state.logSeq || state.log.length) + 1;
  const fx = takeFx(state) || {};
  state.log.push({ n: state.logSeq, round: state.round, side, text, ...fx, ...(extra || {}) });
  if (state.log.length > 400) state.log.splice(0, state.log.length - 400);
}

function drawCards(state, side, count, rng) {
  const p = state.players[side];
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (p.deck.length === 0) {
      if (p.discard.length === 0) break;
      p.deck = shuffle(p.discard.splice(0), rng);
      log(state, side, `${SIDE_NAME[side]} shuffled their discard pile into a new deck.`);
    }
    p.hand.push(p.deck.pop());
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
    if (id && id !== 'none') {
      removeFrom(state.players[side].hand, id);
      state.players[side].discard.push(id);
    }
  }
  state.phase = 'turn';
  state.active = state.initiative;
}

function endTurn(state, side, rng) {
  const p = state.players[side];
  p.discard.push(...p.hand.splice(0), ...p.play.splice(0));
  state.undo = [];
  log(state, side, `${SIDE_NAME[side]} ended their turn.`);
  state.turnsTaken += 1;
  if (state.turnsTaken >= 2) startRound(state, rng);
  else state.active = other(side);
}

function checkVictory(state) {
  if (state.winner) return;
  const results = {};
  for (const side of SIDES) {
    const o = state.objectives[side];
    if (o.type === 'control') results[side] = objectivePoints(state, side) >= o.points;
    else if (o.type === 'pin') results[side] = isPinned(state, other(side));
  }
  const winners = SIDES.filter((s) => results[s]);
  if (winners.length === 1) {
    const s = winners[0];
    const o = state.objectives[s];
    return finish(state, s, o.type === 'control' ? `${SIDE_NAME[s]} controls ${objectivePoints(state, s)} objective points.` : `${SIDE_NAME[other(s)]} has no Riflemen on the board.`);
  }
  if (winners.length === 2) {
    return bothPinnedWinner(state, 'Both sides met their objective at once.');
  }
  if (isPinned(state, 'US') && isPinned(state, 'DE')) {
    return bothPinnedWinner(state, 'Both sides are pinned.');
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
      removeFrom(p[zone], id);
      p.removed.push(id);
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
    removeFrom(p.hand, card.id);
    p.supply.push(card.id);
    log(state, side, `${SIDE_NAME[side]} hunkered down with ${cardLabel(card)} (returned to supply).`);
    pushUndo(state, snap);
    state.seq++;
    return state;
  }

  const actDef = ct.actions.find((a) => a.k === cmd.action);
  req(actDef, 'That card does not have that action.');
  const X = actDef.x;

  removeFrom(p.hand, card.id);
  p.play.push(card.id);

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
const SNAP_SKIP = ['log', 'undo', 'logSeq', 'seq'];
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
            removeFrom(p.supply, f);
            p.discard.push(f);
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
      for (const id of ids) {
        removeFrom(p.supply, id);
        p.discard.push(id);
      }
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
      for (const id of ids) {
        removeFrom(p.play, id);
        p.hand.push(id);
      }
      log(state, side, `${label} inspired: ${ids.map((id) => cardLabel(state.cards[id])).join(', ') || 'nothing'} returned to hand.`);
      break;
    }
    case 'recon': {
      const f = p.hand.find((id) => state.cards[id].type === 'FogOfWar');
      req(f, 'You need a Fog of War card in your hand to Recon.');
      removeFrom(p.hand, f);
      p.removed.push(f);
      drawCards(state, side, 1, rng);
      log(state, side, `${unitLabel(unit)} used Recon: a Fog of War card was removed from the game and a card drawn.`);
      break;
    }
    case 'conceal': {
      const op = state.players[opp];
      const f = op.supply.find((id) => state.cards[id].type === 'FogOfWar');
      if (f) {
        removeFrom(op.supply, f);
        op.discard.push(f);
        log(state, side, `${unitLabel(unit)} used Conceal: ${SIDE_NAME[opp]} takes a Fog of War card.`);
      } else log(state, side, `${unitLabel(unit)} used Conceal, but ${SIDE_NAME[opp]} has no Fog of War left in supply.`);
      break;
    }
    case 'control': {
      const t = unit.tile;
      req(tileMap(state)[t].obj, 'Only tiles worth objective points can be controlled.');
      req(!Object.values(state.units).some((u) => u.side === opp && u.tile === t), 'You cannot take control of a tile with an enemy unit on it.');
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
      removedCount: them.removed.length,
      deckCount: them.deck.length,
    },
    log: state.log.slice(-120),
  };
}
