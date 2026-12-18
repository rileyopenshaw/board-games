// Acquire rules engine (Classic Mode: primary and secondary stockholders only).
// Shared by the page and the acquire server function: supabase/functions/acquire/engine.js must be an exact copy.
// Prices, bonuses and corporation names follow the Avalon Hill information card.

export const COLS = 12, ROWS = 9, NTILES = COLS * ROWS;
export const LETTERS = 'ABCDEFGHI';
export const START_MONEY = 6000, STOCK_EACH = 25, HAND = 6, MAX_BUY = 3, SAFE = 11, END_SIZE = 41;

// tier 0: cheapest column on the card, 1: middle, 2: dearest.
export const CORPS = [
  { id: 'sackson', name: 'Sackson', tier: 0, color: '#d93a31', dark: '#8f1f19', light: '#f6b3ad' },
  { id: 'zeta', name: 'Zeta', tier: 0, color: '#f4b223', dark: '#a8720a', light: '#fbe0a0' },
  { id: 'hydra', name: 'Hydra', tier: 1, color: '#f27b24', dark: '#a4480b', light: '#f9c49b' },
  { id: 'fusion', name: 'Fusion', tier: 1, color: '#3f9b45', dark: '#215a26', light: '#acd8ae' },
  { id: 'america', name: 'America', tier: 1, color: '#2f6fd6', dark: '#17408a', light: '#a8c3f0' },
  { id: 'phoenix', name: 'Phoenix', tier: 2, color: '#8d6ad6', dark: '#513394', light: '#cdbdf0' },
  { id: 'quantum', name: 'Quantum', tier: 2, color: '#1c98a0', dark: '#0d5a60', light: '#9fd8dc' },
];
export const CORP = Object.fromEntries(CORPS.map((c) => [c.id, c]));

export const tileName = (t) => `${(t % COLS) + 1}${LETTERS[Math.floor(t / COLS)]}`;
export const tileRow = (t) => Math.floor(t / COLS);
export const tileCol = (t) => t % COLS;

export class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };

// Size bands on the card: 2, 3, 4, 5, 6-10, 11-20, 21-30, 31-40, 41 and over.
export function band(size) {
  if (size < 2) return -1;
  if (size <= 5) return size - 2;
  if (size <= 10) return 4;
  if (size <= 20) return 5;
  if (size <= 30) return 6;
  if (size <= 40) return 7;
  return 8;
}
export const price = (corp, size) => (size < 2 ? 0 : (band(size) + CORP[corp].tier + 2) * 100);
export const majority = (corp, size) => price(corp, size) * 10;
export const minority = (corp, size) => price(corp, size) * 5;
const up100 = (x) => Math.ceil(x / 100) * 100;

export function neighbors(t) {
  const r = tileRow(t), c = tileCol(t), out = [];
  if (r > 0) out.push(t - COLS);
  if (r < ROWS - 1) out.push(t + COLS);
  if (c > 0) out.push(t - 1);
  if (c < COLS - 1) out.push(t + 1);
  return out;
}

// board[t]: null = empty, '' = an independent building, otherwise the corporation id.
export const chainSize = (board, corp) => board.reduce((n, x) => n + (x === corp ? 1 : 0), 0);
export const activeCorps = (pub) => CORPS.map((c) => c.id).filter((id) => pub.hq[id] != null);
export const isSafe = (pub, corp) => chainSize(pub.board, corp) >= SAFE;

// Independent buildings joined to t (not counting t itself unless it is already on the board).
function looseGroup(board, start) {
  const seen = new Set([start]), stack = [start], out = [];
  while (stack.length) {
    const t = stack.pop();
    for (const n of neighbors(t)) if (!seen.has(n) && board[n] === '') { seen.add(n); out.push(n); stack.push(n); }
  }
  return out;
}

