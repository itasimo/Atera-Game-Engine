import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame, houseGame } from '../src/engine/templates.js';
import { simplify } from '../src/engine/lod.js';
import { PRIMITIVES } from '../src/engine/meshes.js';
import { loadVM } from './helpers.js';

const cube = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#ffffff', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const lum = f => (f.rgb[0] + f.rgb[1] + f.rgb[2]) / 3;
const room = (...more) => { const g = blankGame(); g.settings.sun = { yaw: 0, pitch: 60, color: '#ffffff', ambient: 0.4 }; g.settings.bake = { shadows: true, indoor: 0.3, faces: 100 }; g.objects = [cube('Floor', [0, -0.5, 0], [10, 1, 10]), ...more]; return g; };
const box = [cube('Ceiling', [0, 4.5, 0], [10, 1, 10]), cube('W1', [-5.5, 2, 0], [1, 6, 12]), cube('W2', [5.5, 2, 0], [1, 6, 12]), cube('W3', [0, 2, -5.5], [12, 6, 1]), cube('W4', [0, 2, 5.5], [12, 6, 1])];
const top = g => { const b = buildGame(g).baked.find(v => v.id === 'Floor'); return b.faces.filter(f => f.v.every(i => b.verts[i][1] > -0.01)).map(f => ({ ...f, c: [0, 2].map(k => f.v.reduce((a, i) => a + b.verts[i][k], 0) / f.v.length) })); };

test('light: open floor is fully lit and stays one color', () => { const t = top(room()); assert.ok(t.every(f => Math.abs(lum(f) - lum(t[0])) < 1)); assert.ok(lum(t[0]) > 220); });
test('light: a closed room is dark, a lamp lights it, a red lamp is red', () => {
  const dark = top(room(...box)); assert.ok(Math.max(...dark.map(lum)) < 45, 'dark room ' + Math.max(...dark.map(lum)));
  const lamp = c => cube('Lamp', [0, 3, 0], [1, 1, 1], { mesh: 'empty', light: { type: 'point', color: c, intensity: 1, range: 8 } });
  const lit = top(room(...box, lamp('#ffffff'))); assert.ok(Math.max(...lit.map(lum)) > 150); assert.ok(lit.length > dark.length, 'faces are split where light changes');
  const red = top(room(...box, lamp('#ff0000'))).sort((a, b) => b.rgb[0] - a.rgb[0])[0]; assert.ok(red.rgb[0] > red.rgb[1] + 80);
});
test('light: a lamp does not shine through walls', () => { const t = top(room(...box, cube('Lamp', [0, 9, 0], [1, 1, 1], { mesh: 'empty', light: { type: 'point', color: '#ffffff', intensity: 5, range: 30 } }))); assert.ok(Math.max(...t.map(lum)) < 45); });
test('light: a spotlight only lights its cone', () => {
  const t = top(room(...box, cube('Spot', [0, 3.5, 0], [1, 1, 1], { mesh: 'empty', rx: -90, light: { type: 'spot', color: '#ffffff', intensity: 2, range: 8, angle: 40 } })));
  assert.ok(Math.max(...t.filter(f => Math.hypot(...f.c) < 1.5).map(lum)) > 120); assert.ok(Math.max(...t.filter(f => Math.hypot(...f.c) > 4).map(lum)) < 60);
});
const read = (vm, n) => Object.values(vm.runtime.targets.find(t => !t.isStage).variables).find(v => v.name === n).value;
test('light: a movable object gets darker inside', async () => {
  const shade = async y => { const g = room(...box, cube('Ball', [0, y, 0], [1, 1, 1], { mobility: 'movable' })); g.settings.camera = { x: 0, y, z: -3, yaw: 0, pitch: 0, fov: 75, far: 60 }; const vm = await loadVM(exportSb3(g).data); vm.greenFlag(); for (let i = 0; i < 4; i++) vm.runtime._step(); return +read(vm, 'oPO')[6]; };
  assert.ok(await shade(2) < await shade(12) - 4);
});
test('LOD: simplified meshes keep their size, far objects draw fewer faces', async () => {
  const ball = PRIMITIVES.sphere.make(), s = simplify(ball, 0.45); assert.ok(s.faces.length < ball.faces.length * 0.7);
  for (const k of [0, 1, 2]) { const w = m => Math.max(...m.verts.map(v => v[k])) - Math.min(...m.verts.map(v => v[k])); assert.ok(Math.abs(w(s) - w(ball)) < 0.2); }
  const faces = async lod => { const g = room(...[-6, 0, 6].flatMap(x => ['static', 'movable'].map((mobility, i) => cube('B' + x + i, [x, 1 + 3 * i, 38], [2, 2, 2], { mesh: 'sphere', mobility })))); g.settings.render = { lod }; g.settings.camera = { x: 0, y: 2, z: -8, yaw: 0, pitch: 0, fov: 75, far: 100 }; const vm = await loadVM(exportSb3(g).data); vm.greenFlag(); for (let i = 0; i < 3; i++) vm.runtime._step(); return +read(vm, 'drawn'); };
  const [a, b] = [await faces(0), await faces(1)]; assert.ok(b < a * 0.6, `${b} vs ${a}`); assert.ok(b > 15);
});
test('the house example compiles and runs', async () => { const { data, stats } = exportSb3(houseGame()); console.log(stats, data.length); const vm = await loadVM(data); vm.greenFlag(); for (let i = 0; i < 5; i++) vm.runtime._step(); assert.ok(+read(vm, 'drawn') > 30); assert.equal(vm.runtime.threads.length, 1); });
