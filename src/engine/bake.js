// Turns a scene into the flat number lists the runtime consumes. Everything that can be known before the game
// starts (world positions of static objects, face planes, lighting, color ramps, fog) is computed here, once.
import { PRIMITIVES, mergeQuads, tessellate, normal, dot, rotation, apply } from './meshes.js';
import { Lighting, lightTrees, leaves, isClosed } from './light.js';
import { simplify } from './lod.js';
import { visibility } from './visibility.js';
import { bury, sink, raised, tree, hull } from './order.js';
import { doing } from './progress.js';
import { impostors, STEP, packs, roundShadows, FLATS, VIEWS, TILTS } from './impostor.js';
import { turningSides } from './physics.js';
import { attachLists } from './attach.js';
import { zonesOf, zoneLists } from './zones.js';
import { SkySet } from './sky.js';
import { reach, FALL, INV } from './moving.js';
import { solidColor } from '../sector/textures.js';
import { hueOf, fewer } from './hues.js';
import { isEmitter, planOf, emitterBox, particleLists } from './particles.js';
import { isSprite, spriteBox, aspectOf, Pictures } from './sprites.js';
import { Texturer, prepare, mapper, unplace } from './texture.js';

// A ramp has 20 shades: 1-4 are darker than the ambient light (closed rooms), 5-20 go from ambient to full sun.
export const DARK = 4, LEVELS = 16 + DARK, FOGS = 8, NEAR = 0.1, SAFE_NEAR = 0.25;
export const DEFAULT_SETTINGS = {
  sky: { enabled: true, top: '#3b7dd8', horizon: '#bfe0f5' },
  fog: { enabled: true, start: 0.35 },
  sun: { yaw: 40, pitch: 50, color: '#ffffff', ambient: 0.35 },
  camera: { x: 0, y: 3, z: -8, yaw: 0, pitch: -12, fov: 75, far: 60 },
  render: { buckets: 450, maxFace: 8, lod: 1, stamps: true, adapt: true, round: true },
  bake: { shadows: true, indoor: 0.35, faces: 80, occlusion: true, moving: 5 }
};
export const DEFAULT_LIGHT = { type: 'point', color: '#ffd9a0', intensity: 1, range: 8, angle: 60, shadows: true };
export const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
const pack = c => c.reduce((a, v) => a * 256 + Math.max(0, Math.min(255, Math.round(v))), 0);
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const clamp01 = v => Math.max(0, Math.min(1, v));
const CHUNK = 10, BLOCKS = 48; // big static objects are cut into blocks of this size in world units, or bigger to have at most so many
const STAMP = 28; // radius on screen, in pixels, below which an object becomes one picture
const R3 = v => Math.round(v * 1e4) / 1e4;
const R6 = v => Math.round(v * 1e6) / 1e6, SIDES = 8; // more sides than this (cylinders, balls): the box around them is used

/** Lit while the game runs: because it moves, or because the user left it out of the baking. */
export const realTime = o => o.mobility === 'movable' || o.bake === false;

/** Sets of quads on the same plane, where testing the plane once and projecting its corners apart costs less. */
function coplanar(verts, faces) {
  const by = new Map(), uses = new Map();
  for (const f of faces) { if (f.v.length === 4) { const n = normal(verts, f.v), k = [...n, dot(n, verts[f.v[0]])].map(v => Math.round(v * 500) || 0).join(); if (!by.has(k)) by.set(k, []); by.get(k).push(f); } for (const i of f.v) uses.set(i, (uses.get(i) || 0) + 1); }
  // in Scratch blocks: 17 to test a face, 52 to project a corner, 45 to handle a group; a plane looks away 40% of the time
  return [...by.values()].filter(g => { const mine = new Map(); for (const f of g) for (const i of f.v) mine.set(i, (mine.get(i) || 0) + 1); const shared = [...mine].filter(([i, n]) => uses.get(i) > n).length; return g.length > 1 && 17 * g.length + 52 * 0.4 * mine.size > 45 + 52 * shared; });
}

export function meshOf(scene, name) {
  if (name === 'empty' || name === 'sprite' || !name) return { verts: [], faces: [] };
  const m = PRIMITIVES[name] ? PRIMITIVES[name].make() : scene.assets?.meshes?.[name];
  if (!m) throw new Error(`Mesh "${name}" does not exist`);
  return m;
}

/** What was calculated last for each level: an unchanged one is not done again. */
const KEEP = 12, caches = { lit: new Map(), seen: new Map(), reach: new Map() };
const cached = (name, key, make) => { const m = caches[name], v = m.has(key) ? m.get(key) : make(); m.delete(key); m.set(key, v); if (m.size > KEEP) m.delete(m.keys().next().value); return v; };

