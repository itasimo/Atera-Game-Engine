// Types, and what is under the mouse in the code.
import test from 'node:test'; import assert from 'node:assert/strict';
import { checkTypes } from '../src/lang/types.js'; import { hoverAt } from '../src/lang/hover.js'; import { docOf, SIGNATURES, PROPERTIES } from '../src/lang/docs.js'; import { API } from '../src/lang/api.js'; import { parseAteraScript } from '../src/lang/aterascript.js';
import * as T from '../src/engine/templates.js'; import * as L from '../src/sector/levels.js'; import { tryExport } from '../src/engine/check.js';
const bad = (src, more = {}) => checkTypes({ 'a.as': src, ...more }).map(p => `${p.line}: ${p.message}`), one = (src, re, more) => { const b = bad(src, more); assert.equal(b.length, 1, JSON.stringify(b)); assert.match(b[0], re); }, on = s => `on update {\n${s}\n}`;
test('a variable keeps the type of its first value', () => {
  one('var speed = 3\non start {\n  speed = "fast"\n}', /^3: "speed" is a number \(line 1\), so it cannot become a text/); one('prop hp = 3\non start { self.hp = "x" }', /"self.hp" is a number/); one(on('var a = "x"\na = 5'), /write "\{value\}"/); one(on('var a = 1\na += "x"'), /cannot become a text/);
  one('var a = 1\non start { wait 1\n a = "x" }', /cannot become/); one(on('for c in all("Coin") { var n = c * 2 }'), /needs a number/);
});
test('types that are written count, and any turns the check off', () => {
  one('var a: text = 5', /declared as a text/); one('fn f(a: number): text { return a }', /f\(\) gives a text/); one(`fn f(a: number) { log(a) }\n${on('f("x")')}`, /f\(\): "a" is a number, but this is a text/); one(`/** Hits.\n * @param {number} a how much */\nfn f(a) { log(a) }\n${on('f("x")')}`, /"a" is a number/); one(`/** @returns {number} */\nfn f() { return "a" }`, /gives a number/);
  assert.deepEqual(bad('var a: any = 5\nvar b\non start { a = "x"\n b = 1\n b = "x" }'), []); assert.throws(() => parseAteraScript('var a: banana = 1'), /Expected a type/); assert.throws(() => parseAteraScript('var a: number = (1, 2, 3)'), /is a vector/); assert.throws(() => parseAteraScript('var a: vector = 1'), /declared as a vector/);
  assert.equal(bad(`fn f(a: vector): vector { return a * 2 }\n${on('self.pos = f(self.pos)')}`).length, 0);
});
test('functions of the engine, properties and shared variables', () => {
  one(on('self.x = clamp("a", 0, 1)'), /clamp\(\): "value" is a number, but this is a text/); one(on('self.x = "a"'), /"self.x" is a number/); one(on('self.visible = "no"'), /true or false/); one(on('self.lookAt($Player)'), /add \.pos/); one(on('var a = $Player\nlog(a - 1)'), /needs a number, but this is an object/); one(on('if self.x < "3" { log(1) }'), /compares/);
  one('on start { game.coins = 0 }', /"game.coins" is a number \(a.as, line 1\)/, { 'b.as': 'on start { game.coins = "none" }' }); one('var hp = 3', /"other.hp" is a number/, { 'b.as': 'on touch "Enemy" { other.hp = "x" }' });
});
test('what is right, or not certain, is left alone', () => {
  assert.deepEqual(bad(`var target = 0\nvar on = false\nvar tint = #ff0000\nvar list = [1, 2]\nvar name = ""\n${on('target = spawn("Bullet", self.pos, self.yaw)\non = self.x > 2\non = 1\ntint = "#00ff00"\nname = "a" + 3\nname += 5\nlist.push("a")\nlist[1] = "b"\nself.x += on\nvar v = self.pos\nv.x = 3\nself.color = tint\ntext(5, 0, 0, 14, #ffffff)\nvar code = ask("?")\nvar n = code * 2\nself.walkTo($Player, 3)\nself.walkTo((1, 2, 3), 3)\ntarget = 0')}`), []);
  assert.deepEqual(bad('var hp = 1', { 'b.as': 'var hp = "a"', 'c.as': 'on start { $P.hp = "x"\n $P.hp = 2 }' }), []);
  for (const [n, f] of [...Object.entries(T), ...Object.entries(L)]) if (/(Game|Level)$/.test(n) && f.length === 0) { const g = f(); for (const d of [g, ...(g.levels || []).map(l => l.data).filter(Boolean)]) if (d.assets?.scripts) assert.deepEqual(checkTypes(d.assets.scripts), [], n); }
  const g = T.blankGame(); g.assets.scripts = { 'a.as': 'var a = 1\non start { a = "x" }' }; const r = tryExport(g); assert.equal(r.problems.length, 1); assert.equal(r.result, null);
});
test('under the mouse: arguments, an example, how to set it, and the comments of the user', () => {
  const src = '/** Takes health away.\n * @param {number} much how much\n * @param who who did it\n * @returns {bool} is it over?\n */\nfn hurt(much, who = 0) {\n  hp -= much\n  return hp < 1\n}\nvar hp: number = 3\nvar way = (0, 0, 1)\non update {\n  self.x = clamp(self.x, 0, 1)\n  self.pos = way\n  hurt(1)\n  $Foe.speed = 1\n  camera.follow(self, 1, 1, 1)\n  log("clamp")\n}', at = (w, k = 0) => { let i = -1; for (let n = 0; n <= k; n++) i = src.indexOf(w, i + 1); return hoverAt(src, i + 1, 'a.as', { 'foe.as': '/** Units a second. */\nprop speed = 4' }); };
  const c = at('clamp'); assert.equal(c.title, 'clamp(value: number, low: number, high: number): number'); assert.equal(c.params[1].text, 'the least it can be'); assert.match(c.example, /becomes -5/);
  assert.match(at('pos').set, /self\.pos = \(0, 2, 5\)/); const f = at('hurt', 1); assert.equal(f.title, 'fn hurt(much: number, who?: number): bool'); assert.equal(f.text, 'Takes health away.'); assert.equal(f.params[0].text, 'how much'); assert.match(f.params[1].text, /who did it/); assert.equal(f.returns, 'is it over?');
  assert.equal(at('hp -').title, 'var hp: number = 3'); assert.match(at('way', 1).title, /way: vector/); const s = at('speed'); assert.equal(s.title, 'prop speed: number = 4'); assert.equal(s.unit, 'foe.as'); assert.equal(s.text, 'Units a second.'); assert.match(at('follow').title, /camera\.follow\(target: object/); assert.match(at('update').title, /on update/); assert.equal(at('clamp', 1), null);
});
test('everything the editor suggests is explained, and the examples can be read', () => {
  for (const [, l] of API) for (const [n, snippet] of l) { const d = docOf(n); assert.ok(d, n); if (/^[\w.]+\(/.test(snippet || '')) assert.ok(SIGNATURES[n], n + ' has no signature'); }
  for (const [n, p] of Object.entries(PROPERTIES)) if (p[2]) assert.doesNotThrow(() => parseAteraScript(on(p[2])), n);
});
