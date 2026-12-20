// The Crew: The Quest for Planet Nine. Rules engine for 3 or 4 players, all 50 missions.
// Shared by the page and the crew server function: supabase/functions/crew/engine.js must be an exact copy.
// Everything on the table changes only through events in pub.log (applyEvent), so a page can replay a
// mission attempt from its deal. Hands are secret and live outside pub.

export const SUITS = ['p', 'b', 'g', 'y'];
export const SUIT = {
  p: { name: 'pink', color: '#e0479e', dark: '#93245f', sym: 'circle' },
  b: { name: 'blue', color: '#2f7fd6', dark: '#174a86', sym: 'square' },
  g: { name: 'green', color: '#37a35a', dark: '#1d6236', sym: 'triangle' },
  y: { name: 'yellow', color: '#f0bd2a', dark: '#97700a', sym: 'diamond' },
  r: { name: 'rocket', color: '#2a2e45', dark: '#12142a', sym: 'rocket' },
};
export const suitOf = (c) => c[0];
export const valOf = (c) => +c.slice(1);
export const isRocket = (c) => c[0] === 'r';
export const cardName = (c) => (isRocket(c) ? `${valOf(c)} rocket` : `${SUIT[c[0]].name} ${valOf(c)}`);
export const ALL_CARDS = [...SUITS.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => s + v)), 'r1', 'r2', 'r3', 'r4'];
export const TASK_CARDS = SUITS.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => s + v));
// Sort order for a hand: by suit, then value.
const ORDER = { p: 0, b: 1, g: 2, y: 3, r: 4 };
export const sortCards = (cs) => [...cs].sort((a, b) => ORDER[a[0]] - ORDER[b[0]] || valOf(a) - valOf(b));

export class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };

// ---------------------------------------------------------------- the 50 missions
// tokens: '1'..'5' must be done in that place of all tasks; '>' .. '>>>>' in that order among
// themselves; 'O' (Omega) last of all. dead: dead zone (no token placed when communicating).
// disrupt: no communication before that trick. special: see the checks further down.
export const MISSIONS = {
  1: { tasks: 1 }, 2: { tasks: 2 }, 3: { tasks: 2, tokens: ['1', '2'] }, 4: { tasks: 3 },
  5: { special: 'sick' }, 6: { tasks: 3, tokens: ['>', '>>'], dead: true }, 7: { tasks: 3, tokens: ['O'] },
  8: { tasks: 3, tokens: ['1', '2', '3'] }, 9: { special: 'ones1' }, 10: { tasks: 4 },
  11: { tasks: 4, tokens: ['1'], special: 'mute' }, 12: { tasks: 4, tokens: ['O'], special: 'swap' },
  13: { special: 'rockets' }, 14: { tasks: 4, tokens: ['>', '>>', '>>>'], dead: true },
  15: { tasks: 4, tokens: ['1', '2', '3', '4'] }, 16: { special: 'nonine' }, 17: { tasks: 2, special: 'nonine' },
  18: { tasks: 5, disrupt: 2 }, 19: { tasks: 5, tokens: ['1'], disrupt: 3 }, 20: { tasks: 2, special: 'decision' },
  21: { tasks: 5, tokens: ['1', '2'], dead: true }, 22: { tasks: 5, tokens: ['>', '>>', '>>>', '>>>>'] },
  23: { tasks: 5, tokens: ['1', '2', '3', '4', '5'], special: 'swaptokens' }, 24: { tasks: 6, special: 'cdist' },
  25: { tasks: 6, tokens: ['>', '>>'], dead: true }, 26: { special: 'ones2' }, 27: { tasks: 3, special: 'decision' },
  28: { tasks: 6, tokens: ['1', 'O'], disrupt: 3 }, 29: { special: 'balance', dead: true },
  30: { tasks: 6, tokens: ['>', '>>', '>>>'], disrupt: 2 }, 31: { tasks: 6, tokens: ['1', '2', '3'] },
  32: { tasks: 7, special: 'cdist' }, 33: { special: 'one' }, 34: { special: 'balancecmd' },
  35: { tasks: 7, tokens: ['>', '>>', '>>>'] }, 36: { tasks: 7, tokens: ['1', '2'], special: 'cdist' },
  37: { tasks: 4, special: 'decision' }, 38: { tasks: 8, disrupt: 3 }, 39: { tasks: 8, tokens: ['>', '>>', '>>>'], dead: true },
  40: { tasks: 8, tokens: ['1', '2', '3'], special: 'movetoken' }, 41: { special: 'firstlast' }, 42: { tasks: 9 },
  43: { tasks: 9, special: 'cdist' }, 44: { special: 'rocketsorder' }, 45: { tasks: 9, tokens: ['>', '>>'] },
  46: { special: 'pink' }, 47: { tasks: 10 }, 48: { tasks: 3, tokens: ['O'], special: 'omegalast' },
  49: { tasks: 10, tokens: ['>', '>>', '>>>'] }, 50: { special: 'fourlast' },
};
export const LAST_MISSION = 50;

