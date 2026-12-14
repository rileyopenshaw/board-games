// Map tile artwork, drawn as SVG and modelled on the printed tiles: Normandy bocage of grass
// meadows and ploughed fields boxed in by uneven hedgerows, with wooden huts, stone farmhouses,
// woods, rocky hills and the river. Each tile id has its own recipe so no two tiles look alike.

function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const f1 = (n) => +n.toFixed(1);
// A smooth closed curve through a loop of points.
const smooth = (P) => {
  const n = P.length, q = (i) => P[(i + n) % n];
  let d = `M${f1(P[0][0])},${f1(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = q(i - 1), p1 = q(i), p2 = q(i + 1), p3 = q(i + 2);
    d += ` C${f1(p1[0] + (p2[0] - p0[0]) / 6)},${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)},${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])},${f1(p2[1])}`;
  }
  return d + 'Z';
};
const pts = (a) => a.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ');

// A drawing kit for one tile. Coordinates are in a 150 by 150 tile.
function kit(id, W, H) {
  const R = rng(id);
  const rnd = (a, b) => a + R() * (b - a);
  const pick = (a) => a[Math.floor(R() * a.length)];
  let uid = 0;
  const g = { R, rnd, pick, id, W, H, out: '' };
  const add = (s) => (g.out += s);
  g.add = add;

  // Watercolour mottling: soft blobs of colour over a base.
  g.ground = (base, tints, n = 26, size = [10, 34]) => {
    add(`<rect width="${W}" height="${H}" fill="${base}"/>`);
    for (let i = 0; i < n; i++) {
      const x = rnd(-10, W + 10), y = rnd(-10, H + 10);
      add(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rnd(...size))}" ry="${f1(rnd(size[0] * 0.6, size[1] * 0.7))}" transform="rotate(${f1(rnd(0, 180))} ${f1(x)} ${f1(y)})" fill="${pick(tints)}" opacity="${f1(rnd(0.18, 0.45))}"/>`);
    }
  };
  g.meadow = () => g.ground('#8fb052', ['#7c9e44', '#a3bf60', '#b7bb6a', '#6f9140', '#c2b874']);
  // Patches of bare earth and worn grass.
  g.dirt = (n = 5, col = '#a08a5c') => { for (let i = 0; i < n; i++) add(`<ellipse cx="${f1(rnd(15, W - 15))}" cy="${f1(rnd(15, H - 15))}" rx="${f1(rnd(6, 18))}" ry="${f1(rnd(4, 11))}" fill="${col}" opacity="${f1(rnd(0.25, 0.5))}"/>`); };

  // A field: a polygon filled as grass, plough, wheat or pasture, with optional furrows.
  g.field = (poly, kind, ang = rnd(-20, 20)) => {
    const id2 = `f${id}${uid++}`;
    const fill = { plough: '#8e6c42', wheat: '#d6b24c', pasture: '#a2bf5e', grass: '#93b357', fallow: '#a69a5a' }[kind];
    const line = { plough: 'rgba(80,55,30,.45)', wheat: 'rgba(160,120,40,.55)', pasture: 'rgba(120,150,60,.35)', grass: 'rgba(110,140,60,.25)', fallow: 'rgba(120,100,50,.3)' }[kind];
    const gap = { plough: 4.5, wheat: 3.6, pasture: 9, grass: 12, fallow: 6 }[kind];
    let lines = '';
    for (let i = -120; i < 280; i += gap) lines += `<line x1="${i}" y1="-80" x2="${i}" y2="240" stroke="${line}" stroke-width="${kind === 'wheat' ? 1.8 : 1.4}"/>`;
    add(`<clipPath id="${id2}"><polygon points="${pts(poly)}"/></clipPath><polygon points="${pts(poly)}" fill="${fill}"/><g clip-path="url(#${id2})">`);
    for (let i = 0; i < 6; i++) add(`<ellipse cx="${f1(rnd(0, W))}" cy="${f1(rnd(0, H))}" rx="${f1(rnd(14, 34))}" ry="${f1(rnd(8, 20))}" fill="${kind === 'wheat' ? '#e6c766' : kind === 'plough' ? '#7a5a36' : '#b9c46c'}" opacity="${f1(rnd(0.2, 0.4))}"/>`);
    add(`<g transform="rotate(${f1(ang)} 75 75)">${lines}</g></g>`);
  };

  // A hedgerow: an uneven bank of shrubs that wanders along a line, thicker in places,
  // with the odd tree standing out of it and the occasional gap.
  g.hedge = (path, opt = {}) => {
    const thick = opt.thick ?? rnd(5, 8);
    const pnts = [];
    for (let k = 0; k < path.length - 1; k++) {
      const [x1, y1] = path[k], [x2, y2] = path[k + 1];
      const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.round(len / 5));
      const nx = -(y2 - y1) / len, ny = (x2 - x1) / len, ph = rnd(0, 6), amp = rnd(1, 3.5);
      for (let i = k ? 1 : 0; i <= n; i++) {
        const t = i / n, w = Math.sin(t * rnd(5, 8) + ph) * amp;
        pnts.push([x1 + (x2 - x1) * t + nx * w, y1 + (y2 - y1) * t + ny * w]);
      }
    }
    const gapAt = opt.gap === false ? -1 : R() < 0.45 ? Math.floor(rnd(0.2, 0.8) * pnts.length) : -1;
    let s = '';
    pnts.forEach(([x, y], i) => {
      if (gapAt >= 0 && Math.abs(i - gapAt) < 2) return;
      const r = thick * rnd(0.55, 1.05);
      s += `<circle cx="${f1(x + 1.2)}" cy="${f1(y + 1.8)}" r="${f1(r)}" fill="rgba(25,40,10,.3)"/>`;
    });
    pnts.forEach(([x, y], i) => {
      if (gapAt >= 0 && Math.abs(i - gapAt) < 2) return;
      const r = thick * rnd(0.55, 1.05);
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${pick(['#4a6b2c', '#557a33', '#5f843a', '#486628'])}"/><circle cx="${f1(x - r * 0.3)}" cy="${f1(y - r * 0.35)}" r="${f1(r * 0.45)}" fill="${pick(['#7fa24a', '#8bab52', '#729845'])}" opacity=".85"/>`;
    });
    add(s);
    const trees = opt.trees ?? Math.floor(rnd(0, 3));
    for (let i = 0; i < trees; i++) { const p = pick(pnts); g.tree(p[0], p[1], rnd(7, 11)); }
  };

  g.tree = (x, y, r, pal) => {
    const [dk, md, lt] = pal || pick([['#3e5e25', '#557c31', '#86a84c'], ['#4a6b2a', '#63883a', '#9cb85a'], ['#3a5622', '#4f7430', '#78a046'], ['#56702c', '#728f3a', '#a9be5f']]);
    add(`<circle cx="${f1(x + r * 0.22)}" cy="${f1(y + r * 0.3)}" r="${f1(r)}" fill="rgba(20,30,10,.35)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${dk}"/><circle cx="${f1(x - r * 0.12)}" cy="${f1(y - r * 0.12)}" r="${f1(r * 0.78)}" fill="${md}"/><circle cx="${f1(x - r * 0.32)}" cy="${f1(y - r * 0.34)}" r="${f1(r * 0.4)}" fill="${lt}" opacity=".9"/>`);
  };
  g.clump = (x, y, size = 1, n = Math.floor(rnd(3, 6))) => {
    for (let i = 0; i < n; i++) g.tree(x + rnd(-9, 9) * size, y + rnd(-8, 8) * size, rnd(5, 9) * size);
  };
  g.woods = (n, box = [0, 0, W, H], rr = [8, 15]) => {
    const [x0, y0, x1, y1] = box;
    for (let i = 0; i < n; i++) g.tree(rnd(x0, x1), rnd(y0, y1), rnd(...rr));
  };
  g.bush = (x, y) => g.tree(x, y, rnd(3, 5), ['#4a6b2a', '#5f843a', '#8aab52']);

  // Wooden hut or shed seen from above: a pitched plank roof.
  g.hut = (x, y, w = rnd(16, 22), h = rnd(11, 15), rot = rnd(-35, 35)) => {
    let planks = '';
    for (let i = 3; i < w; i += 3.2) planks += `<line x1="${f1(x + i)}" y1="${f1(y)}" x2="${f1(x + i)}" y2="${f1(y + h)}" stroke="rgba(50,35,20,.35)" stroke-width=".8"/>`;
    add(`<g transform="rotate(${f1(rot)} ${f1(x + w / 2)} ${f1(y + h / 2)})"><rect x="${f1(x + 2.5)}" y="${f1(y + 3)}" width="${f1(w)}" height="${f1(h)}" fill="rgba(0,0,0,.35)"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h / 2)}" fill="${pick(['#8a7a62', '#7d705c', '#958468'])}"/><rect x="${f1(x)}" y="${f1(y + h / 2)}" width="${f1(w)}" height="${f1(h / 2)}" fill="${pick(['#6c604f', '#655a49', '#74674f'])}"/>${planks}<line x1="${f1(x)}" y1="${f1(y + h / 2)}" x2="${f1(x + w)}" y2="${f1(y + h / 2)}" stroke="#4c4236" stroke-width="1.4"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="none" stroke="#4c4236" stroke-width="1"/></g>`);
  };
  // Stone house with a slate roof and a chimney.
  g.house = (x, y, w, h, rot = 0, roof = '#6d757e') => {
    add(`<g transform="rotate(${f1(rot)} ${f1(x + w / 2)} ${f1(y + h / 2)})"><rect x="${f1(x + 3)}" y="${f1(y + 4)}" width="${f1(w)}" height="${f1(h)}" fill="rgba(0,0,0,.35)"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h / 2)}" fill="${roof}"/><rect x="${f1(x)}" y="${f1(y + h / 2)}" width="${f1(w)}" height="${f1(h / 2)}" fill="#59606a"/><line x1="${f1(x)}" y1="${f1(y + h / 2)}" x2="${f1(x + w)}" y2="${f1(y + h / 2)}" stroke="#3f454c" stroke-width="1.6"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="none" stroke="#3f454c" stroke-width="1"/><rect x="${f1(x + w * 0.72)}" y="${f1(y + h * 0.18)}" width="4" height="5" fill="#8a7f72" stroke="#3f454c" stroke-width=".8"/></g>`);
  };
  // Canvas tent from above: a ridge with two sloping sides and a dark doorway.
  g.tent = (x, y, rot) => {
    add(`<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)})"><path d="M-7 -6 L9 -5 L8 7 L-8 6Z" fill="rgba(0,0,0,.3)" transform="translate(2 2.5)"/><path d="M-8 -6 L8 -6 L8 0 L-8 0Z" fill="#c9b47a"/><path d="M-8 0 L8 0 L8 6 L-8 6Z" fill="#a8935c"/><path d="M-8 -6 L8 -6 L8 6 L-8 6Z" fill="none" stroke="#6f5f38" stroke-width="1"/><line x1="-8" y1="0" x2="8" y2="0" stroke="#6f5f38" stroke-width="1.2"/><path d="M8 -3 L11 0 L8 3Z" fill="#3b3426"/></g>`);
  };
  g.tractor = (x, y, rot) => {
    add(`<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-6" y="-4" width="13" height="8" rx="1.5" fill="rgba(0,0,0,.3)" transform="translate(1.5 2)"/><rect x="-7" y="-6" width="4" height="12" rx="1" fill="#2e2a25"/><rect x="5" y="-4.5" width="3" height="9" rx="1" fill="#2e2a25"/><rect x="-5" y="-3.5" width="12" height="7" rx="1.5" fill="#b0392b"/><rect x="-3" y="-2.5" width="4" height="5" fill="#7a261c"/></g>`);
  };
  g.pond = (x, y, rx, ry) => add(`<ellipse cx="${x}" cy="${y}" rx="${rx + 3}" ry="${ry + 3}" fill="#7c8f52"/><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#6fa3a8"/><ellipse cx="${x - rx * 0.2}" cy="${y - ry * 0.25}" rx="${rx * 0.5}" ry="${ry * 0.35}" fill="#9fcbcd" opacity=".6"/>`);
  g.track = (path, w = 7, col = '#b4a582') => {
    const d = 'M' + path.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' L');
    add(`<path d="${d}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/><path d="${d}" stroke="rgba(90,75,50,.35)" stroke-width="1" stroke-dasharray="3 5" fill="none"/>`);
  };
  // Rocky outcrop: a cluster of grey stones.
  g.rocks = (x, y, n = 4, sc = 1) => {
    for (let i = 0; i < n; i++) {
      const cx = x + rnd(-10, 10) * sc, cy = y + rnd(-7, 7) * sc, r = rnd(3, 7) * sc;
      const poly = Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2 + rnd(-0.3, 0.3), rr = r * rnd(0.7, 1.1); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8]; });
      add(`<polygon points="${pts(poly.map(([a, b]) => [a + 1.5, b + 2]))}" fill="rgba(40,40,30,.35)"/><polygon points="${pts(poly)}" fill="${pick(['#a19f94', '#8f8d83', '#b3b0a4'])}" stroke="#6c6a61" stroke-width=".8"/><circle cx="${f1(cx - r * 0.3)}" cy="${f1(cy - r * 0.3)}" r="${f1(r * 0.35)}" fill="#c9c6ba" opacity=".7"/>`);
    }
  };
  // A rough loop of points around a centre, for irregular field and wood edges.
  g.blob = (cx, cy, rx, ry, n = 9) => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, r = rnd(0.8, 1.12); return [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]; });
  // Jitter a field outline so hedged fields are never perfect boxes.
  g.j = (poly, amt = 5) => poly.map(([x, y]) => [x + rnd(-amt, amt), y + rnd(-amt, amt)]);
  return g;
}

