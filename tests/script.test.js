// AteraScript: ++ and --, match, vectors in functions, variables of other objects, messages with values, wait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { STROKES } from '../src/engine/font.js';
import { loadVM } from './helpers.js';

const read = (vm, name) => Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === name)?.value;
const cube = (name, x, src, extra = {}) => ({ name, id: name, tag: '', mesh: 'cube', x, y: 5, z: 0, mobility: 'movable', scripts: src ? [{ asset: name + '.as', props: {} }] : [], src, ...extra });
/** A game with this script on an object called Me, and others. */
const game = (src, others = []) => {
  const g = blankGame(), vars = others.find(o => o.mine)?.mine; others = others.filter(o => !o.mine); g.objects.push(cube('Me', 0, src, vars && { vars }), ...others.map(({ src: _, ...o }) => o)); g.assets.scripts['Me.as'] = src;
  for (const o of others) if (o.src) g.assets.scripts[o.scripts[0].asset] = o.src; return g;
};
const play = async (src, frames = 3, others) => { const vm = await loadVM(exportSb3(game(src, others)).data); vm.greenFlag(); vm.runtime._step(); for (let i = 0; i < frames; i++) { await new Promise(r => setTimeout(r, 34)); vm.runtime._step(); } return vm; };
const says = async (src, expected, frames, others) => assert.deepEqual((read(await play(src, frames, others), 'console') || []).map(String), expected);
const fails = (src, msg, others) => assert.throws(() => buildGame(game(src, others)), e => { assert.match(e.message, msg); return true; });

test('++ and --: before gives the new value, after the old one', () => says(`var a = [1, 2, 3]
on start {
  var x = 5
  log(x++); log(x); log(++x); log(x--); log(--x)
  var i = 0
  a[i++] = 10
  a[i++]++
  log("{i} {a[0]} {a[1]} {a[2]}")
  log(x + x++); log(x++ + x); x += x++; log(x)
  game.n++; log(game.n++ * 10 + game.n)
  self.x++; ++self.x; log(self.x--); log(self.x)
  var k = 3
  while k-- > 0 { if k == 1 { break } }
  log(k); log(2 - -3)
}`, ['5', '6', '7', '7', '5', '2 10 3 3', '10', '13', '14', '12', '2', '1', '1', '5']));
test('match takes the first case that fits', () => says(`fn name(n) {
  match n { 0 { return "none" } 1, 2 { return "few" } 3..6 { return "some" } 6..=9 { return "many" } else { return "too many" } }
}
on start {
  for i in 0..11 { if i != 4 and i != 7 { log(name(i)) } }
  match "a" + "b" { "x" { log("no") } "ab" { log("yes") } }
  repeat 5 { match game.k++ { 2 { break } else { log(game.k) } } }
  var match = 3
  match = 4
  log(match)
}`, ['none', 'few', 'few', 'some', 'some', 'many', 'many', 'many', 'too many', 'yes', '1', '2', '4']));
test('functions take and give vectors', () => says(`var home = (1, 2, 3)
fn turned(v) { return (v.z, v.y, -v.x) }
fn mid(a, b, t = 0.5) { return a + (b - a) * t }
fn put(p) { self.pos = p }
fn far(v) { return sqrt(v.x * v.x + v.y * v.y + v.z * v.z) }
fn up(v, n) { if n == 0 { return v } return up(v + (0, 1, 0), n - 1) + (1, 0, 0) }
fn show(v) { log("{v.x} {v.y} {v.z}") }
fn two() { game.calls++; return 2 }
on start {
  show(turned(home)); show(turned(turned(home))); show(mid((0, 0, 0), (2, 4, 6))); show(mid((0, 0, 0), (2, 4, 6), 1))
  put(home); log(self.z); log(far((3, 4, 0))); show(up(home, 3))
  var v = turned(home) + turned((1, 1, 1)); show(v)
  self.pos = turned(self.pos); show(self.pos); log(turned(home).z)
  show(home * two()); log(game.calls)
  if turned(home).x > 2 { put((7, 7, 7) - turned(home) * two()) }
  show(self.pos); log(game.calls)
}`, ['3 2 -1', '-1 2 -3', '1 2 3', '2 4 6', '3', '5', '4 5 3', '4 3 -2', '3 2 -1', '-1', '2 4 6', '1', '1 3 9', '2']));
const ENEMY = 'prop hp = 3\nvar bag = [4, 5]\nvar home = self.pos\nconst name = "E"\non update { if hp < 0 { log("{name} {hp}"); hp = 100 } }';
test('variables of other objects, known now or only during the game', () => says(`var mine = 1
on start {
  $E1.hp -= 1; log($E1.hp); log($E1.name); $E1.bag.push(6); log($E1.bag[2] + $E1.bag.length); log($E2.home.x)
  for e in all("Enemy") { e.hp *= 2 }
  for e in all("Enemy") { log(e.hp++) }
  self.mine++; log(mine)
  $E2.hp = -7
}`, ['2', 'E', '9', '2', '4', '6', '2', 'E -7'], 3, [cube('E1', 1, ENEMY, { tag: 'Enemy' }), cube('E2', 2, ENEMY, { tag: 'Enemy' })]));
test('what is spawned can be given its values at once', () => says(`on start {
  var b = spawn("B", (1, 2, 3)); b.power = 9; b.power++
  var c = spawn("B", (4, 5, 6)); log(c.power); log(c.from)
}`, ['2', '4', 'born 10 1', 'born 2 4'], 3, [cube('B', 0, 'var power = 2\nvar from = self.x\non start { log("born {power} {from}") }', { copies: 3 })]));
test('messages carry values', () => says(`on start { send "hit", 5, "axe"; send "hit"; send "at", self.pos; send "count", 3 }
on message "count" (n) { var k = n * 10; if n > 0 { send "count", n - 1 } log(k) }`, ['5 axe', '0 0', '0 5 0', '0', '10', '20', '30'], 3,
  [cube('T', 0, 'on message "hit" (n, how) { log("{n} {how}") }\non message "at" (x, y, z) { log("{x} {y} {z}") }')]));
