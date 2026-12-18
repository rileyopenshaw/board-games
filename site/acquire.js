// Acquire: lobby and game screen. Rules live in acquire-engine.js; the server is the acquire function.
// A turn is played out on your own screen and only sent when you end it (or when a merger needs
// other players to decide), so you can always start your turn over and nobody sees it half done.
import * as A from './acquire-engine.js';
import { ACQ_DEV_FUNCTION } from './config.js';

let C = null; // { sb, player, $app, esc, toast, openSheet, closeSheet, confirmSheet, IS_DEV }
let st = null; // the open game
let lobbyCh = null;
const esc = (s) => C.esc(s);
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const corpName = (c) => A.CORP[c].name;
const clone = (x) => JSON.parse(JSON.stringify(x));

async function call(op, body = {}) {
  const fn = C.IS_DEV ? ACQ_DEV_FUNCTION || 'acquire-dev' : 'acquire';
  const { data, error } = await C.sb.functions.invoke(fn, { body: { op, ...body, player: C.player.id } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function acqCleanup() {
  if (lobbyCh) { C.sb.removeChannel(lobbyCh); lobbyCh = null; }
  if (st) { st.dead = true; if (st.ch) C.sb.removeChannel(st.ch); st = null; }
  document.body.classList.remove('inacq');
  document.querySelectorAll('.acqfly').forEach((e) => e.remove());
}

// ================================================================ a small 3D renderer
// Solids are lists of flat faces. Faces turned away from the camera are skipped and the rest are
// shaded by how they face the light, so every piece reads as a real block.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const LIGHT = unit([-0.45, -0.6, 1]);

function camera(pos, target, F = 1000) {
  const f = unit(sub(target, pos));
  const r = unit(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  return { pos, f, r, u, F, P: (p) => { const d = sub(p, pos), z = dot(d, f); return [(dot(d, r) * F) / z, (-dot(d, u) * F) / z]; } };
}
const fmt = (n) => (Math.round(n * 10) / 10).toString();
const path = (cam, pts) => 'M' + pts.map((p) => { const q = cam.P(p); return fmt(q[0]) + ' ' + fmt(q[1]); }).join(' L') + 'Z';

function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k)));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
// faces: arrays of [x,y,z]. Draws one convex solid.
function solid(cam, faces, color, cls = '', stroke = '') {
  const all = faces.flat(), cen = [0, 1, 2].map((i) => all.reduce((a, p) => a + p[i], 0) / all.length);
  let s = '';
  for (const f of faces) {
    let n = [0, 0, 0];
    for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    n = unit(n);
    const fc = [0, 1, 2].map((i) => f.reduce((a, p) => a + p[i], 0) / f.length);
    if (dot(n, sub(fc, cen)) < 0) n = n.map((v) => -v);
    if (dot(n, sub(cam.pos, fc)) <= 0) continue;
    const k = 0.58 + 0.5 * Math.max(0, dot(n, LIGHT));
    const fill = shadeHex(color, k);
    s += `<path d="${path(cam, f)}" fill="${fill}"${stroke === 'self' ? ` stroke="${fill}" stroke-width=".3" stroke-linejoin="round"` : stroke}/>`;
  }
  return cls ? `<g class="${cls}">${s}</g>` : s;
}
function box(x0, x1, y0, y1, z0, z1) {
  return [
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]],
    [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
  ];
}
// A flat shape (x,y points) stood up from z0 to z1.
function prismZ(poly, z0, z1) {
  const f = [poly.map(([x, y]) => [x, y, z1]), poly.map(([x, y]) => [x, y, z0]).reverse()];
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; f.push([[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]]); });
  return f;
}
// A cross-section (x,z points) run from y0 to y1, or (y,z points) run from x0 to x1.
function prismY(prof, y0, y1) {
  const f = [prof.map(([x, z]) => [x, y0, z]), prof.map(([x, z]) => [x, y1, z]).reverse()];
  prof.forEach((p, i) => { const q = prof[(i + 1) % prof.length]; f.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); });
  return f;
}
function prismX(prof, x0, x1) {
  const f = [prof.map(([y, z]) => [x0, y, z]), prof.map(([y, z]) => [x1, y, z]).reverse()];
  prof.forEach((p, i) => { const q = prof[(i + 1) % prof.length]; f.push([[x0, p[0], p[1]], [x0, q[0], q[1]], [x1, q[0], q[1]], [x1, p[0], p[1]]]); });
  return f;
}
const circle = (cx, cy, r, n = 14) => [...Array(n)].map((_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
const arch = (c, r, base, n = 10, ry = r) => [...Array(n + 1)].map((_, i) => [c + r * Math.cos((i / n) * Math.PI), base + ry * Math.sin((i / n) * Math.PI)]);
function pyramid(x0, x1, y0, y1, z0, z1) {
  const a = [(x0 + x1) / 2, (y0 + y1) / 2, z1];
  return [[[x0, y0, z0], [x1, y0, z0], a], [[x1, y0, z0], [x1, y1, z0], a], [[x1, y1, z0], [x0, y1, z0], a], [[x0, y1, z0], [x0, y0, z0], a], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]];
}

// ---------------------------------------------------------------- the tower pieces
// Each piece is built on a 10 by 10 footprint, the size of a tile, so it sits square on the founding
// tile. Heights follow the price tier: Sackson and Zeta low, Hydra, Fusion and America middle,
// Phoenix and Quantum tall. Parts are listed bottom up.
// A shape whose plan changes from p0 at z0 to p1 at z1 (same number of corners).
const loft = (p0, p1, z0, z1) => { const f = [p1.map(([x, y]) => [x, y, z1]), p0.map(([x, y]) => [x, y, z0]).reverse()]; p0.forEach((p, i) => { const j = (i + 1) % p0.length, q = p0[j], r = p1[j], s = p1[i]; f.push([[p[0], p[1], z0], [q[0], q[1], z0], [r[0], r[1], z1], [s[0], s[1], z1]]); }); return f; };
// A square tower that turns as it rises: n floors, tapering from half width h0 to h1, turning by turn degrees.
// A square of half width h with corners rounded to radius r, turned by deg, around the middle of the tile.
const rsq = (h, deg, r, k = 6) => {
  const c = h - r, t = (deg * Math.PI) / 180, pts = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]])
    for (let i = 0; i <= k; i++) { const a = ((a0 + (90 * i) / k) * Math.PI) / 180; pts.push([sx * c + r * Math.cos(a), sy * c + r * Math.sin(a)]); }
  return pts.map(([x, y]) => [5 + x * Math.cos(t) - y * Math.sin(t), 5 + x * Math.sin(t) + y * Math.cos(t)]);
};
// The rounded corners keep its outline steady as it turns; sharp corners made it pinch and flare.
const twist = (n, z0, z1, h0, h1, turn, r) => [...Array(n)].map((_, i) => {
  const f = (k) => k / n, za = z0 + ((z1 - z0) * i) / n, zb = z0 + ((z1 - z0) * (i + 1)) / n;
  // Only the walls: each floor sits exactly on the one below, so their tops and bottoms are hidden anyway,
  // and drawing them leaves slivers showing where the tower turns.
  return loft(rsq(h0 + (h1 - h0) * f(i), turn * f(i), r), rsq(h0 + (h1 - h0) * f(i + 1), turn * f(i + 1), r), za, zb).slice(2);
});
function towerParts(corp) {
  const c = A.CORP[corp], m = c.color, d = c.dark, l = c.light;
  switch (corp) {
    case 'sackson': return [ // a house with a gable roof
      [box(2.2, 7.8, 2.4, 7.6, 0, 3.6), m],
      [prismY([[1.6, 3.6], [8.4, 3.6], [5, 6.0]], 1.9, 8.1), d],
      [box(5.9, 6.9, 5.2, 6.2, 4.4, 6.5), m],
    ];
    case 'zeta': return [ // a quonset hut on a slab
      [box(1.4, 8.6, 1.6, 8.4, 0, 0.9), m],
      [box(1.7, 8.3, 2.2, 7.8, 0.9, 2.2), m],
      [prismY(arch(5, 3.3, 2.2, 10, 4.3), 2.2, 7.8), m],
      [box(3.9, 6.1, 1.9, 2.2, 0.9, 3.8), d],
    ];
    case 'hydra': return [ // a square tower that twists a quarter turn as it rises
      ...twist(20, 0, 11.6, 2.95, 2.75, 90, 2.0).map((f) => [f, m, 'soft']),
      [loft(rsq(2.75, 90, 2.0), rsq(2.55, 90, 1.8), 11.6, 12), d, 'soft'],
    ];
    case 'fusion': return [ // a block with a drum on top
      [box(1.6, 8.4, 1.6, 8.4, 0, 9.4), m],
      [prismY(arch(5, 3.3, 9.4, 12, 2.6), 1.8, 8.2), l],
    ];
    case 'america': return [ // a works with tanks and stacks
      [box(1.6, 8.4, 1.8, 8.2, 0, 7), m],
      [prismZ(circle(3.3, 6.4, 1.3), 7, 9.8), l],
      [prismZ(circle(6.4, 6.1, 1.0), 7, 12.8), l],
      [prismZ(circle(4.6, 3.6, 1.5), 7, 9.2), l],
    ];
    case 'quantum': return [ // a stepped skyscraper with an antenna
      [box(1.8, 8.2, 1.8, 8.2, 0, 10), m],
      [box(2.8, 7.2, 2.8, 7.2, 10, 16), m],
      [box(3.7, 6.3, 3.7, 6.3, 16, 20), m],
      [box(4.7, 5.3, 4.7, 5.3, 20, 25.5), d],
    ];
    case 'phoenix': return [{ mesh: true }]; // after the Kingdom Centre: see kingdomMesh
  }
  return [];
}
const moveFaces = (faces, dx, dy, dz) => faces.map((f) => f.map(([x, y, z]) => [x + dx, y + dy, z + dz]));

