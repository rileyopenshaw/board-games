import fs from 'fs';
import { P, ART } from './inlay.mjs';
import { god as GD, gold as GO } from './fix5.mjs';
import { statue as ST, nile as NI } from './fix4.mjs';
import { pharaoh as PH, pyramid as PY, flood as FL } from './fix3.mjs';
const GROUND = { monument: '#4b3270', pharaoh: '#1d5c3f', god: '#15625f', ra: '#8d2416', nile: '#1c4a8a', civ: '#b85d1e', disaster: '#1d1a17', gold: '#6b4a10', flood: '#2c76b0' };
const G = P.gold, f = (x) => Math.round(x * 10) / 10;
const W = (w = 1.3) => `stroke="${G}" stroke-width="${w}"`;
const band = (d, c, w) => `<path d="${d}" fill="none" stroke="${G}" stroke-width="${w + 2}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const star = (cx, cy, r, c = P.goldL) => `<polygon points="${[...Array(10)].map((_, i) => { const a = (-90 + 36 * i) * Math.PI / 180, q = i % 2 ? r * .42 : r; return f(cx + q * Math.cos(a)) + ',' + f(cy + q * Math.sin(a)); }).join(' ')}" fill="${c}"/>`;
const stripes = (id, d, x0, y0, w, h, c = P.lapis, s = 3.2) => { let o = ''; for (let y = y0; y < y0 + h; y += s) o += `<rect x="${x0}" y="${y}" width="${w}" height="${s / 2}" fill="${c}"/>`; return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${G}"/>${o}</g><path d="${d}" fill="none" ${W(1.2)}/>`; };
const zig = (y, x0, x1, a = 2.4, s = 5) => { let d = `M${x0} ${y}`; for (let x = x0, k = 0; x < x1; x += s / 2, k++) d += ` L${f(Math.min(x + s / 2, x1))} ${k % 2 ? y : y - a}`; return d; };
const CREAM = P.cream, SHADE = '#cdb98a', GREEN = '#4c9a58', MUD = '#cf9f5e', MUDD = '#9f6f36';
let n = 0;
function tile(kind, name, art) {
  const u = 't' + (n++) + '_', g = GROUND[kind], bad = kind === 'disaster';
  const rim = bad ? P.carn : G, rimL = bad ? '#d4664c' : P.goldL, rimD = bad ? '#6e1d10' : P.goldD;
  const cols = bad ? [P.carn, P.black, P.carn, G] : [P.lapis, P.carn, P.turq, G];
  let fr = ''; for (let i = 0, x = 9; x < 90; i++, x += 4.6) fr += `<rect x="${x}" y="79.4" width="3.4" height="3" fill="${cols[i % 4]}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>
  <filter id="${u}m" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" seed="${n}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0"/></filter>
  <filter id="${u}t" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="${n * 5}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .6 -.25"/></filter>
  <linearGradient id="${u}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rimL}"/><stop offset="1" stop-color="${rim}"/></linearGradient></defs>
  <rect x="1" y="1" width="98" height="98" rx="6" fill="${rimD}"/><rect x="2.4" y="2.4" width="95.2" height="95.2" rx="5" fill="url(#${u}g)"/>
  <rect x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4" fill="${g}"/><rect x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4" filter="url(#${u}t)" opacity=".16"/><rect x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4" filter="url(#${u}m)"/>
  <g stroke-linejoin="round" stroke-linecap="round">${art(u)}</g>
  <rect x="8" y="78.4" width="84" height="5" fill="${P.black}"/>${fr}
  <text x="50" y="92" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="${name.length > 10 ? 6.2 : 7.2}" letter-spacing="1.4" fill="${rimL}">${name.toUpperCase()}</text></svg>`;
}
const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${P.carn}" ${W(1.2)}/>`;
const crenels = (x0, x1, y, c = MUD) => { let o = ''; for (let x = x0; x <= x1 - 3; x += 5) o += `<rect x="${x}" y="${y - 3}" width="3" height="3.2" fill="${c}" ${W(.7)}/>`; return o; };
const papyrus = (x, top, base, c = GREEN) => band(`M${x} ${base} L${x} ${top}`, c, 1.6) + `<path d="M${x} ${top} L${x - 7} ${top - 9} Q${x} ${top - 13} ${x + 7} ${top - 9}Z" fill="${c}" ${W(1)}/><path d="M${x} ${top} L${x - 3} ${top - 10.6} M${x} ${top} L${x + 3} ${top - 10.6} M${x} ${top} L${x} ${top - 11.4}" stroke="${G}" stroke-width=".6"/>`;
const khopesh = (tr) => `<g transform="${tr}"><rect x="-1.8" y="-14" width="3.6" height="14" rx="1" fill="${P.lapis}" ${W(.8)}/><path d="M-1.8 -14 L-2 -24 Q-6 -40 6 -46 Q14 -48 16 -42 Q6 -42 4 -32 Q2 -24 1.8 -14Z" fill="${G}" stroke="${P.goldD}" stroke-width=".8"/><path d="M-.4 -16 L-.6 -25 Q-3 -38 7 -43" stroke="${P.goldL}" stroke-width=".7" fill="none"/></g>`;

