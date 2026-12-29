import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame, houseGame } from '../src/engine/templates.js';
import { simplify } from '../src/engine/lod.js';
import { PRIMITIVES } from '../src/engine/meshes.js';
import { loadVM } from './helpers.js';

const cube = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#ffffff', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const lum = f => (f.rgb[0] + f.rgb[1] + f.rgb[2]) / 3;
const room = (...more) => { const g = blankGame(); g.settings.sun = { yaw: 0, pitch: 60, color: '#ffffff', ambient: 0.4 }; g.settings.bake = { shadows: true, indoor: 0.3, faces: 100 }; g.objects = [cube('Floor', [0, -0.5, 0], [10, 1, 10]), ...more]; return g; };
const box = [cube('Ceiling', [0, 4.5, 0], [10, 1, 10]), cube('W1', [-5.5, 2, 0], [1, 6, 12]), cube('W2', [5.5, 2, 0], [1, 6, 12]), cube('W3', [0, 2, -5.5], [12, 6, 1]), cube('W4', [0, 2, 5.5], [12, 6, 1])];
const top = g => { const b = buildGame(g).baked.find(v => v.id === 'Floor'); return b.faces.filter(f => f.v.every(i => b.verts[i][1] > -0.01)).map(f => ({ ...f, c: [0, 2].map(k => f.v.reduce((a, i) => a + b.verts[i][k], 0) / f.v.length) })); };

test('light: open floor is fully lit and stays one color', () => { const t = top(room()); assert.ok(t.every(f => Math.abs(lum(f) - lum(t[0])) < 1)); assert.ok(lum(t[0]) > 220); });
test('light: a closed room is dark, a lamp lights it, a red lamp is red', () => {
  const dark = top(room(...box)); assert.ok(Math.max(...dark.map(lum)) < 45, 'dark room ' + Math.max(...dark.map(lum)));
  const lamp = c => cube('Lamp', [0, 3, 0], [1, 1, 1], { mesh: 'empty', light: { type: 'point', color: c, intensity: 1, range: 8 } });
  const lit = top(room(...box, lamp('#ffffff'))); assert.ok(Math.max(...lit.map(lum)) > 150); assert.ok(lit.length > dark.length, 'faces are split where light changes');
  const red = top(room(...box, lamp('#ff0000'))).sort((a, b) => b.rgb[0] - a.rgb[0])[0]; assert.ok(red.rgb[0] > red.rgb[1] + 80);
});
test('light: a lamp does not shine through walls', () => { const t = top(room(...box, cube('Lamp', [0, 9, 0], [1, 1, 1], { mesh: 'empty', light: { type: 'point', color: '#ffffff', intensity: 5, range: 30 } }))); assert.ok(Math.max(...t.map(lum)) < 45); });
test('light: a spotlight only lights its cone', () => {
  const t = top(room(...box, cube('Spot', [0, 3.5, 0], [1, 1, 1], { mesh: 'empty', rx: -90, light: { type: 'spot', color: '#ffffff', intensity: 2, range: 8, angle: 40 } })));
  assert.ok(Math.max(...t.filter(f => Math.hypot(...f.c) < 1.5).map(lum)) > 120); assert.ok(Math.max(...t.filter(f => Math.hypot(...f.c) > 4).map(lum)) < 60);
});
const read = (vm, n) => Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === n).value;
test('light: a movable object gets darker inside', async () => {
  const shade = async y => { const g = room(...box, cube('Ball', [0, y, 0], [1, 1, 1], { mobility: 'movable' })); g.settings.camera = { x: 0, y, z: -3, yaw: 0, pitch: 0, fov: 75, far: 60 }; const vm = await loadVM(exportSb3(g).data); vm.greenFlag(); for (let i = 0; i < 4; i++) vm.runtime._step(); return +read(vm, 'oPO')[6]; };
  assert.ok(await shade(2) < await shade(12) - 4);
});
test('LOD: simplified meshes keep their size, far objects draw fewer faces', async () => {
  const ball = PRIMITIVES.sphere.make(), s = simplify(ball, 0.45); assert.ok(s.faces.length < ball.faces.length * 0.7);
  for (const k of [0, 1, 2]) { const w = m => Math.max(...m.verts.map(v => v[k])) - Math.min(...m.verts.map(v => v[k])); assert.ok(Math.abs(w(s) - w(ball)) < 0.2); }
  const faces = async lod => { const g = room(...[-6, 0, 6].flatMap(x => ['static', 'movable'].map((mobility, i) => cube('B' + x + i, [x, 1 + 3 * i, 38], [2, 2, 2], { mesh: 'sphere', mobility })))); g.settings.render = { lod, stamps: false }; g.settings.camera = { x: 0, y: 2, z: -8, yaw: 0, pitch: 0, fov: 75, far: 100 }; const vm = await loadVM(exportSb3(g).data); vm.greenFlag(); for (let i = 0; i < 3; i++) vm.runtime._step(); return +read(vm, 'drawn'); };
  const [a, b] = [await faces(0), await faces(1)]; assert.ok(b < a * 0.6, `${b} vs ${a}`); assert.ok(b > 15);
});
test('the house example compiles and runs', async () => { const { data, stats } = exportSb3(houseGame()); console.log(stats, data.length); const vm = await loadVM(data); vm.greenFlag(); for (let i = 0; i < 5; i++) vm.runtime._step(); assert.ok(+read(vm, 'drawn') > 30); assert.equal(vm.runtime.threads.length, 1); });

