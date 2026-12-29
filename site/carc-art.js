// Carcassonne artwork, drawn as SVG and inspired by the old city itself: honey limestone walls laid in
// courses with crenellations and round towers under slate cones, packed-earth roads with ruts and
// pebbles, dense rooftops of terracotta and slate seen from above, ivy, oleander and meadow grass.
// Each tile is drawn from its rules description (which edges are city, road or field, and what joins
// what), already turned to its rotation, so light and shadow always fall the same way on the table.
// Coordinates are a 100 by 100 tile. Light comes from the top left.

// ---------------------------------------------------------------- random numbers per tile copy
function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const f1 = (n) => +n.toFixed(2);
const P = (a) => a.map((p, i) => (i ? 'L' : 'M') + f1(p[0]) + ',' + f1(p[1])).join('');
const PZ = (a) => P(a) + 'Z';
const LIGHT = [-0.55, -0.83];

// Colours: mix toward white (f > 0) or black (f < 0).
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shade(c, f) {
  const [r, g, b] = hex(c), t = f > 0 ? 255 : 0, k = Math.abs(f);
  const m = (v) => Math.round(v + (t - v) * k).toString(16).padStart(2, '0');
  return '#' + m(r) + m(g) + m(b);
}
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

// ---------------------------------------------------------------- geometry
function quad(a, c, b, n = 16) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}
const inPoly = (pt, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const rot = (p, r) => { let [x, y] = p; for (let i = 0; i < r; i++) [x, y] = [100 - y, x]; return [x, y]; };
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}
const lineDist = (p, pts) => { let d = 1e9; for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(p, pts[i - 1], pts[i])); return d; };
// Points spaced evenly along a line, each with its direction and the normal to its left.
function walk(pts, step) {
  const out = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!L) continue;
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    for (let s = carry; s <= L; s += step) out.push({ p: [a[0] + t[0] * s, a[1] + t[1] * s], t, n: [-t[1], t[0]] });
    carry = (carry - L) % step; if (carry < 0) carry += step;
  }
  return out;
}
function normals(pts) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return [-dy / L, dx / L];
  });
}
const offset = (pts, d, N = normals(pts)) => pts.map((p, i) => [p[0] + N[i][0] * d, p[1] + N[i][1] * d]);
const ribbon = (pts, d1, d2) => { const N = normals(pts); return [...offset(pts, d1, N), ...offset(pts, d2, N).reverse()]; };
const lengthOf = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
function pointAt(pts, frac) {
  const total = lengthOf(pts); let s = total * frac;
  for (let i = 1; i < pts.length; i++) {
    const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (s <= L) { const t = s / L; const d = [(pts[i][0] - pts[i - 1][0]) / L, (pts[i][1] - pts[i - 1][1]) / L]; return { p: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t], t: d, n: [-d[1], d[0]] }; }
    s -= L;
  }
  return { p: pts[pts.length - 1], t: [1, 0], n: [0, 1] };
}

// ---------------------------------------------------------------- the base tiles
// Edges are listed N E S W. city: groups of edges joined into one city. road: pieces, each joining two
// edges, or an edge and the middle (a crossing, cloister or city gate). pen: a shield in the city.
import { TILES, featsAt } from './carc-engine.js';
export { TILES };
const EI = { N: 0, E: 1, S: 2, W: 3 };
const MID = [[50, 0], [100, 50], [50, 100], [0, 50]];

function cubic(a, b, c, d, n = 18) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]));
  }
  return out;
}
// City outlines in the upright frame for a canonical edge set. A city always meets a tile edge from
// 8 to 92 along it, and its wall leaves the edge square on, so walls join cleanly to the next tile.
// The corner between two city edges of one city is city; every other corner is field.
const IN = 8;
const CAPB = [6, 12, 46];
// City outlines in the upright frame. A city covers a whole tile edge, and every wall ends exactly in a
// tile corner, so there are never slivers of field beside a city and farms have clear borders. Walls
// leave a corner on the diagonal, so where walls of two tiles meet in a corner they always make the
// same clean V. The area is the walls joined in order (plus any whole-tile corners listed first).
const K = 40;
function cityShape(set, bendL, bendR) {
  const k = set.length;
  if (k === 4) return { pre: [[0, 0], [100, 0], [100, 100], [0, 100]], walls: [] };
  if (k === 1) {
    // A cap on the N edge, from the NE corner to the NW corner. When another city sits on the next
    // edge, the end at that shared corner hugs its own edge so the two walls part straight away.
    const c1 = bendR ? [58, 9] : [100 - K, K], c2 = bendL ? [42, 9] : [K, K];
    return { pre: [], walls: [[[100, 0], ...cubic([100, 0], c1, c2, [0, 0], 30)]] };
  }
  if (k === 3) { // N, E and W; open to the S
    return { pre: [[0, 0], [100, 0]], walls: [[[100, 100], ...cubic([100, 100], [100 - K, 100 - K], [K, 100 - K], [0, 100], 30)]] };
  }
  if (set[1] - set[0] === 2) { // N and S: a band down the middle
    const r = [[100, 0], ...cubic([100, 0], [72, 28], [72, 72], [100, 100], 24)];
    const l = [[0, 100], ...cubic([0, 100], [28, 72], [28, 28], [0, 0], 24)];
    return { pre: [], walls: [r, l] };
  }
  // N and E: the NE half, the wall running corner to corner and bowing out a little
  return { pre: [[100, 0]], walls: [[[100, 100], ...cubic([100, 100], [74, 82], [18, 26], [0, 0], 30)]] };
}
export function cityFor(edges, r, others = []) {
  const s = edges.map((e) => (EI[e] + r) % 4).sort();
  const taken = others.flat().map((e) => (EI[e] + r) % 4);
  const canon = s.length === 1 ? [[0]] : s.length === 3 ? [[0, 1, 3]] : s.length === 4 ? [[0, 1, 2, 3]] : [[0, 2], [0, 1]];
  for (const c of canon) for (let t = 0; t < 4; t++) {
    if (c.map((i) => (i + t) % 4).sort().join() === s.join()) {
      const sh = s.length === 1 ? cityShape(c, taken.includes((s[0] + 3) % 4), taken.includes((s[0] + 1) % 4)) : cityShape(c);
      const walls = sh.walls.map((w) => w.map((p) => rot(p, t))), pre = sh.pre.map((p) => rot(p, t));
      return { walls, pre, area: [...pre, ...walls.flat()] };
    }
  }
}
// Give a wall line a hand-built wobble: a few overlapping waves that fade to nothing (and flatten) at
// both ends, so the wall still meets the tile edge exactly where and how the next tile expects.
function wobble(pts, R, amp = 1) {
  const L = lengthOf(pts);
  const even = walk(pts, 1).map((k) => k.p);
  even.push(pts[pts.length - 1]);
  if (even.length < 4) return pts;
  const N = normals(even), n = even.length - 1;
  const waves = [[Math.min(2.6, L * 0.03), 1 + R() * 1.2], [Math.min(1.1, L * 0.013), 2.6 + R() * 1.6], [0.32, 6 + R() * 3], [0.06, 16 + R() * 6]].map(([a, f]) => [a * amp, f, R() * 6.28]);
  return even.map((p, i) => {
    const t = i / n, env = Math.pow(Math.sin(Math.PI * t), 2);
    const d = env * waves.reduce((s, [a, f, ph]) => s + a * Math.sin(6.283 * f * t + ph), 0);
    return [p[0] + N[i][0] * d, p[1] + N[i][1] * d];
  });
}
// The line a road follows. It leaves each tile edge square on at the middle, then wanders a little.
function roadLine(a, b, R, end = [50, 50], calm = false) {
  const A = MID[a], inA = [(50 - A[0]) / 50, (50 - A[1]) / 50];
  let base;
  if (b === 'c') base = [A, ...cubic(A, [A[0] + inA[0] * 14, A[1] + inA[1] * 14], [end[0] - inA[0] * 8, end[1] - inA[1] * 8], end, 14)];
  else {
    const B = MID[b], inB = [(50 - B[0]) / 50, (50 - B[1]) / 50];
    const k = (a + 2) % 4 === b ? 30 : 24;
    base = [A, ...cubic(A, [A[0] + inA[0] * k, A[1] + inA[1] * k], [B[0] + inB[0] * k, B[1] + inB[1] * k], B, 26)];
  }
  // wander: a smooth sideways drift that fades to nothing at the tile edges
  const N = normals(base), n = base.length - 1;
  // a big, slow sway (one bow or a lazy S), a smaller bend on top, and a faint ripple
  const sg = R() < 0.5 ? -1 : 1, straight = b !== 'c' && (a + 2) % 4 === b;
  const amp = (b === 'c' ? 3.2 : straight ? (calm ? 8 : 11) : calm ? 5.5 : 7.5) * sg;
  const shape = R() < 0.55 ? 1 : 2, ph = R() * 6.28, fq = 1.6 + R() * 1, ph2 = R() * 6.28, fq2 = 3.5 + R() * 2;
  return base.map((p, i) => {
    const t = i / n, env = Math.pow(Math.sin(t * Math.PI), 1.2);
    const macro = shape === 1 ? Math.sin(t * Math.PI) : 0.8 * Math.sin(t * 2 * Math.PI);
    const d = amp * (macro * (shape === 1 ? Math.pow(Math.sin(t * Math.PI), 0.4) : env) + env * 0.22 * Math.sin(t * 6.28 * fq + ph)) + env * 0.8 * Math.sin(t * 6.28 * fq2 + ph2);
    return [p[0] + N[i][0] * d, p[1] + N[i][1] * d];
  });
}
// ---------------------------------------------------------------- palette
const PAL = {
  grass: '#7fae47', grassLight: '#a9cf63', grassDark: '#4f7d2c',
  earth: '#a07a4a', earthLight: '#c39f6c', earthDark: '#674b2c',
  stone: '#ddd0b3', stoneLight: '#f3ead4', stoneDark: '#6f604a', mortar: '#8c7c62',
  cobble: '#a99472',
  terracotta: ['#b8532f', '#c76a3c', '#a5462b', '#d27a48', '#9c4a30', '#bd5f3a'],
  slate: ['#5e6974', '#6c7681', '#535d67', '#737b84'],
  ivy: ['#3f6b2a', '#4e7f31', '#5f9139'], blossom: ['#e9a2b8', '#f2bccb', '#d9849e', '#f6d3dc'],
};

// ---------------------------------------------------------------- texture filters (one set per tile)
function defs(u, seed) {
  const s = (k) => (seed + k) % 997;
  return `<defs>
  <filter id="${u}mot" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="${s(1)}"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .34  0 0 0 0 .09  2.6 0 0 0 -1.05"/></filter>
  <filter id="${u}sun" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="${s(2)}"/><feColorMatrix values="0 0 0 0 .8  0 0 0 0 .82  0 0 0 0 .4  2.4 0 0 0 -1.15"/></filter>
  <filter id="${u}grain" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${s(3)}"/><feColorMatrix values="0 0 0 0 .12  0 0 0 0 .2  0 0 0 0 .05  2.2 0 0 0 -1.05"/></filter>
  <filter id="${u}blade" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".35 1.4" numOctaves="2" seed="${s(4)}"/><feColorMatrix values="0 0 0 0 .74  0 0 0 0 .84  0 0 0 0 .44  2.8 0 0 0 -1.45"/></filter>
  <filter id="${u}dirt" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".22" numOctaves="3" seed="${s(5)}"/><feColorMatrix values="0 0 0 0 .38  0 0 0 0 .27  0 0 0 0 .14  1.7 0 0 0 -.7"/></filter>
  <filter id="${u}stone" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" seed="${s(6)}" result="n"/><feDiffuseLighting in="n" surfaceScale="1.6" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="48"/></feDiffuseLighting><feColorMatrix in="l" values="0 0 0 0 .2  0 0 0 0 .15  0 0 0 0 .08  -1.1 0 0 0 .95"/></filter>
  <filter id="${u}soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".9"/></filter>
  <filter id="${u}soft2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.8"/></filter>
  <pattern id="${u}cob" width="4.6" height="3.6" patternUnits="userSpaceOnUse" patternTransform="rotate(${seed % 30 - 15})">
    <rect width="4.6" height="3.6" fill="#8d7a5b"/><rect x=".25" y=".25" width="2" height="1.4" rx=".6" fill="#c2ad87"/><rect x="2.5" y=".25" width="1.85" height="1.4" rx=".6" fill="#b49f7a"/>
    <rect x="-.9" y="2" width="2.1" height="1.4" rx=".6" fill="#b7a27c"/><rect x="1.45" y="2" width="2" height="1.4" rx=".6" fill="#c9b48e"/><rect x="3.7" y="2" width="2.1" height="1.4" rx=".6" fill="#b7a27c"/>
  </pattern>
  <radialGradient id="${u}can" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#8dbb52"/><stop offset=".6" stop-color="#4d7f2e"/><stop offset="1" stop-color="#2f5620"/></radialGradient>
  <radialGradient id="${u}cone" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#8d96a0"/><stop offset=".55" stop-color="#5a646f"/><stop offset="1" stop-color="#363d45"/></radialGradient>
  <linearGradient id="${u}drum" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9a76f"/><stop offset=".35" stop-color="#f0d9aa"/><stop offset=".75" stop-color="#cfae76"/><stop offset="1" stop-color="#9c7c4e"/></linearGradient>
  <linearGradient id="${u}coneS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4a535c"/><stop offset=".35" stop-color="#8a939c"/><stop offset=".6" stop-color="#626c76"/><stop offset="1" stop-color="#30373e"/></linearGradient>
  <linearGradient id="${u}gr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#86ad4c"/><stop offset=".55" stop-color="#729c41"/><stop offset="1" stop-color="#5a8634"/></linearGradient>
  </defs>`;
}

