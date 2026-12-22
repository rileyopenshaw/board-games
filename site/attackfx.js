// Attack animations on the battle map, drawn into the board's effects layer (board units: a tile is 150).
// The attack itself plays while the dice roll; its strength follows the best die rolled (power 0.1 to 1).
// The result (miss, hit, suppressed) plays on the target as soon as its dice land.

const NS = 'http://www.w3.org/2000/svg';
const rnd = (a, b) => a + Math.random() * (b - a);

function add(layer, markup, x = 0, y = 0) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('transform', `translate(${x},${y})`);
  g.setAttribute('pointer-events', 'none');
  g.innerHTML = markup;
  layer.appendChild(g);
  return g;
}
// Animate a node, then take it away. Resolves when it is done.
function run(node, frames, opts) {
  const a = node.animate(frames, { fill: 'forwards', ...opts });
  return a.finished.catch(() => {}).then(() => node.remove());
}
const later = (ms) => new Promise((r) => setTimeout(r, ms));

// A streak of light from one point to another.
function tracer(layer, a, b, { delay = 0, dur = 220, width = 2.5, color = '#fff3c4', dash = 22 } = {}) {
  const g = add(layer, `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" pathLength="100" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${dash} 200" stroke-dashoffset="${dash}" opacity="0"/>`);
  return run(g.firstChild, [{ strokeDashoffset: dash, opacity: 1 }, { strokeDashoffset: -100, opacity: 1, offset: 0.85 }, { strokeDashoffset: -100, opacity: 0 }], { duration: dur, delay, easing: 'linear' }).then(() => g.remove());
}
function flash(layer, p, { delay = 0, size = 7, color = '#ffd36b' } = {}) {
  const g = add(layer, `<circle r="${size}" fill="${color}"/>`, p.x, p.y);
  return run(g.firstChild, [{ transform: 'scale(0)', opacity: 1 }, { transform: 'scale(1)', opacity: 1, offset: 0.4 }, { transform: 'scale(.3)', opacity: 0 }], { duration: 160, delay }).then(() => g.remove());
}
function puff(layer, p, { delay = 0, size = 8, color = '#a08a66', rise = 8 } = {}) {
  const g = add(layer, `<circle r="${size}" fill="${color}"/>`, p.x, p.y);
  return run(g.firstChild, [{ transform: 'translate(0,0) scale(.2)', opacity: 0.9 }, { transform: `translate(0,${-rise}px) scale(1)`, opacity: 0.6, offset: 0.4 }, { transform: `translate(${rnd(-4, 4)}px,${-rise * 2}px) scale(1.5)`, opacity: 0 }], { duration: 650, delay, easing: 'ease-out' }).then(() => g.remove());
}
const unit = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1; return { dx: dx / L, dy: dy / L, L }; };

