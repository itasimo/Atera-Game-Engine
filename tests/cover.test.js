// What stands in front covers what is behind: movable objects in Polygon 3D and things in Sector 3D, in places and maps made at random.
import test from 'node:test';
import assert from 'node:assert/strict';
import { movers } from '../bench/movers.mjs';
import { things } from '../bench/things.mjs';
import { lavaGame, arenaGame, blankGame } from '../src/engine/templates.js';

const view = (p, yaw, pitch, d) => { const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180; return [...p, p[0] - Math.sin(a) * Math.cos(b) * d, p[1] - Math.sin(b) * d, p[2] - Math.cos(a) * Math.cos(b) * d, yaw, pitch].map(v => +v.toFixed(3)); };
test('a player behind a low wall, at the end of a bridge and beside crates', async () => {
  const { w, shown } = await movers(lavaGame(), 0, { fixed: [view([13, 2.7, 3.5], 170, -25, 6), view([13, 2.7, 3.5], 180, -14, 6), view([13, 2.7, 3.5], 150, -14, 6), view([0.9, 1.7, -1.2], -20, -30, 6), view([0.9, 1.7, -1.3], -40, -30, 6), view([1.9, 1.7, 2.5], 30, -10, 6), view([2.3, 1.7, 1.9], -30, -14, 6)] });
  assert.ok(shown.every(n => n > 5), shown.join(' ')); assert.ok(Math.max(...w) < 0.05, w.join(' '));
});
test('a movable box in random places of the arena', async () => { const { ours } = await movers(arenaGame(), 60); assert.ok(Math.max(...ours) < 0.1, String(Math.max(...ours))); });
for (const seed of [3, 9]) test(`blocks at random, map ${seed}: nothing is painted over what covers it`, async () => {
  let s = seed * 7919 + 1; const rnd = (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; }, g = blankGame(), boxes = []; g.settings.bake = { shadows: false }; g.objects = [];
  const add = (p, z) => { const l = p.map((v, k) => v - z[k] / 2 + 0.01), h = p.map((v, k) => v + z[k] / 2 - 0.01); if (boxes.some(([a, b]) => [0, 1, 2].every(k => l[k] < b[k] && h[k] > a[k]))) return; boxes.push([l, h]); const i = 'B' + boxes.length; g.objects.push({ id: i, name: i, tag: '', mesh: 'cube', x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: z[0], sy: z[1], sz: z[2], color: '#c0a080', mobility: 'static', solid: true, visible: true, layer: 1, scripts: [] }); };
  add([0, -0.5, 0], [24, 1, 24]); for (let i = 0; i < 22; i++) { const z = [rnd(0.4, 5), rnd(0.3, 2.5), rnd(0.4, 5)], base = rnd() < 0.6 || boxes.length < 3 ? 0 : boxes[1 + Math.floor(rnd() * (boxes.length - 1))][1][1] + 0.01; add([rnd(-9, 9), base + z[1] / 2, rnd(-9, 9)], z); }
  const { ours, w } = await movers(g, 40, { seed: seed + 5 }); assert.ok(Math.max(...ours) < 0.1, `mover ${Math.max(...ours)}`); assert.ok(w.reduce((a, b) => a + b, 0) / w.length < 0.03, `all ${w.reduce((a, b) => a + b, 0) / w.length}`);
});
test('Sector 3D: a thing half behind a block or a wall shows only the other half', async () => {
  const r = await things('..', 3); assert.ok(r.over < 0.1, JSON.stringify(r)); assert.ok(r.hidden < 0.3, JSON.stringify(r)); assert.ok(r.cutViews > 10, JSON.stringify(r));
});
test('Polygon 3D: long movable crates near each other', async () => {
  let s = 4 * 7919 + 1; const rnd = (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; }, g = blankGame(), boxes = []; g.settings.bake = { shadows: false }; g.objects = [];
  const add = (p, z, mobility) => { const l = p.map((v, k) => v - z[k] / 2 + 0.01), h = p.map((v, k) => v + z[k] / 2 - 0.01); if (boxes.some(([a, b]) => [0, 1, 2].every(k => l[k] < b[k] && h[k] > a[k]))) return; boxes.push([l, h]); const i = 'B' + boxes.length; g.objects.push({ id: i, name: i, tag: '', mesh: 'cube', x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: z[0], sy: z[1], sz: z[2], color: '#c0a080', mobility, solid: true, visible: true, layer: 1, scripts: [] }); };
  add([0, -0.5, 0], [14, 1, 14], 'static'); for (let i = 0; i < 40 && boxes.length < 16; i++) { const z = rnd() < 0.5 ? [rnd(0.3, 0.6), rnd(0.3, 1.2), rnd(1.5, 4)] : [rnd(1.5, 4), rnd(0.3, 1.2), rnd(0.3, 0.6)]; add([rnd(-5, 5), z[1] / 2, rnd(-5, 5)], z, 'movable'); }
  const { w } = await movers(g, 30, { seed: 9 }); assert.ok(w.reduce((a, b) => a + b, 0) / w.length < 0.02, w.join(' '));
});