// Phoenix, after the Kingdom Centre in Riyadh: a smooth glass tower, elliptical in plan, tapering as it
// rises, its top opened by a pointed arch and closed by a bridge. Built as a mesh (faces with their own
// outward normals and colours) and drawn back to front, since the arch makes it anything but a box.
export const KINGDOM = { top: 25.5, split: 10, bridge: 0.5, a0: 3.45, a1: 2.35, b0: 2.05, b1: 1.35, leg: 0.45, turn: 30, n: 28, rings: 16 };
function kingdomMesh(c, o = KINGDOM) {
  const out = [];
  const t = (z) => z / o.top;
  const A = (z) => o.a0 + (o.a1 - o.a0) * t(z), B = (z) => o.b0 + (o.b1 - o.b0) * t(z);
  const ib = o.top - o.bridge;
  const W = (z) => (z <= o.split ? 0 : (A(ib) - o.leg) * Math.sqrt(Math.min(1, (z - o.split) / (ib - o.split))));
  const P = (th, z) => [5 + A(z) * Math.cos(th), 5 + B(z) * Math.sin(th), z];
  const N = (th) => unit([Math.cos(th) / A(0), Math.sin(th) / B(0), 0.06]);
  const glass = c.color, edge = '#f3ecff', dark = c.dark;
  const quad = (p, n, col, glow) => out.push({ p, n, c: col, glow });
  // The tower below the arch: one smooth ring of glass.
  const zs = (z0, z1, k) => [...Array(k + 1)].map((_, i) => z0 + ((z1 - z0) * i) / k);
  for (const [za, zb] of pairs(zs(0, o.split, 4))) for (let i = 0; i < o.n; i++) {
    const t0 = (i / o.n) * 2 * Math.PI, t1 = ((i + 1) / o.n) * 2 * Math.PI;
    quad([P(t0, za), P(t1, za), P(t1, zb), P(t0, zb)], N((t0 + t1) / 2), glass);
  }
  // The two legs either side of the arch. Each ring is the part of the ellipse beyond the opening.
  const legRing = (z, side, k) => {
    const w = W(z), a = A(z), ph = Math.acos(Math.max(-1, Math.min(1, w / a)));
    return [...Array(k + 1)].map((_, i) => { const th = side > 0 ? -ph + (2 * ph * i) / k : Math.PI - ph + (2 * ph * i) / k; return th; });
  };
  // Rings bunch up near the foot of the arch, so its rounded bottom stays smooth.
  const legZ = [...Array(o.rings + 1)].map((_, i) => o.split + (ib - o.split) * (i / o.rings) ** 1.8);
  for (const side of [-1, 1]) {
    const k = Math.round(o.n / 2);
    for (const [za, zb] of pairs(legZ)) {
      const ta = legRing(za, side, k), tb = legRing(zb, side, k);
      for (let i = 0; i < k; i++) quad([P(ta[i], za), P(ta[i + 1], za), P(tb[i + 1], zb), P(tb[i], zb)], N((ta[i] + ta[i + 1] + tb[i] + tb[i + 1]) / 4), glass);
      // The inside of the arch, from its front edge back to the glass panel in the middle: a thin bright
      // rim, then soft glass. Tipped a little toward the front so it shows when seen straight on.
      let a0p = P(ta[0], za), a1p = P(ta[k], za), b0p = P(tb[0], zb), b1p = P(tb[k], zb);
      if (a0p[1] > a1p[1]) [a0p, a1p, b0p, b1p] = [a1p, a0p, b1p, b0p]; // front (nearer the viewer) first
      a1p = [a0p[0], 5, za]; b1p = [b0p[0], 5, zb];
      const mix = (p, q, f) => p.map((v, i) => v + (q[i] - v) * f);
      const a2 = mix(a0p, a1p, 0.3), b2 = mix(b0p, b1p, 0.3), nIn = [-side * 0.4, -1, 0];
      quad([a0p, a2, b2, b0p], nIn, edge, true);
      quad([a2, a1p, b1p, b2], nIn, c.light);
    }
  }
  // A pane of glowing glass across the middle of the arch, so the opening reads as lit glass
  // rather than a hole showing the board behind.
  const zp = legZ, lhs = zp.map((z) => [5 - W(z), 5, z]), rhs = zp.map((z) => [5 + W(z), 5, z]);
  quad([...rhs, ...lhs.reverse()], [0, -1, 0], '#ebe2fd', true);
  // The bridge across the top, and the roof.
  for (let i = 0; i < o.n; i++) {
    const t0 = (i / o.n) * 2 * Math.PI, t1 = ((i + 1) / o.n) * 2 * Math.PI;
    quad([P(t0, ib), P(t1, ib), P(t1, o.top), P(t0, o.top)], N((t0 + t1) / 2), glass);
  }
  quad([...Array(o.n).keys()].map((i) => P((i / o.n) * 2 * Math.PI, o.top)), [0, 0, 1], dark);
  // The underside of the bridge, seen through the arch.
  const ub = [...Array(9).keys()].map((i) => { const x = 5 - W(ib) + (2 * W(ib) * i) / 8; const yy = B(ib) * Math.sqrt(Math.max(0, 1 - ((x - 5) / A(ib)) ** 2)); return [[x, 5 - yy, ib], [x, 5 + yy, ib]]; });
  quad([...ub.map((q) => q[0]), ...ub.map((q) => q[1]).reverse()], [0, 0, -1], edge, true);
  // Turn it a little, so the arch faces the camera.
  const r = (o.turn * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const rot = ([x, y, z]) => [5 + (x - 5) * cs - (y - 5) * sn, 5 + (x - 5) * sn + (y - 5) * cs, z];
  const rotN = ([x, y, z]) => [x * cs - y * sn, x * sn + y * cs, z];
  return out.map((f) => ({ p: f.p.map(rot), n: rotN(f.n), c: f.c, glow: f.glow }));
}
const pairs = (xs) => xs.slice(1).map((x, i) => [xs[i], x]);
// Draw a mesh: hidden faces skipped, the rest painted far to near, each edged in its own colour so
// the facets join without seams.
function meshSVG(cam, faces, dx, dy, dz, line) {
  const vis = [], pts = [];
  for (const f of faces) {
    const p = f.p.map(([x, y, z]) => [x + dx, y + dy, z + dz]);
    for (const q of p) pts.push(cam.P(q));
    const cen = [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i], 0) / p.length);
    if (dot(f.n, sub(cam.pos, cen)) <= 0) continue;
    const k = f.glow ? 1 : 0.62 + 0.48 * Math.max(0, dot(unit(f.n), LIGHT));
    vis.push({ p, d: Math.hypot(...sub(cen, cam.pos)), fill: shadeHex(f.c, k), glow: f.glow });
  }
  vis.sort((a, b) => b.d - a.d);
  const faces2 = vis.map((v) => `<path d="${path(cam, v.p)}" fill="${v.fill}" stroke="${v.fill}" stroke-width=".3" stroke-linejoin="round"/>`).join('');
  // A crisp outline round the whole piece, like the other towers.
  const hull = convexHull(pts);
  // Drawn first, under the faces, so only its outer half shows: the same weight as the other towers' outlines.
  let s = `<path d="M${hull.map((q) => fmt(q[0]) + ' ' + fmt(q[1])).join(' L')}Z" fill="none" stroke="${line.c}" stroke-width="${line.w}" stroke-linejoin="round"/>` + faces2;
  return s;
}
function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function towerSVG(cam, corp, X, Y, Z, sw = 0.9) {
  const c = A.CORP[corp];
  const line = ` stroke="${shadeHex(c.dark, 0.55)}" stroke-width="${sw}" stroke-linejoin="round"`;
  // A dark socket on the tile, then the piece standing in it.
  const sock = `<path d="${path(cam, [[X + 1.2, Y + 1.2, Z + 0.02], [X + 8.8, Y + 1.2, Z + 0.02], [X + 8.8, Y + 8.8, Z + 0.02], [X + 1.2, Y + 8.8, Z + 0.02]])}" fill="${shadeHex(c.dark, 0.7)}"/>`;
  let s = '', meshOut = '', hasSoft = false;
  for (const part of towerParts(corp)) {
    if (part.mesh) {
      // Turn Phoenix to face whichever camera sees it the same way, so its arch reads alike on the board
      // and in the icons.
      const az = (Math.atan2(cam.pos[1] - (Y + 5), cam.pos[0] - (X + 5)) * 180) / Math.PI;
      const mesh = kingdomMesh(c, { ...KINGDOM, turn: KINGDOM.turn + az - ICON_AZ });
      // A mesh draws its own outline (round its hull), so it stays out of the thick underlay below, which
      // would otherwise show dark scribbles through the opening of Phoenix's arch.
      meshOut += meshSVG(cam, mesh, X, Y, Z, { c: shadeHex(c.dark, 0.45), w: sw * 3.6 }); continue; }
    const [faces, col, soft] = part;
    if (soft) hasSoft = true;
    // Soft parts (Hydra's floors) get faint floor lines instead of dark outlines, so the twist reads as
    // one smooth surface even seen from above.
    // On the board, where it is seen from above, the floor lines would crowd together, so leave them off.
    const ln = !soft ? line : cam === ICAM ? ` stroke="${shadeHex(c.dark, 0.9)}" stroke-width="${sw * 0.5}" stroke-opacity=".45" stroke-linejoin="round"` : 'self';
    s += solid(cam, moveFaces(faces, X, Y, Z), col === c.color ? shadeHex(c.color, 1.22).replace(/rgb\((\d+),(\d+),(\d+)\)/, (_, r, g, b) => '#' + [r, g, b].map((v) => (+v).toString(16).padStart(2, '0')).join('')) : col, '', ln);
  }
  // Soft parts have no dark edges of their own to thicken the outline, so theirs is drawn wider.
  // A crisp dark outline round the whole piece, so it stands out from tiles of its own colour: the piece
  // drawn once more underneath, all in dark with a thick stroke.
  const under = s.replace(/<path[^>]*fill="none"[^>]*\/>/g, '').replace(/ (fill|stroke|stroke-width|stroke-opacity|stroke-linejoin|stroke-linecap)="[^"]*"/g, '');
  const ink = shadeHex(c.dark, 0.45);
  return `${sock}<g fill="${ink}" stroke="${ink}" stroke-width="${sw * (hasSoft ? 4.6 : 2.8)}" stroke-linejoin="round">${under}</g>${s}${meshOut}`;
}

const ICON_AZ = (Math.atan2(-44, 26) * 180) / Math.PI; // where the icon camera stands, seen from the piece
// A tower on its own little tile, for buttons and lists. Same camera for all, so heights compare.
const ICAM = camera([5 + 26, 5 - 44, 36], [5, 5, 9], 1000);
const ICON_VB = (() => {
  const pts = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 28], [10, 0, 28], [10, 10, 28], [0, 10, 28], [0, 0, -1.6], [10, 0, -1.6]].map(ICAM.P);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return `${fmt(Math.min(...xs) - 4)} ${fmt(Math.min(...ys) - 4)} ${fmt(Math.max(...xs) - Math.min(...xs) + 8)} ${fmt(Math.max(...ys) - Math.min(...ys) + 8)}`;
})();
const iconCache = {};
export function towerIcon(corp, h = 30) {
  if (!iconCache[corp]) iconCache[corp] = solid(ICAM, box(0.4, 9.6, 0.4, 9.6, -1.6, 0), A.CORP[corp].color) + towerSVG(ICAM, corp, 0, 0, 0, 0.7);
  const [, , w, hh] = ICON_VB.split(' ').map(Number);
  return `<svg class="tower" viewBox="${ICON_VB}" height="${h}" width="${fmt((h * w) / hh)}" aria-hidden="true">${iconCache[corp]}</svg>`;
}

// ---------------------------------------------------------------- the board, seen nearly from above
// World units: each square is 10 across. X runs left to right, Y from the front edge (row I) to the
// back (row A), Z is height.
// Each tower is drawn by a camera straight in front of it, then slid to where the board camera puts its
// foot. That keeps towers standing upright, facing you, instead of leaning out from the middle of the board.
function uprightCam(x, y, z) {
  const c = camera([x, BCAM.pos[1], BCAM.pos[2]], [x, 45, 0], BCAM.F), a = BCAM.P([x, y, z]), b = c.P([x, y, z]);
  return { ...c, P: (p) => { const q = c.P(p); return [q[0] + a[0] - b[0], q[1] + a[1] - b[1]]; } };
}
const BCAM = (() => { const a = (30 * Math.PI) / 180, D = 300; return camera([0, 45 - D * Math.sin(a), D * Math.cos(a)], [0, 45, 0], 1000); })();
const TH = 2.2, IN = 0.55;
const cellXY = (t) => ({ X: -60 + A.tileCol(t) * 10, Y: (A.ROWS - 1 - A.tileRow(t)) * 10 });
const BVB = (() => {
  const pts = [[-62, -2, -3], [62, -2, -3], [-62, 92, 0], [62, 92, 0], [-55, 85, 10], [55, 85, 10]].map(BCAM.P);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs) - 2, y: Math.min(...ys) - 2, w: Math.max(...xs) - Math.min(...xs) + 4, h: Math.max(...ys) - Math.min(...ys) + 4 };
})();
const labelAt = (X, Y, z, size, cls, text) => { const p = BCAM.P([X + 5, Y + 4.4, z]); return `<text x="${fmt(p[0])}" y="${fmt(p[1])}" font-size="${size}" text-anchor="middle" class="${cls}">${text}</text>`; };