// What each mission asks, in plain words for the mission card.
export function missionText(n) {
  const m = MISSIONS[n];
  const parts = [];
  if (m.tasks) parts.push(`${m.tasks} task${m.tasks > 1 ? 's' : ''}`);
  const extra = {
    sick: 'One crew member is sick. The commander asks everyone how they feel, then picks another crew member who must not win a single trick.',
    ones1: 'A color card with a value of one must win a trick.',
    mute: 'The commander picks a crew member who must not communicate this mission.',
    swap: 'After the first trick, everyone takes a random card from the crew member on their right.',
    rockets: 'The crew must win a trick with each of the four rockets.',
    nonine: 'The crew must not win any trick with a nine.',
    decision: 'The tasks lie face down. The commander asks everyone if they are up for it, then picks another crew member to take on every task.',
    swaptokens: 'Before the tasks are taken, the commander may swap two task tokens.',
    cdist: 'Task by task, the commander asks who wants it, then hands it out. Nobody may end up with two tasks more than anyone else.',
    ones2: 'Two tricks must each be won with a color one.',
    balance: 'At no time may a crew member have won two tricks more than another.',
    one: 'The commander asks everyone if they are up for it, then picks another crew member who must win exactly one trick, and not with a rocket.',
    balancecmd: 'The commander must win the first and the last trick, and at no time may a crew member have won two tricks more than another.',
    movetoken: 'Before the tasks are taken, the commander may move one task token onto a task that has none.',
    firstlast: 'The commander asks everyone if they are up for it, then picks another crew member who must win the first and the last trick, and no others. Not with rockets.',
    rocketsorder: 'The crew must win a trick with each rocket, in order: the 1 first, then the 2, the 3 and the 4.',
    pink: 'The crew member to the left of whoever holds the pink 9 must win every pink card.',
    omegalast: 'The task with the Omega token must be won in the very last trick.',
    fourlast: 'The commander picks one crew member to win only the first four tricks and another to win only the last trick. The others win every trick in between.',
  }[m.special];
  if (extra) parts.push(extra);
  if (m.tokens) parts.push(`Task tokens: ${m.tokens.map(tokenLabel).join(' ')}`);
  if (m.dead) parts.push('Dead zone: when you communicate, the others do not see whether it is your highest, only or lowest card.');
  if (m.disrupt) parts.push(`Disruption: no communication until trick ${m.disrupt}.`);
  return parts;
}
export const tokenLabel = (t) => (t === 'O' ? 'Ω' : t.startsWith('>') ? '›'.repeat(t.length) : t);

// ---------------------------------------------------------------- the public model
export function emptyModel(n) {
  return {
    mission: 1, attempt: 0, distress: false, proposal: null, crew: [...Array(n)].map(() => seatModel()), passedThisAttempt: false,
    pool: [], commander: 0, phase: 'none', turn: null, lead: null, trick: [], trickNo: 0, totalTricks: 0,
    history: [], doneCount: 0, ask: null, roles: {}, cdist: null, passed: [], passDir: 0, result: null, tweaked: false, check: null,
  };
}
const seatModel = () => ({ n: 0, tasks: [], comm: null, commUsed: false, won: 0 });

