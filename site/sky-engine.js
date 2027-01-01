// Sky Team rules engine. Shared by the page (site/sky-engine.js) and the server
// (supabase/functions/sky/engine.js must be an exact copy).
// Seat 0 is the Pilot (blue), seat 1 the Co-Pilot (orange). Dice behind the screens live in game.dice,
// never in pub. Everything in pub is public.

export class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };

// ---------------------------------------------------------------- scenarios
// Altitude tracks: who places first each round, and where a Reroll token waits. The last entry is touchdown.
const ALT_A = [
  { alt: 6000, first: 0, reroll: true }, { alt: 5000, first: 1 }, { alt: 4000, first: 0 }, { alt: 3000, first: 1 },
  { alt: 2000, first: 0, reroll: true }, { alt: 1000, first: 1 }, { alt: 0, first: 0 },
];
// Approach tracks: index 0 is where you start, the last space is the airport. planes: tokens at setup.
export const SCENARIOS = {
  YUL: { code: 'YUL', name: 'Montréal-Trudeau', level: 'green', alt: ALT_A, track: [0, 0, 1, 2, 1, 3, 2].map((planes) => ({ planes })), modules: [], blurb: 'Your first flight. The sun is rising over the snow and the St. Lawrence River. Perfect conditions for a smooth landing.' },
};
export const SCENARIO_LIST = Object.keys(SCENARIOS);

// ---------------------------------------------------------------- the control panel
// who: 0 pilot only, 1 co-pilot only, 'any' either. ok(v): the values allowed there.
export const SPACES = {
  axisP: { who: 0, group: 'axis', label: 'Axis', ok: () => true },
  axisC: { who: 1, group: 'axis', label: 'Axis', ok: () => true },
  engP: { who: 0, group: 'eng', label: 'Engines', ok: () => true },
  engC: { who: 1, group: 'eng', label: 'Engines', ok: () => true },
  radioP: { who: 0, group: 'radio', label: 'Radio', ok: () => true },
  radioC1: { who: 1, group: 'radio', label: 'Radio', ok: () => true },
  radioC2: { who: 1, group: 'radio', label: 'Radio', ok: () => true },
  gear0: { who: 0, group: 'gear', k: 0, label: 'Landing Gear 1/2', ok: (v) => v === 1 || v === 2 },
  gear1: { who: 0, group: 'gear', k: 1, label: 'Landing Gear 3/4', ok: (v) => v === 3 || v === 4 },
  gear2: { who: 0, group: 'gear', k: 2, label: 'Landing Gear 5/6', ok: (v) => v === 5 || v === 6 },
  flap0: { who: 1, group: 'flap', k: 0, label: 'Flaps 1/2', ok: (v) => v === 1 || v === 2 },
  flap1: { who: 1, group: 'flap', k: 1, label: 'Flaps 2/3', ok: (v) => v === 2 || v === 3 },
  flap2: { who: 1, group: 'flap', k: 2, label: 'Flaps 3/4', ok: (v) => v === 3 || v === 4 },
  flap3: { who: 1, group: 'flap', k: 3, label: 'Flaps 4/5', ok: (v) => v === 4 || v === 5 },
  brake0: { who: 0, group: 'brake', k: 0, label: 'Brakes 2', ok: (v) => v === 2 },
  brake1: { who: 0, group: 'brake', k: 1, label: 'Brakes 4', ok: (v) => v === 4 },
  brake2: { who: 0, group: 'brake', k: 2, label: 'Brakes 6', ok: (v) => v === 6 },
  conc0: { who: 'any', group: 'conc', label: 'Concentration', ok: () => true },
  conc1: { who: 'any', group: 'conc', label: 'Concentration', ok: () => true },
  conc2: { who: 'any', group: 'conc', label: 'Concentration', ok: () => true },
};
export const SPACE_IDS = Object.keys(SPACES);
export const ROLE = ['Pilot', 'Co-Pilot'];
const BRAKE_AT = [1.5, 2.5, 4.5, 6.5]; // the red marker after 0, 1, 2 or 3 brakes
export const brakeMark = (pub) => BRAKE_AT[pub.brakes];
export const blueMark = (pub) => 4.5 + pub.gear.filter(Boolean).length;
export const orangeMark = (pub) => 8.5 + pub.flaps.filter(Boolean).length;
export const finalRound = (pub) => pub.round === pub.alt.length - 1;
export const airport = (pub) => pub.track.length - 1;

