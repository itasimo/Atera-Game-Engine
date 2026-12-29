import test from 'node:test';
import assert from 'node:assert/strict';
import { loadVM } from './helpers.js';
import { arenaGame, houseGame } from '../src/engine/templates.js';
import { exportSb3 } from '../src/engine/game.js';

/** A game whose scripts do nothing: the test puts the camera and the objects where it wants, and gets all that is painted. */
async function stage(g) {
  g.objects.forEach(o => { o.scripts = []; }); g.settings.render = { ...g.settings.render, adapt: false };
  const vm = await loadVM(exportSb3(g).data), rt = vm.runtime, P = rt._primitives; let log = null;
  for (const k in P) { const f = P[k]; P[k] = function (a, u) { if (k === 'pen_clear') rt.requestRedraw(); if (log && /^(pen_|motion_gotoxy)/.test(k)) log.push(k, ...Object.entries(a).filter(([q]) => q !== 'mutation').map(([, v]) => typeof v === 'number' ? Math.round(v * 50) / 50 + 0 : v)); return f.call(this, a, u); }; }
  for (const t of rt.targets) t.blocks.resetCache(); vm.greenFlag(); for (let i = 0; i < 4; i++) rt._step();
  const V = Object.fromEntries(Object.values(rt.targets.findLast(t => !t.isStage && t.isOriginal).variables).map(v => [v.name, v]));
  return { V, draw(cam) { if (V.time) V.time.value = 0; /* the light of what moves changes at once, not little by little */ ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].forEach((n, i) => { V[n].value = cam[i]; }); log = []; rt._step(); const l = log; log = null; return l; } };
}
const VIEWS = [[0, 5, -12, 0, -20], [6, 2, 4, 200, -8], [-3, 9, 2, 90, -60]];

for (const [name, game] of [['Arena', arenaGame], ['House', houseGame]]) test(`${name}: a camera that stands still paints the same as one that has just arrived`, async () => {
  const s = await stage(game()), mover = s.V.oDyn.value.findIndex(Number); assert.ok(mover >= 0); let kept = 0;
  for (const cam of VIEWS) for (let k = 0; k < 4; k++) {
    s.V.oX.value[mover] = cam[0] + k; s.V.oZ.value[mover] = cam[2] + 5 + k * 0.7; s.V.oRY.value[mover] = k * 25; // something moves in front of a camera that does not
    const still = s.draw(cam); if (s.V.held.value > 0) kept++;
    s.V.oAt.value = s.V.oAt.value.map(() => 0); const fresh = s.draw(cam); // nothing is known: all the corners are found again
    assert.ok(fresh.length > 100); assert.deepEqual(still, fresh);
  }
  assert.ok(kept >= 9);
});

test('corners are where the whole matrix of the camera puts them, also straight up and down', async () => {
  const { V, draw } = await stage(arenaGame()), rad = Math.PI / 180;
  for (const [x, y, z, yaw, pitch] of [...VIEWS, [0, 14, 0, 30, -90], [0, 14, 0, 30, -89.99], [2, -9, 1, 0, 90]]) {
    draw([x, y, z, yaw, pitch]); const F = 240 / Math.tan(V.camFov ? V.camFov.value * rad / 2 : Math.atan(240 / V.F.value)), [cy, sy, cp, sp] = [Math.cos(yaw * rad), Math.sin(yaw * rad), Math.cos(pitch * rad), Math.sin(pitch * rad)]; let n = 0;
    const f = V.queue.value.slice(0, V.nq.value); for (const q of f) for (const k of ['fa', 'fb', 'fc', 'fd']) {
      if (+V.fd.value[q - 1] < 0) continue; const i = +V[k].value[q - 1]; if (!i || i > V.vx.value.length) continue; const own = V.oV0.value.findLastIndex((v, o) => +V.oDyn.value[o] === 1 && i >= v && i < +v + +V.oVN.value[o]); if (own >= 0) continue;
      const [dx, dy, dz] = [V.vx.value[i - 1] - x, V.vy.value[i - 1] - y, V.vz.value[i - 1] - z], d = sy * cp * dx + sp * dy + cy * cp * dz; if (d < 0.25) continue; n++;
      const a = F * (cy * dx - sy * dz) / d, b = F * (-sy * sp * dx + cp * dy - cy * sp * dz) / d; assert.ok(Math.abs(a - V.sx.value[i - 1]) < 0.02 && Math.abs(b - V.sy.value[i - 1]) < 0.02, `${pitch}: ${a}, ${b} and ${V.sx.value[i - 1]}, ${V.sy.value[i - 1]}`);
    }
    if (pitch < 0) assert.ok(n > 20, `${n} corners at ${pitch}`);
  }
});

test('camera.follow goes along with who is put somewhere else, and does not fly over it', async () => {
  const run = async far => { const g = arenaGame(); g.objects = g.objects.filter(o => o.solid || o.name === 'Player'); const p = g.objects.find(o => o.name === 'Player'); p.scripts = [{ asset: 'T.as', props: {} }]; g.assets.scripts = { 'T.as': `var n = 0\non update {\n  n += 1\n  if n == 40 { self.z += ${far} }\n  camera.follow(self, 6, 3, 6)\n}\n` }; g.screens = [];
    const vm = await loadVM(exportSb3(g).data), rt = vm.runtime; vm.greenFlag(); const V = n => +Object.values(rt.targets.findLast(t => !t.isStage && t.isOriginal).variables).find(v => v.name === n).value, low = []; for (let i = 0; i < 60; i++) { rt._step(); low.push(V('camPitch')); } return Math.min(...low.slice(30)); };
  assert.ok(await run(-12) > -35, 'it never looks straight down'); assert.ok(await run(2) > -60);
});
test('with fog a floor wider than the view keeps its color, wherever the camera looks', async () => {
  const g = houseGame(); g.objects = [{ ...g.objects[0], id: 'sea', name: 'Sea', mesh: 'cube', x: 0, y: -1, z: 0, rx: 0, ry: 0, rz: 0, sx: 200, sy: 1, sz: 200, color: '#1060a0', texture: null, layer: 0, mobility: 'static', solid: false, visible: true, scripts: [] }, { ...g.objects[0], id: 'isle', name: 'Isle', mesh: 'cube', x: 0, y: -1, z: 0, rx: 0, ry: 0, rz: 0, sx: 6, sy: 1.4, sz: 6, color: '#60a040', texture: null, layer: 0, mobility: 'static', visible: true, scripts: [] }]; g.screens = []; g.settings = { ...g.settings, fog: { enabled: true, start: 0.2 } };
  const s = await stage(g), colors = [0, 50, 120, 200, 290].map(yaw => { const l = s.draw([1, 3, 1, yaw, -12]), seen = new Set(l.filter((v, i) => l[i - 1] === 'pen_setPenColorToColor').map(String)); return seen; }), all = colors.reduce((a, b) => new Set([...a].filter(x => b.has(x)))); assert.ok(all.size > 0, 'one color is there in all the views: ' + colors.map(c => [...c].join()).join(' | '));
});
