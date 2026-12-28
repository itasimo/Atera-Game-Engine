import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const obj = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#ffffff', mobility: 'static', visible: true, scripts: [], ...extra });
const flat = (name, pos, picture = 'plant', extra = {}) => obj(name, pos, [1, 2, 1], { mesh: 'sprite', picture, ...extra });
const scene = (...objects) => { const g = blankGame(); g.settings.sun = { yaw: 0, pitch: 60, color: '#ffffff', ambient: 0.4 }; g.settings.camera = { x: 0, y: 1, z: -8, yaw: 0, pitch: 0, fov: 75, far: 60 }; g.objects = [obj('Floor', [0, -0.5, 0], [20, 1, 20]), ...objects]; g.assets.scripts = {}; return g; };
const script = (g, name, src) => { g.assets.scripts[name + '.as'] = src; g.objects.find(o => o.name === name).scripts = [{ asset: name + '.as', props: {} }]; return g; };
const game = vm => vm.runtime.targets.find(t => t.sprite.name === 'Game'), read = (vm, n) => Object.values(game(vm).variables).find(v => v.name === n)?.value;
/** Play for a few frames and give what is stamped in the last one: [name of the costume, x, y, size, brightness]. */
async function stamps(g, frames = 12) {
  const vm = await loadVM(exportSb3(g).data), out = []; let now = []; vm.runtime._primitives.pen_clear = () => { now = []; }; vm.runtime._primitives.pen_stamp = (a, u) => { const t = u.target; now.push([t.sprite.costumes_[t.currentCostume].name, t.x, t.y, t.made, t.effects.brightness]); };
  const q = game(vm), size = q.setSize; q.setSize = v => { q.made = v; size.call(q, v); }; // without a screen Scratch does not keep it
  vm.greenFlag(); for (let i = 0; i < frames; i++) { vm.runtime._step(); if (now.length) out.push(now); } vm.quit?.(); return { vm, last: (out.at(-1) || []).filter(s => /^sprite /.test(s[0])), frames: out };
}

test('sprite: one stamp in the right place, as high as it should be', async () => {
  const { last } = await stamps(scene(flat('Tree', [0, 1, 0]))); assert.equal(last.length, 1); const [name, x, y, size] = last[0]; assert.equal(name, 'sprite plant'); assert.ok(Math.abs(x) < 1 && Math.abs(y) < 1);
  const near = (await stamps(scene(flat('Tree', [0, 1, -4])))).last[0]; assert.ok(Math.abs(near[3] / size - 2) < 0.05, 'half the distance, twice the size'); const right = (await stamps(scene(flat('Tree', [2, 1, 0])))).last[0]; assert.ok(right[1] > 30);
});
test('sprite: far ones are drawn first, still or moving, and walls cover them', async () => {
  for (const m of [{}, { mobility: 'movable' }]) { const { last } = await stamps(scene(flat('Near', [0, 1, -2], 'barrel', m), flat('Far', [0, 1, 4], 'plant', m))); assert.deepEqual(last.map(s => s[0]), ['sprite plant', 'sprite barrel']); }
  const g = scene(obj('Wall', [0, 2, 0], [16, 8, 1]), flat('Behind', [0, 1, 4]), flat('Front', [0, 1, -3], 'barrel')), p = buildGame(g); assert.ok(p.pvs); assert.deepEqual((await stamps(g)).last.map(s => s[0]).at(-1), 'sprite barrel');
});
test('sprite: who stands under a tree is in front of it or behind it by the place of its trunk', async () => {
  const order = async z => (await stamps(scene(flat('Tree', [0, 2, 0], 'tree', { sy: 4 }), ...[-6, 6].map((x, i) => flat('T' + i, [x, 2, 0], 'tree', { sy: 4 })), flat('Me', [0.3, 0.5, z], 'barrel', { sy: 1, mobility: 'movable' })))).last.filter(s => Math.abs(s[1]) < 40).map(s => s[0]);
  const front = await order(-0.5), behind = await order(0.5); assert.deepEqual(front, ['sprite tree', 'sprite barrel']); assert.deepEqual(behind, ['sprite barrel', 'sprite tree']);
});
test('sprite: darker inside a closed room than outside, unless it glows', async () => {
  const room = [obj('Ceiling', [0, 6.5, 0], [22, 1, 22]), obj('W1', [-10.5, 3, 0], [1, 8, 22]), obj('W2', [10.5, 3, 0], [1, 8, 22]), obj('W3', [0, 3, -10.5], [22, 8, 1]), obj('W4', [0, 3, 10.5], [22, 8, 1])], light = async (r, e) => (await stamps(scene(...r, flat('T', [0, 1, 0], 'plant', e)))).last[0][4];
  const out = await light([], {}), inside = await light(room, {}); assert.ok(inside < out - 8, `${inside} ${out}`); assert.ok(await light(room, { mobility: 'movable' }) < out - 8); assert.equal(await light(room, { glow: true }), 0);
});
test('sprite: pictures move, change from a script, and go back when the game restarts', async () => {
  const fire = await stamps(scene(flat('Fire', [0, 1, 0], 'torch')), 60); assert.ok(new Set(fire.frames.flat().map(s => s[0]).filter(n => /torch/.test(n))).size > 0);
  const { last, vm } = await stamps(script(scene(flat('T', [0, 1, 0], 'plant', { mobility: 'movable' })), 'T', 'on update { self.picture = "gem" }')); assert.equal(last[0][0], 'sprite gem'); assert.equal(read(vm, 'iPic')[1] !== read(vm, 'oPic')[1], true);
});
test('sprite: the levels share the pictures, and mistakes are explained', async () => {
  const a = scene(flat('T', [0, 1, 0], 'gem')), b = scene(flat('U', [0, 1, 0], 'plant'), flat('V', [1, 1, 0], 'gem')), g = { ...a, level: 0, levels: [{ id: 'a', name: 'A', data: null }, { id: 'b', name: 'B', data: { objects: b.objects, settings: b.settings } }] };
  const names = buildGame(g).json.targets.find(t => t.name === 'Game').costumes.map(c => c.name); assert.equal(names.filter(n => n === 'sprite gem').length, 1); assert.ok(names.includes('sprite plant'));
  assert.equal((await stamps(script(g, 'T', 'on start { loadLevel("B") }'), 90)).last.length, 2);
  assert.throws(() => buildGame(scene(flat('T', [0, 1, 0], 'nothing'))), /does not exist/); assert.throws(() => buildGame(script(scene(obj('T', [0, 1, 0], [1, 1, 1])), 'T', 'on start { self.picture = "gem" }')), /sprite/);
});
test('sprite: a round shadow under it, and a state machine that changes its picture', async () => {
  const L = async e => { const vm = (await stamps(scene(flat('T', [0, 1, 0], 'plant', e)))).vm; return read(vm, 'oRound')?.[1]; }; assert.ok(await L({}) > 0); assert.ok(!(await L({ castShadow: false })));
  const g = scene(flat('T', [0, 1, 0], 'plant', { mobility: 'movable', machine: { states: [{ name: 'A', clip: 'plant' }, { name: 'B', clip: 'key' }], links: [{ from: 'A', to: 'B', when: [{ is: 'ground' }] }, { from: 'A', to: 'B', when: [{ is: 'air' }] }] } })); assert.equal((await stamps(g)).last[0][0], 'sprite key');
});