const roll = (rng) => 1 + Math.floor(rng() * 6);
const log = (pub, e) => { pub.seq++; pub.log.push({ n: pub.seq, ...e }); };

export function newGame(seats, scenario = 'YUL', rng = Math.random) {
  const sc = SCENARIOS[scenario] || fail('Unknown airport.');
  const pub = {
    seats, scenario: sc.code, attempt: 1, seq: 0, log: [],
    alt: sc.alt.map((a) => ({ ...a })), track: sc.track.map((t) => t.planes), pos: 0, round: 0,
    axis: 0, gear: [false, false, false], flaps: [false, false, false, false], brakes: 0, coffee: 0, rerolls: 0,
    spaces: {}, left: [4, 4], turn: sc.alt[0].first, phase: 'brief', ready: [false, false], reroll: null,
    speed: null, result: null,
  };
  const game = { pub, dice: [[], []] };
  startRound(game, rng);
  return game;
}
export function restart(game, rng = Math.random) {
  const att = game.pub.attempt + 1, seats = game.pub.seats;
  const g = newGame(seats, game.pub.scenario, rng);
  g.pub.attempt = att;
  g.pub.seq = game.pub.seq; g.pub.log = [];
  log(g.pub, { t: 'attempt', attempt: att });
  game.pub = g.pub; game.dice = g.dice;
  return game;
}

function startRound(game, rng) {
  const { pub } = game, a = pub.alt[pub.round];
  if (a.reroll && !a.rerollTaken) { a.rerollTaken = true; pub.rerolls++; }
  pub.spaces = {}; pub.left = [4, 4]; pub.turn = a.first; pub.phase = 'place'; pub.ready = [true, true]; pub.reroll = null; pub.speed = null;
  // The dice roll as soon as the round starts: no waiting for both pilots to tap.
  game.dice = [[0, 0, 0, 0].map(() => roll(rng)), [0, 0, 0, 0].map(() => roll(rng))];
  log(pub, { t: 'round', round: pub.round, alt: a.alt, first: a.first, rerolls: pub.rerolls });
  log(pub, { t: 'rolled' });
  checkStuck(game);
}

// The values a die can become with the coffee on the panel.
export function reach(v, coffee) { const out = []; for (let x = Math.max(1, v - coffee); x <= Math.min(6, v + coffee); x++) out.push(x); return out; }

// Can this seat put value v on this space right now (ignoring coffee)?
export function canPlace(pub, seat, id, v) {
  const s = SPACES[id];
  if (!s || pub.spaces[id]) return false;
  if (s.who !== 'any' && s.who !== seat) return false;
  if (!s.ok(v)) return false;
  if (s.group === 'flap' && s.k > 0 && !pub.flaps[s.k - 1]) return false;
  if (s.group === 'brake' && s.k > pub.brakes) return false;
  return true;
}
// Every space a die of value v can go to, and the coffee it costs there (the cheapest way).
export function options(pub, seat, v) {
  const out = [];
  for (const id of SPACE_IDS) {
    let best = null;
    for (const x of reach(v, pub.coffee)) if (canPlace(pub, seat, id, x)) { const c = Math.abs(x - v); if (best == null || c < best) best = c; }
    if (best != null) out.push({ id, cost: best });
  }
  return out;
}
export function waitingOn(pub) {
  if (pub.phase === 'brief') return [0, 1].filter((s) => !pub.ready[s]);
  if (pub.phase === 'place') return [pub.turn];
  if (pub.phase === 'reroll') return [0, 1].filter((s) => !pub.reroll.done[s]);
  return [];
}
function lose(pub, reason, code) { pub.phase = 'over'; pub.result = { win: false, reason, code }; log(pub, { t: 'over', win: false, reason, code }); }

