import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { levelsOf } from '../src/engine/levels.js';
import { blankGame, coinGame, lavaGame } from '../src/engine/templates.js';
import { vaultGame } from '../src/sector/levels.js';
import { loadVM } from './helpers.js';

const o = (name, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: 0, y: 0, z: 10, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) });
/** A project from [name, objects or game]; the first level is the open one. */
const project = (list, scripts = {}) => {
  const games = list.map(([, g]) => { if (!Array.isArray(g)) return g; const b = blankGame(); b.settings.bake = { shadows: false }; b.settings.render = { adapt: false, lod: 0 }; b.objects = g; return b; }), p = { ...games[0], level: 0 };
  p.levels = games.map((g, i) => ({ id: 'l' + i, name: list[i][0], data: i ? { objects: g.objects, settings: g.settings, map: g.map } : null }));
  p.assets = { scripts: { ...scripts } }; for (const g of games) for (const k in g.assets) p.assets[k] = { ...g.assets[k], ...p.assets[k] }; return p;
};
const start = async (g, opt) => {
  const vm = await loadVM(exportSb3(g, { quick: true, ...opt }).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; return { vm, V, step: (n = 1) => { for (let i = 0; i < n; i++) vm.runtime._step(); }, log: () => V.console.value.map(String) };
};

test('levels: own scripts, objects and camera; game.* goes on; restart() begins again', async () => {
  const p = project([['One', [o('Hero', { x: 1, ...scr('one.as') })]], ['Two', [o('Rock', { x: 5 }), o('Hero', { x: 2, ...scr('two.as') })]]], {
    'one.as': 'var n = 0\non start {\n  game.runs += 1\n  log("one {self.x} {game.runs} {level}/{levels} {camera.x}")\n}\non update {\n  n += 1\n  if n == 3 { loadLevel("Two") }\n}\non message "hi" { log("wrong") }\n',
    'two.as': 'var n = 0\non start {\n  log("two {self.x} {$Rock.x} {game.runs} {level} {camera.x}")\n  send "hi"\n}\non update {\n  n += 1\n  self.x += 1\n  if n == 2 {\n    game.tries += 1\n    if game.tries == 1 { restartLevel() } else {\n      if game.tries == 2 { nextLevel() } else { restart() }\n    }\n  }\n}\non message "hi" { log("hi") }\n' });
  p.settings = { ...p.settings, camera: { ...p.settings.camera, x: 7 } }; p.levels[1].data.settings.camera = { ...p.levels[1].data.settings.camera, x: -3 };
  const r = await start(p); r.step(8); const first = ['one 1 1 1/2 7', 'two 2 5 1 2 -3', 'hi', 'two 2 5 1 2 -3', 'hi', 'one 1 2 1/2 7'];
  assert.deepEqual(r.log().slice(0, 6), first); r.step(12); assert.equal(r.log()[0], 'one 1 1 1/2 7', 'the log and game.* are new after restart()');
});
/** The Vault, with one more room and other colors. */
const taller = () => { const g = vaultGame(); g.map.rooms.forEach((r, i) => { r.ceiling += i; r.wallColor = '#3355aa'; }); g.map.rooms.push({ ...g.map.rooms[0], id: 'far', name: 'Far', points: [[90, 90], [95, 90], [95, 96]] }); return g; };

test('levels: loading one gives the same lists as exporting it alone', async () => {
  for (const games of [[['A', coinGame()], ['B', lavaGame()]], [['A', vaultGame()], ['B', taller()]]]) {
    const p = project(games), alone = []; for (const s of levelsOf(p)) alone.push(await start({ ...s, assets: p.assets })); const many = await start(p, { first: 2 }); /* a busy computer may need more than one step to copy the lists */ const ready = r => { for (let i = 0; i < 40 && !(+r.V.time.value > 0); i++) r.step(1); }; alone.forEach(ready); ready(many);
    const check = (one, what) => { for (const k of p.type === 'sector' ? ['iF', 'iC', 'eX', 'eTo', 'nC', 'mCol', 'tCol', 'ramp', 'iX', 'nearE'] : ['vx', 'vy', 'fa', 'fnd', 'fmat', 'tX', 'tIds', 'ramp', 'iX', 'solIn', 'depth']) if (one.V[k]) { const n = k === 'fa' ? one.V.fnd.value.length : 1e9; /* after the faces there is room for clipped ones */ assert.ok(one.V[k].value.length); assert.deepEqual(many.V[k].value.slice(0, n).map(Number), one.V[k].value.slice(0, n).map(Number), `${what}: ${k}`); } };
    assert.equal(+many.V.level.value, 2); check(alone[1], 'B first'); many.V.go.value = 1; many.V.time.value = 0; many.step(1); ready(many); assert.equal(+many.V.level.value, 1); check(alone[0], 'back to A');
  }
});
test('levels: clear errors, and a project without levels is as before', () => {
  const bad = src => () => buildGame(project([['One', [o('A', scr('a.as'))]], ['Two', [o('B')]]], { 'a.as': `on start { ${src} }` }));
  assert.throws(bad('loadLevel("Three")'), /no level called "Three". Levels: One, Two/); assert.throws(bad('loadLevel(3)'), /this game has 2/); assert.throws(bad('$B.x = 1'), /no object called "B"/);
  const s = buildGame(coinGame(), { quick: true }); assert.equal(s.stats.levels, 1); assert.ok(!s.json.targets.at(-1).lists || !Object.values(s.json.targets.at(-1).lists).some(([n]) => n.includes('of all levels')));
});
