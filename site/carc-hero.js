// The Carcassonne landing scene, painted in SVG after a lane inside the old city: honey limestone walls
// running in from both sides, a cobbled lane dipping under a stone arch, a round tower with a tall
// slate cone, square crenellated towers, oleander in blossom spilling over a wall, and ivy.

function rng(seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const f = (n) => +n.toFixed(1);
const PZ = (a) => a.map((p, i) => (i ? 'L' : 'M') + f(p[0]) + ',' + f(p[1])).join('') + 'Z';
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const STONES = ['#d9b982', '#cfa96f', '#e4c793', '#c49d66', '#dcc08c', '#bf9a65', '#e8d1a2', '#d2ae76'];

// Courses of stones on a wall face given by its four corners (top left, top right, bottom right, bottom
// left), so the stones follow the face's perspective. Each stone is a little irregular, set into darker mortar,
// lit along its top edge and shaded along its bottom, with the odd weathered, chipped or mossy one. The whole
// face is then roughened by a displacement filter so no edge is ruler straight.
const STONE_T = [[212, 181, 128], [204, 168, 112], [222, 194, 146], [194, 156, 102], [216, 188, 138], [186, 152, 104], [228, 206, 162], [206, 174, 118], [198, 176, 140], [176, 146, 104]];
function stoneCol(R) {
  const b = STONE_T[Math.floor(R() * STONE_T.length)], k = 0.9 + R() * 0.2;
  // now and then a greyer, weathered stone
  const g = R() < 0.1 ? 0.35 : 0;
  const c = b.map((v, i) => Math.round(Math.min(255, (v * (1 - g) + [150, 146, 136][i] * g) * k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function blocks(R, q, rows, cols, shadeK = 0) {
  let o = `<path d="${PZ(q)}" fill="#8f7550"/>`, hi = '', lo = '', marks = '';
  const jit = (p, a) => [p[0] + (R() - 0.5) * a, p[1] + (R() - 0.5) * a];
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows, t1 = (r + 1) / rows;
    const L0 = lerp(q[0], q[3], t0), R0 = lerp(q[1], q[2], t0), L1 = lerp(q[0], q[3], t1), R1 = lerp(q[1], q[2], t1);
    const rowH = Math.hypot(L1[0] - L0[0], L1[1] - L0[1]);
    const gap = Math.max(0.35, Math.min(0.9, rowH * 0.07));
    let s0 = r % 2 ? -R() * 0.5 / cols : 0;
    while (s0 < 1) {
      const w = (0.55 + R() * 1.0) / cols, e = Math.min(1, s0 + w), a = Math.max(0, s0);
      const fullW = Math.hypot(R0[0] - L0[0], R0[1] - L0[1]) || 1, gu = gap / fullW;
      const ta = Math.min(e, a + gu), tb = Math.max(ta, e - gu);
      const v0 = gap / rowH, v1 = 1 - gap / rowH;
      const P = (u, v) => lerp(lerp(L0, R0, u), lerp(L1, R1, u), v);
      const jj = Math.min(0.8, rowH * 0.06);
      const c = [jit(P(ta, v0), jj), jit(P(tb, v0), jj), jit(P(tb, v1), jj), jit(P(ta, v1), jj)];
      // softened corners: each corner is cut by a small curve
      const m = (p1, p2, t) => lerp(p1, p2, t);
      const rr = 0.18;
      let d = '';
      for (let i = 0; i < 4; i++) {
        const p = c[i], pn = c[(i + 1) % 4], pp = c[(i + 3) % 4];
        const a1 = m(p, pp, rr), b1 = m(p, pn, rr);
        d += (i ? 'L' : 'M') + f(a1[0]) + ',' + f(a1[1]) + 'Q' + f(p[0]) + ',' + f(p[1]) + ' ' + f(b1[0]) + ',' + f(b1[1]);
      }
      d += 'Z';
      o += `<path d="${d}" fill="${stoneCol(R)}"/>`;
      // light along the top edge, shade along the bottom and the right
      hi += `<path d="M${f(m(c[0], c[1], 0.15)[0])},${f(m(c[0], c[1], 0.15)[1] + 0.35)}L${f(m(c[0], c[1], 0.85)[0])},${f(m(c[0], c[1], 0.85)[1] + 0.35)}" />`;
      lo += `<path d="M${f(m(c[3], c[2], 0.1)[0])},${f(m(c[3], c[2], 0.1)[1] - 0.3)}L${f(m(c[3], c[2], 0.92)[0])},${f(m(c[3], c[2], 0.92)[1] - 0.3)}L${f(m(c[1], c[2], 0.9)[0] - 0.3)},${f(m(c[1], c[2], 0.9)[1])}" />`;
      // a chipped corner, a pitted face or a dab of moss on the odd stone
      const z = R();
      if (z < 0.08) { const k = c[Math.floor(R() * 4)]; marks += `<circle cx="${f(k[0])}" cy="${f(k[1])}" r="${f(rowH * 0.22)}" fill="#7d6545" opacity=".7"/>`; }
      else if (z < 0.2) { for (let i = 0; i < 3; i++) { const pp = P(ta + (tb - ta) * R(), 0.25 + R() * 0.5); marks += `<circle cx="${f(pp[0])}" cy="${f(pp[1])}" r="${f(0.25 + R() * 0.35)}" fill="#6f5a3e" opacity=".55"/>`; } }
      else if (z < 0.26 && r > rows * 0.5) { const pp = P(ta + (tb - ta) * R(), 0.85); marks += `<ellipse cx="${f(pp[0])}" cy="${f(pp[1])}" rx="${f(rowH * 0.5)}" ry="${f(rowH * 0.22)}" fill="#5f7a34" opacity=".45"/>`; }
      s0 = e;
    }
  }
  o += `<g stroke="#fbf0d4" stroke-width=".55" stroke-linecap="round" fill="none" opacity="${(0.55 - shadeK * 0.25).toFixed(2)}">${hi}</g>`;
  o += `<g stroke="#5a4428" stroke-width=".6" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".55">${lo}</g>${marks}`;
  // rain streaks running down from the courses
  let streaks = '';
  const n = Math.round(rows * cols * 0.12);
  for (let i = 0; i < n; i++) {
    const u = R(), v = R() * 0.7, top = lerp(lerp(q[0], q[1], u), lerp(q[3], q[2], u), v), bot = lerp(lerp(q[0], q[1], u), lerp(q[3], q[2], u), Math.min(1, v + 0.15 + R() * 0.3));
    streaks += `<path d="M${f(top[0])},${f(top[1])}L${f(bot[0] + (R() - 0.5))},${f(bot[1])}" stroke="#4e3c24" stroke-width="${f(0.8 + R() * 1.6)}" opacity="${(0.06 + R() * 0.08).toFixed(2)}" stroke-linecap="round"/>`;
  }
  return `<g filter="url(#hrough)">${o}</g><g filter="url(#hsoft1)">${streaks}</g>`;
}
// Crenellations along the top of a face.
function merlons(q, n, h, R = rng('m' + q[0][0] + q[0][1])) {
  let o = '';
  for (let i = 0; i < n; i++) {
    if (i % 2) continue;
    const a = lerp(q[0], q[1], i / n), b = lerp(q[0], q[1], (i + 1) / n);
    const face = [[a[0], a[1] - h], [b[0], b[1] - h], b, a];
    o += blocks(R, face, 2, 1) + `<path d="M${f(a[0])},${f(a[1] - h)}L${f(b[0])},${f(b[1] - h)}" stroke="#f3e2bd" stroke-width="1" opacity=".8"/>`;
  }
  return o;
}
function blossom(R, cx, cy, rx, ry, n) {
  let o = '';
  const greens = ['#3e6a2c', '#4c7b35', '#5a8a3c', '#2f5524'];
  for (let i = 0; i < n * 0.5; i++) { const a = R() * 6.28, d = Math.sqrt(R()); o += `<ellipse cx="${f(cx + Math.cos(a) * rx * d)}" cy="${f(cy + Math.sin(a) * ry * d)}" rx="${f(4 + R() * 6)}" ry="${f(3 + R() * 4)}" fill="${greens[Math.floor(R() * 4)]}"/>`; }
  const pinks = ['#e7a0b6', '#f3c0cf', '#d68aa2', '#f8d9e1', '#c97690'];
  for (let i = 0; i < n; i++) { const a = R() * 6.28, d = Math.sqrt(R()), x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d; o += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1 + R() * 1.8)}" fill="${pinks[Math.floor(R() * pinks.length)]}" opacity="${(0.75 + R() * 0.25).toFixed(2)}"/>`; }
  return o;
}
// Ivy: dense leaf masses with vines trailing down from them.
function ivy(R, cx, cy, rx, ry, n) {
  let o = '';
  const g = ['#2f5a26', '#3f6f2e', '#4f8236', '#6b9a44', '#24461d', '#577f34'];
  const leaf = (x, y, s) => { const c = g[Math.floor(R() * g.length)], a = Math.floor(R() * 360); return `<path d="M0,0 C${f(s)},${f(-s * 0.8)} ${f(s * 1.6)},${f(s * 0.2)} 0,${f(s * 1.3)} C${f(-s * 1.6)},${f(s * 0.2)} ${f(-s)},${f(-s * 0.8)} 0,0Z" fill="${c}" transform="translate(${f(x)} ${f(y)}) rotate(${a})"/>`; };
  // the shaded body of the mass
  o += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx * 0.8)}" ry="${f(ry * 0.8)}" fill="#1f3a18" opacity=".55" filter="url(#hsoft)"/>`;
  for (let i = 0; i < n; i++) { const a = R() * 6.28, d = Math.pow(R(), 0.7); o += leaf(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, 1.6 + R() * 1.6); }
  // trailing vines
  const vines = Math.round(n / 40);
  for (let v = 0; v < vines; v++) {
    let x = cx + (R() - 0.5) * rx * 1.6, y = cy + ry * (0.3 + R() * 0.5);
    const len = 12 + R() * 34;
    let d = `M${f(x)},${f(y)}`;
    for (let k = 0; k < len; k += 3) { x += (R() - 0.5) * 2.2; y += 3; d += `L${f(x)},${f(y)}`; if (R() < 0.8) o += leaf(x + (R() - 0.5) * 3, y, 1.3 + R() * 1.2); }
    o = `<path d="${d}" stroke="#2c4a1f" stroke-width=".6" fill="none"/>` + o;
  }
  return o;
}

// One-point perspective: eye level (the horizon) and the vanishing point sit in the archway.
const HZ = 205, VX = 200;
// How far a horizontal circle of half-width w at height y bows downward in the middle when seen from below:
// nothing at eye level, more the higher it is.
const bowK = (y, w) => Math.max(0, (HZ - y) / HZ) * w * 0.28;

// A round tower: a drum with stone courses and a slate cone whose eave overhangs the drum and throws a shadow
// on it. Above eye level, every ring (courses, eave, slates) is seen from underneath, so it bows downward.
function roundTower(R, tx, tw, top, base, h, small) {
  const ring = (y, w, x) => { const u = (x - tx) / w; return y + bowK(y, w) * (1 - u * u); };
  const step = small ? 6 : 7;
  let st = `<rect x="${tx - tw}" y="${top}" width="${tw * 2}" height="${base - top}" fill="#8f7550"/>`, hl = '';
  for (let y = top, k = 0; y < base; y += step, k++) {
    // stones get narrower toward the drum's edges, where the wall turns away from us
    let a = -1 + (k % 2 ? 0.08 : 0);
    while (a < 1) {
      const da = (0.16 + R() * 0.2) * (small ? 1.3 : 1), b = Math.min(1, a + da);
      const xa = tx + tw * Math.sin(Math.max(-1, a) * Math.PI / 2), xb = tx + tw * Math.sin(b * Math.PI / 2);
      const g = 0.4, x0 = xa + g, x1 = xb - g;
      if (x1 > x0 + 0.3) {
        let d = `M${f(x0)},${f(ring(y, tw, x0) + g)}`;
        for (let i = 1; i <= 4; i++) { const xx = x0 + (x1 - x0) * i / 4; d += `L${f(xx)},${f(ring(y, tw, xx) + g)}`; }
        for (let i = 4; i >= 0; i--) { const xx = x0 + (x1 - x0) * i / 4; d += `L${f(xx)},${f(ring(y + step, tw, xx) - g)}`; }
        st += `<path d="${d}Z" fill="${stoneCol(R)}"/>`;
        hl += `<path d="M${f(x0 + 0.5)},${f(ring(y, tw, x0 + 0.5) + g + 0.4)}L${f(x1 - 0.5)},${f(ring(y, tw, x1 - 0.5) + g + 0.4)}"/>`;
      }
      a = b;
    }
  }
  let o = `<g filter="url(#hrough)">${st}<g stroke="#fbf0d4" stroke-width=".5" opacity=".45" fill="none">${hl}</g></g>`;
  // the drum's roundness: dark at the edges, a soft highlight left of centre
  o += `<rect x="${tx - tw}" y="${top}" width="${tw * 2}" height="${base - top}" fill="url(#hdrumS)"/>`;
  o += small ? `<rect x="${tx - 2}" y="${top + 22}" width="4" height="9" rx="2" fill="#2e2318"/>` : `<rect x="${tx - 3}" y="${top + 20}" width="5" height="13" rx="2.5" fill="#2e2318"/>`;
  const ov = small ? 4 : 6, ex = tw + ov, apex = top - h, eaveY = top + 1, sag = bowK(eaveY, ex);
  // the underside of the overhanging eave, then its shadow on the drum
  o += `<path d="M${tx - ex},${eaveY} Q${tx},${f(eaveY + sag * 2)} ${tx + ex},${eaveY} L${tx + tw},${eaveY + 2} Q${tx},${f(eaveY + 2 + bowK(eaveY, tw) * 2)} ${tx - tw},${eaveY + 2}Z" fill="#232a31"/>`;
  o += `<path d="M${tx - tw},${eaveY + 2} Q${tx},${f(eaveY + 2 + bowK(eaveY, tw) * 2)} ${tx + tw},${eaveY + 2} L${tx + tw},${eaveY + 9} Q${tx},${f(eaveY + 9 + bowK(eaveY, tw) * 2)} ${tx - tw},${eaveY + 9}Z" fill="#2a1c0c" opacity=".32"/>`;
  // the cone, sides bending in a little (a witch's-hat roof), its base ring bowing down like the rest
  o += `<path d="M${tx - ex},${eaveY} Q${f(tx - ex * 0.42)},${f(top - h * 0.38)} ${tx},${apex} Q${f(tx + ex * 0.42)},${f(top - h * 0.38)} ${tx + ex},${eaveY} Q${tx},${f(eaveY + sag * 2)} ${tx - ex},${eaveY}Z" fill="url(#hcone)"/>`;
  const n = small ? 10 : 19;
  // a point on course k (0 at the eave, n at the tip) at angle a (-1 left edge .. 1 right edge)
  const cone = (k, a) => { const t = k / n, y = eaveY - h * t, half = ex * Math.pow(1 - t, 1.25); return [tx + half * Math.sin(a * Math.PI / 2), y + bowK(y, half) * 2 * Math.cos(a * Math.PI / 2) ** 2 * 0 + bowK(y, half) * 2 * (1 - Math.sin(a * Math.PI / 2) ** 2)]; };
  let sl = '', se = '';
  const greys = ['#4a545e', '#56606a', '#3f4851', '#5d6771', '#505a64', '#636d77', '#454f58'];
  for (let k = 0; k < n - 1; k++) {
    const per = Math.max(3, Math.round((small ? 9 : 16) * (1 - k / n)));
    const off = k % 2 ? 0.5 / per : 0;
    for (let i = -1; i < per; i++) {
      const a0 = -1 + 2 * (i / per + off), a1 = -1 + 2 * ((i + 1) / per + off);
      if (a1 <= -1 || a0 >= 1) continue;
      const A0 = Math.max(-1, a0), A1 = Math.min(1, a1);
      const q = [cone(k + 1, A0), cone(k + 1, A1), cone(k, A1), cone(k, A0)];
      // each slate overlaps the one below, so its lower edge sits a touch low and is rounded
      const mid = cone(k - 0.12, (A0 + A1) / 2);
      sl += `<path d="M${f(q[0][0])},${f(q[0][1])}L${f(q[1][0])},${f(q[1][1])}L${f(q[2][0])},${f(q[2][1])}Q${f(mid[0])},${f(mid[1])} ${f(q[3][0])},${f(q[3][1])}Z" fill="${greys[Math.floor(R() * greys.length)]}"/>`;
      se += `<path d="M${f(q[3][0])},${f(q[3][1])}Q${f(mid[0])},${f(mid[1])} ${f(q[2][0])},${f(q[2][1])}"/>`;
    }
  }
  o += `<g filter="url(#hrough)">${sl}<g stroke="#a9b2ba" stroke-width="${small ? 0.35 : 0.45}" fill="none" opacity=".45">${se}</g></g>`;
  // the cone's roundness over the slates
  o += `<path d="M${tx - ex},${eaveY} Q${f(tx - ex * 0.42)},${f(top - h * 0.38)} ${tx},${apex} Q${f(tx + ex * 0.42)},${f(top - h * 0.38)} ${tx + ex},${eaveY} Q${tx},${f(eaveY + sag * 2)} ${tx - ex},${eaveY}Z" fill="url(#hconeS)"/>`;
  o += `<path d="M${tx - ex},${eaveY} Q${tx},${f(eaveY + sag * 2)} ${tx + ex},${eaveY}" stroke="#8d969e" stroke-width="${small ? 0.9 : 1.2}" fill="none"/>`;
  // The finial. The slates stop where the cone is as wide as a wooden post (the king post), and the post runs
  // on up out of the roof: a lead cap dresses the join, a collar rings the post, then a thinner mast and a ball.
  const pw = small ? 2.2 : 3;
  const tAt = (half) => 1 - Math.pow(half / ex, 0.8);
  const yAt = (t) => eaveY - h * t;
  const yPost = yAt(tAt(pw / 2)), yCap = yAt(tAt(pw / 2 + (small ? 1.6 : 2.4)));
  const capHalf = pw / 2 + (small ? 1.6 : 2.4);
  // lead flashing where the roof meets the post
  o += `<path d="M${f(tx - capHalf)},${f(yCap)} Q${tx},${f(yCap + 0.8)} ${f(tx + capHalf)},${f(yCap)} L${f(tx + pw / 2)},${f(yPost)} L${f(tx - pw / 2)},${f(yPost)}Z" fill="#525c66"/><path d="M${f(tx - capHalf)},${f(yCap)} L${f(tx - pw / 2)},${f(yPost)}" stroke="#a3adb6" stroke-width=".45" opacity=".8"/>`;
  // the post itself, rising out of the roof, then its collar
  const postH = small ? 3 : 4.5, yTop = yPost - postH;
  o += `<rect x="${f(tx - pw / 2)}" y="${f(yTop)}" width="${f(pw)}" height="${f(postH + 0.6)}" fill="#4a4036"/><rect x="${f(tx - pw / 2)}" y="${f(yTop)}" width="${f(pw * 0.35)}" height="${f(postH + 0.6)}" fill="#6e6052"/>`;
  o += `<rect x="${f(tx - pw / 2 - 0.6)}" y="${f(yTop - 0.9)}" width="${f(pw + 1.2)}" height="1.2" rx=".5" fill="#5e5348"/>`;
  // the thinner iron mast, a gilded ball on top
  const mw = small ? 0.9 : 1.2, mh = small ? 6 : 9, yBall = yTop - 0.9 - mh;
  o += `<rect x="${f(tx - mw / 2)}" y="${f(yBall)}" width="${f(mw)}" height="${f(mh)}" fill="#3a332c"/>`;
  o += `<circle cx="${tx}" cy="${f(yBall)}" r="${small ? 1.3 : 1.8}" fill="#c29a45"/><circle cx="${f(tx - (small ? 0.35 : 0.5))}" cy="${f(yBall - 0.4)}" r="${small ? 0.45 : 0.6}" fill="#f2dc9a"/>`;
  return o;
}

export function heroSVG(title = 'Carcassonne') {
  const R = rng('carcassonne-lane');
  const stone = [];
  const W = 400, H = 260;
  let o = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" class="carc-hero" aria-hidden="true">
  <defs>
    <linearGradient id="hsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfd5d8"/><stop offset=".6" stop-color="#e6e2d8"/><stop offset="1" stop-color="#efe6d2"/></linearGradient>
    <linearGradient id="hcone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3c444d"/><stop offset=".35" stop-color="#7d8791"/><stop offset=".55" stop-color="#626c76"/><stop offset="1" stop-color="#2c333a"/></linearGradient>
    <linearGradient id="hdrum" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b9965f"/><stop offset=".35" stop-color="#ecd2a0"/><stop offset=".7" stop-color="#cfae76"/><stop offset="1" stop-color="#9c7c4e"/></linearGradient>
    <linearGradient id="hlane" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9d8c70"/><stop offset="1" stop-color="#cdbb98"/></linearGradient>
    <linearGradient id="hshadeL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a1c0c" stop-opacity=".05"/><stop offset="1" stop-color="#2a1c0c" stop-opacity=".4"/></linearGradient>
    <linearGradient id="hshadeR" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#2a1c0c" stop-opacity=".25"/><stop offset="1" stop-color="#2a1c0c" stop-opacity=".55"/></linearGradient>
    <linearGradient id="hsun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c8" stop-opacity=".28"/><stop offset=".5" stop-color="#fff1c8" stop-opacity="0"/><stop offset="1" stop-color="#3a2410" stop-opacity=".25"/></linearGradient>
    <linearGradient id="hfade" x1="0" y1="0" x2="0" y2="1"><stop offset=".72" stop-color="#1d150c" stop-opacity="0"/><stop offset="1" stop-color="#1d150c" stop-opacity=".78"/></linearGradient>
    <filter id="hgrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" seed="4" result="n"/><feDiffuseLighting in="n" surfaceScale="1.4" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting><feColorMatrix in="l" values="0 0 0 0 .22  0 0 0 0 .16  0 0 0 0 .08  -1 0 0 0 .9"/></filter>
    <filter id="hcloud"><feTurbulence type="fractalNoise" baseFrequency=".012 .03" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -.55"/></filter>
    <filter id="hsoft"><feGaussianBlur stdDeviation="2"/></filter>
    <filter id="hsoft1"><feGaussianBlur stdDeviation=".6"/></filter>
    <filter id="hrough" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" xChannelSelector="R" yChannelSelector="G"/></filter>
    <filter id="hweather" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".018 .045" numOctaves="4" seed="21"/><feColorMatrix values="0 0 0 0 .25  0 0 0 0 .19  0 0 0 0 .1  0 0 0 -2.2 1.25"/></filter>
    <linearGradient id="hconeS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#11161b" stop-opacity=".6"/><stop offset=".3" stop-color="#dfe7ee" stop-opacity=".16"/><stop offset=".45" stop-color="#11161b" stop-opacity=".02"/><stop offset="1" stop-color="#11161b" stop-opacity=".62"/></linearGradient>
    <linearGradient id="hdrumS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a1c0c" stop-opacity=".55"/><stop offset=".22" stop-color="#2a1c0c" stop-opacity=".12"/><stop offset=".4" stop-color="#fff3d0" stop-opacity=".16"/><stop offset=".62" stop-color="#2a1c0c" stop-opacity=".05"/><stop offset="1" stop-color="#2a1c0c" stop-opacity=".6"/></linearGradient>
    <pattern id="hcob" width="9" height="6" patternUnits="userSpaceOnUse"><rect width="9" height="6" fill="#8b7a5f"/><rect x=".5" y=".5" width="4" height="2.4" rx="1.1" fill="#c3b08e"/><rect x="5" y=".5" width="3.5" height="2.4" rx="1.1" fill="#b3a07e"/><rect x="-1.8" y="3.3" width="4.2" height="2.3" rx="1.1" fill="#bba886"/><rect x="2.8" y="3.3" width="4" height="2.3" rx="1.1" fill="#ccb996"/><rect x="7.2" y="3.3" width="4.2" height="2.3" rx="1.1" fill="#bba886"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#hsky)"/>
  <rect width="${W}" height="130" filter="url(#hcloud)" opacity=".7"/>`;

  // Far right: a square tower with crenellations and a tree beside it.
  const sqR = [[300, 70], [352, 70], [352, 180], [300, 180]];
  const sqRs = [[289, 85], [300, 70], [300, 180], [289, 183]];
  stone.push(sqRs); o += `<path d="${PZ(sqRs)}" fill="#b8955f"/>` + blocks(R, sqRs, 14, 1, 1) + `<path d="${PZ(sqRs)}" fill="#2a1c0c" opacity=".28"/>`;
  stone.push(sqR); o += `<path d="${PZ(sqR)}" fill="#cfae78"/>` + blocks(R, sqR, 14, 5) + merlons(sqR, 7, 10) + merlons([[289, 85], [300, 70]], 2, 10);
  o += `<path d="${PZ([[342, 70], [352, 70], [352, 180], [342, 180]])}" fill="#fff1c8" opacity=".12"/>`;
  o += `<rect x="318" y="100" width="4" height="10" rx="2" fill="#3a2c1e"/>`;
  o += ivy(R, 372, 112, 24, 30, 260);

  // Far left: a tall square keep.
  const sqL = [[22, 60], [82, 60], [82, 190], [22, 190]];
  const sqLs = [[82, 60], [94, 75], [94, 192], [82, 190]];
  stone.push(sqLs); o += `<path d="${PZ(sqLs)}" fill="#b8955f"/>` + blocks(R, sqLs, 17, 1, 1) + `<path d="${PZ(sqLs)}" fill="#2a1c0c" opacity=".3"/>`;
  stone.push(sqL); o += `<path d="${PZ(sqL)}" fill="#cfae78"/>` + blocks(R, sqL, 17, 6) + merlons(sqL, 7, 11) + merlons([[82, 60], [94, 75]], 2, 11);
  o += `<path d="${PZ([[22, 60], [30, 60], [30, 190], [22, 190]])}" fill="#fff1c8" opacity=".12"/>`;
  o += `<rect x="42" y="96" width="4" height="11" rx="2" fill="#3a2c1e"/><rect x="42" y="140" width="4" height="11" rx="2" fill="#3a2c1e"/>`;

  // The round tower with its tall slate cone, and a smaller cone beside it.
  const tx = 152, tw = 30, top = 112, base = 165;
  o += roundTower(R, tx, tw, top, base, 92, false);
  // the smaller turret beside it, also round
  o += roundTower(R, 204, 17, 122, 165, 58, true);

  // Middle: the back wall the lane runs through, square to us, with the arch centred on the vanishing point.
  const BT = 160, BG = 222, BL = 110, BR = 290, AL = 168, AR = 232, AS = 198;
  const mid = [[BL - 20, BT], [BR + 20, BT], [BR + 20, BG], [BL - 20, BG]];
  stone.push(mid); o += `<path d="${PZ(mid)}" fill="#cfae78"/>` + blocks(R, mid, 8, 13);
  // through the arch: the street beyond, in light, running on to the vanishing point
  o += `<path d="M${AL},${BG} L${AL},${AS} Q${VX},${AS - 40} ${AR},${AS} L${AR},${BG}Z" fill="#e9dcc0"/>`;
  o += `<path d="M${AL},${BG} L${VX - 6},${HZ + 4} L${VX + 6},${HZ + 4} L${AR},${BG}Z" fill="#b6a382"/>`;
  o += `<path d="M${AL},${AS - 2} L${AL + 14},${AS + 2} L${AL + 14},${BG - 4} L${AL},${BG}Z M${AR},${AS - 2} L${AR - 14},${AS + 2} L${AR - 14},${BG - 4} L${AR},${BG}Z" fill="#7d6646"/>`;
  o += `<path d="M${AL},${BG} L${AL},${AS} Q${VX},${AS - 40} ${AR},${AS} L${AR},${BG}" stroke="#2b2015" stroke-width="1" fill="none" opacity=".6"/>`;
  // voussoirs round the arch
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, ax = (1 - t) * (1 - t) * AL + 2 * t * (1 - t) * VX + t * t * AR, ay = (1 - t) * (1 - t) * AS + 2 * t * (1 - t) * (AS - 40) + t * t * AS;
    const nx = ax - VX, ny = ay - (AS - 6), nl = Math.hypot(nx, ny) || 1;
    o += `<path d="M${f(ax)},${f(ay)} L${f(ax + nx / nl * 7)},${f(ay + ny / nl * 7)}" stroke="#8a6d45" stroke-width=".7"/>`;
  }
  o += `<path d="M${AL},${AS} Q${VX},${AS - 40} ${AR},${AS}" stroke="#e8cf9e" stroke-width="1.2" fill="none" transform="translate(0,-7)" opacity=".7"/>`;
  let rail = `<path d="M${BL - 20},${BT} H${BR + 20} M${BL - 20},${BT - 12} H${BR + 20}" stroke="#3a3330" stroke-width="1.2"/>`;
  for (let x = BL - 18; x < BR + 20; x += 4.5) rail += `<path d="M${f(x)},${BT - 12} V${BT}" stroke="#3a3330" stroke-width=".8"/>`;
  o += rail;

  // The pink oleander over the right-hand wall, behind the foreground.
  o += blossom(R, 248, 128, 34, 26, 260) + blossom(R, 286, 106, 36, 30, 300) + blossom(R, 266, 92, 26, 20, 180) + blossom(R, 300, 140, 22, 22, 160) + blossom(R, 230, 104, 16, 14, 90);
  o += ivy(R, 306, 168, 22, 18, 200);

  // Side walls running in from both sides. Their tops and their feet both run to the vanishing point, and
  // they meet the back wall at its corners.
  const onLine = (p, x) => [x, HZ + (p[1] - HZ) * (x - VX) / (p[0] - VX)];
  const lw = [onLine([BL, BT], 0), [BL, BT], [BL, BG], onLine([BL, BG], 0)];
  stone.push(lw); o += `<path d="${PZ(lw)}" fill="#c9a56f"/>` + blocks(R, lw, 14, 7);
  o += `<path d="${PZ(lw)}" fill="url(#hshadeL)"/>`;
  o += `<path d="${PZ([lw[0], lw[1], [BL, BT + 4], onLine([BL, BT + 4], 0).map((v, i) => i ? v + 6 : v)])}" fill="#e9d3a5"/>`;
  const rw = [onLine([BR, BT], W), [BR, BT], [BR, BG], onLine([BR, BG], W)];
  stone.push(rw); o += `<path d="${PZ(rw)}" fill="#c9a56f"/>` + blocks(R, rw, 14, 7);
  o += `<path d="${PZ(rw)}" fill="url(#hshadeR)"/>`;
  o += `<path d="${PZ([rw[0], rw[1], [BR, BT + 4], onLine([BR, BT + 4], W).map((v, i) => i ? v + 6 : v)])}" fill="#e3c995"/>`;
  o += ivy(R, 298, 176, 14, 12, 120) + ivy(R, 384, 116, 16, 16, 160) + ivy(R, 22, 118, 18, 12, 120);

  // The ground between the walls: cobbles in rows that widen toward us, and a worn path from the arch.
  const ground = [lw[3], [BL, BG], [BR, BG], rw[3], [W, H], [0, H]];
  o += `<path d="${PZ(ground)}" fill="url(#hlane)"/>`;
  let cob = '';
  for (let y = BG + 1.5, gap = 1.6; y < H; y += gap, gap *= 1.22) {
    const xl = VX + (BL - VX) * (y - HZ) / (BG - HZ), xr = VX + (BR - VX) * (y - HZ) / (BG - HZ);
    cob += `<path d="M${f(Math.max(0, xl))},${f(y)} H${f(Math.min(W, xr))}" stroke="#6f5f47" stroke-width="${f(0.4 + gap * 0.08)}" opacity=".55"/>`;
  }
  for (let x = -260; x <= 660; x += 13) cob += `<path d="M${f(VX + (x - VX) * (BG - HZ) / (H - HZ))},${BG} L${x},${H}" stroke="#6f5f47" stroke-width=".5" opacity=".35"/>`;
  o += `<clipPath id="hgr"><path d="${PZ(ground)}"/></clipPath><g clip-path="url(#hgr)">${cob}`;
  // the worn path: the arch's width, carried toward us along lines to the vanishing point
  const pl = (x, y) => VX + (x - VX) * (y - HZ) / (BG - HZ);
  o += `<path d="M${AL + 4},${BG} L${AR - 4},${BG} L${f(pl(AR - 4, H))},${H} L${f(pl(AL + 4, H))},${H}Z" fill="#d9c8a4" opacity=".45"/>`;
  // the shadow of the left wall across the ground (light comes from the upper right)
  o += `<path d="M${lw[3][0]},${lw[3][1]} L${BL},${BG} L${f(pl(BL + 26, H))},${H} L0,${H}Z" fill="#2b2015" opacity=".22"/></g>`;
  o += `<clipPath id="hstone">${stone.map((q) => `<path d="${PZ(q)}"/>`).join('')}<rect x="${tx - tw}" y="${top}" width="${tw * 2}" height="${base - top}"/><rect x="187" y="122" width="34" height="43"/></clipPath>`;
  o += `<g clip-path="url(#hstone)"><rect width="${W}" height="${H}" filter="url(#hweather)" opacity=".55"/><rect width="${W}" height="${H}" filter="url(#hgrain)" opacity=".22"/><rect width="${W}" height="${H}" fill="url(#hsun)"/></g>`;
  o += `<rect width="${W}" height="${H}" fill="url(#hfade)"/>`;
  if (title) o += `<text x="${W / 2}" y="${H - 9}" text-anchor="middle" class="carc-title" font-family="Cinzel, 'Trajan Pro', Georgia, serif" font-size="30" letter-spacing="3" fill="#f3e6c6" stroke="#2a1c0c" stroke-width=".6" paint-order="stroke">${title}</text>`;
  return o + '</svg>';
}