// ---------------------------------------------------------------- pieces of scenery
function meadow(R, u, out) {
  out.push(`<rect width="100" height="100" fill="url(#${u}gr)"/>`);
  out.push(`<rect width="100" height="100" filter="url(#${u}sun)" opacity=".75"/>`);
  out.push(`<rect width="100" height="100" filter="url(#${u}mot)" opacity=".7"/>`);
  out.push(`<rect width="100" height="100" filter="url(#${u}blade)" opacity=".7"/>`);
  out.push(`<rect width="100" height="100" filter="url(#${u}stone)" opacity=".18"/>`);
  out.push(`<rect width="100" height="100" filter="url(#${u}grain)" opacity=".6"/>`);
}
function tuft(x, y, R, s = 1, col = '#4f7d2c') {
  let d = '';
  const n = 3 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (R() - 0.5) * 1.6, L = (1.4 + R() * 1.6) * s; d += `M${f1(x + (R() - 0.5) * 1.2 * s)},${f1(y)} q${f1(Math.cos(a) * L * 0.3)},${f1(Math.sin(a) * L * 0.6)} ${f1(Math.cos(a) * L)},${f1(Math.sin(a) * L)}`; }
  return `<path d="${d}" stroke="${col}" stroke-width="${f1(0.38 * s)}" fill="none" stroke-linecap="round"/>`;
}
function flowers(R, out, ok, n) {
  const cols = ['#fbf6e6', '#f5d34f', '#e9a2b8', '#c9b6ec', '#fbf6e6'];
  for (let t = 0, k = 0; t < n * 4 && k < n; t++) {
    const x = 3 + R() * 94, y = 3 + R() * 94; if (!ok([x, y])) continue; k++;
    const c = cols[Math.floor(R() * cols.length)];
    out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(0.45 + R() * 0.35)}" fill="${c}"/><circle cx="${f1(x + 0.9)}" cy="${f1(y + 0.5)}" r=".38" fill="${c}" opacity=".85"/>`);
  }
}
// A tree seen from above: a soft shadow, then a canopy of clustered leaf balls lit from the top left.
function tree(x, y, r, R, u, kind = 'oak') {
  let o = `<ellipse cx="${f1(x + r * 0.55)}" cy="${f1(y + r * 0.75)}" rx="${f1(r * 1.05)}" ry="${f1(r * 0.85)}" fill="#1d3311" opacity=".38" filter="url(#${u}soft)"/>`;
  const balls = [];
  const n = kind === 'cypress' ? 1 : 5 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) { const a = R() * 6.28, d = i === 0 ? 0 : r * (0.35 + R() * 0.3); balls.push([x + Math.cos(a) * d, y + Math.sin(a) * d, r * (i === 0 ? 0.75 : 0.45 + R() * 0.2)]); }
  balls.sort((a, b) => (b[0] + b[1]) - (a[0] + a[1]));
  const base = kind === 'olive' ? ['#7d9452', '#9fb46c', '#5a7038'] : kind === 'cypress' ? ['#2f5a2a', '#4c7c3c', '#1f3d1c'] : ['#4d7f2e', '#7cad4a', '#30561f'];
  for (const [bx, by, br] of balls) {
    o += `<circle cx="${f1(bx)}" cy="${f1(by)}" r="${f1(br)}" fill="${base[2]}"/>`;
    o += `<circle cx="${f1(bx - br * 0.12)}" cy="${f1(by - br * 0.15)}" r="${f1(br * 0.86)}" fill="${base[0]}"/>`;
    o += `<circle cx="${f1(bx - br * 0.32)}" cy="${f1(by - br * 0.36)}" r="${f1(br * 0.45)}" fill="${base[1]}" opacity=".9"/>`;
  }
  for (let i = 0; i < 6; i++) { const a = R() * 6.28, d = R() * r * 0.8; o += `<circle cx="${f1(x + Math.cos(a) * d - r * 0.2)}" cy="${f1(y + Math.sin(a) * d - r * 0.2)}" r="${f1(r * 0.09)}" fill="${shade(base[1], 0.25)}" opacity=".8"/>`; }
  return o;
}
// Oleander: a dark green bush covered in pink blossom, like the one over the wall in the photo.
function oleander(x, y, r, R, u) {
  let o = `<ellipse cx="${f1(x + r * 0.5)}" cy="${f1(y + r * 0.6)}" rx="${f1(r)}" ry="${f1(r * 0.8)}" fill="#1d3311" opacity=".35" filter="url(#${u}soft)"/>`;
  for (let i = 0; i < 4; i++) { const a = R() * 6.28, d = r * 0.35 * R(); o += `<circle cx="${f1(x + Math.cos(a) * d)}" cy="${f1(y + Math.sin(a) * d)}" r="${f1(r * (0.55 + R() * 0.2))}" fill="${['#3d6a2a', '#4b7a33'][i % 2]}"/>`; }
  for (let i = 0; i < 26; i++) {
    const a = R() * 6.28, d = Math.sqrt(R()) * r * 0.9, c = PAL.blossom[Math.floor(R() * 4)];
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    o += `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(0.45 + R() * 0.45)}" fill="${(px - x) + (py - y) < -r * 0.3 ? shade(c, 0.3) : c}"/>`;
  }
  return o;
}
function sheep(x, y, R, u) {
  const a = R() * 6.28, c = Math.cos(a), s = Math.sin(a);
  let o = `<ellipse cx="${f1(x + 0.7)}" cy="${f1(y + 1)}" rx="2.3" ry="1.6" fill="#1d3311" opacity=".35" filter="url(#${u}soft)"/>`;
  o += `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1((a * 180) / Math.PI)})">`;
  o += `<ellipse cx="2.1" cy="0" rx=".85" ry=".65" fill="#3a3330"/>`;
  for (const [dx, dy, r] of [[-.8, -.5, 1.05], [.2, -.6, 1.05], [-.6, .5, 1.05], [.4, .5, 1.05], [-1.3, 0, .9], [.9, 0, .95]]) o += `<circle cx="${dx}" cy="${dy}" r="${r}" fill="#e9e4d6"/>`;
  o += `<circle cx="-.4" cy="-.4" r=".8" fill="#fbf8ef"/></g>`;
  void c; void s;
  return o;
}

// ---------------------------------------------------------------- buildings, seen from the front and above
// Like the printed tiles: you see a building's front wall, a sliver of its right side and its roof.
const OBX = 0.42, OBY = 0.5; // how depth shows on the page: back is up and to the right
const WALLS = ['#e9d6ae', '#e2c998', '#f0e2c2', '#dcc08c', '#ead2a2'];

