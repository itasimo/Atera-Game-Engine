// Pictures of things cut into strips. Scratch can only stamp a whole costume, so when a wall or a block hides one part of a thing,
// the game stamps the strips that are in view. All of them have their center where the whole picture has it.
import { decodePng, pngOf } from '../engine/raster.js';

export const CUTS = 6;
/** @param c the costume @param n how many strips @param w,h its size → costumes, or null when the picture cannot be read (JPEG) */
export function stripsOf(c, n, w, h) {
  const make = (i, x, more) => ({ ...c, name: `${c.name} strip ${i + 1}`, cx: c.cx - x, ...more });
  if (c.format === 'svg') {
    const text = typeof c.data === 'string' ? c.data : new TextDecoder().decode(c.data), head = text.match(/^<svg[^>]*>/)?.[0]; if (!head) return null; const rest = text.slice(head.length);
    // each strip goes a little over the next one: two soft borders side by side would show a line
    return Array.from({ length: n }, (_, i) => { const x = w * i / n, wide = w / n + (i < n - 1 ? 0.6 : 0), out = `<svg version="1.1" width="${wide}" height="${h}" viewBox="${x} 0 ${wide} ${h}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${rest}`; return make(i, x, { data: new TextEncoder().encode(out) }); });
  }
  if (c.format !== 'png') return null; let p; try { p = decodePng(c.data); } catch { return null; }
  const k = p.w / w, at = i => Math.round(p.w * i / n); if (p.w < n) return null;
  return Array.from({ length: n }, (_, i) => { const x0 = at(i), t = at(i + 1) - x0, px = new Uint8Array(t * p.h * 4); for (let y = 0; y < p.h; y++) px.set(p.px.subarray((y * p.w + x0) * 4, (y * p.w + x0 + t) * 4), y * t * 4); return make(i, x0 / k, { data: pngOf({ w: t, h: p.h, px }) }); });
}
