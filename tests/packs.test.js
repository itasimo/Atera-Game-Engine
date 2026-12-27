import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSb3, buildGame } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { loadVM } from './helpers.js';

const o = (name, mesh, p, s, color, extra = {}) => ({ id: name, name, tag: '', mesh, x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: s[0], sy: s[1], sz: s[2], color, mobility: 'static', visible: true, layer: 1, scripts: [], ...extra });
function wood(n, area) {
  const g = blankGame(); let r = 3; const R = () => (r = r * 16807 % 2147483647) / 2147483647; g.settings.camera = { x: 0, y: 3, z: 0, yaw: 0, pitch: 0, fov: 75, far: 70 }; g.settings.render = { adapt: false }; g.settings.bake = { shadows: false };
  g.objects = [o('Ground', 'cube', [0, -0.5, 0], [area, 1, area], '#5fae52', { layer: 0 })];
  for (let i = 0; i < n; i++) { const x = (R() - 0.5) * area, z = (R() - 0.5) * area, s = 0.8 + R() * 0.6; g.objects.push(o('Trunk ' + i, 'cylinder', [x, 0.75 * s, z], [0.5 * s, 1.5 * s, 0.5 * s], '#7a5230'), o('Leaves ' + i, i % 3 ? 'cone' : 'sphere', [x, 2.7 * s, z], [2.4 * s, 3 * s, 2.4 * s], '#3f9b4f')); }
  return g;
}
const lists = p => Object.fromEntries(p.json.targets.flatMap(t => Object.values(t.lists)).map(l => [l[0], l[1]]));

test('packs: trunk and leaves become one picture, shared by trees of any size', () => {
  const L = lists(buildGame(wood(60, 90), { quick: true })), pairs = L.tPack.filter(Boolean);
  assert.ok(pairs.length > 45, `${pairs.length} trees of 60`); for (const b of pairs) assert.ok(L.kN[b - 1] < 5);
  L.tPack.forEach((b, i) => { if (b) assert.deepEqual([...new Set(L.tIds.slice(i, i + L.kN[b - 1]).map(id => Math.floor((id - 2) / 2)))].length <= 2, true); });
  assert.ok(new Set(pairs.map(b => L.kImp[b - 1])).size <= 4, 'few sets of pictures'); assert.deepEqual([...L.tIds].sort((a, b) => a - b), Array.from({ length: 121 }, (_, i) => i + 1), 'every object once');
});
test('packs: nothing in view is dropped, near or far, whole or in rows', async () => {
  const g = wood(120, 140), eyes = Array.from({ length: 40 }, (_, i) => [Math.sin(i * 2.4) * i * 1.8, 1.5 + i % 5 * 2, Math.cos(i * 2.4) * i * 1.8, i * 47 % 360, i % 7 * 5 - 25].map(v => +v.toFixed(2)));
  g.objects[0].scripts = [{ asset: 'Cam.as', props: {} }]; g.assets.scripts['Cam.as'] = `var k = 0\non update {\n  k += 1\n${eyes.map((e, i) => `  if k == ${i + 1} {\n    camera.pos = (${e[0]}, ${e[1]}, ${e[2]})\n    camera.yaw = ${e[3]}\n    camera.pitch = ${e[4]}\n  }`).join('\n')}\n}\n`;
  const vm = await loadVM(exportSb3(g, { quick: true }).data), P = vm.runtime._primitives, clear = P.pen_clear; P.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); }; vm.greenFlag();
  const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v; const L = n => V[n].value; let stamps = 0, whole = 0, checked = 0;
  for (let f = 0; f < eyes.length; f++) {
    vm.runtime._step(); const [x, y, z, yaw, pitch] = ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].map(n => +L(n)), D = Math.PI / 180, F = +L('F'), todo = L('todo').slice(0, +L('nt')).map(Number), ids = new Set(todo.filter(t => t > 0)), pics = todo.filter(t => t < -9).map(t => { const v = +L('fa')[-9 - t - 1] - 1; return [+L('sx')[v], +L('sy')[v], +L('cz')[v]]; });
    stamps += pics.length; whole += ids.size;
    g.objects.forEach((q, i) => {
      if (!i) return; const p = [q.x - x, q.y - y, q.z - z], c = Math.cos(yaw * D), s = Math.sin(yaw * D), cp = Math.cos(pitch * D), sp = Math.sin(pitch * D);
      const zc = s * cp * p[0] + sp * p[1] + c * cp * p[2]; if (zc < 1 || zc > 68) return; const X = (c * p[0] - s * p[2]) * F / zc, Y = (-s * sp * p[0] + cp * p[1] - c * sp * p[2]) * F / zc; if (Math.abs(X) > 235 || Math.abs(Y) > 175) return;
      checked++; const near = 3 * F / zc + 1; assert.ok(ids.has(i + 1) || pics.some(([a, b, d]) => Math.abs(d - zc) < 3 && Math.hypot(a - X, b - Y) < near), `view ${f}: ${q.name} at ${zc.toFixed(1)}`);
    });
  }
  assert.ok(checked > 800 && stamps > 200 && whole > 100, `${checked} ${stamps} ${whole}`);
});
test('packs: hidden static objects stay hidden, alone or in a pack', async () => {
  const g = wood(40, 100); g.settings.camera.z = -60; for (const q of g.objects) if (/ [0-9]$/.test(q.name)) q.visible = false; g.objects.find(q => q.name === 'Leaves 12').visible = false;
  const seen = async scene => { const vm = await loadVM(exportSb3(scene, { quick: true }).data); vm.greenFlag(); for (let i = 0; i < 3; i++) vm.runtime._step(); const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v.value; return { nt: +V.nt, at: V.queue.slice(0, +V.nq).filter(f => +V.fd[f - 1] === -1).map(f => [V.sx[V.fa[f - 1] - 1], V.sy[V.fa[f - 1] - 1]].map(v => Math.round(+v)).join()).sort() }; };
  const hidden = await seen(g), gone = structuredClone(g); gone.objects = gone.objects.filter(q => q.visible); const r = await seen(gone); assert.ok(r.at.length > 8, `${r.at.length} pictures`); assert.deepEqual(hidden.at, r.at);
});