function stoneFace(pts, base, R, rows) {
  // a wall face with faint courses of stone
  let o = `<path d="${PZ(pts)}" fill="${base}"/>`;
  const [a, b, c, d] = pts; // top left, top right, bottom right, bottom left
  let l = '';
  for (let i = 1; i < rows; i++) {
    const t = i / rows, L = [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t], Rr = [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t];
    l += `M${f1(L[0])},${f1(L[1])}L${f1(Rr[0])},${f1(Rr[1])}`;
    const n = 2 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) { const s = (k + 0.3 + R() * 0.5) / n, tt = (i - 1) / rows; const x0 = a[0] + (d[0] - a[0]) * tt + ((b[0] + (c[0] - b[0]) * tt) - (a[0] + (d[0] - a[0]) * tt)) * s; const y0 = a[1] + (d[1] - a[1]) * tt + ((b[1] + (c[1] - b[1]) * tt) - (a[1] + (d[1] - a[1]) * tt)) * s; l += `M${f1(x0)},${f1(y0)}l${f1((d[0] - a[0]) / rows)},${f1((d[1] - a[1]) / rows)}`; }
  }
  return o + `<path d="${l}" stroke="${shade(base, -0.28)}" stroke-width=".16" opacity=".8"/>`;
}
function windowAt(x, y, s, arch = true) {
  return arch ? `<path d="M${f1(x - s / 2)},${f1(y)}v${f1(-s)}a${f1(s / 2)},${f1(s / 2)} 0 0 1 ${f1(s)},0v${f1(s)}z" fill="#3b2c1f"/><path d="M${f1(x - s / 2)},${f1(y)}h${f1(s)}" stroke="#f3e6c8" stroke-width=".25"/>`
    : `<rect x="${f1(x - s / 2)}" y="${f1(y - s)}" width="${f1(s)}" height="${f1(s)}" fill="#3b2c1f"/><path d="M${f1(x - s / 2)},${f1(y)}h${f1(s)}" stroke="#f3e6c8" stroke-width=".25"/>`;
}
// A house: front at y, centred on x. w wide, d deep, h tall to the eaves. gable: 'side' (ridge runs
// across) or 'front' (the gable end faces you).
function house(x, y, w, d, h, R, u, { gable = R() < 0.5 ? 'side' : 'front', roofCol, wallCol, door: doorAt } = {}) {
  const dx = d * OBX, dy = d * OBY;
  const wallC = wallCol || WALLS[Math.floor(R() * WALLS.length)];
  const rc = roofCol || (R() < 0.22 ? PAL.slate[Math.floor(R() * PAL.slate.length)] : PAL.terracotta[Math.floor(R() * PAL.terracotta.length)]);
  const x0 = x - w / 2, x1 = x + w / 2, ey = y - h, ov = 0.7;
  let o = `<path d="${PZ([[x0, y], [x1, y], [x1 + dx, y - dy], [x1 + dx + h * 0.55, y - dy + h * 0.15], [x1 + h * 0.55, y + h * 0.15], [x0 + h * 0.4, y + h * 0.2]])}" fill="#1a1208" opacity=".35" filter="url(#${u}soft)"/>`;
  // right side wall
  o += stoneFace([[x1, ey], [x1 + dx, ey - dy], [x1 + dx, y - dy], [x1, y]], shade(wallC, -0.22), R, Math.max(2, Math.round(h / 1.6)));
  // front wall
  o += stoneFace([[x0, ey], [x1, ey], [x1, y], [x0, y]], wallC, R, Math.max(2, Math.round(h / 1.6)));
  o += `<path d="M${f1(x0)},${f1(y - 0.15)}h${f1(w)}" stroke="#1a1208" stroke-width=".35" opacity=".35"/>`;
  const rise = Math.min(d * 0.55, 4.5) + w * 0.05;
  if (gable === 'side') {
    const ridge = [[x0 - ov + dx / 2, ey - dy / 2 - rise], [x1 + ov + dx / 2, ey - dy / 2 - rise]];
    // gable end on the right
    o += `<path d="${PZ([[x1, ey], [x1 + dx, ey - dy], [x1 + dx / 2, ey - dy / 2 - rise]])}" fill="${shade(wallC, -0.16)}"/>`;
    // back slope peeking over, then the lit front slope
    o += `<path d="${PZ([ridge[0], ridge[1], [x1 + ov + dx, ey - dy - 0.1], [x0 - ov + dx, ey - dy - 0.1]])}" fill="${shade(rc, -0.3)}"/>`;
    const fr = [[x0 - ov, ey + 0.4], [x1 + ov, ey + 0.4], ridge[1], ridge[0]];
    o += `<path d="${PZ(fr)}" fill="${shade(rc, 0.06)}"/>`;
    let ln = '';
    for (let t = 0.7; t < w + 2 * ov - 0.3; t += 0.9) { const bx = x0 - ov + t; ln += `M${f1(bx)},${f1(ey + 0.4)}L${f1(bx + dx / 2)},${f1(ey - dy / 2 - rise)}`; }
    o += `<path d="${ln}" stroke="${shade(rc, -0.3)}" stroke-width=".2" opacity=".75"/>`;
    for (let k = 1; k < 4; k++) { const t = k / 4; o += `<path d="M${f1(x0 - ov + dx / 2 * t)},${f1(ey + 0.4 - (dy / 2 + rise + 0.4) * t)}h${f1(w + 2 * ov)}" stroke="${shade(rc, -0.25)}" stroke-width=".18" opacity=".6"/>`; }
    o += `<path d="${P(ridge)}" stroke="${shade(rc, -0.4)}" stroke-width=".6" stroke-linecap="round"/><path d="${P(fr.slice(0, 2))}" stroke="${shade(rc, -0.45)}" stroke-width=".4"/>`;
    o += `<path d="${P([[x1 + ov, ey + 0.4], ridge[1]])}" stroke="${shade(rc, -0.45)}" stroke-width=".35"/>`;
    if (R() < 0.45) { const cx = x0 + w * (0.2 + R() * 0.6) + dx / 2, cy = ey - dy / 2 - rise + 0.6; o += `<rect x="${f1(cx - 0.6)}" y="${f1(cy - 2.4)}" width="1.2" height="2.6" fill="${shade(wallC, -0.1)}" stroke="#5a4630" stroke-width=".15"/><rect x="${f1(cx - 0.75)}" y="${f1(cy - 2.6)}" width="1.5" height=".5" fill="#6b5a44"/>`; }
  } else {
    const apex = [x, ey - rise];
    // left and right slopes run back from the front gable
    o += `<path d="${PZ([[x0 - ov, ey + 0.5], apex, [apex[0] + dx, apex[1] - dy], [x0 - ov + dx, ey + 0.5 - dy]])}" fill="${shade(rc, 0.12)}"/>`;
    o += `<path d="${PZ([apex, [x1 + ov, ey + 0.5], [x1 + ov + dx, ey + 0.5 - dy], [apex[0] + dx, apex[1] - dy]])}" fill="${shade(rc, -0.22)}"/>`;
    let ln = '';
    for (let k = 1; k < 5; k++) { const t = k / 5; for (const side of [[x0 - ov, ey + 0.5], [x1 + ov, ey + 0.5]]) { const px = side[0] + (apex[0] - side[0]) * t, py = side[1] + (apex[1] - side[1]) * t; ln += `M${f1(px)},${f1(py)}l${f1(dx)},${f1(-dy)}`; } }
    o += `<path d="${ln}" stroke="${shade(rc, -0.35)}" stroke-width=".2" opacity=".7"/>`;
    o += `<path d="${PZ([[x0, ey], [x1, ey], apex])}" fill="${shade(wallC, 0.04)}"/>`;
    o += `<path d="${P([[x0 - ov, ey + 0.5], apex, [x1 + ov, ey + 0.5]])}" fill="none" stroke="${shade(rc, -0.45)}" stroke-width=".55" stroke-linejoin="round"/>`;
    o += `<path d="${P([apex, [apex[0] + dx, apex[1] - dy]])}" stroke="${shade(rc, -0.45)}" stroke-width=".5"/>`;
    o += windowAt(x, ey - rise * 0.25, 1.1, true);
  }
  // door and windows on the front
  const door = doorAt !== undefined ? doorAt : x + (gable === 'front' ? 0 : (R() - 0.5) * w * 0.4);
  if (doorAt === undefined) o += `<path d="M${f1(door - 0.9)},${f1(y)}v-2.4a.9.9 0 0 1 1.8,0v2.4z" fill="#5a3b22"/>`;
  const nw = Math.floor(w / 3.2);
  for (let i = 0; i < nw; i++) { const wx = x0 + (i + 0.5) * (w / nw); if (Math.abs(wx - door) < 1.8) continue; o += windowAt(wx, ey + h * 0.45, 0.95, R() < 0.5); }
  return o;
}
// A round tower: a stone drum and a slate cone, seen from the front.
function tower(x, y, r, ht, R, u) {
  let o = `<ellipse cx="${f1(x + r * 0.9)}" cy="${f1(y + r * 0.25)}" rx="${f1(r * 1.6)}" ry="${f1(r * 0.55)}" fill="#1a1208" opacity=".4" filter="url(#${u}soft)"/>`;
  const top = y - ht;
  o += `<path d="M${f1(x - r)},${f1(top)}V${f1(y)}A${f1(r)},${f1(r * 0.4)} 0 0 0 ${f1(x + r)},${f1(y)}V${f1(top)}Z" fill="url(#${u}drum)"/>`;
  let l = '';
  for (let yy = top + 1.6; yy < y; yy += 1.6) l += `M${f1(x - r)},${f1(yy)}A${f1(r)},${f1(r * 0.4)} 0 0 0 ${f1(x + r)},${f1(yy)}`;
  o += `<path d="${l}" stroke="#8a6d45" stroke-width=".18" fill="none" opacity=".7"/>`;
  o += windowAt(x - r * 0.15, top + ht * 0.45, 0.9, true);
  const cr = r * 1.18, apex = top - r * 2.6;
  o += `<path d="M${f1(x - cr)},${f1(top)}A${f1(cr)},${f1(cr * 0.4)} 0 0 0 ${f1(x + cr)},${f1(top)}L${f1(x)},${f1(apex)}Z" fill="url(#${u}coneS)"/>`;
  let s = '';
  for (let k = 1; k < 6; k++) { const t = k / 6, rr = cr * (1 - t), yy = top - (top - apex) * t; s += `M${f1(x - rr)},${f1(yy)}A${f1(rr)},${f1(rr * 0.4)} 0 0 0 ${f1(x + rr)},${f1(yy)}`; }
  o += `<path d="${s}" stroke="#2a3036" stroke-width=".18" fill="none" opacity=".6"/>`;
  o += `<path d="M${f1(x)},${f1(apex)}v-1.6" stroke="#5a4a36" stroke-width=".35"/><circle cx="${f1(x)}" cy="${f1(apex - 1.7)}" r=".4" fill="#c9a14a"/>`;
  return o;
}

// City wall: a band of laid stone standing up off the ground, so you see its top and the face that
// turns toward you, with merlons along the outside and a shadow on the grass.
function wall(pts, side, R, u, out, gaps = []) {
  const W = 2.8, H = 4.4; // half width of the top, height of the face
  const outer = -side, inner = side;
  const band = ribbon(pts, -W, W);
  const cut = (q) => gaps.some((g) => Math.hypot(q[0] - g[0], q[1] - g[1]) < g[2]);
  out.push(`<path d="${PZ(ribbon(pts, outer * W, outer * (W + 3.6)))}" fill="#1c1a0c" opacity=".4" filter="url(#${u}soft2)" transform="translate(1.2 1.6)"/>`);
  out.push(`<path d="${PZ(ribbon(pts, inner * W, inner * (W + 2.4)))}" fill="#2b1e10" opacity=".28" filter="url(#${u}soft)" transform="translate(.6 1)"/>`);
  // the face: the band repeated downward
  let face = '';
  for (let k = H; k > 0; k -= 0.4) face += `<path d="${PZ(band)}" transform="translate(0 ${f1(k)})"/>`;
  out.push(`<g fill="${shade(PAL.stone, -0.18)}">${face}</g>`);
  const fc = `${u}fc${out.length}`;
  out.push(`<clipPath id="${fc}">${face}</clipPath><g clip-path="url(#${fc})"><rect width="100" height="100" filter="url(#${u}stone)" opacity=".6"/>`);
  let mort = '';
  for (const k of [1.1, 2.2, 3.3]) mort += `<path d="${P(offset(pts, -W))}" transform="translate(0 ${k})"/><path d="${P(offset(pts, W))}" transform="translate(0 ${k})"/>`;
  out.push(`<g fill="none" stroke="${PAL.stoneDark}" stroke-width=".26" opacity=".85">${mort}</g>`);
  let joints = '';
  for (const k of walk(pts, 2.2)) for (const s of [-W, W]) { const p = [k.p[0] + k.n[0] * s, k.p[1] + k.n[1] * s], j = (R() - 0.5) * 1.2, row = Math.floor(R() * 4); joints += `M${f1(p[0] + k.t[0] * j)},${f1(p[1] + k.t[1] * j + row * 1.1)}v1.1`; }
  out.push(`<path d="${joints}" stroke="${PAL.stoneDark}" stroke-width=".2" opacity=".6"/></g>`);
  out.push(`<path d="${PZ(band)}" transform="translate(0 ${H})" fill="none" stroke="#5a4630" stroke-width=".3" opacity=".6"/>`);
  // the top: laid blocks
  out.push(`<path d="${PZ(band)}" fill="${PAL.stone}"/>`);
  let blocks = '';
  const total = lengthOf(pts);
  for (const [a, b] of [[-W, 0], [0, W]]) {
    let s = R() * 2;
    while (s < total) {
      const L = 1.4 + R() * 1.8, p0 = pointAt(pts, s / total), p1 = pointAt(pts, Math.min(1, (s + L - 0.2) / total));
      const q = [[p0.p[0] + p0.n[0] * a, p0.p[1] + p0.n[1] * a], [p1.p[0] + p1.n[0] * a, p1.p[1] + p1.n[1] * a], [p1.p[0] + p1.n[0] * b, p1.p[1] + p1.n[1] * b], [p0.p[0] + p0.n[0] * b, p0.p[1] + p0.n[1] * b]];
      blocks += `<path d="${PZ(q)}" fill="${mix(PAL.stone, [PAL.stoneLight, '#d2c3a2', '#e4d8bc', '#c7b796', '#dccdae', '#ece2c8', '#bfae8c'][Math.floor(R() * 7)], 0.75)}"/>`;
      s += L;
    }
  }
  out.push(`<g stroke="${PAL.mortar}" stroke-width=".18">${blocks}</g>`);
  out.push(`<path d="${P(offset(pts, -W))}" fill="none" stroke="#f3e2bb" stroke-width=".3" opacity=".7"/>`);
  // merlons: little raised blocks along the outer edge, with their own front faces
  let mer = '';
  for (const k of walk(pts, 2.9)) {
    if (cut(k.p)) continue;
    const a = outer * W, b = outer * (W - 1.7);
    const q = [-0.8, 0.8].map((dt) => [k.p[0] + k.t[0] * dt, k.p[1] + k.t[1] * dt]);
    const qp = [[q[0][0] + k.n[0] * a, q[0][1] + k.n[1] * a], [q[1][0] + k.n[0] * a, q[1][1] + k.n[1] * a], [q[1][0] + k.n[0] * b, q[1][1] + k.n[1] * b], [q[0][0] + k.n[0] * b, q[0][1] + k.n[1] * b]];
    for (let h = 2; h > 0; h -= 0.3) mer += `<path d="${PZ(qp.map((p) => [p[0], p[1] - h + 2]))}" fill="${shade(PAL.stone, -0.3)}"/>`;
    mer += `<path d="${PZ(qp.map((p) => [p[0], p[1] - 2]))}" fill="${PAL.stoneLight}" stroke="${PAL.stoneDark}" stroke-width=".2"/>`;
  }
  out.push(mer);
  // ivy now and then on the outside
  for (let i = 0; i < 2; i++) {
    if (R() < 0.45) continue;
    const k = pointAt(pts, 0.15 + R() * 0.7);
    const c = [k.p[0] + k.n[0] * outer * (W + 0.5), k.p[1] + k.n[1] * outer * (W + 0.5) + 1.5];
    if (cut(c)) continue;
    let iv = '';
    for (let j = 0; j < 16; j++) { const dt = (R() - 0.5) * 6, dn = R() * 2.4; const x = c[0] + k.t[0] * dt + k.n[0] * outer * dn, y = c[1] + k.t[1] * dt + k.n[1] * outer * dn + R() * 2; iv += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(0.55 + R() * 0.55)}" ry="${f1(0.45 + R() * 0.4)}" fill="${PAL.ivy[Math.floor(R() * 3)]}"/>`; }
    out.push(iv);
  }
}

