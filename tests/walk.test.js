// walkTo(): enemies find the way around walls, over ramps, through doors and portals, in both kinds of project.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame } from '../src/engine/game.js';
import { packSb3 } from '../src/compiler/sb3.js';
import { blankGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const room = (name, x, z, w, d, o = {}) => ({ name, points: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], ...o });
const thing = (name, x, z, code, o = {}) => ({ name, picture: 'barrel', x, y: 0, z, ry: 0, sx: 0.7, sy: 1.6, scripts: code ? [{ asset: name, props: {} }] : [], code, ...o });
const box = (name, p, s, code, o = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: s[0], sy: s[1], sz: s[2], color: '#ffffff', mobility: code ? 'movable' : 'static', solid: !code, visible: true, layer: 1, scripts: code ? [{ asset: name, props: {} }] : [], code, ...o });
const scripts = objects => Object.fromEntries(objects.filter(o => o.code).map(o => [o.name, o.code]));
const sector = (map, objects) => ({ type: 'sector', name: 'T', map, objects, settings: { camera: { x: map.rooms[0].points[0][0] + 1, y: 1.6, z: map.rooms[0].points[0][1] + 1, yaw: 0, pitch: 0, fov: 80 }, render: { adapt: false } }, assets: { scripts: scripts(objects) } });
const polygon = objects => { const g = blankGame(); g.settings.bake = { shadows: false }; g.settings.render = { adapt: false }; g.objects = objects; g.assets.scripts = scripts(objects); return g; };
/** Plays a while with a steady clock → the way of the first object that has a script, and what `done` says. */
async function walk(scene, seconds) {
  const vm = await loadVM(packSb3(buildGame(scene, { quick: true }))), rt = vm.runtime, T = rt.targets.findLast(t => !t.isStage && t.isOriginal), V = n => Object.values(T.variables).find(v => v.name === n)?.value; let t = 0, blocks = 0;
  rt._primitives.sensing_dayssince2000 = () => 9000 + t / 86400; const clear = rt._primitives.pen_clear; rt._primitives.pen_clear = function (...a) { rt.requestRedraw(); return clear.apply(this, a); }; for (const q of rt.targets) q.blocks.resetCache(); vm.greenFlag();
  const i = scene.objects.findIndex(o => o.code), way = []; for (let k = 0; k < seconds * 30; k++) { t += 1 / 30; rt._step(); way.push(['oX', 'oY', 'oZ'].map(n => +V(n)[i])); }
  return { way, end: way.at(-1), done: +V(scene.objects[i].name + '.done'), blocks };
}
const go = (to, speed = 4) => `var done = 0\non update { if self.walkTo(${to}, ${speed}) { done = 1 } }`, close = (p, q, d = 1.05) => Math.hypot(p[0] - q[0], p[2] - q[1]) <= d;

