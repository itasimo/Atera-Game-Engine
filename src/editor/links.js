// What keeps objects together while a project is edited: things attached to others follow them, and copies of a prefab stay the same.
// No screen here: the state calls it before recording each change.
import { below, localOf, parentsOf, worldOf } from '../engine/attach.js';

const T = ['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz'], keyOf = o => T.map(k => o[k] ?? 0).join(), R4 = v => Math.round(v * 1e4) / 1e4 || 0;
/** An empty object that only holds others: they grow with it. A drawn one can be stretched without changing what hangs from it. */
export const isGroup = o => o.mesh === 'empty' && !o.zone && !o.light && !o.particles;
const size = o => ['sx', 'sy', 'sz'].map(k => o[k] || 1);
/** Of these objects, the ones that are not attached to another one of them. */
export function topmost(objects, list) { const p = parentsOf(objects), ids = new Set(list); return list.filter(o => { for (let k = p[objects.indexOf(o)]; k >= 0; k = p[k]) if (ids.has(objects[k])) return false; return true; }); }

export class Links {
  constructor(newId) { this.newId = newId; this.was = new Map(); this.local = new Map(); this.forms = new Map(); }
  /** Another project or level, or a step back in the history: everything is where it should be. */
  reset(scene) { this.was.clear(); this.local.clear(); this.forms.clear(); this.follow(scene); this.sync(scene, null); }
  /** Move what is attached to something that moved. What was moved by itself stays there, and is attached from its new place. */
  follow({ objects }) {
    const p = parentsOf(objects), done = new Set(), moved = new Map();
    const go = i => {
      if (done.has(i)) return; done.add(i); const o = objects[i], w = this.was.get(o.id), own = !w || w.key !== keyOf(o) || w.parent !== o.parent; moved.set(i, own && w ? w : null);
      if (p[i] >= 0) {
        go(p[i]); const q = objects[p[i]], from = moved.get(p[i]);
        if (own || !this.local.has(o.id)) this.local.set(o.id, localOf(q, o));
        else if (from) {
          const l = this.local.get(o.id), k = isGroup(q) ? size(q).map((v, a) => v / from.size[a]) : [1, 1, 1];
          if (k.some(v => v !== 1)) { l.splice(3, 3, ...l.slice(3).map((v, a) => v * k[a])); const all = l.slice(0, 3).every(v => Math.abs(v) < 1e-3) ? k : k.map(() => Math.cbrt(Math.abs(k[0] * k[1] * k[2]))); ['sx', 'sy', 'sz'].forEach((a, j) => { o[a] = R4(o[a] * all[j]); }); }
          Object.assign(o, worldOf(q, l)); moved.set(i, w);
        }
      }
    };
    objects.forEach((o, i) => go(i)); this.was = new Map(objects.map(o => [o.id, { key: keyOf(o), parent: o.parent, size: size(o) }]));
  }
  /** The objects of one copy of a prefab: the root first. A prefab attached to another one is not part of it. */
  partsOf(objects, root) { const out = [root], go = q => { for (const o of objects) if (o.parent === q && !o.prefab && !out.includes(o)) { out.push(o); go(o.id); } }; go(root.id); return out; }
  /** What all the copies have in common: everything but the place, the size and the name of the whole. */
  form(objects, root) {
    const list = this.partsOf(objects, root), seen = new Set(), k = isGroup(root) ? size(root) : [1, 1, 1];
    for (const o of list.slice(1)) { if (!o.part || seen.has(o.part)) o.part = this.newId(); seen.add(o.part); }
    const part = new Map(list.map((o, i) => [o.id, i ? o.part : 'root'])), by = new Map(list.map(o => [o.id, o]));
    return JSON.stringify(list.map((o, i) => {
      const { id, parent, prefab, part: _, hiddenInEditor, x, y, z, rx, ry, rz, sx, sy, sz, name, clips, area, ...rest } = o;
      const c = clips && clips.map(a => ({ ...a, keys: a.keys.map(q => ({ ...q, pose: Object.fromEntries(Object.entries(q.pose).filter(([p]) => part.has(p)).map(([p, v]) => [part.get(p), v])) })) }));
      const up = by.get(parent), l = i ? localOf(up, o) : null; if (l && up === root) for (let a = 0; a < 3; a++) l[3 + a] = R4(l[3 + a] / k[a]);
      return { part: part.get(id), ...(i && { up: part.get(parent), name, at: l, size: [sx, sy, sz].map((v, a) => R4(v / k[a])) }), ...(c && { clips: c }), rest };
    }));
  }
  /** Give this copy the form of the prefab. What it already has keeps its id, so scripts and selection still find it. */
  shape(data, root, form) {
    const old = this.partsOf(data.objects, root), had = new Map(old.slice(1).map(o => [o.part, o])), ids = new Map(form.map(f => [f.part, f.part === 'root' ? root.id : had.get(f.part)?.id || this.newId()])), k = isGroup({ ...root, ...form[0].rest }) ? size(root) : [1, 1, 1], made = new Map();
    const list = form.map(f => {
      const clips = f.clips && { clips: f.clips.map(a => ({ ...a, keys: a.keys.map(q => ({ ...q, pose: Object.fromEntries(Object.entries(q.pose).map(([p, v]) => [ids.get(p), v])) })) })) }, rest = structuredClone(f.rest); let o;
      if (f.part === 'root') o = { id: root.id, name: root.name, ...rest, ...clips, prefab: root.prefab, ...(root.parent && { parent: root.parent }), ...(root.area && { area: root.area }), ...Object.fromEntries(T.filter(t => root[t] !== undefined).map(t => [t, root[t]])) };
      else { const up = made.get(f.up), l = f.at.slice(); if (f.up === 'root') for (let a = 0; a < 3; a++) l[3 + a] *= k[a]; o = { id: ids.get(f.part), name: f.name, ...rest, ...clips, part: f.part, parent: ids.get(f.up), ...worldOf(up, l), sx: R4(f.size[0] * k[0]), sy: R4(f.size[1] * k[1]), sz: R4(f.size[2] * k[2]) }; }
      const h = f.part === 'root' ? root : had.get(f.part); if (h?.hiddenInEditor) o.hiddenInEditor = true; made.set(f.part, o); return o;
    });
    const gone = new Set(old), i = data.objects.indexOf(root); data.objects = [...data.objects.slice(0, i).filter(o => !gone.has(o)), ...list, ...data.objects.slice(i).filter(o => !gone.has(o))]; return list;
  }
  /** If a copy of a prefab changed, change the others. `everywhere()` gives the data of all levels, ready to be changed. Tells which prefab. */
  sync(scene, everywhere) {
    const P = scene.assets.prefabs ||= {}, forms = new Map(), roots = scene.objects.filter(o => o.prefab); let changed = null;
    const inside = new Set(roots.flatMap(r => this.partsOf(scene.objects, r).slice(1))); for (const o of scene.objects) if (o.part && !inside.has(o)) delete o.part;
    for (const o of roots) { const f = this.form(scene.objects, o), was = this.forms.get(o.id); forms.set(o.id, f); if (!P[o.prefab]) P[o.prefab] = { form: JSON.parse(f) }; if (everywhere && !changed && was?.name === o.prefab && was.form !== f) changed = { name: o.prefab, form: f, from: o }; }
    if (changed) {
      P[changed.name] = { ...P[changed.name], form: JSON.parse(changed.form) };
      for (const data of everywhere()) for (const r of data.objects.filter(o => o.prefab === changed.name && o !== changed.from)) this.shape(data, r, P[changed.name].form);
      for (const o of scene.objects) { this.was.set(o.id, { key: keyOf(o), parent: o.parent, size: size(o) }); this.local.delete(o.id); }
    }
    this.forms = new Map(scene.objects.filter(o => o.prefab).map(o => [o.id, { name: o.prefab, form: changed || !forms.has(o.id) ? this.form(scene.objects, o) : forms.get(o.id) }])); return changed?.name || null;
  }
  /** Turn an object, with what is attached to it, into a prefab. */
  make(scene, root, name) { for (const o of below(scene.objects, root.id)) delete o.prefab; root.prefab = name; this.sync(scene, null); }
  /** One more copy. */
  place(scene, name, at, label) {
    const { form } = scene.assets.prefabs[name], root = { id: this.newId(), name: label, prefab: name, x: at[0], y: at[1], z: at[2], rx: 0, ry: 0, rz: 0, ...(scene.assets.prefabs[name].size || { sx: 1, sy: 1, sz: 1 }) }; scene.objects.push(root); this.shape(scene, root, form); return root.id;
  }
}