// ---- lamps that move
const list = (vm, n) => Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === n).value.map(Number);
const lampRoom = (script, light = {}, extra = {}, more = box) => { const g = room(...more, cube('Lamp', [-3, 2, 0], [1, 1, 1], { mesh: 'empty', mobility: 'movable', scripts: script ? [{ asset: 'L.as', props: {} }] : [], light: { type: 'point', color: '#ffffff', intensity: 1, range: 6, ...light }, ...extra })); g.assets.scripts['L.as'] = script; g.settings.camera = { x: 0, y: 2, z: -4, yaw: 0, pitch: -20, fov: 75, far: 60 }; return g; };
/** Light on the floor, as { x, z, rgb } of every lit piece that looks up. */
const floorLight = vm => { const [d, x, y, z, ny] = ['dyn', 'fcx', 'fcy', 'fcz', 'fny'].map(n => list(vm, n)); return x.map((_, i) => ({ x: x[i], z: z[i], rgb: [d[i] >> 16, d[i] >> 8 & 255, d[i] & 255], ok: ny[i] > 0.9 && Math.abs(y[i]) < 0.1 })).filter(f => f.ok); };
const run = async (g, frames = 4) => { const r = exportSb3(g), vm = await loadVM(r.data); vm.greenFlag(); for (let i = 0; i < frames; i++) vm.runtime._step(); return { vm, ...r }; };
const sum = f => f.rgb[0] + f.rgb[1] + f.rgb[2], brightest = t => t.reduce((a, b) => sum(b) > sum(a) ? b : a);

