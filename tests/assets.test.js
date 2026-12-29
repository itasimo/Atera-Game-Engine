// The Assets page: what is painted is what importing gives, and materials.
import test from 'node:test'; import assert from 'node:assert/strict';
globalThis.addEventListener ||= () => {};
const { brush, line, flood, swap, reduce, colorsOf, toTexture, fromTexture, resize } = await import('../src/editor/pixels.js');
const { S, openScene, undo, addLevel, openLevel, levelData } = await import('../src/editor/state.js');
const { wear, changeMaterial, putMaterial, renameMaterial, materialOf, textureRenamed } = await import('../src/editor/materials.js');
const { blankGame } = await import('../src/engine/templates.js'); const { exportSb3, buildGame } = await import('../src/engine/game.js');
const N = 32 * 32, solid = c => Array(N).fill(c), cube = (id, extra) => ({ id, name: id, tag: '', mesh: 'cube', x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#111111', mobility: 'static', visible: true, scripts: [], ...extra });

test('brush, line, fill and change of color', () => {
  assert.deepEqual(brush(4, 4, 0, 0, 1, true), [0, 3]); assert.equal(brush(8, 8, 0, 0, 3).length, 4); assert.deepEqual(line(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]]);
  const px = ['a', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'a']; assert.deepEqual(flood(px, 3, 3, 0, 0, 'c'), ['c', 'c', 'b', 'c', 'b', 'a', 'b', 'a', 'a']); assert.equal(flood(px, 3, 3, 0, 0, 'a'), px); assert.deepEqual(swap(px, 'b', 'z').filter(c => c === 'z').length, 3);
  assert.deepEqual(resize(['a', 'b'], 1, 2, 3, 3), [null, null, null, null, 'a', null, null, 'b', null]);
});
test('a painted texture is like an imported one, and the game can use it', () => {
  const t = toTexture({ frames: [solid('#ff0000').fill('#00ff00', 0, 512), solid('#0000ff').fill(null, 0, 512)], size: 1.5, fps: 6 }); assert.equal(t.pixels.length, N); assert.equal(t.frames.length, 2); assert.equal(t.frames[1][0], '#000000'); assert.deepEqual(fromTexture(t).frames, t.frames); assert.ok(!('frames' in toTexture({ frames: [solid('#ff0000')] })));
  const g = blankGame(); g.assets.textures = { Mine: t }; g.objects.push(cube('A', { texture: 'Mine', mobility: 'static' })); assert.ok(exportSb3(g).data.length > 1000);
});
test('fewer colors', () => { const f = [Array.from({ length: N }, (_, i) => '#' + (i * 4000 % 0xffffff).toString(16).padStart(6, '0'))]; assert.ok(colorsOf(f).length > 12); assert.ok(colorsOf(reduce(f)).length <= 12); });
test('a material changes on everything that has it, in every level, and undo brings it back', () => {
  const g = blankGame(); g.objects = [cube('A'), cube('B'), cube('C')]; openScene(g); S.scene.assets.materials.Gold = { color: '#ffcc00', glow: true };
  putMaterial([S.scene.objects[0], S.scene.objects[1]], 'Gold'); addLevel('Two', levelData()); changeMaterial('Gold', { color: '#ff0000', texture: 'brick', glow: false });
  const look = () => S.scene.objects.filter(o => !o.camera).map(o => [o.color, o.texture, o.glow]); assert.deepEqual(look(), [['#ff0000', 'brick', undefined], ['#ff0000', 'brick', undefined], ['#111111', undefined, undefined]]);
  openLevel(0); assert.equal(S.scene.objects[1].texture, 'brick'); assert.ok(materialOf(S.scene.objects[0])); buildGame(S.scene);
  renameMaterial('Gold', 'Red'); assert.equal(S.scene.objects[0].material, 'Red'); renameMaterial('Red', null); assert.ok(!('material' in S.scene.objects[0])); assert.equal(S.scene.objects[0].color, '#ff0000');
  openScene(blankGame()); S.scene.assets.materials.M = { color: '#ffffff' }; S.scene.objects.push(cube('X')); putMaterial([S.scene.objects.at(-1)], 'M'); changeMaterial('M', { color: '#123456' }); undo(); assert.equal(S.scene.assets.materials.M.color, '#ffffff'); assert.equal(S.scene.objects.at(-1).color, '#ffffff');
  S.scene.assets.materials.M.texture = 'brick'; textureRenamed('brick', ''); assert.ok(!('texture' in S.scene.assets.materials.M));
});
test('a material in a prefab changes the prefab too', () => {
  const g = blankGame(); g.objects = [cube('A', { prefab: 'Box' }), cube('B', { prefab: 'Box' })]; openScene(g); S.scene.assets.materials.M = { color: '#00ff00' }; putMaterial([S.scene.objects[0]], 'M'); assert.equal(S.scene.objects[1].material, 'M');
  changeMaterial('M', { color: '#0000ff' }); assert.deepEqual(S.scene.objects.filter(o => !o.camera).map(o => o.color), ['#0000ff', '#0000ff']); assert.equal(S.scene.assets.prefabs.Box.form[0].rest.color, '#0000ff');
});
test('an animation of a character goes on another one, by the names of the parts', async () => {
  const { character } = await import('../src/engine/character.js'), { clipOnto } = await import('../src/engine/attach.js'); let i = 0; const id = () => 'q' + ++i, a = character(id, { name: 'A', pos: [0, 1, 0] }), b = character(id, { name: 'B', pos: [3, 1, 0] });
  const walk = a[0].clips.find(c => c.name === 'Walk'), c = clipOnto(walk, a.slice(1), b.slice(1)); assert.equal(c.keys.length, walk.keys.length); assert.deepEqual(Object.values(c.keys[1].pose), Object.values(walk.keys[1].pose)); assert.ok(Object.keys(c.keys[0].pose).every(k => b.some(q => q.id === k)));
  assert.equal(clipOnto(walk, a.slice(1), [cube('Rock')]), null); const g = blankGame(); b[0].clips = [c]; for (const q of [...a, ...b]) q.scripts = []; g.objects.push(...a, ...b); buildGame(g);
});
test('some pixels are selected, moved over others, and nothing is lost where the selection is empty', async () => {
  const { rectOf, takeOut, putDown } = await import('../src/editor/pixels.js'), w = 4, h = 3, px = ['a', null, 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
  assert.deepEqual(rectOf([1, 1], [-3, 0], w, h), { x: 0, y: 0, w: 2, h: 2 }); assert.equal(rectOf([5, 0], [7, 2], w, h), null);
  const { cut, rest } = takeOut(px, w, { x: 0, y: 0, w: 2, h: 2 }); assert.deepEqual(cut, ['a', null, 'e', 'f']); assert.deepEqual(rest, [null, null, 'c', 'd', null, null, 'g', 'h', 'i', 'j', 'k', 'l']);
  assert.deepEqual(putDown(rest, w, h, cut, 2, 2, 1), [null, null, 'c', 'd', null, null, 'a', 'h', 'i', 'j', 'e', 'f']); assert.deepEqual(putDown(rest, w, h, cut, 2, 0, 0), px); assert.deepEqual(putDown(rest, w, h, cut, 2, 9, 9), rest);
});
test('a picture loaded as the sky keeps its detail, and goes around as often as its shape asks', async () => {
  const { shrink, mean } = await import('../src/editor/images.js'), { turnsFor } = await import('../src/engine/sky.js');
  assert.deepEqual([[1920, 1080], [6000, 1000], [1000, 1000], [100, 3000]].map(q => turnsFor(...q)), [3, 1, 6, 12]);
  assert.equal(mean([255, 0, 0, 255, 0, 0, 255, 255]), '#800080'); assert.equal(mean([255, 0, 0, 0]), null);
  for (const [w, h] of [[4000, 3000], [8000, 1000], [6000, 1000]]) { const f = shrink('sky', w, h, false); assert.ok(w * f <= 1920 && w * h * f * f <= 600001); } assert.equal(shrink('sky', 800, 400, false), 1); assert.equal(shrink('screen', 960, 100), 0.5); assert.equal(shrink('sky', 960, 100, true), 0.5);
});
