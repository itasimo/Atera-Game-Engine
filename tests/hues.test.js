import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { hueOf, stepsOf } from '../src/engine/hues.js';
import { loadVM } from './helpers.js';

const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = name => ({ scripts: [{ asset: name, props: {} }] });
const scene = (objects, textures, scripts = {}, more = {}) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false }, camera: { x: 0, y: 1, z: -8, yaw: 0, pitch: 0, fov: 75, far: 60 }, fog: { enabled: false } }; g.world = { render: { adapt: false } }; g.objects = objects; g.assets.scripts = scripts; g.assets.textures = textures; return Object.assign(g, more); };
const start = async g => {
  const vm = await loadVM(exportSb3(g, { quick: true }).data), P = vm.runtime._primitives, clear = P.pen_clear, color = P.pen_setPenColorToColor; let pens = new Set(); P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); };
  P.pen_setPenColorToColor = function (a, u) { pens.add(Number(a.COLOR)); return color.call(this, a, u); }; let now = 9000 * 864e5; P.sensing_dayssince2000 = () => now / 864e5; for (const t of vm.runtime.targets) t.blocks.resetCache(); vm.greenFlag();
  const stamp = P.pen_stamp; P.pen_stamp = function (a, u) { pens.add('stamp ' + u.target.currentCostume); return stamp.call(this, a, u); }; for (const t of vm.runtime.targets) t.blocks.resetCache();
  const V = {}; for (const t of vm.runtime.targets) if (t.isStage || t.getName() === 'Game') for (const v of Object.values(t.variables)) V[v.name] = v;
  return { V, vm, step: (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 30; vm.runtime._step(); } }, pens: () => { const r = pens; pens = new Set(); return r; }, list: k => V[k].value.map(Number), at: (k, i) => Number(V[k].value[i]) };
};
const red = c => (c >> 16) > 2 * (c & 255), blue = c => (c & 255) > 2 * (c >> 16), some = (s, f) => [...s].some(f);
const RB = (more = {}) => ({ colors: ['#e01010', '#1010e0'], every: 4, smooth: false, loop: true, start: 'auto', ...more });

