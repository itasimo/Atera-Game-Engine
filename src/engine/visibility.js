// What can be seen from where, computed while exporting (a "potentially visible set").
// The level is divided into cells. For each cell we cast rays towards every static object; what no ray reaches is
// behind something, and the game does not even look at it while the camera is in that cell.
import { normal, dot } from './meshes.js';
import { Bvh } from './bvh.js';

/** Points spread over the faces of an object, a little inside their borders. */
function targets(verts, faces) {
  const out = [];
  for (const { v } of faces) {
    const q = v.map(i => verts[i]), P = q.length === 4 ? q : [q[0], q[1], q[2], q[2]], n = normal(verts, v);
    const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), N = s => Math.max(2, Math.min(6, Math.ceil(s / 1.5) + 1));
    const A = N(Math.max(side(P[0], P[1]), side(P[2], P[3]))), B = N(Math.max(side(P[1], P[2]), side(P[3], P[0])));
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const u = 0.03 + 0.94 * i / (A - 1), w = 0.03 + 0.94 * j / (B - 1); out.push({ n, p: [0, 1, 2].map(k => (P[0][k] * (1 - u) + P[1][k] * u) * (1 - w) + (P[3][k] * (1 - u) + P[2][k] * u) * w + n[k] * 1e-3) }); }
  }
  // a fixed shuffle: a visible object is then usually confirmed by one of the first rays
  let r = 12345; for (let i = out.length - 1; i > 0; i--) { r = (r * 16807) % 2147483647; const j = r % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.slice(0, 160);
}

/**
 * @param occluders [{ verts, faces, twoSided }] opaque static geometry in world space
 * @param records [{ id, verts, faces, twoSided } | { id }] things to draw; without faces: always drawn (movable objects)
 * @returns null when hiding would not help, or { lo, cell, n: [x, y, z], row: cell → row, rows: [[ids]] } (row 0 has everything)
 */
export function visibility(occluders, records, inside) {
  const fixed = records.filter(r => r.faces), always = records.filter(r => !r.faces).map(r => r.id); if (fixed.length < 4) return null;
  const bvh = new Bvh(occluders.flatMap(({ verts, faces, twoSided }) => faces.flatMap(({ v }) => v.slice(2).map((_, i) => [verts[v[0]], verts[v[i + 1]], verts[v[i + 2]], twoSided]))));
  const all = occluders.flatMap(o => o.verts), lo = [0, 1, 2].map(k => all.reduce((a, v) => Math.min(a, v[k]), 1e9)), hi = [0, 1, 2].map(k => all.reduce((a, v) => Math.max(a, v[k]), -1e9)); hi[1] += 2;
  const cap = Math.min(900, 120000 / records.length); let cell = 1.25, n;
  for (;; cell *= 1.05) { n = lo.map((v, k) => Math.max(1, Math.ceil((hi[k] - v) / cell))); if (n[0] * n[1] * n[2] <= cap) break; }
  // the same directions from every point, spread evenly over a sphere: they find big faces, of which only a corner may be in view
  const DIRS = Array.from({ length: 160 }, (_, i) => { const y = 1 - (2 * i + 1) / 160, a = i * 2.399963, w = Math.sqrt(1 - y * y); return [w * Math.cos(a), y, w * Math.sin(a)]; });
  const tris = [], owner = []; fixed.forEach((r, k) => { for (const { v } of r.faces) for (let i = 1; i + 1 < v.length; i++) { tris.push([r.verts[v[0]], r.verts[v[i]], r.verts[v[i + 1]], r.twoSided]); owner.push(k); } });
  const scene = new Bvh(tris);
  const T = fixed.map(r => targets(r.verts, r.faces)), seen = [];
  for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) {
    let eyes = [[0, 0, 0], [-1, -1, -1], [1, 1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [1, -1, 1], [-1, -1, 1], [1, 1, -1]].map(o => [x, y, z].map((v, k) => lo[k] + (v + 0.5 + o[k] * 0.47) * cell));
    eyes = eyes.filter(e => !inside(e)); if (!eyes.length) { seen.push(null); continue; } // inside a wall
    const found = new Uint8Array(T.length); for (const e of eyes) for (const d of DIRS) { const h = scene.first(e, d, 1e6, true); if (h >= 0) found[owner[h]] = 1; }
    seen.push(Uint8Array.from(T, (pts, k) => {
      if (found[k]) return 1;
      for (const e of eyes) for (const t of pts) {
        const d = [t.p[0] - e[0], t.p[1] - e[1], t.p[2] - e[2]]; if (!fixed[k].twoSided && dot(d, t.n) > 0) continue; // its back
        const L = Math.hypot(...d); if (L < 1e-3) return 1; d[0] /= L; d[1] /= L; d[2] /= L; if (!bvh.hit(e, d, L - 1e-3, true)) return 1;
      }
      return 0;
    }));
  }
  // add what the neighbouring cells see: covers narrow gaps that the rays of one cell missed
  const rows = [records.map(r => r.id)], known = new Map(), row = []; let kept = 0;
  seen.forEach((s, i) => {
    if (!s) { row.push(0); kept += fixed.length; return; }
    const x = i % n[0], z = Math.floor(i / n[0]) % n[2], y = Math.floor(i / n[0] / n[2]), u = s.slice();
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const p = x + a, q = y + b, r = z + c; if (p < 0 || q < 0 || r < 0 || p >= n[0] || q >= n[1] || r >= n[2]) continue; const o = seen[(q * n[2] + r) * n[0] + p]; if (o) for (let k = 0; k < u.length; k++) if (o[k]) u[k] = 1; }
    const key = u.join(''); if (!known.has(key)) { known.set(key, rows.length); rows.push([...always, ...fixed.filter((_, k) => u[k]).map(r => r.id)]); }
    row.push(known.get(key)); kept += rows[known.get(key)].length - always.length;
  });
  const drawn = kept / (seen.length * fixed.length);
  return drawn > 0.93 ? null : { lo, cell, n, row, rows, drawn };
}