export function boardSVG(m, opts = {}) {
  let s = `<svg class="acqsvg" viewBox="${fmt(BVB.x)} ${fmt(BVB.y)} ${fmt(BVB.w)} ${fmt(BVB.h)}" xmlns="http://www.w3.org/2000/svg">`;
  s += solid(BCAM, box(-62, 62, -2, 92, -3, 0), '#3b2463');
  s += `<path d="${path(BCAM, [[-60.6, -0.6, 0], [60.6, -0.6, 0], [60.6, 90.6, 0], [-60.6, 90.6, 0]])}" fill="#d9d2e6"/>`;
  // Ghosts: tiles hovering over their squares. opts.ghost is a single tile (a move playing out);
  // opts.ghosts is your whole hand on your turn, with opts.sel the one you picked.
  const ghosts = new Set(opts.ghosts || (opts.ghost != null ? [opts.ghost] : []));
  const sel = opts.ghosts ? opts.sel : opts.ghost;
  for (let t = 0; t < A.NTILES; t++) {
    const { X, Y } = cellXY(t);
    const g = ghosts.has(t);
    s += `<path d="${path(BCAM, [[X + 0.4, Y + 0.4, 0], [X + 9.6, Y + 0.4, 0], [X + 9.6, Y + 9.6, 0], [X + 0.4, Y + 9.6, 0]])}" class="sq${sel === t ? ' hot' : g ? ' warm' : ''}"${g && opts.ghosts ? ` data-gt="${t}"` : ''} fill="#ece7f3"/>`;
    if (m.board[t] == null && !g) s += labelAt(X, Y, 0, 9.5, 'slab', A.tileName(t));
  }
  const hqAt = {};
  for (const [c, t] of Object.entries(m.hq)) if (t != null) hqAt[t] = c;
  const order = [...Array(A.NTILES).keys()].filter((t) => m.board[t] != null || ghosts.has(t))
    .sort((a, b) => cellXY(b).Y - cellXY(a).Y || Math.abs(cellXY(b).X + 5) - Math.abs(cellXY(a).X + 5));
  for (const t of order) {
    const { X, Y } = cellXY(t), x = m.board[t];
    const tile = box(X + IN, X + 10 - IN, Y + IN, Y + 10 - IN, 0, TH);
    if (x == null) {
      const k = !opts.ghosts ? '' : t === sel ? ' sel' : sel != null ? ' dim' : '';
      // The tile you picked turns royal purple, ready for the confirming tap; the rest stay gold.
      const picked = opts.ghosts && t === sel;
      s += `<g class="ghost${k}"${opts.ghosts ? ` data-gt="${t}"` : ''}>${solid(BCAM, moveFaces(tile, 0, 0, 0), picked ? '#2e2a36' : opts.ghosts ? '#ffd45c' : '#fff4d4')}${labelAt(X, Y, TH, 11, picked ? 'tlab pick' : 'tlab', A.tileName(t))}</g>`;
      continue;
    }
    const col = x ? A.CORP[x].color : '#efe6cf';
    s += `<g class="tile" data-t="${t}">${solid(BCAM, tile, col)}${labelAt(X, Y, TH, 8.5, x ? 'tlab on' : 'tlab', A.tileName(t))}</g>`;
    if (hqAt[t]) s += `<g class="twr" data-corp="${hqAt[t]}">${towerSVG(uprightCam(X + 5, Y + 5, TH), hqAt[t], X, Y, TH)}</g>`;
  }
  return s + '</svg>';
}


// ---------------------------------------------------------------- stock certificates, after the printed cards
function emblem(corp) {
  const w = 'fill="#fff"', sw = 'fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  switch (corp) {
    case 'sackson': return `<rect x="3" y="8" width="10" height="10" rx="2" transform="rotate(-12 8 13)" ${w}/><rect x="12" y="4" width="9" height="9" rx="2" transform="rotate(14 16.5 8.5)" ${w} opacity=".85"/><g fill="${A.CORP[corp].color}"><circle cx="6" cy="11.5" r="1"/><circle cx="8.4" cy="13.4" r="1"/><circle cx="10.6" cy="15.2" r="1"/><circle cx="15" cy="7" r=".9"/><circle cx="18" cy="10" r=".9"/></g>`;
    case 'zeta': return `<ellipse cx="12" cy="15" rx="10" ry="3.2" ${sw} opacity=".7"/><path d="M7 4 H17 L7 16 H17" ${sw} stroke-width="2.4"/>`;
    case 'hydra': return `<path d="M12 21 V13 M12 13 C12 9 7 9 6 5 M12 13 C12 9 17 9 18 5 M12 13 V4" ${sw} stroke-width="2"/><circle cx="6" cy="4.5" r="1.8" ${w}/><circle cx="18" cy="4.5" r="1.8" ${w}/><circle cx="12" cy="3.5" r="1.8" ${w}/>`;
    case 'fusion': return `<ellipse cx="12" cy="12" rx="10" ry="4" ${sw}/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" ${sw}/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-60 12 12)" ${sw}/><circle cx="12" cy="12" r="2" ${w}/>`;
    case 'america': return `<circle cx="12" cy="12" r="10" fill="#1d1d2b"/><path d="M12 3.5 L14.3 9.4 L20.6 9.6 L15.7 13.5 L17.4 19.6 L12 16 L6.6 19.6 L8.3 13.5 L3.4 9.6 L9.7 9.4 Z" ${w}/>`;
    case 'phoenix': return `<circle cx="12" cy="12" r="9.5" ${sw} opacity=".45"/><path d="M14 2 L7 13 H12 L9.5 22 L17.5 10 H12.5 Z" ${w}/>`;
    case 'quantum': return `<path d="M12 1.5 C12.8 8 16 11.2 22.5 12 C16 12.8 12.8 16 12 22.5 C11.2 16 8 12.8 1.5 12 C8 11.2 11.2 8 12 1.5 Z" ${w}/>`;
  }
  return '';
}
export function certHTML(corp, cls = '') {
  const c = A.CORP[corp];
  return `<div class="cert ${cls}" style="--c:${c.color};--d:${c.dark}"><span class="ct">STOCK CERTIFICATE</span><svg viewBox="0 0 24 24" class="em">${emblem(corp)}</svg><b>${c.name.toUpperCase()}</b></div>`;
}

// ================================================================ the game screen
const cur = () => (st.draft ? st.draft.game.pub : st.pub); // the table as it stands on your screen
function seatName(s) { return st.pub.seats[s]?.name ?? 'Someone'; }
function mySeats(pub) { return pub.seats.map((x, i) => (x.pid === C.player.id ? i : -1)).filter((i) => i >= 0); }
const waiting = () => A.waitingOn(cur());
const myMove = () => st && !st.busy && !st.sending && st.shown === st.pub.seq && cur().phase !== 'over' && mySeats(st.pub).includes(waiting());
// A merger has reached someone else's shares: your turn so far has to be sent before they can decide.
const needLock = () => st && st.draft && !st.busy && cur().phase !== 'over' && !mySeats(st.pub).includes(waiting());
// The seat shown at the bottom: yours, or in a test table whichever of your seats is up.
function homeSeat() {
  const mine = mySeats(st.pub);
  if (!mine.length) return 0;
  const w = waiting();
  return w != null && mine.includes(w) ? w : mine.includes(st.pub.turn) ? st.pub.turn : mine[0];
}

export async function acqGame(ctx, id) {
  C = ctx;
  document.body.classList.add('inacq');
  ensureDefs();
  C.$app.innerHTML = `<div class="acq"><div class="acqload">Opening the game…</div></div>`;
  const { data: row, error } = await C.sb.from('acq_games').select('*').eq('id', id).maybeSingle();
  if (!row || error) { C.$app.innerHTML = `<div class="acq"><div class="acqload">That game was not found. <a href="#acquire">Back to the lobby</a></div></div>`; return; }
  if (row.status === 'waiting' || row.status === 'cancelled') { location.hash = '#acquire'; return; }
  st = { id, row, pub: row.pub, hands: {}, shown: 0, model: null, busy: false, sel: null, cart: [], disp: { sell: 0, trade: 0 }, draft: null, skip: false };
  // Catch up from where this device last looked, or from your own last move.
  let seen = Number(localStorage.getItem('acq-seen-' + id) || 0);
  if (!seen) {
    const mine = mySeats(st.pub);
    const last = [...st.pub.log].reverse().find((e) => mine.includes(e.seat) && ['place', 'buy', 'dispose', 'found', 'pass'].includes(e.t));
    seen = last && !row.test ? last.n : 0;
  }
  st.shown = Math.min(seen, st.pub.seq);
  st.model = A.modelAt(st.pub, st.shown);
  await loadHands();
  renderShell();
  st.ch = C.sb.channel('acq-' + id)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'acq_games', filter: `id=eq.${id}` }, (p) => {
      if (!st || st.id !== id || st.sending || !p.new.pub) return;
      if (p.new.pub.seq > st.pub.seq) { st.pub = p.new.pub; st.row = p.new; play(); }
      else if (p.new.pub.seq < st.pub.seq && p.new.version > st.row.version) rewound(p.new); // a merger was taken back
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'acq_hands', filter: `game_id=eq.${id}` }, (p) => { if (st && p.new && !st.draft) { st.hands[p.new.seat] = p.new.tiles; if (!st.busy) renderMine(); } })
    .subscribe();
  play();
}

async function loadHands() {
  const { data } = await C.sb.from('acq_hands').select('seat, tiles').eq('game_id', st.id);
  for (const h of data || []) st.hands[h.seat] = h.tiles;
}

// Gold and silver star fills, defined once for every star on the page.
function ensureDefs() {
  if (document.getElementById('acqdefs')) return;
  document.body.insertAdjacentHTML('beforeend', `<svg id="acqdefs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="sgold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe17a"/><stop offset="1" stop-color="#d79b12"/></linearGradient>
    <linearGradient id="ssilver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f9"/><stop offset="1" stop-color="#9aa3b0"/></linearGradient>
    <linearGradient id="ssplit" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="#f0bd2c"/><stop offset=".5" stop-color="#c3cad4"/></linearGradient>
    <linearGradient id="shalf" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="#c3cad4"/><stop offset=".5" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
  </defs></svg>`);
}
const STAR = 'M12 2.2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17.1 5.9 20.6l1.5-6.8L2.2 9.2l6.9-.7z';
const star = (fill, title) => `<svg class="star" viewBox="0 0 24 24" aria-label="${title}"><title>${title}</title><path d="${STAR}" fill="${fill}" stroke="#7a5a10" stroke-width="1.1" stroke-linejoin="round"/></svg>`;
function stars(role) {
  switch (role) {
    case 'first': return star('url(#sgold)', 'Majority');
    case 'second': return star('url(#ssilver)', 'Minority');
    case 'both': return star('url(#sgold)', 'Only holder: majority') + star('url(#ssilver)', 'and minority');
    case 'tiedfirst': return star('url(#ssplit)', 'Tied for majority');
    case 'tiedsecond': return star('url(#shalf)', 'Tied for minority');
  }
  return '';
}

