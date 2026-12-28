import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3 } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { plan, NEW_PARTICLES, PARTICLES, preset } from '../src/engine/particles.js';
import { emitter, measure } from '../bench/particles.mjs';

const P = o => ({ ...NEW_PARTICLES, opacity: 100, opacityEnd: 100, color: '#12ff56', colorEnd: '#12ff56', ...o });
function scene(objects, z = -6, sector = false) {
  const g = sector ? blankLevel() : blankGame(); g.settings = { ...g.settings, fog: { enabled: false }, sky: { ...g.settings.sky, enabled: false }, camera: { ...g.settings.camera, x: 0, y: 1, z, yaw: 0, pitch: 0, fov: 75, far: 60 } }; g.objects = objects; g.assets.scripts = {}; g.screens = []; if (sector) g.map.rooms = [{ ...g.map.rooms[0], points: [[-20, -20], [20, -20], [20, 20], [-20, 20]], floor: -5, ceiling: 9, sky: false }]; return g;
}
const code = (g, name, src) => { g.assets.scripts[name + '.as'] = src; g.objects.find(o => o.name === name).scripts = [{ asset: name + '.as', props: {} }]; return g; };
const box = (name, pos, size, o = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#ff0000', mobility: 'static', visible: true, scripts: [], ...o });
/** Only what the emitter draws: single points without a line. */
const points = (r, any) => r.dots.filter((d, i, l) => !d.line && !d.stamp && !l[i + 1]?.line && (any || d.color % 16777216 === 0x12ff56)), F = 240 / Math.tan(75 * Math.PI / 360);
const val = (r, n) => r.V[n]?.value;
const same = (a, b, by, m) => { assert.equal(a.length, b.length, m); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < by, `${m}: ${v} instead of ${b[i]} (${i})`)); };