// A hedged field: fill plus a hedge along some or all of its sides.
function hedgedField(g, poly, kind, sides = 'all', ang) {
  g.field(poly, kind, ang);
  const n = poly.length;
  for (let i = 0; i < n; i++) if (sides === 'all' || sides.includes(i)) g.hedge([poly[i], poly[(i + 1) % n]], { trees: g.R() < 0.4 ? 1 : 0 });
}

// ------------------------------------------------------------------ hills
// Three styles to choose from. HILL_STYLE picks the one used on the map.
export let HILL_STYLE = 'rise';
export function setHillStyle(s) { HILL_STYLE = s; cache.clear(); }

function hill(g, style) {
  const { W, H, rnd, add, id } = g;
  const cx = rnd(60, 90), cy = rnd(60, 90);
  if (style === 'rise') {
    // A grassy rise lit from the top left, with grey outcrops near the crest and trees on the slopes.
    g.meadow();
    add(`<defs><radialGradient id="hl${id}" cx="${f1(cx / W - 0.06)}" cy="${f1(cy / H - 0.08)}" r=".7"><stop offset="0" stop-color="#d9e09a" stop-opacity=".75"/><stop offset=".45" stop-color="#b6c873" stop-opacity=".25"/><stop offset="1" stop-color="#3d5a24" stop-opacity=".45"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#hl${id})"/>`);
    for (let i = 1; i <= 4; i++) add(`<path d="${smooth(g.blob(cx, cy, 16 + i * 17, 12 + i * 14, 9))}" fill="none" stroke="rgba(70,80,35,.3)" stroke-width="1.4"/>`);
    g.rocks(cx + rnd(-8, 8), cy + rnd(-6, 6), 5, 1.1);
    g.rocks(cx + rnd(20, 34) * (g.R() < 0.5 ? -1 : 1), cy + rnd(18, 30), 3, 0.9);
    for (let i = 0; i < 4; i++) { const a = rnd(0, Math.PI * 2); g.clump(cx + Math.cos(a) * rnd(45, 60), cy + Math.sin(a) * rnd(40, 55), 0.9); }
  } else if (style === 'crest') {
    // A rocky ridge: a sunlit face and a shaded face either side of a crest line, scree down the slope.
    g.meadow();
    const a = rnd(-0.6, 0.6), dx = Math.cos(a) * 90, dy = Math.sin(a) * 90;
    const p1 = [cx - dx, cy - dy], p2 = [cx + dx, cy + dy];
    add(`<polygon points="${pts([p1, [cx - dy * 0.1, cy + dx * 0.1 - 6], p2, [p2[0] + dy * 0.9, p2[1] - dx * 0.9], [p1[0] + dy * 0.9, p1[1] - dx * 0.9]])}" fill="#d4dc96" opacity=".45"/>`);
    add(`<polygon points="${pts([p1, [cx - dy * 0.1, cy + dx * 0.1 - 6], p2, [p2[0] - dy * 0.9, p2[1] + dx * 0.9], [p1[0] - dy * 0.9, p1[1] + dx * 0.9]])}" fill="#405c26" opacity=".38"/>`);
    add(`<polyline points="${pts([p1, [cx - 25, cy - 4 + rnd(-4, 4)], [cx, cy - 6], [cx + 25, cy - 3 + rnd(-4, 4)], p2])}" fill="none" stroke="#6b6a54" stroke-width="2.4" stroke-dasharray="7 4" opacity=".7"/>`);
    for (let i = 0; i < 4; i++) g.rocks(cx + rnd(-45, 45), cy + rnd(-8, 10), 3, 0.9);
    for (let i = 0; i < 12; i++) add(`<circle cx="${f1(cx + rnd(-60, 60))}" cy="${f1(cy + rnd(8, 40))}" r="${f1(rnd(1, 2.2))}" fill="#9d9a8e"/>`);
    for (let i = 0; i < 3; i++) g.clump(rnd(15, W - 15), g.R() < 0.5 ? rnd(10, 30) : rnd(H - 30, H - 10), 0.9);
  } else {
    // Map style: hachure strokes radiating down from the summit, which carries a survey marker.
    g.meadow();
    add(`<path d="${smooth(g.blob(cx, cy, 52, 46, 9))}" fill="#b8c477" opacity=".45"/>`);
    for (let ring = 0; ring < 3; ring++) {
      const r0 = 18 + ring * 16;
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + ring * 0.12, x = cx + Math.cos(a) * r0, y = cy + Math.sin(a) * r0 * 0.88;
        add(`<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x + Math.cos(a) * 9)}" y2="${f1(y + Math.sin(a) * 8)}" stroke="#5d5a3c" stroke-width="${1.8 - ring * 0.4}" stroke-linecap="round" opacity=".55"/>`);
      }
    }
    add(`<path d="M${f1(cx)} ${f1(cy - 7)} l6 10 h-12z" fill="#fff" stroke="#3a3a30" stroke-width="1.4"/><circle cx="${f1(cx)}" cy="${f1(cy)}" r="1.6" fill="#3a3a30"/>`);
    g.rocks(cx + rnd(-30, 30), cy + rnd(25, 35), 3, 0.8);
    for (let i = 0; i < 3; i++) { const a = rnd(0, Math.PI * 2); g.clump(cx + Math.cos(a) * 62, cy + Math.sin(a) * 58, 0.85); }
  }
}