function renderShell() {
  C.$app.innerHTML = `<div class="acq">
    <div class="acqtop"><a class="acqback" href="#acquire" aria-label="Back to the lobby"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 4 L7 12 L15 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
      <div class="acqbrand">ACQUIRE</div><span class="acqpile" id="acqpile"></span><button class="acqcardbtn" id="acqcard">Info card</button></div>
    <div class="opps" id="opps"></div>
    <div class="acqboard" id="acqboard"></div>
    <div class="acqcap" id="acqcap"></div>
    <div class="market" id="market"></div>
    <div class="mine" id="mine"><div class="minepiles" id="minepiles"></div><div class="myact" id="myact"></div></div>
  </div>`;
  document.getElementById('acqcard').onclick = infoCard;
  renderAll();
}
// Battery: the shared idle rest (see app.js) pauses looping glows after 30 seconds without a touch.
// Anything new on screen wakes them, and a turn replaying keeps them awake.
window.acqBusy = () => !!(st && (st.busy || st.sending));
function renderAll(flash) {
  window.bgWake?.();
  renderBoard(); renderSeats(flash); renderMarket(flash); renderMine(); setCap(statusLine(), myMove() ? 'you' : '');
  const p = document.getElementById('acqpile');
  if (p) p.textContent = `${st.pub.bagCount} tiles left`;
}

function renderBoard(opts = {}) {
  window.bgWake?.();
  const el = document.getElementById('acqboard');
  if (!el) return;
  // Your turn to place: every tile you can lay hovers over its square. Tap one to pick it (it lifts
  // and the rest fade), tap it again to lay it.
  if (opts.ghost === undefined && myMove() && cur().phase === 'place') {
    const hand = ((st.draft ? st.draft.game.hands[homeSeat()] : st.hands[homeSeat()]) || []).filter((t) => A.playable(cur(), t));
    el.innerHTML = boardSVG(st.model, { ghosts: hand, sel: hand.includes(st.sel) ? st.sel : null });
    el.onclick = (ev) => { const g = ev.target.closest('[data-gt]'); if (g) tapTile(+g.dataset.gt); };
    return;
  }
  el.onclick = null;
  el.innerHTML = boardSVG(st.model, { ghost: opts.ghost !== undefined ? opts.ghost : null });
}
function setCap(html, kind = '') {
  const el = document.getElementById('acqcap');
  if (!el) return;
  el.className = 'acqcap ' + kind;
  el.innerHTML = html;
}
function statusLine() {
  const pub = cur();
  if (pub.phase === 'over') return `<b>Game over.</b> ${pub.result.winners.map(seatName).map(esc).join(' and ')} won.`;
  const w = waiting(), me = mySeats(st.pub).includes(w);
  if (needLock()) return `${esc(seatName(w))} and others holding ${corpName(pub.merge.current.corp)} shares decide next.`;
  const who = me ? (mySeats(st.pub).length > 1 ? `${esc(seatName(w))}, your` : 'Your') : `${esc(seatName(w))}'s`;
  const what = pub.phase === 'dispose' ? `move: ${corpName(pub.merge.current.corp)} shares to sell, trade or keep`
    : { place: 'turn: place a tile', found: 'turn: name the new corporation', survivor: 'merger: pick which corporation survives', defunct: 'merger: pick which corporation is acquired first', buy: 'turn: buy up to three shares' }[pub.phase];
  return `${me ? '<span class="dot"></span>' : ''}${who} ${what}`;
}

// ---------------------------------------------------------------- players' areas: share piles and cash
// Holdings as they would stand with the shares picked so far this turn, so stars update as you choose.
function liveStock() {
  const s = st.model.stock;
  if (!(myMove() && cur().phase === 'buy' && st.cart.length)) return s;
  const out = clone(s), w = waiting();
  for (const c of st.cart) out[w][c] += 1;
  return out;
}
function seatHTML(i, big) {
  const m = st.model, pub = st.pub;
  const live = (c) => m.hq[c] != null;
  const isNow = i === waiting() && cur().phase !== 'over';
  const buyingHere = big && myMove() && cur().phase === 'buy' && waiting() === i;
  const cartN = (c) => (buyingHere ? st.cart.filter((x) => x === c).length : 0);
  const spend = buyingHere ? st.cart.reduce((a, c) => a + A.price(c, A.chainSize(m.board, c)), 0) : 0;
  const piles = A.CORPS.filter((c) => m.stock[i][c.id] + cartN(c.id) > 0).map((c) => {
    const n = m.stock[i][c.id], add = cartN(c.id);
    const role = live(c.id) ? A.roles({ seats: pub.seats, stock: liveStock() }, c.id)[i] : null;
    const layers = Math.min(4, n + add);
    return `<div class="pile${live(c.id) ? '' : ' gone'}" data-pile="${i}-${c.id}" style="--c:${c.color};--d:${c.dark}" title="${c.name}">
      <div class="cards">${[...Array(layers)].map((_, k) => `<i style="--k:${k}"></i>`).join('')}<b>${n}${add ? `<small>+${add}</small>` : ''}</b></div>
      ${big ? `<span class="pl">${c.name}</span>` : ''}${role ? `<span class="stars">${stars(role)}</span>` : ''}</div>`;
  }).join('');
  const cash = m.money[i] - spend;
  const bills = Math.max(1, Math.min(5, Math.ceil(cash / 4000)));
  return `<div class="seat${isNow ? ' now' : ''}${big ? ' big' : ''}" data-seat="${i}">
    <div class="sname">${esc(pub.seats[i].name)}${isNow ? '<span class="pip"></span>' : ''}${!big ? `<span class="tilesn">${pub.handCount[i] ?? 6} tiles</span>` : ''}</div>
    <div class="piles"><div class="cash" data-cash="${i}"><div class="bills">${[...Array(bills)].map((_, k) => `<i style="--k:${k}"></i>`).join('')}</div><b>${money(cash)}</b>${spend ? `<small>-${money(spend)}</small>` : ''}</div>${piles || `<span class="noshares">${cur().phase === 'over' ? 'All shares sold' : 'No shares yet'}</span>`}</div>
  </div>`;
}
function renderSeats(flash = {}) {
  const el = document.getElementById('opps');
  if (!el) return;
  const home = homeSeat(), n = st.pub.seats.length;
  // Everyone else in table order, starting after you.
  const others = [...Array(n - 1).keys()].map((k) => (home + 1 + k) % n);
  el.className = 'opps n' + others.length;
  el.innerHTML = others.map((i) => seatHTML(i, false)).join('');
  const mp = document.getElementById('minepiles');
  if (mp) mp.innerHTML = seatHTML(home, true);
  pulse(flash);
}
function pulse(flash = {}) {
  for (const [sel, cls] of Object.entries(flash || {})) document.querySelectorAll(sel).forEach((x) => { x.classList.remove(cls); void x.offsetWidth; x.classList.add(cls); });
}

// ---------------------------------------------------------------- the stock market: price, size and shares left
function renderMarket(flash) {
  const el = document.getElementById('market');
  if (!el) return;
  const m = st.model;
  const buying = myMove() && cur().phase === 'buy';
  const left = buying ? cur().money[waiting()] - st.cart.reduce((a, c) => a + A.price(c, A.chainSize(m.board, c)), 0) : 0;
  el.innerHTML = A.CORPS.map((c) => {
    const live = m.hq[c.id] != null, size = A.chainSize(m.board, c.id), p = A.price(c.id, size);
    const bank = m.bank[c.id] - (buying ? st.cart.filter((x) => x === c.id).length : 0);
    const ok = buying && live && st.cart.length < A.MAX_BUY && bank > 0 && p <= left;
    return `<button class="mk${live ? '' : ' off'}${ok ? ' can' : ''}" data-mkt="${c.id}" style="--c:${c.color};--d:${c.dark}" ${ok ? '' : 'tabindex="-1"'}>
      ${towerIcon(c.id, 34)}<b>${c.name}</b>${live ? `<span class="mp">${money(p)}</span><span class="ms">${size} tiles</span>` : '<span class="mp off">-</span><span class="ms">&nbsp;</span>'}<span class="mb">${bank} left</span>${live && size >= A.SAFE ? '<span class="safe">SAFE</span>' : ''}${ok ? '<span class="plus">+</span>' : ''}</button>`;
  }).join('');
  el.querySelectorAll('.mk.can').forEach((b) => (b.onclick = () => addToCart(b.dataset.mkt)));
  // Keep every glow on the same beat, even after the row is redrawn: start them all at the same point in the cycle.
  el.style.setProperty('--t0', String(Math.round(performance.now() % 1400)));
  pulse(flash);
}
async function addToCart(c) {
  if (!myMove() || cur().phase !== 'buy' || st.cart.length >= A.MAX_BUY) return;
  st.cart.push(c);
  const target = document.querySelector(`[data-pile="${homeSeat()}-${c}"]`) ? `[data-pile="${homeSeat()}-${c}"]` : `#minepiles .seat`;
  flyShare(c, `[data-mkt="${c}"]`, target, 420);
  await sleep(380);
  renderSeats({ [`[data-pile="${homeSeat()}-${c}"]`]: 'pulse' }); renderMarket(); renderMine();
  keepMarketClear();
}
// Your area is pinned to the bottom of the screen. When it grows (a share in your cart), the page
// moves up just enough that it doesn't cover the market buttons.
function keepMarketClear() {
  const mk = document.getElementById('market'), mine = document.getElementById('mine');
  if (!mk || !mine) return;
  const over = mk.getBoundingClientRect().bottom - mine.getBoundingClientRect().top + 8;
  if (over > 0) window.scrollBy({ top: over, behavior: reduce() ? 'auto' : 'smooth' });
}

// ---------------------------------------------------------------- your area: tiles and decisions
function describe(t) {
  const p = A.placement(cur(), t);
  switch (p.kind) {
    case 'lone': return 'places a lone building.';
    case 'found': return 'founds a new corporation.';
    case 'cluster': return 'joins loose buildings. Every corporation is on the board, so none is founded yet.';
    case 'grow': return `grows ${corpName(p.corp)}.`;
    case 'merge': return `merges ${p.chains.map(corpName).join(' and ')}.`;
    case 'dead': return 'would merge two safe corporations, so it can never be played. It is swapped out at the end of your turn.';
  }
  return '';
}