test('Sector 3D: out of a dead end, around the wall', async () => {
  const map = { rooms: [room('A', 0, 0, 12, 10), room('Wall', 3, 5, 6, 0.4, { floor: 3 }), room('Left', 3, 2, 0.4, 3, { floor: 3 }), room('Right', 8.6, 2, 0.4, 3, { floor: 3 })] };
  const r = await walk(sector(map, [thing('Man', 6, 3.5, go('$Goal')), thing('Goal', 6, 8)]), 6); assert.equal(r.done, 1, r.end.join()); assert.ok(close(r.end, [6, 8]), r.end.join());
});
test('Sector 3D: up the stairs, not up a block that is too high, and through an open portal', async () => {
  const map = { rooms: [room('A', 0, 0, 10, 10), room('High', 5, 5, 5, 5, { floor: 1.2 }), room('S1', 3.2, 6, 0.9, 1.5, { floor: 0.4 }), room('S2', 4.1, 6, 0.9, 1.5, { floor: 0.8 }), room('B', 30, 0, 6, 6)], portals: [{ name: 'a', room: 'A', wall: 1, to: 'b', open: true }, { name: 'b', room: 'B', wall: 3, to: 'a', open: true }] };
  const up = await walk(sector({ rooms: map.rooms.slice(0, 4) }, [thing('Man', 8, 3, go('$Goal')), thing('Goal', 8, 8, null, { y: 1.2 })]), 7); assert.equal(up.done, 1, up.end.join()); assert.ok(Math.abs(up.end[1] - 1.2) < 0.01);
  map.rooms[0] = room('A', 0, 0, 10, 6); map.rooms.splice(1, 3);
  const far = await walk(sector(map, [thing('Man', 2, 3, go('$Goal')), thing('Goal', 34, 3)]), 6); assert.equal(far.done, 1, far.end.join()); assert.ok(close(far.end, [34, 3]), far.end.join());
});
test('Sector 3D: waits at a door that is closed, and goes on when it opens; no way: it stays', async () => {
  const map = { rooms: [room('A', 0, 0, 6, 4), room('Door', 2, 4, 1.6, 0.5, { ceiling: 0 }), room('B', 0, 4.5, 6, 4)] };
  const r = await walk(sector(map, [thing('Man', 5, 1, 'var t = 0\n' + go('$Goal').replace('on update {', 'on update { t += dt\n if t > 3 { room("Door").ceiling = min(3, room("Door").ceiling + dt * 4) }\n')), thing('Goal', 5, 7.5)]), 7);
  assert.ok(r.way[85][2] < 4, 'behind the door ' + r.way[85]); assert.equal(r.done, 1, r.end.join());
  const no = await walk(sector({ rooms: [map.rooms[0], room('Far', 10, 0, 4, 4)] }, [thing('Man', 5, 1, go('$Goal')), thing('Goal', 12, 2)]), 2); assert.equal(no.done, 0); assert.ok(close(no.end, [5, 1], 0.01), no.end.join());
});
test('Polygon 3D: around a wall, up a ramp and off a platform', async () => {
  const ground = box('Ground', [0, -0.5, 0], [24, 1, 24]), man = to => box('Man', [0, 0.8, -3], [0.8, 1.6, 0.8], go(to));
  const a = await walk(polygon([ground, box('Wall', [0, 1.5, 0], [10, 3, 0.5]), box('L', [-5, 1.5, -3], [0.5, 3, 6]), box('R', [5, 1.5, -3], [0.5, 3, 6]), man('(0, 0, 4)')]), 11); assert.equal(a.done, 1, a.end.join()); assert.ok(close(a.end, [0, 4]), a.end.join());
  const ramp = { mesh: 'wedge' }, b = await walk(polygon([ground, box('Top', [6, 1, 6], [6, 2, 6]), box('Ramp', [6, 1, 1], [3, 2, 4], null, ramp), man('(6, 2, 7)')]), 8); assert.ok(b.done === 1 && b.end[1] > 2, `${b.done} ${b.end}`);
  const down = await walk(polygon([ground, box('Top', [6, 1, 6], [6, 2, 6]), box('Man', [6, 2.8, 6], [0.8, 1.6, 0.8], go('(-6, 0, 6)'))]), 6); assert.equal(down.done, 1, down.end.join()); assert.ok(down.end[1] < 0.9);
});
test('Movement > Follows an object > Finds its way, without scripts; and what walkTo() says when it is written wrong', async () => {
  const g = polygon([box('Ground', [0, -0.5, 0], [20, 1, 20]), box('Wall', [0, 1.5, 0], [8, 3, 0.5]), box('Goal', [0, 0.8, 4], [0.8, 1.6, 0.8], null, { mobility: 'movable', solid: false }), box('Man', [0, 0.8, -4], [0.8, 1.6, 0.8], null, { mobility: 'movable', solid: false, motion: { type: 'follow', way: true, target: 'Goal', speed: 4, distance: 1.5 } })]);
  const p = buildGame(g, { quick: true }); assert.ok(p.walks[0].regions.length > 2);
  const vm = await loadVM(packSb3(p)), rt = vm.runtime, V = n => { for (const T of rt.targets) for (const v of Object.values(T.variables)) if (v.name === n) return v.value; }; let t = 0; rt._primitives.sensing_dayssince2000 = () => 9000 + t / 86400; const clear = rt._primitives.pen_clear; rt._primitives.pen_clear = function (...a) { rt.requestRedraw(); return clear.apply(this, a); }; for (const q of rt.targets) q.blocks.resetCache(); vm.greenFlag();
  for (let k = 0; k < 150; k++) { t += 1 / 30; rt._step(); } assert.ok(close([V('oX')[3], 0, V('oZ')[3]], [0, 4], 1.6), [V('oX')[3], V('oZ')[3]].join());
  assert.throws(() => buildGame(polygon([box('Ground', [0, -0.5, 0], [20, 1, 20]), box('Man', [0, 1, 0], [1, 1, 1], 'on update { self.walkTo((1, 0, 2)) }')])), /walkTo\(\) needs/);
  assert.equal(buildGame(polygon([box('Ground', [0, -0.5, 0], [20, 1, 20])]), { quick: true }).walks[0], null);
});