export function applyEvent(m, e) {
  switch (e.t) {
    case 'deal': {
      const keep = { mission: e.mission, attempt: e.attempt, distress: !!e.distress };
      Object.assign(m, emptyModel(e.counts.length), keep);
      e.counts.forEach((c, i) => (m.crew[i].n = c));
      m.commander = e.commander;
      m.pool = e.pool.map((p) => ({ ...p }));
      m.totalTricks = e.tricks;
      m.roles = { ...(e.roles || {}) };
      break;
    }
    case 'set': Object.assign(m, JSON.parse(JSON.stringify(e.set))); break;
    case 'answer': m.ask.answers[e.seat] = e.ans; break;
    case 'role': m.roles[e.role] = e.target; break;
    case 'tweak':
      if (e.swap) { const [i, j] = e.swap; [m.pool[i].token, m.pool[j].token] = [m.pool[j].token, m.pool[i].token]; }
      if (e.move) { const [i, j] = e.move; m.pool[j].token = m.pool[i].token; m.pool[i].token = null; }
      m.tweaked = true;
      break;
    case 'reveal': m.pool = e.pool.map((p) => ({ ...p })); break;
    case 'take': {
      const [task] = m.pool.splice(e.i, 1);
      m.crew[e.seat].tasks.push({ card: task.card, token: task.token || null, done: false });
      break;
    }
    case 'cans': m.cdist.answers[e.seat] = e.ans; break;
    case 'comm':
      m.crew[e.seat].comm = { card: e.card, pos: e.pos }; m.crew[e.seat].commUsed = true;
      if (m.check && !m.check.ok.includes(e.seat)) m.check.ok.push(e.seat);
      break;
    case 'check': m.check = { by: e.seat, ok: [] }; break;
    case 'ready': m.check.ok.push(e.seat); break;
    case 'checked': m.check = null; break;
    case 'play': {
      m.trick.push({ seat: e.seat, card: e.card });
      m.crew[e.seat].n--;
      const cm = m.crew[e.seat].comm;
      if (cm && cm.card === e.card) cm.played = true;
      m.turn = (e.seat + 1) % m.crew.length;
      break;
    }
    case 'trick': {
      m.history.push({ winner: e.winner, cards: e.cards, by: e.by });
      m.crew[e.winner].won++;
      for (const d of e.done) { const t = m.crew[d.seat].tasks.find((x) => x.card === d.card); t.done = true; t.at = m.trickNo; }
      m.doneCount += e.done.length;
      m.trickNo++;
      m.trick = [];
      m.lead = e.winner; m.turn = e.winner;
      break;
    }
    case 'swap': for (const s of e.gone || []) m.crew[s].comm.played = true; break; // mission 12: cards changed hands in secret
    case 'propose': m.proposal = { by: e.seat, dir: e.dir, yes: [e.seat] }; break;
    case 'vote': if (e.yes) m.proposal.yes.push(e.seat); else m.proposal = null; break;
    case 'distress': m.distress = true; m.proposal = null; m.phase = 'pass'; m.passDir = e.dir; m.passed = []; break;
    case 'picked': m.passed.push(e.seat); break;
    case 'passed': m.phase = 'play'; m.passed = []; m.passedThisAttempt = true; break;
    case 'result': m.result = { win: e.win, reason: e.reason }; m.phase = 'over'; m.turn = null; break;
  }
  return m;
}
// The table as it stood after event n: replayed from that attempt's deal.
export function modelAt(pub, upto) {
  const m = emptyModel(pub.seats.length);
  let start = 0;
  for (let i = 0; i < pub.log.length && pub.log[i].n <= upto; i++) if (pub.log[i].t === 'deal') start = i;
  for (let i = start; i < pub.log.length; i++) { const e = pub.log[i]; if (e.n > upto) break; applyEvent(m, e); }
  return m;
}

function log(pub, e) {
  e.n = ++pub.seq;
  pub.log.push(e);
  applyEvent(pub, e);
}
const setPhase = (pub, set) => log(pub, { t: 'set', set });

// ---------------------------------------------------------------- starting a mission attempt
function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// seats: [{ pid, name }]. Returns { pub, hands }; hands are secret.
export function newGame(seats, mission, rng = Math.random, extra = {}) {
  if (seats.length < 3 || seats.length > 4) fail('The Crew is played here with 3 or 4 crew members.');
  const pub = { seats: seats.map((s) => ({ pid: s.pid, name: s.name })), ...emptyModel(seats.length), log: [], seq: 0, ...extra };
  const game = { pub, hands: [] };
  startAttempt(game, mission, 1, rng);
  return game;
}

export function startAttempt(game, mission, attempt, rng) {
  const { pub } = game;
  const n = pub.seats.length;
  if (!MISSIONS[mission]) fail('There is no such mission.');
  // Keep only the attempt before this one in the log, so it does not grow forever.
  const deals = pub.log.map((e, i) => (e.t === 'deal' ? i : -1)).filter((i) => i >= 0);
  if (deals.length >= 2) pub.log = pub.log.slice(deals[deals.length - 1]);
  if (pub.mission !== mission) pub.distress = false; // the distress signal lasts until the mission is done
  const deck = shuffle([...ALL_CARDS], rng);
  const first = Math.floor(rng() * n);
  const hands = [...Array(n)].map(() => []);
  deck.forEach((c, i) => hands[(first + i) % n].push(c));
  game.hands = hands.map(sortCards);
  const commander = game.hands.findIndex((h) => h.includes('r4'));
  const M = MISSIONS[mission];
  const tasks = shuffle([...TASK_CARDS], rng).slice(0, M.tasks || 0);
  const hidden = M.special === 'decision';
  const pool = tasks.map((card, i) => ({ card: hidden ? null : card, token: (M.tokens || [])[i] || null }));
  const roles = {};
  if (M.special === 'pink') roles.pink = (game.hands.findIndex((h) => h.includes('p9')) + 1) % n;
  log(pub, { t: 'deal', mission, attempt, distress: pub.distress, counts: game.hands.map((h) => h.length), commander, pool, tricks: Math.floor(40 / n), roles });
  // Face-down tasks (commander's decision) travel with the game, off the log, until they are revealed.
  if (hidden) pub._secretPool = tasks;
  nextSetup(game);
}

