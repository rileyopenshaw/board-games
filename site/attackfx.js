// Attack animations on the battle map, drawn into the board's effects layer (board units: a tile is 150).
// The attack plays while the dice roll; its strength follows the best die rolled (power 0.1 to 1).
// The dice roll first; then the attack plays, and onHit(k) fires as it reaches target k, for its result.
// Everything here is SVG plus the Web Animations API, so it runs the same in the game and in the lab page.

const NS = 'http://www.w3.org/2000/svg';
const rnd = (a, b) => a + Math.random() * (b - a);
const later = (ms) => new Promise((r) => setTimeout(r, ms));

// Glow filters, added once to the board's svg.
function defs(layer) {
  const svg = layer.ownerSVGElement;
  if (svg.querySelector('#afxGlow')) return;
  const d = document.createElementNS(NS, 'defs');
  d.innerHTML = `<filter id="afxGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="afxSoft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5"/></filter>
    <radialGradient id="afxFire"><stop offset="0" stop-color="#fffbe0"/><stop offset=".3" stop-color="#ffd25a"/><stop offset=".65" stop-color="#ff7a1f"/><stop offset="1" stop-color="#c2331a" stop-opacity="0"/></radialGradient>
    <radialGradient id="afxSmoke"><stop offset="0" stop-color="#5d574c" stop-opacity=".85"/><stop offset=".7" stop-color="#6e685c" stop-opacity=".55"/><stop offset="1" stop-color="#7a7466" stop-opacity="0"/></radialGradient>
    <radialGradient id="afxDust"><stop offset="0" stop-color="#b39d76" stop-opacity=".9"/><stop offset="1" stop-color="#b39d76" stop-opacity="0"/></radialGradient>
    <radialGradient id="afxFlash"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".4" stop-color="#fff3c0" stop-opacity=".8"/><stop offset="1" stop-color="#ffd36b" stop-opacity="0"/></radialGradient>`;
  svg.insertBefore(d, svg.firstChild);
}
function add(layer, markup, x = 0, y = 0) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('transform', `translate(${x},${y})`);
  g.setAttribute('pointer-events', 'none');
  g.innerHTML = markup;
  layer.appendChild(g);
  return g;
}
// Animate a node, then take away the group it lives in. Resolves when it is done.
function run(node, frames, opts, g) {
  const a = node.animate(frames, { fill: 'forwards', ...opts });
  return a.finished.catch(() => {}).then(() => (g || node).remove());
}
const dirOf = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1; return { dx: dx / L, dy: dy / L, L }; };
const star = (r, n = 8) => Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * Math.PI * 2, q = i % 2 ? r * 0.38 : r * rnd(0.8, 1.1); return `${(Math.cos(a) * q).toFixed(1)},${(Math.sin(a) * q).toFixed(1)}`; }).join(' ');

// A mortar round, nose to the right: a fat teardrop body with a brass band, a tail boom and fins,
// trailing a faint hot streak.
const SHELL = `<g transform="scale(1.35)"><path d="M-13 0H-30" stroke="rgba(255,214,120,.55)" stroke-width="3" stroke-linecap="round" filter="url(#afxGlow)"/>
  <path d="M-9 -1.6H-15V1.6H-9Z" fill="#2b2d25"/><path d="M-11 -1.4L-17 -6.5L-15.5 0L-17 6.5L-11 1.4Z" fill="#3a3c32" stroke="#141510" stroke-width=".8" stroke-linejoin="round"/>
  <path d="M12 0C12 -4.2 7 -6.4 1 -6.4C-4 -6.4 -8 -4.2 -9.5 -1.8V1.8C-8 4.2 -4 6.4 1 6.4C7 6.4 12 4.2 12 0Z" fill="#4a4d3f" stroke="#141510" stroke-width="1"/>
  <path d="M5.5 -5.6V5.6" stroke="#b8963c" stroke-width="1.6"/><path d="M9.5 -2.2C7 -4.6 3 -5.2 -2 -5" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1.2" stroke-linecap="round"/></g>`;

