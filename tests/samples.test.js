import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES, samplesFor, EMPTY } from '../src/engine/samples.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { loadVM } from './helpers.js';

const code = n => SAMPLES.find(s => s.name === n).code, use = (g, o, ...names) => { for (const n of names) g.assets.scripts[n + '.as'] = code(n); o.scripts = names.map(n => ({ asset: n + '.as', props: {} })); return g; };
const box = (name, x, y, z, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x, y, z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#ff8800', mobility: 'movable', visible: true, solid: false, scripts: [], ...extra });
/** A floor whose top is at 0, and these objects. */
const world = (...objects) => { const g = blankGame(); g.objects = [box('Floor', 0, -0.5, 0, { sx: 60, sz: 60, mobility: 'static', solid: true }), ...objects]; return g; };
async function play(g) {
  const vm = await loadVM(exportSb3(g).data), vars = vm.runtime.targets.flatMap(t => Object.values(t.variables)), V = n => vars.find(v => v.name === n).value, step = async ms => { const end = Date.now() + ms; do { vm.runtime._step(); await new Promise(r => setTimeout(r, 1)); } while (Date.now() < end); };
  const key = (k, isDown) => vm.postIOData('keyboard', { key: k, isDown }), at = n => { const i = g.objects.findIndex(o => o.name === n); return { x: +V('oX')[i], y: +V('oY')[i], z: +V('oZ')[i], yaw: +V('oRY')[i], shown: +V('oVis')[i] }; }, cam = () => ({ x: +V('camX'), y: +V('camY'), z: +V('camZ'), yaw: +V('camYaw'), pitch: +V('camPitch') });
  const until = async (f, what, ms = 12000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) assert.fail(what + ' ' + JSON.stringify(cam())); await step(30); } };
  const hold = async (k, f, what) => { key(k, true); try { await until(f, what); } finally { key(k, false); await step(60); } };
  vm.greenFlag(); await until(() => +V('dt') > 0, 'it begins', 20000); await step(300); return { vm, V, step, key, at, cam, until, hold, mouse: d => vm.postIOData('mouse', { canvasWidth: 480, canvasHeight: 360, ...d }) };
}
/** How far from the middle of the picture a point is, in degrees. */
function off(c, p) { const r = Math.PI / 180, f = [Math.sin(c.yaw * r) * Math.cos(c.pitch * r), Math.sin(c.pitch * r), Math.cos(c.yaw * r) * Math.cos(c.pitch * r)], d = [p.x - c.x, p.y - c.y, p.z - c.z], l = Math.hypot(...d); return Math.acos(Math.min(1, d.reduce((s, v, i) => s + v * f[i], 0) / l)) / r; }