// After the deal: the questions and choices the mission needs, then the tasks, then play.
function nextSetup(game) {
  const { pub } = game;
  const M = MISSIONS[pub.mission];
  const sp = M.special;
  const askFirst = { sick: 'well', decision: 'fit', one: 'fit', firstlast: 'fit' }[sp];
  if (askFirst && !pub.ask) return setPhase(pub, { phase: 'ask', ask: { kind: askFirst, answers: {} }, turn: null });
  if (askFirst && pub.roles.chosen == null) return setPhase(pub, { phase: 'choose', turn: pub.commander });
  if (sp === 'mute' && pub.roles.mute == null) return setPhase(pub, { phase: 'choose', turn: pub.commander });
  if (sp === 'fourlast' && pub.roles.four == null) return setPhase(pub, { phase: 'roles', turn: pub.commander });
  if ((sp === 'swaptokens' || sp === 'movetoken') && !pub.tweaked) return setPhase(pub, { phase: 'tweak', turn: pub.commander });
  if (sp === 'decision' && pub.pool.length) {
    // Reveal the face-down tasks and give them all to the chosen crew member.
    const cards = pub._secretPool;
    delete pub._secretPool;
    log(pub, { t: 'reveal', pool: pub.pool.map((p, i) => ({ card: cards[i], token: p.token })) });
    while (pub.pool.length) log(pub, { t: 'take', seat: pub.roles.chosen, i: 0 });
  }
  if (sp === 'cdist' && pub.pool.length) {
    return setPhase(pub, { phase: 'cask', cdist: { answers: {} }, turn: null });
  }
  // A single task has no choice in it: it goes straight to whoever would pick it.
  if (pub.pool.length === 1) log(pub, { t: 'take', seat: pub.commander, i: 0, auto: true });
  if (pub.pool.length) return setPhase(pub, { phase: 'draft', turn: pub.commander });
  setPhase(pub, { phase: 'play', turn: pub.commander, lead: pub.commander, ask: null });
}

// ---------------------------------------------------------------- whose move it is
// Seats the table is waiting on (several at once when everyone answers a question).
export function waitingOn(pub) {
  const n = pub.crew.length, all = [...Array(n).keys()];
  switch (pub.phase) {
    case 'ask': return all.filter((s) => s !== pub.commander && pub.ask.answers[s] == null);
    case 'cask': { const w = all.filter((s) => s !== pub.commander && pub.cdist.answers[s] == null); return w.length ? w : [pub.commander]; }
    case 'pass': return all.filter((s) => !pub.passed.includes(s));
    case 'play': {
      const w = pub.proposal ? all.filter((s) => !pub.proposal.yes.includes(s)) : pub.check ? all.filter((s) => !pub.check.ok.includes(s)) : [];
      return [...new Set([...w, pub.turn])];
    }
    case 'over': return [];
    default: return pub.turn == null ? [] : [pub.turn];
  }
}
// Commander's distribution: every other crew member has answered for the task on offer.
export const cdistReady = (pub) => pub.phase === 'cask' && pub.crew.every((_, s) => s === pub.commander || pub.cdist.answers[s] != null);

