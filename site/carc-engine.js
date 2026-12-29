// Carcassonne rules engine. Pure JS, no dependencies. Used by the carc server function (the truth) and by
// the browser (to show legal spots, preview scoring and highlight what a meeple holds).
//
// Tiles: each edge is split into 3 slots, clockwise round the tile: N edge west to east (0,1,2), E edge north
// to south (3,4,5), S edge east to west (6,7,8), W edge south to north (9,10,11). A road or river uses the
// middle slot of an edge; a city uses all three. Every tile's features (cities, roads, fields, a cloister)
// list the slots they reach, so features join across tiles slot by slot.

export class RuleError extends Error {}
export const COLORS = ['red', 'blue', 'green', 'yellow', 'black'];
// Each seat keeps the colour its player picked if it is free; anyone without one gets the first colour left.
function pickColors(seats) {
  const used = new Set(), out = seats.map((s) => ({ ...s }));
  for (const s of out) if (COLORS.includes(s.color) && !used.has(s.color)) used.add(s.color); else delete s.color;
  for (const s of out) if (!s.color) { s.color = COLORS.find((c) => !used.has(c)); used.add(s.color); }
  return out;
}
export const COLOR_NAME = { red: 'Red', blue: 'Blue', green: 'Green', yellow: 'Yellow', black: 'Black' };
export const MEEPLES = 7;
const EI = { N: 0, E: 1, S: 2, W: 3 };
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// ---------------------------------------------------------------- tile kinds
// Edges N E S W. city: groups of edges that make one city. road / river: pieces joining two edges, or an
// edge and the middle ('c': a crossing, a cloister, a city gate, a spring or a lake). pen: a shield.
export const TILES = {
  A: { n: 2, cloister: true, road: [['S', 'c']] },
  B: { n: 4, cloister: true },
  C: { n: 1, city: [['N', 'E', 'S', 'W']], pen: true },
  D: { n: 4, city: [['E']], road: [['N', 'S']], start: true },
  E: { n: 5, city: [['N']] },
  F: { n: 2, city: [['E', 'W']], pen: true },
  G: { n: 1, city: [['N', 'S']] },
  H: { n: 3, city: [['E'], ['W']] },
  I: { n: 2, city: [['E'], ['S']] },
  J: { n: 3, city: [['N']], road: [['E', 'S']] },
  K: { n: 3, city: [['E']], road: [['N', 'W']] },
  L: { n: 3, city: [['E']], road: [['N', 'c'], ['W', 'c'], ['S', 'c']] },
  M: { n: 2, city: [['N', 'W']], pen: true },
  N: { n: 3, city: [['N', 'W']] },
  O: { n: 2, city: [['N', 'W']], pen: true, road: [['E', 'S']] },
  P: { n: 3, city: [['N', 'W']], road: [['E', 'S']] },
  Q: { n: 1, city: [['N', 'E', 'W']], pen: true },
  R: { n: 3, city: [['N', 'E', 'W']] },
  S: { n: 2, city: [['N', 'E', 'W']], pen: true, road: [['S', 'c']] },
  T: { n: 1, city: [['N', 'E', 'W']], road: [['S', 'c']] },
  U: { n: 8, road: [['N', 'S']] },
  V: { n: 9, road: [['W', 'S']] },
  W: { n: 4, road: [['W', 'c'], ['E', 'c'], ['S', 'c']] },
  X: { n: 1, road: [['N', 'c'], ['E', 'c'], ['S', 'c'], ['W', 'c']] },
  // The river (an optional start): spring first, the lake last.
  R1: { n: 1, river: [['S', 'c']], spring: true },
  R2: { n: 1, river: [['N', 'c']], lake: true },
  R3: { n: 2, river: [['N', 'S']] },
  R4: { n: 2, river: [['N', 'E']] },
  R5: { n: 1, river: [['N', 'S']], road: [['E', 'W']] },
  R6: { n: 1, river: [['W', 'S']], road: [['N', 'E']] },
  R7: { n: 1, river: [['N', 'S']], city: [['E'], ['W']] },
  R8: { n: 1, river: [['S', 'W']], city: [['N', 'E']] },
  R9: { n: 1, river: [['W', 'E']], cloister: true, road: [['S', 'c']] },
  R10: { n: 1, river: [['W', 'E']], city: [['N']], road: [['S', 'c']] }, // a road from the city gate crosses the river
};
export const BASE = Object.keys(TILES).filter((k) => !TILES[k].river);
export const RIVER = Object.keys(TILES).filter((k) => TILES[k].river);