// ---------------------------------------------------------------- building blocks
// A glowing streak from a to b: a white-hot core in a coloured glow.
function tracer(layer, a, b, { delay = 0, dur = 200, width = 2.4, color = '#ffcf5a', dash = 24 } = {}) {
  const g = add(layer, `<g filter="url(#afxGlow)"><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" pathLength="100" stroke="${color}" stroke-width="${width * 2}" stroke-linecap="round" stroke-dasharray="${dash} 200" stroke-dashoffset="${dash}" opacity="0"/>
    <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" pathLength="100" stroke="#fffbe8" stroke-width="${width * 0.8}" stroke-linecap="round" stroke-dasharray="${dash} 200" stroke-dashoffset="${dash}" opacity="0"/></g>`);
  const fr = [{ strokeDashoffset: dash, opacity: 1 }, { strokeDashoffset: -100, opacity: 1, offset: 0.9 }, { strokeDashoffset: -100, opacity: 0 }];
  const [l1, l2] = g.firstChild.children;
  l1.animate(fr, { duration: dur, delay, fill: 'forwards' });
  return run(l2, fr, { duration: dur, delay }, g);
}
// A muzzle flash: a hot star that pops and is gone.
function muzzle(layer, p, { delay = 0, size = 11, rot = 0 } = {}) {
  const g = add(layer, `<g filter="url(#afxGlow)" transform="rotate(${rot})"><polygon points="${star(size)}" fill="#ffd45a"/><circle r="${size * 0.4}" fill="#fff"/></g>`, p.x, p.y);
  return run(g.firstChild, [{ transform: `rotate(${rot}deg) scale(0)`, opacity: 1 }, { transform: `rotate(${rot}deg) scale(1.15)`, opacity: 1, offset: 0.35 }, { transform: `rotate(${rot + 20}deg) scale(.4)`, opacity: 0 }], { duration: 150, delay }, g);
}
// Dirt kicked up where a bullet strikes: a spurt of clods and a puff of dust.
function spurt(layer, p, { delay = 0, size = 1 } = {}) {
  const jobs = [];
  const d = add(layer, `<circle r="${9 * size}" fill="url(#afxDust)"/>`, p.x, p.y);
  jobs.push(run(d.firstChild, [{ transform: 'scale(.2)', opacity: 1 }, { transform: `translate(${rnd(-3, 3)}px,-6px) scale(1.2)`, opacity: 0.85, offset: 0.35 }, { transform: `translate(${rnd(-6, 6)}px,-14px) scale(1.9)`, opacity: 0 }], { duration: 700, delay, easing: 'ease-out' }, d));
  for (let i = 0; i < 4; i++) {
    const c = add(layer, `<circle r="${rnd(1.2, 2.2) * size}" fill="#4e3b26"/>`, p.x, p.y);
    const dx = rnd(-10, 10) * size, up = rnd(10, 22) * size;
    jobs.push(run(c.firstChild, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${dx * 0.6}px,${-up}px)`, opacity: 1, offset: 0.5 }, { transform: `translate(${dx}px,${-up * 0.3}px)`, opacity: 0 }], { duration: 480, delay, easing: 'ease-out' }, c));
  }
  return Promise.all(jobs);
}
function sparks(layer, p, { n = 6, dist = 22, delay = 0, color = '#ffd45a' } = {}) {
  const g = add(layer, `<g filter="url(#afxGlow)">${Array.from({ length: n }, () => `<circle r="${rnd(1.2, 2.4)}" fill="${color}"/>`).join('')}</g>`, p.x, p.y);
  const kids = [...g.firstChild.children];
  return Promise.all(kids.map((c) => { const a = rnd(0, Math.PI * 2), d = rnd(dist * 0.5, dist); return c.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 6}px)`, opacity: 0 }], { duration: rnd(300, 520), delay, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}); })).then(() => g.remove());
}
// A big word that slams onto the map above a token, then lifts away.
function stamp(layer, p, text, { color = '#c0281b', size = 26, tilt = -6, dy = -44, delay = 0 } = {}) {
  const g = add(layer, `<text text-anchor="middle" class="afx-stamp" style="fill:${color};font-size:${size}px">${text}</text>`, p.x, p.y + dy);
  return run(g.firstChild, [{ transform: `scale(2.6) rotate(${tilt * 2}deg)`, opacity: 0 }, { transform: `scale(.92) rotate(${tilt}deg)`, opacity: 1, offset: 0.12 }, { transform: `scale(1) rotate(${tilt}deg)`, opacity: 1, offset: 0.2 }, { transform: `translateY(0) rotate(${tilt}deg)`, opacity: 1, offset: 0.78 }, { transform: `translateY(-14px) rotate(${tilt}deg)`, opacity: 0 }], { duration: 1500, delay, easing: 'cubic-bezier(.2,1.4,.4,1)' }, g);
}

