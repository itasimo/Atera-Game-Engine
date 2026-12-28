// Several levels in one game: one engine, and the data of one level at a time.
//
// Each level is baked on its own. What is the same in all of them stays as it is; constants that differ become variables, and
// lists that differ are written one level after the other in a long list ("fa of all levels"), from which the part of a level
// is copied when it begins. So the lists that the engine works with only hold the current level.
import * as B from '../compiler/ir.js';
import { worldOf } from './world.js';

/** The levels of a project as separate scenes. A project keeps the open one in itself, and the others in `levels`. */
export function levelsOf(project) {
  const { levels, level = 0, ...rest } = project, world = worldOf(project), scripts = world.scripts, set = s => ({ ...s, render: world.render });
  if (!levels?.length) return [{ ...rest, scripts, settings: set(rest.settings), title: project.levelName || 'Level 1' }];
  return levels.map((l, i) => i === level ? { ...rest, scripts, settings: set(rest.settings), title: l.name } : { type: rest.type, name: rest.name, assets: rest.assets, screens: rest.screens, scripts, objects: l.data.objects, settings: set(l.data.settings), ...(l.data.map && { map: l.data.map }), title: l.name });
}
export const levelNames = project => project.levels?.length ? project.levels.map(l => l.name) : ['Level 1'];

const same = (a, b) => a === b || (a.length === b.length && a.every((v, i) => v === b[i]));
/** Constants: { fixed: name → value, vary: name → [value in each level] }. */
export function linkConsts(all) {
  const fixed = {}, vary = {};
  for (const k of new Set(all.flatMap(c => Object.keys(c)))) { const v = all.map(c => c[k] ?? 0); if (v.every(x => x === v[0])) fixed[k] = v[0]; else vary[k] = v; }
  return { fixed, vary };
}
/**
 * Lists of each level, only those that some block uses.
 * @returns { lists: name → what it has at the beginning, load: blocks that copy the lists of the level in the variable `level` }
 */
export function linkLists(all, used, level) {
  const lists = {}, load = [], from = [], count = [], rows = [];
  for (const k of new Set(all.flatMap(l => Object.keys(l)))) {
    if (!used.has(k)) continue; const v = all.map(l => l[k] || []);
    if (v.every(x => same(x, v[0]))) { lists[k] = v[0]; continue; }
    // room to work in, which the engine clears by itself: long enough for any level
    if (v.every(x => x.every(y => y === 0))) { lists[k] = v.reduce((a, x) => x.length > a.length ? x : a); continue; }
    lists[k] = []; const data = lists[k + ' of all levels'] = [], j = rows.length + 1; rows.push(k);
    v.forEach((x, i) => { (from[i] ||= []).push(data.length); (count[i] ||= []).push(x.length); for (const y of x) data.push(y); });
    const row = B.add(B.V('load row'), j);
    load.push(B.clearList(k), B.set('load from', B.item('load from', row)), B.forEach('load i', B.item('load count', row), [B.push(k, B.item(k + ' of all levels', B.add(B.V('load i'), B.V('load from'))))]));
  }
  if (rows.length) { lists['load from'] = from.flat(); lists['load count'] = count.flat(); load.unshift(B.set('load row', B.mul(B.sub(level, 1), rows.length))); }
  return { lists, load };
}
/** Names of the lists used by these blocks. */
export function listsIn(bodies) {
  const out = new Set(), go = x => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(go); if (x.f?.LIST) out.add(x.f.LIST); go(x.i && Object.values(x.i)); go(x.args); if (x.s) go(Object.values(x.s)); if (x.proc && x.body) go(x.body); };
  bodies.forEach(go); return out;
}
/** `if level = 1 … else if level = 2 …`, without the levels that have nothing to do. */
export function byLevel(level, bodies) {
  if (bodies.length === 1) return bodies[0];
  return bodies.reduceRight((rest, body, i) => body.length ? [B.ifElse(B.eq(level, i + 1), body, rest)] : rest, []);
}