const mod = (a, n) => ((a % n) + n) % n;
// Which feature kinds can be shown with a meeple: everything but the river.
function build(id) {
  const T = TILES[id];
  const feats = [];
  const slotOwner = Array(12).fill(null);
  const edgeKind = ['F', 'F', 'F', 'F'];
  for (const g of T.city || []) {
    const slots = g.flatMap((e) => [EI[e] * 3, EI[e] * 3 + 1, EI[e] * 3 + 2]);
    const f = { type: 'city', slots, edges: g.map((e) => EI[e]), pen: !!T.pen && feats.filter((x) => x.type === 'city').length === 0 };
    for (const s of slots) slotOwner[s] = feats.length;
    for (const e of g) edgeKind[EI[e]] = 'C';
    feats.push(f);
  }
  for (const [a, b] of T.road || []) {
    const slots = [EI[a] * 3 + 1, ...(b === 'c' ? [] : [EI[b] * 3 + 1])];
    for (const s of slots) slotOwner[s] = feats.length;
    edgeKind[EI[a]] = 'R'; if (b !== 'c') edgeKind[EI[b]] = 'R';
    feats.push({ type: 'road', slots, ends: [a, b], hub: b === 'c' });
  }
  const rivers = [];
  for (const [a, b] of T.river || []) {
    const slots = [EI[a] * 3 + 1, ...(b === 'c' ? [] : [EI[b] * 3 + 1])];
    for (const s of slots) slotOwner[s] = -1;
    edgeKind[EI[a]] = 'V'; if (b !== 'c') edgeKind[EI[b]] = 'V';
    rivers.push([EI[a], b === 'c' ? 'c' : EI[b]]);
  }
  if (T.cloister) feats.push({ type: 'cloister', slots: [] });
  // Cuts across the tile: anything that joins two points of its rim splits the fields.
  const chords = [];
  for (const [a, b] of T.river || []) if (b !== 'c') chords.push([EI[a] * 3 + 1, EI[b] * 3 + 1]);
  for (const [a, b] of T.road || []) if (b !== 'c') chords.push([EI[a] * 3 + 1, EI[b] * 3 + 1]);
  const hubs = (T.road || []).filter((r) => r[1] === 'c').map((r) => EI[r[0]] * 3 + 1);
  const gate = hubs.length === 1 && (T.city || []).length && !T.cloister;
  if (hubs.length >= 2) for (let i = 0; i < hubs.length; i++) for (let j = i + 1; j < hubs.length; j++) chords.push([hubs[i], hubs[j]]);
  if (gate) for (const g of T.city) for (const e of g) chords.push([hubs[0], EI[e] * 3 + 1]);
  for (const g of T.city || []) if (g.length > 1) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) chords.push([EI[g[i]] * 3 + 1, EI[g[j]] * 3 + 1]);
  // Field slots, grouped: two field slots are one field unless a cut separates them.
  const free = [...Array(12).keys()].filter((s) => slotOwner[s] === null);
  const between = (x, p, q) => { const a = Math.min(p, q), b = Math.max(p, q); return x > a && x < b; };
  const sep = (x, y) => chords.some(([p, q]) => between(x, p, q) !== between(y, p, q));
  const groups = [];
  for (const s of free) {
    const g = groups.find((gr) => !sep(gr[0], s));
    if (g) g.push(s); else groups.push([s]);
  }
  const cityAt = (s) => (slotOwner[s] != null && slotOwner[s] >= 0 && feats[slotOwner[s]].type === 'city' ? slotOwner[s] : null);
  for (const g of groups) {
    // the cities this field touches: a city slot next to one of its slots round the rim
    const touch = new Set();
    for (const s of g) for (const t of [mod(s - 1, 12), mod(s + 1, 12)]) { const c = cityAt(t); if (c != null) touch.add(c); }
    feats.push({ type: 'field', slots: g, cities: [...touch] });
  }
  return { id, feats, edgeKind, rivers, spring: !!T.spring, lake: !!T.lake };
}
export const KIND = Object.fromEntries(Object.keys(TILES).map((k) => [k, build(k)]));