// ---------------------------------------------------------------- camera
// Punch the view in on a point and back out. The board's svg scales around that point.
export function camera(layer, pt, { scale = 1.25, dur = 1300, delay = 0 } = {}) {
  const svg = layer && layer.ownerSVGElement;
  if (!svg || !pt) return;
  const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
  if (!r.width || !vb.width) return;
  const k = Math.min(r.width / vb.width, r.height / vb.height);
  const ox = (r.width - vb.width * k) / 2 + (pt.x - vb.x) * k, oy = (r.height - vb.height * k) / 2 + (pt.y - vb.y) * k;
  svg.style.transformOrigin = `${ox}px ${oy}px`;
  svg.animate([{ transform: 'scale(1)' }, { transform: `scale(${scale})`, offset: 0.28 }, { transform: `scale(${scale * 1.02})`, offset: 0.8 }, { transform: 'scale(1)' }], { duration: dur, delay, easing: 'cubic-bezier(.3,.7,.3,1)' });
}

// ---------------------------------------------------------------- the attacks
// Sniper: the whole view becomes a rifle scope. It sways onto the target, steadies on a breath,
// the shot cracks with a flash and a kick of the scope, and a streak of light hits home.
function sniper(layer, { a, t, r, power, dur, onHit, hit = true }) {
  const svg = layer.ownerSVGElement, vb = svg.viewBox.baseVal;
  // The scope opens wide and closes in on the target: the better the roll, the tighter it ends.
  const hole = r * (2.4 - power * 1.25), start = (r * 4.6) / hole, big = Math.max(vb.width, vb.height) * 2;
  // Where the crosshair settles: a poor roll is off centre. A hit still lands on the token; a miss
  // settles beside it, and that is where the bullet strikes.
  const ang = rnd(0, Math.PI * 2), off = hit ? Math.min((1 - power) * r * 0.9, r * 0.6) : r * (1.25 + (1 - power) * 0.9);
  const aim = { x: t.x + Math.cos(ang) * off, y: t.y + Math.sin(ang) * off };
  camera(layer, aim, { scale: 1.25 + power * 0.25, dur: dur + 700 });
  const g = add(layer, `<g class="afx-scope"><circle r="${hole + big / 2}" fill="none" stroke="#050605" stroke-opacity=".86" stroke-width="${big}"/>
    <circle r="${hole}" fill="rgba(160,200,255,.06)" stroke="#111" stroke-width="5"/><circle r="${hole - 4}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="2"/>
    <path d="M${-hole} 0H${-hole * 0.12}M${hole * 0.12} 0H${hole}M0 ${-hole}V${-hole * 0.12}M0 ${hole * 0.12}V${hole}" stroke="#0b0b0b" stroke-width="1.6"/>
    <path d="M${-hole} 0H${-hole * 0.55}M${hole * 0.55} 0H${hole}M0 ${hole * 0.55}V${hole}" stroke="#0b0b0b" stroke-width="5"/>
    ${[0.25, 0.4].map((q) => `<path d="M${-hole * q} -3V3M${hole * q} -3V3M-3 ${hole * q}H3" stroke="#0b0b0b" stroke-width="1.4"/>`).join('')}
    <circle r="1.8" fill="#e0231c"/></g>`, aim.x, aim.y);
  const s = g.firstChild, ox = -hole * 1.1, oy = hole * 0.8;
  const z = (u) => start + (1 - start) * u; // scale along the way, from wide to the final size
  const sway = [{ transform: `translate(${ox}px,${oy}px) scale(${z(0)})`, opacity: 0 }, { transform: `translate(${ox * 0.5}px,${oy * 0.2}px) scale(${z(0.15)})`, opacity: 1, offset: 0.18 }, { transform: `translate(${hole * 0.35}px,${-hole * 0.25}px) scale(${z(0.45)})`, offset: 0.4 }, { transform: `translate(${-hole * 0.12}px,${hole * 0.1}px) scale(${z(0.75)})`, offset: 0.58 }, { transform: `translate(2px,-1px) scale(${z(0.95)})`, offset: 0.72 }, { transform: 'translate(0,0) scale(1)', offset: 0.8 }, { transform: 'translate(0,-9px) scale(1.04)', offset: 0.84 }, { transform: 'translate(0,0) scale(1)', offset: 0.92 }, { transform: 'translate(0,0) scale(1)', opacity: 1 }];
  s.animate(sway, { duration: dur, fill: 'forwards', easing: 'ease-in-out' });
  later(dur * 0.8).then(() => {
    const fl = add(layer, `<rect x="${vb.x - 50}" y="${vb.y - 50}" width="${vb.width + 100}" height="${vb.height + 100}" fill="#fffbe6"/>`);
    run(fl.firstChild, [{ opacity: 0.55 }, { opacity: 0 }], { duration: 160 }, fl);
    const from = { x: aim.x - (t.x - a.x) * 0.25, y: aim.y - (t.y - a.y) * 0.25 };
    tracer(layer, from, aim, { dur: 120, width: 2.2 + power * 2, dash: 60, color: '#fff1b8' });
    if (!hit) later(110).then(() => { spurt(layer, aim, { size: 1.3 }); sparks(layer, aim, { n: 5, dist: 14 }); });
    muzzle(layer, a, { size: 14 });
    later(120).then(() => onHit && onHit(0));
  });
  return later(dur + 250).then(() => run(s, [{ opacity: 1 }, { opacity: 0 }], { duration: 320 }, g));
}