// A heraldic shield: blue field with a white cross, gold rim.
function shield(x, y, u) {
  return `<g transform="translate(${f1(x)} ${f1(y)}) scale(1.35)"><path d="M-6.4,-7.4 H6.4 V-.5 C6.4,4.8 2.8,7.4 0,9 C-2.8,7.4 -6.4,4.8 -6.4,-.5Z" fill="#fff8e4" opacity=".55" filter="url(#${u}soft)"/><path d="M-5,-6 H5 V-.5 C5,3.8 2.2,6 0,7.4 C-2.2,6 -5,3.8 -5,-.5Z" fill="#1a1208" opacity=".45" filter="url(#${u}soft)" transform="translate(1 1.4)"/>
  <path d="M-5.6,-6.6 H5.6 V-.5 C5.6,4.2 2.4,6.6 0,8.1 C-2.4,6.6 -5.6,4.2 -5.6,-.5Z" fill="#e6bd4f" stroke="#5a4214" stroke-width=".55"/>
  <path d="M-4.6,-5.6 H4.6 V-.5 C4.6,3.6 2,5.6 0,6.9 C-2,5.6 -4.6,3.6 -4.6,-.5Z" fill="#1f4fb3"/>
  <path d="M-4.6,-5.6 H0 V6.9 C-2,5.6 -4.6,3.6 -4.6,-.5Z" fill="#fff" opacity=".1"/>
  <path d="M-3.4,-1.6 H3.4 M0,-4.6 V5.3" stroke="#f6f1e3" stroke-width="1.5"/>
  <path d="M-4.2,-5.2 H4.2" stroke="#fff" stroke-width=".4" opacity=".5"/></g>`;
}

function cypress(x, y, h, R, u) {
  return `<ellipse cx="${f1(x + h * 0.35)}" cy="${f1(y + 0.4)}" rx="${f1(h * 0.42)}" ry="${f1(h * 0.12)}" fill="#1a1208" opacity=".35" filter="url(#${u}soft)"/>
  <path d="M${f1(x)},${f1(y - h)} C${f1(x + h * 0.22)},${f1(y - h * 0.6)} ${f1(x + h * 0.2)},${f1(y - h * 0.1)} ${f1(x)},${f1(y)} C${f1(x - h * 0.2)},${f1(y - h * 0.1)} ${f1(x - h * 0.22)},${f1(y - h * 0.6)} ${f1(x)},${f1(y - h)}Z" fill="#2f5a2a"/>
  <path d="M${f1(x)},${f1(y - h)} C${f1(x - h * 0.2)},${f1(y - h * 0.6)} ${f1(x - h * 0.15)},${f1(y - h * 0.15)} ${f1(x - h * 0.02)},${f1(y - h * 0.05)} C${f1(x - h * 0.06)},${f1(y - h * 0.4)} ${f1(x - h * 0.05)},${f1(y - h * 0.75)} ${f1(x)},${f1(y - h)}Z" fill="#4f8a3c"/>`;
}

// The abbey, like the printed tiles: a stone church with a red roof and a bell tower, seen from the
// front, standing in a small garden. Its door faces south, where a road can arrive.
function cloister(R, u, out, roadIn, y = 60, x = 50) {
  // garden plot
  out.push(`<ellipse cx="${x + 2}" cy="${y + 1}" rx="27" ry="10" fill="#1a1208" opacity=".2" filter="url(#${u}soft2)"/>`);
  // the grain texture fills its whole filter box, so it is clipped to the lawn or it would cover the tile
  out.push(`<ellipse cx="${x}" cy="${y - 1}" rx="26" ry="9.5" fill="#94bd5e"/><clipPath id="${u}lawn"><ellipse cx="${x}" cy="${y - 1}" rx="26" ry="9.5"/></clipPath><rect width="100" height="100" clip-path="url(#${u}lawn)" filter="url(#${u}grain)" opacity=".5"/>`);
  let beds = '';
  for (let i = 0; i < 4; i++) { const bx = x - 22 + i * 3.2; beds += `<path d="M${f1(bx)},${f1(y + 4)}l2.2,-5" stroke="#5f8f3a" stroke-width="1.6" stroke-linecap="round"/>`; }
  for (let i = 0; i < 3; i++) { const bx = x + 13 + i * 3.2; beds += `<path d="M${f1(bx)},${f1(y + 4)}l2.2,-5" stroke="#6a9a3e" stroke-width="1.6" stroke-linecap="round"/>`; }
  out.push(beds);
  // nave: long side-gabled church
  out.push(house(x + 4, y, 26, 12, 11, R, u, { gable: 'side', roofCol: '#b94f2f', wallCol: '#ecd9b2', door: x }));
  // apse at the east end
  const ax = x + 17 + 2.5, ay = y - 3;
  out.push(`<path d="M${ax},${ay - 9} a4.5,4.5 0 0 1 0,9 z" fill="#d8c294"/><path d="M${ax},${ay - 9} l3,-3.6 a4.5,2.2 0 0 1 2.6,4.4 L${ax + 1.5},${ay - 4.5}z" fill="#a8452a"/>`);
  // bell tower at the west end, in front
  const tx = x - 13, tw = 9, td = 8, th = 23;
  const dx = td * OBX, dy = td * OBY, ey = y - th;
  out.push(`<path d="${PZ([[tx - tw / 2, y], [tx + tw / 2, y], [tx + tw / 2 + 6, y + 2], [tx - tw / 2 + 5, y + 2.5]])}" fill="#1a1208" opacity=".3" filter="url(#${u}soft)"/>`);
  out.push(stoneFace([[tx + tw / 2, ey], [tx + tw / 2 + dx, ey - dy], [tx + tw / 2 + dx, y - dy], [tx + tw / 2, y]], '#c9b28a', R, 12));
  out.push(stoneFace([[tx - tw / 2, ey], [tx + tw / 2, ey], [tx + tw / 2, y], [tx - tw / 2, y]], '#efdfbd', R, 12));
  out.push(windowAt(tx, ey + 5, 2, true) + windowAt(tx, ey + 12, 1.2, true));
  out.push(`<path d="M${tx - tw / 2},${ey + 7.5}h${tw}" stroke="#b9a37c" stroke-width=".5"/>`);
  // pyramid roof: front face, right face
  const ap = [tx + dx / 2, ey - dy / 2 - 9];
  out.push(`<path d="${PZ([[tx - tw / 2 - 0.6, ey + 0.4], [tx + tw / 2 + 0.6, ey + 0.4], ap])}" fill="#c35a35"/><path d="${PZ([[tx + tw / 2 + 0.6, ey + 0.4], [tx + tw / 2 + dx + 0.6, ey - dy + 0.4], ap])}" fill="#8e3a22"/>`);
  out.push(`<path d="M${f1(ap[0])},${f1(ap[1])}v-2.6M${f1(ap[0] - 1)},${f1(ap[1] - 1.8)}h2" stroke="#5a4a36" stroke-width=".45"/>`);
  let tl = '';
  for (let k = 1; k < 5; k++) { const t = k / 5; tl += `M${f1(tx - tw / 2 - 0.6 + (ap[0] - tx + tw / 2 + 0.6) * t)},${f1(ey + 0.4 + (ap[1] - ey - 0.4) * t)}L${f1(tx + tw / 2 + 0.6 + (ap[0] - tx - tw / 2 - 0.6) * t)},${f1(ey + 0.4 + (ap[1] - ey - 0.4) * t)}`; }
  out.push(`<path d="${tl}" stroke="#7d2f1b" stroke-width=".2" opacity=".7"/>`);
  // big door in the middle of the nave front, where the road arrives
  out.push(`<path d="M${x - 1.6},${y}v-4.2a1.6,1.6 0 0 1 3.2,0v4.2z" fill="#4a3220" stroke="#d8c39b" stroke-width=".4"/>`);
  if (roadIn) out.push(`<path d="M${x - 3},${y + 0.2} h6 l.8,2 h-7.6z" fill="#cdb48a"/>`);
  out.push(cypress(x - 22, y + 1, 9, R, u) + cypress(x + 24, y + 2, 8, R, u));
}

// Where three or four roads meet: a cottage stands at the crossing, and the roads end at its walls.
function hamlet(R, u, out, hx = 50, hy = 52) {
  out.push(`<ellipse cx="${f1(hx)}" cy="${f1(hy)}" rx="10" ry="6" fill="${PAL.earth}"/><ellipse cx="${f1(hx)}" cy="${f1(hy)}" rx="10" ry="6" filter="url(#${u}dirt)" opacity=".6"/>`);
  out.push(house(hx, hy + 4, 11, 8, 6.5, R, u, { gable: R() < 0.5 ? 'front' : 'side' }));
  out.push(`<rect x="${f1(hx + 8)}" y="${f1(hy + 2)}" width="2.4" height="2.2" fill="#a27a4c" stroke="#5a3b22" stroke-width=".2"/>`);
}

// Packed-earth road with ragged edges, wobbly ruts, a lighter crown, pebbles and the odd puddle.
function road(line, R, u, out, ends) {
  const n = line.length - 1;
  const N = normals(line);
  const wob = [R() * 6.28, R() * 6.28, R() * 6.28];
  const half = (i, sg) => {
    const t = i / n, env = Math.min(1, t * 6, ends ? 1 : (1 - t) * 6);
    return 4.1 + env * (0.6 * Math.sin(t * 9 + wob[0] + sg) + 0.35 * Math.sin(t * 23 + wob[1] * sg) + 0.25 * Math.sin(t * 41 + wob[2]));
  };
  const L = line.map((p, i) => [p[0] + N[i][0] * half(i, 1), p[1] + N[i][1] * half(i, 1)]);
  const Rr = line.map((p, i) => [p[0] - N[i][0] * half(i, -1), p[1] - N[i][1] * half(i, -1)]);
  const poly = [...L, ...Rr.reverse()];
  out.push(`<path d="${PZ(poly)}" fill="#2c3e18" opacity=".3" filter="url(#${u}soft)" transform="translate(.4 .7)"/>`);
  out.push(`<path d="${PZ(poly)}" fill="${PAL.earth}" stroke="${PAL.earthDark}" stroke-width=".7" stroke-linejoin="round"/>`);
  const id = `${u}rd${out.length}`;
  out.push(`<clipPath id="${id}"><path d="${PZ(poly)}"/></clipPath><g clip-path="url(#${id})"><rect width="100" height="100" filter="url(#${u}dirt)" opacity=".8"/><rect width="100" height="100" filter="url(#${u}stone)" opacity=".3"/>`);
  out.push(`<path d="${P(line)}" fill="none" stroke="${PAL.earthLight}" stroke-width="3" opacity=".5" filter="url(#${u}soft)"/>`);
  for (const k of [-2.2, 2.2]) {
    const rut = line.map((p, i) => { const w = k + 0.5 * Math.sin(i * 0.9 + wob[0] * k); return [p[0] + N[i][0] * w, p[1] + N[i][1] * w]; });
    out.push(`<path d="${P(rut)}" fill="none" stroke="${shade(PAL.earthDark, -0.12)}" stroke-width="1" opacity=".42" stroke-linecap="round"/><path d="${P(rut.map((p, i) => [p[0] + N[i][0] * 0.55, p[1] + N[i][1] * 0.55]))}" fill="none" stroke="${PAL.earthLight}" stroke-width=".3" opacity=".55"/>`);
  }
  if (R() < 0.35) { const k = pointAt(line, 0.3 + R() * 0.4); out.push(`<ellipse cx="${f1(k.p[0] + k.n[0] * 1.5)}" cy="${f1(k.p[1] + k.n[1] * 1.5)}" rx="2.2" ry="1.2" fill="#6d6a5a" opacity=".55" transform="rotate(${f1(Math.atan2(k.t[1], k.t[0]) * 57.3)} ${f1(k.p[0] + k.n[0] * 1.5)} ${f1(k.p[1] + k.n[1] * 1.5)})"/><ellipse cx="${f1(k.p[0] + k.n[0] * 1.5 - 0.4)}" cy="${f1(k.p[1] + k.n[1] * 1.5 - 0.3)}" rx="1.1" ry=".45" fill="#c9d2d6" opacity=".55"/>`); }
  let peb = '';
  for (const k of walk(line, 1.4)) {
    if (R() < 0.5) continue;
    const off = (R() - 0.5) * 7, x = k.p[0] + k.n[0] * off, y = k.p[1] + k.n[1] * off, r = 0.22 + R() * 0.45;
    peb += `<ellipse cx="${f1(x + 0.15)}" cy="${f1(y + 0.2)}" rx="${f1(r)}" ry="${f1(r * 0.8)}" fill="#3b2c19" opacity=".35"/><ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(r)}" ry="${f1(r * 0.8)}" fill="${['#d9cdb4', '#a99b84', '#c4b394', '#8e816c'][Math.floor(R() * 4)]}"/>`;
  }
  out.push(peb + '</g>');
  // grass creeping over the edges
  let tf = '';
  for (let i = 1; i < n; i++) for (const [side, sg] of [[L, 1], [Rr, -1]]) {
    if (R() < 0.45) continue;
    const p = sg > 0 ? L[i] : line.map((q, j) => [q[0] - N[j][0] * half(j, -1), q[1] - N[j][1] * half(j, -1)])[i];
    tf += tuft(p[0] + (R() - 0.5), p[1] + 0.6, R, 0.8 + R() * 0.5, R() < 0.5 ? '#4f7d2c' : '#6a9a3a');
    void side;
  }
  out.push(tf);
}

