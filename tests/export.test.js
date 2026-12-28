import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { decodePng, Picture } from '../src/engine/raster.js';
import { loadVM } from './helpers.js';

const o = (name, pos, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const scr = (...names) => ({ scripts: names.map(asset => ({ asset, props: {} })) });
const scene = (objects, scripts = {}) => { const g = blankGame(); g.settings = { ...g.settings, bake: { shadows: false } }; g.world = { render: { adapt: false, lod: 0 } }; g.objects = objects; g.assets.scripts = scripts; return g; };
const only = (src, more = []) => scene([o('G', [0, 0, 0], { mesh: 'empty', ...scr('g.as') }), ...more], { 'g.as': src });
const run = async (g, frames = 3) => { const p = exportSb3(g, { quick: true }), vm = await loadVM(p.data); vm.greenFlag(); for (let i = 0; i < frames; i++) vm.runtime._step(); const V = {}; for (const t of vm.runtime.targets) if (t.isStage || t.getName() === 'Game') for (const v of Object.values(t.variables)) V[v.name] = v.value; return { p, V, log: (V.console || []).map(String) }; };
const hex = (img, x, y) => { const p = decodePng(Uint8Array.from(atob(img.data), c => c.charCodeAt(0))), i = ((p.h - 1 - y) * p.w + x) * 4; return p.px[i + 3] < 128 ? '' : '#' + [...p.px.subarray(i, i + 3)].map(v => v.toString(16).padStart(2, '0')).join(''); };

test('variables, lists and game values that were worked out at export are in the game, and the code is not', async () => {
  const src = `prop many = 5
var squares = []
var words = ["a", "b"]
var total = 0
var at = (0, 0, 0)
fn twice(n) { return n * 2 }
fn deep(n = 3) { if n <= 0 { return 0 } return n + deep(n - 1) }
on export {
  for i in 1..=many { squares.push(twice(i ** 2)); if i == 2 { continue } total += i }
  words[1] = "z{many}"
  words.push(deep())
  at = (1, 2, 3) * 2
  game.best = -7 % 5
  game.name = "Ada"
  match total { 13 { total += 0.5 } else { total = 0 } }
}
on start { log("{squares[0]} {squares[1]} {squares[2]} {squares[3]} {squares[4]}"); log("{words[0]} {words[1]} {words[2]}"); log(total); log(at.x + at.z); log("{game.best} {game.name}"); total += 1; log(total) }`;
  const { p, log } = await run(only(src)), blocks = buildGame(only(src), { quick: true }).blockCount; assert.deepEqual(log, ['2 8 18 32 50', 'a z5 6', '13.5', '8', '3 Ada', '14.5']); assert.ok(blocks < buildGame(only(src.replace('on export', 'on start')), { quick: true }).blockCount); assert.ok(p.stats);
});
test('the same numbers by chance each time, others with another seed', () => {
  const said = s => buildGame(only(`on export {\n${s}\nlog(random(0, 1))\nlog(randomInt(1, 3))\n}`), { quick: true }).made.said.map(l => l.text).join(); assert.equal(said(''), said('')); assert.equal(said('seed(4)'), said('seed(4)')); assert.notEqual(said('seed(4)'), said('seed(5)'));
});
test('objects are moved, changed, removed and placed, with what is attached to them', async () => {
  const g = only(`on export {
  for t in all("Tree") { t.color = #ff0000 }
  var c = place("Tree", (5, 0, 5), 90)
  c.scale = 2
  $Gone.destroy()
  $Hut.y = heightAt(3, 3)
  for i in 0..=2 { place($Tree, (i * 4 - 20, 0, 0)) }
  log(count("Tree"))
}
on start { log(count("Tree")) }`, [o('Tree', [0, 0, 0], { mesh: 'cone' }), o('Leaf', [0, 1, 1], { parent: 'Tree' }), o('Gone', [9, 9, 9]), o('Hut', [3, 50, 3]), o('Hill', [3, 1, 3], { sx: 6, sy: 4, sz: 6, solid: true })]);
  const before = JSON.stringify(g), p = buildGame(g, { quick: true }); assert.equal(JSON.stringify(g), before, 'the project is the same as before'); assert.equal(p.stats.placed, 8); assert.equal(p.made.said[0].text, '5');
  const { log, V } = await run(g); assert.deepEqual(log, ['5']); assert.ok(V); const { atExport } = await import('../src/engine/atexport.js'), { levelsOf } = await import('../src/engine/levels.js'), objs = atExport(g, levelsOf(g)).levels[0].objects, at = n => objs.find(q => q.name === n); assert.equal(at('Hut').y, 3); assert.equal(at('Gone'), undefined); assert.equal(at('Tree 2').sx, 2); assert.equal(at('Tree 2').color, '#ff0000'); const leaf = objs.find(q => q.parent === at('Tree 2').id); assert.ok(Math.abs(leaf.x - 6) < 1e-3 && Math.abs(leaf.z - 5) < 1e-3, JSON.stringify(leaf));
});
test('pictures: shapes, other pictures, the map from above; used by sprites, textures and image()', async () => {
  const g = only(`on export {
  newImage("Base", 20, 20, #0000ff)
  drawRect(0, 0, 10, 10, #ff0000)
  newImage("Map", 60, 40)
  drawMap(0, 0, 30)
  drawImage("Base", 40, 0, 20)
  drawCircle(5, 35, 4, #00ff00)
  log(pixelAt(5, 35))
  newTexture("Spots", #ffffff)
  drawRect(0, 0, 32, 16, #123456)
}
on gui { image("Map", 100, 80); image("Base", 0, 0, 40) }`, [o('Floor', [0, -1, 0], { sx: 10, sy: 1, sz: 10, color: '#808080' }), o('Box', [2, 3, 2], { sx: 2, sy: 1, sz: 2, color: '#ffff00' }), o('Card', [0, 1, 0], { mesh: 'sprite', picture: 'Base' }), o('Wall', [0, 0, 9], { texture: 'Spots' })]);
  const { p, V } = await run(g), I = p.made.images; assert.equal(p.made.said[0].text, '#00ff00'); assert.equal(hex(I.Map, 5, 35), '#00ff00'); assert.equal(hex(I.Map, 42, 3), '#ff0000'); assert.equal(hex(I.Map, 58, 17), '#0000ff'); assert.equal(hex(I.Map, 0, 0), ''); assert.equal(hex(I.Map, 25, 15), '#808080'); assert.equal(hex(I.Map, 34, 24), '#ffff00'); assert.equal(p.made.textures.Spots.pixels.length, 1024); assert.equal(p.made.textures.Spots.pixels[1023], '#123456'); assert.equal(p.made.textures.Spots.pixels[0], '#ffffff'); assert.ok(V.hudC.filter(v => +v > 0).length === 2);
});
test('rooms: map, heights, colors, and things placed in them', async () => {
  const g = blankLevel(); g.map.rooms = [{ id: 'a', name: 'A', floor: 0, ceiling: 3, light: 1, wall: 'brick', wallColor: '#a06040', floorColor: '#204060', points: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { id: 'b', name: 'B', floor: 1, ceiling: 4, light: 1, wall: 'brick', wallColor: '#a06040', floorColor: '#206020', points: [[10, 0], [20, 0], [20, 10], [10, 10]] }]; g.map.portals = [];
  g.objects = [{ ...g.objects[0], id: 'g', name: 'G', x: 2, z: 2, scripts: [{ asset: 'g.as', props: {} }] }, { id: 'k', name: 'Key', tag: '', picture: 'key', x: 3, y: 0, z: 3, ry: 0, sx: 0.5, sy: 0.5, solid: false, visible: true, scripts: [] }]; g.assets.scripts = { 'g.as': 'on export {\n  room("B").floorColor = #ff00ff\n  var r = roomAt(15, 5)\n  log(r == room("B"))\n  place("Key", (15, heightAt(15, 5), 5))\n  newImage("Plan", 40, 20)\n  drawMap(10, 5, 20)\n}\non start { log($"Key 2".y) }' };
  const { p, log } = await run(g); assert.deepEqual(log, ['1']); assert.ok(['true', '1'].includes(p.made.said[0].text)); assert.equal(hex(p.made.images.Plan, 10, 10), '#204060'); assert.equal(hex(p.made.images.Plan, 30, 10), '#ff00ff');
});
test('all the levels, and pictures of the last export are not kept', async () => {
  const g = only('on export { newImage("One", 4, 4, #ffffff); game.n += 1 }\non start { log("{level} {game.n}") }'); g.levels = [{ id: 'a', name: 'A', data: null }, { id: 'b', name: 'B', data: { settings: g.settings, objects: [o('G', [0, 0, 0], scr('h.as'))] } }]; g.assets.scripts['h.as'] = 'on export { game.n += 10; drawIt() }\nfn drawIt() { newImage("Two", 4, 4) }';
  const { p, log } = await run(g); assert.deepEqual(log, ['1 11']); assert.deepEqual(Object.keys(p.made.images), ['One', 'Two']); g.assets.images = { ...p.made.images, Old: { ...p.made.images.One } }; assert.deepEqual(Object.keys(buildGame(g, { quick: true }).made.images), ['One', 'Two']);
});
test('errors have the place, and say what to do', () => {
  const bad = (src, re, line) => assert.throws(() => buildGame(only(src), { quick: true }), e => { assert.match(e.message, re); if (line) assert.equal(e.line, line); return true; }, src);
  bad('on export {\n  while true { }\n}', /never ends/, 2); bad('on export {\n  spawn("G")\n}', /only while the game is running/, 2); bad('on export { wait 1 }', /no time passes/); bad('on export { after 1 { } }', /later in on export/); bad('state A { on export { } }', /outside the states/); bad('on export {\n  var l = [1]\n  l[4] = 2\n}', /no place 4/, 3);
  bad('on export {\n  place("Nope", (0, 0, 0))\n}', /no object called "Nope"/, 2); bad('on export { drawRect(0, 0, 1, 1, #ffffff) }', /newImage/); bad('on export { newImage("tree", 9, 9) }', /already has/); bad('on export { newImage("a", 900, 9) }', /480/); bad('on update { drawCircle(1, 1, 1, #ffffff) }', /on export/); bad('on export { log(nobody) }', /"nobody" does not exist/); bad('on export { log(self.nope) }', /no "\.nope"/); bad('on gui { image("Nope", 0, 0) }', /no picture called/); bad('fn f() { f() }\non export { f() }', /too many times/); bad('on export { send "x" }', /only while/);
});
test('drawing keeps what is under it, and transparent stays transparent', () => { const c = new Picture(4, 4); c.poly([[0, 0], [2, 0], [2, 4], [0, 4]], [255, 0, 0]); c.poly([[0, 0], [4, 0], [4, 4], [0, 4]], [0, 0, 255], 0.5); const p = c.small().px; assert.deepEqual([p[0], p[2], p[3]], [127, 127, 255].map((v, i) => p[[0, 2, 3][i]])); assert.ok(Math.abs(p[0] - 128) < 3); assert.ok(Math.abs(p[15] - 128) < 3 && p[14] > 250); });