// Riflemen and scouts: a ragged volley from the squad. Each rifle flashes, a tracer whips across,
// and dirt spurts around the target; a better roll is more shots, grouped tighter.
function rifles(layer, { a, t, r, power, dur, onHit }) {
  const n = 4 + Math.round(power * 6), spread = r * (1.8 - power * 0.9), { dx, dy } = dirOf(a, t), rot = (Math.atan2(dy, dx) * 180) / Math.PI;
  camera(layer, t, { scale: 1.08 + power * 0.14, dur: dur + 500 });
  const jobs = [];
  for (let i = 0; i < n; i++) {
    const d = (i * dur * 0.72) / n + rnd(0, 50);
    const src = { x: a.x + rnd(-14, 14) + dx * 10, y: a.y + rnd(-14, 14) + dy * 10 };
    const dst = { x: t.x + rnd(-spread, spread), y: t.y + rnd(-spread, spread) };
    jobs.push(muzzle(layer, src, { delay: d, size: 9, rot }), tracer(layer, src, dst, { delay: d, dur: 210 }), spurt(layer, dst, { delay: d + 190, size: 0.8 + power * 0.4 }));
    if (Math.random() < 0.35) jobs.push(sparks(layer, dst, { n: 4, dist: 16, delay: d + 190 }));
  }
  // The result lands with the last shot.
  later(dur * 0.72 + 200).then(() => onHit && onHit(0));
  return Promise.all(jobs);
}

