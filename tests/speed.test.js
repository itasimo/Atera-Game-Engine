import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame, coinGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const cube = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const vars = vm => Object.fromEntries(Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).map(v => [v.name, v]));

/** Count or slow down a block; with one frame per step, as in a browser. */
const patch = (vm, op, fn) => { const P = vm.runtime._primitives, f = P[op]; P[op] = function (...a) { fn(); return f.apply(this, a); }; for (const x of vm.runtime.targets) x.blocks.resetCache(); };

test('collisions: looking only at the solids nearby gives the same path as looking at all of them', async () => {
  const path = async mobility => {
    const g = blankGame(); g.settings.render = { lod: 0, adapt: false }; g.settings.bake = { shadows: false }; let r = 5; const R = () => (r = r * 16807 % 2147483647) / 2147483647;
    g.objects = [cube('Floor', [0, -0.5, 0], [60, 1, 60], { solid: true, mobility })]; for (let i = 0; i < 60; i++) g.objects.push(cube('Box ' + i, [R() * 50 - 25, 0.5, R() * 50 - 25], [1 + R() * 3, 1 + R() * 2, 1 + R() * 3], { solid: true, mobility }));
    const at = [[0, 0], [-20, 5], [29.5, -29.5], [12, 18]]; at.forEach(([x, z], i) => g.objects.push(cube('M' + i, [x, 4, z], i === 3 ? [7, 1, 7] : [0.8, 1, 0.8], { mobility: 'movable', scripts: [{ asset: 'Go.as', props: {} }] })));
    g.assets.scripts['Go.as'] = 'var a = 0\nvar k = 0\non update {\n  k += 1\n  if k > 12 {\n    k = 0\n    a += 77\n  }\n  self.slide(0.45 * sin(a), -0.3, 0.45 * cos(a))\n}\n';
    const vm = await loadVM(exportSb3(g).data); const out = []; let frame = 0;
    // at every frame and not at every step: on a busy computer a step can end before the frame does
    patch(vm, 'pen_clear', () => { vm.runtime.requestRedraw(); if (frame++ % 5 === 0 && out.length < 18) { const V = vars(vm); out.push(at.map((_, m) => ['oX', 'oY', 'oZ'].map(k => (+V[k].value[61 + m]).toFixed(4)).join()).join(' ')); } });
    vm.greenFlag(); for (let i = 0; i < 900 && out.length < 18; i++) vm.runtime._step(); assert.equal(out.length, 18); return out;
  };
  const [a, b] = [await path('static'), await path('movable')]; assert.ok(new Set(a).size > 8, 'they move'); assert.deepEqual(a, b);
});
test('keep 30 FPS: a slow computer gets simpler objects, a fast one gets them back', async () => {
  const vm = await loadVM(exportSb3(coinGame()).data), Real = Date; let t = Real.now(), slow = 0;
  try {
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
    patch(vm, 'pen_clear', () => { t += slow; vm.runtime.requestRedraw(); }); vm.greenFlag();
    const run = (ms, n) => { slow = ms; for (let i = 0; i < n; i++) { t += 1; vm.runtime._step(); } return +vars(vm).detail.value; };
    assert.ok(run(5, 20) <= 1, 'fast from the start'); const d = run(45, 60); assert.ok(d > 1.5, 'slow: ' + d); assert.ok(run(45, 200) < 2.5, 'has a limit'); assert.ok(run(5, 400) <= 1, 'back');
    assert.ok(run(45, 60) > 1.5); assert.ok(run(21, 230) <= 1, 'also with frames of 21 ms, which are fast enough'); assert.ok(run(25, 100) <= 1, 'near the limit nothing changes');
  } finally { globalThis.Date = Real; }
});
test('keep 30 FPS: one hiccup changes nothing, a slow scene is simpler from the third frame', async () => {
  const vm = await loadVM(exportSb3(coinGame()).data), Real = Date; let t = Real.now(), slow = 5;
  try {
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
    patch(vm, 'pen_clear', () => { t += slow; vm.runtime.requestRedraw(); }); vm.greenFlag();
    const run = (ms, n) => { slow = ms; for (let i = 0; i < n; i++) { t += 1; vm.runtime._step(); } return +vars(vm).detail.value; };
    assert.equal(run(5, 20), 1); assert.equal(run(200, 1), 1, 'one slow frame'); assert.equal(run(5, 5), 1); assert.ok(run(45, 3) > 1.5, 'three slow frames');
  } finally { globalThis.Date = Real; }
});
test('export: the editor of Scratch opens a small sprite, not the engine', async () => {
  const count = g => buildGame(g, { quick: true }).json.targets.map(t => [t.name, Object.keys(t.blocks).length, t.layerOrder, Object.keys(t.comments).length]);
  const [stage, hud, touch, game] = count(coinGame()); assert.equal(stage[0], 'Stage'); assert.deepEqual([hud[0], hud[2], hud[3]], ['HUD', 2, 1]); assert.ok(hud[1] < 200); assert.deepEqual([game[0], game[2]], ['Game', 1]); assert.ok(game[1] > 3000); assert.deepEqual([touch[0], touch[2]], ['Buttons', 3]); assert.ok(touch[1] < 60);
  const none = count(blankGame()); assert.deepEqual(none[1], ['Read me', 0, 2, 1], 'also without a HUD'); assert.equal(none[2][0], 'Game');
  const vm = await loadVM(exportSb3(coinGame(), { quick: true }).data); assert.equal(vm.editingTarget.getName(), 'HUD'); assert.deepEqual(vm.runtime.executableTargets.map(t => t.getName()), ['Stage', 'Game', 'HUD', 'Buttons'], 'what runs first is the same as before');
});
/** What the clones of the HUD sprite show: [costume, x, y, size]. Without a renderer the size only exists in the list. */
const shown = vm => vm.runtime.targets.filter(t => t.getName() === 'HUD' && !t.isOriginal && t.visible).map(t => [t.getCurrentCostume().name, Math.round(t.x), Math.round(t.y), Math.round(Object.values(vm.runtime.getTargetForStage().variables).find(v => v.name === 'hudPS').value[Object.values(t.variables).find(v => v.name === 'id').value - 1])]);
const hudGame = async code => { const g = blankGame(); g.objects = [cube('Hud', [0, 0, 0], [1, 1, 1], { scripts: [{ asset: 'H.as', props: {} }] })]; g.assets.scripts['H.as'] = code; const vm = await loadVM(exportSb3(g).data); patch(vm, 'pen_clear', () => vm.runtime.requestRedraw()); return vm; };
const sorted = a => a.map(String).sort();

