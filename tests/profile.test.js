import test from 'node:test';
import assert from 'node:assert/strict';
import { loadVM } from './helpers.js';
import { arenaGame } from '../src/engine/templates.js';
import { vaultGame } from '../src/sector/levels.js';
import { exportSb3 } from '../src/engine/game.js';
import { Profiler, smooth, advice } from '../src/editor/profile.js';

async function measure(game) {
  const r = exportSb3(game), vm = await loadVM(r.data), step = () => { const t = performance.now(); vm.runtime._step(); return performance.now() - t; };
  vm.greenFlag(); for (let i = 0; i < 20; i++) step();
  const T = Object.getPrototypeOf(vm.runtime.threads[0]), Q = Object.getPrototypeOf(vm.runtime.sequencer), was = [T.goToNextBlock, T.pushStack, T.popStack, Q.stepThread, Q.stepToProcedure];
  const p = new Profiler(vm, r.parts); for (let i = 0; i < 30; i++) p.frame(step); const got = p.take(); assert.equal(p.take(), null); p.off();
  assert.deepEqual([T.goToNextBlock, T.pushStack, T.popStack, Q.stepThread, Q.stepToProcedure], was, 'the VM is as it was');
  return { r, got, sum: got.parts.reduce((s, q) => s + q.ms, 0), part: n => got.parts.find(q => q.name === n)?.ms || 0, item: n => got.items.find(q => q.name === n) };
}

test('Polygon 3D: the parts add up to the frame, scripts and faces go to their objects', async () => {
  const { r, got, sum, part, item } = await measure(arenaGame());
  assert.equal(got.frames, 10); assert.ok(Math.abs(sum - got.ms) < got.ms * 0.05 + 0.3, `${sum} of ${got.ms}`);
  assert.ok(part('Scripts') > 0 && part('Painting faces') > 0 && part('Finding what is in view') > 0);
  assert.ok(item('Player').of.script > 0); assert.ok(item('Ground').of.face > 0); assert.equal(item('Ground').of.script, undefined);
  assert.equal(r.parts.levels[0].faces.length > 0, true); assert.ok(r.parts.levels[0].faces.every(o => o > 0 && o <= r.parts.levels[0].objects.length));
});

test('Sector 3D: walls and floors go to their rooms', async () => {
  const { got, sum, part, item } = await measure(vaultGame());
  assert.ok(Math.abs(sum - got.ms) < got.ms * 0.05 + 0.3, `${sum} of ${got.ms}`); assert.ok(part('Walls') > part('Sky')); assert.ok(item('Cell').room && item('Cell').of.wall > 0 && item('Cell').of.floor > 0);
});

test('marks are not blocks: they name a block that is there', () => {
  const r = exportSb3(arenaGame()), names = Object.values(r.parts.marks).map(m => m[0]);
  for (const n of ['find', 'face', 'sky', 'rest']) assert.ok(names.includes(n), n);
  assert.ok(!Buffer.from(r.data).includes('phase'));
});

test('smooth and advice', () => {
  const at = (ms, script) => ({ ms, frames: 10, parts: [{ name: 'Scripts', ms: script }], items: [{ name: 'Enemy', room: false, ms: script, of: { script } }] });
  const s = smooth(at(20, 4), at(30, 8)); assert.equal(s.ms, 25); assert.equal(s.parts[0].ms, 6); assert.equal(s.items[0].of.script, 6); assert.equal(smooth(null, null), null);
  const a = advice(at(40, 12), [{ name: 'Enemy', mesh: 'cube' }]); assert.equal(a[0][0], 'bad'); assert.ok(a.some(x => x[0] === 'tip' && x[2] === 'Enemy'));
  assert.deepEqual(advice(at(10, 0.5)).map(x => x[0]), ['good']); assert.ok(advice(at(30, 1), [], { detail: 2 }).some(x => x[0] === 'warn'));
});
