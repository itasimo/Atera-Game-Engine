import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { loadVM } from './helpers.js';

const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) });
const zone = (name, x, extra) => o(name, [x, 0, 0], { mesh: 'empty', sx: 20, sy: 20, sz: 20, zone: { loading: 'near', near: 10, ...extra } });
const scene = (objects, scripts, settings = {}) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false }, render: { adapt: false, lod: 0 }, camera: { x: 0, y: 1, z: -8, yaw: 0, pitch: 0, fov: 75, far: 200 }, ...settings }; g.objects = objects; g.assets.scripts = scripts; return g; };
const start = async g => {
  const vm = await loadVM(exportSb3(g, { quick: true }).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; return { vm, V, step: n => { for (let i = 0; i < n; i++) vm.runtime._step(); }, log: () => V.console.value.map(String), n: k => V[k].value.map(Number) };
};
const COUNT = 'on update { game.n += 1 }\n';

test('zones: near ones are loaded, far ones are not drawn, touched or run, and come back as they were', async () => {
  const g = scene([zone('West', 0), zone('East', 100), o('W', [0, 0, 0], scr('count.as')), o('E', [100, 0, 0], { mobility: 'movable', ...scr('e.as') }), o('E2', [104, 0, 0]), o('Always', [100, 0, 4], { area: 'always' }), o('Cam', [0, 0, -30], scr('cam.as'))], {
    'count.as': COUNT, 'e.as': 'on update {\n  self.y += 1\n  if self.y == 2 { $E2.hide() }\n}\non message "hi" { log("heard") }\n',
    'cam.as': 'var n = 0\non update {\n  n += 1\n  if n == 5 {\n    log("{$E.y} {$E.visible} {$Always.visible} {zoneLoaded("East")} {game.n}")\n    send "hi"\n    $E.show()\n    log("{$E.visible}")\n    camera.x = 100\n  }\n  if n == 10 {\n    log("{$E.y} {$E.visible} {$E2.visible} {zoneLoaded("West")} {game.n}")\n    send "hi"\n    camera.x = 0\n  }\n  if n == 15 { camera.x = 100 }\n  if n == 17 { log("{$E.y} {$E2.visible} {game.n}") }\n}\n' });
  const r = await start(g); r.step(20); const yes = s => s.replaceAll('true', '1').replaceAll('false', '0');
  const all = r.log().map(yes); assert.equal(all.length, 5, all.join(' | ')); assert.deepEqual([all[0], all[1], all[3]], ['0 0 1 0 5', '0', 'heard']); // the first message found nobody
  const [, , back, , last] = all.map(s => s.split(' ').map(Number)); assert.ok(back[0] >= 3 && back[0] <= 5, 'the script of East went on only while loaded: ' + back); assert.deepEqual(back.slice(1, 4), [1, 0, 0]); assert.equal(last[1], 0, 'what a script had hidden is still hidden'); assert.ok(last[2] >= 9 && last[2] <= 12, 'West went on only near it: ' + last[2]);
});
test('zones: by scripts, with errors that explain', async () => {
  const main = src => scene([zone('Cave', 0, { loading: 'script', on: false }), zone('Auto', 100), o('In', [0, 0, 0]), o('Game', [0, 0, -40], scr('g.as'))], { 'g.as': src });
  const r = await start(main('var n = 0\non update {\n  n += 1\n  if n == 3 { loadZone("Cave") }\n  if n == 5 { unloadZone("Cave") }\n  log("{$In.visible} {stats.faces}")\n  if n == 7 { restart() }\n}\n')); for (let i = 0; i < 40 && r.log().length < 7; i++) r.step(1); // on a busy computer a step can end before the frame does
  const seen = r.log().map(l => l.split(' ').map(v => v === 'true' ? 1 : v === 'false' ? 0 : +v)); assert.deepEqual(seen.map(s => s[0]), [0, 0, 1, 1, 0, 0, 0]); assert.equal(seen[2][1], 0); assert.ok(seen[4][1] > 0); assert.equal(seen[6][1], 0);
  assert.throws(() => buildGame(main('on start { loadZone("Auto") }')), /By scripts/); assert.throws(() => buildGame(main('on start { loadZone("Nope") }')), /no zone called "Nope"/);
});
test('zones: in Sector 3D a room that is away is closed, and opens again', async () => {
  const g = blankLevel(), base = { floor: 0, ceiling: 3, light: 0.9, wall: 'brick' }, box = (x0, x1) => [[x0, -3], [x1, -3], [x1, 3], [x0, 3]];
  g.map = { rooms: [{ ...base, id: 'a', name: 'A', points: box(0, 10) }, { ...base, id: 'b', name: 'B', zone: 'Beyond', points: box(10, 20) }], portals: [], zones: { Beyond: { loading: 'near', near: 4 } } };
  const thing = (name, x, extra) => ({ id: name, name, tag: '', picture: 'none', x, y: 0, z: 0, ry: 0, sx: 0.8, sy: 1.6, solid: false, visible: true, scripts: [], ...extra });
  g.objects = [thing('Man', 1, scr('m.as')), thing('Foe', 15, { picture: 'demon', ...scr('f.as') })]; g.settings.camera = { x: 1, y: 1.6, z: 0, yaw: 90, pitch: 0, fov: 80, far: 60 };
  g.assets.scripts = { 'm.as': 'on update {\n  self.slide(0.5, 0, 0)\n  camera.x = self.x\n  log("{self.x} {room("B").ceiling} {game.n}")\n}\n', 'f.as': COUNT };
  const r = await start(g); r.step(40); const rows = r.log().map(l => l.split(' ').map(Number)); if (process.env.SEE) console.log(r.log(), r.n('zOn'), r.n('zX'), r.n('zHX'), r.n('zNear'), r.n('zAuto'), r.V.camX.value); assert.equal(rows[2][1], 0); assert.equal(rows[2][2], 0); assert.equal(rows.at(-1)[1], 3); assert.ok(rows.at(-1)[2] > 5); assert.ok(rows.at(-1)[0] > 18, 'walked through: ' + rows.at(-1)[0]);
  g.assets.scripts['m.as'] = g.assets.scripts['m.as'].replace('  camera.x = self.x\n', ''); g.objects[0].area = 'always'; const s = await start(g); s.step(40); const x = +s.log().at(-1).split(' ')[0]; assert.ok(x > 9 && x < 10, 'stopped by the closed room: ' + x);
});
test('zones: an empty object with the rules of the game stays, unless a zone is chosen for it', async () => {
  const g = area => scene([zone('Far', 100), o('Rules', [100, 0, 0], { mesh: 'empty', ...scr('count.as'), ...area }), o('Log', [0, 0, 0], scr('log.as'))], { 'count.as': COUNT, 'log.as': 'on update { log(game.n) }\n' });
  for (const [area, runs] of [[{}, true], [{ area: 'Far' }, false]]) { const r = await start(g(area)); r.step(8); assert.equal(+r.log().at(-1) > 4, runs); }
});