/** Where they should be, from the plan of the emitter: every one alive at this time, with exact perspective. */
function expected(p, now, o, cam) {
  const q = plan(p), d = q.L / q.N, out = []; for (let k = Math.floor((now - q.L) / d + 1e-6) + 1; k <= now / d + 1e-6; k++) { const i = (((k + 13) % q.M) + q.M) % q.M * q.W + Math.floor(now - k * d + 1e-6), z = o[2] + q.Z[i] - cam[2]; out.push([(o[0] + q.X[i] - cam[0]) * F / z, (o[1] + q.Y[i] - cam[1]) * F / z]); } return out;
}
test('particles: each one is where its age says, near and far, and as many as emitted', async () => {
  for (const sector of [false, true]) for (const [z, by] of [[-3, 0.6], [-14, 6]]) {
    const p = P({ rate: 20, life: 1, spread: 40, from: 'disc', area: 0.4 }), r = await measure(scene([emitter(p, { y: 1 })], z, sector), 1, 45), got = points(r), want = expected(p, val(r, 'now30'), [0, 1, 0], [0, 1, z]);
    assert.ok(Math.abs(got.length - 20) <= 1, `${got.length}`); assert.ok(want.length === got.length, `${want.length} ${got.length}`); same(got.map(d => d.x), want.map(w => w[0]), by, `x ${sector} ${z}`); same(got.map(d => d.y), want.map(w => w[1]), by, `y ${sector} ${z}`);
  }
});
test('particles: colors, sizes and transparency follow the age', async () => {
  const p = P({ rate: 30, life: 1, color: '#ff0000', colorEnd: '#0000ff', size: 0.2, sizeEnd: 0.8, opacity: 100, opacityEnd: 0 }), l = points(await measure(scene([emitter(p, { y: 1 })], -14), 1, 45), true), rgb = c => [c >> 16 & 255, c & 255];
  const old = l[0], young = l.at(-5); assert.ok(rgb(old.color)[1] > 200 && rgb(young.color)[0] > 170); assert.ok(old.size > young.size * 1.8); const a = c => Math.floor(c / 16777216) || 255; assert.ok(a(old.color) < 60 && a(young.color) > 170);
});
test('particles: scripts stop them, start them and color them', async () => {
  const p = P({ rate: 30, life: 0.5 }), run = async (src, steps, any) => { const r = await measure(code(scene([emitter(p, { y: 1, name: 'Fire' })]), 'Fire', src), 1, steps); return points(r, any).filter(d => d.size > 1 && d.color % 16777216 !== 0); };
  assert.equal((await run('on start { self.emitting = false }', 40)).length, 0); assert.ok((await run('on start { self.emitting = false }', 8)).length > 4, 'the ones in the air go on');
  assert.ok((await run('on start { self.emitting = false }\non update { if time > 0.6 and not self.emitting { self.emitting = true } }', 60)).length >= 14);
  assert.ok((await run('on start { self.color = #00ff00 }', 20, true)).slice(-10).every(d => d.color % 16777216 === 0x00ff00));
  assert.throws(() => exportSb3(code(scene([box('Box', [0, 0, 0], [1, 1, 1])]), 'Box', 'on start { self.emit() }')), /not a particle emitter/);
});
test('particles: a burst comes out all together, once, again, or when asked', async () => {
  const p = P({ mode: 'burst', count: 25, life: 0.5, start: true }), at = async (q, n, src) => { const g = scene([emitter(q, { y: 1, name: 'Boom' })]); if (src) code(g, 'Boom', src); return points(await measure(g, 1, n)).length; };
  assert.equal(await at(p, 5), 25); assert.equal(await at(p, 25), 0); assert.equal(await at({ ...p, every: 1 }, 36), 25); assert.equal(await at({ ...p, every: 1 }, 25), 0); assert.equal(await at({ ...p, start: false }, 5), 0);
  assert.equal(await at({ ...p, start: false }, 40, 'on start { after 1 seconds { self.emit() } }'), 25);
});
test('particles: what is in front covers them, what is behind does not', async () => {
  const p = P({ shape: 'square', rate: 30, life: 0.6, spread: 5 }), where = async z => { const r = await measure(scene([emitter(p, { y: 1 }), box('Post', [0, 1, z], [1, 3, 0.3])]), 1, 30), stamps = r.dots.map((d, i) => d.stamp ? i : -1).filter(i => i >= 0), lines = r.dots.map((d, i) => d.line ? i : -1).filter(i => i >= 0); assert.ok(stamps.length > 10); return stamps[0] > lines.at(-1); };
  assert.equal(await where(3), true); assert.equal(await where(-2), false);
  assert.equal(points(await measure(scene([emitter(P(), { y: 1, z: 6 }), box('Floor', [0, -0.5, 0], [30, 1, 30]), box('Wall', [0, 2, 0], [28, 9, 1]), box('Other', [3, 0.5, 5], [1, 1, 1])]), 1, 30)).length, 0, 'behind a wall nothing is drawn');
});
test('particles: behind an emitter that moves they stay where they came out', async () => {
  for (const trail of [true, false]) {
    const p = P({ rate: 30, life: 1, speed: 0, spread: 0, vary: 0, trail }), g = code(scene([emitter(p, { y: 1, name: 'Star', x: -3, mobility: 'movable' })], -14), 'Star', 'on update { self.x += 3 * dt }'), r = await measure(g, 1, 45), x = points(r).map(d => d.x * 14 / F), me = val(r, 'oX')[0];
    if (!trail) { assert.ok(x.every(v => Math.abs(v - me) < 0.05)); continue; }
    assert.ok(Math.abs(x.at(-1) - me) < 0.15, `${x.at(-1)} ${me}`); assert.ok(Math.abs(me - x[0] - 2.9) < 0.25, `${me - x[0]}`); for (let i = 1; i < x.length; i++) assert.ok(Math.abs(x[i] - x[i - 1] - 0.1) < 0.05, 'evenly along the way');
  }
});
test('particles: copies made by spawn() have their own, and go away when finished', async () => {
  const p = P({ mode: 'burst', count: 12, life: 0.4, vanish: true }), g = code(scene([emitter(p, { name: 'Boom', copies: 3, y: 1 }), box('Me', [0, -3, 0], [1, 1, 1])]), 'Me', 'on update { if key("a") { } }\nafter 0.5 seconds { spawn("Boom", (0, 1, 0)) }\nafter 0.7 seconds { spawn("Boom", (2, 1, 0)) }'.replace(/^after(.*)$/gm, 'on start { after$1 }'));
  assert.equal(points(await measure(g, 1, 12)).length, 0); assert.equal(points(await measure(g, 1, 20)).length, 12); assert.equal(points(await measure(g, 1, 25)).length, 24); const r = await measure(g, 1, 50); assert.equal(points(r).length, 0); assert.ok(val(r, 'oLive').filter(v => +v).length <= 1);
});
test('particles: every ready-made one works in both types of project, and a game without them has nothing of them', async () => {
  for (const sector of [false, true]) { const names = Object.keys(PARTICLES), g = scene(names.map((k, i) => emitter(preset(k), { name: k, x: i - 4, y: 1, start: true })), -9, sector); assert.ok((await measure(g, 1, 6)).dots.length > 80); }
  const has = async g => 'ptRamp' in (await measure(g, 1, 2)).V; assert.equal(await has(scene([box('Box', [0, 0, 0], [1, 1, 1])])), false); assert.equal(await has(scene([emitter(P())])), true);
});
test('particles: Sector 3D times the computer at the start, and a slow one gets fewer of them', async () => {
  const all = names => { const g = scene(names.map((k, i) => emitter({ ...preset(k), ...(k === 'explosion' && { every: 1 }) }, { name: k, x: i - 4, y: 1 })), -9, true); Object.assign(g.map.rooms[0], { floor: 0, ceiling: 5 }); return g; }, names = Object.keys(PARTICLES), got = async (g, slow) => { const r = await measure(g, 3, 60, slow); return { n: r.dots.filter(d => !d.line).length, pace: val(r, 'pace'), sparse: val(r, 'sparse'), detail: val(r, 'detail') }; };
  const fast = await got(all(names), 0.4), slow = await got(all(names), 1.5), few = await got(all(['fire']), 1), off = await got(all(names), 0), none = (await got(all([]), 0)).n;
  assert.ok(Math.abs(slow.pace / fast.pace - 3.75) < 0.5, `${fast.pace} ${slow.pace}`); assert.equal(+fast.sparse, 1); assert.ok(slow.sparse >= 3); assert.ok(slow.n - none < (fast.n - none) * 0.5, `${slow.n} ${fast.n}`); const rooms = await got(all([]), 1.5); assert.ok(slow.detail < +rooms.detail + 0.25, `the walls: ${slow.detail} ${rooms.detail}`); assert.equal(+few.sparse, 1); assert.equal(+off.sparse, 1);
  // a game without emitters does not wait for a test
  const tested = async g => val(await measure(g, 1, 8, 2), 'pace') > 1; // no test: no such variable
  assert.equal(await tested(all(['fire'])), true); assert.equal(await tested(all([])), false); assert.equal(await tested(scene([box('Box', [0, 0, 0], [1, 1, 1])])), false);
});
test('particles: Polygon 3D draws fewer only when the scene leaves no time for them', async () => {
  const names = Object.keys(PARTICLES), em = names.map((k, i) => emitter({ ...preset(k), ...(k === 'explosion' && { every: 1 }) }, { name: k, x: i - 4, y: 1 }));
  const trees = Array.from({ length: 60 }, (_, i) => box('Box' + i, [(i % 17 - 8) * 1.1, 0.4 + (i % 3) * 0.2, 3 + Math.floor(i / 17) * 1.1], [0.6, 0.8, 0.6], { mobility: 'movable' }));
  const got = async (list, slow) => { const g = scene(list, -9); g.settings.render = { ...g.settings.render, stamps: false, lod: 0 }; const r = await measure(g, 3, 90, slow); return { pace: val(r, 'pace'), sparse: +val(r, 'sparse'), rest: val(r, 'rest_') }; };
  const light = await got(em, 1.4), full = await got([...em, ...trees], 1.4), quick = await got([...em, ...trees], 0.3);
  assert.ok(light.pace > 1.5); assert.equal(light.sparse, 1, 'an empty scene has time for all of them'); assert.ok(full.rest > light.rest + 8, `${full.rest} ${light.rest}`); assert.ok(full.sparse >= 2, JSON.stringify(full)); assert.equal(quick.sparse, 1, JSON.stringify(quick));
});
