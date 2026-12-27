// The open project, the selection, and undo history.
const subs = {};
export const on = (ev, f) => { for (const e of ev.split(' ')) (subs[e] ||= []).push(f); };
export const emit = (ev, d) => (subs[ev] || []).forEach(f => f(d));

export const S = { scene: null, sel: null, path: null, dirty: false, tool: 'translate', snap: true, open: [], tab: 'viewport' };
export const selected = () => S.scene?.objects.find(o => o.id === S.sel) || null;

let past = [], future = [], lastKey = null, lastAt = 0;
const snap = () => ({ core: JSON.stringify({ name: S.scene.name, objects: S.scene.objects, settings: S.scene.settings, map: S.scene.map, scripts: S.scene.assets.scripts }), textures: { ...S.scene.assets.textures }, images: { ...S.scene.assets.images }, meshes: { ...S.scene.assets.meshes }, sounds: { ...S.scene.assets.sounds } });
let now = null;
const restore = s => {
  const c = JSON.parse(s.core);
  Object.assign(S.scene, { name: c.name, objects: c.objects, settings: c.settings, ...(c.map && { map: c.map }) });
  S.scene.assets = { scripts: c.scripts, meshes: { ...s.meshes }, sounds: { ...s.sounds }, textures: { ...s.textures }, images: { ...s.images } };
  now = s; if (!selected()) S.sel = null;
  S.dirty = true; emit('scene'); emit('select'); emit('assets'); emit('dirty');
};
/** Record a change. Edits with the same key in quick succession become one undo step. */
export function commit(key = null, what = 'scene') {
  const t = Date.now();
  const s = snap();
  if (s.core === now.core && ['textures', 'images'].every(k => Object.keys(s[k]).join() === Object.keys(now[k]).join() && Object.keys(s[k]).every(n => s[k][n] === now[k][n])) && Object.keys(s.meshes).join() === Object.keys(now.meshes).join() && Object.keys(s.sounds).join() === Object.keys(now.sounds).join()) return;
  if (!(key && key === lastKey && t - lastAt < 800)) { past.push(now); if (past.length > 100) past.shift(); }
  now = s; future = []; lastKey = key; lastAt = t; S.dirty = true;
  emit(what); emit('dirty');
}
export const undo = () => { if (past.length) { future.push(now); lastKey = null; restore(past.pop()); } };
export const redo = () => { if (future.length) { past.push(now); lastKey = null; restore(future.pop()); } };
export function openScene(scene, path = null) {
  S.scene = scene; S.path = path; S.sel = null; S.dirty = false; S.open = []; S.tab = 'viewport';
  scene.assets = { scripts: {}, meshes: {}, sounds: {}, textures: {}, images: {}, ...scene.assets };
  if (scene.type === 'sector') { scene.map.portals ||= []; scene.map.rooms.forEach(r => { r.id ||= 'r' + newId(); }); }
  scene.objects.forEach(o => { o.id ||= newId(); });
  past = []; future = []; now = snap();
  emit('open'); emit('scene'); emit('select'); emit('assets'); emit('dirty');
}
export const newId = () => 'o' + Math.random().toString(36).slice(2, 9);
export const select = id => { if (S.sel !== id) { S.sel = id; emit('select'); } };
export function uniqueName(base) {
  const names = new Set(S.scene.objects.map(o => o.name)); if (!names.has(base)) return base;
  const b = base.replace(/ \d+$/, ''); let i = 2; while (names.has(`${b} ${i}`)) i++; return `${b} ${i}`;
}
