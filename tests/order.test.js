import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3 } from '../src/engine/game.js';
import { blankGame, coinGame, houseGame, arenaGame } from '../src/engine/templates.js';
import { tree } from '../src/engine/order.js';
import { Baker } from '../src/engine/bake.js';
import { campGame } from '../src/engine/camp.js';
import { PRIMITIVES } from '../src/engine/meshes.js';
import { loadVM } from './helpers.js';

const W = 96, H = 72;
/** Share of the pixels whose color changes if the faces the game drew are compared with a depth buffer (in %). */
async function wrong(scene, eyes) {
  scene.settings.render = { ...scene.settings.render, stamps: false };
  scene.objects.push({ ...structuredClone(scene.objects[0]), id: 'cam', name: 'Cam', tag: '', mesh: 'empty', light: undefined, solid: false, mobility: 'movable', scripts: [{ asset: 'Cam.as', props: {} }] });
  scene.assets.scripts['Cam.as'] = `var k = 0\non update {\n  k += 1\n  if k > ${eyes.length} { k = 1 }\n${eyes.map(([x, y, z, yaw], i) => `  if k == ${i + 1} { camera.pos = (${x}, ${y}, ${z}) camera.yaw = ${yaw} }`).join('\n').replace(/\) camera/g, ')\n camera')}\n  camera.pitch = 0\n}\n`;
  const vm = await loadVM(exportSb3(scene).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; // one frame for each step, or some places are never seen
  for (const t of vm.runtime.targets) t.blocks.resetCache(); vm.greenFlag(); const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v;
  const seen = new Map();
  for (let i = 0; i < eyes.length * 6 && seen.size < eyes.length; i++) {
    vm.runtime._step(); const L = n => V[n].value, key = [L('camX'), L('camZ')].join(); if (seen.has(key)) continue;
    const NV = L('vx').length, z = new Float64Array(W * H), zc = new Float64Array(W * H).fill(-1), pc = new Float64Array(W * H).fill(-1), pz = new Float64Array(W * H);
    for (let q = +L('nq') - 1; q >= 0; q--) {
      const f = +L('queue')[q] - 1, ids = ['fa', 'fb', 'fc', 'fd'].map(n => +L(n)[f]).filter(v => v > 0), clipped = ids.some(v => v > NV), color = L('ramp')[Math.floor(+L('shade')[f]) - 1];
      const v = ids.map(k => [+L('sx')[k - 1], +L('sy')[k - 1], clipped ? 0 : 1 / +L('cz')[k - 1]]); if (v.length < 3) continue;
      const [p, a, b] = v, det = (a[0] - p[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (a[1] - p[1]); if (Math.abs(det) < 1e-6) continue;
      const A = ((a[2] - p[2]) * (b[1] - p[1]) - (b[2] - p[2]) * (a[1] - p[1])) / det, B = ((a[0] - p[0]) * (b[2] - p[2]) - (b[0] - p[0]) * (a[2] - p[2])) / det;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const X = x * 5 - 237.5, Y = y * 5 - 177.5; let pos = 0, neg = 0; for (let e = 0; e < v.length; e++) { const s = v[e], t = v[(e + 1) % v.length]; if ((t[0] - s[0]) * (Y - s[1]) - (t[1] - s[1]) * (X - s[0]) > 0) pos++; else neg++; }
        if (pos && neg) continue; const k = y * W + x; if (clipped) { z[k] = 1e9; zc[k] = pc[k] = color; pz[k] = 1e9; continue; } // cut by the screen border: its depth is not kept
        const d = p[2] + A * (X - p[0]) + B * (Y - p[1]); if (d > z[k]) { z[k] = d; zc[k] = color; } pc[k] = color; pz[k] = d;
      }
    }
    let bad = 0; for (let k = 0; k < W * H; k++) if (zc[k] !== pc[k] && z[k] < 1e8 && z[k] > pz[k] * 1.01) bad++; seen.set(key, bad / W / H * 100);
  }
  assert.equal(seen.size, eyes.length, `only ${seen.size} views`); return [...seen.values()];
}
const ring = (n, r, x, z) => Array.from({ length: n }, (_, i) => { const a = i * 137.5 * Math.PI / 180, d = r * (0.4 + 0.6 * (i % 5) / 4); return [x + Math.sin(a) * d, 1.2 + (i % 4) * 0.7, z + Math.cos(a) * d, (180 + i * 137.5 + (i * 31) % 50 - 25) % 360].map(v => +v.toFixed(3)); });
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

for (const [name, make, eyes] of [['house', houseGame, ring(24, 12, 0, 1)], ['coin island', coinGame, ring(24, 14, 0, 0)], ['arena', arenaGame, ring(24, 12, 0, 0)]]) test(`order: ${name} is drawn like with a depth buffer`, async () => {
  const g = make(); for (const o of g.objects) o.scripts = []; const w = await wrong(g, eyes); console.log(name, mean(w).toFixed(3), Math.max(...w).toFixed(2)); assert.ok(mean(w) < 0.3, `${mean(w)}% on average`); assert.ok(Math.max(...w) < 3, `${Math.max(...w)}% at worst`);
});
const box = (name, pos, size, color, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color, mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
test('order: a movable object in front of, behind and on top of a long wall', async () => {
  const g = blankGame(); g.settings.bake = { shadows: false }; g.objects = [box('Wall', [0, 1, 0], [16, 2, 0.4], '#c04040')];
  for (const x of [-7, -3, 2, 6]) for (const [s, y, z] of [['F', 0.5, -0.8], ['B', 0.5, 0.8], ['T', 2.4, 0]]) g.objects.push(box(s + x, [x, y, z], [0.7, 0.7, 0.7], '#3060d0', { mobility: 'movable' }));
  const w = await wrong(g, [[-7, 1.5, -5, 30], [7, 1.5, -5, -35], [0, 1.5, -6, 0], [-7, 3.5, 5, 150], [6, 3.5, 5, 200], [0, 1, 6, 180]]); assert.ok(Math.max(...w) < 0.1, w.join(' '));
});
test('order: the tree holds every object once, the ones that cross stay together', () => {
  const rec = (id, c, s) => { const m = PRIMITIVES.cube.make(); return { id, layer: 1, faces: m.faces, verts: m.verts.map(v => v.map((x, k) => x * s[k] + c[k])) }; };
  const t = tree([rec(1, [0, 0, 0], [1, 1, 1]), rec(2, [5, 0, 0], [1, 1, 1]), rec(3, [0, 0, 5], [9, 1, 1]), rec(4, [0, 0, 5], [1, 1, 9])], 2);
  assert.deepEqual([...t.tIds].sort(), [1, 2, 3, 4]); const joint = t.tKind.indexOf(1); assert.ok(joint >= 0); assert.ok(t.tIds.slice(t.tFrom[joint], t.tFrom[joint] + t.tCount[joint]).includes(3));
});
test('order: movable objects on ramps, beside turned boxes and around them', async () => {
  const g = blankGame(); g.settings.bake = { shadows: false }; const solid = { solid: true };
  g.objects = [box('Ramp', [0, 1, 0], [4, 2, 5], '#9aa6cc', { mesh: 'wedge', ...solid }), box('Deck', [0, 1, 5.5], [8, 2, 6], '#7f8bb0', solid), box('Turned', [7, 1, -1], [3, 2, 3], '#c04040', { ry: 35, ...solid }), box('Plank', [-7, 0.6, -1], [2.6, 0.3, 6], '#a8703e', { rx: 14, ry: 35, ...solid })];
  // on the ramp from its foot to its top, on the deck, on the plank, and in the corners that the turned box leaves free
  for (const [i, [x, y, z]] of [[0, 0.75, -2.8], [1, 0.9, -2.3], [-1, 1.4, -1], [1, 2.1, 0.8], [0, 2.7, 2.6], [2, 2.7, 5], [-7, 1.5, -1], [5.2, 0.7, -2.6], [8.8, 0.7, 0.8], [-3, 0.7, 0]].entries()) g.objects.push(box('M' + i, [x, y, z], [0.7, 1.3, 0.7], ['#30d060', '#e0d030', '#3060d0'][i % 3], { mobility: 'movable' }));
  const w = await wrong(g, [[0, 4, -10, 0], [8, 3, -8, -40], [-8, 3, -8, 40], [10, 4, 3, -100], [-10, 4, 3, 100], [0, 5, 12, 180], [3, 1.2, -7, -20], [5, 2, -7, 20]]); console.log(w.map(v => +v.toFixed(2)).join(' ')); assert.ok(Math.max(...w) < 0.4, w.join(' '));
});
test('order: posts beyond the edge of the ground are behind it, and the sea hides what is under it', () => {
  const g = blankGame(); g.settings.bake = { shadows: false }; const low = { layer: 0 };
  g.objects = [box('Sea', [0, -0.5, 0], [100, 1, 100], '#204060', { mesh: 'plane', ...low }), box('Beach', [0, -1.5, 0], [20, 3, 20], '#d0b080', low), box('Road', [0, 0.05, 0], [4, 1, 20], '#808080', { mesh: 'plane', ...low }), box('Post', [3, -0.8, 14], [0.3, 1.6, 0.3], '#402010'), box('Rock', [-5, -3, 15], [1, 1, 1], '#777777')];
  const layers = (o, extra = {}) => { const b = new Baker({ ...g, objects: g.objects.map(q => ({ ...q, ...extra[q.name] })).concat(o || []) }); b.bake(); return b; }, a = layers();
  assert.deepEqual(a.lists.oLayer.slice(0, 5), [1, 2, 2, 2, 2]); assert.equal(a.lists.oQN[4] + a.lists.oTN[4], 0); const at = a.lists.oV0[3] - 1, ys = a.lists.vy.slice(at, at + a.lists.oVN[3]); assert.ok(Math.min(...ys) > -0.53, ys.join());
  // somebody can go there: nothing is taken away, and the floors stay as they were
  const walk = layers(null, { Rock: { solid: true } }); assert.ok(walk.lists.oQN[4] > 0); assert.equal(walk.lists.oLayer[1], 1);
  // a round thing all inside another has no faces left
  assert.doesNotThrow(() => layers([box('In', [6, -1.5, 0], [1, 1, 1], '#ffffff', { mesh: 'cylinder' })]));
});
test('the sky does not take the brightness of the last picture of the frame before', async () => {
  const g = campGame(); g.settings.render = { ...g.settings.render, adapt: false }; const vm = await loadVM(exportSb3(g).data), P = vm.runtime._primitives, bad = []; let last = 0, first = 0, lit = 0;
  const wrap = (k, f) => { const was = P[k]; P[k] = function (a, u) { f(a); return was.call(this, a, u); }; };
  wrap('pen_clear', () => { first = 1; }); wrap('looks_seteffectto', a => { if (a.EFFECT === 'BRIGHTNESS') { last = +a.VALUE; if (last) lit++; } }); wrap('pen_stamp', () => { if (first) { first = 0; if (last) bad.push(last); } });
  for (const t of vm.runtime.targets) t.blocks.resetCache(); vm.greenFlag(); for (let i = 0; i < 40; i++) vm.runtime._step(); assert.ok(lit > 0, 'nothing is lit here'); assert.deepEqual(bad, []);
});