// ------------------------------------------------------------------ river
// A stream across the tile. ends are the points on the tile edge where the river meets its
// neighbours, so it flows unbroken from tile to tile; without them it runs straight across.
function river(g, feat, ends) {
  const { W, H, R, add } = g;
  let P = ends && ends.length >= 2 ? ends.slice(0, 2) : null;
  if (!P) { const y0 = H * (0.42 + R() * 0.16); P = [[0, y0], [W, y0]]; }
  const inward = ([x, y]) => (x <= 0.5 ? [1, 0] : x >= W - 0.5 ? [-1, 0] : y <= 0.5 ? [0, 1] : [0, -1]);
  const k = W * 0.42, [a, b] = P, na = inward(a), nb = inward(b);
  const c1 = [a[0] + na[0] * k, a[1] + na[1] * k], c2 = [b[0] + nb[0] * k, b[1] + nb[1] * k];
  const bez = (t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * b[i]); };
  // Meander: big S-bends that fade out at the tile edges so the river meets its neighbours cleanly.
  const ph = R() * 6, amp = 14 + R() * 20, cyc = 0.45 + R() * 0.7, dir = R() < 0.5 ? -1 : 1, ph2 = R() * 6;
  const N = 40, P2 = [], HW = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, [x, y] = bez(t), [x2, y2] = bez(Math.min(1, t + 0.01)), [x1, y1] = bez(Math.max(0, t - 0.01));
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, taper = Math.sin(Math.PI * t) ** 2;
    const w = dir * taper * (amp * Math.sin(Math.PI * 2 * cyc * t + ph) + 2 * Math.sin(t * 9 + ph2));
    P2.push([f1(x - (dy / len) * w), f1(y + (dx / len) * w)]);
    HW.push(11 + taper * (3.5 * Math.sin(t * 11 + ph2) + 2));
  }
  // extend a little past each edge so neighbouring tiles overlap seamlessly
  P2.unshift([a[0] - na[0] * 6, a[1] - na[1] * 6]); HW.unshift(11);
  P2.push([b[0] - nb[0] * 6, b[1] - nb[1] * 6]); HW.push(11);
  const side = (extra, sgn) => P2.map((p, i) => {
    const q = P2[Math.min(P2.length - 1, i + 1)], o = P2[Math.max(0, i - 1)], dx = q[0] - o[0], dy = q[1] - o[1], len = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / len) * (HW[i] + extra) * sgn, p[1] + (dx / len) * (HW[i] + extra) * sgn];
  });
  const band = (extra) => `M${side(extra, 1).map((p) => f1(p[0]) + ',' + f1(p[1])).join(' L')} L${side(extra, -1).reverse().map((p) => f1(p[0]) + ',' + f1(p[1])).join(' L')}Z`;
  const d = 'M' + P2.map((p) => p.join(',')).join(' L');
  add(`<path d="${band(7)}" fill="#6c8a3e" opacity=".75"/><path d="${band(3.5)}" fill="#8a7a52" opacity=".7"/><path d="${band(0)}" fill="#4f9fb0"/><path d="${band(-6)}" fill="#5fb0bf" opacity=".6"/><path d="${d}" stroke="#a9dbe2" stroke-width="3" fill="none" stroke-dasharray="10 16" stroke-linecap="round" opacity=".8"/>`);
  // sand bar or small island on some tiles
  if (R() < 0.45 && !feat.includes('bridge')) {
    const i = 14 + Math.floor(R() * 12), [ix, iy] = P2[i], [qx, qy] = P2[i + 1], an = (Math.atan2(qy - iy, qx - ix) * 180) / Math.PI;
    add(`<ellipse cx="${ix}" cy="${iy}" rx="9" ry="3.6" transform="rotate(${f1(an)} ${ix} ${iy})" fill="#c8b98a"/><ellipse cx="${ix}" cy="${iy}" rx="5" ry="2.2" transform="rotate(${f1(an)} ${ix} ${iy})" fill="#7e9a48"/>`);
  }
  // trees along the banks
  for (let i = 0; i < 3; i++) {
    const q = P2[5 + Math.floor(R() * 30)], sd = R() < 0.5 ? -1 : 1, tx = q[0] + sd * 26, ty = q[1] + sd * 22;
    if (P2.every((p) => Math.hypot(p[0] - tx, p[1] - ty) > 26)) g.clump(tx, ty, 0.75, 3);
  }
  const [bx, by] = P2[21], [px, py] = P2[19], [qx, qy] = P2[23];
  const ang = (Math.atan2(qy - py, qx - px) * 180) / Math.PI;
  if (feat === 'bridge') add(`<g transform="rotate(${f1(ang)} ${bx} ${by})"><rect x="${bx - 9 + 3}" y="${by - 26 + 3}" width="18" height="52" fill="rgba(0,0,0,.3)"/><rect x="${bx - 9}" y="${by - 26}" width="18" height="52" fill="#a6a39b" stroke="#6b6861" stroke-width="2"/><line x1="${bx - 9}" y1="${by - 26}" x2="${bx - 9}" y2="${by + 26}" stroke="#7d7a72" stroke-width="3"/><line x1="${bx + 9}" y1="${by - 26}" x2="${bx + 9}" y2="${by + 26}" stroke="#7d7a72" stroke-width="3"/></g>`);
  if (feat === 'footbridge') { let s = `<g transform="rotate(${f1(ang + 8)} ${bx} ${by})">`; for (let i = -3; i <= 3; i++) s += `<rect x="${bx - 7}" y="${by + i * 7 - 3}" width="14" height="5" fill="#8a6a3d" stroke="#5e4524"/>`; add(s + '</g>'); }
}