// The river: muddy banks, reeds, deep blue water with a lighter current and ripples. A spring wells up from
// a rocky pool; the lake is a wide water at the middle of its tile.
function river(line, R, u, out, end) {
  // A wide, pale, painted river: it swells and narrows, its banks are soft grass and bushes, darker water runs
  // along the banks and light streaks flow down the middle, with now and then a small island.
  const n = line.length - 1, N = normals(line);
  const wob = [R() * 6.28, R() * 6.28, R() * 6.28];
  const isle = end ? -1 : R() < 0.55 ? 0.35 + R() * 0.3 : -1;
  const half = (i, sg) => {
    const t = i / n, env = Math.min(1, t * 5, end ? 1 : (1 - t) * 5);
    const swell = isle >= 0 ? Math.exp(-Math.pow((t - isle) / 0.1, 2)) * 4.5 : 0;
    return 7.5 + env * (1.6 * Math.sin(t * 7 + wob[0] + sg) + 0.7 * Math.sin(t * 17 + wob[1] * sg) + swell);
  };
  const L = line.map((p, i) => [p[0] + N[i][0] * half(i, 1), p[1] + N[i][1] * half(i, 1)]);
  const Rr = line.map((p, i) => [p[0] - N[i][0] * half(i, -1), p[1] - N[i][1] * half(i, -1)]);
  const poly = [...L, ...[...Rr].reverse()];
  out.push(`<path d="${PZ(poly)}" fill="#2c4a18" opacity=".35" filter="url(#${u}soft)" transform="translate(.4 .8)"/>`);
  out.push(`<path d="${PZ(poly)}" fill="#cfe5f1" stroke="#5c7d3a" stroke-width="1.6" stroke-linejoin="round"/>`);
  const id = `${u}rv${out.length}`;
  out.push(`<clipPath id="${id}"><path d="${PZ(poly)}"/></clipPath><g clip-path="url(#${id})">`);
  out.push(`<path d="${PZ(poly)}" fill="#9cc9e6"/>`);
  // deeper water along both banks
  out.push(`<path d="${P(L)}" fill="none" stroke="#5f9fcf" stroke-width="3.4" opacity=".75" filter="url(#${u}soft)"/><path d="${P(Rr)}" fill="none" stroke="#5f9fcf" stroke-width="3.4" opacity=".75" filter="url(#${u}soft)"/>`);
  out.push(`<path d="${P(line)}" fill="none" stroke="#c4e2f3" stroke-width="5" opacity=".7" filter="url(#${u}soft)"/>`);
  // painted streaks of current
  let fl = '';
  for (let k = 0; k < 9; k++) {
    const off = (R() - 0.5) * 9, a0 = R() * 0.7, a1 = Math.min(1, a0 + 0.15 + R() * 0.3);
    const seg = line.filter((_, i) => i / n >= a0 && i / n <= a1).map((p, j, arr) => { const i = line.indexOf(p); const o = off * (half(i, off > 0 ? 1 : -1) / 8); return [p[0] + N[i][0] * o, p[1] + N[i][1] * o]; });
    if (seg.length > 1) fl += `<path d="${P(seg)}" fill="none" stroke="${R() < 0.6 ? '#ffffff' : '#e3f2fa'}" stroke-width="${f1(0.35 + R() * 0.45)}" stroke-linecap="round" opacity="${f1(0.55 + R() * 0.4)}"/>`;
  }
  out.push(fl);
  if (isle >= 0) {
    const k = pointAt(line, isle), ang = (Math.atan2(k.t[1], k.t[0]) * 180) / Math.PI;
    out.push(`<g transform="translate(${f1(k.p[0])} ${f1(k.p[1])}) rotate(${f1(ang)})"><ellipse rx="5.2" ry="2.4" fill="#e6d6a8" stroke="#a89567" stroke-width=".3"/><ellipse rx="4.2" ry="1.8" fill="#6fa84a"/><circle cx="-1.2" cy="-.3" r="1.2" fill="#3f6a2a"/><circle cx="1.4" cy=".2" r="1" fill="#4f7d31"/></g>`);
  }
  out.push('</g>');
  // bushes and tufts along the banks
  let bk = '';
  for (const [side, sg] of [[L, 1], [Rr, -1]]) for (let i = 2; i < n - 1; i += 2) {
    if (R() < 0.55) continue;
    const p = side[i], o = [N[i][0] * sg, N[i][1] * sg], d = 0.8 + R() * 1.2, x = p[0] + o[0] * d, y = p[1] + o[1] * d;
    if (R() < 0.35) bk += `<circle cx="${f1(x + 0.4)}" cy="${f1(y + 0.6)}" r="${f1(1.6)}" fill="#1d3311" opacity=".3"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(1.3 + R())}" fill="${R() < 0.5 ? '#3f6a2a' : '#4b7a33'}"/><circle cx="${f1(x - 0.4)}" cy="${f1(y - 0.5)}" r=".6" fill="#6a9a44"/>`;
    else bk += tuft(x, y + 0.6, R, 1 + R() * 0.5, R() < 0.5 ? '#3f6a2a' : '#5b8a36');
  }
  out.push(bk);
  river.poly = poly;
  if (end === 'spring') {
    const [x, y] = line[line.length - 1];
    out.push(`<circle cx="${x + 1}" cy="${y + 1.5}" r="10" fill="#1a1208" opacity=".3" filter="url(#${u}soft)"/><circle cx="${x}" cy="${y}" r="9.4" fill="#8a7a52"/><circle cx="${x}" cy="${y}" r="7.6" fill="#9cc9e6"/><circle cx="${x}" cy="${y + 0.5}" r="5.2" fill="#5f9fcf"/><circle cx="${x + 0.3}" cy="${y + 0.8}" r="3" fill="#3f78b0"/><circle cx="${x - 1.4}" cy="${y - 1.6}" r="2.2" fill="#a8d6ec" opacity=".8"/>`);
    let rocks = '';
    for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.28 + R() * 0.3, rr = 8.6 + R() * 1.2, rx = x + Math.cos(a) * rr, ry = y + Math.sin(a) * rr, sz = 1.2 + R() * 1.1; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.atan2(line[0][1] - y, line[0][0] - x)) < 0.5) continue; rocks += `<ellipse cx="${f1(rx + 0.3)}" cy="${f1(ry + 0.5)}" rx="${f1(sz)}" ry="${f1(sz * 0.75)}" fill="#3b2c19" opacity=".35"/><ellipse cx="${f1(rx)}" cy="${f1(ry)}" rx="${f1(sz)}" ry="${f1(sz * 0.75)}" fill="${['#b9b2a2', '#a39a87', '#cfc8b6'][i % 3]}" stroke="#6f6656" stroke-width=".2"/>`; }
    out.push(rocks);
  }
  if (end === 'lake') {
    const [x, y] = line[line.length - 1];
    const blob = [...Array(18)].map((_, i) => { const a = (i / 18) * 6.283, rr = 22 + Math.sin(a * 3 + 1) * 3 + R() * 2; return [x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.78]; });
    out.push(`<path d="${PZ(blob)}" fill="#1a1208" opacity=".25" filter="url(#${u}soft2)" transform="translate(1 2)"/><path d="${PZ(blob)}" fill="#8a7a52" stroke="#6b5c3c" stroke-width=".5"/>`);
    const inner = blob.map(([bx, by]) => [x + (bx - x) * 0.9, y + (by - y) * 0.9]);
    out.push(`<path d="${PZ(inner)}" fill="#9cc9e6"/><path d="${PZ(inner.map(([bx, by]) => [x + (bx - x) * 0.78, y + 1 + (by - y) * 0.74]))}" fill="#5f9fcf"/><path d="${PZ(inner.map(([bx, by]) => [x + 1 + (bx - x) * 0.55, y + 2 + (by - y) * 0.5]))}" fill="#3f78b0"/><ellipse cx="${x - 5}" cy="${y - 4}" rx="7" ry="3" fill="#a8d6ec" opacity=".35" filter="url(#${u}soft)"/>`);
    for (let i = 0; i < 5; i++) out.push(`<path d="M${f1(x - 12 + R() * 22)},${f1(y - 8 + R() * 14)} h${f1(2 + R() * 3)}" stroke="#d6ecf6" stroke-width=".35" opacity=".7"/>`);
    let lr = '';
    for (const [bx, by] of blob) if (R() < 0.6) lr += tuft(bx, by + 0.6, R, 1.3, R() < 0.5 ? '#3f6a2a' : '#5b8a36');
    out.push(lr + `<ellipse cx="${x + 9}" cy="${y + 6}" rx="1.6" ry="1.1" fill="#5f9a46"/><ellipse cx="${x - 10}" cy="${y + 7}" rx="1.4" ry="1" fill="#5f9a46"/><circle cx="${x - 9.6}" cy="${y + 6.7}" r=".45" fill="#f6e7f0"/>`);
    // a little rowing boat
    out.push(`<g transform="translate(${x + 4} ${y - 3}) rotate(-18)"><ellipse cx=".6" cy="1" rx="4.4" ry="1.5" fill="#1a1208" opacity=".3"/><path d="M-4,0 Q0,2.4 4,0 L3.2,-1.2 H-3.2Z" fill="#8a5a32" stroke="#4a2e16" stroke-width=".3"/><path d="M-2,-.8 l-3,-1.4 M2,-.8 l3,-1.4" stroke="#6b4226" stroke-width=".35"/></g>`);
  }
}
// A stone bridge fitted to where a road crosses the river: it starts on one bank and ends on the other, runs
// straight between them at the road's own angle and width, humps a little in the middle, has stone ends on
// both banks and throws a shadow on the water.
function bridge(line, water, u) {
  const inside = line.map((p) => inPoly(p, water));
  const first = inside.indexOf(true), last = inside.lastIndexOf(true);
  if (first < 0) return '';
  const a0 = line[Math.max(0, first - 1)], b0 = line[Math.min(line.length - 1, last + 1)];
  const len = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1, t = [(b0[0] - a0[0]) / len, (b0[1] - a0[1]) / len], n = [-t[1], t[0]];
  const ext = 2.4, A = [a0[0] - t[0] * ext, a0[1] - t[1] * ext], B = [b0[0] + t[0] * ext, b0[1] + t[1] * ext];
  const L2 = len + 2 * ext, W = 4.7;
  const at = (s, w) => [A[0] + t[0] * s + n[0] * w, A[1] + t[1] * s + n[1] * w];
  // the hump: sides bow out a touch in the middle, so the deck reads as an arch seen from above
  const side = (w, k) => [...Array(13)].map((_, i) => { const s2 = (i / 12) * L2; return at(s2, w + k * Math.sin((i / 12) * Math.PI)); });
  const left = side(W, 0.7), right = side(-W, -0.7);
  const deck = [...left, ...[...right].reverse()];
  let o = `<path d="${PZ(deck.map(([x, y]) => [x + 1.4, y + 2.2]))}" fill="#1c3a52" opacity=".4" filter="url(#${u}soft)"/>`;
  // stone ends on the banks
  // wing walls that flare out onto each bank
  for (const [s0, d] of [[0, -1], [L2, 1]]) { const q = [at(s0 - d * 0.6, W + 0.4), at(s0 + d * 2.2, W + 2.2), at(s0 + d * 2.2, -W - 2.2), at(s0 - d * 0.6, -W - 0.4)]; o += `<path d="${PZ(q)}" fill="#9a8a6d" stroke="#6f604a" stroke-width=".3"/>`; }
  o += `<path d="${PZ(deck)}" fill="#cdbd98" stroke="#6f604a" stroke-width=".4"/>`;
  // the crown of the arch catches the light
  o += `<path d="${PZ([...side(W * 0.55, 0.3).slice(3, 10), ...side(-W * 0.55, -0.3).slice(3, 10).reverse()])}" fill="#e3d5b2" opacity=".7"/>`;
  for (let s2 = 1.2; s2 < L2 - 0.6; s2 += 1.5) o += `<path d="${P([at(s2, -W + 1.1), at(s2, W - 1.1)])}" stroke="#a8977a" stroke-width=".22"/>`;
  // parapet walls along both sides, standing up off the deck
  for (const [pts, sg] of [[left, 1], [right, -1]]) {
    const inner = pts.map((p) => [p[0] - n[0] * sg * 1.1, p[1] - n[1] * sg * 1.1]);
    const wall = [...pts, ...[...inner].reverse()];
    o += `<path d="${PZ(wall.map(([x, y]) => [x, y + 1.1]))}" fill="#8f7f63"/><path d="${PZ(wall)}" fill="#efe5cc" stroke="#6f604a" stroke-width=".3"/>`;
  }
  return o;
}