function renderMine() {
  window.bgWake?.();
  const el = document.getElementById('myact');
  if (!el || !st) return;
  renderSeats();
  const pub = cur();
  if (st.busy) {
    el.innerHTML = st.catching ? `<div class="catch"><span>Catching you up: ${st.catching} move${st.catching === 1 ? '' : 's'}</span><button class="acqbtn ghost small" id="skip">Skip to now</button></div>` : '<div class="pdesc muted">…</div>';
    const sk = document.getElementById('skip');
    if (sk) sk.onclick = () => { st.skip = true; };
    return;
  }
  if (pub.phase === 'over') { el.innerHTML = resultsHTML(); return; }
  const seat = homeSeat(), act = myMove(), ph = pub.phase;
  const hand = ((st.draft ? st.draft.game.hands[seat] : st.hands[seat]) || []).filter((t) => A.placement(pub, t).kind !== 'dead');
  const handHTML = (pickable) => `<div class="hand">${[...hand].sort((a, b) => a - b).map((t) => {
    const bad = A.placement(pub, t).kind === 'dead';
    return `<button class="htile${st.sel === t ? ' sel' : ''}${bad ? ' bad' : ''}" data-t="${t}" ${pickable ? '' : 'disabled'}><b>${A.tileName(t)}</b></button>`;
  }).join('')}</div>`;
  const over = st.draft ? `<button class="redo" id="redo">Start turn over</button>` : '';
  // Your tiles are always in view: a slim strip at the top whenever the full hand is not shown.
  const strip = (s) => {
    const tiles = ((st.draft ? st.draft.game.hands[s] : st.hands[s]) || []).filter((t) => A.placement(pub, t).kind !== 'dead').sort((a, b) => a - b);
    if (!tiles.length) return '';
    return `<div class="mystrip"><span>${mySeats(st.pub).length > 1 && s !== seat ? `${esc(seatName(s))}'s tiles` : 'Your tiles'}</span>${tiles.map((t) => `<b>${A.tileName(t)}</b>`).join('')}</div>`;
  };
  const fullHand = (act && ph === 'place') || !(act || needLock());
  let h = fullHand ? '' : strip(act && ph === 'dispose' ? waiting() : seat);
  if (needLock()) {
    h += `<div class="ptitle">Merger: others decide next</div><div class="pdesc">${esc(seatName(waiting()))} and anyone else holding ${corpName(pub.merge.current.corp)} shares choose what to do with them now. Send it so they can decide. You can still take it back until they do, then you finish with buying.</div>
      <button class="acqbtn" id="lock">Send the merger</button>${over}`;
  } else if (act && ph === 'place') {
    const any = hand.some((t) => A.playable(pub, t));
    h += handHTML(true);
    if (st.sel != null && hand.includes(st.sel)) h += `<div class="pdesc"><b>${A.tileName(st.sel)}</b> ${describe(st.sel)} ${A.playable(pub, st.sel) ? '<span class="again">Tap it again to place it.</span>' : ''}</div>`;
    else if (!any) h += `<div class="pdesc">None of your tiles can be played.</div><button class="acqbtn" id="pass">Skip placing and buy shares</button>`;
    else h += `<div class="pdesc muted">Your tiles are hovering over the board. Tap one to pick it, then tap it again to lay it.</div>`;
    h += over;
  } else if (act && ph === 'found') {
    h += `<div class="ptitle">Name your new corporation</div><div class="corpick">${A.CORPS.filter((c) => pub.hq[c.id] == null).map((c) => `<button class="cpk" data-found="${c.id}" style="--c:${c.color};--d:${c.dark}">${towerIcon(c.id, 46)}<b>${c.name}</b><small>${['Low', 'Middle', 'High'][c.tier]} price · ${pub.bank[c.id]} left</small></button>`).join('')}</div>${over}`;
  } else if (act && (ph === 'survivor' || ph === 'defunct')) {
    const list = ph === 'survivor' ? pub.merge.sizes : pub.merge.left;
    const top = list.filter((x) => x.size === list[0].size);
    h += `<div class="ptitle">${ph === 'survivor' ? 'Tied for largest. Which one survives?' : 'Tied. Which is acquired first?'}</div><div class="corpick">${top.map((x) => `<button class="cpk" data-${ph}="${x.corp}" style="--c:${A.CORP[x.corp].color};--d:${A.CORP[x.corp].dark}">${towerIcon(x.corp, 46)}<b>${corpName(x.corp)}</b><small>${x.size} tiles</small></button>`).join('')}</div>${over}`;
  } else if (act && ph === 'dispose') {
    const w = waiting(), d = pub.merge.current, sv = pub.merge.survivor;
    const have = pub.stock[w][d.corp], pr = A.price(d.corp, d.size);
    const D = st.disp;
    D.sell = Math.max(0, Math.min(D.sell, have)); D.trade = Math.max(0, Math.min(D.trade, have - D.sell, 2 * pub.bank[sv])); D.trade -= D.trade % 2;
    const keep = have - D.sell - D.trade;
    // Your shares fanned out: the ones to sell on the left, then the ones to trade, then the ones you keep.
    const spread = Math.min(54, have * 8), step = have > 1 ? spread / (have - 1) : 0;
    const fan = [...Array(have)].map((_, k) => {
      const kind = k < D.sell ? 'sell' : k < D.sell + D.trade ? 'trade' : 'keep';
      const rot = have > 1 ? -spread / 2 + k * step : 0;
      return `<div class="fc ${kind}" style="--r:${rot.toFixed(1)}deg;--k:${k}">${certHTML(d.corp)}<i>${kind === 'sell' ? 'SELL' : kind === 'trade' ? 'TRADE' : 'KEEP'}</i></div>`;
    }).join('');
    const row = (k, label, sub, n, canUp) => `<div class="drow"><div><b>${label}</b><small>${sub}</small></div><div class="step"><button data-d="${k}" data-v="-1" ${n ? '' : 'disabled'}>-</button><span>${n}</span><button data-d="${k}" data-v="1" ${canUp ? '' : 'disabled'}>+</button></div></div>`;
    h += `<div class="ptitle">${corpName(d.corp)} was acquired by ${corpName(sv)}</div>
      <div class="pdesc">${mySeats(st.pub).length > 1 ? `${esc(seatName(w))} holds` : 'You hold'} <b class="big">${have}</b> ${corpName(d.corp)} share${have === 1 ? '' : 's'}.</div>
      <div class="fan" style="--n:${have}">${fan}</div>
      <div class="dispose">${row('sell', 'Sell', `${money(pr)} each`, D.sell, D.sell + D.trade < have)}${row('trade', 'Trade', `2 for 1 ${corpName(sv)} · ${pub.bank[sv]} left`, D.trade, D.sell + D.trade + 2 <= have && D.trade / 2 < pub.bank[sv])}</div>
      <div class="youget"><span class="yl">You get</span>
        <div class="yrow"><div class="yi"><b>${money(D.sell * pr)}</b><small>cash</small></div>
        <div class="yi">${D.trade ? certHTML(sv, 'mini') : ''}<b>${D.trade / 2}</b><small>${corpName(sv)} share${D.trade === 2 ? '' : 's'}</small></div>
        <div class="yi"><b>${keep}</b><small>${corpName(d.corp)} kept</small></div></div></div>
      <button class="acqbtn" id="dispose">Confirm</button>${over}`;
  } else if (act && ph === 'buy') {
    const total = st.cart.reduce((a, c) => a + A.price(c, A.chainSize(pub.board, c)), 0);
    const anyLive = A.activeCorps(pub).length > 0;
    h += st.cart.length
      ? `<div class="cartl">${st.cart.map((c, i) => `<button class="certbtn" data-un="${i}" aria-label="Put back ${corpName(c)}">${certHTML(c)}<span class="cp">${money(A.price(c, A.chainSize(pub.board, c)))}</span><span class="cx">✕</span></button>`).join('')}</div><div class="pdesc muted small">Tap a certificate to put it back.</div>`
      : `<div class="pdesc muted">${anyLive ? 'Buy up to three shares: tap a corporation above.' : 'No corporations to buy yet.'}</div>`;
    h += `<button class="acqbtn" id="endturn">${st.cart.length ? `Buy for ${money(total)} and end turn` : 'End turn'}</button>`;
    if (A.canEnd(pub)) h += `<button class="acqbtn end${st.endArm ? ' armed' : ''}" id="endgame">${st.endArm ? 'Tap again to end the game' : st.cart.length ? 'Buy and end the game' : 'End the game'}</button>`;
    h += (st.draft || st.cart.length) ? `<button class="redo" id="redo">Start turn over</button>` : '';
  } else {
    h += hand.length ? handHTML(false) : '';
    h += `<div class="pdesc muted">${statusLine()}</div>`;
    if (canTakeBack()) h += `<button class="redo" id="takeback">Take back my turn</button><div class="pdesc muted small">You can take it back until ${esc(seatName(waiting()))} decides.</div>`;
  }
  el.innerHTML = h;
  // A merger decision scrolls into view when it comes up (once, not on every tap).
  if (needLock() || (act && ['dispose', 'survivor', 'defunct'].includes(ph))) {
    const key = `${pub.seq}-${ph}-${waiting()}`;
    if (st.scrolledFor !== key) {
      st.scrolledFor = key;
      requestAnimationFrame(() => document.getElementById('myact')?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' }));
    }
  }
  // Your area stays pinned to the bottom while it is short; a tall decision scrolls with the page so the board stays reachable.
  const mine = document.getElementById('mine');
  if (mine) mine.classList.toggle('stick', mine.offsetHeight < innerHeight * 0.48);
  el.querySelectorAll('.htile:not([disabled])').forEach((b) => (b.onclick = () => tapTile(+b.dataset.t)));
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  on('pass', () => local({ t: 'pass' }));
  el.querySelectorAll('[data-found]').forEach((b) => (b.onclick = () => local({ t: 'found', corp: b.dataset.found })));
  el.querySelectorAll('[data-survivor]').forEach((b) => (b.onclick = () => local({ t: 'survivor', corp: b.dataset.survivor })));
  el.querySelectorAll('[data-defunct]').forEach((b) => (b.onclick = () => local({ t: 'defunct', corp: b.dataset.defunct })));
  el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { st.disp[b.dataset.d] += (b.dataset.d === 'trade' ? 2 : 1) * +b.dataset.v; renderMine(); }));
  on('dispose', () => { const d = { t: 'dispose', sell: st.disp.sell, trade: st.disp.trade }; st.disp = { sell: 0, trade: 0 }; local(d); });
  el.querySelectorAll('[data-un]').forEach((b) => (b.onclick = () => { st.cart.splice(+b.dataset.un, 1); renderSeats(); renderMarket(); renderMine(); }));
  on('endturn', () => commit([{ t: 'buy', corps: st.cart }]));
  // Ending the game takes two taps: the first turns the button into a confirm.
  on('endgame', () => {
    if (st.endArm) { st.endArm = false; clearTimeout(st.endT); commit([{ t: 'buy', corps: st.cart, end: true }]); return; }
    st.endArm = true; renderMine();
    clearTimeout(st.endT); st.endT = setTimeout(() => { if (st && st.endArm) { st.endArm = false; renderMine(); } }, 5000);
  });
  on('lock', () => commit([]));
  on('redo', startOver);
  on('takeback', takeBack);
}

// A tap anywhere but a tile lets go of a picked tile, so all of them hover again.
document.addEventListener('click', (ev) => {
  if (!st || st.sel == null || ev.target.closest('[data-gt], .htile[data-t]')) return;
  st.sel = null;
  renderBoard(); renderMine();
});

// First tap shows where a tile goes; a second tap on the same tile places it.
function tapTile(t) {
  if (!myMove() || cur().phase !== 'place') return;
  if (st.sel === t && A.playable(cur(), t)) { st.sel = null; local({ t: 'place', tile: t }); return; }
  st.sel = t;
  renderBoard(); renderMine();
}

// Play a move on your own screen only.
async function local(cmd) {
  if (!myMove() && cmd.t !== 'dispose') return;
  if (!st.draft) {
    const hands = [];
    for (const s of mySeats(st.pub)) hands[s] = [...(st.hands[s] || [])];
    st.draft = { game: { pub: clone(st.pub), hands, bag: [] }, cmds: [] };
  }
  const g = st.draft.game, before = g.pub.log.length;
  try { A.act(g, A.waitingOn(g.pub), cmd); } catch (e) { C.toast(e.message); return; }
  st.draft.cmds.push(cmd);
  st.busy = true; renderMine();
  for (const e of g.pub.log.slice(before)) { await animate(e, true); if (!st || st.dead) return; }
  st.busy = false;
  renderAll();
}

function startOver() {
  if (!st || st.busy) return;
  st.draft = null; st.cart = []; st.sel = null; st.disp = { sell: 0, trade: 0 };
  st.model = A.modelAt(st.pub, st.pub.seq);
  renderAll();
}

