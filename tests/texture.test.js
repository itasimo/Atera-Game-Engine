// Textures: what the pen draws on the faces of 3D objects, and textures that move, run in the real Scratch VM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame, lavaGame } from '../src/engine/templates.js';
import { rectangles, prepare, Texturer } from '../src/engine/texture.js';
import { PATTERNS, TEXELS, solidColor } from '../src/sector/textures.js';
import { cells, fewColors } from '../src/editor/images.js';
import { loadVM } from './helpers.js';

const D = Math.PI / 180, box = (extra = {}) => ({ id: 'w', name: 'Wall', tag: '', mesh: 'cube', x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 2, sy: 2, sz: 2, color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const cam = { x: 0, y: 0, z: -5, yaw: 0, pitch: 0, fov: 60, far: 60 }, F = 240 / Math.tan(30 * D);
/** A texture with one band: rows from..to of 32, in red on blue. */
const band = (from, to) => Array.from({ length: 1024 }, (_, i) => (i >> 5) >= from && (i >> 5) < to ? '#ff0000' : '#0000ff');
const scene = (objects, textures = {}, scripts = {}, camera = {}) => { const g = blankGame(); g.settings = { ...g.settings, sky: { enabled: false }, bake: { shadows: false }, fog: { enabled: false }, render: { adapt: false, stamps: false, lod: 0 }, camera: { ...cam, ...camera } }; g.objects = objects; g.assets = { ...g.assets, scripts, textures }; return g; };
/** Runs it, and gives the lines of the last frame: [x0, y0, x1, y1, color, size]. */
async function play(g, clock) {
  const vm = await loadVM(exportSb3(g).data), rt = vm.runtime, P = rt._primitives, old = { ...P }; let lines = [], now = [], from = null, color = '', size = 1;
  P.pen_clear = function (...a) { rt.requestRedraw(); lines = now; now = []; return old.pen_clear.apply(this, a); };
  P.pen_setPenColorToColor = function (a, u) { color = Number(a.COLOR); return old.pen_setPenColorToColor.call(this, a, u); }; P.pen_setPenSizeTo = function (a, u) { size = Number(a.SIZE); return old.pen_setPenSizeTo.call(this, a, u); };
  P.pen_penDown = function (a, u) { from = [u.target.x, u.target.y]; return old.pen_penDown.call(this, a, u); }; P.pen_penUp = function (a, u) { if (from) now.push([...from, u.target.x, u.target.y, color, size]); from = null; return old.pen_penUp.call(this, a, u); };
  if (clock) P.sensing_dayssince2000 = () => 9000 + clock.s / 86400; for (const t of rt.targets) t.blocks.resetCache(); vm.greenFlag();
  return n => { for (let i = 0; i < n; i++) rt._step(); return lines; };
}
const red = l => l.filter(s => (s[4] >> 16 & 255) > 60 && (s[4] & 255) < 30);

test('rectangles cover every pixel that is not the main color, with its color', () => {
  for (const name of ['brick', 'monitor', 'lava']) {
    const P = PATTERNS[name], px = Array.from({ length: 1024 }, (_, i) => String(P.at(i % 32, i >> 5, 0))), main = px[0], seen = new Array(1024).fill(main);
    for (const [a, b, c, d, k] of rectangles(px, 32, main)) for (let y = b; y < d; y++) for (let x = a; x < c; x++) { assert.equal(px[y * 32 + x], k); seen[y * 32 + x] = k; } assert.deepEqual(seen, px, name);
  }
});
test('every texture of the list can be used on 3D objects', () => {
  for (const [k, p] of Object.entries(PATTERNS)) { const t = prepare({ assets: { textures: {} } }, k, '#a08060'); if (k === 'plain') { assert.equal(t, null); continue; } assert.equal(t.levels.length, p.frames || 1, k); for (const l of t.levels) for (const r of l[2]) assert.ok(r[0] >= 0 && r[1] >= 0 && r[2] <= 1 && r[3] <= 1 && r[2] > r[0] && r[3] > r[1], k); }
});
test('a stroke is where the texture says, also in perspective', async () => {
  const lines = red((await play(scene([box({ texture: 'band' })], { band: { size: 2, pixels: band(8, 16) } })))(4)); assert.ok(lines.length, 'the band is there');
  // rows 8 to 16 of 32 from the top of a wall 2 units tall, 4 units away: from y 0.5 to y 0
  for (const [x0, y0, x1, y1, , s] of lines) for (const [x, y] of [[x0, y0], [x1, y1]]) { assert.ok(y + s / 2 < 0.5 * F / 4 + 1.5 && y - s / 2 > -1.5, 'y ' + y); assert.ok(Math.abs(x) + s / 2 < F / 4 + 1.5, 'x ' + x); }
  const top = Math.max(...lines.map(l => l[1] + l[5] / 2)), low = Math.min(...lines.map(l => l[1] - l[5] / 2)), wide = Math.max(...lines.map(l => Math.abs(l[0] - l[2]) + l[5])); assert.ok(top > 0.5 * F / 4 - 2 && low < 2 && wide > F / 2 - 3, [top, low, wide].join());
});
test('strokes stay on the face: turned, moving, and seen from very close', async () => {
  const tex = { band: { size: 1, pixels: band(4, 12) } };
  for (const extra of [{ ry: 50 }, { ry: 50, mobility: 'movable' }, { mesh: 'cylinder', ry: 10 }]) {
    const lines = red((await play(scene([box({ texture: 'band', ...extra })], tex)))(4)), r = 1.42 * F / (5 - 1.42) + 2; assert.ok(lines.length > 2);
    for (const [x0, y0, x1, y1] of lines) assert.ok([x0, x1].every(x => Math.abs(x) < r) && [y0, y1].every(y => Math.abs(y) < r), JSON.stringify(extra));
  }
  const close = red((await play(scene([box({ texture: 'band', sx: 20, sy: 0.2, sz: 20, y: -1 })], tex)))(4)); assert.ok(close.length > 5, 'a floor under the camera'); assert.ok(close.every(l => l.every(Number.isFinite) && l[1] < 1 && l[3] < 1), 'nothing above the horizon');
});
test('textures that move change with time, and come back', async () => {
  const clock = { s: 0 }, frames = [band(0, 8), band(16, 24)], step = await play(scene([box({ texture: 'two' })], { two: { size: 2, pixels: frames[0], frames, fps: 2 } }), clock), seen = [];
  for (let i = 0; i < 60; i++) { clock.s += 1 / 20; const l = red(step(1)); if (i > 3 && l.length) seen.push(l.reduce((a, s) => a + s[1], 0) / l.length > 0); }
  let turns = 0; seen.forEach((v, i) => { if (i && v !== seen[i - 1]) turns++; }); assert.ok(turns >= 4 && turns <= 7, 'every half second: ' + turns);
});
test('a script that changes the color removes the texture', async () => {
  const g = scene([box({ texture: 'band', mobility: 'movable', scripts: [{ asset: 'c.as', props: {} }] })], { band: { size: 2, pixels: band(8, 16) } }, { 'c.as': 'on start { self.color = #00ff00 }' });
  assert.equal(red((await play(g))(5)).length, 0);
});
test('a game without textures does not pay for them; a missing one gives a warning', () => {
  const size = g => buildGame(g, { quick: true }).stats.blocks, plain = size(scene([box()])); assert.ok(size(scene([box({ texture: 'brick' })])) > plain + 300); assert.equal(size(scene([box({ texture: 'plain' })])), plain);
  assert.match(buildGame(scene([box({ texture: 'gone' })]), { quick: true }).stats.warnings.join(), /Wall/); assert.equal(buildGame(lavaGame(), { quick: true }).stats.warnings.length, 0);
});
test('strips of square pictures become frames that share their colors', () => {
  assert.equal(cells(64, 64), null); assert.equal(cells(100, 64), null); assert.deepEqual(cells(96, 32), [[0, 0, 32], [32, 0, 32], [64, 0, 32]]); assert.deepEqual(cells(16, 32), [[0, 0, 16], [0, 16, 16]]);
  const px = Array.from({ length: TEXELS ** 2 * 9 }, (_, i) => [i % 256, (i * 7) % 256, 40]), c = fewColors(px); assert.equal(c.length, px.length); assert.ok(new Set(c).size <= 12);
});
test('baked light cuts textured faces only between one tile and the next', () => {
  const add = Texturer.prototype.add, faces = []; Texturer.prototype.add = function (f, uv, ...a) { faces.push(uv); return add.call(this, f, uv, ...a); };
  try { buildGame({ ...scene([box({ sx: 12, sy: 3, sz: 9, texture: 'tiles', textureSize: 1.5 }), box({ id: 'p', name: 'Post', x: 1.3, y: 3, z: 0.7, sx: 1, sy: 3, sz: 1 })]), settings: { ...scene([]).settings, bake: { shadows: true } } }, { quick: true }); } finally { Texturer.prototype.add = add; }
  assert.ok(faces.length > 6, 'the shadow of the post cuts the top'); for (const uv of faces) for (const v of uv.flat()) assert.ok(Math.abs(v / 3 - Math.round(v / 3)) < 1e-3, 'a cut at ' + v);
});
test('an imported texture of one color, or nearly, is a single color', async () => {
  const one = Array(1024).fill('#3060a0'), jpg = one.map((c, i) => i % 7 ? c : '#3463a4'), two = one.map((c, i) => i % 7 ? c : '#d0d020'), T = pixels => ({ one: { size: 2, pixels } });
  assert.equal(solidColor({ textures: T(one) }, 'one'), '#3060a0'); assert.equal(solidColor({ textures: T(jpg) }, 'one'), '#3060a0'); assert.equal(solidColor({ textures: T(two) }, 'one'), null);
  assert.equal(solidColor({ textures: { one: { size: 2, pixels: one, frames: [one, two] } } }, 'one'), null, 'one frame is different'); assert.equal(solidColor({ textures: {} }, 'brick'), null);
  // exactly the same picture as the same object with that color, and no more work
  const a = (await play(scene([box({ texture: 'one' })], T(jpg))))(4), b = (await play(scene([box({ color: '#3060a0' })])))(4); assert.ok(b.length); assert.deepEqual(a, b);
});
test('a sea that lamps cut in too many pieces gets the same light everywhere, and the game is exported', () => {
  const box = (name, x, y, z, sx, sy, sz, more = {}) => ({ id: name, name, mesh: 'cube', x, y, z, rx: 0, ry: 0, rz: 0, sx, sy, sz, color: '#5b6070', mobility: 'static', visible: true, solid: true, layer: 1, scripts: [], ...more });
  // a lamp that moves cuts the faces around it even more
  const g = blankGame(); g.settings.bake.faces = 25; g.objects = [box('Sea', 0, -0.5, 0, 125, 1, 125, { layer: 0, texture: 'water', solid: false }), box('Lantern', -26, 1.5, -22, 0.13, 0.2, 0.13, { mobility: 'movable', solid: false, glow: true, light: { type: 'point', color: '#ffc070', range: 8, intensity: 2 } })];
  for (const [i, [x, z]] of [[-24, -17], [14, -36], [15, 2], [15, 30]].entries()) g.objects.push(box('Island ' + i, x, 0, z, 18, 0.25, 16), box('Rock ' + i, x + 4, 1.2, z + 2, 4, 2.2, 3.5), box('Lamp ' + i, x - 8.4, 2.475, z + 1.6, 0.36, 0.4, 0.36, { glow: true, castShadow: false, light: { type: 'point', color: '#ffb45a', range: 12, intensity: 3 } }));
  const was = JSON.stringify(g), p = buildGame(g, { quick: true }); assert.ok(p.stats.warnings.some(w => /same all over "Sea"/.test(w)), p.stats.warnings.join()); assert.equal(JSON.stringify(g), was);
});
