import { P } from './inlay.mjs';
const G = P.gold, f = (x) => Math.round(x * 100) / 100;
const W = (w = 1.2) => `stroke="${G}" stroke-width="${w}"`;

// left half of the face features, mirrored for the right half so the face is exactly symmetric
export const faceHalf = `
  <path d="M41 29.2 Q44.4 27.2 48 28.6" fill="none" stroke="${P.lapis}" stroke-width="1.3" stroke-linecap="round"/>
  <path d="M41.6 33 Q44.6 30.6 47.8 32.8 Q44.8 34.8 41.6 33Z" fill="${P.white}" stroke="${P.lapis}" stroke-width=".9"/>
  <circle cx="44.9" cy="32.7" r="1.35" fill="${P.black}"/>
  <path d="M41.6 33 L38.6 33.6" stroke="${P.lapis}" stroke-width=".9" stroke-linecap="round"/>
  <path d="M48.9 34 Q48.5 38 47.6 40.2 Q48.6 41.4 50 41.2" fill="none" stroke="${P.goldD}" stroke-width=".55" stroke-linecap="round"/>
  <path d="M46.6 44.2 Q48.4 43 50 43.6 L50 45.9 Q47.8 45.8 46.6 44.2Z" fill="#c98f2c" stroke="${P.goldD}" stroke-width=".45"/>
  <path d="M40.2 38 Q41.6 45 46 48.6" fill="none" stroke="${P.goldD}" stroke-width=".4" opacity=".6"/>`;

export const statue = (u) => {
  const sx = (d) => `<g transform="translate(43.6 13) scale(.6) translate(-53 -33)">${d}</g>`;
  let stripes = ''; for (let y = 30; y < 62; y += 3.2) stripes += `<rect x="50" y="${y}" width="24" height="1.6" fill="${P.lapis}"/>`;
  const nemes = 'M53 59 L55 41 Q57 33 64 33 Q70.6 34 71 40 L69.6 44 L66.6 44 L66 58 Z';
  return `<path d="M10 74 H90" ${W(1.6)}/><g transform="translate(50 73) scale(.98) translate(-50 -74)">
    <rect x="38.6" y="19" width="6.4" height="51" fill="${P.cream}" ${W(1)}/>
    ${[24, 30, 36, 42, 48, 54, 60].map((y, i) => i % 2 ? `<rect x="40.4" y="${y}" width="2.8" height="1.6" fill="${P.lapis}"/>` : `<circle cx="41.8" cy="${y + .8}" r="1" fill="${P.carn}"/>`).join('')}
    <rect x="32" y="69.4" width="36" height="4.6" fill="${P.cream}" ${W(1.1)}/><path d="M36 71.7 H64" stroke="${P.lapis}" stroke-width="1" stroke-dasharray="2 1.6"/>
    <path d="M48 51 L44.4 69.4 H48 L50.4 52Z" fill="${P.skin}" ${W(.9)}/>
    <path d="M53 51 L58.6 69.4 H55 L51 52Z" fill="${P.skin}" ${W(.9)}/>
    <path d="M42.6 69.4 Q42.6 67.6 45 67.6 L48.4 67.8 L48.6 69.4Z M54.6 69.4 L54.8 67.8 L59 67.6 Q61.8 67.8 62 69.4Z" fill="${P.skin}" ${W(.8)}/>
    <path d="M45.4 27.6 Q50 26 54.6 27.8 Q56.4 34 53.6 42.4 L47.2 42.4 Q44 34.6 45.4 27.6Z" fill="${P.skin}" ${W(.9)}/>
    <path d="M45.8 28.6 Q50 31.6 54.8 28.8" fill="none" stroke="${P.carn}" stroke-width="1.4"/><path d="M45.9 30.4 Q50 33.2 54.6 30.6" fill="none" stroke="${P.turq}" stroke-width="1.1"/>
    <path d="M46.4 42 H54.2 L57.6 52.6 H45.2Z" fill="${P.white}" ${W(.9)}/>
    <path d="M51 43 L56 52 M52.6 43 L57 51" stroke="${P.cream}" stroke-width=".5"/><rect x="46.2" y="41.6" width="8.2" height="2.2" fill="${G}"/>
    <path d="M51.2 30 Q53.6 30 53.6 33 L53.6 46 Q53.6 47.6 52 47.6 Q50.4 47.6 50.4 46 L50.4 33Z" fill="${P.skin}" ${W(.8)}/><rect x="50.6" y="45.6" width="2.8" height="3.4" rx="1" fill="${G}"/>
    ${sx(`<clipPath id="${u}sn"><path d="${nemes}"/></clipPath><g clip-path="url(#${u}sn)"><rect x="50" y="30" width="24" height="32" fill="${G}"/>${stripes}</g><path d="${nemes}" fill="none" stroke="${G}" stroke-width="2"/>
      <path d="M66.2 39.6 L71 39.6 L72.8 45 L71.2 46 L71.6 48 L69.6 50 L66.6 50 Z" fill="${P.skin}" stroke="${G}" stroke-width="1.4"/>
      <path d="M67.2 41.8 Q69 40.8 70.6 41.8 Q69 42.8 67.2 41.8Z" fill="${P.white}" stroke="${P.black}" stroke-width=".9"/><circle cx="69.2" cy="41.8" r=".8" fill="${P.black}"/>
      <rect x="68.6" y="50" width="2.2" height="6" rx=".8" fill="${P.lapis}" stroke="${G}" stroke-width="1"/>
      <path d="M55.6 40 L70.6 38" stroke="${G}" stroke-width="3"/><path d="M70.4 38 Q73.4 35 72 32 Q70.6 31.4 70.4 33.4" fill="none" stroke="${G}" stroke-width="1.8"/>`)}</g>`;
};