test('samples: all of them work in the projects they are for, and have something to say', () => {
  assert.equal(new Set(SAMPLES.map(s => s.name)).size, SAMPLES.length); for (const type of ['polygon', 'sector']) {
    const l = samplesFor(type); assert.ok(l.length > 8); for (const s of l) {
      assert.ok(s.label && s.about && /^\/\/ /.test(s.code) && /^\w+$/.test(s.name)); const g = type === 'polygon' ? world(box('Player', 0, 1, 0), box('It', 3, 1, 0)) : blankLevel(), own = s.group === 'Players' ? 'Player' : 'It'; if (type === 'sector') g.objects.push({ ...structuredClone(g.objects.find(o => o.name === 'Player')), id: 'it', name: 'It', scripts: [] });
      assert.doesNotThrow(() => buildGame(use(g, g.objects.find(o => o.name === own), s.name)), type + ' ' + s.name); } }
  const g = world(box('It', 0, 1, 0)); g.assets.scripts['E.as'] = EMPTY; g.objects[1].scripts = [{ asset: 'E.as', props: {} }]; assert.doesNotThrow(() => buildGame(g));
});
test('samples: the first person walks, steps aside without turning, turns, looks up and jumps', async () => {
  const g = world(box('Player', 0, 1, 0)), p = await play(use(g, g.objects[1], 'FirstPerson')); await p.hold('w', () => p.at('Player').z > 1, 'W goes ahead'); await p.hold('d', () => p.at('Player').x > 1, 'D goes right'); assert.ok(Math.abs(p.at('Player').yaw) < 0.01);
  await p.hold('a', () => p.at('Player').x < 0, 'A goes left'); await p.hold('ArrowUp', () => p.cam().pitch > 15, 'up looks up'); await p.hold(' ', () => p.at('Player').y > 1.2, 'space jumps'); await p.hold('ArrowRight', () => p.cam().yaw > 60, 'right turns right'); const a = p.at('Player'), c = p.cam(); assert.ok(Math.hypot(a.x - c.x, a.z - c.z) < 0.2 && c.y > a.y);
});
test('samples: with the mouse the view turns only when the pointer is away from the middle', async () => {
  const g = world(box('Player', 0, 1, 0)), p = await play(use(g, g.objects[1], 'FirstPersonMouse')); p.mouse({ x: 240, y: 180 }); await p.step(300); const y = p.cam().yaw; await p.step(200); assert.ok(Math.abs(p.cam().yaw - y) < 0.01, 'still'); p.mouse({ x: 460, y: 90 }); await p.until(() => p.cam().yaw > y + 30 && p.cam().pitch > 15, 'right and up');
  const r = blankLevel(), q = await play(use(r, r.objects.find(o => o.name === 'Player'), 'RoomPlayerMouse')); q.mouse({ x: 240, y: 180 }); await q.step(300); const z = q.cam().yaw; q.mouse({ x: 20, y: 180 }); await q.until(() => q.cam().yaw < z - 30, 'left');
});
test('samples: the cameras of the third person keep the player in the picture', async () => {
  for (const n of ['ThirdPerson', 'ThirdPersonOrbit', 'TopDown', 'SideScroller', 'Car']) { const g = world(box('Player', 0, 1, 0)), p = await play(use(g, g.objects[1], n)), k = n === 'SideScroller' ? 'd' : 'w', a = p.at('Player'); await p.hold(k, () => Math.hypot(p.at('Player').x - a.x, p.at('Player').z - a.z) > 2, n + ' moves'); await p.step(700); assert.ok(off(p.cam(), p.at('Player')) < 22, `${n}: ${off(p.cam(), p.at('Player'))}`); }
});
test('samples: the camera that orbits goes around, and the player walks where it looks', async () => {
  const g = world(box('Player', 0, 1, 0)), p = await play(use(g, g.objects[1], 'ThirdPersonOrbit')); await p.hold('ArrowRight', () => p.cam().yaw > 80, 'the camera goes around'); assert.ok(Math.abs(p.at('Player').yaw) < 1, 'the player does not turn with it'); const a = p.at('Player');
  await p.hold('w', () => p.at('Player').x > a.x + 1.5, 'it walks where the camera looks'); const d = p.at('Player').yaw - p.cam().yaw; assert.ok(Math.abs(d - Math.round(d / 360) * 360) < 8, 'and turns that way');
  const y = p.cam().yaw; p.mouse({ x: 240, y: 180, isDown: true }); await p.step(120); p.mouse({ x: 320, y: 180, isDown: true }); await p.until(() => Math.abs(p.cam().yaw - y) > 30, 'a drag turns it'); assert.ok(off(p.cam(), p.at('Player')) < 12);
});
test('samples: a car steers only when it goes, and a camera can circle or fly', async () => {
  const g = world(box('Player', 0, 1, 0)), p = await play(use(g, g.objects[1], 'Car')); p.key('d', true); await p.step(300); assert.ok(Math.abs(p.at('Player').yaw) < 0.5); p.key('w', true); await p.until(() => p.at('Player').yaw > 20, 'it turns while it goes');
  const h = world(box('It', 2, 1, 3)), q = await play(use(h, h.objects[1], 'CameraAround')), y = q.cam(); await q.until(() => Math.hypot(q.cam().x - y.x, q.cam().z - y.z) > 2, 'it circles'); assert.ok(off(q.cam(), q.at('It')) < 3);
  const f = world(box('It', 0, 1, 20)), r = await play(use(f, f.objects[1], 'FreeCamera')), b = r.cam(); await r.hold('e', () => r.cam().y > b.y + 1, 'up'); await r.hold('w', () => r.cam().z > b.z + 2, 'ahead');
});
test('samples: things that move by themselves', async () => {
  const g = world(box('A', 5, 1, 0), box('B', 0, 1, 8), box('C', -5, 1, 0)); use(g, g.objects[1], 'Orbit'); use(g, g.objects[2], 'BackAndForth'); use(g, g.objects[3], 'SpinAndFloat'); const p = await play(g), seen = { bx: [], cy: [], r: [] }, end = Date.now() + 4500;
  while (Date.now() < end) { await p.step(40); const a = p.at('A'); seen.r.push(Math.hypot(a.x - 5, a.z)); seen.bx.push(p.at('B').x); seen.cy.push(p.at('C').y); }
  assert.ok(seen.r.every(r => Math.abs(r - 3) < 0.01)); assert.ok(Math.min(...seen.bx) >= -0.01 && Math.max(...seen.bx) <= 4.01 && Math.max(...seen.bx) - Math.min(...seen.bx) > 3); assert.ok(Math.min(...seen.cy) > 0.99 && Math.max(...seen.cy) < 1.41 && Math.max(...seen.cy) > 1.2);
});
test('samples: coins, enemies, doors, points and health', async () => {
  const g = world(box('Player', 0, 1, 0), box('Coin', 0, 0.6, 2.5), box('Foe', 7, 0.6, 0), box('Door', 0, 1, -5, { solid: true }), box('Hud', 0, 9, 0)); use(g, g.objects[1], 'FirstPerson'); use(g, g.objects[2], 'PickUp'); use(g, g.objects[3], 'Chase'); use(g, g.objects[4], 'SlidingDoor'); use(g, g.objects[5], 'ScoreAndTime', 'HealthBar');
  const p = await play(g), shut = p.at('Door').y; assert.equal(shut, 1); await p.hold('w', () => +p.V('game.score') === 1, 'the coin'); assert.equal(p.at('Coin').shown, 0); await p.until(() => +p.V('game.health') < 100, 'the enemy hurts'); await p.hold('s', () => p.at('Player').z < -2.6, 'back'); await p.until(() => p.at('Door').y > 2, 'the door opens');
});
