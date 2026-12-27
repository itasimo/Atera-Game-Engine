import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame, coinGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const o = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const solid = { solid: true }, man = (name, pos, extra = {}) => o(name, pos, [1, 1, 1], { mobility: 'movable', ...extra });
const cam = { x: 0, y: 6, z: -12, yaw: 0, pitch: -20, fov: 75, far: 60 };
const start = async (objects, scripts = {}, render = {}) => {
  const g = blankGame(); g.settings.bake = { shadows: false }; g.settings.fog = { enabled: false }; g.settings.render = { adapt: false, ...render }; g.settings.camera = cam; g.assets.scripts = scripts; g.objects = [o('Floor', [0, -0.5, 0], [60, 1, 60], { ...solid, layer: 0 }), ...objects];
  const vm = await loadVM(exportSb3(g).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; const L = n => V[n].value;
  /** Where the shadows are on screen, how wide, how faded, how round (1 to 12). */
  return n => { for (let i = 0; i < n; i++) vm.runtime._step(); return L('queue').slice(0, +L('nq')).filter(f => +L('fd')[f - 1] === -2).map(f => { const v = L('fa')[f - 1] - 1; return { x: +L('sx')[v], y: +L('sy')[v], size: +L('fc')[f - 1], faded: +L('shade')[f - 1], round: vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).getCostumes()[L('fb')[f - 1] - 1].name }; }); };
};
const D = Math.PI / 180, project = ([x, y, z]) => { const F = 240 / Math.tan(cam.fov / 2 * D), c = Math.cos(cam.pitch * D), s = Math.sin(cam.pitch * D), p = [x - cam.x, y - cam.y, z - cam.z], zc = s * p[1] + c * p[2]; return [F * p[0] / zc, F * (c * p[1] - s * p[2]) / zc]; };
const at = (list, p) => { const [x, y] = project(p); return list.find(s => Math.hypot(s.x - x, s.y - y) < 0.2); };

test('round shadows: on the floor, on a box, on a ramp, and lighter from high up', async () => {
  const step = await start([o('Box', [4, 1, 0], [3, 2, 3], solid), o('Ramp', [-4, 1, 0], [3, 2, 4], { mesh: 'wedge', ...solid }), o('Ghost', [0, 1, 4], [3, 2, 3]), man('A', [0, 0.5, 0]), man('B', [4, 2.5, 0]), man('C', [-4, 1.8, 0]), man('D', [0, 3.5, 4]), man('High', [8, 9, 4])]);
  const s = step(3); assert.equal(s.length, 4, 'nothing from 8 units up'); assert.ok(at(s, [0, 0, 0]), 'floor'); assert.ok(at(s, [4, 2, 0]), 'box'); assert.ok(at(s, [-4, 1, 0]), 'ramp');
  const d = at(s, [0, 0, 4]); assert.ok(d, 'what is not solid does not count'); assert.ok(d.faded > 40 && d.faded < 60 && at(s, [0, 0, 0]).faded < 1); for (const q of s) assert.match(q.round, /^shadow \d+\/12$/); assert.ok(at(s, [0, 0, 0]).size > d.size);
});
test('round shadows: follow what moves, and a platform that moves below', async () => {
  const step = await start([o('Lift', [0, 1, 0], [3, 1, 3], { ...solid, mobility: 'movable', castShadow: false, scripts: [{ asset: 'l.as', props: {} }] }), man('A', [0, 5, 0]), man('B', [5, 1, 0], { scripts: [{ asset: 'b.as', props: {} }] })], { 'l.as': 'on update { self.y += 0.25 }\n', 'b.as': 'on update { self.x += 0.5 }\n' });
  let s = step(1); assert.ok(at(s, [0, 1.75, 0]) && at(s, [5.5, 0, 0]), JSON.stringify(s)); s = step(4); assert.ok(at(s, [0, 2.75, 0]) && at(s, [7.5, 0, 0]), JSON.stringify(s));
});
test('round shadows: who has one', async () => {
  const list = [man('A', [0, 0.5, 0]), man('Off', [2, 0.5, 0], { castShadow: false }), man('Glow', [-2, 0.5, 0], { glow: true }), man('Gone', [-4, 0.5, 0], { visible: false }), o('Still', [4, 0.5, 0], [1, 1, 1])];
  assert.equal((await start(list))(3).length, 1); assert.equal((await start(list, {}, { round: false }))(3).length, 0); assert.equal((await start(list, {}, { stamps: false }))(3).length, 1, 'also without pictures of objects');
  const names = g => buildGame(g, { quick: true }).json.targets.at(-1).costumes.filter(c => c.name.startsWith('shadow')).length, g = coinGame(); assert.equal(names(g), 12); g.settings.render = { round: false }; assert.equal(names(g), 0);
});
