import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame, houseGame } from '../src/engine/templates.js';
import { TILTS, VIEWS } from '../src/engine/impostor.js';
import { loadVM } from './helpers.js';

const cube = (name, pos, size, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#c08040', mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
const vars = vm => Object.fromEntries(Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables).map(v => [v.name, v.value]));
const run = async g => { const vm = await loadVM(exportSb3(g).data); vm.greenFlag(); for (let i = 0; i < 4; i++) vm.runtime._step(); return vm; };

test('bake off: the object is lit in real time and casts no baked shadow', () => {
  const scene = bake => { const g = blankGame(); g.settings.sun = { yaw: 0, pitch: 60, color: '#ffffff', ambient: 0.4 }; g.objects = [cube('Floor', [0, -0.5, 0], [10, 1, 10]), cube('Crate', [0, 1, 0], [2, 2, 2], { bake })]; return buildGame(g).baked; };
  const darkest = b => { const { verts, faces } = b.find(v => v.id === 'Floor'); return Math.min(...faces.filter(f => f.v.every(i => verts[i][1] > -0.01)).map(f => f.rgb[0])); };
  const on = scene(true), off = scene(false); assert.ok(on.some(v => v.id === 'Crate')); assert.ok(!off.some(v => v.id === 'Crate'), 'not baked'); assert.ok(darkest(on) < darkest(off) - 40, `${darkest(on)} and ${darkest(off)}`);
});
/** The picture chosen for a far movable object. */
const seen = async (extra, cam = {}) => {
  const g = blankGame(); g.settings.camera = { x: 0, y: 1, z: -40, yaw: 0, pitch: 0, fov: 75, far: 90, ...cam }; g.settings.fog = { enabled: false };
  g.objects = [cube('Ground', [0, -2, 0], [90, 0.1, 90]), cube('Car', [0, 1, 0], [1, 1, 2], { mesh: 'sphere', mobility: 'movable', ...extra })];
  const V = vars(await run(g)), q = V.queue.slice(0, +V.nq).map(f => +f - 1).filter(f => +V.fd[f] === -1); return { stamps: q.length, at: q.length ? V.impAt.indexOf(V.fb[q[0]]) : -1 };
};
test('live stamps: the picture follows the direction and the height it is seen from', async () => {
  const [a, b, high, near, tilted] = await Promise.all([seen({ ry: 0 }), seen({ ry: 90 }), seen({}, { y: 40, z: -34, pitch: -48 }), seen({ z: -36 }), seen({ rx: 40 })]);
  assert.equal(a.stamps, 1); assert.equal(near.stamps, 0, 'near: drawn in full'); assert.equal(tilted.stamps, 1, 'pictures have the starting tilt');
  assert.notEqual(a.at, b.at); assert.ok(a.at < VIEWS && b.at < VIEWS); assert.ok(high.at >= VIEWS && high.at < VIEWS * TILTS.length, `from above: ${high.at}`);
});
test('visible faces: the house draws the ones in view, not what is behind walls', async () => {
  const drawn = async occlusion => { const g = houseGame(); g.settings.bake = { ...g.settings.bake, occlusion }; return +vars(await run(g)).drawn; };
  const off = await drawn(false), on = await drawn(true); assert.ok(on < off * 0.8, `${on} of ${off}`); assert.ok(on > 50);
});