const A = {
  pyramid: PY,
  step: () => { let s = ''; for (let i = 0; i < 5; i++) { const w = 70 - i * 12.4, x = 50 - w / 2, y = 72 - (i + 1) * 8; s += `<rect x="${f(x)}" y="${y}" width="${f(w)}" height="8" fill="${CREAM}" ${W(1.1)}/><rect x="${f(50 + w / 6)}" y="${y + .7}" width="${f(w / 3 - .8)}" height="6.6" fill="${SHADE}"/>`; } return `<path d="M10 72 H90" ${W(1.6)}/>` + s + sun(76, 22, 6); },
  obelisk: () => { const ob = (x) => `<path d="M${x - 5} 72 L${x - 3.4} 24 L${x} 17 L${x + 3.4} 24 L${x + 5} 72Z" fill="${CREAM}" ${W(1.2)}/><path d="M${x} 17 L${x + 3.4} 24 L${x + 5} 72 L${x + 1} 72Z" fill="${SHADE}"/><path d="M${x - 3.4} 24 L${x} 17 L${x + 3.4} 24Z" fill="${G}"/><circle cx="${x}" cy="32" r="1.5" fill="${P.carn}"/><path d="M${x - 1.6} 39 h3.2 M${x} 37 v5" stroke="${P.lapis}" stroke-width="1.2"/><path d="${zig(48, x - 2.2, x + 2.2, 1.2, 2.2)}" stroke="${P.lapis}" stroke-width=".9" fill="none"/><ellipse cx="${x}" cy="56" rx="1.2" ry="2.6" fill="${P.lapis}"/><rect x="${x - 1.8}" y="62" width="3.6" height="1.6" fill="${P.carn}"/>`; return `<path d="M10 72 H90" ${W(1.6)}/>${ob(36)}${ob(64)}` + sun(50, 24, 5); },
  sphinx: (u) => `<path d="M8 72 H92" ${W(1.6)}/>
    <path d="M14 66 Q8 66 10 60" fill="none" stroke="${G}" stroke-width="1.6"/>
    <path d="M15 72 L15 64 Q17 57 26 56 L54 54 Q59 54 60 58 L62 65 L84 66 Q88 67 87 72Z" fill="${G}" stroke="${P.goldD}" stroke-width="1"/>
    <path d="M22 72 Q23 63 32 63 Q38 65 37 72 M62 65 Q66 69 64 72 M40 60 Q48 58 54 60" fill="none" stroke="${P.goldD}" stroke-width=".9"/>
    <path d="M60 60 Q66 58 70 62 L68 66 Z" fill="${P.carn}" opacity=".0"/>
    ${stripes(u + 'sn', 'M53 59 L55 41 Q57 33 64 33 Q70.6 34 71 40 L69.6 44 L66.6 44 L66 58 Z', 50, 30, 24, 32)}
    <path d="M66.2 39.6 L71 39.6 L72.8 45 L71.2 46 L71.6 48 L69.6 50 L66.6 50 Z" fill="${P.skin}" ${W(.9)}/>
    <path d="M67.2 41.8 Q69 40.8 70.6 41.8 Q69 42.8 67.2 41.8Z" fill="${P.white}" stroke="${P.black}" stroke-width=".6"/><circle cx="69.2" cy="41.8" r=".6" fill="${P.black}"/>
    <rect x="68.6" y="50" width="2" height="5" rx=".6" fill="${P.lapis}" ${W(.6)}/>
    <path d="M55.6 40 L70.6 38" stroke="${G}" stroke-width="2"/><path d="M70.6 38 Q73 35.6 72 33 Q70.8 32.4 70.6 34" fill="none" stroke="${G}" stroke-width="1.2"/>`,
  statue: ST,
  statueOld: (u) => `<rect x="24" y="72" width="52" height="3" fill="${G}"/>
    <rect x="29" y="40" width="42" height="32" fill="${CREAM}" ${W(1.2)}/>
    ${[0, 1, 2, 3, 4].map((i) => `<rect x="30.6" y="${43 + i * 5.6}" width="6" height="3.4" fill="${[P.lapis, P.carn, P.turq][i % 3]}"/><rect x="63.4" y="${43 + i * 5.6}" width="6" height="3.4" fill="${[P.lapis, P.carn, P.turq][i % 3]}"/>`).join('')}
    <rect x="42" y="56" width="6.4" height="15" fill="${P.skin}" ${W(.9)}/><rect x="51.6" y="56" width="6.4" height="15" fill="${P.skin}" ${W(.9)}/>
    <rect x="41" y="69.6" width="8" height="2.6" rx="1" fill="${P.skin}" ${W(.8)}/><rect x="51" y="69.6" width="8" height="2.6" rx="1" fill="${P.skin}" ${W(.8)}/>
    <path d="M40 48 H60 L61 58 H39Z" fill="${P.white}" ${W(1)}/><path d="M50 49 V58" stroke="${SHADE}" stroke-width=".8"/>
    <path d="M42.6 48.6 L42.6 38 Q50 34.6 57.4 38 L57.4 48.6Z" fill="${P.skin}" ${W(.9)}/>
    <rect x="38.6" y="38" width="4.2" height="13" rx="1.6" fill="${P.skin}" ${W(.8)}/><rect x="57.2" y="38" width="4.2" height="13" rx="1.6" fill="${P.skin}" ${W(.8)}/>
    <rect x="39" y="51" width="8.6" height="3" rx="1.2" fill="${P.skin}" ${W(.7)}/><rect x="52.4" y="51" width="8.6" height="3" rx="1.2" fill="${P.skin}" ${W(.7)}/>
    ${band('M43.6 38.6 Q50 45 56.4 38.6', P.carn, 1.2)}${band('M44.6 38 Q50 42.6 55.4 38', P.turq, 1)}
    ${stripes(u + 'nf', 'M40.6 31 Q40.6 16.4 50 15.6 Q59.4 16.4 59.4 31 L61 42 L55.6 42 L55.6 31 L44.4 31 L44.4 42 L39 42Z', 38, 14, 24, 30)}
    <rect x="44.6" y="23.6" width="10.8" height="14.4" rx="3.6" fill="${P.skin}" ${W(.9)}/><rect x="43.6" y="22.4" width="12.8" height="2.6" fill="${G}"/>
    <path d="M50 22.6 Q48.6 19.6 50 18 Q51.4 19.6 50 22.6" fill="${G}" stroke="${P.goldD}" stroke-width=".5"/>
    <path d="M46 28.6 Q47.6 27.6 49 28.6 Q47.6 29.6 46 28.6Z M51 28.6 Q52.4 27.6 54 28.6 Q52.4 29.6 51 28.6Z" fill="${P.white}" stroke="${P.black}" stroke-width=".6"/><circle cx="47.6" cy="28.6" r=".55" fill="${P.black}"/><circle cx="52.4" cy="28.6" r=".55" fill="${P.black}"/>
    <path d="M50 30 V33 M48.4 35 H51.6" stroke="#6e3218" stroke-width=".6"/><rect x="48.8" y="38" width="2.4" height="5" rx=".6" fill="${P.lapis}" ${W(.6)}/>`,
  temple: () => `<path d="M8 74 H92" ${W(1.6)}/>
    ${band('M26 74 V16', '#8a5a2c', 1.2)}${band('M74 74 V16', '#8a5a2c', 1.2)}
    <path d="M26 17 Q30 18 34 16 L34 20 Q30 22 26 21Z M74 17 Q70 18 66 16 L66 20 Q70 22 74 21Z" fill="${P.carn}" ${W(.6)}/>
    <path d="M14 74 L21 32 H46 V74Z" fill="${CREAM}" ${W(1.2)}/><path d="M86 74 L79 32 H54 V74Z" fill="${CREAM}" ${W(1.2)}/>
    <path d="M86 74 L79 32 H70 L72 74Z" fill="${SHADE}"/>
    <rect x="20" y="29" width="27" height="3.4" fill="${G}"/><rect x="53" y="29" width="27" height="3.4" fill="${G}"/>
    ${[40, 46, 52, 58].map((y) => `<path d="M${22 + (74 - y) * 0.1} ${y} H44 M56 ${y} H${78 - (74 - y) * 0.1}" stroke="${P.lapis}" stroke-width=".9" stroke-dasharray="2.4 1.4"/>`).join('')}
    <rect x="42" y="40" width="16" height="34" fill="${CREAM}" ${W(1.1)}/><rect x="41" y="38" width="18" height="3" fill="${G}"/>
    <rect x="45.4" y="48" width="9.2" height="26" fill="${P.black}" ${W(.8)}/>
    <circle cx="50" cy="44.2" r="1.8" fill="${P.carn}"/><path d="M48 44.2 Q45 43 43.2 44.6 M52 44.2 Q55 43 56.8 44.6" stroke="${P.lapis}" stroke-width="1" fill="none"/>`,
  palace: () => `<rect x="10" y="72" width="80" height="3" fill="${G}"/>
    <rect x="14" y="28" width="72" height="44" fill="${P.black}" opacity=".35"/>
    <rect x="12" y="17" width="76" height="11" fill="${CREAM}" ${W(1.2)}/>
    ${[...Array(15)].map((_, i) => `<rect x="${14 + i * 4.8}" y="19" width="3" height="3.6" fill="${[P.lapis, P.carn, P.turq][i % 3]}"/>`).join('')}
    <path d="M12 24.6 H88" stroke="${G}" stroke-width=".8"/>
    ${[21, 35.5, 50, 64.5, 79].map((x) => `<rect x="${x - 2.6}" y="36" width="5.2" height="36" fill="${CREAM}" ${W(.9)}/><path d="M${x - 2.6} 36 L${x - 5.8} 29.4 Q${x} 27 ${x + 5.8} 29.4 L${x + 2.6} 36Z" fill="${GREEN}" ${W(.9)}/><path d="M${x} 36 L${x - 2.6} 29 M${x} 36 L${x + 2.6} 29" stroke="${G}" stroke-width=".5"/><path d="M${x - 2.6} 39 h5.2 M${x - 2.6} 41 h5.2" stroke="${P.lapis}" stroke-width=".8"/>`).join('')}
    `,
  fortress: () => `<path d="M8 72 H92" ${W(1.6)}/>
    <rect x="20" y="46" width="60" height="26" fill="${MUD}" ${W(1.1)}/>${crenels(21, 40, 46)}${crenels(61, 80, 46)}
    <rect x="11" y="36" width="15" height="36" fill="${MUD}" ${W(1.1)}/>${crenels(11.6, 26, 36)}
    <rect x="74" y="36" width="15" height="36" fill="${MUD}" ${W(1.1)}/>${crenels(74.6, 89, 36)}
    <rect x="39" y="32" width="22" height="40" fill="${MUD}" ${W(1.1)}/>${crenels(39.8, 61, 32)}
    ${[52, 58, 64].map((y) => `<path d="M21 ${y} H38 M62 ${y} H79" stroke="${MUDD}" stroke-width=".5"/>`).join('')}
    ${[44, 52, 60, 66].map((y) => `<path d="M12 ${y} H25 M75 ${y} H88 M40 ${y} H60" stroke="${MUDD}" stroke-width=".5"/>`).join('')}
    <rect x="17" y="44" width="2.4" height="6" fill="${P.black}"/><rect x="80.6" y="44" width="2.4" height="6" fill="${P.black}"/>
    <path d="M45 72 V58 Q50 51 55 58 V72Z" fill="${P.black}" ${W(.9)}/>
    <rect x="41" y="38" width="18" height="2.4" fill="${P.carn}"/><rect x="41" y="40.4" width="18" height="1.2" fill="${P.turq}"/>`,
  pharaoh: PH,
  funeral: (u) => `${stripes(u + 'cf', 'M37 26 Q37 13 50 13 Q63 13 63 26 L64 42 L36 42Z', 34, 11, 32, 33)}
    <path d="M36 42 L64 42 Q66 52 61 64 L58 74 H42 L39 64 Q34 52 36 42Z" fill="${P.lapis}" ${W(1.3)}/>
    ${[0, 1, 2, 3].map((i) => `<path d="M${40 + i * .8} ${54 + i * 5} L50 ${58 + i * 5} L${60 - i * .8} ${54 + i * 5}" fill="none" stroke="${G}" stroke-width=".8"/>`).join('')}
    ${band('M38 42 Q50 52 62 42', P.carn, 1.4)}${band('M39.6 45.6 Q50 54 60.4 45.6', P.turq, 1.2)}
    <path d="M43 49 L57 43 M57 49 L43 43" stroke="${G}" stroke-width="2.4"/><path d="M43 49 L57 43" stroke="${P.lapis}" stroke-width="1"/><path d="M57 49 Q58.6 44 56 42" fill="none" stroke="${G}" stroke-width="1.6"/>
    <rect x="44.4" y="20" width="11.2" height="15" rx="4" fill="${G}" stroke="${P.goldD}" stroke-width=".8"/>
    <path d="M46 26 Q47.6 25 49 26 Q47.6 27 46 26Z M51 26 Q52.4 25 54 26 Q52.4 27 51 26Z" fill="${P.white}" stroke="${P.black}" stroke-width=".6"/><circle cx="47.6" cy="26" r=".55" fill="${P.black}"/><circle cx="52.4" cy="26" r=".55" fill="${P.black}"/>
    <rect x="48.8" y="35" width="2.4" height="5" rx=".6" fill="${P.lapis}" ${W(.6)}/><rect x="43.4" y="18.8" width="13.2" height="2.4" fill="${G}"/>
    <path d="M42 74 L58 74" stroke="${G}" stroke-width="1.6"/>`,
  god: GD,
  gold: GO,
  goldOld: () => { let o = `<path d="M18 40 Q50 22 82 40 L82 47 Q50 31 18 47Z" fill="${G}" ${W(1.2)}/><path d="M22 41.6 Q50 27 78 41.6" stroke="${P.lapis}" stroke-width="1.6" fill="none"/><path d="M20 44.6 Q50 29 80 44.6" stroke="${P.carn}" stroke-width=".8" fill="none"/>`;
    for (let i = 0; i < 9; i++) { const x = 24 + i * 6.5, t = (x - 50) / 32, top = 47 - 8 * (1 - t * t) + .8, bot = 62 - Math.abs(t) * 6; o += `<path d="M${f(x)} ${f(top)} V${f(bot)}" stroke="${P.goldD}" stroke-width=".6"/>`; for (let y = top + 2.6, k = 0; y < bot - 1; y += 3.4, k++) o += `<circle cx="${f(x)}" cy="${f(y)}" r="1.3" fill="${[P.carn, P.turq, P.lapis][(k + i) % 3]}"/>`; o += `<path d="M${f(x)} ${f(bot - 1)} Q${f(x + 2.6)} ${f(bot + 3)} ${f(x)} ${f(bot + 5)} Q${f(x - 2.6)} ${f(bot + 3)} ${f(x)} ${f(bot - 1)}Z" fill="${P.goldL}" stroke="${P.goldD}" stroke-width=".5"/>`; }
    return o + `<circle cx="50" cy="19" r="5" fill="${P.goldL}" ${W(1)}/><circle cx="50" cy="19" r="2" fill="${P.carn}"/>`; },
  ra: ART.ra,
  nile: NI,
  nileOld: () => papyrus(34, 40, 60) + papyrus(50, 32, 60) + papyrus(66, 40, 60) + [56, 63, 70].map((y, i) => band(zig(y, 16, 84, 2.8, 6), i % 2 ? P.lapisL : P.lapis, 1.8)).join(''),
  flood: FL,
  floodOld: () => { let o = [50, 56, 62, 68].map((y, i) => band(zig(y, 14, 86, 2.6, 6), i % 2 ? P.turq : P.white, 1.6)).join('');
    const bud = (x, r) => band(`M50 50 Q${x} 44 ${x} 32`, GREEN, 1) + `<path d="M${x} 32 Q${x + 3} 27 ${x} 22 Q${x - 3} 27 ${x} 32Z" fill="${P.lapisL}" ${W(.8)}/>`;
    return bud(32) + bud(68) + band('M50 50 V34', GREEN, 1.4) + `<path d="M50 34 Q40 32 37 20 Q46 24 50 34Z M50 34 Q60 32 63 20 Q54 24 50 34Z" fill="${P.lapisL}" ${W(1)}/><path d="M50 34 Q44 26 50 14 Q56 26 50 34Z" fill="${P.lapis}" ${W(1)}/><path d="M50 30 Q47.6 25 50 19 Q52.4 25 50 30Z" fill="${P.white}"/>` + o; },
  drought: () => `<rect x="10" y="58" width="80" height="16" fill="#a07642" ${W(1.1)}/>
    <path d="M18 58 L22 64 L18 70 M22 64 L30 66 L34 74 M30 66 L38 60 M44 58 L46 66 L54 68 L56 74 M54 68 L62 62 L66 58 M62 62 L70 68 L72 74 M70 68 L80 64 L86 66" fill="none" stroke="${P.black}" stroke-width="1.1"/>
    ${[...Array(12)].map((_, i) => { const a = i * 30 * Math.PI / 180; return `<path d="M${f(70 + 9 * Math.cos(a))} ${f(24 + 9 * Math.sin(a))} L${f(70 + 13.5 * Math.cos(a))} ${f(24 + 13.5 * Math.sin(a))}" stroke="${G}" stroke-width="1.6"/>`; }).join('')}${sun(70, 24, 7)}
    ${band('M34 58 Q33 40 42 34 Q48 32 50 38', '#8d8640', 1.4)}<path d="M50 38 L44 46 Q50 50 57 45Z" fill="#8d8640" ${W(.9)}/>
    ${band('M24 58 Q25 48 18 44', '#8d8640', 1)}<path d="M18 44 L14 50 Q18 53 22 49Z" fill="#8d8640" ${W(.7)}/>`,
  astronomy: () => `<circle cx="50" cy="42" r="28" fill="${P.lapis}" ${W(1.8)}/><circle cx="50" cy="42" r="23" fill="none" stroke="${G}" stroke-width=".6"/>
    ${[...Array(24)].map((_, i) => { const a = i * 15 * Math.PI / 180; return `<path d="M${f(50 + 23 * Math.cos(a))} ${f(42 + 23 * Math.sin(a))} L${f(50 + 26 * Math.cos(a))} ${f(42 + 26 * Math.sin(a))}" stroke="${G}" stroke-width=".6"/>`; }).join('')}
    ${[[38, 28, 2.8], [60, 24, 2.2], [66, 38, 3], [36, 46, 2.2], [46, 58, 2.6], [62, 54, 2], [50, 36, 1.8], [30, 36, 1.6]].map(([x, y, r]) => star(x, y, r)).join('')}
    <path d="M58 46 A7 7 0 1 1 52 56 A5.4 5.4 0 1 0 58 46Z" fill="${CREAM}" ${W(.8)}/>`,
  agriculture: () => { const ear = (x0, y0, x1, y1) => { let o = band(`M${x0} ${y0} L${x1} ${y1}`, G, .8); const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, ang = Math.atan2(dy, dx) * 180 / Math.PI;
      for (let k = 0; k < 6; k++) { const d = L - 2 - k * 3, cx = x0 + ux * d, cy = y0 + uy * d; for (const s of [-1, 1]) o += `<ellipse cx="${f(cx - uy * 2 * s)}" cy="${f(cy + ux * 2 * s)}" rx="2.4" ry="1.3" transform="rotate(${f(ang + s * 35)} ${f(cx - uy * 2 * s)} ${f(cy + ux * 2 * s)})" fill="${P.goldL}" stroke="${P.goldD}" stroke-width=".5"/>`; }
      return o + `<path d="M${f(x1)} ${f(y1)} L${f(x1 + ux * 6)} ${f(y1 + uy * 6)}" stroke="${P.goldL}" stroke-width=".6"/>`; };
    return ear(48, 72, 34, 24) + ear(50, 72, 50, 18) + ear(52, 72, 66, 24) + `<rect x="44" y="56" width="12" height="3.4" rx="1" fill="${P.lapis}" ${W(.7)}/>` +
      `<path d="M62 52 Q80 44 84 60 Q76 52 66 56Z" fill="${CREAM}" ${W(1)}/>${band('M64 55 L60 70', '#8a5a2c', 1.6)}`; },
  writing: () => `<rect x="35" y="12" width="30" height="55" rx="15" fill="${CREAM}" ${W(2)}/><rect x="38" y="15" width="24" height="49" rx="12" fill="none" stroke="${G}" stroke-width=".6"/>
    <rect x="33" y="66.4" width="34" height="4" rx="1" fill="${G}"/>
    ${sun(50, 23, 3.6)}
    <ellipse cx="48" cy="37" rx="6" ry="3.4" fill="${P.lapis}"/><circle cx="54" cy="32.6" r="2.2" fill="${P.lapis}"/><path d="M56 32.6 L58.4 33.4 L56 34" fill="${P.goldD}"/><path d="M42 36 L39 34" stroke="${P.lapis}" stroke-width="1.6"/><path d="M47 40 V44 M50 40 V44" stroke="${P.lapis}" stroke-width=".9"/>
    <path d="${zig(51, 42, 58, 2, 3.2)}" fill="none" stroke="${P.lapis}" stroke-width="1.2"/>
    <path d="M44 60 Q50 53 56 60Z" fill="${P.carn}"/>`,
  religion: () => { const was = (x) => band(`M${x} 72 L${x} 26 L${x + 4} 22`, P.lapis, 1.4) + band(`M${x - 2.4} 75 L${x} 71 L${x + 2.4} 75`, P.lapis, 1);
    return was(24) + was(72) + band('M50 38 Q40 34 41 24 Q42 14 50 14 Q58 14 59 24 Q60 34 50 38Z', P.turq, 3) + band('M34 41 H66', P.turq, 3.4) + band('M50 42 V73', P.turq, 3.6) + star(50, 26, 0.01); },
  art: (u) => `<clipPath id="${u}v"><path d="M42 16 H58 V19 Q56 20 56 24 Q71 30 71 47 Q71 63 58 69 L60 74 H40 L42 69 Q29 63 29 47 Q29 30 44 24 Q44 20 42 19Z"/></clipPath>
    <path d="M42 16 H58 V19 Q56 20 56 24 Q71 30 71 47 Q71 63 58 69 L60 74 H40 L42 69 Q29 63 29 47 Q29 30 44 24 Q44 20 42 19Z" fill="${P.faience}"/>
    <g clip-path="url(#${u}v)">${[...Array(10)].map((_, i) => `<rect x="${28 + i * 4.6}" y="31" width="3.2" height="3" fill="${[P.lapis, P.carn, G][i % 3]}"/>`).join('')}
      <path d="M28 35.4 H72 M28 29.4 H72 M28 57 H72 M28 60 H72" stroke="${G}" stroke-width=".9"/>
      ${[...Array(9)].map((_, i) => { const x = 31.6 + i * 4.6; return `<path d="M${x} 56 Q${x - 2.4} 48 ${x} 40 Q${x + 2.4} 48 ${x} 56Z" fill="${i % 2 ? P.carn : P.lapis}" ${W(.5)}/>`; }).join('')}
      <path d="${zig(65, 28, 72, 2, 4)}" stroke="${P.lapis}" stroke-width="1" fill="none"/></g>
    <path d="M42 16 H58 V19 Q56 20 56 24 Q71 30 71 47 Q71 63 58 69 L60 74 H40 L42 69 Q29 63 29 47 Q29 30 44 24 Q44 20 42 19Z" fill="none" ${W(1.3)}/>`,
  war: () => `<path d="M50 18 Q62 18 63 30 V58 Q63 66 50 72 Q37 66 37 58 V30 Q38 18 50 18Z" fill="${CREAM}" ${W(1.3)}/>
    <path d="M42 30 q3 -2 5 1 q-1 4 -5 2Z M54 40 q4 -1 5 3 q-2 3 -5 1Z M44 52 q3 0 4 3 q-3 3 -5 0Z M55 58 q2 -2 4 0 q0 3 -3 3Z" fill="#6e3f1c"/>
    ${khopesh('translate(34 72) rotate(-28)')}${khopesh('translate(66 72) scale(-1 1) rotate(-28)')}`,
  earthquake: () => `<path d="M10 72 H46 M55 74 H90" ${W(1.6)}/>
    <path d="M16 72 L48 28 L46 40 L51 50 L46 60 L50 72Z" fill="${CREAM}" ${W(1.2)}/>
    <path d="M55 74 L52 63 L57 53 L51 43 L53 35 L84 74Z" fill="${SHADE}" ${W(1.2)}/>
    <path d="M44.6 31 L48 28 L47.2 33Z" fill="${G}"/>
    <path d="M30 20 l4 -2 l1 4Z M62 22 l3 1 l-2 3Z M70 30 l3 -1 l0 3Z" fill="${CREAM}" ${W(.6)}/>
    <path d="M46 72 L48 75 L52 71 L55 74" fill="none" stroke="${P.carn}" stroke-width="1.2"/>`,
};

