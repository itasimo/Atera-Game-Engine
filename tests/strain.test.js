// When everything else is already reduced, the cuts of the shadows are left out too; they do not come back until there is room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3 } from '../src/engine/game.js';
import { coinGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

test('a computer that is too slow gets floors without the cuts of the shadows', async () => {
  const vm = await loadVM(exportSb3(coinGame(), { quick: true }).data); vm.greenFlag(); const P = vm.runtime._primitives, clear = P.pen_clear, down = P.pen_penDown; let faces = 0, frames = 0;
  P.pen_clear = function (a, u) { frames++; vm.runtime.requestRedraw(); return clear.call(this, a, u); }; P.pen_penDown = function (a, u) { faces++; return down.call(this, a, u); }; for (const t of vm.runtime.targets) t.blocks.resetCache();
  const V = n => vm.runtime.targets.flatMap(t => Object.values(t.variables)).find(v => v.name === n), run = (strain, load) => { for (let i = 0; i < 6; i++) vm.runtime._step(); faces = frames = 0; for (let i = 0; i < 8; i++) { V('detail').value = 2.4; V('strain').value = strain; vm.runtime._step(); } return faces / frames; };
  const all = run(0), fewer = run(40); assert.ok(fewer < all * 0.75, `${all} → ${fewer}`); assert.ok(fewer > 20);
  // late for ten frames with nothing left to reduce: it begins by itself
  let late = 0; V('strain').value = 0; const tick = P.pen_clear, days = P.sensing_dayssince2000; P.sensing_dayssince2000 = function (a, u) { return days.call(this, a, u) + late / 86400000; }; P.pen_clear = function (a, u) { late += 60; return tick.call(this, a, u); }; for (const t of vm.runtime.targets) t.blocks.resetCache();
  for (let i = 0; i < 40; i++) vm.runtime._step(); assert.ok(V('strain').value > 9, String(V('strain').value));
});

test('the shadows come back when there is time again', async () => {
  const vm = await loadVM(exportSb3(coinGame(), { quick: true }).data); vm.greenFlag(); const V = n => vm.runtime.targets.flatMap(t => Object.values(t.variables)).find(v => v.name === n);
  for (let i = 0; i < 5; i++) vm.runtime._step(); V('strain').value = 11; V('rest').value = 1e6; V('detail').value = 1; const days = vm.runtime._primitives.sensing_dayssince2000, still = days.call({}, {}, {}); let n = 0;
  vm.runtime._primitives.sensing_dayssince2000 = () => still + ++n * 0.004 / 86400; for (const t of vm.runtime.targets) t.blocks.resetCache(); // each frame takes 4 ms
  for (let i = 0; i < 12; i++) vm.runtime._step(); assert.equal(+V('strain').value, 0);
});
