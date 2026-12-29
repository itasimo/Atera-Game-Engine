// What the picture editor does to pixels. A picture is a list of rows of colors: '#rrggbb', '#rrggbbaa' if one sees through it, null where there is nothing.
// What comes out of here is the same thing that importing a file gives: the engine cannot tell them apart.
import { TEXELS } from '../sector/textures.js';
import { fewColors } from './images.js';

export const MOST_COLORS = 12, MOST_FRAMES = 12;
/** The pixels that are changed by a brush at x, y. */
export function brush(w, h, x, y, size, mirror = false) {
  const out = new Set(), a = Math.floor((size - 1) / 2); for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const X = x - a + i, Y = y - a + j; if (Y < 0 || Y >= h) continue; for (const q of mirror ? [X, w - 1 - X] : [X]) if (q >= 0 && q < w) out.add(Y * w + q); } return [...out];
}
/** The points of a line, so that a fast mouse leaves no holes. */
export function line(x0, y0, x1, y1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); return Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + (x1 - x0) * i / (n || 1)), Math.round(y0 + (y1 - y0) * i / (n || 1))]); }
/** Everything of the same color around x, y. */
export function flood(px, w, h, x, y, color) {
  const from = px[y * w + x]; if (from === color) return px; const out = px.slice(), todo = [y * w + x]; out[todo[0]] = color;
  while (todo.length) { const k = todo.pop(), X = k % w; for (const n of [X > 0 && k - 1, X < w - 1 && k + 1, k - w, k + w]) if (n !== false && n >= 0 && n < w * h && out[n] === from) { out[n] = color; todo.push(n); } } return out;
}
/** Takes the pixels of a rectangle out: `cut` is them, `rest` what stays, with `hole` where they were. */
export function takeOut(px, w, r, hole = null) {
  const cut = [], rest = px.slice(); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const k = (r.y + y) * w + r.x + x; cut.push(px[k]); rest[k] = hole; } return { cut, rest };
}
/** Puts them down at x, y, also partly outside. Where they are empty, what is below stays. */
export function putDown(rest, w, h, cut, cw, x, y) {
  const out = rest.slice(); cut.forEach((c, i) => { const X = x + i % cw, Y = y + Math.floor(i / cw); if (c && X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = c; }); return out;
}
/** The rectangle between two points, inside the picture; null if there is nothing of it. */
export function rectOf([x0, y0], [x1, y1], w, h) {
  const a = Math.max(0, Math.min(x0, x1)), b = Math.max(0, Math.min(y0, y1)), c = Math.min(w - 1, Math.max(x0, x1)), d = Math.min(h - 1, Math.max(y0, y1)); return c < a || d < b ? null : { x: a, y: b, w: c - a + 1, h: d - b + 1 };
}
export const swap = (px, a, b) => px.map(c => c === a ? b : c);
export const colorsOf = frames => { const n = new Map(); for (const f of frames) for (const c of f) if (c) n.set(c, (n.get(c) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(q => q[0]); };
/** The same picture with few colors: fewer lines for the pen. */
export function reduce(frames, most = MOST_COLORS) {
  const all = frames.flat().map(c => [1, 3, 5].map(k => parseInt((c || '#000000').slice(k, k + 2), 16))), few = fewColors(all, most); let i = 0; return frames.map(f => f.map(() => few[i++]));
}
/** A texture as importing makes it. */
export const toTexture = ({ frames, size = 2, fps = 8 }) => { const all = frames.map(f => f.map(c => (c || '#000000').slice(0, 7))); return { size, pixels: all[0], ...(all.length > 1 && { frames: all, fps }) }; };
export const fromTexture = t => { const frames = t.frames || [t.pixels]; return { w: TEXELS, h: TEXELS, size: t.size || 2, fps: t.fps || 8, frames }; };
/** A picture on another canvas size: what is there stays in the middle, on the ground. */
export function resize(px, w, h, W, H) { const dx = Math.floor((W - w) / 2), dy = H - h; return Array.from({ length: W * H }, (_, k) => { const x = k % W - dx, y = Math.floor(k / W) - dy; return x >= 0 && x < w && y >= 0 && y < h ? px[y * w + x] : null; }); }
