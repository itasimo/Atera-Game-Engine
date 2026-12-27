// Small software-shaded previews for the Content Browser.
import { meshOf } from '../engine/bake.js';
import { PRIMITIVES, normal, rotation, apply } from '../engine/meshes.js';
function draw(mesh) {
  const c = document.createElement('canvas'); c.width = c.height = 144; const g = c.getContext('2d'), m = rotation(25, 35, 0);
  const v = mesh.verts.map(p => apply(m, p)), big = Math.max(...v.map(p => Math.hypot(p[0], p[1])), 0.1), k = 60 / big;
  const f = mesh.faces.map(f => ({ f, n: normal(v, f.v), z: f.v.reduce((a, i) => a + v[i][2], 0) / f.v.length })).filter(x => x.n[2] < 0.02).sort((a, b) => b.z - a.z);
  for (const { f: q, n } of f) {
    const l = 0.4 + 0.6 * Math.max(0, n[0] * -0.4 + n[1] * 0.75 - n[2] * 0.5), b = q.color ? [1, 3, 5].map(i => parseInt(q.color.slice(i, i + 2), 16)) : [205, 210, 218];
    g.fillStyle = g.strokeStyle = `rgb(${b.map(x => x * l | 0)})`; g.beginPath(); q.v.forEach((i, j) => g[j ? 'lineTo' : 'moveTo'](72 + v[i][0] * k, 72 - v[i][1] * k)); g.closePath(); g.fill(); g.stroke();
  }
  return c.toDataURL();
}
let prim; export const thumbnails = () => prim ||= Object.fromEntries(Object.entries(PRIMITIVES).map(([k, p]) => [k, draw(p.make())]));
const cache = new WeakMap();
export const meshThumb = (scene, n) => { const m = meshOf(scene, n); if (!cache.has(m)) cache.set(m, draw(m)); return cache.get(m); };
