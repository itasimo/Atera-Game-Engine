// Sector 3D: which parts of a picture are covered that should be in view, or the other way round: node bench/things.mjs [maps] [folder of another version of src]
// The truth is a ray from the eye to points of the picture; what the game did is the last thing painted on that pixel.
import { loadVM } from '../tests/helpers.js';
const W = 0.9, H = 1.2;
export async function things(root, maps, { from = 1, frames = 24 } = {}) {
  const { exportSb3 } = await import(root + '/src/engine/game.js'); let hid = 0, over = 0, n = 0, blocks = 0, cut = 0, all = 0; const bad = [];
  for (let sd = from; sd < from + maps; sd++) {
    let s = sd * 7919 + 13; const rnd = (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; }, sq = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
    const rooms = [{ name: 'Hall', points: sq(0, 0, 14, 14), floor: 0, ceiling: 4 }]; for (let i = 0; i < 9; i++) { const block = rnd() < 0.7, w = rnd(0.6, 3), d = rnd(0.6, 3); rooms.push({ name: 'R' + i, points: sq(+rnd(1, 10).toFixed(2), +rnd(1, 10).toFixed(2), +w.toFixed(2), +d.toFixed(2)), floor: block ? +rnd(0.2, 2.2).toFixed(2) : 0, ceiling: block || rnd() < 0.5 ? 4 : +rnd(1.4, 2.6).toFixed(2) }); }
    const inside = (p, x, z) => p[0][0] <= x && x <= p[1][0] && p[0][1] <= z && z <= p[2][1], at = (x, z) => rooms.findLast(r => inside(r.points, x, z)), views = [];
    while (views.length < frames) { // near a border, on the floor there; the eye is anywhere in the air
      const r = rooms[1 + Math.floor(rnd() * 9)], [a, , b] = r.points, k = rnd() < 0.5, x = k ? (rnd() < 0.5 ? a[0] - rnd(0.05, 0.6) : b[0] + rnd(0.05, 0.6)) : rnd(a[0], b[0]), z = k ? rnd(a[1], b[1]) : rnd() < 0.5 ? a[1] - rnd(0.05, 0.6) : b[1] + rnd(0.05, 0.6), q = at(x, z), yaw = rnd(0, 360), l = rnd(2, 6), ex = x - Math.sin(yaw * Math.PI / 180) * l, ez = z - Math.cos(yaw * Math.PI / 180) * l, e = at(ex, ez);
      if (!q || !e || ex < 0.2 || ez < 0.2 || ex > 13.8 || ez > 13.8 || q.ceiling - q.floor < H + 0.1 || e.floor > 1.5) continue; views.push([x, q.floor, z, ex, Math.min(e.floor + 1.6, e.ceiling - 0.1), ez, yaw].map(v => +v.toFixed(3)));
    }
    const col = j => `const c${j} = [${views.map(v => v[j]).join(', ')}]`, code = `${[0, 1, 2, 3, 4, 5, 6].map(col).join('\n')}\nvar k = -1\non update {\n  k = (k + 1) % ${frames}\n  self.pos = (c0[k], c1[k], c2[k])\n  camera.pos = (c3[k], c4[k], c5[k])\n  camera.yaw = c6[k]\n  camera.pitch = 0\n}\n`;
    const vm = await loadVM(exportSb3({ type: 'sector', name: 'T', map: { rooms }, objects: [{ name: 'S', picture: 'pic', x: 1, y: 0, z: 1, ry: 0, sx: W, sy: H, scripts: [{ asset: 'S', props: {} }] }], settings: { camera: { x: 1, y: 1.6, z: 1, yaw: 0, pitch: 0, fov: 80 }, render: { adapt: false, column: 4 } }, assets: { scripts: { S: code }, images: { pic: PIC } } }).data);
    const R = vm.runtime._primitives; let ops = [], done = null; const T = vm.runtime.targets.findLast(t => !t.isStage), pos = u => u.target; let size = 1, big = 1, cos = '', count = 0, last = null;
    for (const q in R) { const f = R[q]; R[q] = function (a, u) { count++; return f.call(this, a, u); }; }
    const wrap = (k, g) => { const f = R[k]; R[k] = function (a, u) { const r = f.call(this, a, u); g(a, u); return r; }; };
    let down = false, px = 0, py = 0; wrap('pen_clear', () => { done = ops; ops = []; vm.runtime.requestRedraw(); }); wrap('pen_setPenSizeTo', a => { size = Math.max(1, Math.min(1200, +a.SIZE)); }); wrap('pen_penDown', () => { down = true; ops.push([0, px, py, px, py, size / 2]); }); wrap('pen_penUp', () => { down = false; });
    for (const k in R) if (/^motion_(goto|set|change)/.test(k)) wrap(k, (a, u) => { const x = k === 'motion_gotoxy' ? +a.X : k === 'motion_setx' ? +a.X : k === 'motion_changexby' ? px + +a.DX : px, y = k === 'motion_gotoxy' ? +a.Y : k === 'motion_sety' ? +a.Y : k === 'motion_changeyby' ? py + +a.DY : py; if (down) ops.push([0, px, py, x, y, size / 2]); px = x; py = y; }); wrap('pen_changePenSizeBy', a => { size = Math.max(1, Math.min(1200, size + +a.SIZE)); }); wrap('looks_setsizeto', a => { big = +a.SIZE; }); wrap('looks_switchcostumeto', a => { cos = String(a.COSTUME); }); wrap('pen_stamp', (a, u) => { const c = u.target.getCurrentCostume(); ops.push([1, px, py, big / 100, c.name]); });
    for (const t of vm.runtime.targets) t.blocks.resetCache(); Object.defineProperty(vm.runtime.sequencer.constructor, "WARP_TIME", { get: () => 1e9, configurable: true }); vm.greenFlag(); const V = {}; for (const v of Object.values(T.variables)) V[v.name] = v; let seen = new Set(), was = null;
    for (let i = 0; i < frames * 3 && seen.size < frames; i++) {
      done = null; const c0 = count; vm.runtime._step(); const at_ = views.findIndex(v => Math.abs(v[3] - V.camX.value) < 1e-6 && Math.abs(v[5] - V.camZ.value) < 1e-6); if (at_ < 0 || seen.has(at_) || !ops.length) continue; seen.add(at_); blocks += count - c0; all++;
      const [x, y, z, ex, ey, ez, yaw] = views[at_], ca = Math.cos(yaw * Math.PI / 180), sa = Math.sin(yaw * Math.PI / 180), F = 240 / Math.tan(40 * Math.PI / 180); if (ops.some(o => o[0] && / strip /.test(o[4]))) cut++; const list = ops;
      if (globalThis.WATCH) WATCH(sd, at_, { list, view: views[at_], rooms, V });
      let wrong = 0; for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) {
        const u = (i + 0.5) / 12 - 0.5, p = [x + ca * u * W, y + (j + 0.5) / 8 * H, z - sa * u * W], sx = (ca * (p[0] - ex) - sa * (p[2] - ez)) * F / (sa * (p[0] - ex) + ca * (p[2] - ez)), sy = (p[1] - ey) * F / (sa * (p[0] - ex) + ca * (p[2] - ez)); if (Math.abs(sx) > 236 || Math.abs(sy) > 176) continue;
        let clear = true, edge = false; const free = q => { const r = at(q[0], q[2]); return r && q[1] > r.floor && q[1] < r.ceiling; }; if (!free(p)) continue; // inside a wall: a matter of taste
        for (const dx of [-0.05, 0, 0.05]) for (const dy of [-0.05, 0, 0.05]) { let c = true; const e = [p[0] + ca * dx, p[1] + dy, p[2] - sa * dx]; for (let t = 1; t < 160 && c; t++) if (!free([0, 1, 2].map(k => [ex, ey, ez][k] + (e[k] - [ex, ey, ez][k]) * t / 160.5))) c = false; if (dx === 0 && dy === 0) clear = c; else if (dx === -0.05 && dy === -0.05) edge = c; else if (c !== edge) edge = null; }
        if (edge === null) continue; // too close to a border to tell
        let top = 0; for (const o of list) if (o[0]) { const n = / strip (\d)/.exec(o[4]), w = 48 * o[3], l = sx - o[1]; if (/pic/.test(o[4]) && Math.abs(l) <= w / 2 * W / H * 64 / 48 && sy >= o[2] - 1 && sy <= o[2] + 64 * o[3] + 1) { const a = 48 * o[3], q = (l / a + 0.5) * 6; if (!n || q > +n[1] - 1.05 && q < +n[1] + 0.05) top = 1; } }
          else { const [, x0, y0, x1, y1, r] = o, d = (x1 - x0) ** 2 + (y1 - y0) ** 2, t = d ? Math.max(0, Math.min(1, ((sx - x0) * (x1 - x0) + (sy - y0) * (y1 - y0)) / d)) : 0; if (Math.hypot(sx - x0 - t * (x1 - x0), sy - y0 - t * (y1 - y0)) <= r) top = 0; }
        n++; if (clear && !top) { hid++; wrong++; } else if (!clear && top) { over++; wrong++; }
      }
      if (wrong > 6) bad.push([sd, at_, wrong]);
    }
  }
  return { hidden: hid / n * 100, over: over / n * 100, badViews: bad.length + '/' + all, blocks: Math.round(blocks / all), cutViews: cut, bad: bad.sort((a, b) => b[2] - a[2]).slice(0, 6) };
}
// a full picture, 48 x 64, so that every pixel of it counts
import { pngOf, base64 } from '../src/engine/raster.js';
const PIC = { data: base64(pngOf({ w: 48, h: 64, px: new Uint8Array(48 * 64 * 4).fill(255) })), format: 'png', w: 48, h: 64 };
if (process.argv[1]?.endsWith('things.mjs')) { console.log(JSON.stringify(await things(process.argv[3] ? new URL('../' + process.argv[3], import.meta.url).href : '..', +process.argv[2] || 8, { from: +process.argv[4] || 1 }))); process.exit(); }
