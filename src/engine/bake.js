// Turns a scene into the flat number lists the runtime consumes. Everything that can be known before the game
// starts (world positions of static objects, face planes, lighting, color ramps, fog) is computed here, once.
import { PRIMITIVES, mergeQuads, tessellate, normal, dot, rotation, apply } from './meshes.js';
import { Lighting, lightTrees, leaves, isClosed } from './light.js';
import { simplify } from './lod.js';
import { visibility } from './visibility.js';

// A ramp has 20 shades: 1-4 are darker than the ambient light (closed rooms), 5-20 go from ambient to full sun.
export const DARK = 4, LEVELS = 16 + DARK, FOGS = 8, NEAR = 0.1, SAFE_NEAR = 0.25;
export const DEFAULT_SETTINGS = {
  sky: { enabled: true, top: '#3b7dd8', horizon: '#bfe0f5' },
  fog: { enabled: true, start: 0.35 },
  sun: { yaw: 40, pitch: 50, color: '#ffffff', ambient: 0.35 },
  camera: { x: 0, y: 3, z: -8, yaw: 0, pitch: -12, fov: 75, far: 60 },
  render: { buckets: 450, maxFace: 8, lod: 1 },
  bake: { shadows: true, indoor: 0.35, faces: 80, occlusion: true }
};
export const DEFAULT_LIGHT = { type: 'point', color: '#ffd9a0', intensity: 1, range: 8, angle: 60, shadows: true };
export const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
const pack = c => c.reduce((a, v) => a * 256 + Math.max(0, Math.min(255, Math.round(v))), 0);
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const clamp01 = v => Math.max(0, Math.min(1, v));
const CHUNK = 10; // world units
const R3 = v => Math.round(v * 1e4) / 1e4;

export function meshOf(scene, name) {
  if (name === 'empty' || !name) return { verts: [], faces: [] };
  const m = PRIMITIVES[name] ? PRIMITIVES[name].make() : scene.assets?.meshes?.[name];
  if (!m) throw new Error(`Mesh "${name}" does not exist`);
  return m;
}

