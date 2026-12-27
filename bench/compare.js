// Renders the same geometry from the same camera in another engine and in Atera, on the same Scratch VM.
// bench/tmp/*.sb3 are downloaded copies used only for measuring; they are not part of this repository.
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { exportSb3 } from '../src/engine/game.js';
import { mergeQuads } from '../src/engine/meshes.js';
const wait = ms => new Promise(r => setTimeout(r, ms));

export async function open(id, drop = []) {
  const z = unzipSync(new Uint8Array(await (await fetch(`/bench/tmp/${id}.sb3`)).arrayBuffer()));
  const j = JSON.parse(strFromU8(z['project.json']));
  j.targets = j.targets.filter(t => !drop.includes(t.name)); j.monitors = [];
  z['project.json'] = strToU8(JSON.stringify(j));
  const p = await window.load(zipSync(z).buffer); if (window.COUNT) count(p); p.start(); await wait(3000); return p;
}
const all = p => p.vm.runtime.targets.flatMap(t => Object.values(t.variables));
export const get = (p, n) => all(p).find(v => v.name === n)?.value;
export const put = (p, o) => { for (const k in o) { const v = all(p).find(v => v.name === k); if (!v) throw Error(k); v.value = o[k]; } };
/** Average milliseconds and pen strokes per frame, driving the VM by hand. */
export function measure(p, frames = 60, each) {
  const rt = p.vm.runtime, r = p.renderer; clearInterval(rt._steppingInterval);
  let lines = 0; const L = r.penLine, P = r.penPoint;
  const run = n => { const ts = []; for (let i = 0; i < n; i++) { each?.(i); const t = performance.now(); rt._step(); ts.push(performance.now() - t); } return ts.sort((a, b) => a - b); };
  run(40);
  r.penLine = function (...a) { lines++; return L.apply(this, a); }; r.penPoint = function (...a) { lines++; return P.apply(this, a); };
  run(4); r.penLine = L; r.penPoint = P;
  r.penLine = r.penPoint = () => {}; const bt = run(30); const blocksOnly = +bt[15].toFixed(2); r.penLine = L; r.penPoint = P;
  const ts = run(frames); const px = new Uint8Array(4); r._gl.readPixels(0, 0, 1, 1, r._gl.RGBA, r._gl.UNSIGNED_BYTE, px);
  return { ms: +ts[ts.length >> 1].toFixed(2), p90: +ts[Math.floor(ts.length * 0.9)].toFixed(2), strokes: lines / 4, blocksOnly };
}
export async function atera(meshes, cam, mobility) {
  const objects = meshes.map((m, i) => ({ name: 'M' + i, mesh: 'm' + i, x: 0, y: 0, z: 0, sx: m.s, sy: m.s, sz: m.s, mobility, color: '#cccccc' }));
  const scene = { name: 'bench', objects, assets: { scripts: {}, sounds: {}, meshes: Object.fromEntries(meshes.map((m, i) => ['m' + i, m])) },
    settings: { sky: { enabled: false, top: '#3b7dd8', horizon: '#bfe0f5' }, fog: { enabled: false }, camera: { ...cam, fov: 2 * Math.atan(240 / cam.F) * 180 / Math.PI }, render: { maxFace: 0 } } };
  const { data, stats } = exportSb3(scene); const p = await window.load(data); if (window.COUNT) count(p); p.start(); await wait(1200); return { p, stats };
}
const hex = v => typeof v === 'string' && v[0] === '#' ? v.slice(0, 7) : '#' + (Number(v) & 0xffffff).toString(16).padStart(6, '0');

