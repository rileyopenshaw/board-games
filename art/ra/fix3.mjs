import fs from 'fs';
import { P } from './inlay.mjs';
import { faceHalf } from './fix4.mjs';
const G = P.gold, f = (x) => Math.round(x * 100) / 100;
const W = (w = 1.2) => `stroke="${G}" stroke-width="${w}"`;
const band = (d, c, w) => `<path d="${d}" fill="none" stroke="${G}" stroke-width="${w + 2}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;

export function pharaoh(u) {
  // collar: concentric lower half rings around the neck, outermost a fringe of drop beads
  const cx = 50, cy = 50, rings = [[27, G], [25.4, P.lapis], [22.6, G], [21.6, P.carn], [18.8, G], [17.8, P.turq], [15, G], [14, P.lapis], [11.4, G]];
  let col = '';
  for (const [r, c] of rings) col += `<path d="M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy}Z" fill="${c}" stroke="${P.goldD}" stroke-width=".3"/>`;
  for (const [r0, r1] of [[25.4, 22.6], [21.6, 18.8], [17.8, 15], [14, 11.4]]) { const r = (r0 + r1) / 2; col += `<path d="M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy}" fill="none" stroke="${P.goldD}" stroke-width="${r0 - r1 - .6}" stroke-dasharray=".35 1.1" opacity=".55"/>`; }
  for (let i = 0; i <= 24; i++) { const a = Math.PI * i / 24, x = cx + 26.2 * Math.cos(a), y = cy + 26.2 * Math.sin(a); if (y > 76.6) continue; col += `<circle cx="${f(x)}" cy="${f(y)}" r=".75" fill="${P.turq}"/>`; }
  const nemes = 'M50 14 C63 14 69 18 71 26 L78 46 Q79 50 75 51 L69 52 L69 75 L59 75 L59 50 L61 26 Q60.6 22.4 57 22.4 L43 22.4 Q39.4 22.4 39 26 L41 50 L41 75 L31 75 L31 52 L25 51 Q21 50 22 46 L29 26 C31 18 37 14 50 14Z';
  let st = ''; for (let y = 13; y < 76; y += 3.1) st += `<rect x="18" y="${f(y)}" width="64" height="1.75" fill="${P.lapis}"/>`;
  const eye = (x, s) => `<path d="M${x - 3.6} 33 Q${x} 30.4 ${x + 3.6} 33 Q${x} 35 ${x - 3.6} 33Z" fill="${P.white}" stroke="${P.lapis}" stroke-width=".9"/><circle cx="${x}" cy="32.9" r="1.35" fill="${P.black}"/>
    <path d="M${x + s * 3.6} 33 L${x + s * 7.4} 32.4" stroke="${P.lapis}" stroke-width=".9"/><path d="M${x - 4} 29.6 Q${x} 27.6 ${x + 4} 29.4 L${x + s * 6.6} 29.8" fill="none" stroke="${P.lapis}" stroke-width="1.1"/>`;
  return `<defs><linearGradient id="${u}fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6dc86"/><stop offset=".55" stop-color="${P.goldL}"/><stop offset="1" stop-color="${G}"/></linearGradient><clipPath id="${u}nm"><path d="${nemes}"/></clipPath></defs>
    ${col}
    <rect x="44.6" y="44" width="10.8" height="13" fill="${G}" stroke="${P.goldD}" stroke-width=".6"/><path d="M44.8 54 Q50 56 55.2 54" stroke="${P.goldD}" stroke-width=".5" fill="none"/>
    <g clip-path="url(#${u}nm)"><rect x="18" y="12" width="64" height="66" fill="${G}"/>${st}</g><path d="${nemes}" fill="none" stroke="${P.goldD}" stroke-width=".9"/>
    <path d="M36.2 31 Q34.6 31 34.8 34.6 Q35.2 38.4 37.6 38.6Z M63.8 31 Q65.4 31 65.2 34.6 Q64.8 38.4 62.4 38.6Z" fill="${G}" stroke="${P.goldD}" stroke-width=".6"/>
    <path d="M41 23.4 H59 Q61.4 25 61.2 30.4 L60.4 40.4 Q58.4 49.6 50 51.4 Q41.6 49.6 39.6 40.4 L38.8 30.4 Q38.6 25 41 23.4Z" fill="url(#${u}fg)" stroke="${P.goldD}" stroke-width=".6"/>
    <rect x="40.2" y="21.6" width="19.6" height="2.6" rx=".6" fill="${G}" stroke="${P.goldD}" stroke-width=".5"/>
    ${faceHalf}<g transform="translate(100 0) scale(-1 1)">${faceHalf}</g>
    <path d="M48.2 51 L47.6 66 Q50 69.4 52.4 66 L51.8 51Z" fill="${P.lapis}" stroke="${G}" stroke-width=".8"/>
    ${[53, 55.6, 58.2, 60.8, 63.4].map((y) => `<path d="M48 ${y} L50 ${y + 1.6} L52 ${y}" fill="none" stroke="${G}" stroke-width=".55"/>`).join('')}
    <path d="M47.8 66 Q50 71 52.2 66" fill="${G}" stroke="${P.goldD}" stroke-width=".5"/>
    <path d="M51.2 22 L50.8 14.6 Q50.8 11 52.6 11 Q54.4 11 54.4 14.6 L53.8 22Z" fill="${P.carn}" stroke="${G}" stroke-width=".8"/><path d="M52.6 13 V21" stroke="${P.lapis}" stroke-width=".9"/>
    <path d="M48.8 22 Q46.4 17 47.6 14.4 Q49 13 50 14.8 L50.2 22Z" fill="${G}" stroke="${P.goldD}" stroke-width=".6"/><path d="M47.6 14.4 L46.6 15.6 L47.9 15.9" fill="${P.black}"/>`;
}

// square pyramid, four equilateral faces: base side 2, apex height sqrt(2)
function pyr(cx, by, k, yaw = 22, el = 7) {
  const t = yaw * Math.PI / 180, e = el * Math.PI / 180, h = Math.SQRT2;
  const V = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [0, h, 0]].map(([x, y, z]) => { const X = x * Math.cos(t) + z * Math.sin(t), D = -x * Math.sin(t) + z * Math.cos(t); return { X: cx + k * X, Y: by - k * (y * Math.cos(e) + D * Math.sin(e)), D, nx: 0 }; });
  const low = Math.max(...V.slice(0, 4).map((v) => v.Y)); V.forEach((v) => v.Y -= low - by);
  const faces = [[0, 1], [1, 2], [2, 3], [3, 0]].map(([a, b]) => { const mx = (V[a].X + V[b].X) / 2 - cx, d = (V[a].D + V[b].D) / 2; return { a, b, d, mx }; }).filter((q) => q.d < 0).sort((p, q) => q.d - p.d);
  return faces.map(({ a, b, mx }) => `<path d="M${f(V[a].X)} ${f(V[a].Y)} L${f(V[b].X)} ${f(V[b].Y)} L${f(V[4].X)} ${f(V[4].Y)}Z" fill="${mx < 0 ? P.cream : '#c9b283'}" stroke="${G}" stroke-width="1.1"/>`).join('')
    + (() => { const s = .16, T = V[4]; return faces.map(({ a, b, mx }) => { const p = (v) => [T.X + (v.X - T.X) * s, T.Y + (v.Y - T.Y) * s]; const [x1, y1] = p(V[a]), [x2, y2] = p(V[b]); return `<path d="M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} L${f(T.X)} ${f(T.Y)}Z" fill="${mx < 0 ? P.goldL : G}"/>`; }).join(''); })();
}
export const pyramid = () => `<path d="M8 72 H92" stroke="${G}" stroke-width="1.6"/>${pyr(26, 72, 9.5)}${pyr(75, 72, 10.5)}${pyr(50, 72, 18)}<circle cx="78" cy="22" r="5.6" fill="${P.carn}" ${W(1.1)}/>`;

export function flood(u) {
  const palm = (x, top, lean) => { let o = band(`M${x} 76 Q${x + lean * .4} ${(76 + top) / 2} ${x + lean} ${top}`, '#8a5a2c', 2); const tx = x + lean, ty = top;
    for (const [dx, dy, cx2, cy2] of [[-13, 6, -7, -3], [-11, -4, -5, -7], [-3, -11, -1, -8], [5, -11, 2, -9], [12, -4, 6, -7], [13, 6, 7, -3]]) o += `<path d="M${tx} ${ty} Q${tx + cx2} ${ty + cy2} ${tx + dx} ${ty + dy} Q${tx + cx2 * .6} ${ty + cy2 * .2 + 1.6} ${tx} ${ty}Z" fill="#4c9a58" stroke="${G}" stroke-width=".7"/>`;
    return o + `<circle cx="${tx - 1.4}" cy="${ty + 2.2}" r="1.2" fill="${P.carn}"/><circle cx="${tx + 1.4}" cy="${ty + 2.4}" r="1.2" fill="${P.carn}"/>`; };
  const top = (y, a, ph) => { let d = `M6 ${y}`; for (let x = 6; x <= 94; x += 1) d += ` L${x} ${f(y + a * Math.sin((x + ph) / 3.2))}`; return d; };
  let lines = ''; [[58, P.turq], [63, P.white], [68, P.turq], [73, P.white]].forEach(([y, c], i) => lines += `<path d="${top(y, 1.4, i * 3)}" fill="none" stroke="${c}" stroke-width="1" opacity=".8"/>`);
  let curls = ''; for (let x = 12; x < 92; x += 11) curls += `<path d="M${x} 49.6 Q${x + 3} 45 ${x + 6} 47.6 Q${x + 4} 47.4 ${x + 3.6} 49.4" fill="none" stroke="${P.white}" stroke-width="1.1"/>`;
  return `<clipPath id="${u}fw"><rect x="4.6" y="4.6" width="90.8" height="73"/></clipPath><g clip-path="url(#${u}fw)">
    ${palm(24, 26, 3)}${palm(76, 30, -3)}
    <path d="M42 56 V40 H60 V56Z" fill="#cf9f5e" stroke="${G}" stroke-width="1"/><rect x="40.6" y="38" width="20.8" height="3" fill="#cf9f5e" stroke="${G}" stroke-width=".8"/><rect x="48.6" y="44" width="4.4" height="5" fill="${P.black}"/>
    <path d="${top(51, 1.6, 0)} L94 80 L6 80Z" fill="${P.lapis}" stroke="${G}" stroke-width="1"/>
    <path d="${top(51, 1.6, 0)}" fill="none" stroke="${P.white}" stroke-width="1.6"/>${curls}${lines}
    <path d="M18 51 Q24 48 30 51 M70 51 Q76 48 82 51" fill="none" stroke="${P.turq}" stroke-width="1.2"/></g>`;
}