test('HUD: texts and bars are clones that move, appear and disappear with what the script draws', async () => {
  const vm = await hudGame(`var n = 0
on update { n += 1 }
on gui {
  if n > 5 and n < 9 { text("PAUSE", 0, 50, 20) }
  text("SCORE {floor(n / 4) * 25}", -200, 100, 12, #ffffff)
  bar(-100, -100, 104, 12, n / 10, #ff0000)
  rect(0, 0, 30, 10, #00ff00)
  for i in 0..2 { text("A", i * 20 + n, -50, 12) }
}
`);
  vm.greenFlag();
  const want = n => { const score = String(Math.floor(n / 4) * 25), at = -200 + 72; return sorted([
    ...(n > 5 && n < 9 ? [['"PAUSE" #ffffff', 0, 50, 33]] : []), ['"SCORE " #ffffff', -200, 100, 20], ...[...score].map((c, i) => [`${c} #ffffff`, at + 12 * i, 100, 20]),
    ['bar 104x12 #ff0000 ' + Math.min(50, n * 5), -100, -100, 100], ['rect 30x10 #00ff00', 0, 0, 100], ['"A" #ffffff', n, -50, 20], ['"A" #ffffff', 20 + n, -50, 20]]); };
  for (let n = 1; n < 45; n++) { vm.runtime._step(); assert.deepEqual(sorted(shown(vm)), want(n), 'frame ' + n); }
  vm.greenFlag(); for (let n = 1; n < 12; n++) { vm.runtime._step(); assert.deepEqual(sorted(shown(vm)), want(n), 'second start, frame ' + n); }
});
test('HUD: restart() keeps it right, and nothing runs while nothing changes', async () => {
  const vm = await hudGame('var n = 0\non update {\n  n += 1\n  if n == 6 { restart() }\n}\non gui {\n  if n < 3 { text("READY", 0, 0, 20) }\n  text("LIVES {3}", -200, 100, 12)\n}\n');
  let clones = 0; patch(vm, 'control_create_clone_of', () => clones++); let sent = 0; patch(vm, 'event_broadcast', () => sent++); vm.greenFlag();
  for (let k = 0; k < 4; k++) for (let n = 1; n <= 6; n++) { vm.runtime._step(); assert.equal(shown(vm).length, n < 3 ? 3 : 2, `round ${k}, frame ${n}`); }
  assert.equal(clones, 3); assert.ok(sent <= 9, sent + ' messages');
});
test('HUD: a color that is only known during the game is drawn with the pen', async () => {
  const vm = await hudGame('var c = "#ff0000"\non gui {\n  text("AB", 0, 0, 20, c)\n}\n'); let lines = 0; patch(vm, 'pen_penDown', () => lines++); vm.greenFlag(); for (let i = 0; i < 3; i++) vm.runtime._step(); assert.ok(lines > 5); assert.equal(shown(vm).length, 0);
});
test('watch: a Scratch variable box with the value', async () => {
  const vm = await hudGame('var n = 0\non update {\n  n += 2\n  watch("Level", n, 100, 170)\n  watch("Other", 7)\n}\n'); vm.greenFlag(); for (let i = 0; i < 4; i++) vm.runtime._step();
  const m = [...vm.runtime.getMonitorState().values()].map(m => [Object.values(m.get('params'))[0], m.get('visible'), m.get('x'), m.get('y')]); assert.deepEqual(m, [['Level', true, 340, 10], ['Other', true, 5, 32]]);
  const V = Object.values(vm.runtime.getTargetForStage().variables); assert.equal(+V.find(v => v.name === 'Level').value, 8); assert.equal(+V.find(v => v.name === 'Other').value, 7);
});
test('a big imported model is not cut into hundreds of blocks, whatever its scale', () => {
  const verts = [], faces = []; for (let z = 0; z <= 24; z++) for (let x = 0; x <= 24; x++) verts.push([x, Math.sin(x * 2) * Math.cos(z * 3), z]);
  for (let z = 0; z < 24; z++) for (let x = 0; x < 24; x++) { const a = z * 25 + x; faces.push({ v: [a, a + 25, a + 26] }, { v: [a, a + 26, a + 1] }); }
  for (const s of [1, 10, 100]) {
    const g = blankGame(); g.assets.meshes = { hills: { verts, faces } }; g.objects = [cube('Hills', [0, 0, 0], [s, s, s], { mesh: 'hills' })]; g.settings.render = { maxFace: 0 };
    const p = buildGame(g, { quick: true }), n = Object.values(p.json.targets.at(-1).lists).find(l => l[0] === 'oR')[1].length; assert.ok(n > 1 && n < 200, `scale ${s}: ${n} entries`);
  }
});