// A tile turned r quarter turns clockwise: slots move round by 3 per turn.
const rotSlot = (s, r) => mod(s + 3 * r, 12);
export function edgeKindAt(id, r, e) { return KIND[id].edgeKind[mod(e - r, 4)]; }
export function featsAt(id, r) {
  return KIND[id].feats.map((f) => ({ ...f, slots: f.slots.map((s) => rotSlot(s, r)) }));
}
// The slot across an edge: N edge slot k faces the S edge of the tile above, read the other way.
const across = (s) => { const e = Math.floor(s / 3), k = s % 3; return mod(e + 2, 4) * 3 + (2 - k); };
export const key = (x, y) => x + ',' + y;
export const unkey = (k) => k.split(',').map(Number);

// ---------------------------------------------------------------- the board
export function canPlace(pub, id, x, y, r) {
  const k = key(x, y);
  if (pub.board[k]) return false;
  let touches = false;
  for (let e = 0; e < 4; e++) {
    const n = pub.board[key(x + DIRS[e][0], y + DIRS[e][1])];
    if (!n) continue;
    touches = true;
    if (edgeKindAt(id, r, e) !== edgeKindAt(n.t, n.r, mod(e + 2, 4))) return false;
  }
  if (!touches) return false;
  if (KIND[id].rivers.length) return riverOk(pub, id, x, y, r);
  return true;
}
// River tiles must carry the river on from its open end, and may not turn back on themselves (no two turns
// the same way in a row).
function riverOk(pub, id, x, y, r) {
  const end = pub.riverEnd;
  if (!end) return false;
  const [ex, ey, edir] = end;
  if (ex + DIRS[edir][0] !== x || ey + DIRS[edir][1] !== y) return false;
  const inEdge = mod(edir + 2, 4);
  const piece = KIND[id].rivers[0];
  const edges = [mod(piece[0] + r, 4), piece[1] === 'c' ? 'c' : mod(piece[1] + r, 4)];
  if (!edges.includes(inEdge)) return false;
  const out = edges[0] === inEdge ? edges[1] : edges[0];
  if (out === 'c') return true;
  const turn = out === edir ? 0 : out === mod(edir + 1, 4) ? 1 : -1;
  if (turn && turn === pub.riverTurn) return false;
  // the river may not run straight into tiles already there
  if (pub.board[key(x + DIRS[out][0], y + DIRS[out][1])]) return false;
  return true;
}
export function legalSpots(pub, id) {
  const spots = {};
  const cand = new Set();
  for (const k of Object.keys(pub.board)) { const [x, y] = unkey(k); for (const [dx, dy] of DIRS) cand.add(key(x + dx, y + dy)); }
  for (const k of cand) {
    if (pub.board[k]) continue;
    const [x, y] = unkey(k);
    const rs = [0, 1, 2, 3].filter((r) => canPlace(pub, id, x, y, r));
    if (rs.length) spots[k] = rs;
  }
  return spots;
}