// What placing tile t would do on this board.
export function placement(pub, t) {
  const b = pub.board;
  const adj = neighbors(t).filter((n) => b[n] != null);
  const chains = [...new Set(adj.map((n) => b[n]).filter((x) => x))];
  const loose = adj.some((n) => b[n] === '');
  if (chains.length >= 2) {
    const safe = chains.filter((c) => chainSize(b, c) >= SAFE);
    if (safe.length >= 2) return { kind: 'dead', chains };
    return { kind: 'merge', chains };
  }
  if (chains.length === 1) return { kind: 'grow', corp: chains[0] };
  if (loose) {
    // With all seven corporations on the board the tile still goes down; it just founds nothing.
    // The next tile played on that cluster, once a corporation is free, founds one.
    if (activeCorps(pub).length >= CORPS.length) return { kind: 'cluster' };
    return { kind: 'found' };
  }
  return { kind: 'lone' };
}
export const playable = (pub, t) => placement(pub, t).kind !== 'dead';

export function canEnd(pub) {
  const act = activeCorps(pub);
  if (!act.length) return false;
  return act.some((c) => chainSize(pub.board, c) >= END_SIZE) || act.every((c) => isSafe(pub, c));
}

// Classic Mode bonuses for one corporation, as on page 9 of the rulebook.
export function bonuses(pub, corp, size) {
  const maj = majority(corp, size), min = minority(corp, size);
  const held = pub.seats.map((_, s) => ({ seat: s, n: pub.stock[s][corp] || 0 })).filter((h) => h.n > 0).sort((a, b) => b.n - a.n);
  if (!held.length) return [];
  if (held.length === 1) return [{ seat: held[0].seat, amt: maj + min, role: 'both' }];
  const top = held.filter((h) => h.n === held[0].n);
  if (top.length > 1) return top.map((h) => ({ seat: h.seat, amt: up100((maj + min) / top.length), role: 'tiedfirst' }));
  const rest = held.slice(1), second = rest.filter((h) => h.n === rest[0].n);
  return [{ seat: held[0].seat, amt: maj, role: 'first' }, ...second.map((h) => ({ seat: h.seat, amt: up100(min / second.length), role: second.length > 1 ? 'tiedsecond' : 'second' }))];
}

// Who would be paid what for a corporation right now (used for the stars beside share piles).
export function roles(pub, corp) {
  const out = {};
  for (const b of bonuses(pub, corp, 2)) out[b.seat] = b.role;
  return out;
}

// ---------------------------------------------------------------- the event log
// Every change to money, stock or the board is an event, so a page can replay a game from the start
// (that is how returning players are caught up). applyEvent is the only thing that changes these.
export function emptyModel(seats) {
  return {
    board: Array(NTILES).fill(null),
    hq: Object.fromEntries(CORPS.map((c) => [c.id, null])),
    money: seats.map(() => 0),
    stock: seats.map(() => Object.fromEntries(CORPS.map((c) => [c.id, 0]))),
    bank: Object.fromEntries(CORPS.map((c) => [c.id, STOCK_EACH])),
    dead: [],
  };
}
export function applyEvent(m, e) {
  switch (e.t) {
    case 'start': for (const d of e.draws) m.board[d.tile] = ''; m.money = m.money.map(() => e.money); break;
    case 'place': m.board[e.tile] = ''; break;
    case 'found':
      for (const t of e.tiles) m.board[t] = e.corp;
      m.hq[e.corp] = e.hq;
      if (e.stock) { m.stock[e.seat][e.corp] += 1; m.bank[e.corp] -= 1; }
      if (e.cash) m.money[e.seat] += e.cash;
      break;
    case 'grow': for (const t of e.tiles) m.board[t] = e.corp; break;
    case 'bonus': for (const p of e.pays) m.money[p.seat] += p.amt; break;
    case 'absorb': for (const t of e.tiles) m.board[t] = e.corp; m.hq[e.from] = null; break;
    case 'dispose':
      m.stock[e.seat][e.corp] -= e.sell + e.trade;
      m.bank[e.corp] += e.sell + e.trade;
      m.money[e.seat] += e.sell * e.price;
      m.stock[e.seat][e.survivor] += e.trade / 2;
      m.bank[e.survivor] -= e.trade / 2;
      break;
    case 'buy':
      for (const b of e.buys) { m.stock[e.seat][b.corp] += 1; m.bank[b.corp] -= 1; m.money[e.seat] -= b.price; }
      break;
    case 'draw': for (const t of e.dead || []) m.dead.push(t); break;
    case 'final':
      for (const b of e.bonuses) for (const p of b.pays) m.money[p.seat] += p.amt;
      for (const s of e.sales) { m.money[s.seat] += s.n * s.price; m.stock[s.seat][s.corp] -= s.n; m.bank[s.corp] += s.n; }
      break;
  }
  return m;
}
export function modelAt(pub, upto) {
  const m = emptyModel(pub.seats);
  for (const e of pub.log) { if (e.n > upto) break; applyEvent(m, e); }
  return m;
}

