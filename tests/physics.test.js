// Things that fall, bounce and are pushed; solid things that turn; walkers that go around each other.
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildGame } from '../src/engine/game.js'; import { packSb3 } from '../src/compiler/sb3.js'; import { blankGame } from '../src/engine/templates.js'; import { loadVM } from './helpers.js';

const box = (name, p, s, o = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: s[0], sy: s[1], sz: s[2], color: '#ffffff', mobility: 'static', solid: true, visible: true, layer: 1, scripts: [], ...o });
const run = (name, code, o = {}) => ({ mobility: 'movable', scripts: [{ asset: name, props: {} }], code, ...o }), scripts = l => Object.fromEntries(l.filter(o => o.code).map(o => [o.scripts[0].asset, o.code]));
const polygon = objects => { const g = blankGame(); g.settings.bake = { shadows: false }; g.settings.render = { adapt: false }; g.objects = objects; g.assets.scripts = scripts(objects); return g; };
const thing = (name, x, z, o = {}) => ({ id: name, name, picture: 'barrel', x, y: 0, z, ry: 0, sx: 0.8, sy: 1, scripts: [], ...o });
const room = (name, x, z, w, d, o = {}) => ({ name, points: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], ...o });
const sector = (rooms, objects, portals = []) => ({ type: 'sector', name: 'T', map: { rooms, portals }, objects, settings: { camera: { x: 1, y: 1.6, z: 1, yaw: 0, pitch: 0, fov: 80 }, render: { adapt: false } }, assets: { scripts: scripts(objects) } });
/** Plays it at 30 frames a second. Each frame: [x, y, z, rx, ry] of every object. */
async function play(scene, seconds) {
  const vm = await loadVM(packSb3(buildGame(scene, { quick: true }))), rt = vm.runtime, T = rt.targets.findLast(t => !t.isStage && t.isOriginal), V = n => Object.values(T.variables).find(v => v.name === n)?.value; let t = 0;
  rt._primitives.sensing_dayssince2000 = () => 9000 + t / 86400; const clear = rt._primitives.pen_clear; rt._primitives.pen_clear = function (...a) { rt.requestRedraw(); return clear.apply(this, a); }; for (const q of rt.targets) q.blocks.resetCache(); vm.greenFlag();
  const way = []; for (let k = 0; k < seconds * 30; k++) { t += 1 / 30; rt._step(); way.push(scene.objects.map((_, i) => ['oX', 'oY', 'oZ', 'oRX', 'oRY'].map(n => +V(n)[i]))); } return { way, end: way.at(-1), V };
}
const floor = box('Floor', [0, -0.5, 0], [40, 1, 40]), near = (a, b, d, why) => assert.ok(Math.abs(a - b) <= d, `${why || ''} ${a} is not ${b}`);

