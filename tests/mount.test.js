// The camera of the level as an object, cameras and walkers attached and let go by scripts.
import test from 'node:test'; import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js'; import { blankGame, coinGame } from '../src/engine/templates.js'; import { newCamera, giveCamera, syncCamera } from '../src/engine/camera.js'; import { BUILD, Progress, watched } from '../src/engine/progress.js'; import { tryExport } from '../src/engine/check.js'; import { loadVM } from './helpers.js';
const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) }), near = (a, b, e = 0.01, m = '') => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${m} ${a.map(v => +v.toFixed(3))} / ${b}`));
const scene = (objects, scripts, main = true, at = {}) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false }, camera: { x: 0, y: 1, z: -12, yaw: 0, pitch: 0, fov: 75, far: 200, ...at } }; g.world = { render: { adapt: false, lod: 0 } }; g.objects = objects; g.assets.scripts = scripts; if (main) giveCamera(g, false, () => 'main'); return g; };
const start = async g => {
  const vm = await loadVM(exportSb3(g, { quick: true }).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; let now = 9000 * 864e5; P.sensing_dayssince2000 = () => now / 864e5; Object.defineProperty(vm.runtime.sequencer.constructor, 'WARP_TIME', { get: () => 1e9, configurable: true }); vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; const at = (k, name) => +V[k].value[g.objects.findIndex(q => q.name === name)];
  return { V, step: (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 30; vm.runtime._step(); } }, cam: () => ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].map(k => +V[k].value), pos: n => ['oX', 'oY', 'oZ'].map(k => at(k, n)), at, log: () => V.console.value.map(String) };
};
test('the camera of the level costs nothing until something needs its object', () => {
  const src = { 'a.as': 'on update { camera.follow(self, 6, 3, 6) }' }, body = () => [o('Man', [0, 0, 0], scr('a.as'))], a = buildGame(scene(body(), src, false), { quick: true }), b = buildGame(scene(body(), src), { quick: true }); assert.equal(a.stats.blocks, b.stats.blocks);
  const g = coinGame(); assert.ok(giveCamera(g, false, () => 'c')); assert.equal(giveCamera(g, false, () => 'd'), null); assert.equal(buildGame(g, { quick: true }).stats.blocks, buildGame(coinGame(), { quick: true }).stats.blocks);
  const h = scene([o('Man', [0, 0, 0])], {}); h.objects.at(-1).x = 9; h.objects.at(-1).ry = 30; const w = buildGame(h, { quick: true }); assert.equal(w.stats.objects, 1);
});
test('the object moves the camera, and the scripts that write camera.x move the object', async () => {
  const r = await start(scene([o('Man', [0, 0, 0], scr('a.as'))], { 'a.as': 'var n = 0\non update {\n n += 1\n if n < 5 { camera.x = n }\n if n == 6 { $Camera.pos = (7, 8, 9) }\n if n == 7 { camera.y += 1; camera.yaw = 20 }\n if n == 9 { log("{$Camera.x} {$Camera.y}") }\n}' })); r.step(4); near(r.cam(), [4, 1, -12, 0, 0]); r.step(2); near(r.cam(), [7, 8, 9, 0, 0]); r.step(); near(r.cam(), [7, 9, 9, 20, 0]); r.step(3); assert.deepEqual(r.log(), ['7 9']);
});
test('the camera goes with who it is attached to, is let go, moves by itself, and goes back', async () => {
  const g = scene([o('Man', [0, 0, 0], { ...scr('a.as'), mobility: 'movable' })], { 'a.as': `const seat = $Camera.localPos\nvar n = 0
