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
const some = (l, most = MOST) => l.length <= most ? l : Array.from({ length: most }, (_, i) => l[Math.floor(i * l.length / most)]);
async function gif(bytes, most) {
  if (!('ImageDecoder' in window)) return null; const d = new ImageDecoder({ data: bytes.slice(), type: 'image/gif' }); await d.tracks.ready; const n = d.tracks.selectedTrack.frameCount; if (n < 2) return null;
  const list = some(Array.from({ length: n }, (_, i) => i), most), images = []; let time = 0; for (let i = 0; i < n; i++) { const { image } = await d.decode({ frameIndex: i }); time += (image.duration || 1e5) / 1e6; if (list.includes(i)) images.push(await createImageBitmap(image)); image.close(); }
  d.close(); return { images, fps: Math.max(1, Math.min(30, Math.round(images.length / time * 10) / 10)) };
}
/** The colors along the upper and the lower edge of a picture, so that a sky goes on in them. Null where it is transparent. */
export async function edges(a) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), i = await createImageBitmap(await (await fetch(`data:image/${a.format};base64,${a.data}`)).blob()); [c.width, c.height] = [i.width, i.height]; g.drawImage(i, 0, 0);
  return [0, i.height - 1].map(y => mean(g.getImageData(0, y, i.width, 1).data));
}
export function mean(d) { const t = [0, 0, 0], n = d.length / 4; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 250) return null; for (let k = 0; k < 3; k++) t[k] += d[i + k]; } return '#' + t.map(v => Math.round(v / n).toString(16).padStart(2, '0')).join(''); }
/** How much smaller a picture gets. A sky goes around the player, so it keeps more: what counts there is how many pixels it has. */
export const shrink = (use, w, h, moving) => use === 'sky' && !moving ? Math.min(1, 1920 / Math.max(w, h), Math.sqrt(6e5 / (w * h))) : Math.min(1, (use === 'screen' || use === 'sky' ? 480 : 160) / Math.max(w, h));
export async function readImage(bytes, use) {
  const moving = String.fromCharCode(...bytes.subarray(0, 4)) === 'GIF8' ? await gif(bytes) : null, b = moving ? moving.images[0] : await createImageBitmap(new Blob([bytes])), c = document.createElement('canvas'), f = shrink(use, b.width, b.height, !!moving);
  [c.width, c.height] = use === 'texture' ? [TEXELS, TEXELS] : [Math.max(1, Math.round(b.width * f)), Math.max(1, Math.round(b.height * f))];
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; const draw = (i, x = 0, y = 0, w = i.width, h = i.height) => { g.clearRect(0, 0, c.width, c.height); g.drawImage(i, x, y, w, h, 0, 0, c.width, c.height); };
  if (use !== 'texture') {
    const all = (moving?.images || [b]).map(i => { draw(i); return c.toDataURL('image/png').split(',')[1]; }); return { data: all[0], format: 'png', w: c.width, h: c.height, ...(all.length > 1 && { frames: all, fps: moving.fps }) };
  }
  const parts = moving ? null : cells(b.width, b.height), px = []; const read = () => { const d = g.getImageData(0, 0, TEXELS, TEXELS).data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; px.push([d[i] * a, d[i + 1] * a, d[i + 2] * a]); } };
  if (moving) for (const i of moving.images) { draw(i); read(); } else if (parts) for (const [x, y, s] of some(parts)) { draw(b, x, y, s, s); read(); } else { draw(b); read(); }
  const colors = fewColors(px), n = colors.length / TEXELS ** 2, frames = Array.from({ length: n }, (_, k) => colors.slice(k * TEXELS ** 2, (k + 1) * TEXELS ** 2)); return { size: 2, pixels: frames[0], ...(n > 1 && { frames, fps: moving?.fps || 8 }) };
}
// ---------------------------------------------------------------- videos
// A video becomes the costumes of a sprite: small JPEG pictures, so that a project stays well below the limits of Scratch.
const MOST_FRAMES = 200, small = (w, t) => { const f = Math.min(1, 320 / w, 240 / t); return [Math.max(2, Math.round(w * f)), Math.max(2, Math.round(t * f))]; };
const shot = (g, i, x) => { g.drawImage(i, 0, 0, g.canvas.width, g.canvas.height); return g.canvas.toDataURL('image/jpeg', x).split(',')[1]; };
const canvasOf = (w, t) => { const c = document.createElement('canvas'); [c.width, c.height] = small(w, t); return c.getContext('2d'); };
/** All the pixels of a picture as they are, to take colors from: { w, h, px }. */
export async function pixelsOf(bytes, type) {
  const b = await createImageBitmap(new Blob([bytes], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), k = Math.min(1, 1024 / Math.max(b.width, b.height)), w = Math.max(1, Math.round(b.width * k)), h = Math.max(1, Math.round(b.height * k)), c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  c.imageSmoothingEnabled = k < 1; c.drawImage(b, 0, 0, w, h); b.close(); return { w, h, px: c.getImageData(0, 0, w, h).data };
}
export async function readVideo(bytes, type, step) {
  const v = document.createElement('video'), url = URL.createObjectURL(new Blob([bytes], { type })), when = (ev, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('this video cannot be read')), ms); v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(new Error('this kind of video cannot be read: use MP4 or WebM')); }, { once: true }); });
  v.muted = true; v.preload = 'auto'; try {
    const ready = when('loadeddata'); v.src = url; await ready; let long = v.duration; if (!isFinite(long)) { const d = when('durationchange'); v.currentTime = 1e7; await d; long = v.duration; }
    const fps = Math.max(5, Math.min(10, Math.floor(MOST_FRAMES / long * 10) / 10)), n = Math.max(1, Math.min(MOST_FRAMES, Math.floor(long * fps))), g = canvasOf(v.videoWidth, v.videoHeight), frames = [];
    for (let i = 0; i < n; i++) { const s = when('seeked'); v.currentTime = Math.min(long - 0.01, (i + 0.5) / fps); await s; frames.push(shot(g, v, 0.7)); step?.((i + 1) / n); }
    return { frames, format: 'jpg', w: g.canvas.width, h: g.canvas.height, fps, cut: long * fps > n + 1 ? n / fps : 0 };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
/** Pictures one after the other, or an animated GIF. */
export async function videoFrom(files, fps = 10) {
  const moving = files.length === 1 ? await gif(files[0], MOST_FRAMES) : null, list = moving?.images || await Promise.all(files.slice(0, MOST_FRAMES).map(b => createImageBitmap(new Blob([b])))), g = canvasOf(list[0].width, list[0].height); return { frames: list.map(i => { g.fillRect(0, 0, 999, 999); return shot(g, i, 0.75); }), format: 'jpg', w: g.canvas.width, h: g.canvas.height, fps: moving?.fps || fps };
}
