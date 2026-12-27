// Lights that move during the game. What does not depend on the exact position of the lamp is worked out at export:
// for every cell of the level, which faces a lamp standing there can reach, and how much of it walls hide.
import { dot } from './meshes.js';

const JIT = [[0, 0, 0], [0.7, 0.4, 0.7], [-0.7, -0.4, 0.7], [0.7, -0.4, -0.7], [-0.7, 0.4, -0.7]];

/**
 * @param faces [{ id, rec, c: centre, n, d, r: radius }]
 * @returns { lo, cell, n, at, count, list, objAt, objCount, objs }: list items are face id + visibility * 0.9
 */
export function reach(faces, lighting, range, shadows, cells = 600, most = 120000) {
  const lo = [0, 1, 2].map(k => Math.min(...faces.map(f => f.c[k])) - 1), hi = [0, 1, 2].map(k => Math.max(...faces.map(f => f.c[k])) + 1); hi[1] += Math.min(4, range / 2);
  let cell = 1.5, n; for (;; cell *= 1.06) { n = lo.map((v, k) => Math.max(1, Math.ceil((hi[k] - v) / cell))); if (n[0] * n[1] * n[2] <= cells) break; }
  const out = { lo, cell, n, at: [], count: [], list: [], objAt: [], objCount: [], objs: [] };
  for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) {
    const c = [x, y, z].map((v, k) => lo[k] + (v + 0.5) * cell), eyes = JIT.map(j => j.map((v, k) => c[k] + v * cell)).filter(e => !lighting.inside(e)), objs = new Set();
    out.at.push(out.list.length); out.objAt.push(out.objs.length);
    if (out.list.length > most) { if (cells > 8) return reach(faces, lighting, range, shadows, Math.floor(cells * 0.6), most); throw new Error('The movable lights reach too many faces: give them a smaller range, or raise Moving light detail in World Settings.'); }
    if (eyes.length) for (const f of faces) {
      const far = Math.hypot(...f.c.map((v, k) => Math.max(0, Math.abs(v - c[k]) - cell / 2))); if (far > range) continue;
      if (dot(f.n, c) - f.d + cell / 2 * f.n.reduce((a, v) => a + Math.abs(v), 0) <= 0) continue; // always behind it
      let hit = 0, all = 0;
      for (const e of eyes) { if (dot(f.n, e) - f.d < 0.02) continue; all++; const p = f.c.map((v, k) => v + f.n[k] * 2e-3), v = e.map((a, k) => a - p[k]), L = Math.hypot(...v); if (!shadows || !lighting.blocked(p, v.map(a => a / L), L)) hit++; }
      if (!all) { all = 1; hit = 1; } if (!hit) continue;
      out.list.push(f.id + Math.round(hit / all * 90) / 100); objs.add(f.rec);
    }
    out.count.push(out.list.length - out.at[out.at.length - 1]); out.objs.push(...objs); out.objCount.push(objs.size);
  }
  return out;
}
/** Fade with distance, by (distance / range)² × 200. The game reads this instead of taking a square root per face. */
export const FALL = Array.from({ length: 200 }, (_, i) => { const u = (i + 0.5) / 200; return Math.round((1 - u) ** 2 / Math.sqrt(u) * 1e4) / 1e4; });
/** 1 / distance, on the same scale. */
export const INV = Array.from({ length: 200 }, (_, i) => Math.round(1e4 / Math.sqrt((i + 0.5) / 200)) / 1e4);