export async function lunarMesh() {
  const p = await open('701357596', ['Skybox', 'Audio', '-']);
  const V = get(p, '~verts').map(Number), T = get(p, '~face').map(Number), verts = [], faces = [];
  for (let i = 0; i + 2 < V.length; i += 3) verts.push([-V[i], V[i + 1], -V[i + 2]]);
  const M = get(p, '~triMaterial'), names = get(p, '~materials'), cols = get(p, '~materialColor');
  for (let i = 0; i + 2 < T.length; i += 3) faces.push({ v: [T[i], T[i + 1], T[i + 2]].map(k => k - 1).reverse(), color: hex(cols[names.findIndex(n => String(n).toLowerCase() === String(M[i / 3]).toLowerCase())] || '#ffffff') });
  return { verts, faces, s: 1.5, F: +get(p, 'fov') };
}
export const CAM = { x: 60, y: 110, z: -330, yaw: -10, pitch: -5, far: 5000 };
export async function lunar(cam = { x: 60, y: 110, z: -330, yaw: -10, pitch: -5 }, keep) {
  const p = await open('701357596', ['Skybox', 'Audio', '-']);
  const F = +get(p, 'fov');
  const set = { '@CameraX': cam.x, '@CameraY': cam.y, '@CameraZ': cam.z, '@CameraRotateX': cam.pitch, '@CameraRotateY': -cam.yaw, '@CameraRotateZ': 0 };
  const ref = measure(p, 60, () => put(p, set));
  cam = { x: +get(p, '@CameraX'), y: +get(p, '@CameraY'), z: +get(p, '@CameraZ'), yaw: -get(p, '@CameraRotateY'), pitch: +get(p, '@CameraRotateX') };
  const V = get(p, '~verts').map(Number), T = get(p, '~face').map(Number), M = get(p, '~triMaterial'), names = get(p, '~materials'), cols = get(p, '~materialColor');
  const verts = []; for (let i = 0; i + 2 < V.length; i += 3) verts.push([-V[i], V[i + 1], -V[i + 2]]); // Lunar turns every mesh by 180 degrees
  const faces = []; for (let i = 0; i + 2 < T.length; i += 3) faces.push({ v: [T[i], T[i + 1], T[i + 2]].map(k => k - 1).reverse(), color: hex(cols[names.findIndex(n => String(n).toLowerCase() === String(M[i / 3]).toLowerCase())] || '#ffffff') });
  const shot = p.canvas; if (keep === 'lunar') return { ref, shot };
  const mesh = { verts, faces, s: 1.5 };
  const out = { lunar: ref, tris: faces.length };
  out.cam = cam;
  for (const [label, m, mob] of [['same mesh, movable', mesh, 'movable'], ['same mesh, static', mesh, 'static'], ['merged 12°, movable', { ...mergeQuads(mesh, 12), s: 1.5 }, 'movable']]) { const a = await atera([m], { ...cam, far: 5000, F }, mob); out[label] = { ...measure(a.p), drawn: a.p.read('drawn'), faces: a.stats.faces }; }
  return out;
}
export async function interstellar(cam, flip = true) {
  const p = await open('923196031', ['Skybox', 'Audio', 'Movement']);
  const g = n => get(p, n).map ? get(p, n) : get(p, n);
  const F = +get(p, 'FOV');
  const base = { x: +get(p, 'camX'), y: +get(p, 'camY'), z: +get(p, 'camZ'), yaw: +get(p, 'camRotX'), pitch: +get(p, 'camRotY') };
  cam ||= base;
  const set = { camX: cam.x, camY: cam.y, camZ: cam.z, camRotX: cam.yaw, camRotY: cam.pitch };
  const before = +get(p, '~faces');
  // only the island: hide every other object
  const nm = get(p, 'objectName'), tg = get(p, 'renderToggle') , meshName = get(p, 'objectData');
  const keep = nm.map((_, i) => meshName[(i + 1) * 11 - 9 - 1] === 'island');
  for (let i = 0; i < nm.length; i++) tg[i] = keep[i] ? 1 : 0;
  const ref = measure(p, 60);
  const D = g('meshData').map(Number), names = g('meshes'), col = g('materialColor'), X = g('vertX'), Y = g('vertY'), Z = g('vertZ');
  const pick = (name, s, pos) => {
    const id = names.findIndex(n => String(n).toLowerCase() === name) + 1, r = k => [D[(id - 1) * 4 - k - 1], D[id * 4 - k - 1]];
    const [v0, v1] = r(3), verts = []; for (let i = v0; i < v1; i++) verts.push([+X[i], +Y[i], +Z[i]]);
    const faces = []; const q = ['A', 'B', 'C', 'D'].map(c => g('quadVertIndex' + c)), t = ['A', 'B', 'C'].map(c => g('triVertIndex' + c));
    const [q0, q1] = r(1), [t0, t1] = r(0), qc = g('quadColor'), tc = g('triColor');
    for (let i = q0; i < q1; i++) faces.push({ v: q.map(l => +l[i] - 1), color: hex(col[qc[i] - 1] || '#ff0000') });
    for (let i = t0; i < t1; i++) faces.push({ v: t.map(l => +l[i] - 1), color: hex(col[tc[i] - 1] || '#ff0000') });
    if (flip) faces.forEach(f => f.v.reverse());
    return { verts, faces, s, pos };
  };
  const out = { base, D: D.slice(0, 24), names, facesInView: before, interstellar: ref };
  const isl = pick('island', 8), a = await atera([isl], { ...cam, far: 100000, F }, 'static');
  out.atera = { ...measure(a.p), drawn: a.p.read('drawn'), faces: a.stats.faces }; void set;
  return out;
}
/** How many blocks of each kind run in one frame (must be installed before the project starts). */
export function count(p) {
  const prim = p.vm.runtime._primitives, n = p.counts = {};
  for (const k in prim) { const f = prim[k]; n[k] = 0; prim[k] = function (a, u) { n[k]++; return f.call(this, a, u); }; }
}
export function perFrame(p) {
  const rt = p.vm.runtime; clearInterval(rt._steppingInterval);
  for (const k in p.counts) p.counts[k] = 0;
  for (let i = 0; i < 4; i++) rt._step();
  const e = Object.entries(p.counts).filter(e => e[1]).map(([k, v]) => [k, v / 4]).sort((a, b) => b[1] - a[1]);
  return { total: Math.round(e.reduce((a, b) => a + b[1], 0)), top: Object.fromEntries(e.slice(0, 16)) };
}
Object.assign(window, { bench: { lunarMesh, CAM, count, perFrame, open, get, put, measure, atera, lunar, interstellar } });
