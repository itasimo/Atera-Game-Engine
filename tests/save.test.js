import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const make = (src, extra = {}) => { const g = blankGame(); g.objects[1].scripts = [{ asset: 'T.as', props: {} }]; g.assets.scripts['T.as'] = src; return { ...g, ...extra }; };
const start = async (g, user = '') => {
  const vm = await loadVM(exportSb3(g, { quick: true }).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); };
  vm.postIOData('userData', { username: user }); const all = {}; for (const t of [...vm.runtime.targets].reverse()) for (const v of Object.values(t.variables)) all[v.name] = v;
  return { vm, all, go: () => vm.greenFlag(), step: (n = 1) => { for (let i = 0; i < n; i++) vm.runtime._step(); }, log: () => all.console.value.map(String) };
};
test('save: a code gives back its numbers, and a wrong one is refused', async () => {
  const r = await start(make(`on start {
  var c = saveCode(12, 0, -7, 3.25, -0.5, 123456)
  log(c)
  for i in 1..8 { log(readCode(c, i)) }
  log(validCode(c))
  log(validCode("123 456"))
  log(validCode(""))
  log(validCode("hello"))
  log(saveCode(1))
  log(validCode("{c}1"))
}`)); r.go(); r.step(2); const l = r.log(), code = l[0]; assert.match(code, /^\d+$/); assert.equal(code.slice(3), '212' + '10' + '0117' + '023325' + '03250' + '6123456');
  assert.deepEqual(l.slice(1, 8).map(Number), [12, 0, -7, 3.25, -0.5, 123456, 0]); assert.deepEqual(l.slice(8, 12), ['true', 'false', 'false', 'false']); assert.equal(l[12].length, 5); assert.equal(l[13], 'false');
  let wrong = 0; const say = `on start { log(validCode("X")) }`; for (const k of [3, 5, 9]) { const bad = code.slice(0, k) + (+code[k] + 1) % 10 + code.slice(k + 1); const q = await start(make(say.replace('X', bad))); q.go(); q.step(2); if (q.log()[0] === 'false') wrong++; } assert.equal(wrong, 3);
});
test('save: ask() waits for the answer and the game goes on after it', async () => {
  const r = await start(make('var n = 0\non start { log("hi {ask("Name?")}") }\non update { n += 1 }')); let asked = null; r.vm.runtime.on('QUESTION', q => { if (q !== null) asked = q; }); r.go(); r.step(3); assert.equal(asked, 'Name?'); assert.equal(r.log().length, 0);
  r.vm.runtime.emit('ANSWER', 'Bob'); await new Promise(ok => setTimeout(ok, 5)); r.step(3); assert.deepEqual(r.log(), ['hi Bob']);
});
test('cloud: a record is a real cloud variable of the stage, written only when it changes', async () => {
  const g = make('var n = 0\non update {\n  n += 1\n  if n > cloud.best and n < 4 { cloud.best = n }\n  cloud.fixed = 5\n}'), p = buildGame(g, { quick: true }), vars = Object.values(p.json.targets[0].variables); assert.ok(vars.some(v => v[0] === '☁ best' && v[2] === true));
  const r = await start(g), sent = []; const io = r.vm.runtime.ioDevices.cloud, old = io.requestUpdateVariable; io.requestUpdateVariable = function (n, v) { sent.push([n, v]); return old.call(this, n, v); }; r.go(); r.step(12);
  assert.equal(+r.all['☁ best'].value, 3); assert.deepEqual(sent.map(([n]) => n).sort(), ['☁ best', '☁ best', '☁ best', '☁ fixed']);
  assert.throws(() => buildGame(make('on start { cloud.name = "Bob" }')), /only keep numbers/); assert.throws(() => buildGame(make(`on start {\n${Array.from({ length: 11 }, (_, i) => `cloud.v${i} = 1`).join('\n')}\n}`)), /10 cloud variables/);
});
test('cloud: the leaderboard keeps the best of each player, in order', async () => {
  const g = make('on update {\n  if game.points > 0 {\n    log(submitScore(game.points))\n    game.points = 0\n    for i in 1..6 { log("{topName(i)}:{topScore(i)}") }\n  }\n}'), r = await start(g, 'Zoe_1'); r.go(); r.step(1);
  const send = (who, v) => { r.vm.postIOData('userData', { username: who }); r.all.console.value.length = 0; r.all['game.points'].value = v; r.step(2); return r.log(); };
  assert.deepEqual(send('Zoe_1', 50), ['true', 'zoe_1:50', ':0', ':0', ':0', ':0']); assert.equal(r.all['☁ top 5'].value.length, 241); assert.deepEqual(send('ab-9', 70).slice(0, 3), ['true', 'ab-9:70', 'zoe_1:50']);
  assert.equal(send('ZOE_1', 40)[0], 'false'); assert.deepEqual(send('zoe_1', 99999999).slice(1, 4), ['zoe_1:99999999', 'ab-9:70', ':0']); assert.equal(send('', 80)[0], 'false');
  for (const [w, v] of [['12345678901234567890', 60], ['c', 10], ['d', 20]]) send(w, v); assert.deepEqual(send('e', 15), ['true', 'zoe_1:99999999', 'ab-9:70', '12345678901234567890:60', 'd:20', 'e:15']); assert.equal(send('f', 14)[0], 'false');
  const kept = r.all['☁ top 5'].value; r.vm.greenFlag(); r.step(2); assert.equal(r.all['☁ top 5'].value, kept, 'it stays after the green flag');
});
test('touch: the pad and the buttons on the screen are keys, and the mouse is free elsewhere', async () => {
  const src = 'on update { log("{key("w")} {key("left arrow")} {pressed("space")} {mouse.down}") }', r = await start(make(src, { touch: { on: true, buttons: [{ key: 'space', label: 'Jump' }] } })); r.go(); r.step(2);
  const at = (x, y, isDown) => { r.vm.postIOData('mouse', { x: x + 240, y: 180 - y, canvasWidth: 480, canvasHeight: 360, isDown }); r.step(1); return r.log().at(-1); };
  assert.equal(at(-176, -70, true), 'false false false true', 'hidden at first'); at(0, 0, false); at(0, -166, true); at(0, 0, false); assert.equal(+r.all['touch on'].value, 1);
  assert.equal(at(-176, -70, true), 'true false false false'); assert.equal(at(-220, -112, true), 'false true false false'); assert.equal(at(196, -138, true), 'false false true false'); assert.equal(at(196, -138, true), 'false false false false'); assert.equal(at(0, 0, false), 'false false false false'); assert.equal(at(0, 50, true), 'false false false true');
  const s = r.vm.runtime.targets.find(t => t.sprite.name === 'Buttons'); assert.equal(s.visible, true); assert.equal(s.currentCostume, 1); at(0, 0, false); at(0, -166, true); assert.equal(s.currentCostume, 0);
  const h = await start(make(src, { touch: { on: true, shown: true, hold: true, buttons: [] } })); h.go(); h.step(2); const m = (x, y, isDown) => { h.vm.postIOData('mouse', { x: x + 240, y: 180 - y, canvasWidth: 480, canvasHeight: 360, isDown }); h.step(1); return h.log().at(-1); }; m(-176, -70, true); assert.equal(m(0, 0, false).slice(0, 4), 'true'); m(-176, -112, true); assert.equal(m(0, 0, false).slice(0, 5), 'false');
});
