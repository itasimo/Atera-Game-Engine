import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { rotation, apply } from '../src/engine/meshes.js';
import { angles, localOf, worldOf, copyTree, below } from '../src/engine/attach.js';
import { loadVM } from './helpers.js';

const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) }), near = (a, b, e = 0.002, m = '') => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${m} ${a} / ${b}`));
const scene = (objects, scripts) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false }, render: { adapt: false, lod: 0 }, camera: { x: 0, y: 1, z: -12, yaw: 0, pitch: 0, fov: 75, far: 200 } }; g.objects = objects; g.assets.scripts = scripts; return g; };
const start = async g => {
  const vm = await loadVM(exportSb3(g, { quick: true }).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; const n = k => V[k].value.map(Number), at = g => name => { const i = g.objects.findIndex(x => x.name === name); return { p: ['oX', 'oY', 'oZ'].map(k => n(k)[i]), r: ['oRX', 'oRY', 'oRZ'].map(k => n(k)[i]), v: { true: 1, false: 0 }[V.oVis.value[i]] ?? n('oVis')[i], s: n('oSX')[i] }; };
  return { vm, V, n, at: at(g), step: k => { for (let i = 0; i < k; i++) vm.runtime._step(); }, log: () => V.console.value.map(String) };
};
const same = (a, b, m) => near(rotation(...a), rotation(...b), 0.002, m); // the same direction can be written with other angles
/** With a clock that stands still a step is always one whole frame: in a slow one Scratch would leave the rest of the frame for the next. */
const still = f => async () => { const Real = Date, t = Real.now(); try { globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; await f(); } finally { globalThis.Date = Real; } };
let seed = 5; const rnd = (a, b) => a + (b - a) * ((seed = seed * 16807 % 2147483647) / 2147483647), turn = () => ({ rx: rnd(-80, 80), ry: rnd(-180, 180), rz: rnd(-170, 170) });

test('attach: from the world to the place in the parent and back', () => {
  for (let i = 0; i < 200; i++) { const p = o('p', [rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)], turn()), c = o('c', [rnd(-5, 5), 1, 2], turn()), w = worldOf(p, localOf(p, c)); near([w.x, w.y, w.z], [c.x, c.y, c.z]); same([w.rx, w.ry, w.rz], [c.rx, c.ry, c.rz]); }
  near(rotation(...angles(rotation(90, 30, 0))), rotation(90, 30, 0));
  const [a, b] = copyTree([o('a', [0, 0, 0], { clips: [{ name: 'x', length: 1, keys: [{ t: 0, pose: { b: [1, 2, 3, 0, 0, 0] } }] }] }), o('b', [0, 0, 0], { parent: 'a' })], q => q.id + '2'); assert.equal(b.parent, 'a2'); assert.deepEqual(Object.keys(a.clips[0].keys[0].pose), ['b2']);
  const ring = [o('x', [0, 0, 0], { parent: 'y' }), o('y', [0, 0, 0], { parent: 'x' })]; assert.equal(below(ring, 'x').length, 1); assert.ok(buildGame(scene(ring, {})).stats.blocks > 100);
});
test('attach: parts follow in the game, tilted or not, and nested', still(async () => {
  const objects = [o('Hand', [1.2, 0.5, 1], { parent: 'Arm', rx: 20, ry: 5, rz: 40 }), o('Body', [0, 0, 0], { ...scr('b.as'), ry: 30 }), o('Arm', [1, 0.5, 0], { parent: 'Body', rx: 10, ry: 60 }), o('Tip', [1, 2, 0], { parent: 'Hand' })];
  const g = scene(objects, { 'b.as': 'var n = 0\non update {\n  n += 1\n  self.pos = vec(n, 1, 2)\n  self.yaw = n * 20\n  if n > 3 { self.pitch = n * 7; self.roll = n * 11 }\n}\n'.replace('vec(n, 1, 2)', '(n, 1, 2)') });
  const r = await start(g), rel = (p, c) => localOf(objects.find(x => x.id === p), objects.find(x => x.id === c)), full = q => ({ x: q.p[0], y: q.p[1], z: q.p[2], rx: q.r[0], ry: q.r[1], rz: q.r[2] });
  for (let k = 0; k < 9; k++) { r.step(1); for (const c of ['Arm', 'Hand', 'Tip']) { const p = objects.find(x => x.id === c).parent, w = worldOf(full(r.at(p)), rel(p, c)), q = r.at(c); near(q.p, [w.x, w.y, w.z], 0.005, `${k} ${c}`); same(q.r, [w.rx, w.ry, w.rz], c); } }
  assert.ok(r.at('Body').p[0] > 5);
}));
test('attach: scripts move the parts, hide them, take them and let them go', still(async () => {
  const objects = [o('Man', [0, 0, 0], { ...scr('m.as') }), o('Arm', [1, 0, 0], { parent: 'Man' }), o('Sword', [5, 0, 0]), o('Gem', [5, 1, 0], { parent: 'Sword' }), o('Hat', [0, 1, 0], { parent: 'Man' })];
  const g = scene(objects, { 'm.as': 'var n = 0\non update {\n  n += 1\n  if n == 1 { $Arm.localRot.x = 30; $Arm.localPos.y = 0.5 }\n  if n == 2 { $Hat.hide() }\n  if n == 3 { self.visible = false }\n  if n == 4 { self.visible = true }\n  if n == 5 { $Hat.show(); $Sword.attach($Arm) }\n  if n == 6 { self.x = 3; self.yaw = 90 }\n  if n == 7 { $Sword.detach() }\n  if n == 8 { self.x = 10; log("{self.part("Arm").x}") }\n  if n == 9 { self.scale = 2 }\n}\n' });
  const r = await start(g); r.step(1); near(r.at('Arm').p, [1, 0.5, 0]); near(r.at('Arm').r, [30, 0, 0]); r.step(1); assert.equal(r.at('Hat').v, 0); r.step(1); assert.deepEqual(['Man', 'Arm', 'Hat', 'Sword'].map(k => r.at(k).v), [0, 0, 0, 1]);
  r.step(1); assert.deepEqual(['Man', 'Arm', 'Hat'].map(k => r.at(k).v), [1, 1, 0]); r.step(1); assert.equal(r.at('Hat').v, 1); near(r.at('Sword').p, [5, 0, 0], 0.01, 'taken where it is'); near(r.at('Gem').p, [5, 1, 0], 0.01);
  r.step(1); near(r.at('Sword').p, [3, 0, -5], 0.01, 'turned with the arm'); near(r.at('Gem').p, [3, 1, -5], 0.01, 'and what hangs from it, in the same frame'); r.step(1); r.step(1); near(r.at('Sword').p, [3, 0, -5], 0.01, 'left there'); near(r.at('Arm').p, [10, 0.5, -1], 0.01); r.step(1); near(r.at('Arm').p, [10, 1, -2], 0.01, 'bigger, so farther'); assert.equal(r.at('Arm').s, 2);
}));
test('attach: errors that explain', () => {
  const bad = (src, re) => assert.throws(() => buildGame(scene([o('Man', [0, 0, 0], scr('m.as')), o('Arm', [1, 0, 0], { parent: 'Man' }), o('Box', [3, 0, 0])], { 'm.as': `on update { ${src} }` })), re);
  bad('$Arm.x += 1', /attached to "Man".*localPos/); bad('$Arm.forward(1)', /attached to "Man"/); bad('$Box.localPos.x = 1', /not attached/); bad('self.part("Leg").hide()', /Nothing called "Leg"/); bad('self.animate("Walk")', /no animation called "Walk"/);
});
const man = (name, x, extra) => [o(name, [x, 0, 0], { clips: [{ name: 'Wave', length: 1, keys: [{ t: 0, pose: { [name + 'A']: [0, 0, 0, 1, 0, 0] } }, { t: 0.5, pose: { [name + 'A']: [90, 0, 0, 1, 1, 0] } }] }, { name: 'Fall', length: 0.4, loop: false, keys: [{ t: 0, pose: {} }, { t: 0.4, pose: { [name + 'A']: [0, 0, 80, 1, 0, 0] } }] }], ...extra }), o('Arm', [x + 1, 0, 0], { id: name + 'A', parent: name })];
test('animations: poses in time, from one to the other, once or again and again', async () => {
  const Real = Date; let t = Real.now(); try {
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
    const g = scene([...man('Man', 0, scr('m.as'))], { 'm.as': 'var n = 0\non update {\n  n += 1\n  if n < 100 { self.animate("Wave") }\n  if n >= 100 { self.animate("Fall") }\n  if n == 110 { log("{self.animating("Fall")}") }\n  if n == 160 { log("{self.animating("Fall")}") }\n}\n' });
    const r = await start(g), run = k => { for (let i = 0; i < k; i++) { t += 20; r.step(1); } }; run(25); const up = r.at('Arm'); assert.ok(up.r[0] > 70 && up.p[1] > 0.75, JSON.stringify(up)); run(25); assert.ok(r.at('Arm').r[0] < 20, JSON.stringify(r.at('Arm'))); run(25); assert.ok(r.at('Arm').r[0] > 70); let last = r.at('Arm').r, jump = 0;
    for (let i = 0; i < 90; i++) { run(1); const now = r.at('Arm').r; jump = Math.max(jump, ...now.map((v, k) => Math.abs(v - last[k]))); last = now; } near(last, [0, 0, 80], 0.5, 'stays at the end'); assert.ok(jump < 14, 'no jumps: ' + jump); assert.deepEqual(r.log().map(v => v === 'true' || v === '1' ? 1 : 0), [1, 0]);
  } finally { globalThis.Date = Real; }
});
test('attach: copies made by spawn have their own parts, scripts and animations', async () => {
  const Real = Date; let t = Real.now(); try { // a clock of its own: a fast computer does many frames before the arms have moved
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
  const g = scene([o('Game', [0, 0, -30], scr('g.as')), ...man('Foe', 0, { copies: 3, ...scr('f.as') })], { 'g.as': 'var n = 0\non update {\n  n += 1\n  if n == 2 { spawn("Foe", 5, 0, 0, 90); spawn("Foe", -5, 0, 0, 0) }\n  if n == 6 { for f in all("Foe") { f.animate("Wave") } }\n  if n == 20 { for f in all("Foe") { if f.x > 0 { f.destroy() } } }\n  if n == 24 { spawn("Foe", 7, 0, 0, 0) }\n}\n', 'f.as': 'on start { game.born += 1 }\n', 'a.as': 'on start { game.arms += 1 }\non update { game.ticks += 1 }\n' }); g.objects[2].scripts = [{ asset: 'a.as', props: {} }];
  const s = await start(g), r = { ...s, step: k => { for (let i = 0; i < k; i++) { t += 20; s.step(1); } } }, arms = () => r.n('oVis').map((v, i) => [v, r.n('oX')[i], r.n('oZ')[i]]).filter((q, i) => i && i % 2 === 0 && q[0]).map(q => q.slice(1).map(v => Math.round(v * 100) / 100)), num = k => +r.V[k].value; r.step(1); assert.equal(arms().length, 0); assert.equal(num('game.ticks'), 0);
  r.step(4); assert.deepEqual(arms().sort(), [[-4, 0], [5, -1]].sort()); assert.equal(num('game.arms'), 2); assert.ok(num('game.ticks') >= 4); r.step(12); assert.ok(r.n('lRX').filter(v => v > 1).length === 2, 'both wave');
  r.step(4); assert.equal(arms().length, 1); const before = num('game.ticks'); r.step(1); assert.equal(num('game.ticks'), before + 1, 'the arm of the one that is gone does nothing'); r.step(4); assert.equal(arms().length, 2); assert.equal(num('game.born'), 3); assert.equal(num('game.arms'), 3); assert.ok(arms().some(a => Math.abs(a[0] - 8) < 0.01));
  } finally { globalThis.Date = Real; }
});
test('attach: a tree that nothing moves costs nothing', () => { const g = scene([o('Tree', [0, 0, 0]), o('Leaves', [0, 1, 0], { parent: 'Tree' })], {}), h = structuredClone(g); delete h.objects[1].parent; assert.equal(buildGame(g).stats.blocks, buildGame(h).stats.blocks); });
