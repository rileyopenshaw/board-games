import { P, ART } from './inlay.mjs';
const f = (x) => Math.round(x * 100) / 100;
const spark = (x, y, r, c = '#fff6d2') => `<path d="M${x} ${y - r} Q${x + r * .16} ${y - r * .16} ${x + r} ${y} Q${x + r * .16} ${y + r * .16} ${x} ${y + r} Q${x - r * .16} ${y + r * .16} ${x - r} ${y} Q${x - r * .16} ${y - r * .16} ${x} ${y - r}Z" fill="${c}"/>`;
const rays = (cx, cy, n, a, b) => [...Array(n)].map((_, i) => { const t = i * 2 * Math.PI / n, d = Math.PI / n * .55; return `<path d="M${cx} ${cy} L${f(cx + 80 * Math.cos(t - d))} ${f(cy + 80 * Math.sin(t - d))} L${f(cx + 80 * Math.cos(t + d))} ${f(cy + 80 * Math.sin(t + d))}Z" fill="${i % 2 ? a : b}"/>`; }).join('');
const BG = 'x="4.6" y="4.6" width="90.8" height="90.8" rx="3.4"';

export const god = (u) => `<defs>
  <radialGradient id="${u}bg" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#7fe6d6"/><stop offset=".35" stop-color="#1f8f86"/><stop offset="1" stop-color="#0a3a3b"/></radialGradient>
  <radialGradient id="${u}gl" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff8d8" stop-opacity=".85"/><stop offset=".5" stop-color="#ffe9a0" stop-opacity=".25"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>
  <linearGradient id="${u}sh" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity=".22"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/><stop offset=".6" stop-color="#fff" stop-opacity=".12"/><stop offset=".66" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="${u}cl"><rect ${BG}/></clipPath></defs>
  <g clip-path="url(#${u}cl)"><rect ${BG} fill="url(#${u}bg)"/>${rays(50, 40, 32, 'rgba(236,200,104,.42)', 'rgba(255,255,255,.08)')}
  <circle cx="50" cy="40" r="34" fill="url(#${u}gl)"/>
  <circle cx="50" cy="41" r="31" fill="none" stroke="${P.goldL}" stroke-width=".8" opacity=".8"/><circle cx="50" cy="41" r="33.4" fill="none" stroke="${P.goldL}" stroke-width=".4" stroke-dasharray="1 1.6" opacity=".8"/>
  ${ART.eye(u)}
  ${spark(20, 16, 3.2)}${spark(82, 20, 2.4)}${spark(76, 62, 3)}${spark(23, 60, 2)}${spark(66, 12, 1.6)}${spark(35, 70, 1.4)}
  <rect ${BG} fill="url(#${u}sh)"/></g>`;

export const gold = (u) => {
  const bar = (x, y, w = 21) => `<path d="M${x + 2.6} ${y - 4.4} H${x + w - 2.6} L${x + w} ${y} H${x}Z" fill="url(#${u}top)" stroke="${P.goldD}" stroke-width=".5"/>
    <rect x="${x}" y="${y}" width="${w}" height="8" fill="url(#${u}fr)" stroke="${P.goldD}" stroke-width=".6"/>
    <path d="M${x + .8} ${y + .9} H${x + w - .8}" stroke="#f6e2a0" stroke-width=".6" opacity=".7"/>
    <g transform="translate(${x + w / 2} ${y + 4})"><ellipse cx="0" cy="-1.3" rx="1.3" ry="1.5" fill="none" stroke="${P.goldD}" stroke-width=".55"/><path d="M-2 .3 H2 M0 .2 V3" stroke="${P.goldD}" stroke-width=".55"/></g>`;
  const ring = (x, y, r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * .45}" fill="none" stroke="${P.goldD}" stroke-width="3.2"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * .45}" fill="none" stroke="url(#${u}fr)" stroke-width="2.2"/><path d="M${x - r * .7} ${y - r * .32} Q${x} ${y - r * .52} ${x + r * .5} ${y - r * .38}" fill="none" stroke="#fff4c4" stroke-width=".6"/>`;
  return `<defs>
  <radialGradient id="${u}bg" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#b98414"/><stop offset=".55" stop-color="#7a520c"/><stop offset="1" stop-color="#3f2904"/></radialGradient>
  <linearGradient id="${u}fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d377"/><stop offset=".35" stop-color="#e2b245"/><stop offset=".7" stop-color="#c8901e"/><stop offset="1" stop-color="#8c5c0c"/></linearGradient>
  <linearGradient id="${u}top" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f7d879"/><stop offset=".5" stop-color="#f6df98"/><stop offset="1" stop-color="#f0c450"/></linearGradient>
  <radialGradient id="${u}gl" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c0" stop-opacity=".6"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></radialGradient>
  <clipPath id="${u}cl"><rect ${BG}/></clipPath></defs>
  <g clip-path="url(#${u}cl)">
  <ellipse cx="50" cy="71" rx="38" ry="2.6" fill="#000" opacity=".22"/>
  ${bar(17, 62)}${bar(39.5, 62)}${bar(62, 62)}${bar(28.2, 53.6)}${bar(50.8, 53.6)}${bar(39.5, 45.2)}
  ${ring(22, 44, 7)}${ring(79, 46, 6)}
  </g>`;
};
