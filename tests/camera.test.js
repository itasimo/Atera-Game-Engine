import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3 } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { newCamera, poseOf, fromView, filmOf, filmAt, VIEWS } from '../src/engine/camera.js';
import { loadVM } from './helpers.js';

const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const cam = (name, view, more = {}, at = [0, 5, 0], extra = {}, sector = false) => { const c = newCamera(view, sector); return o(name, at, { mesh: 'empty', ...c, camera: { ...c.camera, ...more }, ...extra }); };
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) });
const scene = (objects, scripts = {}) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false }, camera: { x: 0, y: 1, z: -8, yaw: 0, pitch: 0, fov: 75, far: 60 } }; g.world = { render: { adapt: false, lod: 0 } }; g.objects = objects; g.assets.scripts = scripts; return g; };
const rooms = (objects, scripts = {}) => { const g = blankLevel(), box = (x0, x1) => [[x0, -3], [x1, -3], [x1, 3], [x0, 3]], base = { floor: 0, ceiling: 3, light: 0.9, wall: 'brick' }; g.map = { rooms: [{ ...base, id: 'a', name: 'A', points: box(0, 10) }, { ...base, id: 'b', name: 'B', points: box(10, 20) }], portals: [] }; g.objects = objects; g.assets.scripts = scripts; return g; };
const thing = (name, x, extra) => ({ id: name, name, tag: '', picture: 'none', x, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 0.8, sy: 1.6, sz: 0.8, solid: false, visible: true, scripts: [], ...extra });
const start = async g => {
  const p = exportSb3(g, { quick: true }), vm = await loadVM(p.data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; let now = 9000 * 864e5; P.sensing_dayssince2000 = () => now / 864e5; vm.greenFlag();
  const V = {}; for (const t of vm.runtime.targets) if (t.isStage || t.getName() === 'Game') for (const v of Object.values(t.variables)) V[v.name] = v;
  const r = { p, vm, V, step: (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 30; vm.runtime._step(); } }, n: k => Number(V[k].value), at: (k, i) => Number(V[k].value[i]), log: () => V.console.value.map(String), cam: () => ({ x: r.n('camX'), y: r.n('camY'), z: r.n('camZ'), yaw: r.n('camYaw'), pitch: r.n('camPitch'), fov: r.n('camFov') }) }; return r;
};
const near = (a, b, e = 0.02, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} is not ${b}`), same = (a, b, e) => { for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'fov']) near(a[k], b[k], e, k); };

test('each view is where the editor says, in both types of project', async () => {
  for (const view of ['first', 'third', 'shoulder', 'side', 'top', 'fixed']) {
    const g = scene([o('P', [3, 1, 2], { ry: 30, mobility: 'movable' }), cam('Cam', view, { target: 'P', fov: 60 }, [9, 4, 9])]), r = await start(g); r.step(4); same(r.cam(), poseOf(g.objects[1], g.objects, false, 75));
    if (view !== 'fixed') { const v = poseOf(g.objects[1], g.objects, false, 75), b = fromView(g.objects[1].camera, g.objects[0], v), again = { ...g.objects[1], rx: b.rx, ry: b.ry, camera: { ...g.objects[1].camera, ...b.camera } }; same(poseOf(again, g.objects, false, 75), v, 0.05); }
    if (VIEWS[view][1]) continue; const c = newCamera(view, true), s = rooms([thing('P', 6, { ry: 30 }), thing('Cam', 3, { ...c, camera: { ...c.camera, target: 'P', walls: false } })]), q = await start(s); q.step(4); same(q.cam(), poseOf(s.objects[1], s.objects, true, q.n('camFov')));
  }
});
test('it follows smoothly, and what scripts change counts', async () => {
  const r = await start(scene([o('P', [0, 1, 0], { mobility: 'movable', ...scr('p.as') }), cam('Cam', 'third', { target: 'P', walls: false })], { 'p.as': 'var n = 0\non update {\n  n += 1\n  if n == 5 { self.x = 10 }\n  if n == 60 { $Cam.distance = 3; $Cam.fov = 40 }\n}' })); r.step(5); const a = r.n('camX'); r.step(3); assert.ok(r.n('camX') > a && r.n('camX') < 9.9); r.step(40); near(r.n('camX'), 10, 0.1); r.step(20); near(r.n('camZ'), -3 * Math.cos(14 * Math.PI / 180)); near(r.n('camFov'), 40);
});
test('walls and floors stop it, but not a ramp it stands on', async () => {
  const wall = o('Wall', [0, 2, -4], { sx: 10, sy: 6, sz: 1, solid: true }), who = o('P', [0, 1, 0], { mobility: 'movable' }), c = cam('Cam', 'third', { target: 'P', smooth: 0 });
  let r = await start(scene([who, wall, c])); r.step(3); near(r.n('camZ'), -3.3, 0.05); r = await start(scene([who, { ...wall, solid: false }, c])); r.step(3); assert.ok(r.n('camZ') < -6);
  r = await start(scene([who, o('Ramp', [0, 0, 0], { mesh: 'wedge', sx: 20, sy: 4, sz: 20, ry: 45, solid: true }), c, o('Far', [30, 0, 0], { solid: true })])); r.step(3); assert.ok(r.n('camZ') < -1, 'on a ramp it is ' + r.n('camZ'));
  const k = newCamera('third', true), s = rooms([thing('P', 2, { ry: 90 }), thing('Cam', 3, { ...k, camera: { ...k.camera, target: 'P', smooth: 0 } })]), q = await start(s); q.step(3); assert.ok(q.n('camX') > 0.1 && q.n('camX') < 1, 'wall of the room ' + q.n('camX')); s.objects[0].x = 14; for (const r of s.map.rooms) r.ceiling = 6; const w = await start(s); w.step(3); near(w.n('camX'), poseOf(s.objects[1], s.objects, true, 80).x, 0.05);
});
test('a glide from one camera to another, and back to the scripts', async () => {
  const r = await start(scene([cam('A', 'fixed', { target: '' }, [0, 0, 0]), cam('B', 'fixed', { start: false }, [10, 0, 0], { ry: 350 }), o('G', [0, 0, 5], scr('g.as'))], { 'g.as': 'var n = 0\non start { camera.pos = (0, 9, 0) }\non update {\n  n += 1\n  if n == 3 { camera.from($B, 1) }\n  if n == 60 { camera.back(0.5) }\n  if n > 60 { camera.y += 0.1 }\n}' }));
  r.step(2); near(r.n("camX"), 0); r.step(16); near(r.n('camX'), 5, 1.2); const yaw = ((r.n('camYaw') + 180) % 360 + 360) % 360 - 180; assert.ok(yaw < 0 && yaw > -10, 'the short way round'); r.step(25); near(r.n('camX'), 10); r.step(60); near(r.n('camX'), 0); assert.ok(r.n('camY') > 10 && r.n('camY') < 16, 'the scripts have it again');
});
const shot = (x, y, z, yaw, more = {}) => ({ x, y, z, yaw, pitch: 0, seconds: 1, ...more });
test('a cutscene: shots, cuts, the game waits, and what comes after', async () => {
  const shots = [shot(0, 1, 0, 0, { wait: 0.5 }), shot(6, 1, 0, 350), shot(0, 20, 0, 90, { cut: true }), shot(0, 20, 9, 90, { fov: 40 })], g = scene([o('P', [0, 1, 0], { mobility: 'movable', ...scr('p.as') }), cam('Cam', 'third', { target: 'P', walls: false }), cam('Film', 'scene', { shots, blend: 0, back: 0, then: [{ do: 'message', name: 'done' }] })], { 'p.as': 'var n = 0\non update {\n  n += 1\n  if n == 4 { $Film.startCutscene() }\n  if n > 4 { self.x += 0.1 }\n}\non message "done" { log("done {round(self.x * 10)} {camera.cutscene}") }' });
  const f = filmOf(g.objects[2].camera, 75); near(f.seconds, 2.7, 0.2); near(filmAt(f, 0.2).x, 0); near(filmAt(f, 1.5).yaw, -10, 1); assert.ok(f.rows.every(v => v[0] >= -0.01 && v[0] <= 6.01 && (Math.abs(v[1] - 1) < 1e-6 || Math.abs(v[1] - 20) < 1e-6)));
  const r = await start(g), ys = new Set(); r.step(8); near(r.n('camX'), 0, 0.01); near(r.at('oX', 0), 0, 0.2); r.step(30); assert.ok(r.n('camX') > 1); for (let i = 0; i < 65; i++) { r.step(); ys.add(Math.round(r.n('camY') * 10)); } assert.deepEqual([...ys].filter(y => y > 40), [200], 'a cut has nothing in between'); r.step(20); assert.match(r.log()[0], /^done [012] (false|0)$/); r.step(10); near(r.n('camFov'), 75); assert.ok(r.at('oX', 0) > 0.5); near(r.n('camX'), r.at('oX', 0), 0.6);
});
test('a cutscene that begins with the level, over the camera of the scripts, and errors that say what to do', async () => {
  const g = scene([cam('Film', 'scene', { start: true, back: 0, shots: [shot(4, 1, 0, 0), shot(4, 1, 5, 0)] }), o('G', [0, 0, 0], scr('g.as'))], { 'g.as': 'on update { camera.x = 1 }' }), r = await start(g); r.step(5); near(r.n('camX'), 4); r.step(60); near(r.n('camX'), 1);
  const bad = (list, re) => assert.throws(() => exportSb3(scene(list), { quick: true }), re); bad([cam('C', 'third')], /choose who this camera follows/); bad([cam('C', 'scene')], /no shots yet/);
});