test('changing textures: the steps of a list, blended or not, and imported animations of plain colors', () => {
  assert.deepEqual(stepsOf(RB()), { list: ['#e01010', '#1010e0'], every: 4, per: 1 }); const s = stepsOf(RB({ every: 16, smooth: true, loop: false })); assert.equal(s.list.length, s.per + 1); assert.equal(s.list.at(-1), '#1010e0'); assert.equal(s.every * s.per, 16);
  const px = c => Array(1024).fill(c), assets = { textures: { gif: { size: 2, fps: 10, pixels: px('#ff0000'), frames: [px('#ff0000'), px('#0000ff')] }, one: { colors: ['#ff0000'] }, pic: { size: 2, fps: 5, frames: [px('#ff0000'), [...px('#0000ff').slice(1), '#ffffff']] } } };
  assert.deepEqual([hueOf(assets, 'gif').list, hueOf(assets, 'gif').every], [['#ff0000', '#0000ff'], 3]); assert.equal(hueOf(assets, 'one'), null); assert.equal(hueOf(assets, 'pic'), null); assert.equal(hueOf(assets, 'brick'), null);
});
test('changing textures: static and movable objects change on screen, near and far, and static ones stay static', async () => {
  for (const [z, mobility] of [[0, 'static'], [0, 'movable'], [40, 'static'], [40, 'movable']]) {
    const g = scene([o('Box', [0, 1, z], { mobility, texture: 'Neon', sx: 5, sy: 5, mesh: 'sphere' }), o('G', [0, 5, -30], scr('g.as'))], { Neon: RB() }, { 'g.as': 'on start { log("go") }\n' }), r = await start(g); r.step(2); const seen = [];
    for (let i = 0; i < 12; i++) { r.pens(); r.step(); const p = r.pens(), far = [...p].filter(x => typeof x === 'string'); if (z > 20) { assert.equal(far.length, 2, 'the sky and one picture'); seen.push(far.join()); continue; } seen.push(some(p, red) ? some(p, blue) ? 'both' : 'r' : some(p, blue) ? 'b' : '-'); }
    if (z > 20) { const two = [...new Set(seen)]; assert.equal(two.length, 2, 'a picture for each color'); seen.forEach((s, i) => { seen[i] = 'rb'[two.indexOf(s)]; }); }
    assert.match(seen.join(''), /^r{0,4}b{4}r{4}b{0,4}$|^b{0,4}r{4}b{4}r{0,4}$/, `${mobility} at ${z}: ${seen.join('')}`); if (mobility === 'static') assert.ok(!r.list('hueW').some(w => w === 1 || w === 3));
  }
});
test('changing textures: scripts, triggers and any action start them, stop them and choose the color; everything that has one changes', async () => {
  const g = scene([o('A', [0, 0, 0], { texture: 'Neon' }), o('B', [3, 0, 0], { texture: 'Neon' }), o('C', [6, 0, 0], { texture: 'Once' }), o('Hero', [-20, 0, 0], { mobility: 'movable', ...scr('h.as') }), o('Gate', [-10, 0, 0], { mesh: 'empty', sx: 12, sy: 4, sz: 4, trigger: { who: 'Hero', once: true, actions: [{ do: 'texture', texture: 'Neon', on: true }, { do: 'texture', texture: 'Once', on: true }], leave: [{ do: 'hue', texture: 'Neon', number: 3 }] } })],
    { Neon: RB({ colors: ['#ff0000', '#00ff00', '#0000ff'], every: 1, start: 'wait' }), Once: RB({ every: 2, loop: false, start: 'wait' }), Unused: RB() }, { 'h.as': 'on update { self.x += 0.5 }\non start { startTexture("Unused") }\n' });
  const r = await start(g); r.step(6); assert.deepEqual(r.list('hueK'), [0, 0]); r.step(12); assert.equal(r.at('hueK', 1), 1, 'stays on the last color'); assert.equal(r.at('hueOn', 1), 0); const ks = new Set(); for (let i = 0; i < 5; i++) { r.step(); ks.add(r.at('hueK', 0)); } assert.equal(ks.size, 3);
  r.step(20); assert.deepEqual([r.at('hueK', 0), r.at('hueOn', 0)], [2, 0]); const f = r.at('hue0', 0), n = r.at('hueM', 0); assert.ok(n >= 12);
  for (let i = f; i < f + n; i++) if (r.at('hueW', i) === 0) assert.equal(r.at('shade', r.at('hueF', i) - 1), r.at('hueC', r.at('hueP', i) - 1 + 2));
  assert.throws(() => buildGame(scene([o('A', [0, 0, 0], scr('a.as'))], {}, { 'a.as': 'on start { startTexture("Nope") }\n' })), /no texture called "Nope"/);
});
test('changing textures: a new start begins from the first color, and a paused game waits', async () => {
  const g = scene([o('A', [0, 0, 0], { texture: 'Neon', ...scr('a.as') })], { Neon: RB({ every: 1000 }) }, { 'a.as': 'var n = 0\non update {\n  n += 1\n  if n == 3 { setTexture("Neon", 1) }\n  if n == 9 { restart() }\n}\n' }), r = await start(g); r.step(7); assert.equal(r.at('hueK', 0), 1); const c = r.at('shade', r.at('hueF', 0) - 1); r.step(3); assert.equal(r.at('hueK', 0), 0); assert.notEqual(r.at('shade', r.at('hueF', 0) - 1), c);
  const p = scene([o('A', [0, 0, 0], { texture: 'Neon', ...scr('a.as') })], { Neon: RB({ every: 1, colors: ['#ff0000', '#00ff00', '#0000ff'] }) }, { 'a.as': 'var n = 0\non update {\n  n += 1\n  if n == 5 { pauseGame() }\n}\n' }), q = await start(p); q.step(12); const k = q.at('hueK', 0); q.step(1); assert.equal(q.at('hueK', 0), k); q.step(1); assert.equal(q.at('hueK', 0), k);
});
test('changing textures: walls, floors and ceilings of rooms', async () => {
  const g = blankLevel(), R = g.map.rooms[0]; g.assets.textures = { Neon: RB(), Red: { colors: ['#ff0000'] } }; Object.assign(R, { wall: 'Neon', floorTexture: 'Neon', ceilingTexture: 'Neon', sky: false }); g.settings.render = { ...g.settings.render, adapt: false };
  const r = await start(g); r.step(2); const seen = { sFM: new Set(), sCM: new Set(), sWM: new Set() }, pens = new Set(); for (let i = 0; i < 10; i++) { r.step(); for (const k in seen) seen[k].add(r.at(k, 0)); for (const c of r.pens()) pens.add(red(c) ? 'r' : blue(c) ? 'b' : '-'); }
  for (const k in seen) assert.equal(seen[k].size, 2, k); assert.ok(pens.has('r') && pens.has('b'));
});
