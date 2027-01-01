import fs from 'fs';
import { P } from './inlay.mjs';
import { A, tile, disk } from './tiles.mjs';
const G = P.gold;
export function boat(disk1) {
  // the solar barque: papyrus-bundle hull with umbel prow and stern, a shrine amidships carrying the sun disk
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 90" width="100%">
  <defs><clipPath id="hull"><path d="M22 52 Q100 76 178 52 Q172 66 150 70 H50 Q28 66 22 52Z"/></clipPath></defs>
  <path d="M8 80 Q30 76 50 80 T92 80 T134 80 T176 80 T200 80" fill="none" stroke="${P.turq}" stroke-width="1.4" opacity=".7"/><path d="M0 86 Q22 82 44 86 T88 86 T132 86 T176 86 T220 86" fill="none" stroke="${P.lapisL}" stroke-width="1.2" opacity=".5"/>
  <path d="M22 52 Q100 76 178 52 Q172 66 150 70 H50 Q28 66 22 52Z" fill="${G}" stroke="${P.goldD}" stroke-width="1"/>
  <g clip-path="url(#hull)">${[0, 1, 2].map((i) => `<path d="M10 ${58 + i * 4} Q100 ${82 + i * 4} 190 ${58 + i * 4}" fill="none" stroke="${[P.lapis, P.carn, P.turq][i]}" stroke-width="2"/>`).join('')}</g>
  <path d="M22 52 Q14 40 20 24 Q22 20 24 24 Q20 40 30 54Z" fill="${G}" stroke="${P.goldD}" stroke-width=".8"/><path d="M20 24 L12 14 Q20 10 28 14Z" fill="#4c9a58" stroke="${G}" stroke-width="1"/>
  <path d="M178 52 Q186 40 180 24 Q178 20 176 24 Q180 40 170 54Z" fill="${G}" stroke="${P.goldD}" stroke-width=".8"/><path d="M180 24 L172 14 Q180 10 188 14Z" fill="#4c9a58" stroke="${G}" stroke-width="1"/>
  ${[30, 40, 160, 170].map((x) => `<path d="M${x} ${x < 100 ? 60 - (x - 30) * .25 : 60 - (170 - x) * .25} v-3" stroke="${P.goldD}" stroke-width=".6"/>`).join('')}
  <rect x="70" y="50" width="60" height="6" fill="${P.lapis}" stroke="${G}" stroke-width="1"/>
  <path d="M74 50 V28 M126 50 V28" stroke="${G}" stroke-width="2.4"/><path d="M68 28 Q100 20 132 28 L132 31 Q100 23 68 31Z" fill="${G}" stroke="${P.goldD}" stroke-width=".6"/>
  ${[...Array(9)].map((_, i) => `<rect x="${71 + i * 6.6}" y="25" width="3.4" height="3" fill="${[P.lapis, P.carn, P.turq][i % 3]}" transform="translate(0 ${Math.abs(i - 4) * .9})"/>`).join('')}
  <foreignObject x="80" y="12" width="40" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="width:40px;height:40px">${disk(disk1).replace('<svg ', '<svg width="40" height="40" ')}</div></foreignObject>
  </svg>`;
}
const T = (k, nm, a, s) => tile(k, nm, A[a]).replace('<svg ', `<svg width="${s}" height="${s}" `);
const raMini = (s) => T('ra', 'Ra', 'ra', s);
const slot = (s, inner = '') => `<div style="width:${s}px;height:${s}px;border-radius:7px;background:rgba(0,0,0,.28);box-shadow:inset 0 0 0 1.4px rgba(214,165,58,.45)">${inner}</div>`;
const auction = [['monument', 'Sphinx', 'sphinx'], ['god', 'God', 'god'], ['pharaoh', 'Pharaoh', 'pharaoh'], ['nile', 'Nile', 'nile'], ['civ', 'Writing', 'writing']];
const players = [['Riley', '#d6a53a', [13, 8, 5], 2], ['Sam', '#4aa8d8', [12, 9], 1], ['Jo', '#c75a8a', [11, 10, 7], 3]];
const html = `<body style="margin:0;background:#1a120b;font-family:Georgia,serif;color:#ecd9a8">
<div style="width:390px;margin:0 auto;padding:14px 14px 22px;box-sizing:border-box;background:radial-gradient(140% 50% at 50% 0%,#3a2716 0%,#1a120b 100%);min-height:100vh">
 <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
  <div style="font-size:12px;letter-spacing:2px;color:#ecc868">EPOCH</div>
  ${[1, 2, 3].map((e) => `<div style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;${e === 1 ? 'background:#d6a53a;color:#1a120b' : 'box-shadow:inset 0 0 0 1.4px #8c6214;color:#8c6214'}">${['I', 'II', 'III'][e - 1]}</div>`).join('')}
  <div style="margin-left:auto;font-size:12px;opacity:.7">42 tiles left</div></div>
 <div style="font-size:11px;letter-spacing:2px;color:#ecc868;margin-bottom:5px">RA TRACK <span style="opacity:.6;letter-spacing:0">the epoch ends on the 8th Ra</span></div>
 <div style="display:flex;gap:2px;padding:5px;border-radius:9px;background:#5a1a10;box-shadow:inset 0 0 0 1.6px #d6a53a;margin-bottom:14px">${[...Array(8)].map((_, i) => `<div style="flex:1">${slot(40, i < 3 ? raMini(40) : '')}</div>`).join('')}</div>
 <div style="font-size:11px;letter-spacing:2px;color:#ecc868;margin-bottom:5px">AUCTION TRACK</div>
 <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:9px;border-radius:10px;background:#2e2136;box-shadow:inset 0 0 0 1.6px #d6a53a">${[...Array(8)].map((_, i) => slot(76, auction[i] ? T(auction[i][0], auction[i][1], auction[i][2], 76) : '')).join('')}</div>
 <div style="margin:10px 30px 4px">${boat(1)}</div>
 <div style="text-align:center;font-size:12px;opacity:.75;margin-bottom:12px">The winner takes the track and this sun disk</div>
 <div style="display:flex;flex-direction:column;gap:8px">${players.map(([n, c, ds, k], i) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,${i === 0 ? .08 : .04});box-shadow:inset 3px 0 0 ${c}">
   <div style="width:60px;font-size:14px;color:${c}">${n}</div>
   <div style="display:flex;gap:5px">${ds.map((d) => disk(d).replace('<svg ', '<svg width="34" height="34" ')).join('')}${i === 2 ? disk(null).replace('<svg ', '<svg width="34" height="34" ') : ''}</div>
   <div style="margin-left:auto;font-size:12px;opacity:.75">${k} ${k === 1 ? 'tile' : 'tiles'}</div></div>`).join('')}</div>
</div></body>`;
fs.writeFileSync('table.html', html);