// Cards a seat may play now: follow the suit that was led if you can.
export function legal(pub, hand) {
  if (!pub.trick.length) return [...hand];
  const led = suitOf(pub.trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length ? follow : [...hand];
}
// Where a radio token would go for this card, or null if it cannot be communicated.
export function commPos(hand, card) {
  if (!hand.includes(card) || isRocket(card)) return null;
  const same = hand.filter((c) => suitOf(c) === suitOf(card)).map(valOf);
  const v = valOf(card), hi = Math.max(...same), lo = Math.min(...same);
  if (same.length === 1) return 'only';
  if (v === hi) return 'top';
  if (v === lo) return 'bottom';
  return null;
}
// Can this seat communicate right now (before a trick)?
export function canComm(pub, seat) {
  const M = MISSIONS[pub.mission];
  if (pub.phase !== 'play' || pub.trick.length || pub.proposal) return false;
  if (pub.crew[seat].commUsed) return false;
  if (pub.check && pub.check.ok.includes(seat)) return false;
  if (pub.roles.mute === seat) return false;
  if (M.disrupt && pub.trickNo + 1 < M.disrupt) return false;
  return true;
}
// The distress signal can go out after the tasks and before anyone communicates or plays.
// Communication check: anyone may call one before a trick starts. It stays open until every crew
// member has said they are good to go or has communicated, or until the lead card is played.
export function canCheck(pub, seat) {
  const M = MISSIONS[pub.mission];
  if (pub.phase !== 'play' || pub.trick.length || pub.proposal || pub.check) return false;
  if (M.disrupt && pub.trickNo + 1 < M.disrupt) return false;
  return pub.crew.some((_, s) => s !== seat && canComm(pub, s));
}
export const canDistress = (pub) => pub.phase === 'play' && !pub.check && pub.trickNo === 0 && !pub.trick.length && !pub.proposal && pub.crew.every((s) => !s.commUsed) && !pub.passedThisAttempt;

// ---------------------------------------------------------------- moves
// cmd: { t: 'answer', ans } | { t: 'choose', target } | { t: 'roles', four, last } | { t: 'tweak', swap|move|skip }
//    | { t: 'take', i } | { t: 'cans', ans } | { t: 'assign', target } | { t: 'comm', card } | { t: 'play', card }
//    | { t: 'check' } | { t: 'ready' } | { t: 'distress', dir } | { t: 'vote', yes } | { t: 'pass', card }
export function act(game, seat, cmd, rng = Math.random) {
  const { pub } = game;
  if (pub.phase === 'over') fail('This attempt is over.');
  const h = { answer, choose, roles, tweak, take, cans, assign, comm, check, ready, play, distress, vote, pass }[cmd.t];
  if (!h) fail('Unknown move.');
  h(game, seat, cmd, rng);
  return game;
}
const need = (pub, ph) => { if (pub.phase !== ph) fail('That is not possible right now.'); };
const isTurn = (pub, seat) => { if (pub.turn !== seat) fail('It is not your turn.'); };

function answer(game, seat, { ans }) {
  const { pub } = game;
  need(pub, 'ask');
  if (seat === pub.commander) fail('The commander asks; the others answer.');
  if (pub.ask.answers[seat] != null) fail('You already answered.');
  const ok = pub.ask.kind === 'well' ? ['good', 'bad'] : ['yes', 'no'];
  if (!ok.includes(ans)) fail('Pick an answer.');
  log(pub, { t: 'answer', seat, ans });
  if (!waitingOn(pub).length) nextSetup(game);
}
function choose(game, seat, { target }) {
  const { pub } = game;
  need(pub, 'choose'); isTurn(pub, seat);
  const sp = MISSIONS[pub.mission].special;
  target = +target;
  if (!(target >= 0 && target < pub.seats.length)) fail('Pick a crew member.');
  if (sp !== 'mute' && target === pub.commander) fail('The commander has to pick someone else.');
  log(pub, { t: 'role', role: sp === 'mute' ? 'mute' : 'chosen', target });
  nextSetup(game);
}
function roles(game, seat, { four, last }) {
  const { pub } = game;
  need(pub, 'roles'); isTurn(pub, seat);
  four = +four; last = +last;
  const n = pub.seats.length;
  if (!(four >= 0 && four < n && last >= 0 && last < n) || four === last) fail('Pick two different crew members.');
  log(pub, { t: 'role', role: 'four', target: four });
  log(pub, { t: 'role', role: 'last', target: last });
  nextSetup(game);
}
function tweak(game, seat, cmd) {
  const { pub } = game;
  need(pub, 'tweak'); isTurn(pub, seat);
  const sp = MISSIONS[pub.mission].special;
  if (cmd.swap && sp === 'swaptokens') {
    const [i, j] = cmd.swap.map(Number);
    if (i === j || !pub.pool[i]?.token || !pub.pool[j]?.token) fail('Pick two tasks with tokens.');
    log(pub, { t: 'tweak', swap: [i, j] });
  } else if (cmd.move && sp === 'movetoken') {
    const [i, j] = cmd.move.map(Number);
    if (!pub.pool[i]?.token || !pub.pool[j] || pub.pool[j].token) fail('Move a token onto a task without one.');
    log(pub, { t: 'tweak', move: [i, j] });
  } else log(pub, { t: 'tweak' });
  nextSetup(game);
}
function take(game, seat, { i }) {
  const { pub } = game;
  need(pub, 'draft'); isTurn(pub, seat);
  i = +i;
  if (!pub.pool[i]) fail('Pick a task.');
  log(pub, { t: 'take', seat, i });
  const next = (seat + 1) % pub.seats.length;
  // The last task left goes to the next player without asking.
  if (pub.pool.length === 1) log(pub, { t: 'take', seat: next, i: 0, auto: true });
  if (pub.pool.length) return setPhase(pub, { turn: next });
  setPhase(pub, { phase: 'play', turn: pub.commander, lead: pub.commander });
}
function cans(game, seat, { ans }) {
  const { pub } = game;
  need(pub, 'cask');
  if (seat === pub.commander || pub.cdist.answers[seat] != null) fail('You already answered.');
  if (!['yes', 'no'].includes(ans)) fail('Pick an answer.');
  log(pub, { t: 'cans', seat, ans });
  if (cdistReady(pub)) setPhase(pub, { turn: pub.commander });
}
// Commander's distribution: nobody may end with two tasks more than another.
export function canAssign(pub, target) {
  const n = pub.crew.length, total = pub.crew.reduce((a, s) => a + s.tasks.length, 0) + pub.pool.length;
  const q = Math.floor(total / n), r = total - q * n;
  const c = pub.crew.map((s) => s.tasks.length);
  c[target]++;
  if (c.some((x) => x > q + (r ? 1 : 0))) return false;
  return !r || c.filter((x) => x === q + 1).length <= r;
}
function assign(game, seat, { target }) {
  const { pub } = game;
  need(pub, 'cask');
  if (seat !== pub.commander || !cdistReady(pub)) fail('Wait for every answer first.');
  target = +target;
  if (!pub.seats[target]) fail('Pick a crew member.');
  if (!canAssign(pub, target)) fail('Tasks have to be shared out evenly: nobody may end up with two more than another.');
  log(pub, { t: 'take', seat: target, i: 0 });
  if (pub.pool.length) return setPhase(pub, { cdist: { answers: {} }, turn: null });
  setPhase(pub, { phase: 'play', turn: pub.commander, lead: pub.commander, cdist: null });
}
function comm(game, seat, { card }) {
  const { pub } = game;
  if (!canComm(pub, seat)) fail(pub.roles.mute === seat ? 'You must not communicate this mission.' : 'You cannot communicate right now.');
  const pos = commPos(game.hands[seat], card);
  if (!pos) fail(isRocket(card) ? 'Rockets can never be communicated.' : 'You can only communicate your highest, lowest or only card of a color.');
  log(pub, { t: 'comm', seat, card, pos: MISSIONS[pub.mission].dead ? 'hidden' : pos });
  checkDone(pub);
}
function check(game, seat) {
  const { pub } = game;
  if (!canCheck(pub, seat)) fail('A communication check can only be called before a trick, while someone can still communicate.');
  log(pub, { t: 'check', seat });
  // Anyone everyone can see is unable to communicate (token used, muted) is good to go already.
  // A hand of only rockets is not checked, so it gives nothing away.
  pub.seats.forEach((_, s) => { if (!canComm(pub, s)) log(pub, { t: 'ready', seat: s, auto: true }); });
  checkDone(pub);
}
function ready(game, seat) {
  const { pub } = game;
  if (pub.phase !== 'play' || !pub.check) fail('There is no communication check right now.');
  if (pub.check.ok.includes(seat)) fail('You already answered.');
  log(pub, { t: 'ready', seat });
  checkDone(pub);
}
function checkDone(pub) {
  if (pub.check && pub.check.ok.length === pub.seats.length) log(pub, { t: 'checked' });
}
function distress(game, seat, { dir }) {
  const { pub } = game;
  if (!canDistress(pub)) fail('The distress signal can only go out before anyone communicates or plays.');
  if (![1, -1].includes(+dir)) fail('Pick a direction.');
  log(pub, { t: 'propose', seat, dir: +dir });
  checkVotes(game);
}
function vote(game, seat, { yes }) {
  const { pub } = game;
  if (pub.phase !== 'play' || !pub.proposal) fail('Nothing to vote on.');
  if (pub.proposal.yes.includes(seat)) fail('You already agreed.');
  log(pub, { t: 'vote', seat, yes: !!yes });
  checkVotes(game);
}
function checkVotes(game) {
  const { pub } = game;
  if (pub.proposal && pub.proposal.yes.length === pub.seats.length) {
    log(pub, { t: 'distress', dir: pub.proposal.dir });
    game.passing = [];
    // Anyone holding only rockets has nothing to pass.
    pub.seats.forEach((_, s) => { if (game.hands[s].every(isRocket)) log(pub, { t: 'picked', seat: s }); });
    finishPass(game);
  }
}
function pass(game, seat, { card }) {
  const { pub } = game;
  need(pub, 'pass');
  if (pub.passed.includes(seat)) fail('You already picked a card.');
  if (!game.hands[seat].includes(card)) fail('That card is not in your hand.');
  if (isRocket(card)) fail('Rockets cannot be passed.');
  game.passing = game.passing || pub._passing || [];
  game.passing.push({ seat, card });
  log(pub, { t: 'picked', seat });
  finishPass(game);
}
function finishPass(game) {
  const { pub } = game;
  if (pub.passed.length < pub.seats.length) { pub._passing = game.passing; return; }
  const n = pub.seats.length;
  const moves = game.passing || pub._passing || [];
  for (const { seat, card } of moves) game.hands[seat].splice(game.hands[seat].indexOf(card), 1);
  for (const { seat, card } of moves) game.hands[(seat + pub.passDir + n) % n].push(card);
  game.hands = game.hands.map(sortCards);
  delete pub._passing; game.passing = null;
  log(pub, { t: 'passed', dir: pub.passDir });
}

function play(game, seat, { card }, rng) {
  const { pub } = game;
  need(pub, 'play'); isTurn(pub, seat);
  if (pub.proposal) fail('Answer the distress signal first.');
  const hand = game.hands[seat];
  if (!hand.includes(card)) fail('That card is not in your hand.');
  if (!legal(pub, hand).includes(card)) fail(`You have to follow suit: play a ${SUIT[suitOf(pub.trick[0].card)].name} card.`);
  // Leading a card ends any communication check: nobody can communicate once a trick is under way.
  if (pub.check) log(pub, { t: 'checked', cut: true });
  hand.splice(hand.indexOf(card), 1);
  log(pub, { t: 'play', seat, card });
  if (pub.trick.length < pub.seats.length) return;
  resolveTrick(game, rng);
}

export function trickWinner(trick) {
  const rockets = trick.filter((x) => isRocket(x.card));
  if (rockets.length) return rockets.reduce((a, b) => (valOf(b.card) > valOf(a.card) ? b : a));
  const led = suitOf(trick[0].card);
  return trick.filter((x) => suitOf(x.card) === led).reduce((a, b) => (valOf(b.card) > valOf(a.card) ? b : a));
}

function resolveTrick(game, rng) {
  const { pub } = game;
  const trick = pub.trick.map((x) => ({ ...x }));
  const top = trickWinner(trick), winner = top.seat;
  // Tasks in this trick.
  const done = [];
  let bad = null;
  for (const { card } of trick) {
    pub.crew.forEach((s, i) => {
      const t = s.tasks.find((x) => x.card === card && !x.done);
      if (!t) return;
      if (i !== winner) bad = bad || `${pub.seats[winner].name} won the ${cardName(card)}, but it was ${pub.seats[i].name}'s task.`;
      else done.push({ seat: i, card });
    });
  }
  const before = pub.doneCount;
  log(pub, { t: 'trick', winner, cards: trick, by: top.card, done });
  if (bad) return log(pub, { t: 'result', win: false, reason: bad });
  const why = checkTokens(pub, done, before) || checkSpecial(game, top);
  if (why) return log(pub, { t: 'result', win: false, reason: why });
  if (success(game)) return log(pub, { t: 'result', win: true, reason: 'Mission complete!' });
  if (pub.trickNo >= pub.totalTricks) return log(pub, { t: 'result', win: false, reason: endReason(game) });
  if (MISSIONS[pub.mission].special === 'swap' && pub.trickNo === 1) swapCards(game, rng);
}

// Task order tokens. done: tasks finished in this trick; before: how many were finished earlier.
function checkTokens(pub, done, before) {
  const all = pub.crew.flatMap((s) => s.tasks);
  const now = before + done.length;
  for (const t of all) {
    if (!t.token) continue;
    const here = done.some((d) => d.card === t.card);
    if (/^\d$/.test(t.token)) {
      const k = +t.token;
      if (here && (k < before + 1 || k > now)) return `The task marked ${k} had to be done ${ordinal(k)}.`;
      if (!t.done && k <= now) return `The task marked ${k} had to be done ${ordinal(k)}.`;
    } else if (t.token === 'O') {
      if (here && all.some((x) => !x.done)) return 'The task marked Ω had to be done last.';
    } else if (here) {
      const k = t.token.length;
      const earlier = all.find((x) => x.token && x.token.startsWith('>') && x.token.length < k && !x.done);
      if (earlier) return `The task marked ${tokenLabel(t.token)} had to come after ${tokenLabel(earlier.token)}.`;
    }
  }
  return null;
}
const ordinal = (k) => ['first', 'second', 'third', 'fourth', 'fifth'][k - 1] || `number ${k}`;

// Mission rules beyond the tasks, checked after every trick. Returns why the attempt failed, or null.
function checkSpecial(game, top) {
  const { pub } = game;
  const sp = MISSIONS[pub.mission].special;
  const h = pub.history, last = h[h.length - 1], N = pub.totalTricks, k = pub.trickNo;
  const name = (s) => pub.seats[s].name;
  const won = pub.crew.map((s) => s.won);
  const balance = () => (Math.max(...won) - Math.min(...won) >= 2 ? 'A crew member got two tricks ahead of another.' : null);
  const colorOnesLeft = () => SUITS.filter((s) => !h.some((x) => x.cards.some((c) => c.card === s + '1'))).length;
  switch (sp) {
    case 'sick': if (last.winner === pub.roles.chosen) return `${name(pub.roles.chosen)} was sick and must not win a trick.`; break;
    case 'nonine': if (!isRocket(last.by) && valOf(last.by) === 9) return 'A trick was won with a nine.'; break;
    case 'ones1': case 'ones2': {
      const need = sp === 'ones1' ? 1 : 2;
      const got = h.filter((x) => !isRocket(x.by) && valOf(x.by) === 1).length;
      if (got < need && got + colorOnesLeft() < need) return need === 1 ? 'No color one can win a trick any more.' : 'Two color ones can no longer each win a trick.';
      break;
    }
    case 'rockets': case 'rocketsorder': {
      for (const c of last.cards) if (isRocket(c.card) && c.card !== last.by) return `The ${cardName(c.card)} was played without winning its trick.`;
      if (sp === 'rocketsorder' && isRocket(last.by)) {
        const v = valOf(last.by);
        const prior = h.slice(0, -1).filter((x) => isRocket(x.by)).length;
        if (v !== prior + 1) return 'The rockets had to win their tricks in order, 1 to 4.';
      }
      break;
    }
    case 'balance': return balance();
    case 'balancecmd':
      if (k === 1 && last.winner !== pub.commander) return 'The commander had to win the first trick.';
      if (k === N && last.winner !== pub.commander) return 'The commander had to win the last trick.';
      return balance();
    case 'one': {
      const c = pub.roles.chosen;
      if (last.winner === c && isRocket(last.by)) return `${name(c)} won a trick with a rocket.`;
      if (won[c] > 1) return `${name(c)} won more than one trick.`;
      break;
    }
    case 'firstlast': {
      const c = pub.roles.chosen;
      const mustWin = k === 1 || k === N;
      if (mustWin && last.winner !== c) return `${name(c)} had to win the ${k === 1 ? 'first' : 'last'} trick.`;
      if (!mustWin && last.winner === c) return `${name(c)} may only win the first and the last trick.`;
      if (last.winner === c && isRocket(last.by)) return `${name(c)} won a trick with a rocket.`;
      break;
    }
    case 'pink': {
      const p = pub.roles.pink;
      if (last.winner !== p && last.cards.some((c) => suitOf(c.card) === 'p')) return `${name(p)} had to win every pink card.`;
      break;
    }
    case 'fourlast': {
      const { four, last: lastSeat } = pub.roles;
      if (k <= 4 && last.winner !== four) return `${name(four)} had to win each of the first four tricks.`;
      if (k === N && last.winner !== lastSeat) return `${name(lastSeat)} had to win the last trick.`;
      if (k > 4 && k < N && (last.winner === four || last.winner === lastSeat)) return 'The tricks in between had to go to the rest of the crew.';
      break;
    }
    case 'omegalast': {
      const om = pub.crew.flatMap((s) => s.tasks).find((t) => t.token === 'O');
      if (om && om.done && k !== N) return 'The Ω task had to be won in the very last trick.';
      break;
    }
  }
  return null;
}

function success(game) {
  const { pub } = game;
  const M = MISSIONS[pub.mission], sp = M.special, h = pub.history, k = pub.trickNo, N = pub.totalTricks;
  const allTasks = pub.crew.flatMap((s) => s.tasks);
  const tasksDone = allTasks.every((t) => t.done);
  switch (sp) {
    case 'ones1': return h.some((x) => !isRocket(x.by) && valOf(x.by) === 1);
    case 'ones2': return h.filter((x) => !isRocket(x.by) && valOf(x.by) === 1).length >= 2;
    case 'rockets': case 'rocketsorder': return h.filter((x) => isRocket(x.by)).length === 4;
    case 'pink': return h.filter((x) => x.winner === pub.roles.pink).reduce((a, x) => a + x.cards.filter((c) => suitOf(c.card) === 'p').length, 0) === 9;
    case 'sick': case 'balance': case 'balancecmd': case 'fourlast': case 'firstlast': return k === N;
    case 'nonine': return M.tasks ? tasksDone : k === N;
    case 'one': return k === N && pub.crew[pub.roles.chosen].won === 1;
    default: return tasksDone;
  }
}
function endReason(game) {
  const { pub } = game;
  const sp = MISSIONS[pub.mission].special;
  if (sp === 'one') return `${pub.seats[pub.roles.chosen].name} had to win exactly one trick.`;
  if (['ones1', 'ones2', 'rockets', 'rocketsorder', 'pink'].includes(sp)) return 'The cards ran out before the mission was done.';
  return 'The cards ran out before every task was done.';
}

// Mission 12: each crew member takes a random card from the one on their right.
function swapCards(game, rng) {
  const { pub } = game;
  const n = pub.seats.length;
  const taken = game.hands.map((_, s) => {
    const from = game.hands[(s - 1 + n) % n];
    return from.length ? from[Math.floor(rng() * from.length)] : null;
  });
  taken.forEach((c, s) => { if (c) { const from = game.hands[(s - 1 + n) % n]; from.splice(from.indexOf(c), 1); } });
  taken.forEach((c, s) => { if (c) game.hands[s].push(c); });
  game.hands = game.hands.map(sortCards);
  // A communicated card that moved is no longer on the table in front of its old owner.
  const gone = pub.crew.map((s, i) => (s.comm && !s.comm.played && !game.hands[i].includes(s.comm.card) ? i : -1)).filter((i) => i >= 0);
  log(pub, { t: 'swap', gone });
}