// Machine gun: a long hammering burst. Glowing tracers pour out, the strikes stitch a line of dust
// across the target, brass spills from the gun, and the view trembles.
function machineGun(layer, { a, t, r, power, dur, suppress, onHit }) {
  const n = 14 + Math.round(power * 18), { dx, dy } = dirOf(a, t), px = -dy, py = dx, w = r * (1.4 + power * 0.6), rot = (Math.atan2(dy, dx) * 180) / Math.PI;
  camera(layer, t, { scale: 1.1 + power * 0.15, dur: dur + 500 });
  const jobs = [];
  const gun = { x: a.x + dx * 14, y: a.y + dy * 14 };
  for (let i = 0; i < n; i++) {
    const d = (i * dur * 0.85) / n;
    const sw = Math.sin((i / (n - 1)) * Math.PI * 1.5);
    const dst = { x: t.x + px * w * sw + rnd(-6, 6), y: t.y + py * w * sw + rnd(-6, 6) };
    jobs.push(tracer(layer, gun, dst, { delay: d, dur: 170, width: 2.2, color: i % 3 ? '#ffcf5a' : '#ff8a3a', dash: 16 }));
    if (i % 2 === 0) jobs.push(muzzle(layer, gun, { delay: d, size: 10, rot }));
    jobs.push(spurt(layer, dst, { delay: d + 150, size: suppress ? 0.9 : 0.75 }));
    const b = add(layer, '<rect x="-2.5" y="-1.2" width="5" height="2.4" rx="1" fill="#e0b040"/>', a.x + px * 10, a.y + py * 10);
    jobs.push(run(b.firstChild, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${px * rnd(12, 24)}px,${py * rnd(12, 24) - 16}px) rotate(${rnd(200, 500)}deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(${px * rnd(18, 30)}px,${py * rnd(18, 30) - 4}px) rotate(${rnd(500, 700)}deg)`, opacity: 0 }], { duration: 520, delay: d }, b));
  }
  // The burst shakes the view.
  const svg = layer.ownerSVGElement;
  const frames = Array.from({ length: 9 }, (_, i) => ({ translate: i === 8 ? '0px 0px' : `${rnd(-2, 2) * (1 + power)}px ${rnd(-2, 2) * (1 + power)}px` }));
  svg.animate(frames, { duration: dur * 0.85, easing: 'linear' });
  later(dur * 0.8).then(() => onHit && onHit(0));
  return Promise.all(jobs);
}

// Mortar: shells thump out of the tube, then fall on the target out of the sky with a hot streak,
// their shadows racing in. Each lands as its die does: flash, fireball, a plume of earth, a shock
// ring along the ground, embers, debris and a column of smoke, leaving a scorched crater.
function volley(layer, { a, targets, dur, shake, onHit }) {
  const fall = dur * 0.92, best = Math.max(...targets.map((t) => t.power));
  const cx = targets.reduce((s, t) => s + t.x, 0) / targets.length, cy = targets.reduce((s, t) => s + t.y, 0) / targets.length;
  camera(layer, { x: cx, y: cy }, { scale: 1.12 + best * 0.2, dur: dur + 900 });
  const jobs = targets.map((t, i) => {
    const d = i * 130, p = t.power, x = t.x + rnd(-8, 8), y = t.y + rnd(-8, 8), lj = [];
    // The launch, at the tube.
    lj.push(muzzle(layer, a, { delay: d, size: 16, rot: -90 }));
    const ring = add(layer, '<circle r="8" fill="none" stroke="#fff" stroke-width="3"/>', a.x, a.y);
    lj.push(run(ring.firstChild, [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(4.5)', opacity: 0 }], { duration: 450, delay: d }, ring));
    const sm = add(layer, '<circle r="12" fill="url(#afxSmoke)"/>', a.x, a.y);
    lj.push(run(sm.firstChild, [{ transform: 'scale(.4)', opacity: 0.9 }, { transform: 'translate(6px,-34px) scale(2.4)', opacity: 0 }], { duration: 1300, delay: d, easing: 'ease-out' }, sm));
    // The flight: the round leaves the tube and arcs high over the map to the target, nose turning
    // to follow its path and swelling at the top of the arc as it comes overhead. Its shadow runs
    // along the ground beneath it and tightens as it drops.
    const dist = Math.hypot(x - a.x, y - a.y), apexY = Math.min(a.y, y) - (90 + dist * 0.45), mx = (a.x + x) / 2;
    const at = (u) => { const q = 1 - u; return { x: q * q * a.x + 2 * q * u * mx + u * u * x, y: q * q * a.y + 2 * q * u * apexY + u * u * y }; };
    const frames = [], shadowFr = [];
    for (let k = 0; k <= 24; k++) {
      const u = k / 24, p0 = at(Math.max(0, u - 0.02)), p1 = at(Math.min(1, u + 0.02)), pt = at(u);
      const ang = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI, h = Math.sin(Math.PI * u);
      frames.push({ transform: `translate(${pt.x}px,${pt.y}px) rotate(${ang}deg) scale(${1 + h * 0.6})`, opacity: k === 0 ? 0 : 1 });
      shadowFr.push({ transform: `translate(${a.x + (x - a.x) * u}px,${a.y + (y - a.y) * u + 4}px) scale(${0.35 + (1 - h) * 0.65 * (0.6 + p * 0.5)})`, opacity: 0.15 + (1 - h) * 0.55 });
    }
    const sh = add(layer, `<g>${SHELL}</g>`);
    lj.push(run(sh.firstChild, frames, { duration: fall, delay: d + 60, easing: 'cubic-bezier(.35,.1,.65,1)' }, sh));
    const shadow = add(layer, '<ellipse rx="16" ry="7" fill="rgba(0,0,0,.5)" filter="url(#afxSoft)"/>');
    lj.push(run(shadow.firstChild, shadowFr, { duration: fall, delay: d + 60, easing: 'cubic-bezier(.35,.1,.65,1)' }, shadow));
    lj.push(later(d + 60 + fall).then(() => { const im = impact(layer, { x, y }, p, shake); later(90).then(() => onHit && onHit(i)); return im; }));
    return Promise.all(lj);
  });
  return Promise.all(jobs);
}
function impact(layer, p, power, shake) {
  const s = 0.75 + power * 0.95, jobs = [];
  // The crater stays a while, then fades.
  const cr = add(layer, `<ellipse rx="${20 * s}" ry="${11 * s}" fill="#2c2219" opacity=".75" filter="url(#afxSoft)"/><ellipse rx="${11 * s}" ry="${6 * s}" fill="#15110c" opacity=".7"/>`, p.x, p.y + 6);
  cr.animate([{ transform: 'scale(.2)' }, { transform: 'scale(1)' }], { duration: 180, fill: 'forwards' });
  later(6000).then(() => run(cr, [{ opacity: 1 }, { opacity: 0 }], { duration: 1500 }));
  // The flash, lighting the ground.
  const fl = add(layer, `<circle r="${70 * s}" fill="url(#afxFlash)"/>`, p.x, p.y);
  jobs.push(run(fl.firstChild, [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], { duration: 300, easing: 'ease-out' }, fl));
  // The shock ring, flattened along the ground.
  const ring = add(layer, `<ellipse rx="${24 * s}" ry="${13 * s}" fill="none" stroke="#fff6d8" stroke-width="5"/>`, p.x, p.y + 4);
  jobs.push(run(ring.firstChild, [{ transform: 'scale(.3)', opacity: 1, strokeWidth: 6 }, { transform: `scale(${3 + power * 1.5})`, opacity: 0, strokeWidth: 0.5 }], { duration: 560, easing: 'ease-out' }, ring));
  // A plume of earth thrown up.
  for (let i = 0; i < 7 + Math.round(power * 6); i++) {
    const ang = rnd(-Math.PI * 0.85, -Math.PI * 0.15), len = rnd(22, 40) * s, wd = rnd(3, 6) * s;
    const g = add(layer, `<polygon points="${-wd},0 ${wd},0 0,${-len}" fill="${i % 3 ? '#4a3622' : '#6b5134'}"/>`, p.x, p.y);
    const deg = (ang * 180) / Math.PI + 90;
    jobs.push(run(g.firstChild, [{ transform: `rotate(${deg}deg) scaleY(.1)`, opacity: 1 }, { transform: `rotate(${deg}deg) scaleY(1)`, opacity: 1, offset: 0.35 }, { transform: `rotate(${deg}deg) translateY(10px) scaleY(.6)`, opacity: 0 }], { duration: 750, easing: 'ease-out' }, g));
  }
  // The fireball: a cluster of hot billows that swell, rise and darken.
  for (let i = 0; i < 5 + Math.round(power * 3); i++) {
    const ox = rnd(-12, 12) * s, oy = rnd(-10, 4) * s, rr = rnd(12, 20) * s;
    const g = add(layer, `<circle r="${rr}" fill="url(#afxFire)"/>`, p.x + ox, p.y + oy);
    jobs.push(run(g.firstChild, [{ transform: 'scale(.2)', opacity: 1 }, { transform: `translateY(${-6 * s}px) scale(1.15)`, opacity: 1, offset: 0.3 }, { transform: `translateY(${-22 * s}px) scale(1.5)`, opacity: 0 }], { duration: rnd(550, 800), delay: i * 25, easing: 'ease-out' }, g));
  }
  // Embers and debris.
  jobs.push(sparks(layer, p, { n: 8 + Math.round(power * 10), dist: 50 * s }));
  for (let i = 0; i < 8 + Math.round(power * 8); i++) {
    const ang = rnd(0, Math.PI * 2), dist = rnd(30, 55) * s;
    const b = add(layer, `<rect x="-2.5" y="-1.5" width="${rnd(3, 7)}" height="${rnd(2, 4)}" fill="${i % 3 ? '#3e3125' : '#1f1a14'}"/>`, p.x, p.y);
    jobs.push(run(b.firstChild, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(ang) * dist * 0.6}px,${Math.sin(ang) * dist * 0.6 - 34 * s}px) rotate(220deg)`, opacity: 1, offset: 0.45 }, { transform: `translate(${Math.cos(ang) * dist}px,${Math.sin(ang) * dist}px) rotate(420deg)`, opacity: 0 }], { duration: rnd(800, 1150), easing: 'ease-out' }, b));
  }
  // A column of smoke that hangs and drifts.
  for (let i = 0; i < 4; i++) {
    const m = add(layer, `<circle r="${14 * s}" fill="url(#afxSmoke)"/>`, p.x + (i - 1.5) * 8, p.y - 4);
    jobs.push(run(m.firstChild, [{ transform: 'translate(0,0) scale(.4)', opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { transform: `translate(${16 + i * 7}px,${-70 - i * 18}px) scale(2.6)`, opacity: 0 }], { duration: 2800, delay: 150 + i * 110, easing: 'ease-out' }, m));
  }
  if (power >= 0.9) {
    later(180).then(() => { const g2 = add(layer, `<circle r="${16 * s}" fill="url(#afxFire)"/>`, p.x + rnd(-18, 18), p.y + rnd(-12, 8)); run(g2.firstChild, [{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.4)', opacity: 0 }], { duration: 500 }, g2); });
  }
  if (shake) shake(power);
  return Promise.all(jobs);
}

// The attack that goes with the attacker's unit type. o: { a, t, r, power, dur, kind }.
export function attackFx(layer, type, o) {
  if (!layer) return Promise.resolve();
  defs(layer);
  if (type === 'Sniper') return sniper(layer, o);
  if (type === 'MachineGunner') return machineGun(layer, { ...o, suppress: o.kind === 'suppress' });
  return rifles(layer, o);
}
export function blastFx(layer, o) {
  if (!layer) return Promise.resolve();
  defs(layer);
  return volley(layer, o);
}

// ---------------------------------------------------------------- results
// res: 'miss', 'hit', 'supp' (newly suppressed) or 'supp0' (already suppressed). tk is the target's
// token; from is where the attack came from, so a hit can knock the token back.
export function resultFx(layer, tk, { res, pt, r, power, from }) {
  if (!layer || !pt) return;
  defs(layer);
  const { dx, dy } = from ? dirOf(from, pt) : { dx: 0, dy: -1 };
  if (res === 'miss') {
    for (let i = 0; i < 3; i++) { const ang = rnd(0, Math.PI * 2), d = r * rnd(1.15, 1.6); spurt(layer, { x: pt.x + Math.cos(ang) * d, y: pt.y + Math.sin(ang) * d }, { delay: i * 80, size: 0.9 }); }
    if (tk) tk.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${-dy * 3}px,${dx * 3 - 3}px)` }, { transform: 'translate(0,0)' }], { duration: 380, easing: 'ease-out' });
    stamp(layer, pt, 'Miss', { color: '#4b4a40', size: 20, tilt: 4, dy: -r - 14 });
    return;
  }
  if (res === 'hit') {
    const k = 0.6 + power * 0.6;
    const g = add(layer, `<g filter="url(#afxGlow)"><polygon points="${star(r * 1.1, 10)}" fill="#fff2b0"/></g><circle r="${r}" fill="none" stroke="#e8402a" stroke-width="6"/>`, pt.x, pt.y);
    const [st, ring] = g.children;
    st.animate([{ transform: 'scale(.2) rotate(0)', opacity: 1 }, { transform: `scale(${k}) rotate(15deg)`, opacity: 1, offset: 0.3 }, { transform: `scale(${k * 1.2}) rotate(25deg)`, opacity: 0 }], { duration: 380, fill: 'forwards' });
    run(ring, [{ transform: 'scale(.8)', opacity: 1 }, { transform: `scale(${1.8 + power})`, opacity: 0, strokeWidth: 1 }], { duration: 520, easing: 'ease-out' }, g);
    sparks(layer, pt, { n: 8 + Math.round(power * 8), dist: r * (1.6 + power), color: '#ffcf5a' });
    if (tk) {
      const kb = 6 + power * 10;
      tk.animate([{ transform: 'translate(0,0) rotate(0)', filter: 'none' }, { transform: `translate(${dx * kb}px,${dy * kb}px) rotate(${dx > 0 ? 12 : -12}deg)`, filter: 'brightness(2) sepia(1) hue-rotate(-30deg) saturate(5)', offset: 0.15 }, { transform: `translate(${-dx * 3}px,${-dy * 3}px) rotate(${dx > 0 ? -5 : 5}deg)`, offset: 0.45 }, { transform: 'translate(0,0) rotate(0)', filter: 'none' }], { duration: 650, easing: 'ease-out' });
    }
    stamp(layer, pt, 'Hit', { color: '#c0281b', size: 24 + power * 12, tilt: -7, dy: -r - 16 });
    return;
  }
  // Suppressing fire: a cloud of dust settles over the unit as it ducks, greyed and pinned down.
  const cl = add(layer, Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2; return `<circle cx="${(Math.cos(a) * r * 0.7).toFixed(1)}" cy="${(Math.sin(a) * r * 0.5).toFixed(1)}" r="${r * 0.7}" fill="url(#afxDust)"/>`; }).join(''), pt.x, pt.y);
  run(cl, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.3 }, { transform: 'scale(1.5) translateY(-6px)', opacity: 0 }], { duration: 1300, easing: 'ease-out' });
  if (tk) tk.animate([{ transform: 'scale(1)', filter: 'none' }, { transform: 'scale(.8)', filter: 'brightness(.45) grayscale(.7)', offset: 0.25 }, { transform: 'scale(.86)', filter: 'brightness(.6) grayscale(.6)', offset: 0.7 }, { transform: 'scale(1)', filter: 'none' }], { duration: 1100, easing: 'ease-out' });
  stamp(layer, pt, res === 'supp' ? 'Suppressed' : 'Still pinned', { color: '#3b4a55', size: res === 'supp' ? 22 : 17, tilt: -4, dy: -r - 14 });
}