const WATER = new Set(['river', 'bridge', 'footbridge']);
// Where each river tile's stream meets the neighbouring river tiles, in the tile's own unrotated
// coordinates. pos holds each tile's top left corner on the unrotated board. A river that ends at
// a tile carries straight on through it to the far side.
export function riverEnds(tiles, pos, W, H) {
  const out = {};
  const wet = tiles.filter((t) => WATER.has(t.feat));
  for (const t of wet) {
    const p = pos[t.id], ends = [];
    for (const u of wet) {
      if (u === t) continue;
      const q = pos[u.id], dx = q.x - p.x, dy = q.y - p.y;
      if (Math.abs(dx) === W && Math.abs(dy) < H) ends.push([dx > 0 ? W : 0, (Math.max(0, dy) + Math.min(H, dy + H)) / 2]);
      else if (Math.abs(dy) === H && Math.abs(dx) < W) ends.push([(Math.max(0, dx) + Math.min(W, dx + W)) / 2, dy > 0 ? H : 0]);
    }
    if (ends.length === 1) ends.push([W - ends[0][0], H - ends[0][1]]);
    if (ends.length) out[t.id] = ends;
  }
  return out;
}

// ------------------------------------------------------------------ tile recipes
// One per printed tile, following its artwork.
const L = {
  // Open meadow with a ring of canvas tents.
  '1A': (g) => { g.meadow(); g.dirt(4); g.track([[0, 96], [40, 88], [75, 76], [150, 60]], 6); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.3; g.tent(75 + Math.cos(a) * 40, 75 + Math.sin(a) * 36, (a * 180) / Math.PI + 90); } g.clump(20, 22, 0.8, 3); },
  // Church and walled graveyard.
  '1B': (g) => {
    g.meadow(); g.dirt(3, '#b0a37c');
    const { add, rnd } = g, cx = 66, cy = 70, rot = -32 + rnd(-4, 4);
    add(`<polygon points="88,78 140,74 142,128 92,132" fill="#a9b47a" stroke="#8b8676" stroke-width="2.5"/>`);
    for (let i = 0; i < 12; i++) add(`<rect x="${98 + (i % 4) * 10}" y="${84 + Math.floor(i / 4) * 14}" width="6" height="8" fill="#b8b6ad" stroke="#7d7b73" stroke-width=".7"/>`);
    add(`<g transform="rotate(${rot} ${cx} ${cy})"><rect x="${cx - 50 + 3}" y="${cy - 12 + 4}" width="100" height="24" fill="rgba(0,0,0,.32)"/><rect x="${cx - 13 + 3}" y="${cy - 38 + 4}" width="26" height="74" fill="rgba(0,0,0,.32)"/><rect x="${cx - 50}" y="${cy - 12}" width="100" height="24" fill="#6f767f" stroke="#454a51"/><rect x="${cx - 13}" y="${cy - 38}" width="26" height="74" fill="#7c838c" stroke="#454a51"/><line x1="${cx - 50}" y1="${cy}" x2="${cx + 50}" y2="${cy}" stroke="#50565d" stroke-width="2"/><line x1="${cx}" y1="${cy - 38}" x2="${cx}" y2="${cy + 36}" stroke="#50565d" stroke-width="2"/><rect x="${cx + 44}" y="${cy - 10}" width="16" height="20" fill="#5f656d" stroke="#454a51"/></g>`);
    g.clump(18, 128, 0.9); g.clump(130, 20, 0.8, 3);
  },
  '2B': (g) => { g.meadow(); const f = g.j([[10, 10], [140, 12], [138, 140], [12, 138]], 4); hedgedField(g, f, 'plough', 'all', 0); g.hedge([[76, 12], [72, 75], [78, 138]], { trees: 0 }); g.tree(73, 74, 12); },
  // Woods with a small pond in a clearing.
  '3A': (g) => { g.ground('#6f8f3e', ['#5c7d34', '#8aa44c', '#a3ae62']); g.dirt(4, '#8f8a5e'); g.woods(16, [0, 0, 150, 60], [8, 13]); g.woods(14, [0, 95, 150, 150], [8, 13]); g.woods(5, [0, 55, 40, 100], [8, 12]); g.woods(4, [115, 55, 150, 100], [8, 12]); g.pond(72, 80, 15, 10); },
  // Ploughed field with a tractor left in it.
  '3B': (g) => { g.meadow(); g.field(g.j([[6, 6], [144, 6], [144, 144], [6, 144]], 3), 'plough', 0); g.tractor(98, 34, -20); g.bush(14, 140); },
  // Scattered copses over rough grass.
  '4A': (g) => { g.meadow(); g.dirt(5); for (let i = 0; i < 8; i++) g.clump(g.rnd(12, 138), g.rnd(12, 138), g.rnd(0.9, 1.4), Math.floor(g.rnd(3, 7))); },
  // Ripe wheat with a grass margin.
  '4B': (g) => { g.meadow(); g.field(g.j([[12, 10], [138, 12], [136, 138], [14, 136]], 3), 'wheat', 0); g.clump(136, 140, 0.8, 3); },
  // Farm field with a barn and shed on the lane at the side.
  '5A': (g) => { g.meadow(); g.dirt(3); hedgedField(g, g.j([[60, 8], [142, 10], [140, 142], [58, 140]], 3), 'plough', [0, 1, 2, 3], 2); g.track([[30, 0], [32, 70], [26, 150]], 7); g.hut(10, 48, 24, 16, 90); g.hut(14, 96, 18, 13, 84); g.clump(18, 18, 0.7, 3); },
  // Three sheds scattered among trees.
  '5B': (g) => { g.meadow(); g.dirt(5); g.hut(26, 22, 20, 14, 18); g.hut(98, 50, 18, 13, -12); g.hut(44, 104, 22, 14, 70); g.clump(110, 112, 1.1); g.clump(70, 60, 0.9, 3); g.clump(132, 18, 0.8, 3); g.bush(20, 76); },
  // Stone farmhouse in the corner of a big ploughed field.
  '6A': (g) => { g.meadow(); hedgedField(g, g.j([[8, 48], [142, 40], [140, 142], [10, 140]], 4), 'plough', 'all', 5); g.house(16, 10, 30, 18, -4); g.hut(100, 12, 18, 12, 8); g.clump(70, 22, 0.7, 2); },
  // Four sheds around a muddy yard.
  '6B': (g) => { g.meadow(); g.dirt(6, '#9b8d68'); g.hut(40, 14, 20, 14, 10); g.hut(102, 28, 18, 13, -20); g.hut(30, 96, 20, 13, 60); g.hut(96, 104, 22, 14, -8); g.clump(70, 70, 0.9, 4); g.clump(140, 80, 0.7, 3); g.bush(16, 60); },
  // A field cut diagonally by a hedge, ploughed below and grass above.
  '7A': (g) => { g.meadow(); const a = [12, 12], b = [140, 14], c = [138, 140], d = [12, 138], m1 = [12, 60], m2 = [138, 30]; g.field(g.j([a, b, m2, m1], 2), 'grass'); g.field(g.j([m1, m2, c, d], 2), 'plough', 15); g.hedge([a, b, c, d, a], { trees: 1 }); g.hedge([m1, [75, 52], m2], { trees: 0 }); },
  // Three huts in an open clearing.
  '7B': (g) => { g.meadow(); g.dirt(6, '#a28f64'); g.track([[150, 20], [90, 64], [40, 120], [20, 150]], 5); g.hut(92, 14, 20, 14, 25); g.hut(36, 82, 18, 13, -15); g.hut(88, 104, 22, 15, 40); g.clump(30, 22, 0.9); g.clump(130, 120, 0.7, 3); },
  // Grass field with a hedge running across it.
  '8A': (g) => { g.meadow(); const f = g.j([[10, 10], [140, 10], [140, 140], [10, 140]], 4); g.field(f, 'pasture', 30); g.hedge([...f, f[0]], { trees: 1 }); g.hedge([[10, 92], [80, 70], [140, 44]], { trees: 1 }); },
  // Village street with houses on both sides.
  '8B': (g) => { g.meadow(); g.track([[74, 0], [78, 50], [72, 100], [76, 150]], 26, '#a9a390'); g.dirt(3, '#9c9584'); for (let i = 0; i < 3; i++) { g.house(26, 10 + i * 46, 28, 20, g.rnd(-6, 6)); g.house(98, 14 + i * 44, 28, 20, g.rnd(-6, 6)); } },
  // Open meadow.
  '9B': (g) => { g.meadow(); g.dirt(7, '#a6905e'); g.bush(30, 120); },
  // Two sheds and copses.
  '10A': (g) => { g.meadow(); g.dirt(4); g.hut(30, 56, 20, 14, 80); g.hut(104, 96, 18, 13, -30); g.clump(90, 34, 1.1); g.clump(40, 122, 0.9); g.clump(128, 18, 0.7, 3); },
  // Wheat field to the edges.
  '10B': (g) => { g.meadow(); g.field(g.j([[4, 4], [146, 4], [146, 146], [4, 146]], 2), 'wheat', 90); g.clump(144, 8, 0.8, 3); },
  // Two lone sheds on open ground.
  '11A': (g) => { g.meadow(); g.dirt(5, '#a6905e'); g.hut(34, 22, 18, 12, -25); g.hut(52, 108, 22, 14, 65); g.clump(120, 60, 0.8, 3); },
  // Meadow with a single copse.
  '11B': (g) => { g.meadow(); g.dirt(5, '#a6905e'); g.clump(64, 58, 1.2, 5); },
  // Encampment of huts around a trampled clearing.
  '12A': (g) => { g.meadow(); g.add(`<path d="${smooth(g.blob(75, 75, 44, 40, 9))}" fill="#a49a80" opacity=".6"/>`); g.dirt(4, '#8f8670'); g.hut(22, 26, 20, 14, 70); g.hut(64, 14, 22, 14, 5); g.hut(108, 28, 20, 14, -60); g.hut(20, 98, 20, 14, 100); g.hut(62, 112, 22, 14, 10); g.hut(108, 104, 20, 14, 80); g.clump(140, 70, 0.7, 3); },
  // Trampled meadow with bare patches.
  '12B': (g) => { g.meadow(); g.dirt(10, '#9b7f55'); },
  // Large farmhouse with a barn above a hedged field.
  '13B': (g) => { g.meadow(); hedgedField(g, g.j([[10, 66], [140, 62], [138, 142], [12, 140]], 3), 'pasture', 'all', 10); g.house(30, 16, 58, 24, -2); g.house(30, 36, 18, 22, -2); g.hut(112, 18, 22, 30, 4); g.clump(8, 30, 0.7, 2); },
  // Farmhouse with an apple orchard and a small ploughed plot.
  '14B': (g) => { g.meadow(); g.house(84, 12, 52, 22, 0); g.hut(14, 12, 20, 14, 90); for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) g.tree(106 + c * 18 + g.rnd(-2, 2), 54 + r * 22, 6.5, ['#456a2c', '#5d8a38', '#9cc05a']); hedgedField(g, g.j([[10, 88], [88, 86], [88, 144], [10, 144]], 3), 'plough', [0, 1], 0); },
  // Hedged pasture.
  '15B': (g) => { g.meadow(); hedgedField(g, g.blob(75, 75, 64, 62, 7), 'pasture', 'all', 40); },
  // Two hedged fields, one ploughed.
  '16B': (g) => { g.meadow(); hedgedField(g, g.j([[10, 10], [142, 14], [140, 84], [8, 72]], 4), 'grass', 'all'); hedgedField(g, g.j([[8, 82], [140, 92], [142, 142], [10, 142]], 4), 'fallow', [0, 1, 3], -10); },
  // Dense woods.
  '17B': (g) => { g.ground('#56753a', ['#4c6a30', '#6e8e42']); g.woods(34, [0, 0, 150, 150], [9, 15]); },
  '18B': (g) => { g.ground('#56753a', ['#4c6a30', '#6e8e42']); g.woods(28, [0, 0, 150, 150], [10, 16]); g.woods(8, [0, 0, 150, 150], [6, 9]); },
};
// River tiles: meadow banks and the stream.
for (const id of ['13A', '14A', '15A', '17A', '18A']) L[id] = (g) => { g.meadow(); g.dirt(3); };
// Hills.
for (const id of ['2A', '9A', '16A']) L[id] = null;

const cache = new Map();
export function tileArt(t, W, H, ends) {
  const key = t.id + W + H + JSON.stringify(ends || '') + HILL_STYLE;
  if (cache.has(key)) return cache.get(key);
  const g = kit(t.id, W, H);
  const cid = 'tc' + t.id;
  g.add(`<clipPath id="${cid}"><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="6"/></clipPath><g clip-path="url(#${cid})">`);
  if (t.cover === 'hill') hill(g, HILL_STYLE);
  else if (L[t.id]) L[t.id](g);
  else { g.meadow(); if (t.cover >= 3) g.woods(26); }
  const feat = t.feat;
  if (WATER.has(feat)) river(g, feat, ends);
  g.add('</g>');
  cache.set(key, g.out);
  return g.out;
}
