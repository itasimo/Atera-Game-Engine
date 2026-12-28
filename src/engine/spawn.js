// Objects created during the game. Scratch cannot make new ones, so the export prepares some copies of each object that a
// script spawns. The game only switches them on and off, which costs a few blocks.
import { below, copyTree } from './attach.js';
import { tokenize } from '../lang/aterascript.js';

export const COPIES = 10, MOST = 100; // copies of each object, if not set in its Details
/** Objects that this script spawns, and who it can destroy: 'self', 'any' or nobody. */
export function usesOf(src) {
  let t; try { t = tokenize(src); } catch { return { names: [], destroys: '' }; } // the parser will explain what is wrong
  t = t.filter(k => k.t !== 'nl'); const names = new Set(); let destroys = '';
  const look = list => list.forEach((k, i) => {
    if (k.t === 'tpl') for (const p of k.v) if (p?.src) { try { look(tokenize(p.src)); } catch { /* explained by the parser */ } }
    if (k.v === 'spawn' && list[i + 1]?.v === '(' && ['str', 'ref'].includes(list[i + 2]?.t) && list[i - 1]?.v !== '.') names.add(list[i + 2].v);
    if (k.v === 'destroy' && list[i - 1]?.v === '.') destroys = list[i - 2]?.v === 'self' && destroys !== 'any' ? 'self' : 'any';
  });
  look(t); return { names: [...names], destroys };
}
/**
 * The scene with the copies in it, after all the other objects so that the numbers of those do not change.
 * @returns { scene, trees: number of a copy → numbers of what is attached to it, pools: name → [number of each copy], mortal: numbers of the objects whose scripts can stop }
 */
export function withCopies(scene) {
  const scripts = scene.assets?.scripts || {}, used = new Set(scene.objects.flatMap(o => (o.scripts || []).map(s => s.asset))), uses = Object.fromEntries([...used].map(k => [k, usesOf(String(scripts[k] ?? ''))]));
  const trees = new Map(), pools = new Map(), mortal = new Set(), objects = scene.objects.slice(), any = Object.values(uses).some(u => u.destroys === 'any');
  for (const name of new Set(Object.values(uses).flatMap(u => u.names))) {
    const i = objects.findIndex(o => o.name === name), o = objects[i]; if (!o || o.light) continue; // spawn() reports these where they are written
    const base = { ...o, mobility: 'movable', unborn: true, visible: false }, ids = [i + 1], n = Math.max(1, Math.min(MOST, Math.round(o.copies ?? COPIES)));
    const parts = below(scene.objects, o.id).filter(q => !q.light); trees.set(i + 1, parts.map(q => objects.findIndex(x => x.id === q.id) + 1));
    objects[i] = o.atStart ? { ...o, mobility: 'movable' } : base; if (!o.atStart) for (const k of trees.get(i + 1)) objects[k - 1] = { ...objects[k - 1], waits: true };
    for (let k = 1; k < n; k++) {
      const [root, ...rest] = copyTree([base, ...parts], q => `${q.id}~${k}`); objects.push(root); ids.push(objects.length);
      trees.set(objects.length, rest.map(q => { objects.push({ ...q, waits: true }); return objects.length; }));
    }
    pools.set(name, ids);
  }
  objects.forEach((o, i) => { if (any || (o.scripts || []).some(s => uses[s.asset]?.destroys)) mortal.add(i + 1); });
  for (const ids of pools.values()) for (const i of ids) mortal.add(i); objects.forEach((o, i) => { if (o.particles?.vanish) mortal.add(i + 1); });
  for (const i of [...mortal]) for (const q of below(objects, objects[i - 1].id)) mortal.add(objects.indexOf(q) + 1);
  return { scene: { ...scene, objects }, pools, mortal, trees };
}