// The whole feature a piece of a tile belongs to, across the board. Returns its parts ([tile key, feature
// index]), the tiles it covers, whether it is complete, its shields, and the meeples on it.
export function region(pub, k, fi) {
  const t = pub.board[k];
  const f0 = featsAt(t.t, t.r)[fi];
  if (f0.type === 'cloister') {
    const [x, y] = unkey(k);
    const ring = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (pub.board[key(x + dx, y + dy)]) ring.push(key(x + dx, y + dy));
    return { type: 'cloister', parts: [[k, fi]], tiles: ring, done: ring.length === 9, pens: 0, meeples: pub.meeples.filter((m) => m.k === k && m.f === fi) };
  }
  const seen = new Set([k + '|' + fi]);
  const parts = [[k, fi]];
  let open = false;
  for (let i = 0; i < parts.length; i++) {
    const [pk, pf] = parts[i];
    const pt = pub.board[pk], [px, py] = unkey(pk);
    const f = featsAt(pt.t, pt.r)[pf];
    for (const s of f.slots) {
      const e = Math.floor(s / 3);
      const nk = key(px + DIRS[e][0], py + DIRS[e][1]);
      const n = pub.board[nk];
      if (!n) { open = true; continue; }
      const want = across(s);
      const nf = featsAt(n.t, n.r).findIndex((g) => g.slots.includes(want));
      if (nf < 0) continue;
      const id = nk + '|' + nf;
      if (!seen.has(id)) { seen.add(id); parts.push([nk, nf]); }
    }
  }
  const tiles = [...new Set(parts.map((p) => p[0]))];
  const pens = parts.filter(([pk, pf]) => { const pt = pub.board[pk]; return featsAt(pt.t, pt.r)[pf].pen; }).length;
  const meeples = pub.meeples.filter((m) => seen.has(m.k + '|' + m.f));
  return { type: f0.type, parts, tiles, done: !open, pens, meeples };
}
// Who holds a feature: the seat(s) with the most meeples on it.
export function owners(meeples) {
  const c = {};
  for (const m of meeples) c[m.seat] = (c[m.seat] || 0) + 1;
  const most = Math.max(0, ...Object.values(c));
  return most ? Object.keys(c).filter((s) => c[s] === most).map(Number) : [];
}
export function value(reg, final = false) {
  if (reg.type === 'road') return reg.tiles.length;
  if (reg.type === 'city') return final && !reg.done ? reg.tiles.length + reg.pens : reg.done ? 2 * reg.tiles.length + 2 * reg.pens : reg.tiles.length + reg.pens;
  if (reg.type === 'cloister') return reg.tiles.length;
  return 0;
}
export const supply = (pub, seat) => MEEPLES - pub.meeples.filter((m) => m.seat === seat).length;
// Which features of a tile just placed at k could take a meeple.
export function meepleSpots(pub, k) {
  const t = pub.board[k];
  return featsAt(t.t, t.r).map((f, i) => i).filter((i) => region(pub, k, i).meeples.length === 0);
}

// ---------------------------------------------------------------- a new game
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function newGame(seats, rng, opts = {}) {
  const river = !!opts.river;
  const base = [];
  for (const id of BASE) for (let c = 0; c < TILES[id].n; c++) base.push(id + '#' + c);
  let bag, start;
  if (river) {
    const mids = [];
    for (const id of RIVER) if (!TILES[id].spring && !TILES[id].lake) for (let c = 0; c < TILES[id].n; c++) mids.push(id + '#' + c);
    // the start tile leaves the game when the river is used
    const rest = base.filter((t) => t !== 'D#0');
    bag = [...shuffle(mids, rng), 'R2#0', ...shuffle(rest, rng)];
    start = 'R1#0';
  } else {
    bag = shuffle(base.filter((t) => t !== 'D#0'), rng);
    start = 'D#0';
  }
  const pub = {
    seats: pickColors(seats),
    board: { [key(0, 0)]: { t: start.split('#')[0], c: +start.split('#')[1], r: 0, n: 0 } },
    meeples: [], scores: seats.map(() => 0), turn: 0, phase: 'place', river, riverTurn: 0,
    riverEnd: river ? [0, 0, 2] : null, current: null, left: 0, placed: 1, log: [], seq: 0, result: null,
    breakdown: seats.map(() => ({ road: 0, city: 0, cloister: 0, field: 0 })),
  };
  const game = { pub, bag };
  draw(game);
  return game;
}
const logIt = (pub, e) => { pub.seq += 1; pub.log.push({ n: pub.seq, ...e }); if (pub.log.length > 400) pub.log.splice(0, pub.log.length - 400); };
// Draw the next tile that can go somewhere; any that can't are set aside, as the rules say.
function draw(game) {
  const { pub } = game;
  while (game.bag.length) {
    const t = game.bag.shift();
    const id = t.split('#')[0];
    if (Object.keys(legalSpots(pub, id)).length) { pub.current = t; pub.left = game.bag.length; return; }
    logIt(pub, { t: 'discard', tile: t, seat: pub.turn });
  }
  pub.current = null; pub.left = 0;
  finalScore(pub);
}
export const waitingOn = (pub) => (pub.phase === 'place' ? pub.turn : null);

