// Games made of rooms: the map, what is seen, collisions, doors, portals and buttons, run in the real Scratch VM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCells } from '../src/sector/map.js';
import { buildGame } from '../src/engine/game.js';
import { packSb3 } from '../src/compiler/sb3.js';
import { loadVM } from './helpers.js';

// walls: 0 south, 1 east, 2 north, 3 west
const room = (name, x, z, w, d, o = {}) => ({ name, points: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], ...o });
const thing = (name, x, z, o = {}) => ({ name, picture: 'barrel', x, y: 0, z, ry: 0, sx: 0.6, sy: 1.7, scripts: [], ...o });
const game = (map, objects, camera = {}) => {
  const scripts = {}; objects = objects.map(o => o.code ? (scripts[o.name] = o.code, { ...o, scripts: [{ asset: o.name, props: {} }] }) : o);
  return { type: 'sector', name: 'T', map, objects, settings: { camera: { x: 1, y: 1.6, z: 1, yaw: 0, pitch: 0, fov: 80, ...camera }, render: { adapt: false } }, assets: { scripts } };
};
async function play(scene, frames, clock) { // clock: { s } → the seconds of the game, instead of the real ones
  const vm = await loadVM(packSb3(buildGame(scene))), rt = vm.runtime, clear = rt._primitives.pen_clear; let n = 0;
  rt._primitives.pen_clear = function (...a) { n++; rt.requestRedraw(); return clear.apply(this, a); }; if (clock) rt._primitives.sensing_dayssince2000 = () => 9000 + clock.s / 86400;
  for (const t of rt.targets) t.blocks.resetCache(); vm.greenFlag();
  const run = k => { const end = n + k; for (let i = 0; n < end && i < k * 3 + 10; i++) rt._step(); };
  const V = name => Object.values(rt.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === name)?.value, N = name => Number(V(name));
  run(frames); return { V, N, run, pos: i => [V('oX')[i - 1], V('oY')[i - 1], V('oZ')[i - 1]].map(Number), rt };
}
const near = (a, b, e = 0.02) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${a.map(v => v.toFixed(3))} is not ${b}`));

test('rooms are cut into convex cells that cover exactly the same ground', () => {
  const rooms = [room('A', 0, 0, 10, 10), room('B', 4, 4, 2, 2), room('C', 8, 8, 6, 6), { name: 'D', points: [[20, 0], [26, 0], [26, 6], [23, 2], [20, 6]] }], { cells, find } = buildCells(rooms);
  const area = p => Math.abs(p.reduce((s, [x, z], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * z; }, 0) / 2), sum = [0, 0, 0, 0]; for (const c of cells) sum[c.room] += area(c.points);
  sum.forEach((v, i) => assert.ok(Math.abs(v - [92, 4, 36, 24][i]) < 1e-6, 'room ' + i + ': ' + v));
  for (const c of cells) { const n = c.points.length; c.points.forEach((p, i) => { const q = c.points[(i + 1) % n], r = c.points[(i + 2) % n]; assert.ok((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) < 1e-9, 'convex'); }); }
  assert.equal(cells[find(5, 5) - 1].room, 1); assert.equal(cells[find(1, 9) - 1].room, 0); assert.ok(find(15, 1) === 0 || Object.is(find(15, 1), -0));
});
test('walls stop, steps are climbed, high steps and low ceilings are not passed', async () => {
  const map = { rooms: [room('Low', 0, 0, 4, 20), room('Step', 0, 5, 4, 3, { floor: 0.4 }), room('High', 0, 10, 4, 3, { floor: 0.9 }), room('Hole', 0, 13, 4, 7), room('Side', 4, 0, 6, 3, { ceiling: 1.2 })] };
  const fall = 'var v = 0\non update { v -= 12 * dt\n if self.slide(DX, v * dt, DZ) and self.grounded { v = 0 } }', go = (dx, dz) => fall.replace('DX', dx).replace('DZ', dz);
  const g = await play(game(map, [thing('North', 1, 1, { code: go(0, 0.1) }), thing('East', 2, 1.5, { code: go(0.1, 0) }), thing('Down', 2, 11.5, { y: 0.9, code: go(0, 0.1) }), thing('Fast', 3, 2, { code: go(-3, -7) })]), 50);
  near(g.pos(1).slice(1), [0.4, 6.0], 0.15); g.run(80);
  near(g.pos(1), [1, 0, 9.7]); near(g.pos(2), [3.7, 0, 1.5]); near(g.pos(3), [2, 0, 19.7]); near(g.pos(4), [0.3, 0, 0.3]);
});
test('a door closed by a script stops, then lets pass', async () => {
  const map = { rooms: [room('A', 0, 0, 4, 4), room('Door', 1, 4, 2, 0.5, { ceiling: 0 }), room('B', 0, 4.5, 4, 4)] };
  const g = await play(game(map, [thing('Man', 2, 2, { code: 'var n = 0\non update { n += 1\n self.slide(0, 0, 0.1)\n if n > 60 { room("Door").ceiling = min(3, room("Door").ceiling + 0.1) } }' })]), 55);
  near(g.pos(1), [2, 0, 3.7]); g.run(90); near(g.pos(1), [2, 0, 8.2]);
});
test('sees(): walls hide, openings do not', async () => {
  const map = { rooms: [room('A', 0, 0, 10, 4), room('Wall', 4, 1, 1, 3, { floor: 3 })] };
  const g = await play(game(map, [thing('Eye', 1, 3, { code: 'var a = 0\nvar b = 0\non update { a = self.sees($Hidden) ? 1 : 2\n b = self.sees($Open) ? 1 : 2 }' }), thing('Hidden', 9, 3), thing('Open', 9, 0.2, { x: 6 })]), 5);
  assert.equal(g.N('Eye.a'), 2); assert.equal(g.N('Eye.b'), 2);
  const h = await play(game({ rooms: [map.rooms[0]] }, [thing('Eye', 1, 3, { code: 'var a = 0\non update { a = self.sees($Hidden) ? 1 : 2 }' }), thing('Hidden', 9, 3)]), 5); assert.equal(h.N('Eye.a'), 1);
});
const twins = { rooms: [room('A', 0, 0, 4, 4), room('B', 20, 10, 4, 4, { floor: 2, ceiling: 5 })], portals: [{ name: 'a', room: 'A', wall: 2, to: 'b' }, { name: 'b', room: 'B', wall: 1, to: 'a' }] };
test('a portal takes things to the other side, turned, and keeps their way', async () => {
  // out of A going north, into B through its east wall: from there it goes west
  const g = await play(game(twins, [thing('Man', 1, 2, { ry: 0, code: 'var n = 0\non update { n += 1\n if n <= 40 { self.slide(0.1 * sin(self.yaw), 0, 0.1 * cos(self.yaw)) } }' })]), 45);
  // 1 from the left end of the wall seen from inside A → 1 from the right end of the wall of B as seen from inside
  near(g.pos(1), [22, 2, 11]); assert.ok(Math.abs(((g.V('oRY')[0] % 360) + 360) % 360 - 270) < 0.01, 'turned to the west: ' + g.V('oRY')[0]);
});
test('through a portal the camera sees the other room from the right place', async () => {
  const g = await play(game(twins, [thing('Near', 21, 12, { y: 2 })], { x: 2, z: 3 }), 3);
  assert.equal(g.N('nv'), 2); near([g.V('wX')[1], g.V('wY')[1], g.V('wZ')[1]].map(Number), [25, 3.6, 12]);
  assert.equal(g.N('nt'), 1, 'the thing in the other room is drawn');
});
test('a closed portal is a wall, a script can open it and send it elsewhere', async () => {
  const map = { ...twins, rooms: [...twins.rooms, room('C', 40, 0, 4, 4)], portals: [{ ...twins.portals[0], open: false }, twins.portals[1], { name: 'c', room: 'C', wall: 0 }] };
  const g = await play(game(map, [thing('Man', 2, 2, { code: 'var n = 0\non update { n += 1\n self.slide(0, 0, 0.05)\n if n == 40 { portal("a").to = portal("c")\n portal("a").open = true } }' })], { x: 2, z: 1 }), 39);
  near(g.pos(1), [2, 0, 3.7]); assert.equal(g.N('nv'), 1); g.run(30); assert.ok(g.pos(1)[0] > 40 && g.pos(1)[2] < 2, 'in C: ' + g.pos(1) + ' ' + ['pOpen', 'pTo', 'pHalf', 'pSec', 'nv'].map(k => k + ' ' + g.V(k)));
});
test('portals that show each other stop at a limit', async () => {
  const map = { rooms: [room('A', 0, 0, 4, 10)], portals: [{ name: 'n', room: 'A', wall: 2, to: 's' }, { name: 's', room: 'A', wall: 0, to: 'n' }] };
  const g = await play(game(map, [thing('Man', 2, 5)], { x: 2, z: 2 }), 3); assert.equal(g.N('nv'), 6); assert.equal(g.N('nt'), 6, 'the thing is seen once in each view');
});
test('a button in front of someone who uses it runs its script once', async () => {
  const map = { rooms: [room('A', 0, 0, 4, 4)] }, button = (name, x, z, ry) => thing(name, x, z, { picture: 'button', y: 1, ry, sx: 0.4, sy: 0.4, code: 'var n = 0\non press { n += 1 }' });
  const g = await play(game(map, [thing('Man', 2, 3, { code: 'var t = 0\non update { t += 1\n if t == 3 or t == 9 { self.use() } }' }), button('Front', 2, 3.98, 180), button('Back', 2, 0.02, 0), button('Far', 0.02, 3, 90)]), 6);
  assert.equal(g.N('Front.n'), 1); assert.equal(Number(g.V('oOn')[1]), 1); g.run(8); assert.equal(g.N('Front.n'), 2); assert.equal(Number(g.V('oOn')[1]), 0); assert.equal(g.N('Back.n'), 0); assert.equal(g.N('Far.n'), 0);
});
test('mistakes in the map are explained', () => {
  const bad = (map, objects = []) => { try { buildGame(game(map, objects)); } catch (e) { return e.message; } return 'no error'; };
  assert.match(bad({ rooms: [] }), /no rooms/);
  assert.match(bad({ ...twins, portals: [{ name: 'a', room: 'A', wall: 2, to: 'zz' }] }), /does not exist/);
  assert.match(bad({ rooms: [twins.rooms[0], room('B', 20, 0, 3, 3)], portals: twins.portals }), /same width/);
  assert.match(bad({ rooms: [twins.rooms[0]] }, [thing('X', 1, 1, { picture: 'nope' })]), /picture "nope"/);
  assert.match(bad({ rooms: [twins.rooms[0]] }, [thing('X', 1, 1, { code: 'on update { room("Z").floor = 1 }' })]), /no room called "Z"/);
});
test('The Vault can be finished: door, lift, endless corridor, garden, key, treasure', async () => {
  const { vaultGame } = await import('../src/sector/levels.js'); const scene = vaultGame(); scene.objects = scene.objects.filter(o => o.tag !== 'Enemy').concat(vaultGame().objects.filter(o => o.name === 'Demon 1'));
  const clock = { s: 0 }; // 30 frames for each second of the game, however long they take here
  {
    const g = await play(scene, 3, clock), id = name => scene.objects.findIndex(o => o.name === name) + 1, me = id('Player'), kb = g.rt.ioDevices.keyboard, L = (n, i) => Number(g.V(n)[i - 1]);
    const run = k => { for (let i = 0; i < k; i++) { clock.s += 1 / 30; g.run(1); } }, hold = (keys, k) => { keys.forEach(x => kb.postData({ key: x, isDown: true })); run(k); keys.forEach(x => kb.postData({ key: x, isDown: false })); run(1); };
    const face = yaw => { g.V('oRY')[me - 1] = yaw; }, put = (x, y, z, yaw) => { g.V('oX')[me - 1] = x; g.V('oY')[me - 1] = y; g.V('oZ')[me - 1] = z; face(yaw); run(2); }, room = n => scene.map.rooms.findIndex(r => r.name === n) + 1;
    hold(['w'], 60); assert.ok(g.pos(me)[2] < 7.7, 'the door is closed: ' + g.pos(me)); put(6.3, 0, 7, 0); hold(['e'], 2); run(50); assert.ok(L('sC', room('Door')) > 2.3, 'the button opens the door');
    put(4, 0, 7, 0); hold(['w'], 25); assert.ok(g.pos(me)[2] > 9, 'through the door: ' + g.pos(me));
    g.V('oX')[id('Demon 1') - 1] = 4; g.V('oZ')[id('Demon 1') - 1] = 14; put(4, 0, 10, 0); const lives = 'Demon 1.lives'; hold([' '], 75); assert.equal(L('oLive', id('Demon 1')), 0, 'three shots: ' + g.V(lives));
    put(10.5, 0, 19.2, 0); hold(['e'], 2); run(60); assert.ok(g.pos(me)[1] > 2.5, 'the lift goes up with the player on it: ' + g.pos(me)); face(90); hold(['w'], 25); assert.ok(g.pos(me)[0] > 12.3, 'on the balcony');
    put(-8, 0, 13.5, -90); hold(['w'], 200); assert.ok(g.pos(me)[0] > 40 && g.pos(me)[0] < 50, 'still in the corridor after 29 units: ' + g.pos(me));
    put(45, 0, 1, 180); hold(['e'], 2); run(2); put(42, 0, 1.5, -90); hold(['w'], 50); assert.ok(g.pos(me)[0] > 65, 'in the garden: ' + g.pos(me));
    put(65.5, -0.4, 7.4, 180); hold(['w'], 12); run(4); assert.equal(Number(g.V('game.key')), 1, 'the key');
    put(5.5, 0, 19.4, 0); run(70); hold(['w'], 50); assert.equal(Number(g.V('game.won')), 1, 'the treasure: ' + g.pos(me));
  }
});
test('an imported picture becomes a wall texture with few colors', async () => {
  const { fewColors } = await import('../src/editor/images.js'), px = Array.from({ length: 1024 }, (_, i) => [i % 32 * 8, (i >> 5) * 8, 90]), pixels = fewColors(px);
  assert.equal(pixels.length, 1024); assert.ok(new Set(pixels).size <= 12 && new Set(pixels).size > 6);
  const scene = game({ rooms: [room('A', 0, 0, 4, 4, { wall: 'mine' })] }, [thing('X', 2, 3)]); scene.assets.textures = { mine: { size: 2, pixels } };
  const g = await play(scene, 3); assert.equal(g.V('tCols').length, 56); assert.ok(g.V('tEnd').every(v => Number(v) > 0 && Number(v) <= 1));
});
test('walls and things that move: the pictures follow the time', async () => {
  const flat = c => Array.from({ length: 1024 }, (_, i) => i % 32 < 6 ? '#ffffff' : c), frames = [flat('#ff0000'), flat('#00ff00'), flat('#0000ff')], scene = game({ rooms: [room('A', 0, 0, 4, 4, { wall: 'mine' })] }, [thing('T', 2, 3, { picture: 'torch' })]); scene.assets.textures = { mine: { size: 2, pixels: frames[0], frames, fps: 3 } };
  const clock = { s: 0 }, g = await play(scene, 2, clock), T = g.rt.targets.findLast(t => !t.isStage && t.isOriginal), P = g.rt._primitives, stamp = P.pen_stamp, names = new Set(); P.pen_stamp = function (a, u) { names.add(u.target.getCurrentCostume().name); return stamp.call(this, a, u); }; for (const t of g.rt.targets) t.blocks.resetCache();
  assert.deepEqual([...g.V('mFr')].map(Number), [3, 3, 3]); assert.equal(g.V('mSize').length, 3); assert.equal(new Set(g.V('mFlat').map(String)).size, 1, 'far away it keeps one color');
  for (let i = 0; i < 40; i++) { clock.s += 1 / 20; g.run(1); } assert.ok(T); assert.deepEqual([...names].filter(n => n.startsWith('thing torch')).sort(), ['thing torch', 'thing torch 2', 'thing torch 3', 'thing torch 4']);
});
test('a wall texture of one color is a plain wall of that color', async () => {
  const walls = (o, textures) => { const g = game({ rooms: [room('A', 0, 0, 4, 4, o)] }, [thing('X', 2, 3)]); g.assets.textures = textures; return g; }, pixels = Array(1024).fill('#3060a0');
  const a = await play(walls({ wall: 'mine' }, { mine: { size: 2, pixels } }), 3), b = await play(walls({ wall: 'plain', wallColor: '#3060a0' }, {}), 3); assert.equal(a.V('tCols').length, 0); assert.deepEqual(a.V('mFlat'), b.V('mFlat'));
});
test('floors and ceilings with a texture: the picture is where the world is, and a new color takes its place', async () => {
  const map = { rooms: [room('A', 0, 0, 12, 12, { floorTexture: 'checker', ceilingTexture: 'water', wall: 'plain', floorColor: '#ffffff', ceilingColor: '#4080c0', light: 1 })] };
  const g = await play(game(map, [thing('X', 11, 11, { sx: 0.1, sy: 0.1, code: 'on start { wait 1\n room("A").floorColor = "#ff0000" }' })], { x: 6.5, z: 1, pitch: -20 }), 4), P = g.rt._primitives, calls = { colors: new Set(), n: 0 };
  assert.equal(+g.V('sFT')[0] > 0, true); assert.equal(+g.V('sCT')[0] > 0, true);
  const strokes = f => { const out = []; let c = 0, x = 0, y = 0, down = false; const was = {}; for (const [k, h] of Object.entries({ pen_setPenColorToColor: a => { c = +a.COLOR; }, pen_penDown: () => { down = true; }, pen_penUp: () => { down = false; }, motion_gotoxy: a => { if (down && +a.Y === y && y < -100) out.push([x, +a.X, y, c]); x = +a.X; y = +a.Y; } })) { was[k] = P[k]; P[k] = function (a, u) { h(a); return was[k].call(this, a, u); }; } for (const t of g.rt.targets) t.blocks.resetCache(); g.run(f); for (const k in was) P[k] = was[k]; for (const t of g.rt.targets) t.blocks.resetCache(); return out; };
  const l = strokes(1); assert.ok(l.length > 30, l.length + ' strokes'); const F = g.N('F'), hor = g.N('hor'); let right = 0, all = 0;
  // each stroke, brought back on the floor, is on one square of the board: they are one unit wide
  for (const [a, b, y, c] of l) { if (Math.abs(b - a) < 14) continue; const z = 1.6 * F / (hor - y), wz = 1 + z, x = 6.5 + ((a + b) / 2) * z / F, light = ((c >> 8) & 255) > 150; if (Math.abs(wz % 1 - 0.5) > 0.35 || Math.abs(x % 1 - 0.5) > 0.35) continue; all++; right += light === (Math.floor(x) + Math.floor(wz)) % 2 === 0 || 0; }
  assert.ok(all > 10, all + ' strokes to look at'); const share = right / all; assert.ok(share > 0.95 || share < 0.05, 'on the right square: ' + share.toFixed(2)); calls.n = share;
  // the time of the game goes on by a little in each frame, however long one was: so it is frames that are needed, not only a second
  for (let i = 0; i < 100 && +g.V('sFT')[0]; i++) { await new Promise(r => setTimeout(r, 50)); g.run(1); } assert.equal(+g.V('sFT')[0], 0, 'the color took the place of the texture'); assert.ok(+g.V('sCT')[0] > 0);
});