function disk(v) {
  if (v == null) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" fill="${P.goldD}"/><circle cx="50" cy="50" r="45" fill="${G}"/><circle cx="50" cy="50" r="40" fill="${P.lapis}"/><circle cx="50" cy="50" r="33" fill="none" stroke="${G}" stroke-width=".8"/>
    ${[[50, 32, 4], [36, 44, 3], [64, 44, 3], [42, 62, 3.4], [60, 62, 3.4], [50, 50, 2.4], [30, 58, 2], [70, 58, 2], [50, 71, 2.2]].map(([x, y, r]) => star(x, y, r)).join('')}</svg>`;
  let rays = ''; for (let i = 0; i < 24; i++) { const a = i * 15 * Math.PI / 180, b = a + 7.5 * Math.PI / 180, c = a - 7.5 * Math.PI / 180; rays += `<path d="M${f(50 + 38 * Math.cos(a))} ${f(50 + 38 * Math.sin(a))} L${f(50 + 29 * Math.cos(b))} ${f(50 + 29 * Math.sin(b))} L${f(50 + 29 * Math.cos(c))} ${f(50 + 29 * Math.sin(c))}Z" fill="${i % 2 ? P.goldL : G}"/>`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" fill="${P.goldD}"/><circle cx="50" cy="50" r="45" fill="${G}"/><circle cx="50" cy="50" r="40" fill="${P.carn}"/>${rays}
    <circle cx="50" cy="50" r="27" fill="${CREAM}" ${W(2)}/><text x="50" y="${v > 9 ? 60.5 : 61}" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="${v > 9 ? 27 : 31}" fill="${P.lapis}">${v}</text></svg>`;
}