on update {
  n += 1
  self.x += 0.1
  if n == 3 { self.yaw = 90 }
  if n == 5 { $Camera.detach() }
  if n == 6 { $Camera.pos = (0, 9, 0); $Camera.rot = (-90, 0, 0) }
  if n == 9 { $Camera.attach(self); $Camera.localPos = seat; $Camera.localRot = (0, 0, 0) }
  if n == 12 { log("{$Camera.parent == self}") }
}` }, true, { x: 0, y: 1, z: -3 }); g.objects.at(-1).parent = 'Man';
  const r = await start(g); r.step(); near(r.cam(), [0.1, 1, -3, 0, 0], 0.01, 'in the same frame'); r.step(2); near(r.cam(), [0.3 - 3, 1, 0, 90, 0]); r.step(1); near(r.cam(), [0.4 - 3, 1, 0, 90, 0]); r.step(2); near(r.cam(), [0, 9, 0, 0, -90]); r.step(2); near(r.cam(), [0, 9, 0, 0, -90]); r.step(); near(r.cam(), [0.9 - 3, 1, 0, 90, 0]); r.step(4); near(r.cam(), [1.3 - 3, 1, 0, 90, 0]); assert.deepEqual(r.log().map(v => v === 'true' || v === '1'), [true]);
});
test('a camera that follows somebody is let go and given to somebody else, gliding', async () => {
  const c = newCamera('third'), cam = o('Eye', [0, 0, 0], { mesh: 'empty', ...c, rx: 0, camera: { ...c.camera, target: 'Man', distance: 5, height: 1, smooth: 0, walls: false } });
  const r = await start(scene([o('Man', [0, 0, 0], { ...scr('a.as'), mobility: 'movable' }), o('Dog', [20, 0, 0], { mobility: 'movable' }), cam], { 'a.as': 'var n = 0\non update {\n n += 1\n self.x += 0.1\n if n == 4 { $Eye.detach() }\n if n == 6 { $Eye.y = 7 }\n if n == 8 { $Eye.attach($Dog, 1) }\n}' }, false));
  r.step(3); near(r.cam(), [0.3, 1, -5, 0, 0]); r.step(2); near(r.cam(), [0.3, 1, -5, 0, 0]); r.step(2); near(r.cam(), [0.3, 7, -5, 0, 0]); r.step(10); const x = r.cam()[0]; assert.ok(x > 1 && x < 19, 'on its way: ' + x); r.step(30); near(r.cam(), [20, 1, -5, 0, 0]);
});
test('who is attached to a platform goes with it, and still walks, turns and jumps', async () => {
  const man = `var fall = 0\nvar n = 0
