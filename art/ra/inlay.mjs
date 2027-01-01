// Prototype 2: Egyptian cloisonne. Flat gold "wire" outlines holding flat inlays of lapis, carnelian,
// turquoise and faience, on a matte stone ground. No bevels, no lighting effects.
import fs from 'fs';
export const P = { gold: '#d6a53a', goldL: '#ecc868', goldD: '#8c6214', lapis: '#1d3f8e', lapisL: '#3a62b8', carn: '#b4402a', turq: '#2e9c96', faience: '#5fb3a6', skin: '#b5683c', white: '#f4ead6', black: '#1a1410', cream: '#efe2c2' };
const GROUND = { monument: '#4b3270', pharaoh: '#1d5c3f', god: '#15625f', ra: '#8d2416', nile: '#1c4a8a', civ: '#b85d1e', disaster: '#24201c', gold: '#6e4f12', flood: '#2a72b4' };
let n = 0;
export function tile(kind, name, art) {
  const u = 'i' + (n++) + '_', g = GROUND[kind];
  const cols = [P.lapis, P.carn, P.turq, P.gold];
  let frieze = '';
  for (let i = 0, x = 9; x < 90; i++, x += 4.6) frieze += `<rect x="${x}" y="79.4" width="3.4" height="3" fill="${cols[i % 4]}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>
    <filter id="${u}matte" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" seed="${n}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0"/></filter>
    <filter id="${u}mottle" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="${n * 5}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .6 -.25"/></filter>
    <linearGradient id="${u}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.goldL}"/><stop offset="1" stop-color="${P.gold}"/></linearGradient>
  </defs>
  <rect x="1" y="1" width="98" height="98" rx="6" fill="${P.goldD}"/>
  <rect x="2.4" y="2.4" width="95.2" height="95.2" rx="5" fill="url(#${u}g)"/>
  <rect x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4" fill="${g}"/>
  <rect x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4" filter="url(#${u}mottle)" opacity=".16"/>
  <rect x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4" filter="url(#${u}matte)"/>
  <g stroke-linejoin="round" stroke-linecap="round">${art(u)}</g>
  <rect x="8" y="78.4" width="84" height="5" fill="${P.black}"/>${frieze}
  <text x="50" y="92" text-anchor="middle" font-family="Cinzel, 'Trajan Pro', Georgia, serif" font-weight="700" font-size="7.2" letter-spacing="1.6" fill="${P.goldL}">${name.toUpperCase()}</text>
</svg>`;
}
const W = (w = 1.3) => `stroke="${P.gold}" stroke-width="${w}"`;   // the gold wire between inlays