// A sent merger can be taken back until one of the other shareholders moves.
const canTakeBack = () => st && !st.busy && !st.sending && st.pub.undoBy != null && mySeats(st.pub).includes(st.pub.undoBy)
  && st.shown === st.pub.seq && !mySeats(st.pub).includes(waiting());
async function takeBack() {
  if (!canTakeBack()) return;
  st.sending = true; renderMine();
  try {
    await call('takeback', { gameId: st.id });
    const { data } = await C.sb.from('acq_games').select('*').eq('id', st.id).single();
    st.sending = false;
    if (data) await rewound(data, true);
  } catch (e) {
    st.sending = false;
    C.toast(e.message);
    renderMine();
  }
}
// The table went back to an earlier point: start again from there, with nothing left over on this screen.
async function rewound(row, mine = false) {
  if (!st) return;
  const who = seatName(row.pub.turn);
  st.pub = row.pub; st.row = row;
  st.draft = null; st.cart = []; st.sel = null; st.disp = { sell: 0, trade: 0 }; st.endArm = false;
  st.shown = st.pub.seq;
  st.model = A.modelAt(st.pub, st.shown);
  await loadHands();
  if (!st) return;
  st.busy = false;
  finish();
  if (!mine) C.toast(`${who} took back their merger.`);
}

// Send the turn: everything played on your screen, plus the final purchase.
async function commit(extra) {
  if (!st || st.sending) return;
  const cmds = [...(st.draft ? st.draft.cmds : []), ...extra];
  if (!cmds.length) return;
  // How much of the turn you already watched: count your screen's own events, leaving out tiles set
  // aside (the server also sets aside other players' dead tiles, which your screen never knew about).
  const startSeq = st.pub.seq;
  const watched = st.draft ? st.draft.game.pub.log.filter((e) => e.n > startSeq && !e.swap).length : 0;
  st.sending = true; renderMine();
  try {
    await call('act', { gameId: st.id, cmds });
    const { data } = await C.sb.from('acq_games').select('*').eq('id', st.id).single();
    await loadHands();
    st.sending = false;
    if (!st) return;
    st.draft = null; st.cart = []; st.sel = null;
    if (data) { st.pub = data.pub; st.row = data; }
    // You already watched your own moves; only what follows them plays (your buys, the draw, the next turn).
    let shown = startSeq, k = watched;
    for (const e of st.pub.log) { if (e.n <= startSeq) continue; if (!k) break; shown = e.n; if (!e.swap) k--; }
    st.shown = Math.min(shown, st.pub.seq);
    st.model = A.modelAt(st.pub, st.shown);
    play();
  } catch (e) {
    st.sending = false;
    C.toast(e.message);
    renderMine();
  }
}

// ================================================================ animations
// Each event in the game log plays in turn: other players' turns as they arrive, and missed turns
// when you come back. Your own moves play as you make them.
async function play() {
  if (!st || st.busy || st.draft) return;
  if (st.shown >= st.pub.seq) { finish(); return; }
  st.busy = true; st.skip = false;
  const id = st.id;
  const pending = st.pub.log.filter((e) => e.n > st.shown);
  const important = pending.filter((e) => !['draw', 'turn'].includes(e.t)).length;
  st.catching = important > 3 ? important : 0;
  renderMine();
  while (st && st.id === id && !st.dead && st.shown < st.pub.seq) {
    const e = st.pub.log[st.shown];
    if (!e || e.n !== st.shown + 1) { st.model = A.modelAt(st.pub, st.pub.seq); st.shown = st.pub.seq; break; }
    if (st.skip || reduce()) { A.applyEvent(st.model, e); st.shown = e.n; continue; }
    await animate(e, false);
    if (!st || st.dead) return;
    st.shown = e.n;
    if (st.catching) { st.catching = st.pub.log.filter((x) => x.n > st.shown && !['draw', 'turn'].includes(x.t)).length; renderMine(); }
  }
  if (!st || st.id !== id) return;
  st.busy = false; st.catching = 0;
  finish();
  if (st.shown < st.pub.seq) play();
}

function finish() {
  if (!st) return;
  try { localStorage.setItem('acq-seen-' + st.id, String(st.shown)); } catch {}
  renderAll();
}

const svgEl = () => document.querySelector('#acqboard svg');
const tileEl = (t) => svgEl()?.querySelector(`.tile[data-t="${t}"]`);
function anim(el, frames, o) { if (!el) return Promise.resolve(); return el.animate(frames, { fill: 'none', ...o }).finished.catch(() => {}); }

