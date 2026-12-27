// Imported pictures: textures become 32 × 32 pixels with few colors, so that the pen draws few strokes; things stay pictures, not too big.
// An animated GIF, or a strip of square pictures in a row or in a column, becomes an animation.
import { TEXELS } from '../sector/textures.js';

const MOST = 12; // frames
/** The colors that describe these pixels best (each one is the mean of those near it). */
export function fewColors(px, n = 12) {
  const all = px; if (px.length > 6000) px = px.filter((_, i) => i % Math.ceil(px.length / 6000) === 0);
  let cs = [px.slice().sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])[px.length >> 1]]; const d = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, near = p => { let k = 0; cs.forEach((c, i) => { if (d(p, c) < d(p, cs[k])) k = i; }); return k; };
  while (cs.length < n) { let far = null, m = 30; for (const p of px) { const v = d(p, cs[near(p)]); if (v > m) { m = v; far = p; } } if (!far) break; cs.push(far); }
  for (let t = 0; t < 8; t++) { const s = cs.map(() => [0, 0, 0, 0]); for (const p of px) { const q = s[near(p)]; q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; q[3]++; } cs = cs.map((c, i) => s[i][3] ? s[i].slice(0, 3).map(v => v / s[i][3]) : c); }
  const hex = cs.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')); return all.map(p => hex[near(p)]);
}
/** Where the frames of a strip are: [x, y, side]. One frame if it is not a strip. */
export function cells(w, h) {
  const n = w > h ? w / h : h / w; if (n < 2 || Math.abs(n - Math.round(n)) > 0.01) return null;
  return Array.from({ length: Math.round(n) }, (_, i) => w > h ? [i * h, 0, h] : [0, i * w, w]);
}
const some = l => l.length <= MOST ? l : Array.from({ length: MOST }, (_, i) => l[Math.floor(i * l.length / MOST)]);
async function gif(bytes) {
  if (!('ImageDecoder' in window)) return null; const d = new ImageDecoder({ data: bytes.slice(), type: 'image/gif' }); await d.tracks.ready; const n = d.tracks.selectedTrack.frameCount; if (n < 2) return null;
  const list = some(Array.from({ length: n }, (_, i) => i)), images = []; let time = 0; for (let i = 0; i < n; i++) { const { image } = await d.decode({ frameIndex: i }); time += (image.duration || 1e5) / 1e6; if (list.includes(i)) images.push(await createImageBitmap(image)); image.close(); }
  d.close(); return { images, fps: Math.max(1, Math.min(30, Math.round(images.length / time * 10) / 10)) };
}
export async function readImage(bytes, use) {
  const moving = String.fromCharCode(...bytes.subarray(0, 4)) === 'GIF8' ? await gif(bytes) : null, b = moving ? moving.images[0] : await createImageBitmap(new Blob([bytes])), c = document.createElement('canvas'), f = Math.min(1, 160 / Math.max(b.width, b.height));
  [c.width, c.height] = use === 'texture' ? [TEXELS, TEXELS] : [Math.max(1, Math.round(b.width * f)), Math.max(1, Math.round(b.height * f))];
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; const draw = (i, x = 0, y = 0, w = i.width, h = i.height) => { g.clearRect(0, 0, c.width, c.height); g.drawImage(i, x, y, w, h, 0, 0, c.width, c.height); };
  if (use !== 'texture') {
    const all = (moving?.images || [b]).map(i => { draw(i); return c.toDataURL('image/png').split(',')[1]; }); return { data: all[0], format: 'png', w: c.width, h: c.height, ...(all.length > 1 && { frames: all, fps: moving.fps }) };
  }
  const parts = moving ? null : cells(b.width, b.height), px = []; const read = () => { const d = g.getImageData(0, 0, TEXELS, TEXELS).data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; px.push([d[i] * a, d[i + 1] * a, d[i + 2] * a]); } };
  if (moving) for (const i of moving.images) { draw(i); read(); } else if (parts) for (const [x, y, s] of some(parts)) { draw(b, x, y, s, s); read(); } else { draw(b); read(); }
  const colors = fewColors(px), n = colors.length / TEXELS ** 2, frames = Array.from({ length: n }, (_, k) => colors.slice(k * TEXELS ** 2, (k + 1) * TEXELS ** 2)); return { size: 2, pixels: frames[0], ...(n > 1 && { frames, fps: moving?.fps || 8 }) };
}