on update {
  n += 1
  if self.grounded { fall = -1 } else { fall -= 20 * dt }
  if n == 60 { fall = 8 }
  var walk = 0
  if n > 20 and n <= 35 { walk = 1 }
  self.slide(0, fall * dt, walk * dt)
  if self.ground == $Raft { if self.parent == 0 { self.attach($Raft); log("on") } } else if self.parent == $Raft and n > 60 { self.detach(); log("off") }
}`, raft = 'on update { self.x += 0.05; self.y += 0.02; }';
  for (const order of [0, 1]) { // whichever of the two moves first
    const list = [o('Man', [0, 1.02, 0], { ...scr('m.as'), mobility: 'movable' }), o('Raft', [0, 0, 0], { ...scr('r.as'), sx: 4, sz: 4, solid: true, mobility: 'movable' })]; if (order) list.reverse(); const r = await start(scene(list, { 'm.as': man, 'r.as': raft })); r.step(10);
    const [a, b] = [r.pos('Man'), r.pos('Raft')]; for (let i = 0; i < 9; i++) { r.step(); const [p, q] = [r.pos('Man'), r.pos('Raft')]; near([p[0] - q[0], p[1] - q[1], p[2] - q[2]], [a[0] - b[0], 1, 0], 0.01, 'goes with it ' + order); }
    r.step(20); assert.ok(Math.abs(r.pos('Man')[2] - 0.5) < 0.05, 'walked ' + r.pos('Man')); near([r.pos('Man')[0] - r.pos('Raft')[0]], [a[0] - b[0]], 0.02); r.step(23); assert.deepEqual(r.log(), ['on', 'off']); assert.ok(r.pos('Man')[1] - r.pos('Raft')[1] > 1.1, 'in the air');
  }
  // a raft that turns, tilted: the place on it stays the same
  const list = [o('Man', [1, 1, 0], { ...scr('m.as'), mobility: 'movable' }), o('Raft', [0, 0, 0], { ...scr('r.as'), mobility: 'movable' })], r = await start(scene(list, { 'm.as': 'var n = 0\non update { n += 1; if n == 1 { self.attach($Raft) }; if n == 4 { self.z += 1 } }', 'r.as': 'var n = 0\non update { n += 1; if n > 1 { self.yaw += 30 }; if n > 5 { self.pitch = 40 } }' }));
  r.step(4); near([Math.hypot(...r.pos('Man').map((v, i) => v - r.pos('Raft')[i]))], [Math.hypot(r.pos('Man')[0], 1, r.pos('Man')[2])]); const far = Math.hypot(...r.pos('Man')); r.step(5); near([Math.hypot(...r.pos('Man'))], [far], 0.01, 'as far as before');
});
test('on any platform: attached to what is under the feet', async () => {
  const man = `var n = 0\non update {\n  n += 1\n  self.slide(0, -1 * dt, 0)\n  if self.ground == 0 { self.detach() } else if self.ground != self.parent { self.attach(self.ground) }\n  if n == 9 { self.x = 10; self.y = 1.0 }\n  if n == 20 { log("{self.parent == $B}") }\n}`;
  const plate = (n, x) => o(n, [x, 0, 0], { ...scr('p.as'), sx: 4, sz: 4, solid: true, mobility: 'movable' }), r = await start(scene([o('Man', [0, 1, 0], { ...scr('m.as'), mobility: 'movable' }), plate('A', 0), plate('B', 10)], { 'm.as': man, 'p.as': 'on update { self.z += 0.1 }' }));
  r.step(8); assert.ok(r.pos('Man')[2] > 0.5); r.step(17); const d = r.pos('Man')[2] - r.pos('B')[2]; r.step(10); assert.ok(Math.abs(r.pos('Man')[2] - r.pos('B')[2] - d) < 0.01); assert.ok(['true', '1'].includes(r.log()[0]), r.log().join());
});
test('the bar of a build: it goes forward only, and learns how long each part takes', () => {
  let t = 0; const S = [['a', 'A', 10], ['b', 'B', 30], ['c', 'C', 60]], known = {}, p = new Progress(S, known, () => t); assert.equal(p.enter('a').from, 0); t = 100; const b = p.enter('b'); assert.equal(b.from, 0.1); assert.equal(b.to, 0.4); assert.equal(p.enter('a'), null); assert.equal(p.enter('zz'), null); t = 300; p.enter('c'); t = 400; p.end(); assert.deepEqual(known, { a: 100, b: 200, c: 100 });
  const q = new Progress(S, known, () => t); q.enter('a'); assert.equal(q.enter('b').from, 0.25);
  const seen = []; const { problems } = watched(id => seen.push(id), () => tryExport(scene([o('Box', [0, 0, 0])], {}), {})); assert.equal(problems.length, 0); assert.equal(seen[0], 'check'); assert.equal(seen.at(-1), 'sb3'); assert.ok(seen.every(id => BUILD.some(s => s[0] === id)));
});
test('while a project is open the settings say where the camera is, and a copy of it is only one more camera', () => {
  const g = scene([o('Man', [0, 0, 0])], {}), c = g.objects.at(-1); c.x = 4; c.ry = 90; g.objects.push({ ...structuredClone(c), id: 'copy', name: 'Copy' }); syncCamera(g); assert.equal(g.settings.camera.x, 4); assert.equal(g.settings.camera.yaw, 90); assert.equal(g.settings.camera.far, 200); assert.ok(!g.objects.at(-1).camera.main && g.objects.at(-1).camera.start === false);
});
test('a camera that is added takes over from the one of the level, and the tools of the assistants move that one', async () => {
  const c = newCamera('third'), g = scene([o('Man', [3, 0, 0], { mobility: 'movable' })], {}); g.objects.push(o('Back', [0, 0, 0], { mesh: 'empty', ...c, rx: 0, camera: { ...c.camera, target: 'Man', distance: 5, height: 1, smooth: 0, walls: false } })); const r = await start(g); r.step(3); near(r.cam(), [3, 1, -5, 0, 0]);
  const { settings } = await import('../mcp/project.mjs'), h = scene([o('Man', [0, 0, 0])], {}); h.type = 'polygon'; settings(h, { settings: { camera: { x: 9, yaw: 45 } } }); const m = h.objects.at(-1); assert.deepEqual([m.x, m.y, m.z, m.ry], [9, 1, -12, 45]);
});
