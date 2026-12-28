import { svgAsset } from '../compiler/sb3.js';
// 4x6 stroke font. Each glyph is a list of strokes, each stroke a run of "xy" digit pairs.
const G = {
  A: '00041626444000 0343', B: '000636454433 033342413000', C: '45362615011030 3041', D: '00062644422000', E: '46060040 0333', F: '460600 0333',
  G: '45361605011030414323', H: '0006 4046 0343', I: '0040 0646 2026', J: '46412010 1001', K: '0006 460340', L: '060040', M: '0006234640', N: '00064046',
  O: '100105163645413010', P: '00063645443303', Q: '100105163645413010 2240', R: '00063645443303 2340', S: '4536160504134342413010 1001', T: '0646 2620',
  U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320', Z: '06460040',
  0: '100105163645413010 0145', 1: '152620 1030', 2: '051636454401 010040', 3: '051636454433 23334241301001', 4: '30360242', 5: '4606033342413000', 6: '4536160501103041423303', 7: '064610', 8: '130405163645443313021110304142 4233', 9: '011030414536160504133343',
  '.': '2021', ',': '2110', ':': '2122 2425', '!': '2020 2226', '?': '05163645442322 2020', '-': '1333', '+': '1333 2224', '/': '0046', '%': '0046 0506 4140', '(': '36242230', ')': '16343210'.replace('3432', '2422'), "'": '2624', '=': '1232 1434', '<': '351331', '>': '153311', '*': '1434 2325 1335', '_': '0040', '#': '1016 3036 0242 0444'
};
export function buildFont() {
  const glyphs = [], at = [], x = [], y = [];
  for (const ch in G) {
    glyphs.push(ch); at.push(x.length + 1);
    G[ch].split(' ').forEach((s, k) => {
      if (k) { x.push(-1); y.push(0); }
      for (let i = 0; i + 1 < s.length; i += 2) { x.push(+s[i]); y.push(+s[i + 1]); }
    });
  }
  at.push(x.length + 1);
  return { glyphs, at, x, y };
}
/** A text as one costume, 10 pixels per unit: stamping it costs far less than drawing the strokes with the pen. */
export function textCostume(text, hex) {
  const w = 60 * text.length, d = [...text.toUpperCase()].map((ch, k) => (G[ch] || '').split(' ').map(s => Array.from({ length: s.length >> 1 }, (_, i) => `${i ? 'L' : 'M'}${8 + 60 * k + 10 * s[2 * i]} ${68 - 10 * s[2 * i + 1]}`).join('')).join('')).join('');
  return svgAsset(`${text} ${hex}`, `<svg version="1.1" width="${w}" height="76" viewBox="0 0 ${w} 76" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="76" fill="none"/><path d="${d}" fill="none" stroke="${hex}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`, 8, 68);
}
export const LETTERS = Object.keys(G), STROKES = G;
