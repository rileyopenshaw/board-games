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

// Courses of blocks on a wall face given by its four corners (top left, top right, bottom right,
// bottom left), so the blocks follow the face's perspective.
function blocks(R, q, rows, cols, shadeK = 0) {
  let o = '';
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows, t1 = (r + 1) / rows;
    const L0 = lerp(q[0], q[3], t0), R0 = lerp(q[1], q[2], t0), L1 = lerp(q[0], q[3], t1), R1 = lerp(q[1], q[2], t1);
    let s = r % 2 ? -R() * 0.5 / cols : 0;
    while (s < 1) {
      const w = (0.6 + R() * 0.9) / cols, e = Math.min(1, s + w), a = Math.max(0, s);
      const p = [lerp(L0, R0, a), lerp(L0, R0, e), lerp(L1, R1, e), lerp(L1, R1, a)];
      const c = STONES[Math.floor(R() * STONES.length)];
      o += `<path d="${PZ(p)}" fill="${c}" stroke="#8a6d45" stroke-width=".5" opacity="${(0.92 - shadeK * 0.1).toFixed(2)}"/>`;
      // a lit top edge and a shadowed lower edge on each stone
      o += `<path d="M${f(p[0][0] + 0.6)},${f(p[0][1] + 0.6)}L${f(p[1][0] - 0.6)},${f(p[1][1] + 0.6)}" stroke="#f6e6c2" stroke-width=".6" opacity=".55"/>`;
      o += `<path d="M${f(p[3][0] + 0.6)},${f(p[3][1] - 0.5)}L${f(p[2][0] - 0.6)},${f(p[2][1] - 0.5)}" stroke="#6b5232" stroke-width=".6" opacity=".45"/>`;
      s = e;
    }
  }
  return o;
}
// Crenellations along the top of a face.
function merlons(q, n, h) {
  let o = '';
  for (let i = 0; i < n; i++) {
    if (i % 2) continue;
    const a = lerp(q[0], q[1], i / n), b = lerp(q[0], q[1], (i + 1) / n);
    o += `<path d="${PZ([[a[0], a[1] - h], [b[0], b[1] - h], b, a])}" fill="#d7b67e" stroke="#8a6d45" stroke-width=".6"/><path d="M${f(a[0])},${f(a[1] - h)}L${f(b[0])},${f(b[1] - h)}" stroke="#f3e2bd" stroke-width="1"/>`;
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

// A round tower: a drum with curved courses, and a slate cone whose eave overhangs the drum and throws a
// shadow on it. The tower stands above eye level, so its curves bow downward, gently.
function roundTower(R, tx, tw, top, base, h, small) {
  let o = `<rect x="${tx - tw}" y="${top}" width="${tw * 2}" height="${base - top}" fill="url(#hdrum)"/>`;
  const bow = (xx, y) => y + Math.pow((xx - tx) / tw, 2) * 2.2;
  for (let y = top + 6, k = 0; y < base; y += small ? 6 : 7, k++) {
    let x = tx - tw + (k % 2 ? 4 : 0);
    while (x < tx + tw) { const w = (small ? 5 : 7) + R() * 6; const sx = Math.max(tx - tw, x), ex = Math.min(tx + tw, x + w); o += `<path d="M${f(sx)},${f(bow(sx, y))}Q${f((sx + ex) / 2)},${f(bow((sx + ex) / 2, y) + 0.6)} ${f(ex)},${f(bow(ex, y))}" stroke="#8a6d45" stroke-width=".6" fill="none" opacity=".7"/><path d="M${f(ex)},${f(bow(ex, y) - (small ? 6 : 7))}V${f(bow(ex, y))}" stroke="#8a6d45" stroke-width=".5" opacity=".5"/>`; x += w; }
  }
  o += small ? `<rect x="${tx - 2}" y="${top + 22}" width="4" height="9" rx="2" fill="#2e2318"/>` : `<rect x="${tx - 4}" y="${top + 22}" width="5" height="13" rx="2.5" fill="#2e2318"/><rect x="${tx + 12}" y="${top + 54}" width="4" height="10" rx="2" fill="#2e2318"/>`;
  // shadow of the eave on the drum
  o += `<path d="M${tx - tw},${top} Q${tx},${top + 5} ${tx + tw},${top} L${tx + tw},${top + 9} Q${tx},${top + 14} ${tx - tw},${top + 9}Z" fill="#2a1c0c" opacity=".35"/>`;
  const ov = small ? 4 : 6, ex = tw + ov, apex = top - h, sag = small ? 3 : 4;
  // concave sides: each side bends in a little toward the middle
  const side = `M${tx - ex},${top + 1} Q${tx - ex * 0.42},${top - h * 0.38} ${tx},${apex} Q${tx + ex * 0.42},${top - h * 0.38} ${tx + ex},${top + 1} Q${tx},${top + 1 + sag * 2} ${tx - ex},${top + 1}Z`;
  o += `<path d="${side}" fill="url(#hcone)"/>`;
  // slate courses, following the concave profile
  const n = small ? 9 : 17;
  for (let k = 1; k < n; k++) {
    const t = k / n, y = top + 1 - h * t, half = ex * Math.pow(1 - t, 1.25);
    o += `<path d="M${f(tx - half)},${f(y)}Q${tx},${f(y + sag * 2 * (1 - t))} ${f(tx + half)},${f(y)}" stroke="#2a3036" stroke-width="${small ? 0.45 : 0.5}" fill="none" opacity=".5"/>`;
  }
  // the eave's lip catching the light
  o += `<path d="M${tx - ex},${top + 1} Q${tx},${top + 1 + sag * 2} ${tx + ex},${top + 1}" stroke="#9aa3ab" stroke-width="${small ? 1 : 1.4}" fill="none"/>`;
  o += `<path d="M${tx},${apex} v-${small ? 10 : 14}" stroke="#4a3f33" stroke-width="${small ? 1.1 : 1.4}"/>` + (small ? '' : `<circle cx="${tx}" cy="${apex - 14}" r="1.8" fill="#b8913f"/>`);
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
    <linearGradient id="hfade" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#1d150c" stop-opacity="0"/><stop offset="1" stop-color="#1d150c" stop-opacity=".82"/></linearGradient>
    <filter id="hgrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" seed="4" result="n"/><feDiffuseLighting in="n" surfaceScale="1.4" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting><feColorMatrix in="l" values="0 0 0 0 .22  0 0 0 0 .16  0 0 0 0 .08  -1 0 0 0 .9"/></filter>
    <filter id="hcloud"><feTurbulence type="fractalNoise" baseFrequency=".012 .03" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -.55"/></filter>
    <filter id="hsoft"><feGaussianBlur stdDeviation="2"/></filter>
    <pattern id="hcob" width="9" height="6" patternUnits="userSpaceOnUse"><rect width="9" height="6" fill="#8b7a5f"/><rect x=".5" y=".5" width="4" height="2.4" rx="1.1" fill="#c3b08e"/><rect x="5" y=".5" width="3.5" height="2.4" rx="1.1" fill="#b3a07e"/><rect x="-1.8" y="3.3" width="4.2" height="2.3" rx="1.1" fill="#bba886"/><rect x="2.8" y="3.3" width="4" height="2.3" rx="1.1" fill="#ccb996"/><rect x="7.2" y="3.3" width="4.2" height="2.3" rx="1.1" fill="#bba886"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#hsky)"/>
  <rect width="${W}" height="130" filter="url(#hcloud)" opacity=".7"/>`;

  // Far right: a square tower with crenellations and a tree beside it.
  const sqR = [[300, 70], [352, 70], [352, 180], [300, 180]];
  const sqRs = [[290, 76], [300, 70], [300, 180], [290, 178]];
  stone.push(sqRs); o += `<path d="${PZ(sqRs)}" fill="#b8955f"/>` + blocks(R, sqRs, 14, 1, 1) + `<path d="${PZ(sqRs)}" fill="#2a1c0c" opacity=".28"/>`;
  stone.push(sqR); o += `<path d="${PZ(sqR)}" fill="#cfae78"/>` + blocks(R, sqR, 14, 5) + merlons(sqR, 7, 10) + merlons([[290, 76], [300, 70]], 2, 10);
  o += `<path d="${PZ([[342, 70], [352, 70], [352, 180], [342, 180]])}" fill="#fff1c8" opacity=".12"/>`;
  o += `<rect x="318" y="100" width="4" height="10" rx="2" fill="#3a2c1e"/>`;
  o += ivy(R, 372, 112, 24, 30, 260);

  // Far left: a tall square keep.
  const sqL = [[22, 60], [82, 60], [82, 190], [22, 190]];
  const sqLs = [[82, 60], [94, 67], [94, 188], [82, 190]];
  stone.push(sqLs); o += `<path d="${PZ(sqLs)}" fill="#b8955f"/>` + blocks(R, sqLs, 17, 1, 1) + `<path d="${PZ(sqLs)}" fill="#2a1c0c" opacity=".3"/>`;
  stone.push(sqL); o += `<path d="${PZ(sqL)}" fill="#cfae78"/>` + blocks(R, sqL, 17, 6) + merlons(sqL, 7, 11) + merlons([[82, 60], [94, 67]], 2, 11);
  o += `<path d="${PZ([[22, 60], [30, 60], [30, 190], [22, 190]])}" fill="#fff1c8" opacity=".12"/>`;
  o += `<rect x="42" y="96" width="4" height="11" rx="2" fill="#3a2c1e"/><rect x="42" y="140" width="4" height="11" rx="2" fill="#3a2c1e"/>`;
  // a slate-roofed hall in front of the keep
  o += `<path d="M10,168 L70,168 L84,148 L22,148Z" fill="#5d6873"/><path d="M10,168 L70,168 L84,148 L22,148Z" fill="url(#hcone)" opacity=".5"/><path d="${PZ([[10, 168], [74, 168], [74, 205], [10, 205]])}" fill="#d4b47e"/>` + blocks(R, [[10, 168], [74, 168], [74, 205], [10, 205]], 5, 6);

  // The round tower with its tall slate cone, and a smaller cone beside it.
  const tx = 150, tw = 30, top = 112, base = 205;
  o += roundTower(R, tx, tw, top, base, 92, false);
  // the smaller turret beside it, also round
  o += roundTower(R, 200, 17, 120, 192, 58, true);

  // Middle: the wall and arch the lane runs under, with an iron railing on top.
  const mid = [[92, 165], [300, 165], [300, 232], [92, 232]];
  stone.push(mid); o += `<path d="${PZ(mid)}" fill="#cfae78"/>` + blocks(R, mid, 9, 12);
  o += `<path d="M150,232 L150,200 Q182,168 214,200 L214,232Z" fill="#2b2015"/><path d="M150,200 Q182,168 214,200" stroke="#e8cf9e" stroke-width="5" fill="none"/><path d="M150,200 Q182,168 214,200" stroke="#8a6d45" stroke-width="5" fill="none" stroke-dasharray="3 1.2" opacity=".6"/>`;
  o += `<path d="M156,232 L158,206 Q182,184 206,206 L208,232Z" fill="#4a3a28" opacity=".55"/>`;
  let rail = `<path d="M110,165 H280 M110,152 H280" stroke="#3a3330" stroke-width="1.2"/>`;
  for (let x = 112; x < 280; x += 4.5) rail += `<path d="M${x},152 V165" stroke="#3a3330" stroke-width=".8"/>`;
  o += rail;

  // shade where the middle wall runs in behind the right-hand wall
  o += `<path d="${PZ([[262, 165], [300, 165], [300, 232], [262, 232]])}" fill="url(#hshadeR)" opacity=".8"/>`;
  // The pink oleander over the right-hand wall, behind the foreground.
  o += blossom(R, 248, 128, 34, 26, 260) + blossom(R, 286, 106, 36, 30, 300) + blossom(R, 266, 92, 26, 20, 180) + blossom(R, 300, 140, 22, 22, 160) + blossom(R, 230, 104, 16, 14, 90);
  o += ivy(R, 306, 168, 22, 18, 200);

  // Foreground walls running in from both sides, in perspective, with shade.
  const lw = [[0, 74], [118, 152], [118, 250], [0, 260]];
  stone.push(lw); o += `<path d="${PZ(lw)}" fill="#c9a56f"/>` + blocks(R, lw, 16, 7);
  stone.push(lw); o += `<path d="${PZ(lw)}" fill="url(#hshadeL)"/>`;
  o += `<path d="M0,74 L118,152 L122,150 L6,70Z" fill="#e9d3a5"/>`;
  const rw = [[400, 100], [282, 176], [282, 250], [400, 260]];
  stone.push(rw); o += `<path d="${PZ(rw)}" fill="#c9a56f"/>` + blocks(R, rw, 13, 6);
  stone.push(rw); o += `<path d="${PZ(rw)}" fill="url(#hshadeR)"/>`;
  o += `<path d="M400,100 L282,176 L278,174 L394,96Z" fill="#e3c995"/>`;
  o += ivy(R, 296, 186, 16, 12, 130) + ivy(R, 386, 128, 16, 18, 160) + ivy(R, 20, 92, 18, 12, 120);

  // The cobbled lane between them.
  const lane = [[118, 250], [150, 232], [214, 232], [282, 250], [282, 260], [118, 260]];
  o += `<path d="${PZ(lane)}" fill="url(#hlane)"/><path d="${PZ(lane)}" fill="url(#hcob)" opacity=".7"/>`;
  o += `<path d="M150,232 L214,232 L282,250 L118,250Z" fill="#2b2015" opacity=".25"/>`;
  o += `<clipPath id="hstone">${stone.map((q) => `<path d="${PZ(q)}"/>`).join('')}<rect x="${tx - tw}" y="${top}" width="${tw * 2}" height="${base - top}"/><rect x="183" y="120" width="34" height="72"/></clipPath>`;
  o += `<g clip-path="url(#hstone)"><rect width="${W}" height="${H}" filter="url(#hgrain)" opacity=".45"/><rect width="${W}" height="${H}" fill="url(#hsun)"/></g>`;
  o += `<rect width="${W}" height="${H}" fill="url(#hfade)"/>`;
  if (title) o += `<text x="${W / 2}" y="${H - 24}" text-anchor="middle" class="carc-title" font-family="Cinzel, 'Trajan Pro', Georgia, serif" font-size="34" letter-spacing="3" fill="#f3e6c6" stroke="#2a1c0c" stroke-width=".6" paint-order="stroke">${title}</text>`;
  return o + '</svg>';
}
