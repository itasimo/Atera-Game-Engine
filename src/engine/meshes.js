// Mesh sources. A mesh is { verts: [[x,y,z]], faces: [{ v: [i, j, k(, l)], color? }] } with +y up, +z forward and
// normals given by (b-a)×(c-a).
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(...a);
export const normal = (verts, f) => { // Newell's method: stable for quads too
  const n = [0, 0, 0];
  for (let i = 0; i < f.length; i++) { const a = verts[f[i]], b = verts[f[(i + 1) % f.length]]; const c = cross(a, b); n[0] += c[0]; n[1] += c[1]; n[2] += c[2]; }
  const l = len(n) || 1; return n.map(v => v / l);
};
/** Orient faces of a star-shaped solid away from the origin. */
const outward = m => { for (const f of m.faces) { const n = normal(m.verts, f.v), c = f.v.map(i => m.verts[i]).reduce((a, b) => a.map((x, k) => x + b[k])); if (dot(n, c) < 0) f.v.reverse(); } return m; };
const solid = (verts, faces) => outward({ verts, faces: faces.map(v => ({ v })) });

const H = 0.5;
const box = () => solid([[-H, -H, -H], [H, -H, -H], [H, H, -H], [-H, H, -H], [-H, -H, H], [H, -H, H], [H, H, H], [-H, H, H]],
  [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]);
function lathe(profile, n) { // profile: [[radius, y]...] bottom → top; radius 0 collapses to a point
  const verts = [], rings = [], faces = [];
  for (const [r, y] of profile) {
    if (r === 0) { rings.push([verts.length]); verts.push([0, y, 0]); continue; }
    rings.push(Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * 2 * Math.PI; verts.push([Math.sin(a) * r, y, Math.cos(a) * r]); return verts.length - 1; }));
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
    const a = rings[k], b = rings[k + 1], j = (i + 1) % n;
    if (a.length === 1) faces.push([a[0], b[i], b[j]]); else if (b.length === 1) faces.push([a[i], a[j], b[0]]); else faces.push([a[i], a[j], b[j], b[i]]);
  }
  for (const ring of [rings[0], rings.at(-1)]) if (ring.length > 1) for (let i = 1; i + 1 < n; i += 2) faces.push(i + 2 < n ? [ring[0], ring[i], ring[i + 1], ring[i + 2]] : [ring[0], ring[i], ring[i + 1]]);
  return solid(verts, faces);
}
const sphere = (n, m) => lathe([[0, -H], ...Array.from({ length: m - 1 }, (_, i) => { const a = (i + 1) / m * Math.PI; return [Math.sin(a) * H, -Math.cos(a) * H]; }), [0, H]], n);

export const PRIMITIVES = {
  cube: { label: 'Cube', make: box },
  plane: { label: 'Plane', make: () => ({ verts: [[-H, 0, -H], [-H, 0, H], [H, 0, H], [H, 0, -H]], faces: [{ v: [0, 1, 2, 3] }] }) },
  sphere: { label: 'Sphere', make: () => sphere(8, 6) },
  lowsphere: { label: 'Sphere (low)', make: () => sphere(6, 4) },
  cylinder: { label: 'Cylinder', make: () => lathe([[H, -H], [H, H]], 8) },
  cone: { label: 'Cone', make: () => lathe([[H, -H], [0, H]], 8) },
  pyramid: { label: 'Pyramid', make: () => lathe([[H * Math.SQRT2, -H], [0, H]], 4) },
  limb: { label: 'Limb (turns from its top)', make: () => { const m = box(); return { ...m, verts: m.verts.map(([x, y, z]) => [x, y - H, z]) }; } },
  // the slope goes through the origin, so outward() cannot tell its front: it is written the right way round
  wedge: { label: 'Ramp', make: () => solid([[-H, -H, -H], [H, -H, -H], [-H, -H, H], [H, -H, H], [-H, H, H], [H, H, H]], [[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 1, 0], [0, 2, 4], [1, 3, 5]]) }
};