// ---------------------------------------------------------------- one tile
let uidN = 0;
const CORNERS = [[15, 16], [85, 16], [85, 84], [15, 84]];
export function tileSVG(id, r = 0, copy = 0) {
  const T = TILES[id];
  const R = rng(id + ':' + copy + ':' + r);
  const u = 't' + (uidN++).toString(36);
  const out = [defs(u, Math.floor(R() * 900))];
  out.push(`<clipPath id="${u}t"><rect width="100" height="100"/></clipPath><g clip-path="url(#${u}t)">`);
  meadow(R, u, out);

  const cities = (T.city || []).map((g) => cityFor(g, r, (T.city || []).filter((h) => h !== g)));
  for (const c of cities) { c.walls = c.walls.map((w) => wobble(w, R, 1)); c.area = [...c.pre, ...c.walls.flat()]; }
  const roads = (T.road || []).map(([a, b]) => [(EI[a] + r) % 4, b === 'c' ? 'c' : (EI[b] + r) % 4]);
  const rivers = (T.river || []).map(([a, b]) => [(EI[a] + r) % 4, b === 'c' ? 'c' : (EI[b] + r) % 4]);
  // The church stands upright in the middle; on the river tile the river bends away from it: below it when
  // the river runs across, to the right (with the church moved left) when it runs up and down.
  const riverUpDown = T.river && T.cloister && rivers.some(([a]) => a % 2 === 0);
  const abbeyY = T.river && T.cloister && !riverUpDown ? 44 : 60;
  const abbeyX = riverUpDown ? 36 : 50;
  const toMid = roads.filter((x) => x[1] === 'c').length;
  const hub = toMid >= 3;
  const gateRoad = cities.length && toMid === 1 && !T.cloister;
  // where each road ends: the cottage, the church door, a city gate, or the next tile
  // the crossing sits in the middle, or a little away from a city on the same tile
  let hubAt = [50, 52];
  if (hub && cities.length) { const e = (EI[T.city[0][0]] + r) % 4, m = MID[e]; hubAt = [50 - (m[0] - 50) * 0.16, 52 - (m[1] - 50) * 0.16]; }
  const gates = [];
  const lines = roads.map(([a, b]) => {
    if (b !== 'c') return roadLine(a, b, R, undefined, cities.length > 0);
    if (T.cloister) return roadLine(a, b, R, [[abbeyX, abbeyY - 14], [abbeyX + 27, abbeyY - 1], [abbeyX, abbeyY + 1], [Math.max(abbeyX - 27, 19), abbeyY + 1]][a]);
    if (gateRoad) {
      const A = MID[a];
      let g = [50, 50];
      // walk from the road's edge straight across the tile until the city starts
      for (let t = 0; t <= 2; t += 0.005) { const p = [A[0] + (50 - A[0]) * t, A[1] + (50 - A[1]) * t]; if (cities.some((c) => inPoly(p, c.area))) { g = p; break; } }
      gates.push({ p: g, d: [(50 - A[0]) / 50, (50 - A[1]) / 50] });
      return roadLine(a, b, R, [g[0] + (50 - A[0]) / 50 * 2, g[1] + (50 - A[1]) / 50 * 2]);
    }
    return roadLine(a, b, R, hubAt);
  });
  // Rivers: like roads but calmer; a river crossing a cloister tile bows away to the south.
  const rlines = rivers.map(([a, b]) => {
    if (b === 'c') return roadLine(a, b, R, [50, 50]);
    // a river passing a city gate swings well away from the city, so the gate and its road have room
    if (gateRoad && (a + 2) % 4 === b) {
      const A = MID[a], B = MID[b], m = MID[(EI[T.city[0][0]] + r) % 4];
      const push = [(50 - m[0]) / 50 * 20, (50 - m[1]) / 50 * 20];
      const c1 = [A[0] + (B[0] - A[0]) * 0.3 + push[0], A[1] + (B[1] - A[1]) * 0.3 + push[1]], c2 = [A[0] + (B[0] - A[0]) * 0.7 + push[0], A[1] + (B[1] - A[1]) * 0.7 + push[1]];
      return [A, ...cubic(A, c1, c2, B, 26)];
    }
    if (T.cloister) { const A = MID[a], B = MID[b]; return riverUpDown ? [A, ...cubic(A, [90, A[1] + (B[1] - A[1]) * 0.3], [90, A[1] + (B[1] - A[1]) * 0.7], B, 26)] : [A, ...cubic(A, [A[0] + (B[0] - A[0]) * 0.3, 88], [A[0] + (B[0] - A[0]) * 0.7, 88], B, 26)]; }
    return roadLine(a, b, R, undefined, cities.length > 0);
  });
  // Roads (and rivers) bend away from city walls so a clear strip of field always runs between them.
  const allWalls = cities.flatMap((c) => c.walls);
  [...lines, ...rlines].forEach((l, li) => {
    const [a, b] = li < lines.length ? roads[li] : rivers[li - lines.length];
    if (b === 'c' && li < lines.length && (gateRoad || T.cloister)) return;
    const D0 = 23, n = l.length - 1;
    for (let it = 0; it < 4; it++) {
      for (let i = 1; i < n; i++) {
        const t = i / n, env = b === 'c' ? Math.sin(Math.min(t * 1.6, 1) * Math.PI / 2) * Math.sin(Math.min((1 - t) * 3, 1) * Math.PI / 2) : Math.pow(Math.sin(t * Math.PI), 0.6);
        let best = null, bd = 1e9;
        for (const w of allWalls) for (let j = 1; j < w.length; j++) { const A = w[j - 1], B = w[j], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, tt = Math.max(0, Math.min(1, ((l[i][0] - A[0]) * dx + (l[i][1] - A[1]) * dy) / L2)), q = [A[0] + tt * dx, A[1] + tt * dy], d = Math.hypot(q[0] - l[i][0], q[1] - l[i][1]); if (d < bd) { bd = d; best = q; } }
        if (best && bd < D0 && bd > 0.01) { const k = ((D0 - bd) * env * 0.7) / bd; l[i] = [l[i][0] + (l[i][0] - best[0]) * k, l[i][1] + (l[i][1] - best[1]) * k]; }
      }
      for (let pass = 0; pass < 2; pass++) for (let i = 1; i < n; i++) l[i] = [(l[i - 1][0] + 2 * l[i][0] + l[i + 1][0]) / 4, (l[i - 1][1] + 2 * l[i][1] + l[i + 1][1]) / 4];
    }
  });
  // Every river meets the tile edge at its exact middle, square to the edge, so it joins the next tile cleanly:
  // the last stretch at each end is eased onto the straight line in from that edge, and the river runs a few
  // units past the edge so no bank line is drawn across its mouth.
  rlines.forEach((l, li) => {
    const [a, b] = rivers[li];
    const ends = [[a, false], ...(b === 'c' ? [] : [[b, true]])];
    for (const [e, rev] of ends) {
      const A = MID[e], d = [(50 - A[0]) / 50, (50 - A[1]) / 50], L = 22;
      const idx = l.map((_, i) => (rev ? l.length - 1 - i : i));
      let sAcc = 0;
      for (let k = 0; k < idx.length; k++) {
        const i = idx[k];
        if (k) sAcc += Math.hypot(l[i][0] - l[idx[k - 1]][0], l[i][1] - l[idx[k - 1]][1]);
        if (sAcc >= L) break;
        const t = sAcc / L, w = t * t * (3 - 2 * t), along = (l[i][0] - A[0]) * d[0] + (l[i][1] - A[1]) * d[1];
        const q = [A[0] + d[0] * along, A[1] + d[1] * along];
        l[i] = [q[0] + (l[i][0] - q[0]) * w, q[1] + (l[i][1] - q[1]) * w];
      }
      const out = [A[0] - d[0] * 3, A[1] - d[1] * 3];
      if (rev) l.push(out); else l.unshift(out);
    }
    // even spacing again, so the banks have no kinks where points bunched up
    const len = l.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), m = Math.max(8, Math.round(len / 2.5));
    const even = [...Array(m + 1)].map((_, k) => pointAt(l, k / m).p);
    l.splice(0, l.length, ...even);
  });
  const inCity = (p, m = 0) => cities.some((c) => inPoly(p, c.area) || (m && c.walls.some((w) => lineDist(p, w) < m)));
  const nearRoad = (p, m = 8) => lines.some((l) => lineDist(p, l) < m) || rlines.some((l) => lineDist(p, l) < m + 6) || rivers.some(([a, b]) => b === 'c' && Math.hypot(p[0] - 50, p[1] - 50) < (T.lake ? 26 : 13));
  const nearAbbey = (p) => T.cloister && Math.abs(p[0] - abbeyX) < 30 && p[1] > abbeyY - 40 && p[1] < abbeyY + 12;
  const free = (p, m = 8) => !inCity(p, 9) && !nearRoad(p, m) && !nearAbbey(p) && !(hub && Math.abs(p[0] - hubAt[0]) < 12 && Math.abs(p[1] - hubAt[1]) < 12);

  let tufts = '';
  for (let i = 0; i < 50; i++) { const p = [R() * 100, R() * 100]; if (free(p, 6)) tufts += tuft(p[0], p[1], R, 0.8 + R() * 0.6, R() < 0.6 ? '#4a7829' : '#86b54e'); }
  out.push(tufts);
  flowers(R, out, (p) => free(p, 6), 16);
  const plants = [];
  const placeThing = (rad, m) => { for (let t = 0; t < 80; t++) { const p = [rad + R() * (100 - 2 * rad), rad + R() * (100 - 2 * rad)]; if (!free(p, m + rad) || plants.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < q[2] + rad + 1)) continue; plants.push([p[0], p[1], rad]); return p; } return null; };
  const open = !cities.length && !T.cloister;
  const nTrees = open ? 2 + Math.floor(R() * 3) : 1 + Math.floor(R() * 2);
  const greens = [];
  for (let i = 0; i < nTrees; i++) { const rad = 4 + R() * 2.8, p = placeThing(rad, 5); if (p) greens.push([p[1], tree(p[0], p[1], rad, R, u, R() < 0.25 ? 'olive' : 'oak')]); }
  if (R() < 0.7) { const rad = 3.2 + R() * 1.4, p = placeThing(rad, 5); if (p) greens.push([p[1], oleander(p[0], p[1], rad, R, u)]); }
  if (open && R() < 0.55) { const p = placeThing(5, 1); if (p) { const n = 2 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const q = [p[0] + (R() - 0.5) * 9, p[1] + (R() - 0.5) * 7]; if (!nearRoad(q, 8)) greens.push([q[1], sheep(q[0], q[1], R, u)]); } } }

  _geo = { walls: cities.map((c) => c.walls), roads: lines, cities, rivers: rlines };
  const waters = rlines.map((l, i) => { river(l, R, u, out, rivers[i][1] === 'c' ? (T.lake ? 'lake' : 'spring') : null); return river.poly; });
  lines.forEach((l, i) => road(l, R, u, out, roads[i][1] !== 'c'));
  // a stone bridge wherever a road crosses the river, fitted to that crossing
  for (const l of lines) for (const w of waters) out.push(bridge(l, w, u));

  greens.sort((a, b) => a[0] - b[0]);
  out.push(...greens.map((g) => g[1]));
  if (hub) hamlet(R, u, out, hubAt[0], hubAt[1]);
  if (T.cloister) cloister(R, u, out, roads.length > 0, abbeyY, abbeyX);

  // Cities: warm stone ground, a few houses, the shield in a corner, then the walls.
  let pen = null;
  if (T.pen) {
    const c = cities[0];
    for (const q of CORNERS) if (inPoly(q, c.area) && c.walls.every((w) => lineDist(q, w) > 11)) { pen = q; break; }
    if (!pen) for (const e of [0, 3, 1, 2]) { const m = MID[e], q = [m[0] + (50 - m[0]) * 0.26, m[1] + (50 - m[1]) * 0.26]; if (inPoly(q, c.area) && c.walls.every((w) => lineDist(q, w) > 8)) { pen = q; break; } }
  }
  const builds = [];
  cities.forEach((c, ci) => {
    const cid = `${u}c${ci}`;
    out.push(`<clipPath id="${cid}"><path d="${PZ(c.area)}"/></clipPath><g clip-path="url(#${cid})">`);
    out.push(`<rect width="100" height="100" fill="#cdb488"/><rect width="100" height="100" fill="url(#${u}cob)" opacity=".35"/><rect width="100" height="100" filter="url(#${u}dirt)" opacity=".55"/><rect width="100" height="100" filter="url(#${u}stone)" opacity=".35"/>`);
    for (let i = 0; i < 10; i++) out.push(`<ellipse cx="${f1(R() * 100)}" cy="${f1(R() * 100)}" rx="${f1(6 + R() * 12)}" ry="${f1(4 + R() * 7)}" fill="${['#b89c6e', '#dcc79f', '#c2a676', '#a99a72'][Math.floor(R() * 4)]}" opacity=".45" filter="url(#${u}soft2)"/>`);
    let ct = '';
    for (let i = 0; i < 14; i++) { const p = [R() * 100, R() * 100]; if (inPoly(p, c.area)) ct += tuft(p[0], p[1], R, 0.7, '#7c8a46'); }
    out.push(ct);
    out.push('</g>');
    // how many houses: a few, more for a bigger city
    const big = c.walls.length === 0 ? 9 : c.area.length > 40 ? 7 : c.area.length > 26 ? 4 : 3;
    const want = big + Math.floor(R() * 2);
    const mine = [];
    for (let t = 0; t < 1400 && mine.length < want; t++) {
      const small = t > 900;
      const w = small ? 7 + R() * 2 : 8.5 + R() * 5.5, d = small ? 5 + R() : 6 + R() * 3, h = small ? 5 + R() : 5.5 + R() * 2.6;
      const p = [6 + R() * 88, 8 + R() * 88];
      const foot = [[p[0] - w / 2 - 1, p[1] + 1.5], [p[0] + w / 2 + d * OBX, p[1] + 1.5], [p[0] + w / 2 + d * OBX, p[1] - h - d * OBY - 5], [p[0] - w / 2 - 1, p[1] - h - 5]];
      if (!foot.every((q) => inPoly(q, c.area) || q[0] < 0 || q[0] > 100 || q[1] < 0 || q[1] > 100)) continue;
      if (!inPoly(p, c.area)) continue;
      if (c.walls.some((wl) => foot.some((q) => lineDist(q, wl) < 4.4) || lineDist([p[0], p[1] - h / 2], wl) < 6)) continue;
      if ([...builds, ...mine].some((b) => Math.abs(b.p[0] - p[0]) < (b.w + w) / 2 + 0.6 && Math.abs(b.p[1] - p[1]) < 7.5)) continue;
      if (mine.length && R() < 0.6 && !mine.some((b) => Math.hypot(b.p[0] - p[0], b.p[1] - p[1]) < 18)) continue;
      if (pen && Math.abs(pen[0] - p[0]) < w / 2 + 7 && p[1] - pen[1] > -7 && p[1] - pen[1] < h + 14) continue;
      if (gates.some((g) => Math.hypot(g.p[0] - p[0], g.p[1] - p[1]) < 12)) continue;
      mine.push({ p, w, d, h });
    }
    builds.push(...mine);
  });
  builds.sort((a, b) => a.p[1] - b.p[1]);
  out.push(`<clipPath id="${u}call">${cities.map((c) => `<path d="${PZ(c.area)}"/>`).join('')}</clipPath><g clip-path="url(#${u}call)">`);
  // a garden tree or oleander tucked between the houses
  cities.forEach((c) => {
    for (let i = 0, k = 0; i < 200 && k < 1; i++) {
      const p = [R() * 100, R() * 100];
      if (!inPoly(p, c.area) || c.walls.some((w) => lineDist(p, w) < 8)) continue;
      if (builds.some((b) => Math.abs(b.p[0] - p[0]) < b.w / 2 + 4 && p[1] > b.p[1] - b.h - 8 && p[1] < b.p[1] + 4)) continue;
      if (pen && Math.hypot(pen[0] - p[0], pen[1] - p[1]) < 10) continue;
      out.push(R() < 0.6 ? oleander(p[0], p[1], 2.6, R, u) : tree(p[0], p[1], 3, R, u));
      k++;
    }
  });
  out.push(builds.map((b) => house(b.p[0], b.p[1], b.w, b.d, b.h, R, u)).join(''));
  out.push('</g>');
  // walls, then now and then a tower somewhere along a long wall
  let towers = 0;
  cities.forEach((c) => c.walls.forEach((w) => {
    const mid = pointAt(w, 0.5);
    const side = inPoly([mid.p[0] + mid.n[0] * 6, mid.p[1] + mid.n[1] * 6], c.area) ? 1 : -1;
    const gp = gates.map((g) => [g.p[0], g.p[1], 6]);
    wall(w, side, R, u, out, gp);
    if (!towers && lengthOf(w) > 85 && R() < 0.3) {
      const k = pointAt(w, 0.22 + R() * 0.56);
      if (!gp.some((g) => Math.hypot(g[0] - k.p[0], g[1] - k.p[1]) < 26)) { out.push(tower(k.p[0], k.p[1] + 3, 3.6, 9, R, u)); towers++; }
    }
  }));
  // a gate where the road meets the wall: a stone arch with a crenellated top
  for (const g of gates) {
    const gx = g.p[0], gy = g.p[1] + 3.2;
    out.push(`<path d="M${f1(gx - 5.5)},${f1(gy + 1)}h11l2,2h-11z" fill="#1a1208" opacity=".3" filter="url(#${u}soft)"/>`);
    out.push(stoneFace([[gx - 5.5, gy - 8], [gx + 5.5, gy - 8], [gx + 5.5, gy], [gx - 5.5, gy]], '#e2c896', R, 5));
    out.push(`<path d="M${f1(gx + 5.5)},${f1(gy - 8)}l2,-2.2v8.2l-2,2z" fill="#b8975f"/>`);
    for (let k = 0; k < 4; k++) out.push(`<rect x="${f1(gx - 5.5 + k * 3)}" y="${f1(gy - 9.6)}" width="2" height="1.6" fill="#e9d3a4" stroke="#86683f" stroke-width=".15"/>`);
    out.push(`<path d="M${f1(gx - 2.6)},${f1(gy)}v-3.6a2.6,2.6 0 0 1 5.2,0v3.6z" fill="#2b2015"/><path d="M${f1(gx - 2.6)},${f1(gy - 3.6)}a2.6,2.6 0 0 1 5.2,0" fill="none" stroke="#f1dfb6" stroke-width=".5"/>`);
  }
  Object.assign(_geo, { pen, builds, hub: hub ? hubAt : null, abbeyY: T.cloister ? abbeyY : null, abbeyX, gates });
  if (pen) out.push(shield(pen[0], pen[1], u));
  out.push('</g>');
  out.push(`<rect x=".5" y=".5" width="99" height="99" fill="none" stroke="#fff6dc" stroke-opacity=".28" stroke-width="1"/><rect width="100" height="100" fill="none" stroke="#1a1208" stroke-opacity=".45" stroke-width=".7"/>`);
  return out.join('');
}