const S = [
  ['Monuments', 'Kept all game. 40 tiles, 5 of each type', [['monument', 'Fortress', 'fortress'], ['monument', 'Obelisk', 'obelisk'], ['monument', 'Palace', 'palace'], ['monument', 'Pyramid', 'pyramid'], ['monument', 'Sphinx', 'sphinx'], ['monument', 'Statue', 'statue'], ['monument', 'Step Pyramid', 'step'], ['monument', 'Temple', 'temple']]],
  ['Civilization', 'Discarded each epoch. 25 tiles, 5 of each type', [['civ', 'Astronomy', 'astronomy'], ['civ', 'Agriculture', 'agriculture'], ['civ', 'Writing', 'writing'], ['civ', 'Religion', 'religion'], ['civ', 'Art', 'art']]],
  ['Pharaohs, Gods, Gold, the Nile', 'Pharaohs and Nile are kept. Gods, Gold and Floods are discarded', [['pharaoh', 'Pharaoh', 'pharaoh'], ['god', 'God', 'god'], ['gold', 'Gold', 'gold'], ['nile', 'Nile', 'nile'], ['flood', 'Flood', 'flood'], ['ra', 'Ra', 'ra']]],
  ['Disasters', 'Each one costs you two tiles of its kind', [['disaster', 'Funeral', 'funeral'], ['disaster', 'War', 'war'], ['disaster', 'Drought', 'drought'], ['disaster', 'Earthquake', 'earthquake']]],
];
const T = 190;
let html = `<body style="margin:0;padding:26px 30px;background:#241a12;font-family:Georgia,serif;color:#ecd9a8;width:1240px">
<div style="font-size:30px;letter-spacing:6px;color:#ecc868;margin-bottom:4px">RA</div><div style="font-size:14px;opacity:.7;margin-bottom:18px">Full tile set preview</div>`;
for (const [h, sub, list] of S) html += `<div style="margin:16px 0 8px;font-size:17px;letter-spacing:2px;color:#ecc868">${h.toUpperCase()}</div><div style="font-size:12.5px;opacity:.65;margin-bottom:10px">${sub}</div><div style="display:flex;flex-wrap:wrap;gap:14px">${list.map(([k, nm, a]) => tile(k, nm, A[a]).replace('<svg ', `<svg width="${T}" height="${T}" `)).join('')}</div>`;
html += `<div style="margin:22px 0 8px;font-size:17px;letter-spacing:2px;color:#ecc868">SUN DISKS</div><div style="font-size:12.5px;opacity:.65;margin-bottom:10px">Face up to bid, night side once spent for the epoch</div><div style="display:flex;gap:18px;align-items:center">${[1, 2, 5, 9, 13, 16, null].map((v) => disk(v).replace('<svg ', '<svg width="120" height="120" ')).join('')}</div></body>`;
fs.writeFileSync('full.html', html);
export { A, tile, disk };
