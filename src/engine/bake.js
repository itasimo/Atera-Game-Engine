// Turns a scene into the flat number lists the runtime consumes. Everything that can be known before the game
// starts (world positions of static objects, face planes, lighting, color ramps, fog) is computed here, once.
import { PRIMITIVES, mergeQuads, tessellate, normal, dot, rotation, apply } from './meshes.js';

export const LEVELS = 16, FOGS = 8, NEAR = 0.1, SAFE_NEAR = 0.25;
export const DEFAULT_SETTINGS = {
  sky: { enabled: true, top: '#3b7dd8', horizon: '#bfe0f5' },
  fog: { enabled: true, start: 0.35 },
  sun: { yaw: 40, pitch: 50, color: '#ffffff', ambient: 0.35 },
  camera: { x: 0, y: 3, z: -8, yaw: 0, pitch: -12, fov: 75, far: 60 },
  render: { buckets: 450, maxFace: 8 }
};
export const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
const pack = c => c.reduce((a, v) => a * 256 + Math.max(0, Math.min(255, Math.round(v))), 0);
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const R3 = v => Math.round(v * 1e4) / 1e4;

export function meshOf(scene, name) {
  if (name === 'empty' || !name) return { verts: [], faces: [] };
  const m = PRIMITIVES[name] ? PRIMITIVES[name].make() : scene.assets?.meshes?.[name];
  if (!m) throw new Error(`Mesh "${name}" does not exist`);
  return m;
}