export class Baker {
  constructor(scene, { hide = true } = {}) {
    this.scene = scene; this.hide = hide; this.records = [];
    const s = scene.settings || {};
    this.set = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, { ...v, ...s[k] }]));
    this.mats = new Map(); this.index = new Map(); this.litAt = new Map(); this.view = [];
    this.warnings = [];
  }
  /** Register a color; returns the base index of its ramp. */
  material(hex, glow = false) {
    const key = hex.toLowerCase() + (glow ? '*' : '');
    if (!this.index.has(key)) { this.index.set(key, this.mats.size); this.mats.set(key, null); }
    return this.index.get(key) * LEVELS * this.fogs;
  }
  get fogs() { return this.set.fog.enabled ? FOGS : 1; }
  get mid() { return 1 + DARK + this.half; }
  get half() { return (LEVELS - DARK - 0.02) / 2; }
  /** A final, already lit color. Twenty of them share one ramp block, so drawing them costs the same as any other. */
  lit(c) {
    const q = c.map(v => Math.min(255, Math.round(Math.max(0, v) / 4) * 4)), k = q.join();
    if (!this.litAt.has(k)) {
      if (!this.block || this.block.length === LEVELS) { this.block = []; this.blockAt = this.mats.size * LEVELS * this.fogs; this.mats.set('@' + this.mats.size, this.block); }
      this.block.push(q); this.litAt.set(k, this.blockAt + this.block.length);
    }
    return this.litAt.get(k);
  }
  sun() { const { yaw, pitch } = this.set.sun, r = Math.PI / 180; return [Math.sin(yaw * r) * Math.cos(pitch * r), Math.sin(pitch * r), Math.cos(yaw * r) * Math.cos(pitch * r)]; }

  /** Everything that decides the light: an unchanged scene (say, while editing a script) is not lit again. */
  lighting(statics, objs) {
    const { sun, bake } = this.set;
    const lights = objs.filter(o => o.light && o.visible !== false).map(o => {
      const l = { ...DEFAULT_LIGHT, ...o.light }, m = rotation(o.rx || 0, o.ry || 0, o.rz || 0);
      return { ...l, pos: [o.x, o.y, o.z], dir: apply(m, [0, 0, 1]), color: rgb(l.color).map(v => v / 255) };
    });
    const light = new Lighting({ sun: this.sun(), sunColor: rgb(sun.color).map(v => v / 255), ambient: sun.ambient, indoor: bake.shadows ? bake.indoor : 1, shadows: bake.shadows, lights });
    for (const s of statics) if (s.o.visible !== false && !s.o.glow && s.o.castShadow !== false && s.verts.length) light.occluder(s.verts, s.world, s.closed);
    const key = JSON.stringify([sun, bake, lights, statics.map(s => [s.o.castShadow, s.o.glow, s.o.visible, s.verts, s.faces.map(f => f.v)])]);
    if (Baker.last?.key !== key) {
      const trees = lightTrees(light, statics.map(s => ({ verts: s.verts, faces: s.faces.map(f => ({ ...f, glow: s.o.glow })) })), bake.faces);
      Baker.last = { key, trees, verts: statics.map(s => s.verts), probes: null };
    }
    statics.forEach((s, i) => { s.trees = Baker.last.trees[i]; s.verts = Baker.last.verts[i]; });
    return light;
  }
  /** Brightness → position in a ramp. */
  level(v) {
    const a = this.set.sun.ambient, m = a * this.set.bake.indoor;
    if (v < a) return 1 + DARK * clamp01((v - m) / (a - m || 1));
    return 1 + DARK + 2 * this.half * clamp01((v - a) / (1 - a || 1)) ** (1 / 1.4);
  }
  /** Light for movable objects: what a small ball would receive in each cell of the level. */
  probes(light, statics, sun) {
    const L = this.lists; L.pO = []; L.pX = []; L.pY = []; L.pZ = [];
    const box = statics.filter(s => s.verts.length), none = { PROBES: 0, PNX: 1, PNY: 1, PNZ: 1, PX0: 0, PY0: 0, PZ0: 0, PCELL: 1 };
    if (!box.length || !(this.set.bake.shadows || light.lights.length)) return none;
    const lo = [1, 1, 1].map((_, k) => Math.min(...box.map(s => Math.min(...s.verts.map(v => v[k]))))), hi = [1, 1, 1].map((_, k) => Math.max(...box.map(s => Math.max(...s.verts.map(v => v[k])))));
    hi[1] += 1.5; let cell = 1, n; do { n = lo.map((v, k) => Math.max(1, Math.ceil((hi[k] - v) / cell))); if (n[0] * n[1] * n[2] <= 2500) break; cell *= 1.08; } while (true);
    if (!Baker.last.probes) {
      const P = []; for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) {
        const p = [x, y, z].map((v, k) => lo[k] + (v + 0.5) * cell); if (light.inside(p)) { P.push(null); continue; }
        const v = light.probe(p).map(b => this.level(b)), d = [0, 1, 2].map(k => (v[2 * k] - v[2 * k + 1]) / 2), mean = v.reduce((a, b) => a + b) / 6;
        const room = Math.min(mean - 1, LEVELS + 0.98 - mean), len = Math.hypot(...d), s = len > room ? room / len : 1;
        P.push([mean - this.mid, ...d.map(c => c * s)]);
      }
      for (let pass = 0; pass < 6 && P.includes(null); pass++) { // cells inside walls copy a neighbour
        const old = P.slice(); old.forEach((v, i) => { if (v) return; const x = i % n[0], z = Math.floor(i / n[0]) % n[2], y = Math.floor(i / n[0] / n[2]); for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) { const a = x + dx, b = y + dy, c = z + dz; if (a < 0 || b < 0 || c < 0 || a >= n[0] || b >= n[1] || c >= n[2]) continue; const q = old[(b * n[2] + c) * n[0] + a]; if (q) { P[i] = q; return; } } });
      }
      Baker.last.probes = P.map(p => p || [0, ...sun.map(v => v * this.half)]);
    }
    const P = Baker.last.probes, free = [0, ...sun.map(v => v * this.half)];
    if (P.every(p => p.every((v, k) => Math.abs(v - free[k]) < 0.3))) return none; // open air everywhere
    const R2 = v => Math.round(v * 100) / 100; for (const p of P) { L.pO.push(R2(p[0])); L.pX.push(R2(p[1])); L.pY.push(R2(p[2])); L.pZ.push(R2(p[3])); }
    return { PROBES: 1, PNX: n[0], PNY: n[1], PNZ: n[2], PX0: lo[0], PY0: lo[1], PZ0: lo[2], PCELL: cell };
  }

  /** Objects that walls hide, for each part of the level (see visibility.js). */
  hidden(statics, light) {
    const L = this.lists, none = { PVS: 0, VNX: 1, VNY: 1, VNZ: 1, VX0: 0, VY0: 0, VZ0: 0, VCELL: 1 }; L.visRow = []; L.visFrom = []; L.visCount = []; L.visIds = [];
    if (!this.hide || !this.set.bake.occlusion) return none;
    const walls = statics.filter(s => s.o.visible !== false && s.verts.length);
    const key = JSON.stringify([walls.map(s => [s.verts, s.world.map(f => f.v), s.o.doubleSided]), this.records.map(r => [r.id, r.faces?.map(f => f.v)])]);
    if (Baker.lastSeen?.key !== key) Baker.lastSeen = { key, pvs: visibility(walls.map(s => ({ verts: s.verts, faces: s.world, twoSided: s.o.doubleSided })), this.records, p => light.inside(p)) };
    const v = Baker.lastSeen.pvs; this.pvs = v; if (!v) return none;
    for (const r of v.row) L.visRow.push(r + 1); for (const r of v.rows) { L.visFrom.push(L.visIds.length); L.visCount.push(r.length); for (const id of r) L.visIds.push(id); }
    return { PVS: 1, VNX: v.n[0], VNY: v.n[1], VNZ: v.n[2], VX0: v.lo[0], VY0: v.lo[1], VZ0: v.lo[2], VCELL: v.cell };
  }

  bake(promoted = new Set()) {
    const objs = this.scene.objects;
    const L = this.lists = {}; const add = (k, v) => (L[k] ||= []).push(v);
    for (const k of ['vx', 'vy', 'vz', 'fa', 'fb', 'fc', 'fd', 'fnx', 'fny', 'fnz', 'fnd', 'fmat', 'shade', 'solids']) L[k] = [];
    const sun = this.sun(), { buckets: NB, maxFace, lod } = this.set.render, chunks = [];
    const layers = Math.max(1, ...objs.map(o => 1 + (o.layer ?? 1)));
    // ---- 1. geometry
    const items = objs.map((o, idx) => {
      const dyn = o.mobility === 'movable' || promoted.has(idx + 1), src = meshOf(this.scene, o.mesh), mesh = mergeQuads(src);
      const pos = [o.x || 0, o.y || 0, o.z || 0], scale = [o.sx ?? 1, o.sy ?? 1, o.sz ?? 1].map(v => v || 0.001);
      const rot = rotation(o.rx || 0, o.ry || 0, o.rz || 0), flip = !dyn && scale[0] * scale[1] * scale[2] < 0;
      const place = m => {
        let verts = m.verts, faces = m.faces.map(f => flip ? { ...f, v: f.v.slice().reverse() } : f), world = faces;
        if (!dyn) {
          verts = verts.map(v => apply(rot, v.map((c, k) => c * scale[k])).map((c, k) => c + pos[k])); world = faces;
          if ((o.layer ?? 1) !== 0) ({ verts, faces } = tessellate({ verts, faces }, o.maxFace ?? maxFace));
        }
        if (o.doubleSided) faces = faces.flatMap(f => [f, { ...f, v: f.v.slice().reverse() }]);
        return { verts, faces, world };
      };
      const it = { o, dyn, pos, scale, src, closed: isClosed(src), ...place(mesh), far: [] };
      if (lod > 0) for (const r of [0.45, 0.15]) { const m = simplify(src, r); it.far.push(m ? place(m) : null); }
      return it;
    });
    // ---- 2. light
    const statics = items.filter(i => !i.dyn), light = this.lighting(statics, objs);
    const probes = this.probes(light, statics, sun);
    // ---- 3. lists for the engine
    const F0 = 240 / Math.tan(this.set.camera.fov * Math.PI / 360), extra = [];
    const GEO = ['oT0', 'oTN', 'oQ0', 'oQN', 'oV0', 'oVN'], geo = Object.fromEntries(GEO.map(k => [k, []]));
    const emit = (o, dyn, verts, faces, to, view) => {
      const V0 = L.vx.length, used = new Map();
      const at = i => { if (!used.has(i)) { used.set(i, L.vx.length + 1); const v = verts[i]; add('vx', R3(v[0])); add('vy', R3(v[1])); add('vz', R3(v[2])); } return used.get(i); };
      const put = f => {
        const n = normal(verts, f.v), c = f.v.map(i => verts[i]).reduce((a, b) => a.map((x, k) => x + b[k] / f.v.length), [0, 0, 0]);
        const hex = f.color && !o.overrideColor ? f.color : o.color || '#c8c8c8';
        const w = f.v.slice().reverse().map(at); // counter-clockwise on screen
        add('fa', w[0]); add('fb', w[1]); add('fc', w[2]); add('fd', w[3] || 0);
        add('fnx', R3(n[0])); add('fny', R3(n[1])); add('fnz', R3(n[2])); add('fnd', R3(dot(n, c)));
        if (dyn) { add('fmat', this.material(hex, o.glow) + this.mid); add('shade', 0); }
        else { const lit = rgb(hex).map((v, k) => v * f.rgb[k]); add('fmat', 0); add('shade', this.lit(lit)); view?.faces.push({ v: f.v, rgb: lit.map(v => Math.min(255, v)) }); }
      };
      const tri = faces.filter(f => f.v.length === 3), qd = faces.filter(f => f.v.length === 4);
      to('oT0', L.fa.length + 1); tri.forEach(put); to('oTN', tri.length); to('oQ0', L.fa.length + 1); qd.forEach(put); to('oQN', qd.length);
      to('oV0', V0 + 1); to('oVN', L.vx.length - V0);
    };
    const flat = (trees, min) => trees.flatMap(t => leaves(t, min)).map(n => ({ ...n.f, v: n.v, rgb: n.rgb }));
    items.forEach((it, idx) => {
      const { o, dyn, pos, scale, verts } = it;
      const near = dyn ? it.faces : flat(it.trees, 0), view = dyn ? null : { id: o.id, verts, faces: [] }; if (view) this.view.push(view);
      // big static objects are cut into blocks: each one is culled and simplified on its own
      const own = []; if (!dyn && near.length > 6 && verts.length) {
        const cells = new Map(), put = t => {
          if (t.kids && t.size > CHUNK) return t.kids.forEach(put);
          const c = [0, 1, 2].map(k => t.v.reduce((a, i) => a + verts[i][k], 0) / t.v.length), key = c.map(v => Math.floor(v / CHUNK)).join(); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(t);
        };
        const span = Math.max(...[0, 1, 2].map(k => Math.max(...verts.map(v => v[k])) - Math.min(...verts.map(v => v[k]))));
        if (span > CHUNK) { it.trees.forEach(put); if (cells.size > 1) own.push(...cells.values()); }
      }
      if (own.length) { emit(o, dyn, verts, [], (k, v) => geo[k].push(v)); chunks.push({ it, own, view }); }
      else emit(o, dyn, verts, near, (k, v) => geo[k].push(v), view);
      const ref = dyn ? [0, 0, 0] : pos, R = Math.max(0.01, ...verts.map(v => Math.hypot(v[0] - ref[0], v[1] - ref[1], v[2] - ref[2])));
      if (dyn ? near.length : near.length && !own.length) this.records.push(dyn ? { id: idx + 1 } : { id: idx + 1, verts, faces: near, twoSided: o.doubleSided });
      add('oR', own.length ? 0 : R3(R));
      // simpler versions, used when the object gets small on screen
      const size = R * (dyn ? Math.max(...scale.map(Math.abs)) : 1); let count = near.length, chain = [];
      if (!own.length) it.far.forEach((m, k) => {
        const d = size * F0 / [48, 18][k] * lod; let fv = verts, ff;
        if (dyn) { if (!m) return; fv = m.verts; ff = m.faces; } else if (m) {
          const ref = it.trees.map(t => ({ rgb: t.rgb, c: it.verts[t.v[0]].map((_, k) => t.v.reduce((a, i) => a + verts[i][k], 0) / t.v.length), n: normal(verts, t.v) }));
          fv = m.verts; ff = m.faces.map(f => { const n = normal(fv, f.v), c = [0, 1, 2].map(k => f.v.reduce((a, i) => a + fv[i][k], 0) / f.v.length); let b = null, bd = 1e9; for (const r of ref) { const e = Math.hypot(...c.map((x, k) => x - r.c[k])) + (1 - dot(n, r.n)) * R; if (e < bd) { bd = e; b = r; } } return { ...f, rgb: b.rgb }; });
        } else ff = flat(it.trees, 14 * Math.max(0.1, d - size) / F0);
        if (ff.length > count * 0.75 || count - ff.length < 3) return; count = ff.length; chain.push({ d, fv, ff });
      });
      add('oFar1', chain[0] ? R3(chain[0].d) : 1e9); add('oFar2', chain[1] ? R3(chain[1].d) : 1e9); add('oLod', 0);
      if (chain.length) extra.push({ idx, o, dyn, chain });
      add('iX', pos[0]); add('iY', pos[1]); add('iZ', pos[2]);
      add('iRX', o.rx || 0); add('iRY', o.ry || 0); add('iRZ', o.rz || 0);
      add('iSX', scale[0]); add('iSY', scale[1]); add('iSZ', scale[2]);
      add('iVis', o.visible === false ? 0 : 1);
      add('oDyn', dyn ? 1 : 0);
      add('oLayer', (o.layer ?? 1) * NB);
      // axis-aligned bounds relative to the position, in units of the object's scale
      const bv = verts.length ? verts : [[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]].map(v => dyn ? v : v.map((c, k) => c * scale[k] + pos[k]));
      [0, 1, 2].forEach(k => {
        const lo = Math.min(...bv.map(v => v[k])) - ref[k], hi = Math.max(...bv.map(v => v[k])) - ref[k], s = dyn ? 1 : scale[k];
        add('h' + 'XYZ'[k], R3(Math.abs((hi - lo) / 2 / s))); add('c' + 'XYZ'[k], R3((hi + lo) / 2 / s));
      });
      if (o.solid) L.solids.push(idx + 1);
    });
    for (const { it, own, view } of chunks) for (const trees of own) {
      const near = flat(trees, 0); if (!near.length) continue;
      const used = [...new Set(near.flatMap(f => f.v))].map(i => it.verts[i]), lo = [0, 1, 2].map(k => Math.min(...used.map(v => v[k]))), hi = [0, 1, 2].map(k => Math.max(...used.map(v => v[k])));
      const c = lo.map((v, k) => (v + hi[k]) / 2), R = Math.max(...used.map(v => Math.hypot(...v.map((x, k) => x - c[k])))), idx = geo.oT0.length;
      this.records.push({ id: idx + 1, verts: it.verts, faces: near, twoSided: it.o.doubleSided });
      emit(it.o, false, it.verts, near, (k, v) => geo[k].push(v), view);
      ['iX', 'iY', 'iZ'].forEach((k, i) => add(k, R3(c[i]))); for (const k of ['iRX', 'iRY', 'iRZ']) add(k, 0); for (const k of ['iSX', 'iSY', 'iSZ']) add(k, 1);
      add('iVis', it.o.visible === false ? 0 : 1); add('oDyn', 0); add('oLayer', (it.o.layer ?? 1) * NB); add('oR', R3(R));
      const chain = []; let count = near.length;
      if (lod > 0) for (const px of [10, 22]) { const d = R + F0 / 11 * (px / 10) * lod, ff = flat(trees, px * (d - R) / F0); if (ff.length > count * 0.75) continue; count = ff.length; chain.push({ d, fv: it.verts, ff }); }
      add('oFar1', chain[0] ? R3(chain[0].d) : 1e9); add('oFar2', chain[1] ? R3(chain[1].d) : 1e9); add('oLod', 0);
      if (chain.length) extra.push({ idx, o: it.o, dyn: false, chain });
    }
    const NDRAW = geo.oT0.length, pvs = this.hidden(statics, light);
    this.nearFaces = L.fa.length;
    for (const { idx, o, dyn, chain } of extra) { L.oLod[idx] = geo.oT0.length + 1; for (const { fv, ff } of chain) emit(o, dyn, fv, ff, (k, v) => geo[k].push(v)); }
    for (const k of GEO) L[k] = geo[k];
    for (const [k, i] of [['oPO', 0], ['oPX', 1], ['oPY', 2], ['oPZ', 3]]) L[k] = L.iX.map(() => i ? sun[i - 1] * this.half : 0);
    const NV = L.vx.length, NF = L.fa.length, SV = 400, SF = 250;
    const zeros = n => new Array(n).fill(0);
    L.sx = zeros(NV + SV); L.sy = zeros(NV + SV); L.cz = zeros(NV + SV);
    for (const k of ['fa', 'fb', 'fc', 'fd', 'shade']) L[k].push(...zeros(SF));
    L.next = zeros(NF + SF);
    L.bucket = zeros(NB * layers);
    for (const [a, b] of [['oX', 'iX'], ['oY', 'iY'], ['oZ', 'iZ'], ['oRX', 'iRX'], ['oRY', 'iRY'], ['oRZ', 'iRZ'], ['oSX', 'iSX'], ['oSY', 'iSY'], ['oSZ', 'iSZ'], ['oVis', 'iVis']]) L[a] = (L[b] ||= []).slice();
    L.oMat = zeros(NDRAW); L.oGround = zeros(NDRAW);

    // depth buckets are logarithmic: constant relative precision near and far
    const far = this.set.camera.far, zmax = far * 1.3;
    const Bk = (NB - 1) / Math.log(zmax / SAFE_NEAR), A = 1 + Bk * Math.log(zmax);
    L.fogOf = [];
    for (let l = 0; l < layers; l++) for (let b = 1; b <= NB; b++) {
      const z = Math.exp((A - b) / Bk), s = this.set.fog.start * far;
      const t = this.set.fog.enabled ? Math.max(0, Math.min(1, (z - s) / (far - s))) : 0;
      L.fogOf.push(Math.min(this.fogs - 1, Math.floor(t * this.fogs)) * LEVELS);
    }
    this.consts = {
      NOBJ: NDRAW, NSOLID: L.solids.length, NV, NF, VMAX: NV + SV, FMAX: NF + SF, NB, NBUCKETS: NB * layers, NEAR, SAFE_NEAR,
      BUCKET_A: A, BUCKET_A3: A + Bk * Math.log(3), BUCKET_A4: A + Bk * Math.log(4), BUCKET_B: Bk,
      ...probes, ...pvs, LODS: extra.length ? 1 : 0,
      SKY: this.set.sky.enabled ? 1 : 0, SKY_BANDS: 12, SKY_STEP: 36
    };
    this.sunHalf = sun.map(v => v * this.half);
    return this;
  }
  /** Colors as plain decimals: Scratch parses those faster than "#rrggbb" text. */
  finish() {
    const { sky, sun, bake } = this.set, L = this.lists;
    const hz = rgb(sky.horizon), top = rgb(sky.top), sc = rgb(sun.color).map(v => v / 255);
    L.ramp = [];
    for (const key of this.mats.keys()) {
      if (key[0] === '@') { const cs = this.mats.get(key); for (let f = 0; f < this.fogs; f++) for (let l = 0; l < LEVELS; l++) L.ramp.push(pack(mix(cs[l] || [0, 0, 0], hz, this.fogs > 1 ? f / (this.fogs - 1) : 0))); continue; }
      const glow = key.endsWith('*'), c = rgb(key);
      for (let f = 0; f < this.fogs; f++) for (let l = 0; l < LEVELS; l++) {
        const t = Math.max(0, l - DARK) / (LEVELS - DARK - 1), lit = sun.ambient + (1 - sun.ambient) * t ** 1.4, dark = l < DARK ? bake.indoor + (1 - bake.indoor) * l / DARK : 1;
        const col = glow ? c : c.map((v, k) => v * dark * (sun.ambient + (lit - sun.ambient) * sc[k]));
        L.ramp.push(pack(mix(col, hz, this.fogs > 1 ? f / (this.fogs - 1) : 0)));
      }
    }
    // band 1 starts at the horizon; below it the backdrop shows the horizon color
    L.sky = Array.from({ length: 12 }, (_, i) => pack(mix(hz, top, Math.min(1, i / 10))));
    return L;
  }
}
