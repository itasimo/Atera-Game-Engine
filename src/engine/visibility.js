// What can be seen from where, computed while exporting (a "potentially visible set").
// The level is divided into cells. For each cell we cast rays towards every static object; what no ray reaches is
// behind something, and the game does not even look at it while the camera is in that cell.
import { normal, dot } from './meshes.js';
import { Bvh } from './bvh.js';

/** Points spread over a face, a little inside its borders. */
function targets(verts, { v }) {
  const out = [];
  {
    const q = v.map(i => verts[i]), P = q.length === 4 ? q : [q[0], q[1], q[2], q[2]], n = normal(verts, v);
    const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), N = s => Math.max(2, Math.min(5, Math.ceil(s / 1.5) + 1));
    const A = N(Math.max(side(P[0], P[1]), side(P[2], P[3]))), B = N(Math.max(side(P[1], P[2]), side(P[3], P[0])));
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const u = 0.03 + 0.94 * i / (A - 1), w = 0.03 + 0.94 * j / (B - 1); out.push({ n, p: [0, 1, 2].map(k => (P[0][k] * (1 - u) + P[1][k] * u) * (1 - w) + (P[3][k] * (1 - u) + P[2][k] * u) * w + n[k] * 1e-3) }); }
  }
  return out;
}

// Places inside a cell: centre and corners, then spread evenly.
const HALTON = (i, b) => { let f = 1, r = 0; for (; i; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r - 0.5; };
const EYES = [[0, 0, 0], ...[[-1, -1, -1], [1, 1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [1, -1, 1], [-1, -1, 1], [1, 1, -1]].map(o => o.map(v => v * 0.49)), ...Array.from({ length: 51 }, (_, i) => [2, 3, 5].map(b => HALTON(i + 1, b) * 0.99))];

/**
 * @param occluders [{ verts, faces, twoSided }] opaque static geometry in world space
 * @param records [{ id, verts, faces, twoSided, units: { verts, faces } } | { id }] things to draw; without faces: always drawn
 *   (movable objects). units: the pieces to look at one by one, when they are smaller than the faces
 * @returns null when hiding would not help, or { lo, cell, n: [x, y, z], row: cell → row, rows: [[ids]] } (row 0 has everything).
 *   bits: for each row, which pieces are in view (null: all); first: where the pieces of each record start, by id
 */
export function visibility(occluders, records, inside) {
  const fixed = records.filter(r => r.faces), always = records.filter(r => !r.faces).map(r => r.id); if (fixed.length < 4) return null;
  const bvh = new Bvh(occluders.flatMap(({ verts, faces, twoSided }) => faces.flatMap(({ v }) => v.slice(2).map((_, i) => [verts[v[0]], verts[v[i + 1]], verts[v[i + 2]], twoSided]))));
  const all = occluders.flatMap(o => o.verts), lo = [0, 1, 2].map(k => all.reduce((a, v) => Math.min(a, v[k]), 1e9)), hi = [0, 1, 2].map(k => all.reduce((a, v) => Math.max(a, v[k]), -1e9)); hi[1] += 2;
  const cap = Math.min(900, 120000 / records.length, 400000 / fixed.reduce((n, r) => n + (r.units || r).faces.length, 0)); let cell = 1.25, n;
  for (;; cell *= 1.05) { n = lo.map((v, k) => Math.max(1, Math.ceil((hi[k] - v) / cell))); if (n[0] * n[1] * n[2] <= cap) break; }
  // the same directions from every point, spread evenly over a sphere: they find big faces, of which only a corner may be in view
  const DIRS = Array.from({ length: 400 }, (_, i) => { const y = 1 - (2 * i + 1) / 400, a = i * 2.399963, w = Math.sqrt(1 - y * y); return [w * Math.cos(a), y, w * Math.sin(a)]; });
  const tris = [], owner = [], units = [], first = new Map();
  for (const r of fixed) { const { verts, faces } = r.units || r; first.set(r.id, units.length); for (const f of faces) { for (let i = 1, v = f.v; i + 1 < v.length; i++) { tris.push([verts[v[0]], verts[v[i]], verts[v[i + 1]], r.twoSided]); owner.push(units.length); } units.push({ rec: r, pts: targets(verts, f) }); } }
  const scene = new Bvh(tris);
  const sees = (e, { pts, rec }) => {
    if (!rec.twoSided && dot(pts[0].n, e) < dot(pts[0].n, pts[0].p)) return false; // its back
    for (const { p } of pts) { const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]], L = Math.hypot(d[0], d[1], d[2]); if (L < 1e-3) return true; d[0] /= L; d[1] /= L; d[2] /= L; if (!bvh.hit(e, d, L - 1e-3, true)) return true; }
    return false;
  };
  const seen = []; let facing = 0, inView = 0;
  for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) {
    const at = o => [x, y, z].map((v, k) => lo[k] + (v + 0.5 + o[k]) * cell);
    const eyes = EYES.slice(0, 9).map(at).filter(e => !inside(e));
    for (let i = 9; i < 60 && eyes.length < 9; i++) { const e = at(EYES[i]); if (!inside(e)) eyes.push(e); } // partly inside a wall
    if (!eyes.length) { seen.push(null); continue; }
    const found = new Uint8Array(units.length); for (const e of eyes) for (const d of DIRS) { const h = scene.first(e, d, 1e6, true); if (h >= 0) found[owner[h]] = 1; }
    seen.push(Uint8Array.from(units, (u, k) => {
      const [{ n, p }] = u.pts; if (u.rec.twoSided || eyes.some(e => dot(n, p) < dot(n, e))) facing++;
      return found[k] || eyes.some(e => sees(e, u)) ? 1 : 0;
    }));
  }
  // what the neighbouring cells see and this one does not is looked at again, from more places
  const rows = [records.map(r => r.id)], bits = [null], known = new Map(), row = [];
  seen.forEach((s, i) => {
    if (!s) { row.push(0); return; }
    const x = i % n[0], z = Math.floor(i / n[0]) % n[2], y = Math.floor(i / n[0] / n[2]), u = s.slice(), more = new Set(); let eyes = null;
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const p = x + a, q = y + b, r = z + c; if (p < 0 || q < 0 || r < 0 || p >= n[0] || q >= n[1] || r >= n[2]) continue; const o = seen[(q * n[2] + r) * n[0] + p]; if (o) for (let k = 0; k < u.length; k++) if (o[k] && !u[k]) more.add(k); }
    if (more.size) eyes = EYES.slice(20, 60).map(o => [x, y, z].map((v, k) => lo[k] + (v + 0.5 + o[k]) * cell)).filter(e => !inside(e)).slice(0, 16);
    for (const k of more) if (eyes.some(e => sees(e, units[k]))) u[k] = 1;
    for (const k of u) inView += k;
    const key = u.join(''); if (!known.has(key)) { known.set(key, rows.length); const ids = new Set(); u.forEach((s, k) => { if (s) ids.add(units[k].rec.id); }); rows.push([...always, ...ids]); bits.push(u); }
    row.push(known.get(key));
  });
  const drawn = inView / (facing || 1);
  return drawn > 0.93 ? null : { lo, cell, n, row, rows, bits, first, drawn };
}
