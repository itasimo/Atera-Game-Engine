import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3 } from '../src/engine/game.js';
import { blankGame, coinGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const cube = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const vars = vm => Object.fromEntries(Object.values(vm.runtime.targets.find(t => !t.isStage).variables).map(v => [v.name, v]));

/** Count or slow down a block; with one frame per step, as in a browser. */
const patch = (vm, op, fn) => { const P = vm.runtime._primitives, f = P[op]; P[op] = function (...a) { fn(); return f.apply(this, a); }; for (const x of vm.runtime.targets) x.blocks.resetCache(); };

test('collisions: looking only at the solids nearby gives the same path as looking at all of them', async () => {
  const path = async mobility => {
    const g = blankGame(); g.settings.render = { lod: 0, adapt: false }; g.settings.bake = { shadows: false }; let r = 5; const R = () => (r = r * 16807 % 2147483647) / 2147483647;
    g.objects = [cube('Floor', [0, -0.5, 0], [60, 1, 60], { solid: true, mobility })]; for (let i = 0; i < 60; i++) g.objects.push(cube('Box ' + i, [R() * 50 - 25, 0.5, R() * 50 - 25], [1 + R() * 3, 1 + R() * 2, 1 + R() * 3], { solid: true, mobility }));
    const at = [[0, 0], [-20, 5], [29.5, -29.5], [12, 18]]; at.forEach(([x, z], i) => g.objects.push(cube('M' + i, [x, 4, z], i === 3 ? [7, 1, 7] : [0.8, 1, 0.8], { mobility: 'movable', scripts: [{ asset: 'Go.as', props: {} }] })));
    g.assets.scripts['Go.as'] = 'var a = 0\nvar k = 0\non update {\n  k += 1\n  if k > 12 {\n    k = 0\n    a += 77\n  }\n  self.slide(0.45 * sin(a), -0.3, 0.45 * cos(a))\n}\n';
    const vm = await loadVM(exportSb3(g).data); patch(vm, 'pen_clear', () => vm.runtime.requestRedraw()); vm.greenFlag(); const out = []; for (let i = 0; i < 90; i++) { vm.runtime._step(); const V = vars(vm); if (i % 5 === 0) out.push(at.map((_, m) => ['oX', 'oY', 'oZ'].map(k => (+V[k].value[61 + m]).toFixed(4)).join()).join(' ')); } return out;
  };
  const [a, b] = [await path('static'), await path('movable')]; assert.ok(new Set(a).size > 8, 'they move'); assert.deepEqual(a, b);
});
test('keep 30 FPS: a slow computer gets simpler objects, a fast one gets them back', async () => {
  const vm = await loadVM(exportSb3(coinGame()).data), Real = Date; let t = Real.now(), slow = 0;
  try {
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
    patch(vm, 'pen_clear', () => { t += slow; vm.runtime.requestRedraw(); }); vm.greenFlag();
    const run = (ms, n) => { slow = ms; for (let i = 0; i < n; i++) { t += 1; vm.runtime._step(); } return +vars(vm).detail.value; };
    assert.ok(run(5, 20) <= 1, 'fast from the start'); const d = run(45, 60); assert.ok(d > 1.5, 'slow: ' + d); assert.ok(run(45, 200) < 1.7, 'has a limit'); assert.ok(run(5, 400) <= 1, 'back');
  } finally { globalThis.Date = Real; }
});
test('text: letters are stamps, and any color still works', async () => {
  const scripts = c => { const g = blankGame(); g.objects = [cube('Hud', [0, 0, 0], [1, 1, 1], { scripts: [{ asset: 'H.as', props: {} }] })]; g.assets.scripts['H.as'] = `on gui {\n${c.map((x, i) => `  text("{round(time * 0)}COINS", -200, ${100 - 20 * i}, 14, ${x})`).join('\n')}\n}\n`; return g; };
  const names = async g => { const vm = await loadVM(exportSb3(g).data); let n = 0; const s = vm.runtime._primitives.pen_stamp; vm.runtime._primitives.pen_stamp = function (...a) { n++; return s.apply(this, a); }; vm.greenFlag(); let c = 0; const cl = vm.runtime._primitives.pen_clear; vm.runtime._primitives.pen_clear = function (...a) { c++; return cl.apply(this, a); }; for (const x of vm.runtime.targets) x.blocks.resetCache(); for (let i = 0; i < 5; i++) vm.runtime._step(); return [n / c, vm.runtime.targets.find(t => !t.isStage).getCostumes().filter(k => /^A #/.test(k.name)).length]; };
  const [one, sets] = await names(scripts(['#ffffff'])); assert.equal(sets, 1); assert.ok(one >= 6, `${one} stamps`);
  const fixed = scripts([]); fixed.assets.scripts['H.as'] = 'on gui {\n  text("GAME OVER", -60, 0, 20)\n  text("SCORE {round(time * 0)}", -200, 100, 14)\n}\n'; assert.equal((await names(fixed))[0] - (await names(scripts([])))[0], 3, 'two fixed parts and one digit');
  const [, many] = await names(scripts(['#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff'])); assert.equal(many, 4, 'at most four sets of letters');
});