// ---------------------------------------------------------------- a new game
function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// seats: [{ pid, name }] in seating order. Returns { pub, hands, bag }; hands and bag are secret.
export function newGame(seats, rng = Math.random) {
  if (seats.length < 2 || seats.length > 6) fail('Acquire needs 2 to 6 players.');
  const bag = shuffle([...Array(NTILES).keys()], rng);
  const pub = {
    seats: seats.map((s) => ({ pid: s.pid, name: s.name })),
    ...emptyModel(seats),
    phase: 'place', turn: 0, merge: null, found: null, endCalled: false,
    handCount: seats.map(() => HAND), bagCount: 0, log: [], seq: 0, result: null, bought: 0,
  };
  // Each player draws a tile onto the board; the one nearest 1A (letter first, then number) goes first.
  const draws = seats.map((_, seat) => ({ seat, tile: bag.pop() }));
  const first = draws.reduce((a, b) => (b.tile < a.tile ? b : a)).seat;
  const hands = seats.map(() => bag.splice(-HAND));
  pub.turn = first;
  log(pub, { t: 'start', draws, first, money: START_MONEY });
  pub.bagCount = bag.length;
  return { pub, hands, bag };
}

function log(pub, e) {
  e.n = ++pub.seq;
  pub.log.push(e);
  applyEvent(pub, e);
}

// Whose decision the game is waiting on.
export function waitingOn(pub) {
  if (pub.phase === 'over') return null;
  if (pub.phase === 'dispose') return pub.merge.queue[0];
  return pub.turn;
}

// ---------------------------------------------------------------- moves
// cmd: { t: 'place', tile } | { t: 'pass' } | { t: 'found', corp } | { t: 'survivor', corp } | { t: 'defunct', corp }
//      | { t: 'dispose', sell, trade } | { t: 'buy', corps: [ids], end: bool }
export function act(game, seat, cmd) {
  const { pub } = game;
  if (pub.phase === 'over') fail('The game is over.');
  if (waitingOn(pub) !== seat) fail('It is not your move.');
  const handler = { place, pass, found, survivor, defunct, dispose, buy }[cmd.t];
  if (!handler) fail('Unknown move.');
  handler(game, seat, cmd);
  if (pub.phase !== 'over') purgeDead(game);
  pub.handCount = game.hands.map((h) => (h ? h.length : 0));
  pub.bagCount = game.bag.length;
  return game;
}

function needPhase(pub, p) { if (pub.phase !== p) fail('That move is not possible right now.'); }

function place(game, seat, { tile }) {
  const { pub } = game;
  needPhase(pub, 'place');
  const hand = game.hands[seat];
  if (!hand.includes(tile)) fail('That tile is not in your hand.');
  const p = placement(pub, tile);
  if (p.kind === 'dead') fail('That tile would merge two safe corporations, so it can never be played.');
  hand.splice(hand.indexOf(tile), 1);
  log(pub, { t: 'place', seat, tile, kind: p.kind });
  if (p.kind === 'lone' || p.kind === 'cluster') return toBuy(pub);
  if (p.kind === 'grow') {
    log(pub, { t: 'grow', corp: p.corp, tiles: [tile, ...looseGroup(pub.board, tile)] });
    return toBuy(pub);
  }
  if (p.kind === 'found') { pub.phase = 'found'; pub.found = { tile }; return; }
  // A merger: sizes are counted without the new tile.
  const sizes = p.chains.map((c) => ({ corp: c, size: chainSize(pub.board, c) })).sort((a, b) => b.size - a.size);
  pub.merge = { tile, maker: seat, sizes, survivor: null, order: [], queue: [], current: null };
  const top = sizes.filter((s) => s.size === sizes[0].size);
  if (top.length > 1) { pub.phase = 'survivor'; return; }
  setSurvivor(game, sizes[0].corp);
}

