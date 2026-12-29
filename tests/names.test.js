// Names in the scripts: definition, uses, rename and search; and the variables shown while playing.
import test from 'node:test'; import assert from 'node:assert/strict'; import { unzipSync, strFromU8 } from 'fflate';
import { Names, callAt, searchText } from '../src/lang/names.js'; import { watched, say, meant } from '../src/editor/live.js'; import { exportSb3 } from '../src/engine/game.js'; import { levelNames } from '../src/engine/levels.js';
import * as T from '../src/engine/templates.js'; import * as L from '../src/sector/levels.js';
const A = `prop speed = 4
var hp = 3 // hp is not speed
fn hurt(much, who = pick(hp, 2)) { hp -= much  return hp <= 0 }
on start { for i in 0..3 { log("hp {hp} of {self.hp}, i {i}") }  var i = 9  game.coins = i }
on message "hit" (much) { if hurt(much) { restart() } }
state Run { on enter { var hp = 1  log(hp) } }`, B = `on touch "Enemy" { other.hp -= 1  $Foe.hp = game.coins }\nvar wait2 = "game.coins hp"`, C = 'var hp = 1';
const at = (s, t, n = 0) => { let i = -1; while (n-- >= 0) i = s.indexOf(t, i + 1); return i; }, src = { 'a.as': A, 'b.as': B };
const lines = (N, m, S = src) => N.uses(m).map(u => `${u.unit[0]}${S[u.unit].slice(0, u.from).split('\n').length}`);
test('a name is found where it is declared, with its blocks', () => {
  const N = new Names(src); assert.equal(N.find('a.as', at(A, '{hp}') + 1).kind, 'script'); assert.equal(N.find('a.as', at(A, 'hp {')), null);
  const hp = N.find('a.as', at(A, 'hp = 3')); assert.equal(hp.at.from, at(A, 'hp = 3')); assert.deepEqual(lines(N, hp), ['a2', 'a3', 'a3', 'a3', 'a4', 'a4', 'b1', 'b1']);
  const inner = N.find('a.as', at(A, 'log(hp)') + 4); assert.equal(inner.kind, 'local'); assert.deepEqual(lines(N, inner), ['a6', 'a6']);
  assert.deepEqual(lines(N, N.find('a.as', at(A, 'hurt(much)'))), ['a3', 'a5']); assert.deepEqual(lines(N, N.find('a.as', at(A, 'much,'))), ['a3', 'a3']); assert.deepEqual(lines(N, N.find('a.as', at(A, '(much) {') + 1)), ['a5', 'a5']);
  assert.deepEqual(lines(N, N.find('a.as', at(A, 'i in'))), ['a4', 'a4']); assert.deepEqual(lines(N, N.find('b.as', at(B, 'coins'))), ['a4', 'b1']); assert.equal(N.find('a.as', at(A, 'restart')), null); assert.equal(N.find('b.as', at(B, '"game.coins') + 7), null);
});
test('other scripts with the same name are not taken for this one', () => {
  const S = { ...src, 'c.as': C }, N = new Names(S, n => n === 'Foe' ? ['c.as'] : null), u = N.uses(N.find('a.as', at(A, 'hp = 3'))); assert.deepEqual(u.filter(x => x.unit === 'b.as').map(x => x.sure), [false]);
  assert.deepEqual(N.uses(N.find('c.as', 5)).map(x => [x.unit, x.sure]), [['b.as', false], ['b.as', true], ['c.as', true]]);
});
test('names that cannot be given are refused', () => {
  const N = new Names(src), hp = N.find('a.as', at(A, 'hp = 3')); assert.equal(N.refuse(hp, 'health'), ''); for (const w of ['2x', 'while', 'clamp', 'pos', 'speed', 'hp', 'a b']) assert.ok(N.refuse(hp, w), w); assert.ok(N.refuse(N.find('b.as', at(B, 'coins')), 'coins'));
});
test('the call at the cursor', () => {
  const c = s => { const p = s.indexOf('|'), r = callAt(s.replace('|', ''), p); return r && r.name + r.index; };
  assert.equal(c('x = clamp(|'), 'clamp0'); assert.equal(c('x = clamp(a, (1, 2, 3), |'), 'clamp2'); assert.equal(c('spawn("B", (1, |2, 3))'), 'spawn1'); assert.equal(c('f(g(1, 2), "a, b", |)'), 'f2'); assert.equal(c('fn f(a, |)'), null); assert.equal(c('if (a |)'), null); assert.equal(c('f(1) |'), null); assert.equal(c('text("a {round(x, |1)}", 2)'), 'round1'); assert.equal(c('play("di|'), 'play0');
});
test('search in all the scripts', () => { const r = searchText(src, 'COINS'); assert.deepEqual(r.map(x => x.unit + x.line), ['a.as4', 'b.as1', 'b.as2']); assert.match(r[0].row, /^on start/); assert.deepEqual(searchText(src, ' '), []); });
test('the variables shown while playing are the ones of the scripts', () => {
  for (const g of [T.coinGame(), T.arenaGame(), L.vaultGame()]) {
    const p = JSON.parse(strFromU8(unzipSync(exportSb3(g).data)['project.json'])), t = p.targets.at(-1), all = new Map(p.targets.flatMap(q => [...Object.values(q.variables), ...Object.values(q.lists)])), w = watched([...all.keys()], { objects: g.objects, scripts: g.assets.scripts });
    assert.equal(w[0].group, 'game'); const P = w.find(x => x.group === 'Player'); assert.ok(P.rows.some(r => r.name === 'fall'), g.name); assert.ok(!w.some(x => x.rows.some(r => /[.$]/.test(r.name))));
    const o = g.objects.find(q => q.name === 'Player'), n = P.rows[0].object - 1; assert.ok(['oX', 'iX'].some(k => all.has(k)), t.name); assert.equal(all.get('iX')[n], o.x);
  }
  const g = T.coinGame(); assert.equal(levelNames(g).length, 1);
  assert.deepEqual(watched(['Two/A.v$x', 'Two/A.v$y', 'Two/A.v$z', 'A.v$x'], { title: 'Two/', scripts: { s: 'var v = (1, 2, 3)' }, objects: [{ name: 'A', id: 'a', scripts: [{ asset: 's' }] }] })[0].rows[1].keys, ['Two/A.v$x', 'Two/A.v$y', 'Two/A.v$z']);
});
test('values as they are shown and written', () => { assert.equal(say(1 / 3), '0.333'); assert.equal(say([1, 2.5, '3']), '(1, 2.5, 3)'); assert.equal(say('Bob'), 'Bob'); assert.equal(say(true), 'true'); assert.equal(meant('5', 3), 5); assert.equal(meant('Bob', 'x'), 'Bob'); assert.equal(meant('false', true), false); assert.equal(meant('', 'x'), ''); });