export class Baker {
  constructor(scene) {
    this.scene = scene;
    const s = scene.settings || {};
    this.set = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, { ...v, ...s[k] }]));
    this.mats = new Map();
    this.warnings = [];
  }
  /** Register a color; returns the base index of its ramp. */
  material(hex, glow = false) {
    const key = hex.toLowerCase() + (glow ? '*' : '');
    if (!this.mats.has(key)) this.mats.set(key, this.mats.size);
    return this.mats.get(key) * LEVELS * this.fogs;
  }
  get fogs() { return this.set.fog.enabled ? FOGS : 1; }
  get mid() { return 1 + (LEVELS - 0.02) / 2; }
  get half() { return (LEVELS - 0.02) / 2; }
  sun() { const { yaw, pitch } = this.set.sun, r = Math.PI / 180; return [Math.sin(yaw * r) * Math.cos(pitch * r), Math.sin(pitch * r), Math.cos(yaw * r) * Math.cos(pitch * r)]; }

  bake(promoted = new Set()) {
    const objs = this.scene.objects;
    const L = {}; const add = (k, v) => (L[k] ||= []).push(v);
    for (const k of ['vx', 'vy', 'vz', 'fa', 'fb', 'fc', 'fd', 'fnx', 'fny', 'fnz', 'fnd', 'fmat', 'shade', 'solids']) L[k] = [];
    const sun = this.sun(), { buckets: NB, maxFace } = this.set.render;
    const layers = Math.max(1, ...objs.map(o => 1 + (o.layer ?? 1)));
    objs.forEach((o, idx) => {
      const dyn = o.mobility === 'movable' || promoted.has(idx + 1);
      let mesh = mergeQuads(meshOf(this.scene, o.mesh));
      const pos = [o.x || 0, o.y || 0, o.z || 0], scale = [o.sx ?? 1, o.sy ?? 1, o.sz ?? 1].map(v => v || 0.001);
      const rot = rotation(o.rx || 0, o.ry || 0, o.rz || 0);
      const flip = scale[0] * scale[1] * scale[2] < 0;
      let verts = mesh.verts, faces = mesh.faces.map(f => flip ? { ...f, v: f.v.slice().reverse() } : f);
      if (!dyn) {
        verts = verts.map(v => apply(rot, v.map((c, k) => c * scale[k])).map((c, k) => c + pos[k]));
        if ((o.layer ?? 1) !== 0) ({ verts, faces } = tessellate({ verts, faces }, o.maxFace ?? maxFace));
      } else if (flip) faces = mesh.faces;
      if (o.doubleSided) faces = faces.flatMap(f => [f, { ...f, v: f.v.slice().reverse() }]);
      const V0 = L.vx.length;
      for (const v of verts) { add('vx', R3(v[0])); add('vy', R3(v[1])); add('vz', R3(v[2])); }
      const put = f => {
        const n = normal(verts, f.v), c = f.v.map(i => verts[i]).reduce((a, b) => a.map((x, k) => x + b[k] / f.v.length), [0, 0, 0]);
        const base = this.material(f.color && !o.overrideColor ? f.color : o.color || '#c8c8c8', o.glow);
        const w = f.v.slice().reverse().map(i => V0 + i + 1); // counter-clockwise on screen
        add('fa', w[0]); add('fb', w[1]); add('fc', w[2]); add('fd', w[3] || 0);
        add('fnx', R3(n[0])); add('fny', R3(n[1])); add('fnz', R3(n[2])); add('fnd', R3(dot(n, c)));
        add('fmat', base + this.mid); add('shade', dyn ? 0 : Math.floor(base + this.mid + this.half * dot(n, sun)));
      };
      add('oT0', L.fa.length + 1); const tri = faces.filter(f => f.v.length === 3); tri.forEach(put); add('oTN', tri.length);
      add('oQ0', L.fa.length + 1); const qd = faces.filter(f => f.v.length === 4); qd.forEach(put); add('oQN', qd.length);
      add('oV0', V0 + 1); add('oVN', verts.length);
      add('iX', pos[0]); add('iY', pos[1]); add('iZ', pos[2]);
      add('iRX', o.rx || 0); add('iRY', o.ry || 0); add('iRZ', o.rz || 0);
      add('iSX', scale[0]); add('iSY', scale[1]); add('iSZ', scale[2]);
      add('iVis', o.visible === false ? 0 : 1);
      add('oDyn', dyn ? 1 : 0);
      add('oLayer', (o.layer ?? 1) * NB);
      const ref = dyn ? [0, 0, 0] : pos;
      add('oR', R3(Math.max(0.01, ...verts.map(v => Math.hypot(v[0] - ref[0], v[1] - ref[1], v[2] - ref[2])))));
      // axis-aligned bounds relative to the position, in units of the object's scale
      const bv = verts.length ? verts : [[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]].map(v => dyn ? v : v.map((c, k) => c * scale[k] + pos[k]));
      [0, 1, 2].forEach(k => {
        const lo = Math.min(...bv.map(v => v[k])) - ref[k], hi = Math.max(...bv.map(v => v[k])) - ref[k], s = dyn ? 1 : scale[k];
        add('h' + 'XYZ'[k], R3(Math.abs((hi - lo) / 2 / s))); add('c' + 'XYZ'[k], R3((hi + lo) / 2 / s));
      });
      if (o.solid) L.solids.push(idx + 1);
    });
    const NV = L.vx.length, NF = L.fa.length, SV = 400, SF = 250;
    const zeros = n => new Array(n).fill(0);
    L.sx = zeros(NV + SV); L.sy = zeros(NV + SV); L.cz = zeros(NV + SV);
    for (const k of ['fa', 'fb', 'fc', 'fd', 'shade']) L[k].push(...zeros(SF));
    L.next = zeros(NF + SF);
    L.bucket = zeros(NB * layers);
    for (const [a, b] of [['oX', 'iX'], ['oY', 'iY'], ['oZ', 'iZ'], ['oRX', 'iRX'], ['oRY', 'iRY'], ['oRZ', 'iRZ'], ['oSX', 'iSX'], ['oSY', 'iSY'], ['oSZ', 'iSZ'], ['oVis', 'iVis']]) L[a] = (L[b] ||= []).slice();
    L.oMat = zeros(objs.length); L.oGround = zeros(objs.length);

    // depth buckets are logarithmic: constant relative precision near and far
    const far = this.set.camera.far, zmax = far * 1.3;
    const Bk = (NB - 1) / Math.log(zmax / SAFE_NEAR), A = 1 + Bk * Math.log(zmax);
    L.fogOf = [];
    for (let l = 0; l < layers; l++) for (let b = 1; b <= NB; b++) {
      const z = Math.exp((A - b) / Bk), s = this.set.fog.start * far;
      const t = this.set.fog.enabled ? Math.max(0, Math.min(1, (z - s) / (far - s))) : 0;
      L.fogOf.push(Math.min(this.fogs - 1, Math.floor(t * this.fogs)) * LEVELS);
    }
    this.lists = L;
    this.consts = {
      NOBJ: objs.length, NSOLID: L.solids.length, NV, NF, VMAX: NV + SV, FMAX: NF + SF, NB, NBUCKETS: NB * layers, NEAR, SAFE_NEAR,
      BUCKET_A: A, BUCKET_A3: A + Bk * Math.log(3), BUCKET_A4: A + Bk * Math.log(4), BUCKET_B: Bk,
      SKY: this.set.sky.enabled ? 1 : 0, SKY_BANDS: 12, SKY_STEP: 36
    };
    this.sunHalf = sun.map(v => v * this.half);
    return this;
  }
  /** Colors as plain decimals: Scratch parses those faster than "#rrggbb" text. */
  finish() {
    const { sky, sun, camera } = this.set, L = this.lists;
    const hz = rgb(sky.horizon), top = rgb(sky.top), sc = rgb(sun.color).map(v => v / 255);
    L.ramp = [];
    for (const key of this.mats.keys()) {
      const glow = key.endsWith('*'), c = rgb(key);
      for (let f = 0; f < this.fogs; f++) for (let l = 0; l < LEVELS; l++) {
        const t = l / (LEVELS - 1), lit = sun.ambient + (1 - sun.ambient) * t ** 1.4;
        const col = glow ? c : c.map((v, k) => v * (sun.ambient + (lit - sun.ambient) * sc[k]));
        L.ramp.push(pack(mix(col, hz, this.fogs > 1 ? f / (this.fogs - 1) : 0)));
      }
    }
    // band 1 starts at the horizon; below it the backdrop shows the horizon color
    L.sky = Array.from({ length: 12 }, (_, i) => pack(mix(hz, top, Math.min(1, i / 10))));
    void camera;
    return L;
  }
}
