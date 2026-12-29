import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { character } from '../src/engine/character.js';
import { newMachine, samples, shadesOf } from '../src/engine/components.js';
import { loadVM } from './helpers.js';

const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) });
const scene = (objects, scripts = {}, more = {}) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false }, camera: { x: 0, y: 1, z: -8, yaw: 0, pitch: 0, fov: 75, far: 60 } }; g.world = { render: { adapt: false, lod: 0 } }; g.objects = objects; g.assets.scripts = scripts; return { ...g, ...more }; };
const rooms = (objects, scripts = {}, more = {}) => { const g = blankLevel(), box = (x0, x1) => [[x0, -3], [x1, -3], [x1, 3], [x0, 3]], base = { floor: 0, ceiling: 3, light: 0.9, wall: 'brick' }; g.map = { rooms: [{ ...base, id: 'a', name: 'A', sky: true, points: box(0, 10) }, { ...base, id: 'b', name: 'B', points: box(10, 20) }], portals: [], ...more.map }; g.world = { render: { adapt: false } }; g.objects = objects; g.settings.camera = { x: 1, y: 1.6, z: 0, yaw: 90, pitch: 0, fov: 80, far: 60 }; g.assets.scripts = scripts; delete more.map; return { ...g, ...more }; };
const thing = (name, x, extra) => ({ id: name, name, tag: '', picture: 'none', x, y: 0, z: 0, ry: 0, sx: 0.8, sy: 1.6, solid: false, visible: true, scripts: [], ...extra });
const start = async g => {
  const p = exportSb3(g, { quick: true }), vm = await loadVM(p.data), P = vm.runtime._primitives, clear = P.pen_clear, r = { clears: 0, sent: [] }; P.pen_clear = function (...a) { r.clears++; vm.runtime.requestRedraw(); return clear.apply(this, a); };
  const down = { value: false }; vm.runtime.ioDevices.mouse.getIsDown = () => down.value; let now = 9000 * 864e5; P.sensing_dayssince2000 = () => now / 864e5; vm.greenFlag();
  const V = {}; for (const t of vm.runtime.targets) if (t.isStage || t.getName() === 'Game') for (const v of Object.values(t.variables)) V[v.name] = v;
  return Object.assign(r, { vm, V, step: (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 30; vm.runtime._step(); } }, log: () => V.console.value.map(String), n: k => Number(V[k].value), at: (k, i) => Number(V[k].value[i]), mouse: (x, y, on) => { vm.runtime.ioDevices.mouse._scratchX = x; vm.runtime.ioDevices.mouse._scratchY = y; vm.runtime.ioDevices.mouse.getScratchX = () => x; vm.runtime.ioDevices.mouse.getScratchY = () => y; down.value = on; }, clones: s => vm.runtime.targets.filter(t => t.getName() === s && !t.isOriginal), key: (k, isDown) => vm.postIOData('keyboard', { key: k, isDown }) });
};
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b}`);

test('movements: path once, looping, back and forth, spin and bob, started by a trigger', async () => {
  const path = (extra) => ({ type: 'path', points: [[0, 0, 4]], speed: 4, start: 'auto', mode: 'once', smooth: false, face: true, ...extra });
  const g = scene([o('Once', [0, 0, 0], { motion: path({ points: [[4, 0, 0]], then: [{ do: 'show', target: 'Lift', on: false }] }) }), o('Loop', [0, 5, 0], { motion: path({ mode: 'loop', points: [[2, 0, 0], [2, 0, 2], [0, 0, 2]] }) }), o('Back', [0, 9, 0], { motion: path({ mode: 'back', points: [[0, 2, 0]], face: false }) }), o('Fan', [0, 12, 0], { motion: { type: 'spin', axis: 'y', speed: 90 } }), o('Lift', [0, 15, 0], { motion: { type: 'bob', axis: 'y', height: 1, seconds: 2 } }), o('Waits', [9, 0, 0], { motion: path({ start: 'wait' }) }),
    o('Hero', [-20, 0, 0], { mobility: 'movable', ...scr('h.as') }), o('Gate', [-10, 0, 0], { mesh: 'empty', sx: 4, sy: 4, sz: 4, trigger: { who: 'Hero', once: true, actions: [{ do: 'motion', target: 'Waits', on: true }, { do: 'message', name: 'in' }], leave: [{ do: 'message', name: 'out' }] } })],
  { 'h.as': 'on update { self.x += 0.5 }\non message "in" { log("in {self.x}") }\non message "out" { log("out {self.x}") }\n' }), r = await start(g);
  r.step(8); near(r.at('oX', 0), 0.9, 0.25); near(r.at('oRY', 0), 90, 0.1); near(r.at('oRY', 3), 21, 5); assert.equal(r.at('oZ', 5), 0); r.step(24); near(r.at('oX', 0), 4, 1e-6); assert.equal(r.at('oVis', 4), 0, 'what comes at the end of the path'); assert.deepEqual(r.log(), ['in -11.5', 'out -8'].map((s, i) => i ? s : s)); assert.ok(r.at('oZ', 5) > 0.5);
  const y = []; for (let i = 0; i < 60; i++) { r.step(); y.push(r.at('oY', 2)); } near(Math.min(...y), 9, 0.2); near(Math.max(...y), 11, 0.2);
  const s = samples({ points: [[4, 0, 0], [4, 0, 4]], mode: 'loop' }); assert.equal(s.x.length, s.count + 1); near(s.x[0], s.x.at(-1), 1e-6); near(s.z[0], s.z.at(-1), 1e-6);
  assert.throws(() => buildGame(scene([o('A', [0, 0, 0], { motion: { type: 'follow' } })])), /who to follow/); assert.throws(() => buildGame(scene([o('A', [0, 0, 0], { trigger: { who: 'Nobody' } })])), /who sets off/);
});
test('colors: one after the other, slowly, and started by an action; rooms too', async () => {
  assert.equal(shadesOf({ list: ['#000000', '#ffffff'], every: 10, smooth: true }).length, 10);
  const g = scene([o('Lamp', [0, 0, 0], { colors: { list: ['#ff0000', '#00ff00'], every: 3 } }), o('Off', [3, 0, 0], { colors: { list: ['#ff0000', '#00ff00'], every: 1, start: 'wait' } }), o('G', [0, 5, 0], scr('g.as'))], { 'g.as': 'var n = 0\non update {\n  n += 1\n  if n == 10 { $Off.startColors() }\n  log("{$Lamp.color} {$Off.color}")\n}\n' });
  const r = await start(g); r.step(16); const rows = r.log().map(l => l.split(' ')); const lamp = rows.map(x => x[0]); assert.equal(new Set(lamp.slice(3)).size, 2); assert.equal(new Set(rows.slice(0, 10).map(x => x[1])).size, 1); assert.ok(new Set(rows.slice(10).map(x => x[1])).size > 1);
  const s = rooms([thing('M', 2)], {}), R = s.map.rooms[0]; R.colors = { what: 'floor', list: ['#ff0000', '#0000ff'], every: 2 }; const q = await start(s), seen = new Set(); for (let i = 0; i < 10; i++) { q.step(); seen.add(q.at('sFM', 0)); } assert.ok(seen.size >= 2);
});
test('state machine: walks, jumps and falls from how it moves, in both types of project', async () => {
  let n = 0; const c = character(() => 'c' + n++, { pos: [0, 0.9, 0], script: 'move.as' }), body = c[0]; body.machine = newMachine(body); assert.deepEqual(body.machine.states.map(s => s.name), ['Idle', 'Walk', 'Run', 'Jump', 'Fall']);
  const move = 'var n = 0\nvar fall = 0\non update {\n  n += 1\n  var v = n > 10 ? 3 : 0\n  if n > 40 { v = 7 }\n  if self.grounded { fall = -1 } else { fall -= 26 * dt }\n  if n == 70 { fall = 10 }\n  self.slide(0, fall * dt, v * dt)\n  log("{n}")\n}\n';
  const g = scene([o('Floor', [0, -0.5, 0], { sx: 90, sz: 90, solid: true, layer: 0 }), ...c], { 'move.as': move }), r = await start(g), at = {}; for (let i = 1; i < 110; i++) { r.step(); at[i] = Math.abs(r.at('aClip', 1)); }
  assert.deepEqual([at[8], at[25], at[60], at[76]], [1, 2, 3, 4], JSON.stringify(at)); assert.ok([2, 3].includes(at[108]));
  const s = rooms([thing('M', 2, { picture: 'demon', machine: { states: [{ name: 'A', clip: 'demon' }, { name: 'B', clip: 'barrel' }], links: [{ from: 'A', to: 'B', when: [{ is: 'time', v: 0.2 }] }, { from: 'B', to: 'A', when: [{ is: 'message', v: 'go' }] }] }, ...scr('m.as') })], { 'm.as': 'var n = 0\non update {\n  n += 1\n  if n == 15 { send "go" }\n}\n' }), q = await start(s), pics = []; for (let i = 0; i < 18; i++) { q.step(); pics.push(q.at('oPic', 0)); } assert.notEqual(pics[2], pics[10]); assert.equal(pics[2], pics[16]);
});
const UI = { screens: [
  { name: 'Menu', show: 'start', pause: true, alone: true, items: [{ id: 'a', type: 'box', name: 'Back', x: 0, y: 0, w: 480, h: 360, fill: '#101820' }, { id: 'b', type: 'button', name: 'Play', x: 0, y: -40, w: 120, h: 40, text: 'Play', enter: 'pop', actions: [{ do: 'screen', screen: 'Menu', on: false }, { do: 'message', name: 'go' }] }] },
  { name: 'Hud', show: 'level', items: [{ id: 'c', type: 'text', name: 'Score', x: 0, y: 150, w: 200, h: 30, text: 'Score {game.score}', size: 20, color: '#ffffff', align: 'center' }, { id: 'd', type: 'bar', name: 'Life', x: -150, y: 150, w: 100, h: 12, value: 'game.score / 10', fill: '#58d078' }, { id: 'e', type: 'box', name: 'Pen', x: 150, y: 150, w: 30, h: 30, fill: '#ff0000', pen: true }] },
  { name: 'Pause', key: 'p', pause: true, items: [{ id: 'f', type: 'text', name: 'T', x: 0, y: 0, w: 200, h: 30, text: 'Paused', loop: 'pulse' }] }
] };
test('screens: a menu that stops the game, a button, a HUD, pause with a key', async () => {
  const run = async g => {
    const r = await start(g); r.step(12); assert.equal(r.n('game.n'), 0, 'the game waits'); assert.equal(r.clones('Screens').length, 2); const idle = r.clears; r.step(10); assert.equal(r.clears, idle, 'nothing is drawn while it waits');
    r.mouse(0, -40, false); r.step(2); r.mouse(0, -40, true); r.step(3); r.mouse(0, -40, false); r.step(4); assert.equal(r.clones('Screens').length, 0); assert.ok(r.n('game.n') > 0); assert.deepEqual(r.log(), ['go']); r.step(5); assert.ok(r.clones('HUD').filter(t => t.visible).length >= 3, 'score and bar');
    const n = r.n('game.n'); r.key('p', true); r.step(2); r.key('p', false); r.step(8); near(r.n('game.n'), n + 1, 1.1); assert.equal(r.clones('Screens').length, 1); r.key('p', true); r.step(3); r.key('p', false); r.step(4); assert.equal(r.clones('Screens').length, 0); assert.ok(r.n('game.n') > n + 3);
  };
  const s = { 'g.as': 'on update {\n  game.n += 1\n  game.score = 5\n}\non message "go" { log("go") }\n' };
  const a = scene([o('G', [0, 0, 0], scr('g.as'))], s, UI), b = rooms([thing('G', 2, scr('g.as'))], s, UI); const fix = r => r; void fix; for (const g of [a, b]) await run(g);
  assert.throws(() => buildGame(scene([o('G', [0, 0, 0], scr('g.as'))], { 'g.as': 'on start { showScreen("Nope") }' }, UI)), /no screen called "Nope"/);
});
test('loading screen: while a level is loaded, for at least the time chosen, with its progress', async () => {
  const load = { screens: [{ name: 'Loading', items: [{ type: 'box', name: 'B', x: 0, y: 0, w: 480, h: 360, fill: '#000000' }, { type: 'bar', name: 'P', x: 0, y: -100, w: 200, h: 12, value: 'loading', fill: '#ffffff' }, { type: 'text', name: 'T', x: 0, y: 0, w: 200, h: 30, text: 'Loading {loading}%' }] }] };
  for (const make of [() => scene([o('G', [0, 0, 0], scr('g.as'))], { 'g.as': 'on update { game.n += 1 }\n' }, load), () => rooms([thing('G', 2, scr('g.as'))], { 'g.as': 'on update { game.n += 1 }\n' }, load)]) {
    const g = make(), other = structuredClone({ objects: g.objects, settings: g.settings, map: g.map }); other.objects[0].x = 3; g.levels = [{ id: '1', name: 'One', data: null }, { id: '2', name: 'Two', data: other }]; g.level = 0; g.world.loading = { screen: 'Loading', seconds: 1 }; g.objects[0].scripts.push({ asset: 'next.as', props: {} }); g.assets.scripts['next.as'] = 'var k = 0\non update {\n  k += 1\n  if k == 20 { loadLevel("Two") }\n}\n';
    const r = await start(g), seen = []; for (let i = 0; i < 24; i++) { r.step(); seen.push(r.n('loading')); } assert.equal(r.n('game.n'), 0); assert.equal(r.clones('Screens').length, 3); assert.ok(seen.every((v, i) => !i || v >= seen[i - 1])); r.step(12); assert.ok(r.n('game.n') > 0); assert.equal(r.clones('Screens').length, 0); for (let i = 0; i < 20 && r.n('level') < 2; i++) r.step(); assert.equal(r.n('level'), 2); r.step(4); assert.equal(r.clones('Screens').length, 3); r.step(40); assert.equal(r.at('oX', 0), 3); assert.equal(r.clones('Screens').length, 0);
  }
});
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
test('video: stops the game, shows its frames, can be skipped, then the actions go on', async () => {
  const g = scene([o('G', [0, 0, 0], { trigger: { who: 'Hero', actions: [{ do: 'video', video: 'Intro' }, { do: 'message', name: 'after' }] }, mesh: 'empty', sx: 5, sy: 5, sz: 5 }), o('Hero', [0, 0, 0], { mobility: 'movable', ...scr('g.as') })], { 'g.as': 'on update {\n  game.n += 1\n  self.x += 0.001\n}\non message "after" { log(game.n) }\n' }); g.assets.videos = { Intro: { frames: [PNG, PNG, PNG, PNG, PNG, PNG], format: 'png', w: 1, h: 1, fps: 10 } };
  const r = await start(g), film = r.vm.runtime.targets.find(t => t.getName() === 'Films'), seen = new Set(); let n; for (let i = 0; i < 12; i++) { r.step(); if (film.visible) { seen.add(film.currentCostume); n ??= r.n('game.n'); } } assert.ok(seen.size >= 3, [...seen].join()); assert.equal(r.n('game.n'), n); r.step(16); assert.equal(film.visible, false); assert.equal(r.log().length, 1); assert.ok(r.n('game.n') > n);
  g.world.intro = 'Intro'; const s = await start(g); s.step(5); assert.equal(s.n('game.n'), 0); s.key(' ', true); s.step(3); s.key(' ', false); s.step(3); assert.ok(s.n('game.n') > 0, 'skipped');
});
test('skies: chosen by name, changed slowly, day and night, and the fog follows', async () => {
  const sky = { top: '#102040', horizon: '#808080', cycle: { on: true, seconds: 4, list: ['Day', 'Night'], start: 0 } };
  const g = scene([o('G', [0, 0, 0], scr('g.as')), o('Far', [0, 0, 30])], { 'g.as': 'on update { log("{sky.time}") }\n' }); g.settings.sky = { ...sky }; g.settings.fog = { enabled: true, start: 0.2 };
  const r = await start(g); r.step(20); assert.equal(r.n('skyMix'), 0); r.step(30); const m = r.n('skyMix'); assert.ok(m > 0 && m < 1, m); assert.ok(r.V.skyD.value.some(v => Number(v) !== 0)); assert.ok(r.log().map(Number).at(-1) > 0.35);
  const h = scene([o('G', [0, 0, 0], scr('g.as'))], { 'g.as': 'var n = 0\non update {\n  n += 1\n  if n == 3 { setSky("Mine", 1) }\n  if n == 60 { setSky("", 0) }\n}\n' }); h.assets.skies = { Mine: { top: '#ff0000', horizon: '#ffffff' } }; const q = await start(h); q.step(20); assert.ok(q.n('skyMix') > 0.3 && q.n('skyMix') < 0.8); const mine = q.n('skyNow'); q.step(25); assert.equal(q.n('skyMix'), 1); q.step(25); assert.notEqual(q.n('skyNow'), mine);
  assert.throws(() => buildGame({ ...h, assets: { ...h.assets, scripts: { 'g.as': 'on start { setSky("Nope") }' } } }), /no sky called "Nope"/);
  const s = rooms([thing('G', 2, scr('g.as'))], { 'g.as': 'on start { setSky("Night", 1) }\n' }); const t = await start(s); t.step(40); assert.equal(t.n('skyMix'), 1);
});
test('zones: by area, asked only when the camera can have come to one, and nothing is looked at in the ones that are away', async () => {
  const zone = (name, x, box) => o(name, [x, 0, 0], { mesh: 'empty', sx: 20, sy: 20, sz: 20, zone: { loading: 'area', box } }), g = scene([zone('West', 0, { x: 0, y: 0, z: 0, sx: 40, sy: 40, sz: 40 }), zone('East', 100, { x: 30, y: 0, z: 0, sx: 10, sy: 40, sz: 40 }), o('E', [100, 0, 0], { mobility: 'movable' }), o('Cam', [0, 0, -40], scr('c.as'))], { 'c.as': 'on update {\n  camera.x += 0.5\n  log("{camera.x} {zoneLoaded("West")} {zoneLoaded("East")}")\n}\n' });
  const r = await start(g), asks = new Set(), movers = new Set(); for (let i = 0; i < 90; i++) { r.step(); asks.add(r.n('zCX')); movers.add(r.n('nmov')); } const rows = r.log().map(l => l.split(' ')), on = k => rows.filter(x => ['true', '1'].includes(x[k])).map(x => +x[0]); near(Math.max(...on(1)), 20.5, 1); near(Math.min(...on(2)), 25.5, 1); near(Math.max(...on(2)), 35.5, 1); assert.ok(asks.size < 40, asks.size + ' times'); assert.deepEqual([...movers].sort(), [0, 1]);
  const s = rooms([thing('M', 1, { area: 'always' }), thing('Foe', 15, { picture: 'demon', solid: true })], {}, { map: {} }); s.map.rooms[1].zone = 'Z'; s.map.zones = { Z: { loading: 'area', box: { x: 8, z: 0, sx: 6, sz: 6 } } }; const q = await start(s); q.step(3); assert.equal(q.n('nhere'), 1); assert.equal(q.n('nstop'), 0); q.V.camX.value = 6; q.step(2); assert.equal(q.n('nhere'), 2); assert.equal(q.n('nstop'), 1);
});
test('camera from an object, and back', async () => {
  const g = scene([o('Eye', [5, 6, 7], { mesh: 'empty', ry: 30 }), o('G', [0, 0, 0], scr('g.as'))], { 'g.as': 'var n = 0\non update {\n  n += 1\n  camera.x = 1\n  if n == 3 { camera.from($Eye) }\n  if n == 6 { camera.back() }\n}\n' }), r = await start(g); r.step(5); assert.equal(r.n('camX'), 5); assert.equal(r.n('camYaw'), 30); r.step(6); assert.equal(r.n('camX'), 1);
});
const R = { screens: [{ name: 'Tip', show: 'level', items: [{ id: 'k', type: 'box', name: 'B', x: 150, y: 150, w: 20, h: 20, fill: '#ff0000' }] }, { name: 'Lose', pause: true, items: [{ id: 'l', type: 'button', name: 'Again', x: 0, y: 0, w: 120, h: 40, text: 'Again', actions: [{ do: 'restart' }] }] }] };
test('a level that begins again closes the screens that paused the game', async () => {
  for (const make of [s => scene([o('G', [0, 0, 0], scr('g.as'))], s, R), s => rooms([thing('G', 2, scr('g.as'))], s, R)]) {
    const r = await start(make({ 'g.as': 'on start { game.n = 0 }\non update {\n  game.n += 1\n  if game.n == 5 { showScreen("Lose") }\n}\n' })); r.step(20); const n = r.n('game.n'); assert.equal(n, 5, 'it waits'); assert.equal(r.clones('Screens').length, 2);
    r.mouse(0, 0, false); r.step(2); r.mouse(0, 0, true); r.step(3); r.mouse(0, 0, false); r.step(3); assert.equal(r.clones('Screens').length, 1, 'only the one of the level is left'); assert.ok(r.n('game.n') >= 1 && r.n('game.n') < 5);
  }
});
