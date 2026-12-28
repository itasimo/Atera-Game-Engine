import test from 'node:test';
import assert from 'node:assert/strict';
import { Links, topmost } from '../src/editor/links.js';
import { copyTree } from '../src/engine/attach.js';
import { character } from '../src/engine/character.js';
let n = 0; const id = () => 'n' + n++, o = (name, x, y, z, e = {}) => ({ id: name, name, mesh: 'cube', x, y, z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#ffffff', scripts: [], ...e });
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.002, `${a} / ${b}`)), pos = q => [q.x, q.y, q.z];
test('links: what is attached follows, and what is moved by itself is attached from there', () => {
  const s = { objects: [o('Hand', 2, 0, 0, { parent: 'Arm' }), o('Body', 0, 0, 0), o('Arm', 1, 0, 0, { parent: 'Body' })], assets: {} }, l = new Links(id), [hand, body, arm] = s.objects; l.reset(s);
  body.ry = 90; l.follow(s); near(pos(hand), [0, 0, -2]); near(pos(arm), [0, 0, -1]); assert.equal(arm.ry, 90); hand.y = 1; l.follow(s); near(pos(hand), [0, 1, -2]); body.x = 5; l.follow(s); near(pos(hand), [5, 1, -2]);
  for (let i = 0; i < 400; i++) { body.ry += 7; body.rx += 3; l.follow(s); } body.ry = 90; body.rx = 0; l.follow(s); near(pos(hand), [5, 1, -2]); body.sx = 3; l.follow(s); assert.equal(arm.sx, 1); body.mesh = 'empty'; body.sx = 6; l.follow(s); near([arm.sx, arm.sz], [2, 2].map(v => Math.cbrt(v)).map((v, i) => i ? arm.sz : arm.sx));
  assert.deepEqual(topmost(s.objects, [hand, body]).map(q => q.id), ['Body']);
});
test('links: a group grows with what is in it', () => { const s = { objects: [o('G', 0, 0, 0, { mesh: 'empty' }), o('A', 1, 0, 2, { parent: 'G' })], assets: {} }, l = new Links(id); l.reset(s); Object.assign(s.objects[0], { sx: 2, sy: 3, sz: 4 }); l.follow(s); near(pos(s.objects[1]), [2, 0, 8]); near([s.objects[1].sx, s.objects[1].sy, s.objects[1].sz], [2, 3, 4]); });
test('links: change one copy of a prefab and the others change, in all levels, each where it is', () => {
  const l = new Links(id), first = character(id, { name: 'Man', pos: [0, 1, 0] }), s = { objects: [...first], assets: {} }; l.reset(s); l.make(s, first[0], 'Man'); assert.equal(s.assets.prefabs.Man.form.length, 7);
  const second = copyTree(s.objects, id); second[0].name = 'Man 2'; Object.assign(second[0], { x: 10, ry: 90 }); const other = { objects: copyTree(s.objects, id) }; other.objects[0].z = 50; s.objects.push(...second); // moved after it is there, as the editor does
  second[0].x = 0; second[0].ry = 0; l.follow(s); second[0].x = 10; second[0].ry = 90; l.follow(s); assert.equal(l.sync(s, () => [s, other]), null, 'a new copy changes nothing');
  const ids = s.objects.map(q => q.id), get = (d, root, name) => d.objects.find(q => q.name === name && q.parent === root); const head = get(s, first[0].id, 'Head'); head.color = '#00ff00'; head.z += 0.5; first[0].clips[1].length = 3; l.follow(s); assert.equal(l.sync(s, () => [s, other]), 'Man');
  const h2 = get(s, second[0].id, 'Head'), h3 = other.objects.find(q => q.name === 'Head'); assert.deepEqual([h2.color, h3.color], ['#00ff00', '#00ff00']); near(pos(h2), [10.5, head.y, 0]); assert.deepEqual(s.objects.map(q => q.id).sort(), ids.sort(), 'the same objects'); assert.equal(s.objects.find(q => q.name === 'Man 2').clips[1].length, 3);
  const pose = s.objects.find(q => q.name === 'Man 2').clips[1].keys[0].pose, arm = get(s, second[0].id, 'Left arm'); assert.ok(pose[arm.id], 'the poses are of its own parts'); assert.equal(l.sync(s, () => [s, other]), null, 'and then it is quiet');
  s.objects.push(o('Hat', 0, 2, 0, { parent: get(s, second[0].id, 'Head').id })); l.follow(s); l.sync(s, () => [s, other]); assert.equal(s.objects.filter(q => q.name === 'Hat').length, 2); assert.equal(other.objects.filter(q => q.name === 'Hat').length, 1); const gone = get(s, first[0].id, 'Torso'); s.objects = s.objects.filter(q => q !== gone); l.follow(s); l.sync(s, () => [s, other]); assert.equal([...s.objects, ...other.objects].filter(q => q.name === 'Torso').length, 0);
  const k = l.place(s, 'Man', [3, 1, 3], 'Man 3'); assert.equal(s.objects.filter(q => q.id === k || q.parent === k).length, 6); assert.equal(s.objects.length, 21);
});
