// The open project, the selection, and undo history.
import { Links, topmost } from './links.js';
import { migrate } from '../engine/world.js';
import { giveCamera, syncCamera } from '../engine/camera.js';
import { DEFAULT_SETTINGS } from '../engine/bake.js';
import { SECTOR_SETTINGS } from '../sector/bake.js';
const subs = {};
export const on = (ev, f) => { for (const e of ev.split(' ')) (subs[e] ||= []).push(f); };
export const emit = (ev, d) => (subs[ev] || []).forEach(f => f(d));

export const S = { scene: null, sel: null, more: [], path: null, dirty: false, tool: 'translate', snap: true, open: [], tab: 'viewport' };
export const selected = () => S.scene?.objects.find(o => o.id === S.sel) || null;
/** All that is selected, the main one first. */
export const chosen = () => { const o = selected(); return o ? [o, ...S.more.map(id => S.scene.objects.find(q => q.id === id)).filter(q => q && q !== o)] : []; };
/** The same without what follows another selected one anyway. */
export const chosenRoots = () => topmost(S.scene.objects, chosen());
export const links = new Links(() => newId());

let past = [], future = [], lastKey = null, lastAt = 0;
const others = () => S.scene.levels?.map((l, i) => i === S.scene.level ? { ...l, data: null } : { ...l }) || null; // the data of a level that is not open is never changed, only replaced
const sameLevels = (a, b) => a.level === b.level && a.levels?.length === b.levels?.length && (a.levels || []).every((l, i) => l.name === b.levels[i].name && l.id === b.levels[i].id && l.data === b.levels[i].data);
const snap = () => ({ levels: others(), level: S.scene.level, core: JSON.stringify({ name: S.scene.name, objects: S.scene.objects, settings: S.scene.settings, map: S.scene.map, touch: S.scene.touch, world: S.scene.world, screens: S.scene.screens, skies: S.scene.assets.skies, scripts: S.scene.assets.scripts, prefabs: S.scene.assets.prefabs, materials: S.scene.assets.materials }), textures: { ...S.scene.assets.textures }, images: { ...S.scene.assets.images }, videos: { ...S.scene.assets.videos }, meshes: { ...S.scene.assets.meshes }, sounds: { ...S.scene.assets.sounds } });
let now = null;
const restore = s => {
  const c = JSON.parse(s.core);
  Object.assign(S.scene, { name: c.name, objects: c.objects, settings: c.settings, ...(c.map && { map: c.map }) });
  for (const k of ['touch', 'world', 'screens']) if (c[k]) S.scene[k] = c[k]; else delete S.scene[k]; if (!c.map) delete S.scene.map; const moved = s.level !== S.scene.level; if (s.levels) { S.scene.levels = s.levels.map(l => ({ ...l })); S.scene.level = s.level; } else { delete S.scene.levels; delete S.scene.level; }
  S.scene.assets = { scripts: c.scripts, prefabs: c.prefabs || {}, materials: c.materials || {}, meshes: { ...s.meshes }, sounds: { ...s.sounds }, textures: { ...s.textures }, images: { ...s.images }, videos: { ...s.videos }, skies: c.skies || {} };
  links.reset(S.scene); now = s; if (!selected()) S.sel = null;
  S.dirty = true; if (moved) emit('level'); emit('scene'); emit('select'); emit('assets'); emit('dirty');
};
/** Record a change. Edits with the same key in quick succession become one undo step. */
export function commit(key = null, what = 'scene') {
  const t = Date.now(); links.follow(S.scene); links.sync(S.scene, () => layers()); syncCamera(S.scene);
  const s = snap();
  if (s.core === now.core && sameLevels(s, now) && ['textures', 'images', 'videos', 'sounds'].every(k => Object.keys(s[k]).join() === Object.keys(now[k]).join() && Object.keys(s[k]).every(n => s[k][n] === now[k][n])) && Object.keys(s.meshes).join() === Object.keys(now.meshes).join() && Object.keys(s.sounds).join() === Object.keys(now.sounds).join()) return;
  if (!(key && key === lastKey && t - lastAt < 800)) { past.push(now); if (past.length > 100) past.shift(); }
  now = s; future = []; lastKey = key; lastAt = t; S.dirty = true;
  emit(what); emit('dirty');
}
/** Pictures and textures that on export has made: they are kept with the others, without a step to undo. */
export function keepMade(made) {
  let any = false; for (const k of ['images', 'textures']) {
    const has = S.scene.assets[k], next = made?.[k] || {}, same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
    for (const n of Object.keys(has)) if (has[n]?.made && !next[n]) { delete has[n]; if (now?.[k]) { now[k] = { ...now[k] }; delete now[k][n]; } any = true; }
    for (const n of Object.keys(next)) if (!same(has[n], next[n])) { has[n] = next[n]; if (now?.[k]) now[k] = { ...now[k], [n]: next[n] }; any = true; }
  } if (any) { emit('assets'); emit('scene'); }
}
/** How many steps can be undone, and done again. */
export const history = () => [past.length, future.length];
export const undo = () => { if (past.length) { future.push(now); lastKey = null; restore(past.pop()); } };
export const redo = () => { if (future.length) { past.push(now); lastKey = null; restore(future.pop()); } };
/** Take the project as somebody else has left it on the disk. It is one more step in the history: undo goes back to what was here. */
export function adopt(scene) {
  const at = S.scene.level, sel = S.sel; for (const k of Object.keys(S.scene)) delete S.scene[k]; Object.assign(S.scene, scene); fill(S.scene); links.reset(S.scene); S.sel = S.scene.objects.some(o => o.id === sel) ? sel : null; S.more = [];
  commit(null, 'scene'); if (S.scene.level !== at) emit('level'); emit('scene'); emit('select'); emit('assets'); S.dirty = false; emit('dirty');
}
function fill(scene) {
  scene.assets = { scripts: {}, meshes: {}, sounds: {}, textures: {}, images: {}, prefabs: {}, materials: {}, videos: {}, skies: {}, ...scene.assets }; scene.screens ||= []; migrate(scene);
  if (scene.type === 'sector') { scene.map.portals ||= []; scene.map.rooms.forEach(r => { r.id ||= 'r' + newId(); }); }
  scene.objects.forEach(o => { o.id ||= newId(); }); camera(scene);
}
/** The camera of the open level is an object like the others: it can be moved, attached and animated. */
function camera(scene) { const flat = scene.type === 'sector'; scene.settings ||= {}; scene.settings.camera = { ...(flat ? SECTOR_SETTINGS : DEFAULT_SETTINGS).camera, ...scene.settings.camera }; giveCamera(scene, flat, newId); syncCamera(scene); }
export function openScene(scene, path = null) {
  S.scene = scene; S.path = path; S.sel = null; S.more = []; S.dirty = false; S.open = []; S.tab = 'viewport';
  fill(scene); links.reset(scene); past = []; future = []; now = snap();
  emit('open'); emit('scene'); emit('select'); emit('assets'); emit('dirty');
}
// ---------------------------------------------------------------- levels
// The open level is the scene itself; the others wait in scene.levels[i].data.
const DATA = ['objects', 'settings', 'map'], pickData = () => Object.fromEntries(DATA.filter(k => S.scene[k]).map(k => [k, S.scene[k]]));
export const levels = () => S.scene.levels || [{ id: 'l1', name: 'Level 1', data: null }];
export const levelAt = () => S.scene.level ?? 0;
const put = data => { for (const k of DATA) if (data[k]) S.scene[k] = structuredClone(data[k]); else delete S.scene[k]; camera(S.scene); S.sel = null; S.more = []; };
const changed = () => { links.reset(S.scene); commit(null, 'level'); emit('scene'); emit('select'); };
export function openLevel(i) {
  const { scene } = S; if (i === levelAt() || !scene.levels?.[i]) return;
  scene.levels[scene.level] = { ...scene.levels[scene.level], data: pickData() }; const { data } = scene.levels[i]; scene.levels[i] = { ...scene.levels[i], data: null }; scene.level = i; put(data); changed();
}
/** A new level after the open one, and opens it. */
export function addLevel(name, data) {
  const { scene } = S; scene.levels ||= levels().map(l => ({ ...l })); scene.level ??= 0; const i = scene.level + 1;
  scene.levels[scene.level] = { ...scene.levels[scene.level], data: pickData() }; scene.levels.splice(i, 0, { id: 'l' + newId(), name, data: null }); scene.level = i; put(data); changed();
}
export const levelData = () => structuredClone(pickData());
export function renameLevel(name) { const { scene } = S, was = levels()[levelAt()].name; scene.levels ||= levels().map(l => ({ ...l })); scene.level ??= 0; scene.levels[scene.level] = { ...scene.levels[scene.level], name }; renamed('level', was, name); changed(); }
export function moveLevel(by) { const { scene } = S, to = levelAt() + by; if (!scene.levels?.[to]) return; const [l] = scene.levels.splice(scene.level, 1); scene.levels.splice(to, 0, l); scene.level = to; changed(); }
export function removeLevel() {
  const { scene } = S; if (!(scene.levels?.length > 1)) return; scene.levels.splice(scene.level, 1); const i = Math.min(scene.level, scene.levels.length - 1), { data } = scene.levels[i];
  scene.levels[i] = { ...scene.levels[i], data: null }; scene.level = i; put(data); changed();
}
/** Objects and rooms of all levels, to change them: the ones of the other levels are copied first, so that undo still works. */
function layers() {
  const { scene } = S, list = [scene]; scene.levels?.forEach((l, i) => { if (i !== scene.level) { scene.levels[i] = { ...l, data: structuredClone(l.data) }; list.push(scene.levels[i].data); } }); return list;
}
export function everywhere() {
  const list = layers();
  return { objects: list.flatMap(d => d.objects), rooms: list.flatMap(d => d.map?.rooms || []) };
}
/** Every action of triggers, movements and buttons, in all the levels. The caller commits. */
export function eachAction(f) { const go = l => l?.forEach(f); for (const o of everywhere().objects) { go(o.trigger?.actions); go(o.trigger?.leave); go(o.motion?.then); } for (const s of S.scene.screens || []) for (const p of s.items) go(p.actions); }
/** Something called `from` is now called `to`: in actions, screens and settings. `to` empty: it is gone. */
export function renamed(kind, from, to) {
  eachAction(a => { if (a[kind] === from) a[kind] = to; }); if (kind === 'sound') for (const o of everywhere().objects) if (o.sound?.name === from) { if (to) o.sound.name = to; else delete o.sound; } const { scene } = S, sets = [scene.settings, ...(scene.levels || []).map(l => l.data?.settings)].filter(Boolean), w = scene.world;
  if (kind === 'sound') for (const s of sets) if (s.music?.name === from) { if (to) s.music.name = to; else delete s.music; }
  if (kind === 'screen') { if (w.loading?.screen === from) w.loading.screen = to; for (const s of sets) if (s.loading?.screen === from) s.loading.screen = to; }
  if (kind === 'video' && w.intro === from) w.intro = to; if (kind === 'video' || kind === 'image') for (const s of scene.screens) for (const p of s.items) if (p[kind] === from) p[kind] = to;
  if (kind === 'image') for (const s of [...sets.map(s => s.sky), ...Object.values(scene.assets.skies || {})]) if (s?.picture === from) s.picture = to;
}
export const newId = () => 'o' + Math.random().toString(36).slice(2, 9);
/** Select this one. `how`: 'toggle' adds it to the others, or takes it away. */
export const select = (id, how) => {
  if (how === 'toggle' && id && S.sel && selected()) {
    if (id === S.sel) { S.sel = S.more[0] ?? null; S.more = S.more.slice(1); } else if (S.more.includes(id)) S.more = S.more.filter(x => x !== id); else { S.more = [S.sel, ...S.more]; S.sel = id; }
    return emit('select');
  }
  if (S.sel !== id || S.more.length) { S.sel = id; S.more = []; emit('select'); }
};
export const selectAll = ids => { S.sel = ids.at(-1) ?? null; S.more = ids.slice(0, -1); emit('select'); };
export function uniqueName(base) {
  const names = new Set(S.scene.objects.map(o => o.name)); if (!names.has(base)) return base;
  const b = base.replace(/ \d+$/, ''); let i = 2; while (names.has(`${b} ${i}`)) i++; return `${b} ${i}`;
}
