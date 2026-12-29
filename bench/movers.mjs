// Share of pixels in the wrong order around a movable box, against a depth buffer: node bench/movers.mjs [views] [scene]
// The box stands in random free places close to static objects, and the camera looks at it from random sides.
import { exportSb3 } from '../src/engine/game.js';
import * as T from '../src/engine/templates.js';
import { campGame } from '../src/engine/camp.js';
import { loadVM } from '../tests/helpers.js';

const W = 96, H = 72, N = +process.argv[2] || 50, only = process.argv[3];
export async function movers(g, views, { seed = 1, size = [0.9, 1.4, 0.9], fixed, keep } = {}) {
  let s = seed; const rnd = (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; };
  g.settings.render = { ...g.settings.render, stamps: false, adapt: false, round: false, lod: 0 }; for (const o of g.objects) o.scripts = [];
  const P = { id: 'mover', name: 'Mover', tag: '', mesh: 'cube', x: 0, y: 50, z: 0, rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color: '#ff00ff', mobility: 'movable', visible: true, solid: false, layer: 1, scripts: [{ asset: 'Mover.as', props: {} }] };
  const pl = g.objects.find(o => o.name === 'Player'); if (pl) pl.visible = false;
  const solid = g.objects.filter(o => o !== pl && o.mesh !== 'empty' && !o.light && !o.camera && !o.particles && (o.layer ?? 1) > 0 && o.visible !== false && !(o.sx > 40)), boxOf = o => { const a = o.ry * Math.PI / 180, c = Math.abs(Math.cos(a)), d = Math.abs(Math.sin(a)); return [[o.x - (c * o.sx + d * o.sz) / 2, o.y - o.sy / 2, o.z - (d * o.sx + c * o.sz) / 2], [o.x + (c * o.sx + d * o.sz) / 2, o.y + o.sy / 2, o.z + (d * o.sx + c * o.sz) / 2]]; };
  const boxes = solid.map(boxOf), free = p => boxes.every(([l, h]) => [0, 1, 2].some(k => p[k] - size[k] / 2 >= h[k] - 0.001 || p[k] + size[k] / 2 <= l[k] + 0.001));
  const list = fixed || []; for (let tries = 0; !fixed && list.length < views && tries < 1e5; tries++) {
    // it stands on one box, sometimes a little higher, touches another one or sticks out over the border
    const [l, h] = boxes[Math.floor(rnd() * boxes.length)], near = boxes.filter(([a, b]) => a[0] < h[0] + 1 && b[0] > l[0] - 1 && a[2] < h[2] + 1 && b[2] > l[2] - 1 && a[1] < h[1] + 2 && b[1] > h[1] - 1), [na, nb] = near[Math.floor(rnd() * near.length)], p = [rnd(Math.max(l[0], na[0] - 1), Math.min(h[0], nb[0] + 1)), h[1] + size[1] / 2 + (rnd() < 0.3 ? rnd(0, 1.2) : 0.001), rnd(Math.max(l[2], na[2] - 1), Math.min(h[2], nb[2] + 1))];
    if (rnd() < 0.6) { const k = rnd() < 0.5 ? 0 : 2; p[k] = rnd() < 0.5 ? na[k] - size[k] / 2 - 0.01 : nb[k] + size[k] / 2 + 0.01; } if (!free(p) || p[1] < size[1] / 2) continue;
    const yaw = rnd(0, 360), pitch = rnd(-50, -2), d = rnd(4, 11), a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, e = [p[0] - Math.sin(a) * Math.cos(b) * d, p[1] - Math.sin(b) * d, p[2] - Math.cos(a) * Math.cos(b) * d];
    if (boxes.some(([l, h]) => [0, 1, 2].every(k => e[k] > l[k] - 0.4 && e[k] < h[k] + 0.4))) continue; list.push([...p, ...e, yaw, pitch].map(v => +v.toFixed(3)));
  }
  g.objects.push(P); const col = j => `const c${j} = [${list.map(v => v[j]).join(', ')}]`;
  g.assets.scripts['Mover.as'] = `${[0, 1, 2, 3, 4, 5, 6, 7].map(col).join('\n')}\nvar k = -1\non update {\n  k = (k + 1) % ${list.length}\n  self.pos = (c0[k], c1[k], c2[k])\n  camera.pos = (c3[k], c4[k], c5[k])\n  camera.yaw = c6[k]\n  camera.pitch = c7[k]\n}\n`;
  const vm = await loadVM(exportSb3(g).data), R = vm.runtime._primitives, clear = R.pen_clear; R.pen_clear = function (...a) { vm.runtime.requestRedraw(); return clear.apply(this, a); };
  let blocks = 0, count = 0; for (const q in R) { const f = R[q]; R[q] = function (a, u) { if (count) blocks++; return f.call(this, a, u); }; }
  for (const t of vm.runtime.targets) t.blocks.resetCache(); Object.defineProperty(vm.runtime.sequencer.constructor, "WARP_TIME", { get: () => 1e9, configurable: true }); vm.greenFlag(); const V = {}; for (const v of Object.values(vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal).variables)) V[v.name] = v;
  // corners made by cutting a face at the border: the game does not keep their depth, so it is caught here
  const deep = [], NV0 = V.vx.value.length, put = R.data_replaceitemoflist; R.data_replaceitemoflist = function (a, u) { if (a.LIST.name === 'sx' && +a.INDEX > NV0) deep[+a.INDEX] = +V.polyZ.value[+V.base.value + +a.INDEX - +V.nv.value - 1]; return put.call(this, a, u); }; for (const t of vm.runtime.targets) t.blocks.resetCache();
  const shown = [], ours = [], seen = new Map(); let frames = 0;
  for (let i = 0; i < list.length * 4 && seen.size < list.length; i++) {
    count = 1; vm.runtime._step(); count = 0; frames++; const L = n => V[n].value, at = list.findIndex(e => Math.abs(e[3] - L('camX')) < 1e-6 && Math.abs(e[5] - L('camZ')) < 1e-6); if (at < 0 || seen.has(at)) continue;
    const NV = L('vx').length, z = new Float64Array(W * H), zc = new Float64Array(W * H).fill(-1), pc = new Float64Array(W * H).fill(-1), pz = new Float64Array(W * H);
    for (let q = +L('nq') - 1; q >= 0; q--) {
      const f = +L('queue')[q] - 1, ids = ['fa', 'fb', 'fc', 'fd'].map(n => +L(n)[f]).filter(v => v > 0), at_ = k => k > NV ? deep[k] : +L('cz')[k - 1];
      const v = ids.map(k => [+L('sx')[k - 1], +L('sy')[k - 1], 1 / at_(k)]); if (v.length < 3 || +L('fd')[f] < 0) continue;
      const [p, a, b] = v, det = (a[0] - p[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (a[1] - p[1]); if (Math.abs(det) < 1e-6) continue; const color = q;
      const A = ((a[2] - p[2]) * (b[1] - p[1]) - (b[2] - p[2]) * (a[1] - p[1])) / det, B = ((a[0] - p[0]) * (b[2] - p[2]) - (b[0] - p[0]) * (a[2] - p[2])) / det, xs = v.map(p => p[0]), ys = v.map(p => p[1]), x0 = Math.max(0, Math.floor((Math.min(...xs) + 237.5) / 5)), x1 = Math.min(W - 1, Math.ceil((Math.max(...xs) + 237.5) / 5)), y0 = Math.max(0, Math.floor((Math.min(...ys) + 177.5) / 5)), y1 = Math.min(H - 1, Math.ceil((Math.max(...ys) + 177.5) / 5));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const X = x * 5 - 237.5, Y = y * 5 - 177.5; let pos = 0, neg = 0; for (let e = 0; e < v.length; e++) { const s = v[e], t = v[(e + 1) % v.length]; if ((t[0] - s[0]) * (Y - s[1]) - (t[1] - s[1]) * (X - s[0]) > 0) pos++; else neg++; }
        if (pos && neg) continue; const k = y * W + x;
        const d = p[2] + A * (X - p[0]) + B * (Y - p[1]); if (d > z[k]) { z[k] = d; zc[k] = color; } pc[k] = color; pz[k] = d;
      }
    }
    shown[at] = 0; const mine = q => q >= 0 && +L('fa')[+L('queue')[q] - 1] > +V.oV0.value[g.objects.length - 1] && +L('fa')[+L('queue')[q] - 1] <= +V.oV0.value[g.objects.length - 1] + 8; for (let k = 0; k < W * H; k++) if (mine(zc[k])) shown[at]++;
    if (globalThis.WATCH) WATCH(at, L, { z, zc, pc, pz, W, H });
    let bad = 0; for (let k = 0; k < W * H; k++) if (zc[k] !== pc[k] && z[k] < 1e8 && z[k] > pz[k] * 1.02) { bad++; if (mine(zc[k]) || mine(pc[k])) ours[at] = (ours[at] || 0) + 100 / W / H; } seen.set(at, bad / W / H * 100);
  }
  return { w: list.map((_, i) => seen.get(i) ?? 0), blocks: blocks / frames, list, seen: seen.size, shown, ours: list.map((_, i) => ours[i] || 0) };
}
if (process.argv[1]?.endsWith('movers.mjs')) {
  const G = { lava: T.lavaGame, coin: T.coinGame, arena: T.arenaGame, house: T.houseGame, village: T.villageGame, camp: campGame };
  for (const k in G) if (!only || only === k) { const { w, blocks, seen, list } = await movers(G[k](), N), s = [...w].sort((a, b) => b - a), i = w.indexOf(s[0]); console.log(k.padEnd(8), 'mean', (w.reduce((a, b) => a + b, 0) / w.length).toFixed(3) + '%', 'worst', s.slice(0, 4).map(v => v.toFixed(1)).join(' '), 'views over 0.1%:', w.filter(v => v > 0.1).length + '/' + seen, 'blocks', Math.round(blocks), 'worst view', list[i]?.join(',')); }
  process.exit();
}
