import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { coinGame, blankGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const read = (vm, name) => Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === name)?.value;
const step = (vm, n) => { for (let i = 0; i < n; i++) vm.runtime._step(); };

test('the template game compiles, loads and draws faces', async () => {
  const { data, stats } = exportSb3(coinGame());
  console.log(stats, data.length + ' bytes');
  const vm = await loadVM(data);
  vm.greenFlag(); step(vm, 5);
  assert.ok(+read(vm, 'drawn') > 30, 'drawn = ' + read(vm, 'drawn'));
  assert.equal(+read(vm, 'game.total'), 6);
  assert.ok(vm.runtime.threads.length === 1);
});
const scripted = (src, objects = []) => { const g = blankGame(); g.objects[1].scripts = [{ asset: 'a.as', props: {} }]; g.objects.push(...objects); g.assets.scripts['a.as'] = src; return g; };
const run = async (src, frames = 5, objects) => { const vm = await loadVM(exportSb3(scripted(src, objects)).data); vm.greenFlag(); step(vm, frames); return vm; };

test('AteraScript: vectors, props, states, timers and messages', async () => {
  const vm = await run(`prop k = 2
var v = (1, 2, 3)
on start { v += (1, 0, 0) * k; self.pos = v * 2; log("{self.x} {self.y} {self.z}"); send "hi"; self.pos = (self.z, self.y, self.x); log("{self.x} {self.z}") }
on message "hi" { log("got") }
state A { on enter { log("A") } on update { become B } }
state B { on enter { log("B"); after 0 { log("never") } } on leave { log("bye") } on update { if self.x == 6 { self.x = 0; become A } } }
fn unused() { }`, 3);
  assert.deepEqual(read(vm, 'console').map(String), ['A', '6 4 6', 'got', '6 6', 'B', 'bye', 'A', 'B']);
});
test('AteraScript: an object falls and lands on solid ground', async () => {
  const vm = await run(`on start { self.y = 1.2 }\non update { self.slide(0, -0.2, 0); if self.grounded { log(self.y) } }`, 8);
  assert.ok(Math.abs(read(vm, 'console')[0] - 0.5) < 1e-6, String(read(vm, 'console')));
});
test('AteraScript: touch fires once per contact', async () => {
  const coin = { name: 'Coin 1', tag: 'Coin', mesh: 'cube', x: 0.5, y: 0.5, z: 0 };
  const vm = await run(`on touch "Coin" { log(other.x); game.n += 1 }`, 6, [coin]);
  assert.deepEqual(read(vm, 'console').map(Number), [0.5]);
});
for (const [src, line, msg] of [
  ['on update {\n  $Nope.x = 1\n}', 2, /no object called "Nope"/], ['on update {\n\n  speeed = 1\n}', 3, /not defined/], ['on start { self.foo = 1 }', 1, /Unknown property/],
  ['on start { send "x" }', 1, /Nobody listens/], ['on start { sel.x = 1 }', 1, /not defined/], ['on start { drawn = 1 }', 1, /not defined/]
]) test('error: ' + msg.source, () => assert.throws(() => buildGame(scripted(src)), e => { assert.match(e.message, msg); assert.equal(e.line, line); return true; }));