test('moving lamp: its light follows it', async () => {
  const still = await run(lampRoom('')); assert.ok(brightest(floorLight(still.vm)).x < 0); assert.ok(sum(brightest(floorLight(still.vm))) > 60);
  const moved = await run(lampRoom('on update { self.x = 3 }')); assert.ok(brightest(floorLight(moved.vm)).x > 0);
});
test('moving lamp: a static lamp that a script moves becomes a moving one, without warnings', async () => {
  const { vm, stats } = await run(lampRoom('on update { self.x = 3 }', {}, { mobility: 'static' })); assert.deepEqual(stats.lamps, ['Lamp']); assert.deepEqual(stats.warnings, []); assert.ok(brightest(floorLight(vm)).x > 0);
});
test('moving lamp: can be switched off, dimmed and recolored', async () => {
  const total = async s => floorLight((await run(lampRoom(s))).vm).reduce((a, f) => a + sum(f), 0), full = await total('');
  assert.equal(await total('on update { self.hide() }'), 0); assert.equal(await total('on update { self.intensity = 0 }'), 0);
  const half = await total('on update { self.intensity = 0.5 }'); assert.ok(half > full * 0.3 && half < full * 0.7, `${half} of ${full}`);
  const red = brightest(floorLight((await run(lampRoom('on update { self.color = #ff0000 }'))).vm)).rgb; assert.ok(red[0] > 20 && red[1] === 0 && red[2] === 0, red.join());
});
test('moving lamp: walls stop it and spotlights keep to their cone', async () => {
  const wall = [...box, cube('Middle', [0, 2, 0], [0.3, 6, 12])], t = floorLight((await run(lampRoom('', { range: 12, intensity: 2 }, {}, wall))).vm);
  assert.ok(Math.max(...t.filter(f => f.x < -0.5).map(sum)) > 60); assert.equal(Math.max(0, ...t.filter(f => f.x > 1).map(sum)), 0);
  const s = floorLight((await run(lampRoom('', { type: 'spot', angle: 50, range: 8, intensity: 2 }, { rx: -90 }))).vm); assert.ok(sum(brightest(s)) > 30); assert.ok(s.filter(f => f.x > 1).every(f => sum(f) === 0));
});
test('moving lamp: several strong lamps never overflow a color channel', async () => {
  const g = lampRoom('', { intensity: 9 }); for (const [i, c] of ['#ff0000', '#00ff00', '#ffffff'].entries()) g.objects.push({ ...structuredClone(g.objects.at(-1)), id: 'X' + i, name: 'X' + i, x: i - 1, light: { type: 'point', color: c, intensity: 9, range: 9 } });
  const { vm } = await run(g), ramp = list(vm, 'ramp'), shade = list(vm, 'shade'), dyn = list(vm, 'dyn'); let lit = 0;
  for (let f = 0; f < dyn.length; f++) if (dyn[f]) { lit++; const a = ramp[Math.floor(shade[f]) - 1], b = a + dyn[f]; for (const s of [65536, 256, 1]) assert.ok(Math.floor(b / s) % 256 >= Math.floor(a / s) % 256 && b < 16777216, `face ${f}`); }
  assert.ok(lit > 10);
});
test('stamps: a far object is one stamp, a near one is drawn in full', async () => {
  const far = async (z, stamps) => { const g = room(...[-6, 0, 6].map(x => cube('S' + x, [x, 1, z], [2, 2, 2], { mesh: 'sphere' }))); g.settings.render = { stamps, lod: 1 }; g.settings.camera = { x: 0, y: 2, z: -20, yaw: 0, pitch: 0, fov: 75, far: 90 }; const { vm, stats } = await run(g); return [+read(vm, 'drawn'), stats.stamps]; };
  const [a] = await far(55, false), [b, n] = await far(55, true), [c] = await far(-10, true); assert.ok(n >= 1); assert.ok(b <= a / 2, `${b} vs ${a}`); assert.ok(c > b * 2, `${c} near`);
});
test('moving lamp: very fine detail still fits in a Scratch list', () => {
  const g = houseGame(); g.settings.bake = { ...g.settings.bake, moving: 1 }; assert.ok(exportSb3(g).data.length > 0); // throws when a list is too long
});
test('light: a lamp in the middle of a big floor lights it the same on every side', () => {
  const g = blankGame(); g.settings.sun = { yaw: 0, pitch: 90, color: '#303040', ambient: 0.2 }; g.assets.scripts = {}; const o = (id, mesh, y, s, extra) => ({ id, name: id, tag: '', mesh, x: 0, y, z: 0, rx: 0, ry: 0, rz: 0, sx: s, sy: 1, sz: s, color: '#808080', mobility: 'static', visible: true, scripts: [], ...extra });
  g.objects = [o('Floor', 'cube', -0.5, 60, { layer: 0 }), o('Lamp', 'empty', 2.5, 1, { light: { type: 'point', color: '#ffffff', intensity: 1.5, range: 9 } })]; const b = buildGame(g).baked.find(b => b.id === 'Floor');
  const at = (x, z) => { const f = b.faces.find(f => { const q = f.v.map(i => b.verts[i]), X = q.map(p => p[0]), Z = q.map(p => p[2]); return q.every(p => Math.abs(p[1]) < 0.01) && x > Math.min(...X) && x < Math.max(...X) && z > Math.min(...Z) && z < Math.max(...Z); }); return f.rgb[0]; }, far = at(28, 28);
  for (const r of [1, 2.5]) { const l = [[r, r], [-r, r], [r, -r], [-r, -r]].map(p => at(...p)); assert.ok(Math.min(...l) > far + 25, `${l} ${far}`); assert.ok(Math.max(...l) - Math.min(...l) < 25, `${l}`); }
});
test('a strip that sticks out beside what covers a face is drawn', () => {
  // a ramp leans on the middle of a taller rock and is a little narrower: 0.25 of the rock is in view on each side
  const box = (name, x, y, z, sx, sy, sz, more = {}) => ({ id: name, name, mesh: 'cube', x, y, z, rx: 0, ry: 0, rz: 0, sx, sy, sz, color: '#5b6070', mobility: 'static', visible: true, solid: true, layer: 1, scripts: [], ...more });
  const west = (...o) => { const g = blankGame(); g.objects = [box('Floor', 0, -0.5, 0, 40, 1, 40, { layer: 0 }), box('Rock', 2, 1.1, 0, 4, 2.2, 3.5), ...o]; const v = buildGame(g).baked.find(b => b.id === 'Rock'), l = v.faces.map(f => f.v.map(i => v.verts[i])).filter(p => p.every(q => Math.abs(q[0]) < 0.01)); return z => l.some(p => z > Math.min(...p.map(q => q[2])) && z < Math.max(...p.map(q => q[2]))); };
  const a = west(box('Ramp', -2.5, 1.1, 0, 3, 2.2, 5, { mesh: 'wedge', ry: 90 })); assert.ok(a(1.65), 'one side'); assert.ok(a(-1.65), 'the other');
  const b = west(box('Block', -2, 1.1, 0, 4, 2.3, 3.6)); assert.ok(!b(0) && !b(1.65), 'what is all covered is still left out');
});
