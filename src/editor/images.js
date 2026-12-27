// Imported pictures: walls become 32 × 32 pixels with few colors, so that the pen draws few strokes; things stay pictures, not too big.
import { TEXELS } from '../sector/textures.js';

/** The colors that describe these pixels best (each one is the mean of those near it). */
export function fewColors(px, n = 12) {
  let cs = [px.slice().sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])[px.length >> 1]]; const d = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, near = p => { let k = 0; cs.forEach((c, i) => { if (d(p, c) < d(p, cs[k])) k = i; }); return k; };
  while (cs.length < n) { let far = null, m = 30; for (const p of px) { const v = d(p, cs[near(p)]); if (v > m) { m = v; far = p; } } if (!far) break; cs.push(far); }
  for (let t = 0; t < 8; t++) { const s = cs.map(() => [0, 0, 0, 0]); for (const p of px) { const q = s[near(p)]; q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; q[3]++; } cs = cs.map((c, i) => s[i][3] ? s[i].slice(0, 3).map(v => v / s[i][3]) : c); }
  const hex = cs.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')); return px.map(p => hex[near(p)]);
}
export async function readImage(bytes, use) {
  const b = await createImageBitmap(new Blob([bytes])), c = document.createElement('canvas'), f = Math.min(1, 160 / Math.max(b.width, b.height)); [c.width, c.height] = use === 'texture' ? [TEXELS, TEXELS] : [Math.max(1, Math.round(b.width * f)), Math.max(1, Math.round(b.height * f))];
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height);
  if (use !== 'texture') return { data: c.toDataURL('image/png').split(',')[1], format: 'png', w: c.width, h: c.height };
  const d = g.getImageData(0, 0, TEXELS, TEXELS).data, px = []; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; px.push([d[i] * a, d[i + 1] * a, d[i + 2] * a]); } return { size: 2, pixels: fewColors(px) };
}