// ---------------------------------------------------------------- a turn
// cmd: { x, y, r, f } where f is the feature to put a meeple on, or null.
export function act(game, seat, cmd) {
  const { pub } = game;
  if (pub.phase !== 'place') throw new RuleError('The game is over.');
  if (seat !== pub.turn) throw new RuleError('It is not your turn.');
  const tile = pub.current, id = tile.split('#')[0];
  const x = Math.trunc(cmd.x), y = Math.trunc(cmd.y), r = mod(Math.trunc(cmd.r || 0), 4);
  if (!canPlace(pub, id, x, y, r)) throw new RuleError('That tile does not fit there.');
  const k = key(x, y);
  // check the meeple choice before anything changes, so a refused move leaves the table as it was
  if (cmd.f != null && cmd.f !== '') {
    const fi = Math.trunc(cmd.f), opts = placeOptions(pub, tile, x, y, r, seat);
    if (!featsAt(id, r)[fi]) throw new RuleError('There is nothing there to claim.');
    if (opts.left < 1) throw new RuleError('You have no meeples left.');
    if (!opts.spots.includes(fi)) throw new RuleError(finished({ ...pub, board: { ...pub.board, [k]: { t: id, r } } }, k).some((g) => g.meeples.length && g.parts.some((q) => q[0] === k && q[1] === fi)) ? 'That was just scored. Put your meeple somewhere else.' : 'Someone already holds that.');
  }
  pub.board[k] = { t: id, c: +tile.split('#')[1], r, n: pub.placed++ };
  if (KIND[id].rivers.length) {
    const piece = KIND[id].rivers[0], end = pub.riverEnd;
    const edges = [mod(piece[0] + r, 4), piece[1] === 'c' ? 'c' : mod(piece[1] + r, 4)];
    const inEdge = mod(end[2] + 2, 4), out = edges[0] === inEdge ? edges[1] : edges[0];
    if (out === 'c') pub.riverEnd = null;
    else { const turn = out === end[2] ? 0 : out === mod(end[2] + 1, 4) ? 1 : -1; if (turn) pub.riverTurn = turn; pub.riverEnd = [x, y, out]; }
  }
  // House rule: whatever the tile finishes scores first and its meeples come home; then the player may put a
  // meeple (even one that just came back) on any other feature of the tile. A finished feature nobody held
  // can still be claimed, and scores at once.
  const scored = finished(pub, k).filter((reg) => reg.meeples.length).map((reg) => award(pub, reg, false));
  const shut = new Set(scored.flatMap((x) => x.parts.map((p) => p.join('|'))));
  let meeple = null;
  if (cmd.f != null && cmd.f !== '') {
    const fi = Math.trunc(cmd.f);
    const feats = featsAt(id, r);
    if (!feats[fi]) throw new RuleError('There is nothing there to claim.');
    if (shut.has(k + '|' + fi)) throw new RuleError('That was just scored. Put your meeple somewhere else.');
    if (supply(pub, seat) < 1) throw new RuleError('You have no meeples left.');
    if (region(pub, k, fi).meeples.length) throw new RuleError('Someone already holds that.');
    meeple = { seat, k, f: fi };
    pub.meeples.push(meeple);
    const reg = region(pub, k, fi);
    if (reg.done) scored.push(award(pub, reg, false));
  }
  // finished features nobody held: noted for the table (no points)
  for (const reg of finished(pub, k)) if (!reg.meeples.length && (reg.type === 'road' || reg.type === 'city')) { const id0 = reg.parts.map((p) => p.join('|')).sort()[0]; if (![...scored].some((x) => x.parts.map((p) => p.join('|')).sort()[0] === id0)) scored.push({ type: reg.type, pts: value(reg), who: [], parts: reg.parts, back: [], tiles: reg.tiles.length }); }
  logIt(pub, { t: 'place', seat, tile, k, r, meeple, scored });
  pub.turn = (pub.turn + 1) % pub.seats.length;
  draw(game);
}

