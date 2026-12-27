import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { houseGame, coinGame } from '../src/engine/templates.js';
import { normal } from '../src/engine/meshes.js';
import { Bvh } from '../src/engine/bvh.js';
import { loadVM } from './helpers.js';

test('bvh: front and back of a triangle', () => {
  const t = [[0, 0, 5], [0, 1, 5], [1, 0, 5]], b = new Bvh([t]), p = [0.2, 0.2, 0], d = [0, 0, 1]; // counts as front when seen from -z, like the "near" face of a cube
  assert.equal(b.hit(p, d, 10), true); assert.equal(b.hit(p, d, 4), false); assert.equal(b.hit(p, d, 10, true), normal(t, [0, 1, 2])[2] < 0); assert.notEqual(b.hit(p, d, 10, true), b.hit([0.2, 0.2, 10], [0, 0, -1], 10, true));
});
/** Look around from random places with many rays: every object that is really in view must be in the row of that cell. */
const check = (scene, area) => {
  const g = buildGame(scene), v = g.pvs; assert.ok(v, 'something is hidden'); const tris = [], owner = [];
  for (const r of g.records) for (const f of r.faces || []) for (let i = 1; i + 1 < f.v.length; i++) { tris.push([r.verts[f.v[0]], r.verts[f.v[i]], r.verts[f.v[i + 1]]]); owner.push(r.id); }
  let seed = 99, missed = 0, total = 0; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let c = 0; c < 100; c++) {
    const e = area.map(([a, b]) => a + R() * (b - a)), i = e.map((x, k) => Math.floor((x - v.lo[k]) / v.cell)); if (i.some((x, k) => x < 0 || x >= v.n[k])) continue;
    const row = new Set(v.rows[v.row[(i[1] * v.n[2] + i[2]) * v.n[0] + i[0]]]);
    for (let q = 0; q < 500; q++) {
      const y = 1.4 * R() - 0.7, a = 6.2832 * R(), w = Math.sqrt(1 - y * y), d = [w * Math.cos(a), y, w * Math.sin(a)]; let best = 1e9, id = 0;
      tris.forEach(([p, m, n], j) => { const e1 = m.map((x, k) => x - p[k]), e2 = n.map((x, k) => x - p[k]), h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(det) < 1e-12) return; const s = e.map((x, k) => x - p[k]), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < 0 || u > 1) return; const z = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], b = (d[0] * z[0] + d[1] * z[1] + d[2] * z[2]) / det; if (b < 0 || u + b > 1) return; const t = (e2[0] * z[0] + e2[1] * z[1] + e2[2] * z[2]) / det; if (t > 1e-6 && t < best) { best = t; id = det * Bvh.prototype.side > 0 ? owner[j] : 0; } });
      if (id) { total++; if (!row.has(id)) missed++; }
    }
  }
  return { missed, total, hidden: g.stats.hidden };
};
test('visibility: nothing in view is skipped in the house', () => { const r = check(houseGame(), [[-14, 14], [0.8, 2.6], [-14, 14]]); console.log(r); assert.ok(r.total > 5000); assert.ok(r.missed / r.total < 0.0005); assert.ok(r.hidden > 0.1); });
const read = (vm, n) => Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === n).value;
/** A building of n × n rooms joined by doors, each with some furniture. */
export function rooms(n = 4) {
  const g = houseGame(), S = 6, player = g.objects[0], ground = g.objects.find(o => o.name === 'Ground'), like = g.objects.find(o => o.name === 'Table'), out = [player, ground];
  const box = (name, p, s, color = '#c8b088') => out.push({ ...structuredClone(like), name, x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: s[0], sy: s[1], sz: s[2], color, script: undefined });
  for (let i = 0; i <= n; i++) for (let j = 0; j < n; j++) for (const [k, w] of [[-2, 2], [2, 2]]) { // two pieces of wall with a door between them
    const c = j * S + S / 2, inner = i > 0 && i < n, size = inner ? w : 3, at = inner ? k : k * 0.75;
    box('Wall', [i * S, 1.5, c + at], [0.2, 3, size]); box('Wall', [c + at, 1.5, i * S], [size, 3, 0.2]);
  }
  box('Ceiling', [n * S / 2, 3.1, n * S / 2], [n * S, 0.2, n * S]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < 4; k++) box('Crate', [i * S + 1.2 + (k % 2) * 3.6, 0.5, j * S + 1.2 + (k >> 1) * 3.6], [1, 1, 1], '#a9794f');
  g.objects = out; player.x = S / 2; player.z = S / 2; player.ry = 45; g.settings.bake.faces = 0; return g;
}
const frame = async (g, occlusion) => { g.settings.bake.occlusion = occlusion; const r = exportSb3(g), vm = await loadVM(r.data); vm.greenFlag(); for (let i = 0; i < 4; i++) vm.runtime._step(); return +read(vm, 'drawn'); };
test('visibility: a wall in the way means fewer faces', async () => {
  const from = () => { const g = houseGame(); Object.assign(g.objects[0], { x: 10, z: 8, ry: -129 }); return g; };
  const off = await frame(from(), false), on = await frame(from(), true); console.log({ off, on }); assert.ok(on < off * 0.85); assert.ok(on > 15);
});
test('visibility: only the rooms in view are drawn', async () => { const g = () => { const r = rooms(); r.settings.render = { ...r.settings.render, stamps: false }; return r; }, off = await frame(g(), false), on = await frame(g(), true); console.log({ off, on }); assert.ok(on < off * 0.7); assert.ok(on > 15); });
test('visibility: nothing in view is skipped between rooms', () => { const r = check(rooms(3), [[0.4, 17.6], [0.8, 2.6], [0.4, 17.6]]); console.log(r); assert.ok(r.total > 5000); assert.ok(r.missed / r.total < 0.0005); });
test('visibility: open scenes still work', async () => { const vm = await loadVM(exportSb3(coinGame()).data); vm.greenFlag(); for (let i = 0; i < 4; i++) vm.runtime._step(); assert.ok(+read(vm, 'drawn') > 30); });