export function act(game, seat, cmd, rng = Math.random) {
  const { pub } = game;
  if (pub.phase === 'over') fail('This flight is over.');
  if (cmd.t === 'ready') {
    if (pub.phase !== 'brief') fail('The dice are already rolled.');
    if (pub.ready[seat]) return;
    pub.ready[seat] = true;
    log(pub, { t: 'ready', seat });
    if (pub.ready.every(Boolean)) {
      game.dice = [[0, 0, 0, 0].map(() => roll(rng)), [0, 0, 0, 0].map(() => roll(rng))];
      pub.phase = 'place';
      log(pub, { t: 'rolled' });
      checkStuck(game);
    }
    return;
  }
  if (cmd.t === 'reroll') {
    // Any player may spend a Reroll token at any time while dice are being placed.
    if (pub.phase !== 'place') fail('You can only reroll while placing dice.');
    if (pub.rerolls < 1) fail('You have no Reroll token.');
    pub.rerolls--;
    pub.reroll = { by: seat, done: [pub.left[0] === 0, pub.left[1] === 0] };
    pub.phase = 'reroll';
    log(pub, { t: 'reroll', seat });
    return;
  }
  if (cmd.t === 'rerollPick') {
    if (pub.phase !== 'reroll') fail('No reroll is open.');
    if (pub.reroll.done[seat]) fail('You already chose.');
    const idx = [...new Set((cmd.idx || []).map(Number))].filter((i) => i >= 0 && i < game.dice[seat].length);
    for (const i of idx) game.dice[seat][i] = roll(rng);
    pub.reroll.done[seat] = true;
    log(pub, { t: 'rerolled', seat, k: idx.length });
    if (pub.reroll.done.every(Boolean)) { pub.phase = 'place'; pub.reroll = null; checkStuck(game); }
    return;
  }
  if (cmd.t === 'place') {
    if (pub.phase !== 'place') fail('Not the time to place a die.');
    if (pub.turn !== seat) fail(`It is the ${ROLE[pub.turn]}'s turn.`);
    const i = Number(cmd.die), raw = game.dice[seat][i];
    if (raw == null) fail('That die is not yours.');
    const v = Number(cmd.value ?? raw), cost = Math.abs(v - raw);
    if (!Number.isInteger(v) || v < 1 || v > 6) fail('Dice go from 1 to 6.');
    if (cost > pub.coffee) fail('Not enough coffee for that.');
    const id = String(cmd.space);
    if (!canPlace(pub, seat, id, v)) fail('That die cannot go there.');
    game.dice[seat].splice(i, 1);
    pub.coffee -= cost;
    pub.left[seat]--;
    pub.spaces[id] = { v, seat, raw };
    const fx = [];
    resolve(game, id, v, fx);
    log(pub, { t: 'place', seat, space: id, v, raw, cost, fx });
    if (pub.phase === 'over') return;
    if (pub.left[0] + pub.left[1] === 0) return endRound(game, rng);
    const other = 1 - seat;
    pub.turn = pub.left[other] > 0 ? other : seat;
    checkStuck(game);
    return;
  }
  fail('Unknown move.');
}

// A player whose every die has nowhere to go: the flight is lost.
function checkStuck(game) {
  const { pub } = game, s = pub.turn;
  if (pub.phase !== 'place' || !game.dice[s].length) return;
  if (game.dice[s].some((v) => options(pub, s, v).length)) return;
  lose(pub, `The ${ROLE[s]} had no space left for their dice.`, 'stuck');
}