export const nile = (u) => {
  const H = 34; // horizon
  const c = (t) => { const y = H + (76 - H) * t; const x = 56 + 10 * Math.sin(t * 5.2 - .4) * (0.3 + t); return [x, y]; };
  const side = (wf) => { const L = [], R = []; for (let i = 0; i <= 40; i++) { const t = i / 40, [x, y] = c(t), w = wf(t); L.push(`${f(x - w)} ${f(y)}`); R.unshift(`${f(x + w)} ${f(y)}`); } return `M${L.join(' L')} L${R.join(' L')}Z`; };
  const river = side((t) => 1 + 13 * t * t + 2 * t), bank = side((t) => 2 + 21 * t * t + 5 * t);
  let lines = ''; for (let k = 0; k < 7; k++) { const t = .25 + k * .11, [x, y] = c(t), w = (1 + 13 * t * t + 2 * t) * .7; let d = `M${f(x - w)} ${f(y)}`; for (let j = 1; j <= 6; j++) d += ` L${f(x - w + j * w / 3)} ${f(y + (j % 2 ? -.5 - t : 0))}`; lines += `<path d="${d}" fill="none" stroke="${P.white}" stroke-width="${f(.4 + t * .5)}" opacity=".8"/>`; }
  const palm = (x, y, s) => `<path d="M${x} ${y} L${x + .4 * s} ${y - 7 * s}" stroke="#8a5a2c" stroke-width="${1.1 * s}"/>` + [[-4, 1], [-3, -2], [0, -3], [3, -2], [4, 1]].map(([dx, dy]) => `<path d="M${f(x + .4 * s)} ${f(y - 7 * s)} Q${f(x + .4 * s + dx * s * .6)} ${f(y - 7 * s + (dy - 2) * s * .5)} ${f(x + .4 * s + dx * s)} ${f(y - 7 * s + dy * s)}" fill="none" stroke="#4c9a58" stroke-width="${1.2 * s}" stroke-linecap="round"/>`).join('');
  return `<clipPath id="${u}c"><rect x="4.6" y="4.6" width="90.8" height="73"/></clipPath><g clip-path="url(#${u}c)">
    <circle cx="28" cy="20" r="5.4" fill="${P.carn}" ${W(1.1)}/>
    <path d="M4 ${H} L4 80 L96 80 L96 ${H}Z" fill="#d8b476"/>
    <path d="M4 ${H} H96" stroke="${G}" stroke-width="1"/>
    <path d="M14 ${H} L20 ${H - 7} L26 ${H}Z M22 ${H} L26 ${H - 4.6} L30 ${H}Z" fill="${P.cream}" stroke="${G}" stroke-width=".7"/><path d="M20 ${H - 7} L26 ${H} H22Z" fill="#c9b283"/>
    <path d="M78 ${H + 10} q3 -1 6 0 M14 ${H + 18} q4 -1.4 8 0 M80 ${H + 24} q3 -1 7 0" stroke="#b8904f" stroke-width=".8" fill="none"/>
    <path d="${bank}" fill="#4c9a58" stroke="${G}" stroke-width=".8"/>
    <path d="${river}" fill="${P.lapis}" stroke="${G}" stroke-width="1"/>${lines}
    ${palm(30, 66, 1.3)}${palm(36, 72, 1.5)}${palm(80, 60, 1.2)}${palm(86, 69, 1.5)}${palm(49, 44, .7)}${palm(67, 46, .7)}
    <g transform="translate(53 61)"><path d="M-9 0 Q0 5 9 0 Q10 -2 11 -4 Q4 .6 -11 -4 Q-10 -2 -9 0Z" fill="${G}" stroke="${P.goldD}" stroke-width=".6"/><path d="M-1 -1 V-15" stroke="#8a5a2c" stroke-width="1"/><path d="M-6 -14 Q-1 -16 4 -14 L3 -4 Q-1 -5 -5 -4Z" fill="${P.cream}" stroke="${G}" stroke-width=".8"/></g></g>`;
};
