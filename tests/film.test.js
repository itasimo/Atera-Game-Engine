// A cutscene that pauses the game is drawn at every step, and a game that waits does its loop once a step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3 } from '../src/engine/game.js';
import { coinGame } from '../src/engine/templates.js';
import { vaultGame } from '../src/sector/levels.js';
import { loadVM } from './helpers.js';

for (const [name, make] of [['Polygon 3D', coinGame], ['Sector 3D', vaultGame]]) test(`${name}: a cutscene that pauses the game is drawn`, async () => {
  const g = make(), c = g.settings.camera, P = g.objects.find(o => o.name === 'Player'), base = { tag: '', x: P.x, y: P.y ?? 0, z: P.z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, layer: 1, solid: false, visible: true, scripts: [], ...(name === 'Sector 3D' ? { picture: 'none' } : { mesh: 'empty', mobility: 'movable', color: '#ffffff' }) };
  g.objects.push({ ...base, id: 'film', name: 'Film', camera: { view: 'scene', start: true, shots: [{ x: c.x, y: c.y ?? 2, z: c.z, yaw: 0, pitch: 0 }, { x: c.x + 1, y: c.y ?? 2, z: c.z, yaw: 90, pitch: 0, seconds: 3 }] } });
  const vm = await loadVM(exportSb3(g, { quick: true }).data); vm.greenFlag(); const p = vm.runtime._primitives, clear = p.pen_clear, days = p.sensing_dayssince2000; let draws = 0, reads = 0;
  p.pen_clear = function (a, u) { draws++; vm.runtime.requestRedraw(); return clear.call(this, a, u); }; p.sensing_dayssince2000 = function (a, u) { reads++; return days.call(this, a, u); }; for (const t of vm.runtime.targets) t.blocks.resetCache();
  for (let i = 0; i < 6; i++) vm.runtime._step(); draws = reads = 0; for (let i = 0; i < 20; i++) vm.runtime._step(); const V = n => vm.runtime.targets.flatMap(t => Object.values(t.variables)).find(v => v.name === n).value;
  assert.equal(+V('camScene'), 1); assert.equal(+V('paused'), 1); assert.equal(draws, 20); assert.ok(reads <= 80, String(reads));
});