/** Pair up coplanar triangles that form a convex quad: a quad costs far fewer pen strokes than two triangles. */
export function mergeQuads(mesh, angle = 1.5) {
  const flat = Math.cos(angle * Math.PI / 180);
  const { verts, faces } = mesh;
  const out = faces.filter(f => f.v.length === 4), tris = faces.filter(f => f.v.length === 3);
  const N = tris.map(f => normal(verts, f.v));
  const edges = new Map(); const used = new Set(); const cand = [];
  tris.forEach((f, i) => f.v.forEach((a, k) => edges.set(a + '_' + f.v[(k + 1) % 3], [i, k])));
  tris.forEach((f, i) => f.v.forEach((a, k) => {
    const e = edges.get(f.v[(k + 1) % 3] + '_' + a); if (!e || e[0] <= i) return;
    const [j, kj] = e; const g = tris[j];
    if (f.color !== g.color || dot(N[i], N[j]) < flat) return;
    const q = [f.v[(k + 2) % 3], a, g.v[(kj + 2) % 3], f.v[(k + 1) % 3]];
    let worst = 1; // sine of the flattest corner: prefer well-shaped quads
    for (let c = 0; c < 4; c++) {
      const u = sub(verts[q[c]], verts[q[(c + 3) % 4]]), w = sub(verts[q[(c + 1) % 4]], verts[q[c]]);
      worst = Math.min(worst, dot(cross(u, w), N[i]) / (len(u) * len(w) || 1));
    }
    if (worst > 0.15) cand.push([worst + dot(N[i], N[j]) * 4, i, j, q]);
  }));
  cand.sort((a, b) => b[0] - a[0]);
  for (const [, i, j, q] of cand) if (!used.has(i) && !used.has(j)) { used.add(i); used.add(j); out.push({ ...tris[i], v: q }); }
  tris.forEach((f, i) => { if (!used.has(i)) out.push(f); });
  return { verts, faces: out };
}
/** Adds points on edges: at(a, c, t) is at t of the way from a to c, and it is the same one for both faces of the edge. */
export const edgePoints = (verts, known = new Map()) => (a, c, t = 0.5) => {
  if (a > c) [a, c, t] = [c, a, 1 - t]; const k = a + '_' + c + (t === 0.5 ? '' : '@' + t.toFixed(4));
  if (!known.has(k)) { known.set(k, verts.length); verts.push(verts[a].map((x, i) => t === 0.5 ? (x + verts[c][i]) / 2 : x + (verts[c][i] - x) * t)); } return known.get(k);
};
/** Where to cut an edge in two: in the middle, or between the two tiles of the texture that are nearest to it. */
export const cutAt = (length, tile) => { const k = tile ? Math.round(length / 2 / tile) * tile / length : 0.5; return k > 0.2 && k < 0.8 ? k : 0.5; };
/** Split faces whose edges are longer than `max` (in world units) so depth sorting stays correct. tile: size of the texture, if there is one. */
export function tessellate(mesh, max, tile = 0) {
  if (!(max > 0)) return mesh;
  const verts = mesh.verts.slice(), out = [], mid = edgePoints(verts);
  const L = (a, b) => len(sub(verts[a], verts[b]));
  const todo = mesh.faces.map(f => [f, 0]);
  while (todo.length) {
    const [f, d] = todo.pop(); const v = f.v;
    if (d > 10) { out.push(f); continue; }
    if (v.length === 4) {
      const p = Math.max(L(v[0], v[1]), L(v[2], v[3])), q = Math.max(L(v[1], v[2]), L(v[3], v[0]));
      if (Math.max(p, q) <= max) { out.push(f); continue; }
      const s = p >= q ? v : [v[1], v[2], v[3], v[0]];
      const t = cutAt(Math.max(p, q), tile), m = mid(s[0], s[1], t), n = mid(s[2], s[3], 1 - t);
      todo.push([{ ...f, v: [s[0], m, n, s[3]] }, d + 1], [{ ...f, v: [m, s[1], s[2], n] }, d + 1]);
    } else {
      const e = [L(v[0], v[1]), L(v[1], v[2]), L(v[2], v[0])], k = e.indexOf(Math.max(...e));
      if (e[k] <= max) { out.push(f); continue; }
      const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], m = mid(a, b);
      todo.push([{ ...f, v: [a, m, c] }, d + 1], [{ ...f, v: [m, b, c] }, d + 1]);
    }
  }
  return { verts, faces: out };
}

/** Wavefront OBJ (with optional MTL text) → mesh, centred and scaled to fit a unit cube. */
export function parseObj(text, mtl = '', angle = 12) {
  const colors = {}; let cur = null;
  for (const l of mtl.split('\n')) { const p = l.trim().split(/\s+/); if (p[0] === 'newmtl') cur = p.slice(1).join(' '); if (p[0] === 'Kd' && cur) colors[cur] = '#' + p.slice(1, 4).map(v => Math.round(Math.min(1, Math.max(0, +v)) ** (1 / 2.2) * 255).toString(16).padStart(2, '0')).join(''); }
  const raw = [], verts = [], faces = [], seen = new Map(); let color;
  const vert = i => { const p = raw[i]; const k = p.map(v => v.toFixed(5)).join(); if (!seen.has(k)) { seen.set(k, verts.length); verts.push(p); } return seen.get(k); };
  for (const l of text.split('\n')) {
    const p = l.trim().split(/\s+/);
    if (p[0] === 'v') raw.push([+p[1], +p[2], -p[3]]);
    else if (p[0] === 'usemtl') color = colors[p.slice(1).join(' ')];
    else if (p[0] === 'f') {
      const v = p.slice(1).map(s => { const i = parseInt(s); return vert(i < 0 ? raw.length + i : i - 1); }).reverse(); // mirrored z flips winding
      for (let i = 1; i + 1 < v.length; i++) if (v[0] !== v[i] && v[i] !== v[i + 1] && v[0] !== v[i + 1]) faces.push({ v: [v[0], v[i], v[i + 1]], ...(color ? { color } : {}) });
    }
  }
  if (!verts.length || !faces.length) throw new Error('This OBJ file has no faces'); return fitMesh(verts, faces, angle);
}
/** Centred and scaled to fit a unit cube, with the flat parts joined. */
export function fitMesh(verts, faces, angle) {
  const lo = [0, 1, 2].map(k => Math.min(...verts.map(v => v[k]))), hi = [0, 1, 2].map(k => Math.max(...verts.map(v => v[k])));
  const s = 1 / (Math.max(...hi.map((h, k) => h - lo[k])) || 1);
  for (let i = 0; i < verts.length; i++) verts[i] = verts[i].map((v, k) => +((v - (lo[k] + hi[k]) / 2) * s).toFixed(5));
  return mergeQuads({ verts, faces }, angle);
}

export function rotation(rx, ry, rz) { // Ry · Rx · Rz, degrees
  const R = Math.PI / 180, cx = Math.cos(rx * R), sx = Math.sin(rx * R), cy = Math.cos(ry * R), sy = Math.sin(ry * R), cz = Math.cos(rz * R), sz = Math.sin(rz * R);
  return [cy * cz - sy * sx * sz, -cy * sz - sy * sx * cz, sy * cx, cx * sz, cx * cz, sx, -sy * cz - cy * sx * sz, sy * sz - cy * sx * cz, cy * cx];
}
export const apply = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