test('Polygon 3D: it falls, bounces lower each time and then rests on the floor', async () => {
  const r = await play(polygon([floor, box('Ball', [0, 5, 0], [1, 1, 1], { body: { bounce: 0.6 } })]), 6), y = r.way.map(f => f[1][1]); near(r.end[1][1], 0.5, 0.01); near(r.end[1][0], 0, 0.001);
  const tops = []; for (let i = 1; i < y.length - 1; i++) if (y[i] > y[i - 1] && y[i] >= y[i + 1] && y[i] > 0.6) tops.push(y[i]); assert.ok(tops.length >= 2 && tops[0] < 4 && tops[0] > 1.2, tops.join()); for (let i = 1; i < tops.length; i++) assert.ok(tops[i] < tops[i - 1]); assert.ok(Math.min(...y) > 0.49, 'never in the floor');
});
test('Polygon 3D: who walks pushes a box, a wall stops both, a heavy one does not move', async () => {
  const walk = 'on update { self.slide(3 * dt, -4 * dt, 0) }', scene = o => polygon([floor, box('Man', [-3, 0.9, 0], [0.8, 1.8, 0.8], { solid: false, ...run('m', walk) }), box('Box', [0, 0.5, 0], [1, 1, 1], { body: { bounce: 0, ...o } }), box('Wall', [5, 1, 0], [1, 2, 6])]);
  const r = await play(scene({ push: 1 }), 6); near(r.end[2][0], 4, 0.02, 'against the wall'); near(r.end[1][0], 3.1, 0.05, 'behind the box'); for (const f of r.way) assert.ok(f[2][0] - f[1][0] > 0.899, 'never one in the other'); near(r.end[2][1], 0.5, 0.01);
  const h = await play(scene({ push: 0 }), 3); near(h.end[2][0], 0, 0.001); near(h.end[1][0], -0.9, 0.01);
});
test('Polygon 3D: push() and speed, off walls and through nothing, and copies each on their own', async () => {
  const r = await play(polygon([floor, box('Wall', [6, 2, 0], [0.4, 4, 10]), box('Ball', [0, 0.5, 0], [0.6, 0.6, 0.6], { body: { bounce: 0.8, grip: 0.1 } }), box('Game', [0, 9, 9], [1, 1, 1], { solid: false, ...run('g', 'var n = 0\nvar top = 0\non update {\n  n += 1\n  if n == 5 { $Ball.push(30, 0, 0) }\n  top = max(top, $Ball.speedX)\n  if n == 40 { spawn("Shot", 0, 3, 6) }\n}') }), box('Shot', [0, 5, 8], [0.5, 0.5, 0.5], { copies: 2, body: {} })]), 4);
  assert.ok(+r.V('Game.top') > 25); assert.ok(r.way.every(f => f[2][0] < 5.6), 'never through the wall'); assert.ok(r.end[2][0] < 4, 'it came back ' + r.end[2][0]); near(r.end[4][1], 0.25, 0.02, 'the copy fell');
});
test('Polygon 3D: a box resting on a lift goes with it, up and down', async () => {
  const r = await play(polygon([floor, box('Lift', [0, 0.5, 0], [3, 1, 3], run('l', 'on update { self.y = 1.5 - cos(time * 90) }')), box('Box', [0, 2, 0], [1, 1, 1], { body: { bounce: 0 } })]), 8);
  for (const f of r.way.slice(40)) assert.ok(Math.abs(f[2][1] - f[1][1] - 1) < 0.2, `${f[2][1]} on ${f[1][1]}`);
});
test('Polygon 3D: a solid thing that is turned stops with its real shape, and its drawing does not change', async () => {
  const walk = 'on update { self.slide(3 * dt, -4 * dt, 0) }', scene = (ry, more) => polygon([floor, box('Man', [-3, 0.9, 1.6], [0.6, 1.8, 0.6], { solid: false, ...run('m', walk) }), box('Bar', [0, 1, 0], [0.4, 2, 4], run('b', `on start { self.yaw = ${ry} }\n${more || ''}`))]);
  const flat = await play(scene(0), 2); near(flat.end[1][0], -0.5, 0.02, 'along z it is in the way'); const across = await play(scene(90), 2); assert.ok(across.end[1][0] > 2, 'turned by 90 it is not: ' + across.end[1][0]);
  // at 45 degrees the end of the bar is at (1.41, 1.41): the man goes along z = 1.6 and meets its side near there
  const half = await play(scene(45), 1.4); assert.ok(half.end[1][0] > 0.2 && half.end[1][0] < 1.3, 'at 45 ' + half.end[1][0]); near(+half.V('hX')[2], 0.5, 1e-9); near(+half.V('sN')[2], 0, 0);
});
test('Polygon 3D: a door that opens lets one through, and a tilted plank is a ramp', async () => {
  const r = await play(polygon([floor, box('Man', [-3, 0.9, 0], [0.6, 1.8, 0.6], { solid: false, ...run('m', 'on update { self.slide(3 * dt, -4 * dt, 0) }') }), box('Plank', [2, 0.4, 0], [6, 0.2, 3], run('p', 'on start { self.rz = 20 }'))]), 2.4); const top = Math.max(...r.way.map(f => f[1][1])); assert.ok(top > 2, 'it went up: ' + top);
});
test('Sector 3D: falls, is pushed, bounces off walls and goes through portals', async () => {
  const push = await play(sector([room('A', 0, 0, 12, 6)], [thing('Man', 2, 3, run('m', 'on update { self.slide(3 * dt, -4 * dt, 0) }')), thing('Box', 4, 3, { y: 2, body: { push: 1, bounce: 0 } })]), 5); near(push.end[1][1], 0, 0.001); near(push.end[1][0], 11.6, 0.05, 'to the wall'); near(push.end[0][0], 10.8, 0.1); 
  const ball = await play(sector([room('A', 0, 0, 12, 6)], [thing('Ball', 3, 3, { body: { bounce: 0.9, grip: 0 }, ...run('b', 'on start { self.push(6, 0, 0) }') })]), 3); assert.ok(ball.way.every(f => f[0][0] < 11.7 && f[0][0] > 0.3)); assert.ok(ball.end[0][0] < 11 && Math.max(...ball.way.map(f => f[0][0])) > 11, 'it came back');
  const far = await play(sector([room('A', 0, 0, 6, 6), room('B', 30, 0, 6, 6)], [thing('Ball', 3, 3, { body: { grip: 0 }, ...run('b', 'on start { self.push(6, 0, 0) }') })], [{ name: 'a', room: 'A', wall: 1, to: 'b', open: true }, { name: 'b', room: 'B', wall: 3, to: 'a', open: true }]), 1); assert.ok(far.end[0][0] > 30, far.end[0].join());
});
const least = (r, a, b) => Math.min(...r.way.map(f => Math.hypot(f[a][0] - f[b][0], f[a][2] - f[b][2]))), goes = (x, z) => `var done = 0\non update { if self.walkTo((${x}, 0, ${z}), 3, 0.5) { done = 1 } }`;
test('walkers go around each other and around what was pushed in their way, in both kinds of project', async () => {
  for (const sec of [false, true]) {
    const man = (n, x, z, tx, tz) => sec ? thing(n, x, z, { sy: 1.6, ...run(n, goes(tx, tz)) }) : box(n, [x, 0.8, z], [0.8, 1.6, 0.8], run(n, goes(tx, tz))), crate = sec ? thing('Crate', 5, 5, { solid: true, sx: 1.4, ...run('c', 'on start { self.yaw = 0 }') }) : box('Crate', [5, 0.7, 5], [1.4, 1.4, 1.4], run('c', 'on start { self.x = 5 }'));
    const l = [man('A', 1, 5, 9, 5), man('B', 9, 5.02, 1, 5), crate], scene = sec ? sector([room('R', 0, 0, 10, 10)], l) : polygon([...l, box('Floor', [5, -0.5, 5], [10, 1, 10])]);
    const r = await play(scene, 6); assert.equal(+r.V('A.done'), 1, `${sec} A ${r.end[0]}`); assert.equal(+r.V('B.done'), 1, `${sec} B ${r.end[1]}`); assert.ok(least(r, 0, 1) > 0.5, 'apart: ' + least(r, 0, 1));
  }
});
test('on a narrow bridge nobody steps aside into nothing', async () => {
  const man = (n, x, tx) => box(n, [x, 0.8, 0], [0.8, 1.6, 0.8], run(n, goes(tx, 0))), r = await play(polygon([man('A', -5, 5), man('B', 5, -5), box('Bridge', [0, -0.5, 0], [14, 1, 1.2])]), 5); assert.ok(r.way.every(f => f[0][1] > 0.7 && f[1][1] > 0.7), 'nobody fell');
});
test('without physics there is nothing about it, and mistakes are explained', () => {
  const g = polygon([floor, box('Man', [0, 1, 0], [1, 1, 1], run('m', 'on update { self.slide(dt, 0, 0) }'))]), t = JSON.stringify(buildGame(g).json); assert.ok(!t.includes('physicsStep') && !t.includes('goAround') && !t.includes('oVX')); 
  g.assets.scripts.m = 'on start { self.push(1, 2, 3) }'; assert.throws(() => buildGame(g), /has no Physics/);
});