function pass(game, seat) {
  const { pub } = game;
  needPhase(pub, 'place');
  if (game.hands[seat].some((t) => playable(pub, t))) fail('You have a tile you can play.');
  log(pub, { t: 'pass', seat });
  toBuy(pub);
}

function found(game, seat, { corp }) {
  const { pub } = game;
  needPhase(pub, 'found');
  if (!CORP[corp] || pub.hq[corp] != null) fail('Pick a corporation that is not on the board.');
  const t = pub.found.tile;
  const tiles = [t, ...looseGroup(pub.board, t)];
  const e = { t: 'found', seat, corp, tiles, hq: t, stock: 0, cash: 0 };
  if (pub.bank[corp] > 0) e.stock = 1;
  else e.cash = price(corp, tiles.length); // rare case on page 12: no stock left, so the bonus is paid in cash
  pub.found = null;
  log(pub, e);
  toBuy(pub);
}

function survivor(game, seat, { corp }) {
  const { pub } = game;
  needPhase(pub, 'survivor');
  const s = pub.merge.sizes;
  if (!s.some((x) => x.corp === corp && x.size === s[0].size)) fail('Pick one of the largest corporations.');
  setSurvivor(game, corp);
}

function setSurvivor(game, corp) {
  const { pub } = game;
  const m = pub.merge;
  m.survivor = corp;
  m.left = m.sizes.filter((s) => s.corp !== corp);
  log(pub, { t: 'merge', seat: m.maker, tile: m.tile, survivor: corp, defuncts: m.left.map((s) => ({ ...s })) });
  nextDefunct(game);
}

// Acquired corporations are dealt with from largest to smallest; the mergemaker breaks ties.
function nextDefunct(game) {
  const { pub } = game;
  const m = pub.merge;
  if (!m.left.length) return finishMerge(game);
  const top = m.left.filter((s) => s.size === m.left[0].size);
  if (top.length > 1) { pub.phase = 'defunct'; return; }
  startDefunct(game, m.left[0].corp);
}

function defunct(game, seat, { corp }) {
  const { pub } = game;
  needPhase(pub, 'defunct');
  const m = pub.merge;
  if (!m.left.some((s) => s.corp === corp && s.size === m.left[0].size)) fail('Pick one of the largest acquired corporations.');
  startDefunct(game, corp);
}

function startDefunct(game, corp) {
  const { pub } = game;
  const m = pub.merge;
  const d = m.left.find((s) => s.corp === corp);
  m.left = m.left.filter((s) => s.corp !== corp);
  m.current = d;
  log(pub, { t: 'bonus', corp, size: d.size, pays: bonuses(pub, corp, d.size) });
  const tiles = [];
  pub.board.forEach((x, t) => { if (x === corp) tiles.push(t); });
  log(pub, { t: 'absorb', corp: m.survivor, from: corp, tiles });
  // Starting with the mergemaker and going round the table, everyone holding stock decides what to do with it.
  const n = pub.seats.length;
  m.queue = [...Array(n).keys()].map((i) => (m.maker + i) % n).filter((s) => pub.stock[s][corp] > 0);
  if (m.queue.length) pub.phase = 'dispose';
  else nextDefunct(game);
}

function dispose(game, seat, { sell = 0, trade = 0 }) {
  const { pub } = game;
  needPhase(pub, 'dispose');
  const m = pub.merge, corp = m.current.corp;
  const have = pub.stock[seat][corp];
  sell = Math.floor(+sell); trade = Math.floor(+trade);
  if (sell < 0 || trade < 0 || sell + trade > have) fail('You do not have that many shares.');
  if (trade % 2) fail('Shares are traded two for one, so trade an even number.');
  if (trade / 2 > pub.bank[m.survivor]) fail(`Only ${pub.bank[m.survivor]} ${CORP[m.survivor].name} shares are left to trade for.`);
  log(pub, { t: 'dispose', seat, corp, survivor: m.survivor, sell, trade, keep: have - sell - trade, price: price(corp, m.current.size) });
  m.queue.shift();
  if (!m.queue.length) nextDefunct(game);
}

function finishMerge(game) {
  const { pub } = game;
  const m = pub.merge;
  log(pub, { t: 'grow', corp: m.survivor, tiles: [m.tile, ...looseGroup(pub.board, m.tile).filter((t) => pub.board[t] === '')] });
  pub.merge = null;
  toBuy(pub);
}