async function animate(e, own) {
  const k = own ? 0.75 : 1;
  const m = st.model;
  const name = (s) => esc(seatName(s));
  const cname = (c) => `<b style="color:${A.CORP[c].dark}">${corpName(c)}</b>`;
  const pileSel = (s, c) => (document.querySelector(`[data-pile="${s}-${c}"]`) ? `[data-pile="${s}-${c}"]` : `[data-seat="${s}"]`);
  switch (e.t) {
    case 'start': {
      setCap('Each player draws a tile. The one nearest 1A goes first.', 'big');
      renderBoard({ ghost: null });
      for (const d of e.draws) {
        A.applyEvent(m, { t: 'place', tile: d.tile });
        renderBoard({ ghost: null });
        setCap(`${name(d.seat)} drew ${A.tileName(d.tile)}.`);
        await dropTile(d.tile);
        await sleep(400 * k);
      }
      A.applyEvent(m, e);
      renderSeats({ '[data-cash]': 'pulse' });
      setCap(`Everyone starts with ${money(e.money)}. ${name(e.first)} drew closest to 1A and goes first.`, 'big');
      await sleep(1800 * k);
      return;
    }
    case 'place': {
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      setCap(`${name(e.seat)} placed ${A.tileName(e.tile)}.`);
      await dropTile(e.tile);
      await sleep(300 * k);
      return;
    }
    case 'pass': setCap(`${name(e.seat)} has no tile that can be played.`); await sleep(1000 * k); return;
    case 'found': {
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      setCap(`${name(e.seat)} founded ${cname(e.corp)}${e.stock ? ' and gets a free share' : ` and gets ${money(e.cash)}, since no shares were left`}.`, 'big');
      const tw = svgEl()?.querySelector(`.twr[data-corp="${e.corp}"]`);
      if (tw) tw.style.opacity = 0;
      await ripple(e.tiles, e.hq, 90 * k);
      if (tw) tw.style.opacity = '';
      await anim(tw, [{ transform: 'translateY(-70px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.62 }, { transform: 'scale(1.08, .9)', offset: 0.75 }, { transform: 'scale(.97, 1.04)', offset: 0.88 }, { transform: 'none' }], { duration: 650 * k, easing: 'cubic-bezier(.45,0,.55,1)' });
      if (e.stock) { renderMarket(); await flyShare(e.corp, `[data-mkt="${e.corp}"]`, pileSel(e.seat, e.corp), 600 * k); }
      renderSeats({ [`[data-pile="${e.seat}-${e.corp}"]`]: 'pulse' }); renderMarket({ [`[data-mkt="${e.corp}"]`]: 'pulse' });
      if (e.cash) floatMoney(e.seat, e.cash);
      await sleep(500 * k);
      return;
    }
    case 'grow': {
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      renderMarket({ [`[data-mkt="${e.corp}"]`]: 'pulse' });
      renderSeats();
      if (e.tiles.length) await ripple(e.tiles, e.tiles[0], 70 * k);
      setCap(`${cname(e.corp)} grows to ${A.chainSize(m.board, e.corp)} tiles.`);
      await sleep(450 * k);
      return;
    }
    case 'merge': {
      setCap(`<b>Merger!</b> ${cname(e.survivor)} acquires ${e.defuncts.map((d) => `${cname(d.corp)} (${d.size} tiles)`).join(' and ')}.`, 'big merge');
      await mergeCard(e, 2000 * k);
      return;
    }
    case 'bonus': {
      A.applyEvent(m, e);
      const role = { first: 'majority', second: 'minority', both: 'majority and minority', tiedfirst: 'tied for majority', tiedsecond: 'tied for minority' };
      setCap(e.pays.length ? `${cname(e.corp)} bonuses: ${e.pays.map((p) => `${name(p.seat)} ${money(p.amt)} (${role[p.role]})`).join(', ')}.` : `Nobody held ${cname(e.corp)} shares, so no bonuses.`, 'big');
      renderSeats();
      e.pays.forEach((p, i) => setTimeout(() => floatMoney(p.seat, p.amt), i * 260));
      await sleep((1400 + e.pays.length * 300) * k);
      return;
    }
    case 'absorb': {
      await anim(svgEl()?.querySelector(`.twr[data-corp="${e.from}"]`), [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-40px)', opacity: 0 }], { duration: 600 * k, easing: 'ease-in', fill: 'forwards' });
      A.applyEvent(m, e);
      renderBoard({ ghost: null });
      setCap(`${cname(e.from)} tiles become part of ${cname(e.corp)}.`);
      await ripple(e.tiles, e.tiles[0], 55 * k);
      renderMarket(); renderSeats();
      await sleep(300 * k);
      return;
    }
    case 'dispose': {
      A.applyEvent(m, e);
      const bits = [];
      if (e.sell) bits.push(`sold ${e.sell} for ${money(e.sell * e.price)}`);
      if (e.trade) bits.push(`traded ${e.trade} for ${e.trade / 2} ${corpName(e.survivor)}`);
      if (e.keep) bits.push(`kept ${e.keep}`);
      setCap(`${name(e.seat)} ${bits.join(', ') || 'kept their shares'}.`);
      renderSeats(); renderMarket();
      if (e.trade) await flyShare(e.survivor, `[data-mkt="${e.survivor}"]`, pileSel(e.seat, e.survivor), 600 * k);
      if (e.sell) floatMoney(e.seat, e.sell * e.price);
      renderSeats({ [`[data-pile="${e.seat}-${e.survivor}"]`]: 'pulse' });
      await sleep(900 * k);
      return;
    }
    case 'buy': {
      setCap(`${name(e.seat)} bought ${countList(e.buys.map((b) => b.corp))} for ${money(e.total)}.`);
      for (const b of e.buys) {
        const to = pileSel(e.seat, b.corp);
        A.applyEvent(m, { t: 'buy', seat: e.seat, buys: [b] });
        renderMarket();
        await flyShare(b.corp, `[data-mkt="${b.corp}"]`, to, 500 * k);
        renderSeats({ [`[data-pile="${e.seat}-${b.corp}"]`]: 'pulse' });
      }
      floatMoney(e.seat, -e.total);
      await sleep(500 * k);
      return;
    }
    case 'draw': {
      A.applyEvent(m, e);
      return; // dead tiles are set aside without a word: nobody ever sees one
    }
    case 'turn': {
      renderSeats();
      setCap(`${name(e.seat)}'s turn.`);
      await sleep(350 * k);
      return;
    }
    case 'endcall': {
      setCap(e.seat == null ? 'No one can play another tile. The game ends.' : `${name(e.seat)} ends the game!`, 'big merge');
      await sleep(1600);
      return;
    }
    case 'final': {
      setCap('Final bonuses are paid for every corporation on the board.', 'big');
      for (const b of e.bonuses) {
        A.applyEvent(m, { t: 'bonus', pays: b.pays });
        renderSeats(); renderMarket({ [`[data-mkt="${b.corp}"]`]: 'pulse' });
        b.pays.forEach((p) => floatMoney(p.seat, p.amt));
        await sleep(950);
      }
      setCap('Everyone sells their shares back to the bank.', 'big');
      for (const s of e.sales) { m.money[s.seat] += s.n * s.price; m.stock[s.seat][s.corp] -= s.n; m.bank[s.corp] += s.n; }
      renderSeats({ '[data-cash]': 'pulse' }); renderMarket();
      await sleep(1500);
      return;
    }
  }
  A.applyEvent(m, e);
}

function countList(list) {
  const n = {};
  list.forEach((c) => (n[c] = (n[c] || 0) + 1));
  return Object.entries(n).map(([c, k]) => `${k} ${corpName(c)}`).join(', ');
}

async function dropTile(t) {
  await anim(tileEl(t), [{ transform: 'translateY(-30px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.75 }, { transform: 'translateY(-2px)', offset: 0.88 }, { transform: 'translateY(0)' }], { duration: 480, easing: 'cubic-bezier(.4,0,.6,1)' });
}

// Tiles flash into their new colour one after another, outward from where it started.
async function ripple(tiles, from, step) {
  const r0 = A.tileRow(from), c0 = A.tileCol(from);
  const d = (t) => Math.abs(A.tileRow(t) - r0) + Math.abs(A.tileCol(t) - c0);
  const max = Math.max(0, ...tiles.map(d));
  tiles.forEach((t) => {
    const el = tileEl(t);
    if (el) el.animate([{ transform: 'translateY(0)', filter: 'brightness(1.6)' }, { transform: 'translateY(-3px)', filter: 'brightness(1.25)', offset: 0.4 }, { transform: 'translateY(0)', filter: 'none' }], { duration: 420, delay: d(t) * step, easing: 'ease-out' });
  });
  await sleep(max * step + 420);
}

// A share card flies from the market to a player's pile.
async function flyShare(corp, fromSel, toSel, ms) {
  const a = document.querySelector(fromSel), b = document.querySelector(toSel);
  if (!a || !b) return;
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
  const c = A.CORP[corp];
  const card = document.createElement('div');
  card.className = 'acqfly';
  card.style.cssText = `left:${ra.left + ra.width / 2 - 13}px;top:${ra.top + ra.height / 2 - 18}px;--c:${c.color};--d:${c.dark}`;
  card.innerHTML = certHTML(corp, 'mini');
  document.body.appendChild(card);
  const dx = rb.left + rb.width / 2 - (ra.left + ra.width / 2), dy = rb.top + rb.height / 2 - (ra.top + ra.height / 2);
  await card.animate([
    { transform: 'translate(0,0) scale(.6) rotate(-10deg)', opacity: 0 },
    { transform: `translate(${dx / 2}px, ${dy / 2 - 30}px) scale(1.15) rotate(6deg)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(.8) rotate(0)`, opacity: 0.9 },
  ], { duration: ms, easing: 'cubic-bezier(.4,0,.3,1)' }).finished.catch(() => {});
  card.remove();
}

// +$5,000 rises from a player's cash pile.
function floatMoney(seat, amt) {
  const cell = document.querySelector(`[data-cash="${seat}"]`);
  if (!cell) return;
  cell.classList.remove('pulse'); void cell.offsetWidth; cell.classList.add('pulse');
  const r = cell.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'acqfly money' + (amt < 0 ? ' neg' : '');
  f.textContent = (amt < 0 ? '-' : '+') + money(Math.abs(amt));
  f.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top}px`;
  document.body.appendChild(f);
  f.animate([{ transform: 'translate(-50%,0)', opacity: 0 }, { transform: 'translate(-50%,-14px)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-40px)', opacity: 0 }], { duration: 1600, easing: 'ease-out' }).finished.then(() => f.remove(), () => f.remove());
}

// The merger announcement: the survivor stands, the acquired ones bow out.
async function mergeCard(e, ms) {
  const board = document.getElementById('acqboard');
  if (!board) return sleep(ms);
  const o = document.createElement('div');
  o.className = 'mergecard';
  o.innerHTML = `<div class="mc"><div class="mct">Merger</div><div class="mcrow">
    <div class="mcs win">${towerIcon(e.survivor, 80)}<b>${corpName(e.survivor)}</b><small>survives</small></div>
    ${e.defuncts.map((d) => `<div class="mcs lose">${towerIcon(d.corp, 60)}<b>${corpName(d.corp)}</b><small>${d.size} tiles, acquired</small></div>`).join('')}</div></div>`;
  board.appendChild(o);
  await anim(o.firstChild, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  o.querySelectorAll('.lose .tower').forEach((t) => t.animate([{ transform: 'none' }, { transform: 'translateY(6px) scale(.9)', opacity: 0.45 }], { duration: 700, delay: 600, fill: 'forwards' }));
  await sleep(ms - 700);
  await anim(o, [{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' });
  o.remove();
}

function resultsHTML() {
  const r = st.pub.result;
  const fin = st.pub.log.find((x) => x.t === 'final');
  return `<div class="results"><div class="ptitle">Final standings</div>${r.standings.map((s, i) => `<div class="rrow${r.winners.includes(s.seat) ? ' win' : ''}"><span class="rk">${i + 1}</span><b>${esc(seatName(s.seat))}</b><span>${money(s.money)}</span></div>`).join('')}
    ${fin && fin.bonuses.length ? `<div class="sub">Final bonuses</div><div class="pdesc">${fin.bonuses.map((b) => `${corpName(b.corp)} (${b.size}): ${b.pays.map((p) => `${esc(seatName(p.seat))} ${money(p.amt)}`).join(', ') || 'no holders'}`).join('<br>')}</div>` : ''}
    <a class="acqbtn" href="#acquire">Back to the lobby</a></div>`;
}

// The information card, as printed: prices and bonuses by corporation and size.
function infoCard() {
  const rows = [];
  for (let p = 2; p <= 12; p++) {
    const sizeFor = (tier) => { const b = p - 2 - tier; return b < 0 || b > 8 ? '-' : ['2', '3', '4', '5', '6-10', '11-20', '21-30', '31-40', '41+'][b]; };
    rows.push(`<tr><td>${sizeFor(0)}</td><td>${sizeFor(1)}</td><td>${sizeFor(2)}</td><td class="pr">${(p * 100).toLocaleString('en-US')}</td><td>${(p * 1000).toLocaleString('en-US')}</td><td>${(p * 500).toLocaleString('en-US')}</td></tr>`);
  }
  const grp = (tier) => A.CORPS.filter((c) => c.tier === tier).map((c) => `<span class="tag" style="--c:${c.color}">${c.name}</span>`).join('');
  C.openSheet(`<div class="acqinfo"><h3>Information card</h3><table><thead><tr><th>${grp(0)}</th><th>${grp(1)}</th><th>${grp(2)}</th><th>Price per share</th><th>Majority</th><th>Minority</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p class="muted small">Tiles in the corporation on the board. A corporation of 11 or more tiles is safe. Classic Mode: the majority and minority bonuses go to the top two stockholders.</p>
    <button class="acqbtn" id="infoclose">Close</button></div>`, (sh) => { sh.querySelector('#infoclose').onclick = C.closeSheet; });
}

// ================================================================ the lobby skyline
// All seven tower pieces in one scene with one camera, so their heights compare truly.
// They stand smallest to tallest, like a growing company, each with lit windows, at night.
const WIN = { // window bands on each piece: [x0, x1, y0, y1, z0, z1, rows, cols]
  sackson: [[2.2, 7.8, 2.4, 7.6, 0.6, 3.0, 1, 2]],
  zeta: [],
  hydra: [], // the twist has no flat face to put windows on
  fusion: [[1.6, 8.4, 1.6, 8.4, 0.9, 8.6, 2, 3]],
  america: [[1.6, 8.4, 1.8, 8.2, 0.8, 6.4, 2, 4]],
  quantum: [[1.8, 8.2, 1.8, 8.2, 0.8, 9.4, 4, 3], [2.8, 7.2, 2.8, 7.2, 10.6, 15.4, 3, 2], [3.7, 6.3, 3.7, 6.3, 16.6, 19.4, 2, 1]],
  phoenix: [], // curved glass
};
function windowsSVG(cam, corp, X, Y) {
  // Only the face toward you gets windows: tall, narrow art deco slits catching the sunrise.
  let s = '';
  for (const [x0, x1, y0, , z0, z1, , cols] of WIN[corp]) {
    const yy = Y + y0 - 0.05;
    for (let c = 0; c < cols; c++) {
      const u0 = x0 + ((c + 0.34) / cols) * (x1 - x0), u1 = x0 + ((c + 0.66) / cols) * (x1 - x0);
      s += `<path d="${path(cam, [[X + u0, yy, z0], [X + u1, yy, z0], [X + u1, yy, z1], [X + u0, yy, z1]])}" class="slit"/>`;
    }
  }
  return s;
}
function heroSkyline() {
  const order = ['zeta', 'sackson', 'hydra', 'america', 'fusion', 'quantum', 'phoenix'];
  const gap = 12.5, x0 = -((order.length - 1) * gap) / 2 - 5;
  const cam = camera([24, -92, 16], [8, 6, 12], 1000);
  const spots = order.map((c, i) => ({ c, X: x0 + i * gap, Y: (i % 2) * 3 }));
  const pts = [];
  for (const s of spots) for (const z of [0, 28]) for (const [dx, dy] of [[0, 0], [10, 0], [0, 10], [10, 10]]) pts.push(cam.P([s.X + dx, s.Y + dy, z]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const vb = { x: Math.min(...xs) - 8, y: Math.min(...ys) - 10, w: Math.max(...xs) - Math.min(...xs) + 16, h: Math.max(...ys) - Math.min(...ys) + 14 };
  let towers = '';
  [...spots].sort((a, b) => b.Y - a.Y || Math.abs(b.X + 5) - Math.abs(a.X + 5)).forEach((s) => {
    const i = order.indexOf(s.c);
    towers += `<g class="htw" style="--i:${i}">${solid(cam, box(s.X + 0.3, s.X + 9.7, s.Y + 0.3, s.Y + 9.7, -1.4, 0), A.CORP[s.c].color)}${towerSVG(cam, s.c, s.X, s.Y, 0, 0.5)}${windowsSVG(cam, s.c, s.X, s.Y)}</g>`;
  });
  const ground = path(cam, [[x0 - 40, -20, 0], [x0 + order.length * gap + 40, -20, 0], [x0 + order.length * gap + 40, 70, 0], [x0 - 40, 70, 0]]);
  return `<svg class="hsky" viewBox="${fmt(vb.x)} ${fmt(vb.y)} ${fmt(vb.w)} ${fmt(vb.h)}" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
    <path d="${ground}" fill="url(#plazag)"/>
    <defs><linearGradient id="plazag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d98a5a" stop-opacity=".0"/><stop offset=".3" stop-color="#6b4a7a"/><stop offset="1" stop-color="#2c1d4a"/></linearGradient></defs>
    ${towers}</svg>`;
}
// The far city behind the pieces: hazy art deco silhouettes in two layers, and an elevated railway.
function farCity() {
  const layer = (seed, n, hMin, hMax, col, op) => {
    let s = '', x = 0, k = seed;
    const rnd = () => { k = (k * 9301 + 49297) % 233280; return k / 233280; };
    while (x < 400) {
      const w = 10 + rnd() * 18, h = hMin + rnd() * (hMax - hMin), top = 120 - h;
      const spire = rnd() < 0.35, step = rnd() < 0.5;
      s += `<path d="M${x.toFixed(1)} 120 V${(top + (step ? 10 : 0)).toFixed(1)}${step ? ` H${(x + w * 0.2).toFixed(1)} V${top.toFixed(1)} H${(x + w * 0.8).toFixed(1)} V${(top + 10).toFixed(1)}` : ''} H${(x + w).toFixed(1)} V120 Z${spire ? ` M${(x + w / 2 - 1.2).toFixed(1)} ${top.toFixed(1)} L${(x + w / 2).toFixed(1)} ${(top - 12 - rnd() * 10).toFixed(1)} L${(x + w / 2 + 1.2).toFixed(1)} ${top.toFixed(1)} Z` : ''}" fill="${col}" opacity="${op}"/>`;
      x += w + rnd() * 6;
    }
    return s;
  };
  return `<svg class="farcity" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
    ${layer(7, 0, 40, 95, '#9a63c4', 0.5)}
    ${layer(23, 0, 22, 62, '#5b2f8f', 0.6)}
    <path d="M-10 92 C90 70 210 104 410 76" fill="none" stroke="#fff1cf" stroke-width="2.2" opacity=".7"/>
    <path d="M-10 96 C90 74 210 108 410 80" fill="none" stroke="#7c5c86" stroke-width="1.4" opacity=".6"/>
    <rect x="0" y="0" width="400" height="120" fill="url(#hazeg)"/>
    <defs><linearGradient id="hazeg" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#f0a0b8" stop-opacity="0"/><stop offset="1" stop-color="#f3a98a" stop-opacity=".5"/></linearGradient></defs>
  </svg>`;
}

// ================================================================ lobby
function miniBoard(pub, w = 72) {
  const cs = w / 12;
  let s = `<svg class="mini" viewBox="0 0 ${w} ${cs * 9}" width="${w}" height="${cs * 9}"><rect width="${w}" height="${cs * 9}" rx="2" fill="#e9e3f1"/>`;
  if (pub) pub.board.forEach((x, t) => { if (x != null) s += `<rect x="${A.tileCol(t) * cs + 0.4}" y="${A.tileRow(t) * cs + 0.4}" width="${cs - 0.8}" height="${cs - 0.8}" rx=".8" fill="${x ? A.CORP[x].color : '#b9ad92'}"/>`; });
  return s + '</svg>';
}

export async function acqLobby(ctx) {
  C = ctx;
  document.body.classList.add('inacq');
  const me = C.player.id;
  const [{ data: games }, { data: players }] = await Promise.all([
    C.sb.from('acq_games').select('id, host, status, test, invites, seats, pub, waiting_pid, updated_at').contains('pids', [me]).neq('status', 'cancelled').order('updated_at', { ascending: false }).limit(40),
    C.sb.from('players').select('id, name').order('name'),
  ]);
  if (!document.body.classList.contains('inacq') || location.hash !== '#acquire') return;
  const all = games || [];
  const invites = all.filter((g) => g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'));
  const pending = all.filter((g) => g.status === 'waiting' && g.host === me);
  const active = all.filter((g) => g.status === 'active');
  const yourMove = active.filter((g) => g.waiting_pid === me);
  const others = active.filter((g) => g.waiting_pid !== me);
  const over = all.filter((g) => g.status === 'over').slice(0, 8);
  const friends = (players || []).filter((p) => p.id !== me);
  const openNew = !invites.length && !active.length && !pending.length;
  const pick = new Set();
  const names = (g) => (g.seats || g.invites).map((s) => (s.pid === me && !g.test ? 'You' : s.name));
  const gameCard = (g, label) => {
    const pub = g.pub;
    return `<a class="gcard" href="#acq/${g.id}">${miniBoard(pub)}<div class="gi"><b>${esc(names(g).join(', '))}</b><small>${label}</small></div>${g.waiting_pid === me && g.status === 'active' ? '<span class="go">Go</span>' : ''}${g.test ? `<button class="gdel" data-delg="${g.id}" aria-label="Delete this test table">Delete</button>` : ''}</a>`;
  };
  const waitWho = (g) => { const w = A.waitingOn(g.pub); return w == null ? '' : g.test ? `${g.pub.seats[w].name} to move` : `Waiting on ${g.pub.seats[w].name}`; };
  const clouds = [[6, 18, 150, .55], [52, 6, 190, .5], [30, 38, 220, .45], [78, 30, 170, .5]].map(([l, t, w, o], i) => `<i style="left:${l}%;top:${t}%;width:${w}px;--o:${o};--d:${i * 2}s"></i>`).join('');
  C.$app.innerHTML = `<div class="acqlobby">
    <div class="ahero"><a class="back" href="#" aria-label="Back to the shelf"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 2.5 L4 21.5 M19 2.5 L20 21.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.6 8 H19.4 M4.3 14 H19.7 M4 20 H20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="3.6" width="2.2" height="4" rx=".4" fill="currentColor"/><rect x="10" y="4.4" width="2" height="3.2" rx=".4" fill="currentColor" opacity=".7"/><rect x="13" y="10" width="2.2" height="3.6" rx=".4" fill="currentColor"/><circle cx="8" cy="18.2" r="1.5" fill="currentColor"/></svg></a>
      <div class="sun"></div><div class="clouds">${clouds}</div><div class="far">${farCity()}</div><div class="skyline">${heroSkyline()}</div><h1>ACQUIRE<small>CLASSIC</small></h1></div>
    <div class="abody">
    ${invites.map((g) => `<div class="ainv"><div><b>${esc(g.invites.find((i) => i.status === 'host')?.name || 'Someone')}</b> invited you to play${g.invites.length > 2 ? ` with ${esc(g.invites.filter((i) => i.pid !== me && i.status !== 'host').map((i) => i.name).join(', '))}` : ''}.</div><div class="row"><button class="acqbtn" data-yes="${g.id}">Accept</button><button class="acqbtn ghost" data-no="${g.id}">Not now</button></div></div>`).join('')}
    ${yourMove.length ? `<h2>Your move</h2>${yourMove.map((g) => gameCard(g, g.test ? `${waitWho(g)} · test table` : 'Your move')).join('')}` : ''}
    ${others.length ? `<h2>In play</h2>${others.map((g) => gameCard(g, waitWho(g))).join('')}` : ''}
    ${pending.map((g) => { const yes = g.invites.filter((i) => i.status === 'accepted'); const wait = g.invites.filter((i) => i.status === 'invited'); return `<div class="apend"><b>Your table</b><small>${yes.length ? `In: ${esc(yes.map((i) => i.name).join(', '))}. ` : ''}${wait.length ? `Waiting on ${esc(wait.map((i) => i.name).join(', '))}.` : ''}${g.invites.some((i) => i.status === 'declined') ? ` Passed: ${esc(g.invites.filter((i) => i.status === 'declined').map((i) => i.name).join(', '))}.` : ''}</small><div class="row">${yes.length ? `<button class="acqbtn" data-start="${g.id}">Start with ${yes.length + 1} players</button>` : ''}<button class="acqbtn ghost" data-cancel="${g.id}">Call it off</button></div></div>`; }).join('')}
    <button class="foldhead acqfold" id="newgame" aria-expanded="${openNew}" aria-controls="newbody"><span>New game</span><span class="fold-ic" aria-hidden="true"></span></button>
    <div class="foldbody${openNew ? ' open' : ''}" id="newbody"><div class="foldin"><div class="anew"><div class="sub">Invite up to five friends</div><div class="fchips">${friends.map((p) => `<button class="fchip" data-f="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      <button class="acqbtn" id="invite" disabled>Send invites</button>
      <div class="testrow"><div><b>Test table</b><small>Play every seat yourself</small></div><div class="step"><button id="tminus">-</button><span id="tn">3</span><button id="tplus">+</button></div><button class="acqbtn ghost" id="test">Start</button></div></div></div></div>
    ${over.length ? `<h2>Finished</h2>${over.map((g) => gameCard(g, `${g.pub.result.winners.map((s) => g.pub.seats[s].name).join(' and ')} won with ${money(g.pub.result.standings[0].money)}`)).join('')}` : ''}
    </div></div>`;
  window.scrollTo(0, 0);
  // New game folds away behind its heading; it starts open only when there is nothing else here.
  const ng = document.getElementById('newgame'), nbody = document.getElementById('newbody');
  ng.onclick = () => {
    const open = !nbody.classList.contains('open');
    nbody.classList.toggle('open', open);
    ng.setAttribute('aria-expanded', open);
    if (open) setTimeout(() => ng.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' }), 60);
  };
  const inv = document.getElementById('invite');
  document.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.f;
    if (pick.has(id)) pick.delete(id); else if (pick.size < 5) pick.add(id);
    b.classList.toggle('on', pick.has(id));
    inv.disabled = !pick.size;
    inv.textContent = pick.size ? `Send ${pick.size} invite${pick.size > 1 ? 's' : ''}` : 'Send invites';
  }));
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { C.toast(e.message); btn.disabled = false; } };
  inv.onclick = () => busy(inv, async () => { await call('create', { invite: [...pick] }); C.toast('Invites sent.'); acqLobby(C); });
  let tn = 3;
  const tl = document.getElementById('tn');
  document.getElementById('tminus').onclick = () => { tn = Math.max(2, tn - 1); tl.textContent = tn; };
  document.getElementById('tplus').onclick = () => { tn = Math.min(6, tn + 1); tl.textContent = tn; };
  const tb = document.getElementById('test');
  tb.onclick = () => busy(tb, async () => { const r = await call('create', { test: tn }); location.hash = '#acq/' + r.game.id; });
  document.querySelectorAll('[data-yes]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('answer', { gameId: b.dataset.yes, accept: true }); if (r.game.status === 'active') location.hash = '#acq/' + r.game.id; else { C.toast('You are in. The game starts when everyone has answered.'); acqLobby(C); } })));
  document.querySelectorAll('[data-no]').forEach((b) => (b.onclick = () => busy(b, async () => { await call('answer', { gameId: b.dataset.no, accept: false }); acqLobby(C); })));
  document.querySelectorAll('[data-start]').forEach((b) => (b.onclick = () => busy(b, async () => { const r = await call('start', { gameId: b.dataset.start }); location.hash = '#acq/' + r.game.id; })));
  // Test tables can be deleted straight from the lobby.
  document.querySelectorAll('[data-delg]').forEach((b) => (b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); C.confirmSheet('Delete this test table for good?', 'Delete', async () => { try { await call('delete', { gameId: b.dataset.delg }); acqLobby(C); } catch (e) { C.toast(e.message); } }); }));
  document.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => C.confirmSheet('Call off this table? The invites are withdrawn.', 'Call it off', async () => { try { await call('delete', { gameId: b.dataset.cancel }); acqLobby(C); } catch (e) { C.toast(e.message); } })));
  // Refresh when an invite arrives or a game changes.
  if (!lobbyCh) lobbyCh = C.sb.channel('acq-lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'acq_games' }, (p) => {
    const g = p.new || {};
    if (location.hash === '#acquire' && (g.pids || []).includes(me)) { clearTimeout(acqLobby._t); acqLobby._t = setTimeout(() => acqLobby(C), 400); }
  }).subscribe();
}

// For the shelf: how many Acquire games want something from you.
export async function acqBadge(sb, me) {
  const { data } = await sb.from('acq_games').select('status, invites, waiting_pid').contains('pids', [me]).in('status', ['waiting', 'active']);
  return (data || []).filter((g) => (g.status === 'active' && g.waiting_pid === me) || (g.status === 'waiting' && g.invites.some((i) => i.pid === me && i.status === 'invited'))).length;
}
