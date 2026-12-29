// Random places full of walls, steps and ramps: does something that uses walkTo() get everywhere it says it can?
//   node bench/walks.mjs polygon|sector [seed] [maps] [walks per map]
import { buildGame } from '../src/engine/game.js';
import { packSb3 } from '../src/compiler/sb3.js';
import { blankGame } from '../src/engine/templates.js';
import { loadVM } from '../tests/helpers.js';
const [, , kind = 'polygon', seed0 = 1, maps = 4, walks = 12] = process.argv; let s = +seed0 * 7919; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, R = (a, b) => a + rnd() * (b - a);
const code = 'var gx = 0\nvar gy = 0\nvar gz = 0\nvar done = 0\non start { gx = 1; gy = 1; gz = 1 }\non update { done = 0\n if self.walkTo((gx, gy, gz), 5) { done = 1 } }';
const box = (name, p, z, o = {}) => ({ id: name, name, tag: '', mesh: 'cube', x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: z[0], sy: z[1], sz: z[2], color: '#ffffff', mobility: 'static', solid: true, visible: true, layer: 1, scripts: [], ...o });
function polygon() {
  const g = blankGame(); g.settings.bake = { shadows: false }; g.settings.render = { adapt: false }; const O = g.objects = [box('Ground', [0, -0.5, 0], [30, 1, 30])];
  for (let i = 0; i < 16; i++) { const h = [0.25, 1, 2, 3][i % 4]; O.push(box('B' + i, [R(-13, 13), h / 2, R(-13, 13)], [R(0.5, 7), h, R(0.5, 7)], { ry: i % 3 ? 0 : R(0, 90) })); }
  for (let i = 0; i < 4; i++) { const h = R(1, 2), l = h * R(1.6, 3), x = R(-10, 10), z = R(-10, 6); O.push(box('T' + i, [x, h / 2, z + l / 2 + 1.5], [4, h, 3]), box('W' + i, [x, h / 2, z], [2.4, h, l], { mesh: 'wedge' })); }
  O.push(box('Man', [0, 5, 0], [0.8, 1.6, 0.8], { mobility: 'movable', solid: false, scripts: [{ asset: 'Man', props: {} }] })); g.assets.scripts = { Man: code }; return g;
}
function sector() {
  const rooms = [{ name: 'A', points: [[0, 0], [30, 0], [30, 30], [0, 30]], floor: 0, ceiling: 4 }], q = v => Math.round(v * 4) / 4;
  for (let i = 0; i < 22; i++) { const x = q(R(1, 24)), z = q(R(1, 24)), w = q(R(0.5, 6)), d = q(R(0.5, 6)), t = i % 3 ? 0 : 1; rooms.push({ name: 'R' + i, points: t ? [[x, z], [x + w, z + 1], [x + w - 0.5, z + 1 + d], [x - 0.5, z + d]] : [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], floor: [0.4, 0.8, 1.2, 4][i % 4], ceiling: 4 }); }
  return { type: 'sector', name: 'T', map: { rooms }, objects: [{ name: 'Man', picture: 'barrel', x: 1, y: 0, z: 1, sx: 0.8, sy: 1.6, scripts: [{ asset: 'Man', props: {} }] }], settings: { camera: { x: 1, y: 1.6, z: 1, yaw: 0, pitch: 0, fov: 80 }, render: { adapt: false } }, assets: { scripts: { Man: code } } };
}
let all = 0, bad = 0, no = 0; const slow = [];
for (let m = 0; m < +maps; m++) {
  const scene = kind === 'sector' ? sector() : polygon(), t0 = Date.now(), p = buildGame(scene, { quick: true }), built = Date.now() - t0, vm = await loadVM(packSb3(p)), rt = vm.runtime; let t = 0;
  rt._primitives.sensing_dayssince2000 = () => 9000 + t / 86400; for (const k of Object.keys(rt._primitives)) if (/^pen_/.test(k)) rt._primitives[k] = () => {}; rt._primitives.pen_clear = () => rt.requestRedraw(); for (const q of rt.targets) q.blocks.resetCache(); vm.greenFlag();
  const find = n => { for (const T of rt.targets) for (const v of Object.values(T.variables)) if (v.name === n) return v; }, V = n => find(n).value, i = scene.objects.length - (kind === 'sector' ? 1 : 1), nav = p.walks[0], high = kind === 'sector' ? 0 : 0.8;
  const away = () => { for (const k of ['camX', 'camZ']) if (find(k)) find(k).value = 5000; }, last = [], step = () => { t += 1 / 30; away(); rt._step(); last.push([...['X', 'Y', 'Z'].map(n => (+V('o' + n)[i]).toFixed(2)), V('oNav')[i]].join('/')); }, spot = () => { const k = nav.regions[Math.floor(rnd() * nav.regions.length)], x = nav.lists.navX, c = nav.cell, { NAVX, NAVZ } = nav.consts, px = NAVX + (Math.floor(R(k.i0, k.i1 + 1)) + 0.5) * c, pz = NAVZ + (Math.floor(R(k.j0, k.j1 + 1)) + 0.5) * c; return [px, nav.heightIn(k, px, pz), pz]; };
  for (let k = 0; k < 10; k++) step();
  for (let w = 0; w < +walks; w++) {
    const a = spot(), b = spot(), from = nav.find(...a), to = nav.find(...b), ways = nav.lists.navW[to - 1]; const link = from === to || ways.slice(from * 2 - 2, from * 2) !== '00';
    ['X', 'Y', 'Z'].forEach((n, j) => { V('o' + n)[i] = a[j] + (j === 1 ? high : 0); find('Man.g' + 'xyz'[j]).value = b[j]; }); find('Man.done').value = 0; if (!link) { no++; continue; }
    all++; let n = 0; step(); while (!+V('Man.done') && n < 450) { step(); n++; } slow.push(n);
    if (n >= 450 && process.env.WHY) { // what is around the place where it stopped
      const at = ['X', 'Y', 'Z'].map((n, j) => +V('o' + n)[i] - (j === 1 ? high : 0)), k = nav.find(...at), g = nav.regions[k - 1], e = g?.edges[parseInt(ways.slice(k * 2 - 2, k * 2), 16) - 1], c = nav.cell, X = v => (nav.consts.NAVX + (v + 0.5) * c).toFixed(2), Z = v => (nav.consts.NAVZ + (v + 0.5) * c).toFixed(2);
      console.log('  way', last.slice(-40).filter((_, k) => k % 2).join(' ')); console.log('  place', g && [X(g.i0), X(g.i1), Z(g.j0), Z(g.j1), 'h', g.h.toFixed(2), 'slope', g.sx, g.sz].join(' '), '| passage', e && `${e.a.map(v => v.toFixed(2))} … ${e.b.map(v => v.toFixed(2))} to ${e.to} h ${nav.heightIn(nav.regions[e.to - 1], ...e.a).toFixed(2)}`, 'ground', V('oGround')[i], 'thinks', V('oNav')[i], 'all passages', g.edges.map(e => e.to + ':' + (ways.slice(e.to * 2 - 2, e.to * 2))).join(' '), 'around', JSON.stringify(nav.regions.map((q, n) => [n + 1, X(q.i0), X(q.i1), Z(q.j0), Z(q.j1), q.h.toFixed(2), q.sz.toFixed(2)].join(' ')).filter(t => { const [, a, b, c, d] = t.split(' ').map(Number); return a < at[0] + 0.6 && b > at[0] - 0.6 && c < at[2] + 0.6 && d > at[2] - 0.6; })));
      const near = scene.map ? scene.map.rooms.filter(r => r.points.some(p => Math.hypot(p[0] - at[0], p[1] - at[2]) < 4)).map(r => r.name + ' ' + r.floor + ' ' + JSON.stringify(r.points)) : scene.objects.filter(o => Math.abs(o.x - at[0]) < o.sx / 2 + 1.2 && Math.abs(o.z - at[2]) < o.sz / 2 + 1.2).map(o => [o.name, o.x, o.y, o.z, '|', o.sx, o.sy, o.sz, '|', o.ry].map(v => +v ? (+v).toFixed(2) : v).join(' ')); console.log('   ' + near.join('\n   '));
    }
    if (n >= 450) { bad++; console.log(`map ${m} from ${a.map(v => v.toFixed(2))} (${from}) to ${b.map(v => v.toFixed(2))} (${to}): stopped at ${['X', 'Y', 'Z'].map(n => (+V('o' + n)[i]).toFixed(2))} in ${nav.find(...['X', 'Y', 'Z'].map((n, j) => +V('o' + n)[i] - (j === 1 ? high : 0)))}`); }
  }
  console.log(`map ${m}: ${nav.regions.length} places, ${nav.regions.reduce((n, q) => n + q.edges.length, 0)} passages, table ${(nav.lists.navW.reduce((n, s) => n + s.length, 0) / 1000).toFixed(1)} KB, built in ${built} ms`);
}
console.log(`${kind}: ${all - bad} of ${all} arrived; ${no} had no way`);
