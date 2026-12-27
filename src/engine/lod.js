// Simpler versions of a mesh for when it is small on screen (quadric error edge collapse, Garland & Heckbert 1997).
import { normal, dot, mergeQuads } from './meshes.js';

const cache = new WeakMap();
/** Reduce to about `target` triangles; keeps color borders and open edges. Returns null if it cannot get much simpler. */
export function simplify(mesh, ratio) {
  if (!cache.has(mesh)) cache.set(mesh, {}); const c = cache.get(mesh); if (ratio in c) return c[ratio]; return c[ratio] = run(mesh, ratio);
}
function run(mesh, ratio) {
  const V = mesh.verts.map(v => v.slice()), T = [];
  for (const f of mesh.faces) for (let i = 1; i + 1 < f.v.length; i++) T.push({ v: [f.v[0], f.v[i], f.v[i + 1]], color: f.color });
  const goal = Math.max(8, Math.round(T.length * ratio)); if (T.length < 16 || goal > T.length * 0.8) return null;
  const Q = V.map(() => new Float64Array(10)), at = V.map(() => new Set());
  const plane = (q, n, d, w) => { const [a, b, c] = n; [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((x, i) => { q[i] += x * w; }); };
  const edges = new Map();
  T.forEach((t, i) => {
    const n = normal(V, t.v), d = -dot(n, V[t.v[0]]); t.n = n;
    t.v.forEach((a, k) => { plane(Q[a], n, d, 1); at[a].add(i); const b = t.v[(k + 1) % 3], e = a < b ? a + '_' + b : b + '_' + a; if (!edges.has(e)) edges.set(e, []); edges.get(e).push(i); });
  });
  for (const [e, l] of edges) if (l.length !== 2 || T[l[0]].color !== T[l[1]].color) { // keep borders in place
    const [a, b] = e.split('_').map(Number), t = T[l[0]], u = V[b].map((x, k) => x - V[a][k]), n = [u[1] * t.n[2] - u[2] * t.n[1], u[2] * t.n[0] - u[0] * t.n[2], u[0] * t.n[1] - u[1] * t.n[0]], L = Math.hypot(...n) || 1, m = n.map(x => x / L);
    for (const x of [a, b]) plane(Q[x], m, -dot(m, V[a]), 8);
  }
  const err = (q, [x, y, z]) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const cost = e => { const [a, b] = e.split('_').map(Number), q = Q[a].map((x, i) => x + Q[b][i]); let best = null; for (const p of [V[a], V[b], V[a].map((x, k) => (x + V[b][k]) / 2)]) { const c = err(q, p) + 1e-9 * Math.hypot(...V[a].map((x, k) => x - V[b][k])); if (!best || c < best.c) best = { c, p, a, b }; } return best; };
  const costs = new Map([...edges.keys()].map(e => [e, cost(e)]));
  let count = T.length;
  while (count > goal && costs.size) {
    let k = null, m = null; for (const [e, c] of costs) if (!m || c.c < m.c) { m = c; k = e; }
    costs.delete(k); const { a, b, p } = m; let ok = true;
    for (const x of [a, b]) for (const i of at[x]) { const t = T[i]; if (t.v.includes(a) && t.v.includes(b)) continue; const q = t.v.map(w => w === x ? p : V[w]), n = normal(q, [0, 1, 2]); if (!(dot(n, normal(V, t.v)) > 0.3)) { ok = false; break; } }
    if (!ok) continue;
    V[a] = p.slice(); for (let i = 0; i < 10; i++) Q[a][i] += Q[b][i];
    for (const i of [...at[b]]) { const t = T[i]; if (t.v.includes(a)) { t.v.forEach(w => at[w].delete(i)); T[i] = null; count--; } else { t.v = t.v.map(w => w === b ? a : w); at[a].add(i); } }
    at[b].clear();
    for (const e of [...costs.keys()]) { const [x, y] = e.split('_').map(Number); if (x === a || y === a || x === b || y === b) costs.delete(e); }
    for (const i of at[a]) for (const w of T[i].v) if (w !== a) { const e = a < w ? a + '_' + w : w + '_' + a; costs.set(e, cost(e)); }
  }
  const map = new Map(), verts = [], faces = T.filter(Boolean).map(t => ({ v: t.v.map(w => { if (!map.has(w)) { map.set(w, verts.length); verts.push(V[w]); } return map.get(w); }), ...(t.color ? { color: t.color } : {}) }));
  return mergeQuads({ verts, faces }, 12);
}