export const COLORS = {
  red: { face: '#d8392b', light: '#f4766a', dark: '#8a1f16', side: '#a8281d' },
  blue: { face: '#2c6fd6', light: '#73a6f2', dark: '#173f80', side: '#1f529f' },
  green: { face: '#3a9b3e', light: '#7cce76', dark: '#1e5a22', side: '#2a752e' },
  yellow: { face: '#f1c21b', light: '#fde27a', dark: '#9a7a07', side: '#c79c0d' },
  black: { face: '#3a3a3e', light: '#77777f', dark: '#121214', side: '#242427' },
};
// The classic follower outline, 40 wide and 40 tall.
const MEEPLE = 'M20,2 C25.2,2 28.4,6 28.4,10.4 C28.4,13.4 27,15.6 25.4,16.8 L35.6,20.2 C38.8,21.2 40,24 38.6,26.2 C37.6,27.8 35.2,28 32.2,27 L27.4,25.4 L33.2,36.8 C34.2,38.8 33.2,40 31.2,40 L24.4,40 L20,32 L15.6,40 L8.8,40 C6.8,40 5.8,38.8 6.8,36.8 L12.6,25.4 L7.8,27 C4.8,28 2.4,27.8 1.4,26.2 C0,24 1.2,21.2 4.4,20.2 L14.6,16.8 C13,15.6 11.6,13.4 11.6,10.4 C11.6,6 14.8,2 20,2Z';