function resolve(game, id, v, fx) {
  const { pub } = game, s = SPACES[id];
  if (s.group === 'axis' && pub.spaces.axisP && pub.spaces.axisC) {
    const from = pub.axis;
    pub.axis += pub.spaces.axisC.v - pub.spaces.axisP.v; // negative leans to the Pilot
    fx.push({ t: 'axis', from, to: pub.axis });
    if (Math.abs(pub.axis) >= 3) lose(pub, 'The plane tipped too far and went into a spin.', 'spin');
  } else if (s.group === 'eng' && pub.spaces.engP && pub.spaces.engC) {
    const speed = pub.spaces.engP.v + pub.spaces.engC.v;
    pub.speed = speed;
    if (finalRound(pub)) {
      fx.push({ t: 'speed', speed, brake: brakeMark(pub) });
      if (speed > brakeMark(pub)) lose(pub, `Touchdown at speed ${speed}, but the brakes only hold ${Math.floor(brakeMark(pub))}. You ran off the end of the runway.`, 'brakes');
      return;
    }
    const steps = speed < blueMark(pub) ? 0 : speed > orangeMark(pub) ? 2 : 1;
    const from = pub.pos;
    fx.push({ t: 'speed', speed, steps });
    for (let k = 0; k < steps; k++) {
      if (pub.pos === airport(pub)) { fx.push({ t: 'move', from, to: pub.pos }); return lose(pub, 'You flew past the airport.', 'overshoot'); }
      if (pub.track[pub.pos] > 0) { fx.push({ t: 'move', from, to: pub.pos }); return lose(pub, 'You flew into another plane.', 'collision'); }
      pub.pos++;
    }
    if (steps) fx.push({ t: 'move', from, to: pub.pos });
  } else if (s.group === 'radio') {
    const at = pub.pos + v - 1;
    if (at < pub.track.length && pub.track[at] > 0) { pub.track[at]--; fx.push({ t: 'radio', at }); } else fx.push({ t: 'radio', at, none: true });
  } else if (s.group === 'gear') {
    if (!pub.gear[s.k]) { pub.gear[s.k] = true; fx.push({ t: 'gear', k: s.k }); }
  } else if (s.group === 'flap') {
    if (!pub.flaps[s.k]) { pub.flaps[s.k] = true; fx.push({ t: 'flap', k: s.k }); }
  } else if (s.group === 'brake') {
    if (pub.brakes === s.k) { pub.brakes++; fx.push({ t: 'brake', k: s.k }); }
  } else if (s.group === 'conc') {
    if (pub.coffee < 3) { pub.coffee++; fx.push({ t: 'coffee' }); }
  }
}

function endRound(game, rng) {
  const { pub } = game;
  if (!(pub.spaces.axisP && pub.spaces.axisC && pub.spaces.engP && pub.spaces.engC)) return lose(pub, 'Each of you must put a die on the Axis and on the Engines every round.', 'mandatory');
  if (finalRound(pub)) {
    const miss = [];
    if (pub.track.some((n) => n > 0)) miss.push('planes are still on the approach');
    if (!pub.gear.every(Boolean)) miss.push('the landing gear is not all down');
    if (!pub.flaps.every(Boolean)) miss.push('the flaps are not all out');
    if (pub.axis !== 0) miss.push('the wings are not level');
    if (miss.length) return lose(pub, `Rough landing: ${miss.join(', ')}.`, 'landing');
    pub.phase = 'over';
    pub.result = { win: true, reason: 'The passengers burst into applause. A smooth landing!' };
    log(pub, { t: 'over', win: true, reason: pub.result.reason });
    return;
  }
  pub.round++;
  log(pub, { t: 'descend', round: pub.round, alt: pub.alt[pub.round].alt });
  if (finalRound(pub) && pub.pos !== airport(pub)) return lose(pub, 'You ran out of altitude before reaching the airport.', 'short');
  startRound(game, rng);
}