// Everything the tile at k finishes: its own roads and cities, and any cloister in its ring (each once).
export function finished(pub, k) {
  const out = [];
  const t = pub.board[k];
  const done = new Set();
  featsAt(t.t, t.r).forEach((f, fi) => {
    if (f.type !== 'road' && f.type !== 'city') return;
    const reg = region(pub, k, fi);
    const id = reg.parts.map((p) => p.join('|')).sort()[0];
    if (done.has(id) || !reg.done) return;
    done.add(id);
    out.push(reg);
  });
  const [x, y] = unkey(k);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const nk = key(x + dx, y + dy), n = pub.board[nk];
    if (!n) continue;
    featsAt(n.t, n.r).forEach((f, fi) => {
      if (f.type !== 'cloister') return;
      const reg = region(pub, nk, fi);
      if (reg.done) out.push(reg);
    });
  }
  return out;
}
// For the table while a player is choosing: with this tile placed here, which features can take a meeple,
// and how many meeples the player will have (counting any that come home from what the tile finishes).
export function placeOptions(pub, tile, x, y, r, seat) {
  const id = tile.split('#')[0], k = key(x, y);
  const p2 = { ...pub, board: { ...pub.board, [k]: { t: id, c: +(tile.split('#')[1] || 0), r } }, meeples: [...pub.meeples] };
  const regs = finished(p2, k).filter((reg) => reg.meeples.length);
  const shut = new Set(regs.flatMap((reg) => reg.parts.map((q) => q.join('|'))));
  const home = regs.flatMap((reg) => reg.meeples);
  p2.meeples = p2.meeples.filter((m) => !home.includes(m));
  const left = supply(p2, seat);
  const spots = left < 1 ? [] : featsAt(id, r).map((f, i) => i).filter((i) => !shut.has(k + '|' + i) && region(p2, k, i).meeples.length === 0);
  return { spots, left, home: home.filter((m) => m.seat === seat).length };
}
function award(pub, reg, final) {
  const who = owners(reg.meeples), pts = value(reg, final);
  for (const s of who) { pub.scores[s] += pts; pub.breakdown[s][reg.type] += pts; }
  const back = reg.meeples.map((m) => ({ seat: m.seat, k: m.k, f: m.f }));
  // finished features give their meeples back (farmers stay until the end)
  if (!final) pub.meeples = pub.meeples.filter((m) => !back.some((b) => b.k === m.k && b.f === m.f));
  if (!who.length && !final) return { type: reg.type, pts, who, parts: reg.parts, back, tiles: reg.tiles.length };
  return { type: reg.type, pts, who, parts: reg.parts, back, tiles: reg.tiles.length };
}

// End of the game: unfinished roads, cities and cloisters, then the farms.
export function finalScore(pub) {
  const out = [];
  const seen = new Set();
  for (const m of [...pub.meeples]) {
    const t = pub.board[m.k];
    const f = featsAt(t.t, t.r)[m.f];
    if (f.type === 'field') continue;
    const reg = region(pub, m.k, m.f);
    const id = reg.parts.map((p) => p.join('|')).sort()[0];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(award(pub, reg, true));
  }
  // Farms: each finished city pays 3 to whoever has the most farmers in each farm touching it.
  const farms = farmsOf(pub);
  for (const farm of farms) {
    const who = owners(farm.meeples);
    if (!who.length || !farm.cities.length) continue;
    const pts = 3 * farm.cities.length;
    for (const s of who) { pub.scores[s] += pts; pub.breakdown[s].field += pts; }
    out.push({ type: 'field', pts, who, parts: farm.parts, back: farm.meeples.map((m) => ({ seat: m.seat, k: m.k, f: m.f })), cities: farm.cities.length });
  }
  logIt(pub, { t: 'final', scored: out });
  pub.phase = 'over';
  const best = Math.max(...pub.scores);
  pub.result = { winners: pub.scores.map((s, i) => (s === best ? i : -1)).filter((i) => i >= 0), scores: [...pub.scores] };
  pub.meeples = pub.meeples.filter((m) => { const t = pub.board[m.k]; return featsAt(t.t, t.r)[m.f].type === 'field'; });
}
// Every farm with farmers on it, and the finished cities it touches.
export function farmsOf(pub) {
  const seen = new Set(), farms = [];
  for (const m of pub.meeples) {
    const t = pub.board[m.k];
    if (featsAt(t.t, t.r)[m.f].type !== 'field') continue;
    const reg = region(pub, m.k, m.f);
    const id = reg.parts.map((p) => p.join('|')).sort()[0];
    if (seen.has(id)) continue;
    seen.add(id);
    farms.push({ ...reg, cities: finishedCitiesBy(pub, reg) });
  }
  return farms;
}
export function finishedCitiesBy(pub, reg) {
  const cities = new Map();
  for (const [pk, pf] of reg.parts) {
    const t = pub.board[pk];
    for (const ci of featsAt(t.t, t.r)[pf].cities || []) {
      const c = region(pub, pk, ci);
      if (!c.done) continue;
      const id = c.parts.map((p) => p.join('|')).sort()[0];
      cities.set(id, c);
    }
  }
  return [...cities.values()];
}