function toBuy(pub) { pub.phase = 'buy'; pub.bought = 0; }

function buy(game, seat, { corps = [], end = false }) {
  const { pub } = game;
  needPhase(pub, 'buy');
  if (!Array.isArray(corps) || corps.length > MAX_BUY) fail('You can buy up to three shares.');
  const buys = [];
  let cash = pub.money[seat];
  const left = { ...pub.bank };
  for (const c of corps) {
    if (!CORP[c] || pub.hq[c] == null) fail('You can only buy shares in corporations on the board.');
    if (left[c] < 1) fail(`No ${CORP[c].name} shares are left.`);
    const p = price(c, chainSize(pub.board, c));
    if (p > cash) fail('Not enough money.');
    cash -= p; left[c] -= 1;
    buys.push({ corp: c, price: p });
  }
  if (end && !canEnd(pub)) fail('The game can only end when a corporation has 41 tiles or every corporation on the board is safe.');
  if (buys.length) log(pub, { t: 'buy', seat, buys, total: buys.reduce((a, b) => a + b.price, 0) });
  if (end) { log(pub, { t: 'endcall', seat }); return finishGame(pub); }
  endTurn(game, seat);
}

// A dead tile (one that would merge two safe corporations) can never be played, so nobody ever holds
// one: it is never drawn, and a tile in a hand that becomes dead is set aside at once and replaced.
const isDead = (pub, t) => placement(pub, t).kind === 'dead';
function drawLive(game, dead) {
  while (game.bag.length) {
    const t = game.bag.pop();
    if (!isDead(game.pub, t)) return t;
    dead.push(t);
  }
  return null;
}
function purgeDead(game) {
  const { pub } = game;
  game.hands.forEach((hand, s) => {
    if (!hand) return; // on a player's own screen only their hands are known
    const out = hand.filter((t) => isDead(pub, t));
    if (!out.length) return;
    const dead = [...out];
    let drew = 0;
    for (const t of out) {
      hand.splice(hand.indexOf(t), 1);
      const n = drawLive(game, dead);
      if (n != null) { hand.push(n); drew++; }
    }
    log(pub, { t: 'draw', seat: s, n: drew, dead, swap: true });
  });
}

function endTurn(game, seat) {
  const { pub } = game;
  const hand = game.hands[seat];
  // Draw a tile. Dead tiles are set aside rather than drawn.
  const dead = [];
  let drew = 0;
  const t = drawLive(game, dead);
  if (t != null) { hand.push(t); drew++; }
  log(pub, { t: 'draw', seat, n: drew, dead });
  purgeDead(game);
  // If no one can ever place again, the game ends by itself.
  if (!game.bag.length && game.hands.every((h) => !h || !h.some((t) => playable(pub, t)))) {
    log(pub, { t: 'endcall', seat: null, reason: 'tiles' });
    return finishGame(pub);
  }
  pub.turn = (seat + 1) % pub.seats.length;
  pub.phase = 'place';
  log(pub, { t: 'turn', seat: pub.turn });
}

// End of the game: pay bonuses for every corporation on the board, then sell everything back.
function finishGame(pub) {
  const e = { t: 'final', bonuses: [], sales: [], standings: [] };
  for (const c of activeCorps(pub)) {
    const size = chainSize(pub.board, c);
    e.bonuses.push({ corp: c, size, pays: bonuses(pub, c, size) });
  }
  pub.seats.forEach((_, s) => {
    for (const c of CORPS) {
      const n = pub.stock[s][c.id];
      if (n) e.sales.push({ seat: s, corp: c.id, n, price: pub.hq[c.id] != null ? price(c.id, chainSize(pub.board, c.id)) : 0 });
    }
  });
  const m = JSON.parse(JSON.stringify({ money: pub.money, stock: pub.stock, bank: pub.bank }));
  applyEvent(m, e);
  e.standings = pub.seats.map((s, i) => ({ seat: i, money: m.money[i] })).sort((a, b) => b.money - a.money);
  const best = e.standings[0].money;
  e.winners = e.standings.filter((s) => s.money === best).map((s) => s.seat);
  log(pub, e);
  pub.phase = 'over';
  pub.result = { standings: e.standings, winners: e.winners };
}