export const ART = {
  // the king in profile, facing right: striped nemes with a cobra at the brow, kohl-lined eye drawn as if
  // seen from the front, false beard, and a broad collar of carnelian, turquoise and lapis bands
  pharaoh: (u) => {
    const nemes = 'M60 27 Q59 13 44 12 Q28 13 26 30 L22 58 L34 60 L37 42 Q38 36 42 34 L46 62 L55 62 L53 38 Q52 32 50 30 Z';
    let stripes = '';
    for (let y = 10; y < 64; y += 3.2) stripes += `<rect x="18" y="${y}" width="46" height="1.6" fill="${P.lapis}"/>`;
    return `<clipPath id="${u}nm"><path d="${nemes}"/></clipPath>
      <path d="M28 76 Q30 62 50 60 Q70 62 72 76Z" fill="${P.skin}" stroke="${P.gold}" stroke-width="1.1"/>
      ${[[0, P.gold], [1, P.carn], [2, P.turq], [3, P.lapis], [4, P.gold]].map(([i, c]) => `<path d="M${33 - i * .6} ${66 + i * 2} Q51 ${56 + i * 2.6} ${69 + i * .6} ${66 + i * 2}" fill="none" stroke="${c}" stroke-width="2.2"/>`).join('')}
      ${[...Array(9)].map((_, i) => `<circle cx="${33 + i * 4.5}" cy="${77.2 - Math.abs(i - 4) * .5}" r="1" fill="${P.gold}"/>`).join('')}
      <path d="M48 50 L50 60 H58 L57 50Z" fill="${P.skin}" ${W(1)}/>
      <path d="M50 30 L59.6 28.6 Q61 31 61 34.4 L64.6 40.4 L61.6 41.6 L62 43.4 L60.8 44.4 L61.6 46 L59.8 47.6 Q58.6 51 54 51.4 L49 49 L47 38 Z" fill="${P.skin}" ${W(1.1)}/>
      <path d="M58.6 48 L58.8 58 Q59.6 60 61 58.4 L60.6 48.4Z" fill="${P.lapis}" ${W(.8)}/><path d="M58.7 51 h1.9 M58.8 54 h1.9 M58.9 57 h1.6" stroke="${P.gold}" stroke-width=".6"/>
      <g clip-path="url(#${u}nm)"><rect x="18" y="10" width="46" height="56" fill="${P.gold}"/>${stripes}</g>
      <path d="${nemes}" fill="none" ${W(1.4)}/>
      <path d="M43.6 29.6 L60 27" stroke="${P.gold}" stroke-width="2.6"/><path d="M44 29.8 L59.6 27.4" stroke="${P.lapis}" stroke-width="1"/>
      <path d="M59.6 27 Q63 24 62 20 Q60.6 18.6 60 20.6 Q61 22.6 58.6 25" fill="${P.gold}" stroke="${P.goldD}" stroke-width=".6"/><circle cx="61" cy="21.4" r=".6" fill="${P.black}"/>
      <path d="M53.4 33.2 Q56.4 31.2 59 33.2 Q56.4 34.8 53.4 33.2Z" fill="${P.white}" stroke="${P.black}" stroke-width=".9"/><circle cx="56.6" cy="33.2" r="1" fill="${P.black}"/>
      <path d="M53.4 33.2 L50.2 34.2" stroke="${P.black}" stroke-width="1"/><path d="M53 30.8 Q56.2 29.4 59.6 30.8" stroke="${P.black}" stroke-width="1" fill="none"/>
      <path d="M61.2 41.2 q-1.6 .6 -2.6 0" stroke="#6e3218" stroke-width=".6" fill="none"/><path d="M61.4 44.4 h-2" stroke="#6e3218" stroke-width=".7"/>`;
  },
  eye: (u) => `
      <path d="M20 30 Q44 18 74 26 L75 30.6 Q46 23 21 34.6Z" fill="${P.lapis}" ${W(1.1)}/>
      <path d="M22 41 Q36 28 56 31 Q68 33 84 35 Q72 38.4 66 37 Q54 50 34 45 Q27 43.6 22 41Z" fill="${P.white}" ${W(1.3)}/>
      <path d="M22 41 Q36 28 56 31 Q68 33 84 35 Q72 38.4 66 37" fill="none" stroke="${P.lapis}" stroke-width="3"/>
      <circle cx="45" cy="38" r="6.4" fill="${P.lapis}" ${W(1.1)}/><circle cx="43.6" cy="36.6" r="1.4" fill="${P.lapisL}"/>
      <path d="M40 46.6 L38 63 Q42 70 51 65.6 L49.4 61.4 Q45.6 63.4 44.6 61 L46 47.2Z" fill="${P.lapis}" ${W(1.1)}/>
      <path d="M55 45 Q63 55 74 61 L71.6 64.4 Q61 58.4 52 46.6Z" fill="${P.lapis}" ${W(1.1)}/>`,
  ra: (u) => {
    // the winged sun: a carnelian disk, two cobras, and wings of three rows of feathers
    const wing = (dir) => {
      const sx = (x) => 50 + dir * (x - 50);
      let o = `<path d="M${sx(40)} 44 Q${sx(26)} 40 ${sx(10)} 30 Q${sx(12)} 40 ${sx(20)} 44 Q${sx(14)} 45 ${sx(12)} 49 Q${sx(26)} 51 ${sx(40)} 49Z" fill="${P.gold}" ${W(1.1)}/>`;
      const rows = [[P.lapis, 39.6, 41.6, 30], [P.turq, 43, 45, 22], [P.carn, 46.4, 48.4, 15]];
      for (const [c, y0, y1, reach] of rows) for (let k = 0; k < 6; k++) { const x0 = 40 - (k / 6) * (40 - reach), x1 = 40 - ((k + 1) / 6) * (40 - reach); o += `<path d="M${f(sx(x0))} ${y0 - (k * 1.4) * (y0 < 41 ? 1 : 0.5)} L${f(sx(x1))} ${y0 - ((k + 1) * 1.4) * (y0 < 41 ? 1 : 0.5)} L${f(sx(x1))} ${y1 - ((k + 1) * 1.4) * (y0 < 41 ? 1 : 0.5)} L${f(sx(x0))} ${y1 - (k * 1.4) * (y0 < 41 ? 1 : 0.5)}Z" fill="${c}" stroke="${P.gold}" stroke-width=".5"/>`; }
      return o;
    };
    return wing(1) + wing(-1) + `<circle cx="50" cy="40" r="10" fill="${P.carn}" ${W(1.4)}/><circle cx="47" cy="37" r="3" fill="#d46a4e" opacity=".7"/>
      <path d="M40 46 Q37 50 39 56 Q41 58 42 55 Q41 50 43 46Z M60 46 Q63 50 61 56 Q59 58 58 55 Q59 50 57 46Z" fill="${P.gold}" ${W(.8)}/>
      <path d="M38.6 50 h3 M61.4 50 h-3" stroke="${P.lapis}" stroke-width="1"/>`;
  },
  pyramids: (u) => `
      <path d="M12 72 H88" stroke="${P.gold}" stroke-width="1.6"/>
      <path d="M16 72 L32 48 L48 72Z" fill="${P.cream}" ${W(1.2)}/><path d="M32 48 L48 72 H36Z" fill="#cdb98a"/>
      <path d="M52 72 L68 50 L84 72Z" fill="${P.cream}" ${W(1.2)}/><path d="M68 50 L84 72 H72Z" fill="#cdb98a"/>
      <path d="M30 72 L50 38 L70 72Z" fill="${P.cream}" ${W(1.3)}/><path d="M50 38 L70 72 H54Z" fill="#cdb98a"/>
      <path d="M46.6 44 L50 38 L53.4 44Z" fill="${P.gold}" ${W(.8)}/><path d="M29 48.4 L32 48 L35 48.4 L32 44Z" fill="${P.gold}"/>
      <circle cx="74" cy="26" r="6" fill="${P.carn}" ${W(1.2)}/>`,
};
const f = (x) => Math.round(x * 10) / 10;
if (process.argv[2] === 'run') {
  const list = [tile('pharaoh', 'Pharaoh', ART.pharaoh), tile('god', 'God', ART.eye), tile('ra', 'Ra', ART.ra), tile('monument', 'Pyramids', ART.pyramids)];
  fs.writeFileSync('q.html', `<body style="margin:0;padding:20px;background:#2b2118;display:flex;flex-wrap:wrap;gap:14px">${list.map((t) => `<div style="width:260px;height:260px">${t.replace('<svg ', '<svg width="260" height="260" ')}</div>`).join('')}</body>`);
}