export class Baker {
  constructor(scene, { hide = true, before, inPool, skies = new SkySet([scene], 360), at = 0, pictures = new Pictures() } = {}) {
    this.sprites = pictures; this.picture = name => pictures.get(scene.assets, name);
    before ??= skies.costumes.length; this.skies = skies; this.at = at;
    this.inPool = inPool;
    this.scene = scene; this.hide = hide; this.before = before; this.records = []; // before: how many costumes the levels before this one have
    const s = scene.settings || {};
    this.set = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, { ...v, ...s[k] }]));
    this.set.sky = skies.levels[at].sky;
    this.mats = new Map(); this.index = new Map(); this.litAt = new Map(); this.view = [];
    this.warnings = []; this.lampColors = []; this.costumes = []; this.look = [];
  }
  /** Register a color; returns the base index of its ramp. */
  material(hex, glow = false) {
    const key = hex.toLowerCase() + (glow ? '*' : '');
    if (!this.index.has(key)) { this.index.set(key, this.mats.size); this.mats.set(key, null); }
    return this.index.get(key) * LEVELS * this.fogs;
  }
  /** Register a color that a moving lamp can have; returns where its numbers start in lStep, lGain and lMax. */
  lampColor(hex) { hex = hex.toLowerCase(); let i = this.lampColors.indexOf(hex); if (i < 0) i = this.lampColors.push(hex) - 1; return i * this.lampStride; }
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
    const lights = objs.filter((o, i) => o.light && o.visible !== false && !this.lamps.includes(i)).map(o => {
      const l = { ...DEFAULT_LIGHT, ...o.light }, m = rotation(o.rx || 0, o.ry || 0, o.rz || 0);
      return { ...l, pos: [o.x, o.y, o.z], dir: apply(m, [0, 0, 1]), color: rgb(l.color).map(v => v / 255) };
    });
    const light = new Lighting({ sun: this.sun(), sunColor: rgb(sun.color).map(v => v / 255), ambient: sun.ambient, indoor: bake.shadows ? bake.indoor : 1, shadows: bake.shadows, lights });
    for (const s of statics) if (s.o.visible !== false && !s.o.glow && s.o.castShadow !== false && s.verts.length) light.occluder(s.verts, s.world, s.closed);
    const tile = o => o.tex ? o.tex.size * (o.textureSize || 1) : 0;
    const key = JSON.stringify([sun, bake, lights, statics.map(s => [tile(s.o), s.o.castShadow, s.o.glow, s.o.visible, s.verts, s.faces.map(f => f.v)])]);
    this.last = cached('lit', key, () => { doing('light');
      const trees = lightTrees(light, statics.map(s => ({ verts: s.verts, tile: tile(s.o), faces: s.faces.map(f => ({ ...f, glow: s.o.glow, cap: s.o.tex || s.o.hue ? undefined : rgb(f.color && !s.o.overrideColor ? f.color : s.o.color || '#c8c8c8').map(c => Math.min(2, 255 / Math.max(1, c))) })) })), bake.faces);
      return { trees, verts: statics.map(s => s.verts), probes: null };
    }); this.lastKey = key;
    statics.forEach((s, i) => { s.trees = this.last.trees[i]; s.verts = this.last.verts[i]; });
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
    if (!this.last.probes) {
      doing('probes');
      const P = []; for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) {
        const p = [x, y, z].map((v, k) => lo[k] + (v + 0.5) * cell); if (light.inside(p)) { P.push(null); continue; }
        const v = light.probe(p).map(b => this.level(b)), d = [0, 1, 2].map(k => (v[2 * k] - v[2 * k + 1]) / 2), mean = v.reduce((a, b) => a + b) / 6;
        const room = Math.min(mean - 1, LEVELS + 0.98 - mean), len = Math.hypot(...d), s = len > room ? room / len : 1;
        P.push([mean - this.mid, ...d.map(c => c * s)]);
      }
      for (let pass = 0; pass < 6 && P.includes(null); pass++) { // cells inside walls copy a neighbour
        const old = P.slice(); old.forEach((v, i) => { if (v) return; const x = i % n[0], z = Math.floor(i / n[0]) % n[2], y = Math.floor(i / n[0] / n[2]); for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) { const a = x + dx, b = y + dy, c = z + dz; if (a < 0 || b < 0 || c < 0 || a >= n[0] || b >= n[1] || c >= n[2]) continue; const q = old[(b * n[2] + c) * n[0] + a]; if (q) { P[i] = q; return; } } });
      }
      this.last.probes = P.map(p => p || [0, ...sun.map(v => v * this.half)]);
    }
    const P = this.last.probes, free = [0, ...sun.map(v => v * this.half)];
    if (P.every(p => p.every((v, k) => Math.abs(v - free[k]) < 0.3))) return none; // open air everywhere
    const R2 = v => Math.round(v * 100) / 100; for (const p of P) { L.pO.push(R2(p[0])); L.pX.push(R2(p[1])); L.pY.push(R2(p[2])); L.pZ.push(R2(p[3])); }
    return { PROBES: 1, PNX: n[0], PNY: n[1], PNZ: n[2], PX0: lo[0], PY0: lo[1], PZ0: lo[2], PCELL: cell };
  }

  /** Objects that walls hide, for each part of the level (see visibility.js). */
  hidden(statics, light) {
    const L = this.lists, none = { PVS: 0, VNX: 1, VNY: 1, VNZ: 1, VX0: 0, VY0: 0, VZ0: 0, VCELL: 1 }; L.visRow = []; L.visFlag = []; L.visAt = []; L.visIds = []; L.vset = []; L.oSet = [];
    if (!this.hide || !this.set.bake.occlusion) return none;
    const walls = statics.filter(s => s.o.visible !== false && s.verts.length);
    const key = JSON.stringify([walls.map(s => [s.verts, s.world.map(f => f.v), s.o.doubleSided]), this.records.map(r => [r.id, r.layer, r.sprite ? r.units.verts : r.faces?.map(f => f.v), r.units?.faces.map(f => f.v)])]);
    const v = cached('seen', key, () => { doing('hidden'); return visibility(walls.map(s => ({ verts: s.verts, faces: s.world, twoSided: s.o.doubleSided })), this.records, p => light.inside(p)); }); this.pvs = v; if (!v) return none;
    // for each group of cells: is there anything to draw below each entry of the tree, and in each place of tIds?
    const M = L.tA.length, W = L.tIds.length, flags = new Map(), from = [], byId = new Map(this.records.map(r => [r.id, r]));
    // for the objects: which of their faces can be seen from there, as a place in vset (0: none of them)
    const sets = new Map(), MOST = 190000;
    const faceSet = (r, bits) => {
      const at = v.first.get(r.id), near = r.faces, pieces = r.units?.faces, see = pieces ? new Uint8Array(near.length) : null;
      const has = k => !bits || bits[at + k]; if (pieces) pieces.forEach((f, k) => { if (has(k)) see[f.i] = 1; });
      const key = r.id + ':' + (pieces || near).map((_, k) => has(k) ? 1 : 0).join(''); if (sets.has(key)) return sets.get(key);
      const out = [0], write = (info, on) => { // corners, triangles, quads, then the groups: first face, how long the rest is, corners, quads
        const some = l => l.filter(on).map(f => this.faceAt.get(f)), corners = l => { // first the ones that are one above the other, in pairs, then the rest
          const c = [...new Set(l.flatMap(f => [L.fa[f - 1], L.fb[f - 1], L.fc[f - 1], L.fd[f - 1]]).filter(Boolean))], open = new Map(), pairs = [];
          for (const i of c) { const k = L.vx[i - 1] + ',' + L.vz[i - 1]; if (open.has(k)) { pairs.push(open.get(k), i); open.delete(k); } else open.set(k, i); }
          return [pairs.length / 2, ...pairs, open.size, ...open.values()];
        };
        const t = some(info.tri), q = some(info.qd), g = info.planes.map(some).filter(l => l.length);
        out.push(...corners([...t, ...q]), t.length, ...t, q.length, ...q, g.length, ...g.flatMap(l => { const c = corners(l); return [l[0], c.length + 1 + l.length, ...c, l.length, ...l]; }));
      };
      const nearAt = new Map(near.map((f, k) => [f, k])); write(r.near, f => pieces ? see[nearAt.get(f)] : has(nearAt.get(f)));
      if (r.fine) { const fineAt = pieces && new Map(pieces.map((f, k) => [f, k])), here = out.length; write(r.fine, f => has(pieces ? fineAt.get(f) : f.i)); out[0] = here; }
      if (bits && L.vset.length + out.length > MOST) return faceSet(r, null); // too many different ones: draw all of it
      const p = L.vset.length + 1; if (out[0]) out[0] += p - 1; for (const x of out) L.vset.push(x); sets.set(key, p); return p;
    };
    for (const r of this.records) if (r.faces) faceSet(r, null); // first, so that there is always room for these
    for (const r of v.rows) {
      const on = new Set(r), i0 = from.length, ids = L.tIds.map(id => on.has(id) ? faceSet(byId.get(id), v.bits[i0]) : 0), f = new Array(M).fill(0);
      for (let i = M - 1; i >= 0; i--) f[i] = L.tA[i] ? f[L.tA[i] - 1] | f[L.tB[i] - 1] : ids.slice(L.tFrom[i], L.tFrom[i] + L.tCount[i]).some(Boolean) ? 1 : 0; // children come after their parent
      const key = f.join(''); if (!flags.has(key)) { flags.set(key, L.visFlag.length); for (const x of f) L.visFlag.push(x); }
      from.push(flags.get(key)); for (const x of ids) L.visIds.push(x);
    }
    for (const r of v.row) { L.visRow.push(from[r]); L.visAt.push(r * W); } L.oSet = new Array(L.oR.length).fill(0);
    return { PVS: 1, VNX: v.n[0], VNY: v.n[1], VNZ: v.n[2], VX0: v.lo[0], VY0: v.lo[1], VZ0: v.lo[2], VCELL: v.cell };
  }

  /** Size of the pieces that moving lamps light: small lamps need smaller ones. */
  piece() {
    return Math.max(1, Math.min(this.set.bake.moving, ...this.lamps.map(i => { const l = { ...DEFAULT_LIGHT, ...this.scene.objects[i].light }; return Math.max(2.4, l.range * (l.type === 'spot' ? Math.tan(l.angle * Math.PI / 360) : 0.75)); })));
  }
  /** Tables for the lamps that move, blink or change color during the game. */
  moving(light, faces, far) {
    const L = this.lists, objs = this.scene.objects, ls = this.lamps.map(i => ({ ...DEFAULT_LIGHT, ...objs[i].light })), none = { DYN: 0, GX: 1, GY: 1, GZ: 1, GX0: 0, GY0: 0, GZ0: 0, GCELL: 1, PIECE: 1 };
    for (const k of ['dL', 'dR2', 'dFall', 'dPow', 'dCone', 'dConeK', 'dTan', 'litAt', 'litN', 'litF', 'litOAt', 'litON', 'litO', 'hotF', 'hotO']) L[k] = [];
    L.fall = []; L.inv = [];
    if (!ls.length) return none;
    L.fall = FALL; L.inv = INV;
    ls.forEach((l, k) => {
      const c = Math.cos(l.angle * Math.PI / 360), c1 = Math.cos(l.angle * Math.PI / 360 * 0.75);
      L.dL.push(this.lamps[k] + 1); L.dR2.push(l.range ** 2); L.dFall.push(200 / l.range ** 2); L.dPow.push(1 / l.range); L.dCone.push(l.type === 'spot' ? c : -2); L.dConeK.push(1 / (c1 - c || 1e-6)); L.dTan.push(R3(Math.tan(l.angle * Math.PI / 360)));
    });
    if (!faces.length) return { ...none, DYN: ls.length };
    const range = Math.max(...ls.map(l => l.range)), shadows = this.set.bake.shadows && ls.some(l => l.shadows), key = JSON.stringify([this.lastKey, faces, range, shadows]);
    const r = cached('reach', key, () => { doing('reach'); return reach(faces, light, range, shadows); }); L.litAt = r.at; L.litN = r.count; L.litF = r.list; L.litOAt = r.objAt; L.litON = r.objCount; L.litO = r.objs;
    return { DYN: ls.length, GX: r.n[0], GY: r.n[1], GZ: r.n[2], GX0: r.lo[0], GY0: r.lo[1], GZ0: r.lo[2], GCELL: r.cell, PIECE: this.piece() };
  }

  bake(promoted = new Set()) {
    // a textured object is the main color of its texture, wherever the strokes are not drawn
    const objs = this.scene.objects.map(o => { const one = o.texture && o.mesh !== 'empty' && solidColor(this.scene.assets, o.texture); if (one) return { ...o, texture: undefined, color: one, overrideColor: true }; const hue = o.texture && o.mesh !== 'empty' && !isSprite(o) && hueOf(this.scene.assets, o.texture); if (hue) return { ...o, hue: { name: o.texture, list: hue.list }, texture: undefined, color: hue.list[0], overrideColor: true }; const tex = o.texture && o.mesh !== 'empty' && prepare(this.scene, o.texture, o.color || '#c8c8c8'); if (o.texture && !tex && o.texture !== 'plain') this.warnings.push(`${o.name}: there is no texture called "${o.texture}"`); return tex ? { ...o, tex, color: tex.main, overrideColor: true } : o; });
    this.lamps = objs.map((o, i) => i).filter(i => objs[i].light && (realTime(objs[i]) || promoted.has(i + 1)));
    const Z = this.zones = zonesOf(this.scene, this.set.camera.far, this.inPool), zoneOf = Z.of.slice(); // of the blocks of big objects too
    const L = this.lists = {}; const add = (k, v) => (L[k] ||= []).push(v);
    for (const k of ['vx', 'vy', 'vz', 'fa', 'fb', 'fc', 'fd', 'fnx', 'fny', 'fnz', 'fnd', 'fmat', 'shade', 'solids', 'qX', 'qY', 'qZ', 'qD']) L[k] = [];
    const tx = new Texturer(L), light32 = c => c.map(v => Math.round(v * 32) / 32); L.tex = []; this.textured = false; this.hues = [];
    const sun = this.sun(), { buckets: NB, maxFace, lod } = this.set.render, chunks = [], turning = [];
    const layers = Math.max(1, ...objs.map(o => 1 + (o.layer ?? 1)));
    // ---- 1. geometry
    const items = objs.map((o, idx) => {
      const dyn = realTime(o) || promoted.has(idx + 1), src = meshOf(this.scene, o.mesh), mesh = mergeQuads(src);
      const pos = [o.x || 0, o.y || 0, o.z || 0], scale = [o.sx ?? 1, o.sy ?? 1, o.sz ?? 1].map(v => v || 0.001);
      const rot = rotation(o.rx || 0, o.ry || 0, o.rz || 0), flip = !dyn && scale[0] * scale[1] * scale[2] < 0;
      const place = m => {
        let verts = m.verts, faces = m.faces.map(f => flip ? { ...f, v: f.v.slice().reverse() } : f), world = faces;
        if (!dyn) {
          verts = verts.map(v => apply(rot, v.map((c, k) => c * scale[k])).map((c, k) => c + pos[k])); world = faces;
          if ((o.layer ?? 1) !== 0) ({ verts, faces } = tessellate({ verts, faces }, o.maxFace ?? maxFace, o.tex ? o.tex.size * (o.textureSize || 1) : 0));
        }
        if (o.doubleSided) faces = faces.flatMap(f => [f, { ...f, v: f.v.slice().reverse() }]);
        return { verts, faces, world };
      };
      const it = { o, dyn, pos, scale, src, closed: isClosed(src), ...place(mesh), far: [] };
      if (lod > 0) for (const r of [0.45, 0.15]) { const m = simplify(src, r); it.far.push(m ? place(m) : null); }
      return it;
    });
    // ---- 2. light
    const statics = items.filter(i => !i.dyn); bury(statics); sink(statics, items.filter(i => i.dyn)); const over = raised(statics), layerOf = o => over.has(o) ? 1 : o.layer ?? 1; const light = this.lighting(statics, objs);
    const probes = this.probes(light, statics, sun);
    // ---- 3. lists for the engine
    const F0 = 240 / Math.tan(this.set.camera.fov * Math.PI / 360), extra = [], solid = [], distant = [];
    L.pQ0 = []; L.pQN = []; L.pV0 = []; L.pVN = [];
    const GEO = ['oT0', 'oTN', 'oQ0', 'oQN', 'oV0', 'oVN', 'oP0', 'oPN'], geo = Object.fromEntries(GEO.map(k => [k, []]));
    // 2: a floor with a face wider than the view, such as a sea. One color for its distance would be wrong nearly everywhere, and another one at each turn of the camera: it has no fog
    const hullKind = (o, verts, faces) => { if ((o.layer ?? 1) > 0 || !this.set.fog.enabled || !faces.some(f => [0, 1, 2].some(k => { const v = f.v.map(i => verts[i][k]); return Math.max(...v) - Math.min(...v) > this.set.camera.far; }))) return 1; return 2; };
    this.faceAt = new Map(); this.owners = []; // by face: the number of its object
    const emit = (o, dyn, verts, faces, to, view, map) => {
      const V0 = L.vx.length, used = new Map();
      const at = i => { if (!used.has(i)) { used.set(i, L.vx.length + 1); const v = verts[i]; add('vx', R3(v[0])); add('vy', R3(v[1])); add('vz', R3(v[2])); } return used.get(i); };
      const put = f => {
        const n = normal(verts, f.v), c = f.v.map(i => verts[i]).reduce((a, b) => a.map((x, k) => x + b[k] / f.v.length), [0, 0, 0]);
        const hex = f.color && !o.overrideColor ? f.color : o.color || '#c8c8c8';
        const tex = map && o.tex, uv = tex && map(f.v.map(i => verts[i]), n);
        const w = f.v.slice().reverse().map(at); // counter-clockwise on screen
        add('fa', w[0]); add('fb', w[1]); add('fc', w[2]); add('fd', w[3] || 0); this.faceAt.set(f, L.fa.length); this.owners[L.fa.length - 1] = objs.indexOf(o) + 1;
        add('fnx', R3(n[0])); add('fny', R3(n[1])); add('fnz', R3(n[2])); add('fnd', R3(dot(n, c)));
        if (dyn) { if (o.hue) this.hues.push({ name: o.hue.name, at: L.fa.length, what: 1, cols: o.hue.list.map(c => this.material(c, o.glow) + this.mid) }); add('fmat', this.material(hex, o.glow) + this.mid); add('shade', 0); if (tex) L.tex[L.fa.length - 1] = tx.add(L.fa.length, uv.slice().reverse(), tex, o.textureSize || 1, tx.palette(['live', tex.name, o.glow, ...tex.colors].join(), () => tex.colors.map(c => this.material(c, o.glow) + this.mid))); }
        else { const alb = rgb(hex), lum = tex ? light32(f.rgb) : f.rgb, lit = alb.map((v, k) => v * lum[k]); if (tex) L.tex[L.fa.length - 1] = tx.add(L.fa.length, uv.slice().reverse(), tex, o.textureSize || 1, tx.palette([tex.name, ...lum, ...tex.colors].join(), () => tex.colors.map(c => this.lit(rgb(c).map((v, k) => v * lum[k]))))); if (o.hue) this.hues.push({ name: o.hue.name, at: L.fa.length, what: 0, cols: o.hue.list.map(c => this.lit(rgb(c).map((v, k) => v * f.rgb[k]))) }); add('fmat', 0); this.look[L.fa.length] = { lit, alb: o.glow ? [0, 0, 0] : alb }; add('shade', this.lit(lit)); view?.faces.push({ v: f.v, rgb: lit.map(v => Math.min(255, v)), alb: o.glow ? [0, 0, 0] : alb, ...((tex || o.hue) && { uv: uv || f.v.map(() => [0.5, 0.5]), light: f.rgb, glow: !!o.glow }) }); }
      };
      const tri = faces.filter(f => f.v.length === 3), planes = dyn ? [] : coplanar(verts, faces), own = new Set(planes.flat()), qd = faces.filter(f => f.v.length === 4 && !own.has(f));
      to('oT0', L.fa.length + 1); tri.forEach(put); to('oTN', tri.length); to('oQ0', L.fa.length + 1); qd.forEach(put); to('oQN', qd.length);
      to('oV0', V0 + 1); to('oVN', L.vx.length - V0);
      to('oP0', L.pQ0.length + 1); to('oPN', planes.length);
      for (const g of planes) { used.clear(); L.pQ0.push(L.fa.length + 1); L.pQN.push(g.length); const at0 = L.vx.length; g.forEach(put); L.pV0.push(at0 + 1); L.pVN.push(L.vx.length - at0); }
      return { tri, qd, planes };
    };
    const drawAs = new Map(); // by object: how its faces were written
    const flat = (trees, min) => trees.flatMap(t => leaves(t, min)).map(n => ({ ...n.f, v: n.v, rgb: n.rgb }));
    // the same without the cuts of the light, for computers that are too slow even with everything else reduced
    const plain = [], rough = (idx, o, trees, near, verts, map) => { add('oRough', 0); if (!this.set.render.adapt || near.length < 3) return; const ff = flat(trees, 1e9); if (ff.length && ff.length <= near.length * 0.6) plain.push({ idx, o, verts, ff, map }); };
    items.forEach((it, idx) => {
      const { o, dyn, pos, scale, verts } = it;
      const near = dyn ? it.faces : flat(it.trees, 0), view = dyn ? null : { id: o.id, verts, faces: [], tile: o.tex ? o.tex.size * (o.textureSize || 1) : 0 }; if (view) this.view.push(view);
      // big static objects are cut into blocks: each one is culled and simplified on its own
      const own = []; if (!dyn && near.length > 6 && verts.length) {
        const span = Math.max(...[0, 1, 2].map(k => verts.reduce((m, v) => Math.max(m, v[k]), -1e9) - verts.reduce((m, v) => Math.min(m, v[k]), 1e9)));
        for (let block = CHUNK; block < span; block *= 1.5) {
          const cells = new Map();
          const put = t => {
            if (t.kids && t.size > block) return t.kids.forEach(put);
            const key = [0, 1, 2].map(k => Math.floor(t.v.reduce((a, i) => a + verts[i][k], 0) / t.v.length / block)).join(); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(t);
          };
          it.trees.forEach(put);
          if (cells.size > BLOCKS) continue; // imported models can be of any size: hundreds of blocks cost more than the faces they skip
          if (cells.size > 1) own.push(...cells.values()); break;
        }
      }
      if (o.tex) { const back = dyn ? v => v.map((c, k) => c * scale[k]) : unplace(o, pos), m = mapper(verts.map(back)), turn = dyn ? null : unplace(o, [0, 0, 0]); it.map = (ps, n) => m(ps.map(back), dyn ? (() => { const s = n.map((v, k) => v / scale[k]), l = Math.hypot(...s); return s.map(v => v / l); })() : turn(n)); }
      if (own.length) { emit(o, dyn, verts, [], (k, v) => geo[k].push(v)); chunks.push({ it, own, view }); }
      else drawAs.set(idx + 1, emit(o, dyn, verts, near, (k, v) => geo[k].push(v), view, it.map));
      const ref = dyn ? [0, 0, 0] : pos, R = Math.max(0.01, ...verts.map(v => Math.hypot(v[0] - ref[0], v[1] - ref[1], v[2] - ref[2])));
      const flat2 = isSprite(o), wide = flat2 && aspectOf(this.scene.assets, o.picture); const cloud = isEmitter(o); if (cloud) this.records.push(dyn ? { id: idx + 1 } : { id: idx + 1, layer: o.layer ?? 1, ...emitterBox(o, false), sprite: true }); if (flat2) this.records.push(dyn ? { id: idx + 1 } : { id: idx + 1, layer: o.layer ?? 1, ...spriteBox(o, wide), sprite: true });
      if (dyn ? near.length : near.length && !own.length) this.records.push(dyn ? { id: idx + 1 } : { id: idx + 1, layer: layerOf(o), verts, faces: near, twoSided: o.doubleSided });
      if (!dyn && near.length && !own.length) solid.push({ id: idx + 1, o, verts, near, map: it.map });
      add('oR', own.length ? 0 : R3(cloud ? planOf(o, dyn).R * (dyn ? 1 : Math.abs(scale[1])) : flat2 ? Math.hypot(wide, 1) / 2 * (dyn ? 1 : Math.abs(scale[1])) : R));
      // simpler versions, used when the object gets small on screen
      const size = R * (dyn ? Math.max(...scale.map(Math.abs)) : 1); let count = near.length, chain = [];
      if (!own.length && near.length) it.far.forEach((m, k) => {
        const d = size * F0 / [48, 18][k] * lod; let fv = verts, ff;
        if (dyn) { if (!m) return; fv = m.verts; ff = m.faces; } else if (m) {
          const ref = it.trees.map(t => ({ rgb: t.rgb, c: it.verts[t.v[0]].map((_, k) => t.v.reduce((a, i) => a + verts[i][k], 0) / t.v.length), n: normal(verts, t.v) }));
          fv = m.verts; ff = m.faces.map(f => { const n = normal(fv, f.v), c = [0, 1, 2].map(k => f.v.reduce((a, i) => a + fv[i][k], 0) / f.v.length); let b = null, bd = 1e9; for (const r of ref) { const e = Math.hypot(...c.map((x, k) => x - r.c[k])) + (1 - dot(n, r.n)) * R; if (e < bd) { bd = e; b = r; } } return { ...f, rgb: b.rgb }; });
        } else ff = flat(it.trees, 14 * Math.max(0.1, d - size) / F0);
        if (ff.length > count * 0.75 || count - ff.length < 3) return; count = ff.length; chain.push({ d, fv, ff });
      });
      // far enough: the whole object becomes one stamp
      if (lod > 0 && this.set.render.stamps && !own.length && near.length > 3 && (dyn || o.visible !== false) && size < 12) {
        const by = Math.max(...scale.map(Math.abs)), hexOf = f => f.color && !o.overrideColor ? f.color : o.color || '#c8c8c8', looks = f => o.hue && { hue: o.hue, looks: fewer(o.hue.list).list.map(f) }, name = o.name.replace(/[ _-]?\d+$/, '');
        if (dyn) { // drawn with its starting tilt, in even light: the game turns it by choosing another picture, and sets the brightness
          const m = rotation(o.rx || 0, 0, o.rz || 0), vs = verts.map(v => apply(m, v.map((c, k) => c * scale[k])));
          distant.push({ id: idx + 1, dyn, name, glow: o.glow, d: size * F0 / STAMP * lod, unit: F0 / STAMP * lod, R: size, verts: vs, key: JSON.stringify(['live', o.mesh, o.color, o.overrideColor, o.glow, o.doubleSided, scale, o.rx, o.rz, o.hue?.name]), ...looks(c => near.map(f => ({ v: f.v, rgb: this.tone(rgb(c), o.glow, this.mid - 1 + normal(vs, f.v)[1] * sun[1] * this.half) }))),
            faces: near.map(f => ({ v: f.v, rgb: this.tone(rgb(hexOf(f)), o.glow, this.mid - 1 + normal(vs, f.v)[1] * sun[1] * this.half) })) });
        } else distant.push({ id: idx + 1, name, pos, d: R * F0 / STAMP * lod, key: JSON.stringify([o.mesh, o.color, o.overrideColor, o.glow, o.doubleSided, scale.map(v => (v / by).toFixed(1)), [o.rx, o.ry, o.rz].map(v => Math.round((v || 0) / 15)), o.hue?.name]), ...looks(c => it.trees.map(t => ({ v: t.v, rgb: rgb(c).map((v, k) => v * t.rgb[k]) }))), R, verts: verts.map(v => v.map((c, k) => c - pos[k])), faces: it.trees.map(t => ({ v: t.v, rgb: rgb(hexOf(t.f)).map((v, k) => v * t.rgb[k]) })) });
      }
      add('oFar1', chain[0] ? R3(chain[0].d) : 1e9); add('oFar2', chain[1] ? R3(chain[1].d) : 1e9); add('oLod', 0); rough(idx, o, dyn || own.length ? [] : it.trees, near, verts, it.map);
      if (chain.length) extra.push({ idx, o, dyn, chain, map: it.map });
      add('iX', pos[0]); add('iY', pos[1]); add('iZ', pos[2]);
      add('iRX', o.rx || 0); add('iRY', o.ry || 0); add('iRZ', o.rz || 0);
      add('iSX', scale[0]); add('iSY', scale[1]); add('iSZ', scale[2]);
      add('iVis', o.visible === false ? 0 : 1); add('iLive', o.unborn ? 0 : o.waits ? -1 : 1);
      add('oDyn', dyn ? 1 : 0);
      add('oRound', this.set.render.round && (flat2 || (dyn && (o.mobility === 'movable' || promoted.has(idx + 1)) && near.length)) && !o.light && !o.glow && o.castShadow !== false && (o.layer ?? 1) > 0 ? 1 : 0);
      add('oLayer', layerOf(o) + 1); add('oHull', !o.doubleSided && hull(verts, near, 0.01) ? hullKind(o, verts, near) : 0);
      // axis-aligned bounds relative to the position, in units of the object's scale
      const bv = verts.length ? verts : [[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]].map(v => dyn ? v : v.map((c, k) => c * scale[k] + pos[k]));
      [0, 1, 2].forEach(k => {
        const lo = Math.min(...bv.map(v => v[k])) - ref[k], hi = Math.max(...bv.map(v => v[k])) - ref[k], s = dyn ? 1 : scale[k];
        add('h' + 'XYZ'[k], R3(Math.abs((hi - lo) / 2 / s))); add('c' + 'XYZ'[k], R3((hi + lo) / 2 / s));
      });
      if (o.solid) L.solids.push(idx + 1);
      // ramps and turned boxes collide with their real sides: planes besides those of the box around them
      const sides = !dyn && it.src.faces.length <= 60 ? (hull(verts, it.world, 0.01) || []).filter(({ n }) => Math.max(...n.map(Math.abs)) < 0.9999) : [], few = sides.length <= SIDES ? sides : [];
      if (dyn && o.solid) { const l = turningSides(verts, it.world, SIDES); if (l) turning.push({ s: idx + 1, l }); }
      add('sP', L.qX.length); if (few.length) for (const r of [this.records.find(r => r.id === idx + 1), chunks.at(-1)?.it === it ? it : null]) if (r) r.sides = few;
      add('sN', few.length); for (const { n, d } of few) { L.qX.push(R6(n[0])); L.qY.push(R6(n[1])); L.qZ.push(R6(n[2])); L.qD.push(R6(d)); }
    });
    for (const { it, own, view } of chunks) for (const trees of own) {
      const near = flat(trees, 0); if (!near.length) continue;
      const used = [...new Set(near.flatMap(f => f.v))].map(i => it.verts[i]), lo = [0, 1, 2].map(k => Math.min(...used.map(v => v[k]))), hi = [0, 1, 2].map(k => Math.max(...used.map(v => v[k])));
      zoneOf.push(Z.of[this.scene.objects.indexOf(it.o)] ?? Z.of[objs.indexOf(it.o)] ?? 0);
      const c = lo.map((v, k) => (v + hi[k]) / 2), R = Math.max(...used.map(v => Math.hypot(...v.map((x, k) => x - c[k])))), idx = geo.oT0.length;
      solid.push({ id: idx + 1, o: it.o, verts: it.verts, near, map: it.map }); this.records.push({ id: idx + 1, layer: layerOf(it.o), verts: it.verts, faces: near, twoSided: it.o.doubleSided, sides: it.sides });
      drawAs.set(idx + 1, emit(it.o, false, it.verts, near, (k, v) => geo[k].push(v), view, it.map));
      ['iX', 'iY', 'iZ'].forEach((k, i) => add(k, R3(c[i]))); for (const k of ['iRX', 'iRY', 'iRZ']) add(k, 0); for (const k of ['iSX', 'iSY', 'iSZ']) add(k, 1);
      add('iVis', it.o.visible === false ? 0 : 1); add('iLive', 1); add('oDyn', 0); add('oRound', 0); add('oLayer', layerOf(it.o) + 1); add('oHull', !it.o.doubleSided && hull(it.verts, near, 0.01) ? hullKind(it.o, it.verts, near) : 0); add('oR', R3(R));
      const chain = []; let count = near.length;
      if (lod > 0) for (const px of [10, 22]) { const d = R + F0 / 11 * (px / 10) * lod, ff = flat(trees, px * (d - R) / F0); if (ff.length > count * 0.75) continue; count = ff.length; chain.push({ d, fv: it.verts, ff }); }
      add('oFar1', chain[0] ? R3(chain[0].d) : 1e9); add('oFar2', chain[1] ? R3(chain[1].d) : 1e9); add('oLod', 0); rough(idx, it.o, trees, near, it.verts, it.map);
      if (chain.length) extra.push({ idx, o: it.o, dyn: false, chain, map: it.map });
    }
    const NDRAW = geo.oT0.length, T = tree(this.records.filter(r => r.faces), layers); Object.assign(L, T); const TN = T.tA.length;
    L.mov = this.records.filter(r => !r.faces).map(r => r.id); L.allMov = Z.list.length ? L.mov.slice() : []; L.tHas = new Array(TN).fill(0); L.tHead = new Array(TN).fill(0); L.tLong = new Array(TN).fill(0); L.mNext = new Array(NDRAW).fill(0); L.oFront = new Array(NDRAW).fill(0); L.stack = new Array(TN * 2 + 2).fill(0); L.tStart = new Array(TN).fill(0);
    for (const k of ['sP', 'sN']) while (L[k].length < NDRAW) L[k].push(0);
    for (const k of ['tuX', 'tuY', 'tuZ', 'tuD', 'tuE']) L[k] = []; for (const k of ['tuP', 'tuN', 'tuK', 'tuS', 'tuHX', 'tuHY', 'tuHZ', 'tuCX', 'tuCY', 'tuCZ', 'tuOX', 'tuOY', 'tuOZ', 'tuPX', 'tuPY', 'tuPZ']) L[k] = new Array(turning.length ? NDRAW : 0).fill(0);
    for (const { s, l } of turning) { L.sP[s - 1] = L.qX.length; L.tuP[s - 1] = L.tuX.length; L.tuN[s - 1] = l.length; for (const { n, d } of l) { L.tuX.push(R6(n[0])); L.tuY.push(R6(n[1])); L.tuZ.push(R6(n[2])); L.tuD.push(R6(d)); L.tuE.push(0); for (const k of ['qX', 'qY', 'qZ', 'qD']) L[k].push(0); } for (const k of 'XYZ') { L['tuO' + k][s - 1] = L['h' + k][s - 1]; L['tuP' + k][s - 1] = L['c' + k][s - 1]; } }
    // the box around each static object; those of movable ones are written by the game
    for (const k of 'XYZ') { L['bL' + k] = new Array(NDRAW).fill(0); L['bH' + k] = new Array(NDRAW).fill(0); } for (const r of this.records) if (r.faces) for (const i of new Set(r.faces.flatMap(f => f.v))) [...'XYZ'].forEach((k, j) => { const v = r.verts[i][j], l = L['bL' + k], h = L['bH' + k], n = r.id - 1; if (!r.boxed || v < l[n]) l[n] = R3(v); if (!r.boxed || v > h[n]) h[n] = R3(v); if (j === 2) r.boxed = true; });
    // far away: single objects, and groups of them that touch
    for (const f of distant) f.zone = zoneOf[f.id - 1]; const alone = distant.filter(f => !f.dyn && f.R > 0), { packs: together, rows } = packs(L, new Map(alone.map(f => [f.id, f])), !this.lamps.length); together.forEach((p, i) => { p.id = 'pack ' + i; p.d = p.R * F0 / STAMP * lod; distant.push(p); });
    L.todo = new Array(NDRAW * 3 + 9).fill(0);
    for (const r of this.records) r.near = drawAs.get(r.id);
    this.nearFaces = L.fa.length;
    for (const { idx, o, dyn, chain, map } of extra) { L.oLod[idx] = geo.oT0.length + 1; for (const { fv, ff } of chain) emit(o, dyn, fv, ff, (k, v) => geo[k].push(v), null, map); }
    for (const { idx, o, verts, ff, map } of plain) { L.oRough[idx] = geo.oT0.length + 1; emit(o, false, verts, ff, (k, v) => geo[k].push(v), null, map); }
    // finer versions of static objects, used only while a moving lamp is near them
    const lit = [], fine = this.piece(); L.oFine = new Array(NDRAW).fill(0);
    const coarse = solid.reduce((s, { verts, near }) => s + tessellate({ verts, faces: near }, fine).faces.length, 0) > 1500; // too many to look at one by one
    if (this.lamps.length) for (const { id, o, verts, near, map } of solid) {
      near.forEach((f, i) => { f.i = i; });
      const m = tessellate({ verts, faces: near.map(f => ({ ...f })) }, fine), f0 = L.fa.length, rec = this.records.find(r => r.id === id); if (!coarse) rec.units = m;
      L.oFine[id - 1] = geo.oT0.length + 1; rec.fine = emit(o, false, m.verts, m.faces, (k, v) => geo[k].push(v), null, map);
      if (!o.glow) for (let f = f0; f < L.fa.length; f++) { const q = [L.fa[f], L.fb[f], L.fc[f], L.fd[f]].filter(Boolean).map(i => [L.vx[i - 1], L.vy[i - 1], L.vz[i - 1]]); lit.push({ id: f + 1, rec: id, c: [0, 1, 2].map(k => R3(q.reduce((a, p) => a + p[k], 0) / q.length)), n: [L.fnx[f], L.fny[f], L.fnz[f]], d: L.fnd[f] }); }
    }
    for (const k of GEO) L[k] = geo[k];
    // parts of the tree that belong to one zone only: the biggest ones, so few entries have to change
    const one = new Array(TN).fill(0), top = Z.list.map(() => []); // 0: nothing here, -1: of more zones or of none
    if (Z.list.length) { for (let i = TN - 1; i >= 0; i--) { const under = T.tA[i] ? [one[T.tA[i] - 1], one[T.tB[i] - 1]] : T.tIds.slice(T.tFrom[i], T.tFrom[i] + T.tCount[i]).map(id => zoneOf[id - 1] || -1), got = [...new Set(under.filter(Boolean))]; one[i] = got.length > 1 ? -1 : got[0] || 0; }
      const walk = n => { const z = one[n - 1]; if (z > 0) top[z - 1].push(n); else if (z < 0 && T.tA[n - 1]) { walk(T.tA[n - 1]); walk(T.tB[n - 1]); } }; T.root.forEach(walk); }
    L.tOff = new Array(Z.list.length ? TN : 0).fill(0); const zoned = zoneLists(L, Z.list, zoneOf, top);
    const pvs = this.hidden(statics, light);
    const moving = this.moving(light, lit);
    const DN = this.lamps.length ? L.fa.length : 0; this.lampStride = DN;
    L.fcx = new Array(DN).fill(0); L.fcy = new Array(DN).fill(0); L.fcz = new Array(DN).fill(0); for (const f of lit) { L.fcx[f.id - 1] = f.c[0]; L.fcy[f.id - 1] = f.c[1]; L.fcz[f.id - 1] = f.c[2]; }
    L.oHot = new Array(NDRAW).fill(0); L.oPow = L.iX.map((_, i) => objs[i]?.light ? objs[i].light.intensity ?? DEFAULT_LIGHT.intensity : 0); L.iPow = L.oPow.slice();
    L.oLC = L.iX.map((_, i) => this.lamps.includes(i) ? this.lampColor(objs[i].light.color || DEFAULT_LIGHT.color) : 0); L.iLC = L.oLC.slice();
    const span = Math.hypot(...[L.iX, L.iY, L.iZ].map(a => a.reduce((m, v) => Math.max(m, v), -1e9) - a.reduce((m, v) => Math.min(m, v), 1e9)));
    const imp = impostors(distant.filter(f => f.d < Math.min(this.set.camera.far, span) * 0.8 && f.R > 0)); this.costumes = imp.costumes; this.pictures = imp.costumes.length; L.impAt = imp.table.map(c => c + this.before); L.oImp = new Array(NDRAW).fill(0); L.oImpD = new Array(NDRAW).fill(0); L.oImpB = new Array(NDRAW).fill(0);
    const dyed = (f, at, what) => this.hues.push({ name: f.hue.name, at, what, cols: fewer(f.hue.list).of.map(n => imp.at.get(f.id) + 1 + n * STEP) }); // and the pictures of what is far
    for (const f of distant) if (f.dyn && imp.at.has(f.id)) { L.oImp[f.id - 1] = imp.at.get(f.id) + 1; L.oImpD[f.id - 1] = R3(f.unit || f.d); L.oImpB[f.id - 1] = f.dyn && !f.glow ? 2.5 : 0; if (f.hue) dyed(f, f.id, 3); }
    L.tPack = new Array(L.tIds.length).fill(0); L.tOne = L.tPack.slice(); L.tRow = L.tPack.slice(); for (const k of ['kX', 'kY', 'kZ', 'kR', 'kD', 'kImp', 'kN']) L[k] = [];
    const place = new Map(L.tIds.map((id, i) => [id, i])), kept = f => imp.at.has(f.id) && L.kImp.push(imp.at.get(f.id) + 1) && ['X', 'Y', 'Z'].forEach((a, k) => L['k' + a].push(R3(f.pos[k]))) === undefined && L.kR.push(R3(f.R)) && L.kD.push(R3(f.d)) && L.kN.push(f.ids?.length || 1);
    for (const f of together) if (kept(f)) L.tPack[f.first] = L.kN.length; for (const f of alone) if (kept(f)) { L.tOne[place.get(f.id)] = L.kN.length; if (f.hue) dyed(f, L.kN.length, 2); }
    for (const r of rows) { ['X', 'Y', 'Z'].forEach((a, k) => L['k' + a].push(R3(r.pos[k]))); L.kR.push(R3(r.R)); L.kD.push(1e9); L.kImp.push(0); L.kN.push(r.count); L.tRow[r.first] = L.kN.length; } // never a picture, only a test
    this.packs = together.filter(f => imp.at.has(f.id));
    for (const [k, i] of [['oPO', 0], ['oPX', 1], ['oPY', 2], ['oPZ', 3]]) L[k] = L.iX.map(() => i ? sun[i - 1] * this.half : 0);
    const NV = L.vx.length, NF = L.fa.length, round = L.oRound.filter(Boolean).length, flats = objs.filter(isSprite).length, clouds = objs.filter(isEmitter).length, SV = 400 + imp.at.size + round + flats, SF = 250 + imp.at.size + round + flats + clouds;
    this.spriteLists(objs, promoted, light);
    const parts = particleLists(L, objs, i => realTime(objs[i]) || promoted.has(i + 1), (name, own) => own ? { n: this.sprites.own(own) } : (n => ({ n, frames: this.sprites.lists.picN[n - 1], high: this.sprites.lists.picH[n - 1] }))(this.picture(name)));
    const ROUND0 = 1 + this.before + this.costumes.length; if (round) this.costumes.push(...roundShadows()); L.oUnder = new Array(round ? NDRAW : 0).fill(0); L.oAt = new Array(geo.oT0.length).fill(0); for (const k of ['oUS', 'oUH', 'oUX', 'oUY', 'oUZ', 'oUA', 'oUB', 'oUC']) L[k] = L.oUnder.slice();
    const zeros = n => new Array(n).fill(0);
    L.sx = zeros(NV + SV); L.sy = zeros(NV + SV); L.cz = zeros(NV + SV);
    for (const k of ['fa', 'fb', 'fc', 'fd', 'shade']) L[k].push(...zeros(SF));
    L.tex = tx.faces ? Array.from({ length: NF + SF }, (_, i) => L.tex[i] || 0) : []; if (tx.full) this.warnings.push('Too many textured faces: the ones that did not fit have a simpler texture');
    L.next = zeros(NF + SF); L.crisp = zeros(L.oHull.includes(2) ? NF + SF : 0); L.dyn = zeros(DN ? NF + SF : 0); L.room = new Array(DN).fill(1);
    L.bucket = zeros(NB); L.queue = zeros(NF + SF); L.haze = zeros(this.fogs > 1 ? NF + SF : 0);
    for (const [a, b] of [['oX', 'iX'], ['oY', 'iY'], ['oZ', 'iZ'], ['oRX', 'iRX'], ['oRY', 'iRY'], ['oRZ', 'iRZ'], ['oSX', 'iSX'], ['oSY', 'iSY'], ['oSZ', 'iSZ'], ['oVis', 'iVis'], ['oLive', 'iLive']]) L[a] = (L[b] ||= []).slice();
    L.oMat = zeros(NDRAW); L.oGround = zeros(NDRAW);

    const A_ = this.attach = attachLists(L, this.scene, i => objs[i].mobility === 'movable' || promoted.has(i + 1));

    // depth buckets are logarithmic: constant relative precision near and far
    const far = this.set.camera.far, zmax = Math.max(far * 1.3, far + 2 * Math.max(0, ...L.oR.map((r, i) => r * Math.max(1, L.oDyn[i] ? Math.max(L.iSX[i], L.iSY[i], L.iSZ[i]) : 1))));
    const Bk = (NB - 1) / Math.log(zmax / SAFE_NEAR), A = 1 + Bk * Math.log(zmax);
    L.fogOf = [];
    const fogAt = b => {
      const z = Math.exp((A - b) / Bk), s = this.set.fog.start * far;
      const t = this.set.fog.enabled ? Math.max(0, Math.min(1, (z - s) / (far - s))) : 0;
      return Math.min(this.fogs - 1, Math.floor(t * this.fogs)) * LEVELS;
    };
    for (let b = 1; b <= NB; b++) L.fogOf.push(fogAt(b));
    const DEPTH1 = 20000 / zmax; // distance → bucket, so the game needs no logarithm per face
    L.depth = Array.from({ length: 20001 }, (_, i) => Math.max(1, Math.min(NB, Math.round(A - Bk * Math.log(Math.max(SAFE_NEAR / 2, (i + 0.5) / DEPTH1))))));
    L.hazeAt = this.fogs > 1 ? L.depth.map(b => L.fogOf[b - 1]) : []; // the same for fog
    const clear = L.hazeAt.findIndex(v => v > 0), FOGZ = clear < 0 ? 1e9 : clear / DEPTH1;
    L.skyD = new Array(LEVELS * this.fogs + 1).fill(0);
    this.consts = {
      NOBJ: NDRAW, ...this.solidCells(), NV, NF, VMAX: NV + SV, FMAX: NF + SF, NB, NEAR, SAFE_NEAR,
      DEPTH1, DEPTH3: DEPTH1 / 3, DEPTH4: DEPTH1 / 4, GROUPS: L.pQ0.length ? 1 : 0,
      ...zoned, ...A_.consts, LAYERS: layers, GROUPED: L.tR.some(r => r > 0) ? 1 : 0, MOVERS: L.mov.length, FOG: this.fogs > 1 ? 1 : 0, FOGZ, WIDE: L.oHull.includes(2) ? 1 : 0,
      ...probes, ...pvs, ...moving, ...parts, PAIRS: T.tKind.includes(2) ? 1 : 0, ROUGH: plain.length ? 1 : 0, STAMPS: imp.at.size || round || flats || clouds ? 1 : 0, SPRITES: flats ? 1 : 0, MID: this.mid, BRIGHTS: flats || distant.some(f => f.dyn && imp.at.has(f.id)) ? 1 : 0, ROUND: round ? 1 : 0, ROUND0, FLATS, PACKS: L.kN.length ? 1 : 0, TOGETHER: this.packs.length ? 1 : 0, ROWS: rows.length ? 1 : 0, TURNS: turning.length ? 1 : 0, SLOPES: L.qX.length ? 1 : 0, LIVE_STAMPS: distant.some(f => f.dyn && imp.at.has(f.id)) ? 1 : 0, VIEWS, TILT1: Math.tan((TILTS[0] + TILTS[1]) * Math.PI / 360) ** 2, TILT2: Math.tan((TILTS[1] + TILTS[2]) * Math.PI / 360) ** 2, TOP: LEVELS + 0.98 - this.mid, HALFL: this.half, FOGK: LEVELS * Math.max(1, this.fogs - 1), LODS: extra.length ? 1 : 0,
      ...this.skies.consts(this.at, L), ADAPT: this.set.render.adapt ? 1 : 0,
      TEX: tx.faces ? 1 : 0, ANIM: L.xN.some(n => n > 1) ? 1 : 0, LEVELS
    };
    this.sunHalf = sun.map(v => v * this.half);
    return this;
  }
  /** Static solid objects by place: something that moves only looks at the ones around it. Each cell also has what is up to REACH away. */
  solidCells() {
    const L = this.lists, REACH = 2.5, fixed = L.solids.filter(s => !L.oDyn[s - 1]); L.solMove = L.solids.filter(s => L.oDyn[s - 1]);
    const box = fixed.map(s => ['X', 'Z'].map(a => { const c = L['i' + a][s - 1] + L['c' + a][s - 1] * L['iS' + a][s - 1], h = Math.abs(L['h' + a][s - 1] * L['iS' + a][s - 1]) + REACH; return [c - h, c + h]; }));
    L.solIn = fixed.slice(); L.solAt = []; L.solN = []; delete L.solids; // first all of them, for objects that are too big
    const lo = [0, 1].map(k => Math.min(...box.map(b => b[k][0]))), hi = [0, 1].map(k => Math.max(...box.map(b => b[k][1])));
    const none = { STEP: 0.3, FADE: 6, CLIMB: 1.2, STEEP: 0.64, NFIXED: fixed.length, NMOVE: L.solMove.length, REACH, SX0: 0, SZ0: 0, SNX: 0, SNZ: 0, SCELL: 1 }; if (!fixed.length) return none;
    for (let cell = 3; ; cell *= 1.5) {
      const n = lo.map((v, k) => Math.ceil((hi[k] - v) / cell)); if (n[0] * n[1] > 4000) continue;
      const at = [], count = [], list = []; for (let z = 0; z < n[1]; z++) for (let x = 0; x < n[0]; x++) { const x0 = lo[0] + x * cell, z0 = lo[1] + z * cell, near = fixed.filter((_, i) => box[i][0][0] < x0 + cell && box[i][0][1] > x0 && box[i][1][0] < z0 + cell && box[i][1][1] > z0); at.push(fixed.length + list.length); count.push(near.length); list.push(...near); }
      if (list.length > 100000) continue;
      L.solIn.push(...list); L.solAt = at; L.solN = count; return { ...none, SX0: lo[0], SZ0: lo[1], SNX: n[0], SNZ: n[1], SCELL: cell };
    }
  }
  /** Which picture each object shows, and the light that falls on the ones that stay where they are. */
  spriteLists(objs, promoted, light) {
    const L = this.lists; for (const k of ['iPic', 'oPic', 'oSpot', 'oPlain', 'picB']) L[k] = []; Object.assign(L, this.sprites.lists); if (!objs.some(isSprite)) return;
    const lit = L.pO.length > 0, spots = this.last.spots ||= new Map(), spot = o => { const p = [o.x || 0, o.y || 0, o.z || 0], k = p.join(); if (!spots.has(k)) spots.set(k, light.inside(p) ? 0 : light.probe(p).map(b => this.level(b)).reduce((a, b) => a + b) / 6 - this.mid); return spots.get(k); };
    objs.forEach((o, i) => {
      const n = isSprite(o) ? this.picture(o.picture) : 0; if (n < 0) throw Object.assign(new Error(`"${o.name}" uses the picture "${o.picture}", which does not exist`), { unit: o.name });
      L.iPic.push(n); L.oPlain.push(o.glow ? 1 : 0); L.oSpot.push(n && lit && !realTime(o) && !promoted.has(i + 1) ? R3(spot(o)) : 0);
    });
    // a stamp can only be made brighter or darker by the same amount everywhere: the one that is right for a color of medium brightness
    const sum = l => this.tone([150, 150, 150], false, l).reduce((a, b) => a + b), open = sum(this.mid - 1); L.oPic = L.iPic.slice(); L.picB = Array.from({ length: LEVELS }, (_, l) => R3(Math.max(-70, Math.min(20, (sum(l) - open) / 7.65))));
  }
  /** Color of a movable object at a place of its ramp, 0 to LEVELS - 1. */
  tone(c, glow, l) {
    if (glow) return c; const { sun, bake } = this.set, sc = rgb(sun.color), t = clamp01((l - DARK) / (LEVELS - DARK - 1));
    const lit = (1 - sun.ambient) * t ** 1.4, dark = l < DARK ? bake.indoor + (1 - bake.indoor) * Math.max(0, l) / DARK : 1;
    return c.map((v, k) => v * dark * (sun.ambient + lit * sc[k] / 255));
  }
  /** Colors as plain decimals: Scratch parses those faster than "#rrggbb" text. */
  finish() {
    const { sky } = this.set, L = this.lists;
    const soft = this.consts.SKIES ? c => c.map(v => Math.max(4, Math.min(251, v))) : c => c, hz = soft(rgb(sky.horizon)); // when the sky changes a color can be one step off: none may go out of its range
    L.ramp = [];
    for (const key of this.mats.keys()) {
      if (key[0] === '@') { const cs = this.mats.get(key); for (let f = 0; f < this.fogs; f++) for (let l = 0; l < LEVELS; l++) L.ramp.push(pack(mix(soft(cs[l] || [0, 0, 0]), hz, this.fogs > 1 ? f / (this.fogs - 1) : 0))); continue; }
      const glow = key.endsWith('*'), c = rgb(key);
      for (let f = 0; f < this.fogs; f++) for (let l = 0; l < LEVELS; l++) {
        L.ramp.push(pack(mix(soft(this.tone(c, glow, l)), hz, this.fogs > 1 ? f / (this.fogs - 1) : 0)));
      }
    }
    // Moving lamps add packed colors: one step is a color whose channels are small whole numbers, so adding it a whole
    // number of times to a packed color is exact, and lMax says how many times before a channel would overflow.
    L.lStep = []; L.lGain = []; L.lMax = [];
    for (const h of this.lampColors) { const lc = rgb(h).map(v => v / 255); for (let f = 1; f <= this.lampStride; f++) {
      const q = this.look[f], full = q ? q.alb.map((v, k) => v * lc[k]) : [0, 0, 0], top = Math.max(...full); if (top < 2) { L.lStep.push(0); L.lGain.push(0); L.lMax.push(0); continue; }
      const st = full.map(v => Math.round(v * 10 / top)), base = q.lit.map(v => Math.min(255, Math.round(Math.max(0, v) / 4) * 4));
      L.lStep.push(pack(st)); L.lGain.push(R3(top / 10)); L.lMax.push(Math.max(0, Math.min(...st.map((v, k) => v ? Math.floor((255 - base[k]) / v) : 99))));
    } }
    return L;
  }
}