test('wait: the event goes on later, with its variables', () => says(`on start {
  var list = [7, 8]
  for i in 0..3 { if i == 1 { continue } wait 0.02; log("i{i}") }
  var n = 0
  while true { wait 0; n++; if n == 3 { break } }
  log(n)
  for v in list { wait 0; log(v) }
  for e in all("Enemy") { wait 0; log(e.x) }
  match n { 3 { wait 0; log("three") } }
  repeat 2 { var n = 5; n++; wait 0; log(n) }
  if n == 3 { wait 0; log(n); return }
  log("never")
}`, ['i0', 'i2', '3', '7', '8', '1', '2', 'three', '6', '6', '3'], 26, [cube('E1', 1, '', { tag: 'Enemy' }), cube('E2', 2, '', { tag: 'Enemy' })]));
test('wait: how events begin again', () => says(`var k = 0
on update { log("u"); wait 100 }
on message "again" (n) { log("a{n}"); wait 0; log("b{n}"); if n < 3 { send "again", n + 1 } }
on start { send "again", 1; send "again", 2 }`, ['a1', 'a2', 'b2', 'u', 'a3', 'b3'], 6));
test('wait in a state stops with it', () => says(`state A { on enter { log("A"); wait 0.15; log("late"); become B } on update { if game.t++ == 0 { become B } } }
state B { on enter { log("B"); wait 0.3; become C } }
state C { on enter { log("C") } }`, ['A', 'B', 'C'], 16));
test('after in a loop counts every time', () => says('on start { repeat 3 { after 0.03 { log("x") } } after 0.05 { log("y") } }', ['x', 'x', 'x', 'y'], 6));
test('the strokes of each letter are whole points', () => { for (const [ch, s] of Object.entries(STROKES)) for (const p of s.split(' ')) assert.equal(p.length % 2, 0, `${ch}: ${p}`); });
test('properties given to an object in Details: every script can read and change them', () => {
  const vars = [{ name: 'hp', type: 'number', value: 7 }, { name: 'title', type: 'text', value: 'a {b} "c"' }, { name: 'open', type: 'yes', value: true }, { name: 'dye', type: 'color', value: '#ff0000' }];
  return says(`on start {
  log(self.hp); self.hp -= 2; log(self.hp); log(self.title); if self.open { log("open") }; self.color = self.dye
  log($Box.hp); $Box.hp++; for e in all("Target") { e.hp *= 2; log(e.hp) }
  var c = spawn("Copy"); c.hp += 1; log(c.hp)
}`, ['7', '5', 'a {b} "c"', 'open', '-1.5', '-1', '40'].concat('21'), 3, [cube('Me2', 9, null), cube('Box', 3, null, { tag: 'Target', vars: [{ name: 'hp', type: 'number', value: -1.5 }] }), cube('Post', 5, null, { tag: 'Target', vars: [{ name: 'hp', type: 'number', value: 20 }] }), cube('Copy', 7, null, { copies: 2, vars: [{ name: 'hp', type: 'number', value: 20 }] })].concat([{ mine: vars }]));
});
test('mistakes are explained', () => {
  const E = [cube('E1', 1, ENEMY)];
  fails('on start { 5++ }', /needs a variable/); fails('on start { self.pos++ }', /single number/); fails('const c = 1\non start { c++ }', /constant/); fails('var s = "a"\non start { s++ }', /is a text/);
  fails('fn f() { wait 1 }\non start { f() }', /in a function/); fails('on gui { wait 1 }', /every frame/);
  fails('on start { match 1 { } }', /at least one case/); fails('on start { match 1 { else { } 2 { } } }', /has to be the last/);
  fails('fn f(p) { self.pos = p }\non start { f((1, 2, 3)); f(4) }', /needs a vector/); fails('fn f(n) { if n > 1 { return (1, 2, 3) } return 1 }\non start { self.pos = f(1) }', /returns a vector in another place/);
  fails('on start { log($E1.mana) }', /no script has a variable/, E); fails('var z1 = 1\non start { log($E1.z1) }', /scripts of "E1" have no variable/, E); fails('on start { $E1.name = "x" }', /constant/, E);
  fails('on start { for e in all("E1") { log(e.bag[0]) } }', /is a list/, E); fails('on start { log($E1.home) }', /vector/, E);
});