// ---------------------------------------------------------------- the attacks
// Sniper: a scope closes in on the target, the crosshair tightens, a glint where the sniper lies, then one shot.
function sniper(layer, { a, t, r, power, dur }) {
  const ring = r * 1.25, k = 0.55 + power * 0.45;
  const scope = add(layer, `<g class="afx-scope"><circle r="${ring}" fill="rgba(255,255,255,.08)" stroke="#111" stroke-width="3"/><circle r="${ring}" fill="none" stroke="#fff" stroke-width="1" opacity=".6"/>
    <path d="M${-ring * 1.7} 0H${-ring * 0.35}M${ring * 0.35} 0H${ring * 1.7}M0 ${-ring * 1.7}V${-ring * 0.35}M0 ${ring * 0.35}V${ring * 1.7}" stroke="#111" stroke-width="2"/><circle r="2.5" fill="#d33"/></g>`, t.x, t.y);
  const s = scope.firstChild;
  s.animate([{ transform: 'translate(-26px,18px) scale(2.6)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: `translate(0,0) scale(${1.15 - k * 0.3})` }], { duration: dur * 0.72, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
  later(dur * 0.62).then(() => flash(layer, a, { size: 9, color: '#fff' }));
  later(dur * 0.8).then(() => tracer(layer, a, t, { dur: 200, width: 2 + power * 2.5, dash: 30 }));
  later(dur * 0.8).then(() => flash(layer, a, { size: 10 }));
  return later(dur).then(() => run(s, [{ opacity: 1 }, { opacity: 0 }], { duration: 350 }).then(() => scope.remove()));
}

// Riflemen and scouts: a ragged volley of short tracers from the squad, dirt kicking up around the target.
function rifles(layer, { a, t, r, power, dur }) {
  const n = 3 + Math.round(power * 5), spread = r * (1.7 - power * 0.8);
  const jobs = [];
  for (let i = 0; i < n; i++) {
    const d = (i * dur * 0.7) / n + rnd(0, 60);
    const src = { x: a.x + rnd(-12, 12), y: a.y + rnd(-12, 12) };
    const dst = { x: t.x + rnd(-spread, spread), y: t.y + rnd(-spread, spread) };
    jobs.push(flash(layer, src, { delay: d }), tracer(layer, src, dst, { delay: d, dur: 240 }), puff(layer, dst, { delay: d + 220, size: 6 + power * 3 }));
  }
  return Promise.all(jobs);
}

// Machine gun: a fast stream of tracers that walks across the target, with brass flying off the gun.
function machineGun(layer, { a, t, r, power, dur, suppress }) {
  const n = 10 + Math.round(power * 14), { dx, dy } = unit(a, t), px = -dy, py = dx, w = r * (1.3 + power * 0.5);
  const jobs = [];
  for (let i = 0; i < n; i++) {
    const d = (i * dur * 0.85) / n;
    const s = -w + (2 * w * i) / (n - 1) + rnd(-4, 4);
    const dst = { x: t.x + px * s + rnd(-5, 5), y: t.y + py * s + rnd(-5, 5) };
    jobs.push(tracer(layer, a, dst, { delay: d, dur: 190, width: 2, color: i % 3 ? '#fff3c4' : '#ffb347', dash: 14 }));
    if (i % 2 === 0) jobs.push(puff(layer, dst, { delay: d + 170, size: 5 + power * 2, color: suppress ? '#b9ad94' : '#a08a66' }));
    const b = add(layer, '<rect x="-2" y="-1" width="4" height="2" fill="#d4a93c"/>', a.x + px * 8, a.y + py * 8);
    jobs.push(run(b.firstChild, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${px * rnd(10, 20)}px,${py * rnd(10, 20) - 14}px) rotate(${rnd(150, 400)}deg)`, opacity: 0 }], { duration: 420, delay: d }).then(() => b.remove()));
  }
  const m = add(layer, '<circle r="8" fill="#ffd36b"/>', a.x + dx * 12, a.y + dy * 12);
  jobs.push(run(m.firstChild, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0.2, transform: 'scale(.6)' }], { duration: 70, iterations: Math.round(n * 0.8), direction: 'alternate' }).then(() => m.remove()));
  return Promise.all(jobs);
}

// Mortar: each shell thumps out of the tube, arcs high over the map and lands as its die does:
// flash, fireball, shock ring, debris, smoke and a scorched crater. A higher roll is a bigger blast.
function volley(layer, { a, targets, dur, shake }) {
  const flight = dur * 0.82;
  const jobs = targets.map((t, i) => {
    const d = i * 140, p = t.power, x = t.x + rnd(-6, 6), y = t.y + rnd(-6, 6);
    // The launch: a ring and a puff of smoke at the tube.
    const ring = add(layer, '<circle r="6" fill="none" stroke="#fff" stroke-width="3"/>', a.x, a.y);
    const lj = [run(ring.firstChild, [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(5)', opacity: 0 }], { duration: 500, delay: d }).then(() => ring.remove()), puff(layer, a, { delay: d, size: 9, color: '#cfc6b4', rise: 18 })];
    // The flight, along a high arc, the shell swelling as it comes overhead; its shadow grows on the target.
    const apex = Math.min(a.y, y) - 170, mx = (a.x + x) / 2;
    const frames = [];
    for (let k = 0; k <= 16; k++) {
      const u = k / 16, q = 1 - u;
      const px = q * q * a.x + 2 * q * u * mx + u * u * x, py = q * q * a.y + 2 * q * u * apex + u * u * y;
      frames.push({ transform: `translate(${px}px,${py}px) scale(${1 + Math.sin(Math.PI * u) * 1.2})` });
    }
    const sh = add(layer, '<circle r="4" fill="#222" stroke="#fff" stroke-width="1"/>');
    lj.push(run(sh.firstChild, frames, { duration: flight, delay: d, easing: 'cubic-bezier(.3,0,.75,1)' }).then(() => sh.remove()));
    const shadow = add(layer, '<ellipse rx="16" ry="7" fill="rgba(0,0,0,.45)"/>', x, y + 4);
    lj.push(run(shadow.firstChild, [{ transform: 'scale(.05)', opacity: 0 }, { transform: 'scale(.3)', opacity: 0.3, offset: 0.5 }, { transform: `scale(${0.9 + p * 0.5})`, opacity: 0.6 }], { duration: flight, delay: d, easing: 'ease-in' }).then(() => shadow.remove()));
    lj.push(later(d + flight).then(() => impact(layer, { x, y }, p, shake)));
    return Promise.all(lj);
  });
  return Promise.all(jobs);
}
function impact(layer, p, power, shake) {
  const s = 0.8 + power * 0.9, jobs = [];
  // A scorched crater that stays a few seconds, then fades.
  const cr = add(layer, `<ellipse rx="${16 * s}" ry="${9 * s}" fill="#3b2f22" opacity=".7"/><ellipse rx="${10 * s}" ry="${5 * s}" fill="#1f1912" opacity=".6"/>`, p.x, p.y + 4);
  cr.animate([{ transform: 'scale(.2)' }, { transform: 'scale(1)' }], { duration: 160, fill: 'forwards' });
  later(5000).then(() => run(cr, [{ opacity: 1 }, { opacity: 0 }], { duration: 1200 }));
  const g = add(layer, `<circle class="b-flash" r="${30 * s}" fill="#fff8d8"/><circle class="b-fire" r="${26 * s}" fill="#ff9d3a"/><circle class="b-core" r="${14 * s}" fill="#ffe27a"/><circle class="b-ring" r="${20 * s}" fill="none" stroke="#fff" stroke-width="4"/>`, p.x, p.y);
  const [fl, fire, core, ring] = g.children;
  jobs.push(run(fl, [{ transform: 'scale(.3)', opacity: 0.95 }, { transform: 'scale(1.2)', opacity: 0 }], { duration: 240 }));
  jobs.push(run(fire, [{ transform: 'scale(.2)', fill: '#fff1b0' }, { transform: 'scale(1)', fill: '#ff8a2a', offset: 0.35 }, { transform: 'scale(1.25)', fill: '#b8401c', opacity: 0 }], { duration: 650, easing: 'ease-out' }));
  jobs.push(run(core, [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1)', opacity: 0.9, offset: 0.3 }, { transform: 'scale(.6)', opacity: 0 }], { duration: 450 }));
  jobs.push(run(ring, [{ transform: 'scale(.3)', opacity: 0.9, strokeWidth: 5 }, { transform: `scale(${2.6 + power})`, opacity: 0, strokeWidth: 0.5 }], { duration: 520, easing: 'ease-out' }));
  const nb = 8 + Math.round(power * 10);
  for (let i = 0; i < nb; i++) {
    const ang = rnd(0, Math.PI * 2), dist = rnd(25, 40 + power * 45);
    const b = add(layer, `<rect x="-2" y="-1.5" width="${rnd(3, 7)}" height="${rnd(2, 4)}" fill="${i % 3 ? '#5a4632' : '#2f2a22'}"/>`, p.x, p.y);
    jobs.push(run(b.firstChild, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(ang) * dist * 0.6}px,${Math.sin(ang) * dist * 0.6 - 30 * s}px) rotate(200deg)`, opacity: 1, offset: 0.45 }, { transform: `translate(${Math.cos(ang) * dist}px,${Math.sin(ang) * dist}px) rotate(380deg)`, opacity: 0 }], { duration: rnd(750, 1100), easing: 'ease-out' }).then(() => b.remove()));
  }
  for (let i = 0; i < 3; i++) {
    const m = add(layer, `<circle r="${11 * s}" fill="#8f877a"/>`, p.x + (i - 1) * 9, p.y);
    jobs.push(run(m.firstChild, [{ transform: 'translate(0,0) scale(.5)', opacity: 0 }, { opacity: 0.65, offset: 0.15 }, { transform: `translate(${14 + i * 6}px,${-60 - i * 14}px) scale(2.4)`, opacity: 0 }], { duration: 2400, delay: 100 + i * 90, easing: 'ease-out' }).then(() => m.remove()));
  }
  if (shake) shake(power);
  return Promise.all(jobs).then(() => g.remove());
}