// A wooden follower with real thickness: the front face, the edge of the wood showing below and to
// the right, a glossy highlight and a soft shadow on the table. lying: a farmer laid on its side.
export function meepleSVG(color, { lying = false, size = 40, glow = false, top = false } = {}) {
  const c = COLORS[color] || COLORS.red;
  const id = 'm' + uidN++;
  if (top && !lying) return meepleTop(c, id, size);
  if (top && lying) return meepleLie(c, id, size);
  const depth = 5;
  // lying: the outline turned on its side, head to the left; the wood still shows below and right.
  const tf = lying ? ' transform="translate(0 40) rotate(-90)"' : '';
  const face = (fill, extra = '') => `<path d="${MEEPLE}"${tf} fill="${fill}"${extra}/>`;
  let body = '';
  for (let i = depth; i > 0; i -= 0.5) body += `<g transform="translate(${f1(i * (lying ? 0.3 : 0.55))} ${f1(i * (lying ? 1 : 0.8))})">${face(i > depth - 0.6 ? c.dark : c.side)}</g>`;
  body += face(`url(#${id}g)`, ` stroke="${c.dark}" stroke-width=".7" stroke-linejoin="round"`);
  body += face(`url(#${id}s)`);
  if (!lying) {
    body += `<path d="M14,8 C15,4.6 18,3.4 21,3.6" stroke="#fff" stroke-opacity=".75" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
    body += `<path d="M5,21.6 L13,19" stroke="#fff" stroke-opacity=".45" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
  } else {
    body += `<path d="M8,26 C4.6,25 3.4,22 3.6,19" stroke="#fff" stroke-opacity=".75" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
  }
  const defs = `<defs><linearGradient id="${id}g" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="${c.light}"/><stop offset=".45" stop-color="${c.face}"/><stop offset="1" stop-color="${c.side}"/></linearGradient>
  <radialGradient id="${id}s" cx=".38" cy=".22" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>`;
  if (lying) {
    const sh = `<ellipse cx="22" cy="37" rx="21" ry="4.2" fill="#000" opacity=".3"/>`;
    return `<svg class="meeple lying${glow ? ' glow' : ''}" viewBox="-3 4 50 40" width="${f1(size * 1.25)}" height="${size}" aria-hidden="true">${defs}${sh}${body}</svg>`;
  }
  const sh = `<ellipse cx="23" cy="44.5" rx="17" ry="3.6" fill="#000" opacity=".3"/>`;
  return `<svg class="meeple${glow ? ' glow' : ''}" viewBox="-2 -2 48 52" width="${size}" height="${f1(size * 52 / 48)}" aria-hidden="true">${defs}${sh}${body}</svg>`;
}

// A follower standing on the board, seen from above the table: its front is foreshortened, the tops of its
// head, arms and shoulders catch the light above it, and its shadow falls on the tile.
function meepleTop(c, id, size) {
  // Looking down at about 50 degrees: the front is foreshortened, and the thick wooden body runs back and up
  // the page, so you see its lit top surfaces (head, shoulders, arms) and its shaded right side.
  const sy = 0.7, depth = 9, base = 40 * (1 - sy) + depth;
  const shape = (dx, dy, fill, extra = '') => `<path d="${MEEPLE}" transform="translate(${f1(dx)} ${f1(base + dy)}) scale(1 ${sy})" fill="${fill}"${extra}/>`;
  let o = `<defs>
    <linearGradient id="${id}f" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${shade(c.face, 0.12)}"/><stop offset=".55" stop-color="${c.face}"/><stop offset="1" stop-color="${shade(c.side, -0.12)}"/></linearGradient>
    <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" stop-color="${shade(c.light, 0.15)}"/><stop offset=".5" stop-color="${c.light}"/><stop offset=".78" stop-color="${c.side}"/><stop offset="1" stop-color="${c.dark}"/></linearGradient>
    <radialGradient id="${id}h" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".7" stop-color="#000" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>`;
  // shadow on the tile, cast down and to the right, darkest right under the feet
  o += `<ellipse cx="25" cy="${f1(base + 40 * sy - 1)}" rx="22" ry="7" fill="url(#${id}s)"/>`;
  o += `<ellipse cx="21" cy="${f1(base + 40 * sy - 0.5)}" rx="14" ry="2.6" fill="#000" opacity=".35"/>`;
  // the body of wood, stepped back up the page: the top surfaces, lit, a touch darker toward the back edge
  const topC = mix(c.light, c.face, 0.3);
  for (let i = depth; i > 0; i -= 0.4) o += shape(i * 0.1, -i, i > depth - 0.45 ? shade(c.side, -0.15) : topC);
  // the top rim: a bright edge where the top surfaces meet the back
  o += shape(depth * 0.1, -depth, 'none', ` stroke="${c.dark}" stroke-width=".6" stroke-opacity=".7"`);
  // the front face, with a darker outline and a soft lit rim along its upper edges
  o += shape(0, 0, `url(#${id}f)`, ` stroke="${c.dark}" stroke-width=".8" stroke-linejoin="round"`);
  o += `<path d="M5,21.6 L13.5,18.6 M26.5,18.6 L35,21.6" transform="translate(0 ${f1(base)}) scale(1 ${sy})" stroke="${shade(c.light, 0.2)}" stroke-width="1.2" stroke-linecap="round" opacity=".7" fill="none"/>`;
  // a gloss on the top of the head
  o += `<ellipse cx="18.5" cy="${f1(base - depth + 5 * sy + 1.5)}" rx="5" ry="2.6" fill="url(#${id}h)"/>`;
  const top = base - depth - 2, h = base + 40 * sy + 7 - top;
  return `<svg class="meeple mtop" viewBox="-3 ${f1(top)} 52 ${f1(h)}" width="${f1(size * 1.15)}" height="${f1((size * 1.15 * h) / 52)}" aria-hidden="true">${o}</svg>`;
}

// A farmer lying on its back in the field, seen from above: the whole figure faces up, with the edge of the
// wood showing below it and a shadow on the grass.
function meepleLie(c, id, size) {
  const depth = 4.5;
  const shape = (dx, dy, fill, extra = '') => `<path d="${MEEPLE}" transform="translate(${f1(dx)} ${f1(40 + dy)}) rotate(-90) scale(1 .82)" fill="${fill}"${extra}/>`;
  let o = `<defs><linearGradient id="${id}f" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="${shade(c.light, 0.1)}"/><stop offset=".5" stop-color="${c.face}"/><stop offset="1" stop-color="${c.side}"/></linearGradient>
    <radialGradient id="${id}h" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".7" stop-color="#000" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>`;
  o += `<ellipse cx="24" cy="${f1(40 * 0.82 / 2 + 6)}" rx="25" ry="15" fill="url(#${id}s)" transform="translate(2 3)"/>`;
  for (let i = depth; i > 0; i -= 0.4) o += shape(i * 0.15, i, i > depth - 0.45 ? shade(c.dark, -0.1) : c.side);
  o += shape(0, 0, `url(#${id}f)`, ` stroke="${c.dark}" stroke-width=".8" stroke-linejoin="round"`);
  o += `<ellipse cx="7.5" cy="${f1(40 - 20 * 0.82 - 1.5)}" rx="3.6" ry="2.4" fill="url(#${id}h)"/>`;
  return `<svg class="meeple mlie" viewBox="-3 -4 52 ${f1(40 * 0.82 + 16)}" width="${f1(size * 1.25)}" height="${f1((size * 1.25 * (40 * 0.82 + 16)) / 52)}" aria-hidden="true">${o}</svg>`;
}

// The meeples themselves are rendered in 3D (tools/meeple3d.py) as pictures in meeples/: 'up' stands on the
// board seen from above, 'lie' is a farmer on its back, 'front' stands in front of a player. Each picture is
// 62 units wide for a 40 unit meeple; foot is where the piece touches the table, as a share of the picture.
const MEEPLE_VIEW = { up: { foot: [45, 70.3], scale: 62 / 40 }, lie: { foot: [45, 52], scale: 62 / 40 }, front: { foot: [45, 81], scale: 62 / 40 } };
export function meepleImg(color, view = 'front', size = 24, cls = '') {
  const v = MEEPLE_VIEW[view], w = +(size * v.scale).toFixed(1);
  // standing in a row, the empty margin round the figure is trimmed so they line up shoulder to shoulder
  const trim = view === 'front' ? `margin:${f1(-w * 0.1)}px ${f1(-w * 0.17)}px ${f1(-w * 0.16)}px;` : '';
  return `<img class="meeple3 ${view}${cls ? ' ' + cls : ''}" src="meeples/${color}-${view}.png" width="${w}" height="${w}" alt="" draggable="false" style="${trim}">`;
}

// For tests: the wall lines and road lines of a tile as drawn.
export function tileGeometry(id, r = 0, copy = 0) { _geo = null; tileSVG(id, r, copy); return _geo; }
let _geo = null;

// ---------------------------------------------------------------- features: where meeples stand, what lights up
// For each feature the engine knows on a tile (same order as featsAt), the art gives: a spot for a meeple,
// and the shape to light up when someone asks what that meeple holds. Fields are found by colouring a fine
// grid of the tile: anything not city, road or river, split wherever those cut across.
const infoCache = new Map();
const G = 50, CELL = 100 / G;
export function tileInfo(id, r = 0, copy = 0) {
  const ck = id + ':' + r + ':' + copy;
  if (infoCache.has(ck)) return infoCache.get(ck);
  _geo = null;
  const svg = tileSVG(id, r, copy);
  const geo = _geo;
  let fcache = null;
  const info = { svg, get feats() { return fcache || (fcache = featureShapes(id, r, geo)); } };
  infoCache.set(ck, info);
  return info;
}
function featureShapes(id, r, geo) {
  const feats = featsAt(id, r);
  const lab = new Int16Array(G * G).fill(-1); // -1 field, -2 road/river/wall, >= 0 city index
  const at = (i, j) => [(i + 0.5) * CELL, (j + 0.5) * CELL];
  const blockers = [...geo.roads.map((l) => [l, 5.2]), ...(geo.rivers || []).map((l) => [l, 10])];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const p = at(i, j);
    const ci = geo.cities.findIndex((c) => inPoly(p, c.area));
    if (ci >= 0) { lab[j * G + i] = ci; continue; }
    if (blockers.some(([l, w]) => lineDist(p, l) < w) || geo.walls.flat().some((w) => lineDist(p, w) < 3)) lab[j * G + i] = -2;
    else if (TILES[id].lake && Math.hypot(p[0] - 50, p[1] - 50 * 1) < 20) lab[j * G + i] = -2;
    else if (TILES[id].spring && Math.hypot(p[0] - 50, p[1] - 50) < 9) lab[j * G + i] = -2;
    else if (geo.hub && Math.hypot(p[0] - geo.hub[0], p[1] - geo.hub[1]) < 6) lab[j * G + i] = -2;
  }
  // field components
  const comp = new Int16Array(G * G).fill(-1);
  let nc = 0;
  for (let s = 0; s < G * G; s++) {
    if (lab[s] !== -1 || comp[s] >= 0) continue;
    const st = [s]; comp[s] = nc;
    while (st.length) { const c = st.pop(), i = c % G, j = (c / G) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= G || b >= G) continue; const q = b * G + a; if (lab[q] === -1 && comp[q] < 0) { comp[q] = nc; st.push(q); } } }
    nc++;
  }
  // a slot's spot on the rim, stepping inward until it lands on field
  const slotCell = (sl) => {
    const e = Math.floor(sl / 3), k = sl % 3, f = [0.16, 0.5, 0.84][k];
    let p = [[f * 100, 0], [100, f * 100], [100 - f * 100, 100], [0, 100 - f * 100]][e];
    const inward = [[0, 1], [-1, 0], [0, -1], [1, 0]][e];
    for (let step = 0; step < 14; step++) {
      const i = Math.min(G - 1, Math.max(0, Math.floor(p[0] / CELL))), j = Math.min(G - 1, Math.max(0, Math.floor(p[1] / CELL)));
      if (comp[j * G + i] >= 0) return comp[j * G + i];
      p = [p[0] + inward[0] * CELL, p[1] + inward[1] * CELL];
    }
    return -1;
  };
  const fieldComps = feats.map((f) => (f.type === 'field' ? [...new Set(f.slots.map(slotCell).filter((c) => c >= 0))] : []));
  // any island of field no slot reached joins the nearest field
  const used = new Set(fieldComps.flat());
  for (let c = 0; c < nc; c++) if (!used.has(c)) { const fi = feats.findIndex((f) => f.type === 'field'); if (fi >= 0) fieldComps[fi].push(c); }
  // distance from each cell to anything that is not the same region, for meeple spots
  const dist = (inside) => {
    const d = new Float32Array(G * G).fill(1e9);
    const q = [];
    for (let s = 0; s < G * G; s++) if (!inside(s)) { d[s] = 0; q.push(s); }
    for (let h = 0; h < q.length; h++) { const c = q[h], i = c % G, j = (c / G) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= G || b >= G) continue; const n = b * G + a; if (d[n] > d[c] + 1) { d[n] = d[c] + 1; q.push(n); } } }
    return d;
  };
  const avoid = (p) => {
    let pen = 0;
    if (geo.pen && Math.hypot(p[0] - geo.pen[0], p[1] - geo.pen[1]) < 11) pen += 6;
    // keep off the church and its garden (tower, roof and plot), so a farmer never sits on the monk's building
    if (geo.abbeyY != null && Math.abs(p[0] - (geo.abbeyX || 50)) < 32 && p[1] < geo.abbeyY + 14) pen += 12;
    for (const b of geo.builds || []) if (Math.abs(p[0] - b.p[0]) < b.w / 2 + 2 && p[1] > b.p[1] - b.h - 7 && p[1] < b.p[1] + 3) pen += 2;
    return pen;
  };
  const taken = [];
  const crowd = (p) => taken.reduce((a, q) => a + Math.max(0, 18 - Math.hypot(p[0] - q[0], p[1] - q[1])) * 0.5, 0);
  // The spot at the heart of the area on this tile: the point farthest from every edge of it (the tile's own
  // border counts as an edge), nudged off buildings, and away from another spot only if they would crowd.
  const best = (inside) => {
    const d = dist(inside);
    let bs = -1, bv = -1e9;
    for (let s = 0; s < G * G; s++) {
      if (!inside(s)) continue;
      const i = s % G, j = (s / G) | 0, p = at(i, j);
      const deep = Math.min(d[s], i + 1, j + 1, G - i, G - j) * CELL;
      const v = deep - avoid(p) * 1.5 - crowd(p);
      if (v > bv) { bv = v; bs = s; }
    }
    const pt = bs < 0 ? [50, 50] : at(bs % G, (bs / G) | 0);
    taken.push(pt);
    return pt;
  };
  const runs = (inside) => {
    let d = '';
    for (let j = 0; j < G; j++) { let i = 0; while (i < G) { if (!inside(j * G + i)) { i++; continue; } let e = i; while (e < G && inside(j * G + e)) e++; d += `M${f1(i * CELL)},${f1(j * CELL)}h${f1((e - i) * CELL)}v${f1(CELL)}h${f1(-(e - i) * CELL)}z`; i = e; } }
    return d;
  };
  // Spots are chosen cloister first, then roads, cities and fields, each kept clear of the ones before.
  const order = feats.map((f, i) => i).sort((a, b) => ['cloister', 'road', 'city', 'field'].indexOf(feats[a].type) - ['cloister', 'road', 'city', 'field'].indexOf(feats[b].type));
  const cityIdx = {}, roadIdx = {};
  { let ci = 0, ri = 0; feats.forEach((f, i) => { if (f.type === 'city') cityIdx[i] = ci++; if (f.type === 'road') roadIdx[i] = ri++; }); }
  const out = [];
  for (const fi of order) {
    const f = feats[fi];
    if (f.type === 'cloister') { const p = [geo.abbeyX || 50, (geo.abbeyY || 60) - 4]; taken.push(p); out[fi] = { type: 'cloister', anchor: p, shape: 'M0,0h100v100h-100z' }; continue; }
    if (f.type === 'road') {
      const l = geo.roads[roadIdx[fi]];
      let bp = null, bv = -1e9;
      for (let t = f.hub ? 0.25 : 0.25; t <= (f.hub ? 0.62 : 0.75); t += 0.03) { const k = pointAt(l, t); const v = -crowd(k.p) - Math.abs(t - (f.hub ? 0.42 : 0.5)) * 8 - avoid(k.p); if (v > bv) { bv = v; bp = k.p; } }
      taken.push(bp);
      out[fi] = { type: 'road', anchor: [bp[0], bp[1]], shape: PZ(ribbon(l, -5.4, 5.4)) };
      continue;
    }
    if (f.type === 'city') { const idx = cityIdx[fi], c = geo.cities[idx]; out[fi] = { type: 'city', anchor: best((s) => lab[s] === idx), shape: PZ(c.area) }; continue; }
    const set = new Set(fieldComps[fi]);
    const inside = (s) => set.has(comp[s]);
    // a farmer never stands on the church or its garden: leave that out when looking for the middle
    const abbey = (s) => { if (geo.abbeyY == null) return false; const [px, py] = at(s % G, (s / G) | 0); return Math.abs(px - (geo.abbeyX || 50)) < 30 && py > geo.abbeyY - 38 && py < geo.abbeyY + 13; };
    out[fi] = { type: 'field', anchor: best((s) => inside(s) && !abbey(s)), shape: runs(inside) };
  }
  return out;
}
