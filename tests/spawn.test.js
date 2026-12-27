import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame, arenaGame } from '../src/engine/templates.js';
import { usesOf } from '../src/engine/spawn.js';
import { PRIMITIVES } from '../src/engine/meshes.js';
import { hull } from '../src/engine/order.js';
import { loadVM } from './helpers.js';

const o = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) });
const scene = (objects, scripts) => { const g = blankGame(); g.settings.bake = { shadows: false }; g.settings.render = { adapt: false, lod: 0 }; g.objects = objects; g.assets.scripts = scripts; return g; };
const start = async g => {
  const vm = await loadVM(exportSb3(g).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; return { vm, V, step: n => { for (let i = 0; i < n; i++) vm.runtime._step(); }, log: () => V.console.value.map(String) };
};

test('spawn: position, direction, a fresh start each time, and 0 when all copies are in use', async () => {
  const g = scene([o('Gun', [1, 2, 3], [1, 1, 1], scr('g.as')), o('Bullet', [50, 0, 0], [0.2, 0.2, 0.4], { copies: 3, ry: 45, ...scr('b.as') })], {
    'g.as': 'var n = 0\non update {\n  n += 1\n  if n < 6 {\n    var b = spawn("Bullet", self.pos + (0, n, 0), n * 10)\n    log("{n}: {b > 0} of {count("Bullet")}")\n  }\n  if n == 8 { spawn($Bullet) }\n}\n',
    'b.as': 'var life = 0\non start { log("born {self.x} {self.y} {self.z} {self.yaw} {life}") }\non update {\n  life += 1\n  if life == 3 {\n    log("gone {self.y}")\n    self.destroy()\n  }\n}\n' });
  const r = await start(g); r.step(12);
  assert.deepEqual(r.log(), ['1: true of 1', 'born 1 3 3 10 0', '2: true of 2', 'born 1 4 3 20 0', '3: true of 3', 'born 1 5 3 30 0', '4: false of 3', 'gone 3', '5: true of 3', 'gone 4', 'born 1 7 3 50 0', 'gone 5', 'gone 7', 'born 50 0 0 45 0', 'gone 0']);
});
test('spawn: scripts, messages, all() and touch ignore what is not in the game; restart() puts everything back', async () => {
  const g = scene([o('Game', [0, 0, 0], [1, 1, 1], scr('g.as')), o('Foe', [0, 0, 9], [1, 1, 1], { tag: 'Foe', copies: 4, atStart: true, ...scr('f.as') }), o('Shot', [0, 0, 20], [1, 1, 1], { copies: 2, ...scr('s.as') })], {
    'g.as': 'var n = 0\non start { log("start") }\non update {\n  n += 1\n  if n == 2 { spawn("Foe", (0, 0, 30)) }\n  if n == 3 {\n    send "hi"\n    for f in all("Foe") { log("foe {f.z}") }\n    spawn("Shot", (0, 0, 30))\n  }\n  if n == 6 {\n    log("left {count("Foe")}")\n    restart()\n  }\n}\n',
    'f.as': 'on start { log("foe at {self.z}") }\non message "hi" { log("hi {self.z}") }\n', 's.as': 'on touch "Foe" {\n  log("hit {other.z}")\n  other.destroy()\n  self.destroy()\n}\n' });
  const r = await start(g); r.step(6); const want = ['start', 'foe at 9', 'foe at 30', 'hi 9', 'hi 30', 'foe 9', 'foe 30', 'hit 30', 'left 1']; assert.deepEqual(r.log(), want);
  r.step(6); assert.deepEqual(r.log(), want, 'the same again'); assert.equal(r.V.oLive.value.map(Number).filter(Boolean).length, 2);
});
test('spawn: the copies share the pictures, and an object that is not in the game draws nothing', async () => {
  const g = scene([o('Game', [0, 0, 0], [1, 1, 1], { mesh: 'empty', ...scr('g.as') }), o('Ball', [0, 0, 30], [1, 1, 1], { mesh: 'sphere', copies: 12 })], { 'g.as': 'var n = 0\non update {\n  n += 1\n  if n > 5 and n < 9 { spawn("Ball", (n - 7, 3, 20)) }\n}\n' });
  g.settings.render = { adapt: false }; g.settings.camera = { x: 0, y: 3, z: 0, yaw: 0, pitch: 0, fov: 75, far: 60 }; const s = buildGame(g).stats; assert.equal(s.copies, 11); assert.equal(s.objects, 2); assert.ok(s.stamps <= 48, `${s.stamps} pictures`);
  const r = await start(g); r.step(4); assert.equal(+r.V.nq.value, 0); r.step(8); assert.ok(+r.V.nq.value >= 3);
});
test('spawn: clear errors', () => {
  const bad = src => () => buildGame(scene([o('A', [0, 0, 0], [1, 1, 1], scr('a.as')), o('Lamp', [0, 3, 0], [1, 1, 1], { mesh: 'empty', light: { type: 'point' } })], { 'a.as': `on start { ${src} }` }));
  assert.throws(bad('spawn("Nope")'), /no object called "Nope"/); assert.throws(bad('spawn("Lamp")'), /Lamps/); assert.throws(bad('spawn("A", 3)'), /needs a name/); assert.throws(bad('var n = "A"; spawn(n)'), /directly in quotes/);
  assert.deepEqual(usesOf('// spawn("X")\non start { spawn("A"); spawn($B); self.destroy() }'), { names: ['A', 'B'], destroys: 'self' }); assert.equal(usesOf('on touch "A" { self.destroy(); other.destroy() }').destroys, 'any');
});

/** Something 0.8 wide and 1.6 tall walks; returns where its feet are, frame by frame. */
const walk = async (objects, from, move, frames) => {
  const g = scene([o('Floor', [0, -0.5, 0], [60, 1, 60], { solid: true }), ...objects, o('Man', [from[0], from[1] + 0.8, from[2]], [0.8, 1.6, 0.8], { mobility: 'movable', ...scr('m.as') })], { 'm.as': `var fall = 0\nvar n = 0\non update {\n  n += 1\n  if self.grounded { fall = -0.03 } else { fall -= 0.03 }\n  self.slide(${move[0]}, fall, ${move[1]})\n  log("{self.x} {self.y - 0.8} {self.z} {self.grounded}")\n}\n` });
  const r = await start(g); r.step(frames); return r.log().map(l => { const [x, y, z, on] = l.split(' '); return { x: +x, y: +y, z: +z, on: on === 'true' || on === '1' }; });
};
const solid = { solid: true }, ramp = (pos, size, extra = {}) => o('Ramp', pos, size, { mesh: 'wedge', ...solid, ...extra }); // goes up towards +z
test('ramps: up to a platform and down again, always on the ground', async () => {
  // 2 up in 4 long, then flat, then down the same way
  const p = await walk([ramp([0, 1, 0], [3, 2, 4]), o('Top', [0, 1, 4], [3, 2, 4], solid), ramp([0, 1, 8], [3, 2, 4], { ry: 180 })], [0, 0, -4], [0, 0.2], 90);
  assert.ok(Math.max(...p.map(q => q.y)) > 1.99 && Math.max(...p.map(q => q.y)) < 2.01, 'reaches the top'); assert.ok(p.at(-1).z > 12 && Math.abs(p.at(-1).y) < 0.01, JSON.stringify(p.at(-1)));
  assert.ok(p.slice(2).every(q => q.on), 'never in the air');
  for (const q of p) if (q.z > -2.3 && q.z < 1.5) assert.ok(Math.abs(q.y - Math.max(0, (q.z + 0.4 + 2) / 2)) < 0.02, `on the surface at ${q.z}: ${q.y}`);
});
test('ramps: too steep is a wall, the back and the sides too, and it slides down from above', async () => {
  const steep = await walk([ramp([0, 1.5, 0], [3, 3, 2])], [0, 0, -4], [0, 0.2], 40); assert.ok(steep.at(-1).z < -1.35 && steep.at(-1).z > -1.45 && steep.at(-1).y < 0.01, JSON.stringify(steep.at(-1)));
  const back = await walk([ramp([0, 1, 0], [3, 2, 4])], [0, 0, 5], [0, -0.23], 40); assert.ok(Math.abs(back.at(-1).z - 2.4) < 0.01, JSON.stringify(back.at(-1)));
  const side = await walk([ramp([0, 1, 0], [3, 2, 4])], [4, 0, 1], [-0.23, 0], 40); assert.ok(Math.abs(side.at(-1).x - 1.9) < 0.01, JSON.stringify(side.at(-1)));
  const drop = await walk([ramp([0, 1.5, 0], [3, 3, 2])], [0, 4, 0.3], [0, 0], 60); assert.ok(drop.at(-1).y < 0.01 && drop.at(-1).z < -1.3, JSON.stringify(drop.at(-1)));
});
test('ramps: standing still on one does not slide', async () => { const p = await walk([ramp([0, 1, 0], [3, 2, 4])], [0, 3, 0], [0, 0], 40); assert.ok(Math.abs(p.at(-1).y - 1.2) < 0.01 && Math.abs(p.at(-1).z) < 1e-6 && p.at(-1).on, JSON.stringify(p.at(-1))); });
test('ramps: a tilted box and a turned wall have their real shape', async () => {
  const plank = await walk([o('Plank', [0, 0.5, 0], [3, 0.4, 6], { rx: 20, ...solid })], [0, 0, -5], [0, 0.15], 40), top = Math.max(...plank.map(q => q.y)); assert.ok(top > 1.2, `went up to ${top}`);
  const wall = await walk([o('Wall', [0, 1, 0], [10, 2, 0.5], { ry: 45, ...solid })], [3, 0, -1], [0, 0], 5); assert.ok(Math.abs(wall.at(-1).x - 3) < 1e-6 && Math.abs(wall.at(-1).z + 1) < 1e-6, 'beside a turned wall there is room');
  const into = await walk([o('Wall', [0, 1, 0], [10, 2, 0.5], { ry: 45, ...solid })], [3, 0, -1], [-0.1, 0.1], 60), q = into.at(-1); assert.ok(into.every(q => (q.x + q.z) * Math.SQRT1_2 < 9), 'stopped'); assert.ok(q.y < 0.01);
});
test('steps: low ones are climbed, high ones and jumps are not, and a low ceiling stops it', async () => {
  const stairs = h => Array.from({ length: 5 }, (_, i) => o('Step ' + i, [0, h * (i + 1) / 2, i], [3, h * (i + 1), 1], solid));
  const low = await walk(stairs(0.25), [0, 0, -3], [0, 0.15], 45); assert.ok(Math.abs(Math.max(...low.map(q => q.y)) - 1.25) < 0.01); assert.ok(low.slice(2, 32).every(q => q.on));
  const high = await walk(stairs(0.5), [0, 0, -3], [0, 0.15], 40); assert.ok(high.at(-1).y < 0.01 && high.at(-1).z < -0.85, JSON.stringify(high.at(-1)));
  const roof = await walk([...stairs(0.25), o('Roof', [0, 2.6, 2], [3, 1, 8], solid)], [0, 0, -3], [0, 0.15], 40); assert.ok(roof.at(-1).y < 0.51 && roof.at(-1).z < 2, JSON.stringify(roof.at(-1)));
});
test('ramps: never inside, from any side, while walking around at random', async () => {
  const objs = [ramp([0, 1, 0], [3, 2, 4]), ramp([6, 1, 2], [3, 2, 4], { ry: 90 }), ramp([-6, 0.8, -3], [4, 1.6, 4], { ry: 30 }), o('Box', [0, 1, 4], [3, 2, 4], solid), o('Plank', [6, 0.6, -6], [3, 0.4, 6], { rx: 18, ry: 65, ...solid }), o('Turned', [-5, 1, 5], [5, 2, 1], { ry: 40, ...solid })];
  const g = scene([o('Floor', [0, -0.5, 0], [60, 1, 60], solid), ...objs, ...[0, 1, 2, 3].map(i => o('Man' + i, [i * 3 - 9, 4, -9 + i], [0.8, 1.6, 0.8], { mobility: 'movable', scripts: [{ asset: 'm.as', props: { seed: i * 57 } }] }))], { 'm.as': 'prop seed = 0\nvar a = 0\nvar fall = 0\nvar n = 0\non update {\n  n += 1\n  if n % 23 == 1 { a = atan2(-self.x, -self.z) + sin(n * 47 + seed) * 100 }\n  if self.grounded { fall = -0.03 } else { fall -= 0.03 }\n  if self.grounded and n % 61 == 0 { fall = 0.35 }\n  self.slide(sin(a) * 0.23, fall, cos(a) * 0.23)\n  log("{self.x} {self.y} {self.z}")\n}\n' });
  const p = buildGame(g), L = Object.fromEntries(Object.values(p.json.targets.at(-1).lists).map(l => [l[0], l[1]])); assert.ok(L.sN.filter(Boolean).length === 5, String(L.sN));
  const r = await start(g); let deep = 0, up = 0; r.step(400); const log = r.log().map(l => l.split(' ').map(Number)); assert.ok(log.length >= 1500);
  for (const [x, y, z] of log) {
    if (y > 1.3) up++; assert.ok(y > 0.79 && Math.abs(x) < 29 && Math.abs(z) < 29, `${x} ${y} ${z}`);
    for (let i = 1; i <= objs.length; i++) { // distance inside, along the shortest way out
      let room = Math.min(...[['X', x, 0.4], ['Y', y, 0.8], ['Z', z, 0.4]].map(([k, c, h]) => h + L['h' + k][i] * L['iS' + k][i] - Math.abs(c - L['i' + k][i] - L['c' + k][i] * L['iS' + k][i])));
      for (let k = L.sP[i]; k < L.sP[i] + L.sN[i]; k++) room = Math.min(room, L.qD[k] + Math.abs(L.qX[k]) * 0.4 + Math.abs(L.qY[k]) * 0.8 + Math.abs(L.qZ[k]) * 0.4 - L.qX[k] * x - L.qY[k] * y - L.qZ[k] * z);
      deep = Math.max(deep, room);
    }
  }
  console.log({ deep, up }); assert.ok(up > 100, 'they climb'); assert.ok(deep < 0.02, `${deep} inside`);
});
test('shapes: every face of the solid ones looks outwards', () => { for (const [k, p] of Object.entries(PRIMITIVES)) if (k !== 'plane') { const m = p.make(); assert.ok(hull(m.verts, m.faces, 1e-6), k); } });
test('the arena example: up the ramp onto the deck, and shots hit the enemies', async () => {
  const Real = Date, random = Math.random; let t = Real.now(), seed = 3; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647; try {
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
    let { vm, V } = await start(arenaGame()); const key = (key, isDown) => vm.postIOData('keyboard', { key, isDown }), run = n => { for (let i = 0; i < n; i++) { t += 33; vm.runtime._step(); } };
    key('w', true); run(75); assert.ok(Math.abs(+V.oY.value[0] - 2.7) < 0.02 && +V.oZ.value[0] > 3, 'on the deck'); key('w', false);
    ({ vm, V } = await start(arenaGame())); key('f', true); // on the ground, where they come
    for (let i = 0; i < 20 && !+V['game.score'].value; i++) { key('d', true); run(12); key('d', false); run(12); } assert.ok(+V['game.score'].value > 0, 'a hit');
  } finally { globalThis.Date = Real; Math.random = random; }
});