// The attack that goes with the attacker's unit type. o: { a, t, r, power, dur, kind }.
export function attackFx(layer, type, o) {
  if (!layer) return Promise.resolve();
  if (type === 'Sniper') return sniper(layer, o);
  if (type === 'MachineGunner') return machineGun(layer, { ...o, suppress: o.kind === 'suppress' });
  return rifles(layer, o);
}
export function blastFx(layer, o) {
  return layer ? volley(layer, o) : Promise.resolve();
}

// ---------------------------------------------------------------- results
// res: 'miss', 'hit', 'supp' (newly suppressed) or 'supp0' (already suppressed). tk is the target's token.
export function resultFx(layer, tk, { res, pt, r, power }) {
  if (!layer || !pt) return;
  if (res === 'miss') {
    for (let i = 0; i < 3; i++) { const ang = rnd(0, Math.PI * 2), d = r * rnd(1.2, 1.7); puff(layer, { x: pt.x + Math.cos(ang) * d, y: pt.y + Math.sin(ang) * d }, { delay: i * 90, size: 7 }); }
    if (tk) { tk.classList.remove('missfx'); void tk.getBBox; tk.classList.add('missfx'); }
    return;
  }
  if (res === 'hit') {
    const g = add(layer, `<circle r="${r}" fill="#e24b4a"/><circle r="${r}" fill="none" stroke="#ffdf7a" stroke-width="4"/>`, pt.x, pt.y);
    const [c, o] = g.children;
    run(c, [{ transform: 'scale(1)', opacity: 0.75 }, { transform: `scale(${1.3 + power * 0.5})`, opacity: 0 }], { duration: 520 });
    run(o, [{ transform: 'scale(.6)', opacity: 1 }, { transform: `scale(${1.8 + power})`, opacity: 0 }], { duration: 460 }).then(() => g.remove());
    for (let i = 0; i < 5 + Math.round(power * 5); i++) {
      const ang = rnd(0, Math.PI * 2), d = r * rnd(1.1, 1.9);
      const sp = add(layer, '<circle r="2.5" fill="#ffcf5a"/>', pt.x, pt.y);
      run(sp.firstChild, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(ang) * d}px,${Math.sin(ang) * d}px)`, opacity: 0 }], { duration: 380, easing: 'ease-out' }).then(() => sp.remove());
    }
    if (tk) { tk.classList.remove('hitfx', 'hard'); void tk.getBBox; tk.classList.add('hitfx'); if (power >= 0.8) tk.classList.add('hard'); }
    return;
  }
  // Suppressing fire: the unit ducks and greys; a label says so when it is newly pinned down.
  if (tk) { tk.classList.remove('suppfx'); void tk.getBBox; tk.classList.add('suppfx'); }
  if (res === 'supp') {
    const g = add(layer, `<text y="${-r - 10}" text-anchor="middle" class="afx-label">Suppressed</text>`, pt.x, pt.y);
    run(g.firstChild, [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { transform: 'translateY(-8px)', opacity: 0 }], { duration: 1500 }).then(() => g.remove());
  }
}
