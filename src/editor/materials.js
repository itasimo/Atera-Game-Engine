// Materials: one look for many objects. An object that wears one keeps a copy of its values, so the game needs to know nothing about them.
import { S, commit, emit, everywhere } from './state.js';

export const NEW_MATERIAL = { color: '#c8ccd2' };
const LOOK = ['color', 'texture', 'textureSize', 'glow', 'doubleSided'];
export const lookOf = o => ({ color: o.color || '#c8ccd2', ...(o.texture && { texture: o.texture }), ...(o.textureSize > 0 && o.textureSize !== 1 && { textureSize: o.textureSize }), ...(o.glow && { glow: true }), ...(o.doubleSided && { doubleSided: true }) });
export function wear(o, m) { for (const k of LOOK) if (m[k] === undefined || m[k] === false) delete o[k]; else o[k] = m[k]; if (!o.color) o.color = NEW_MATERIAL.color; if (!m.texture) o.overrideColor = true; }
export const materialOf = o => o?.material && S.scene.assets.materials?.[o.material] || null;
export const freeName = (list, base) => { let n = base, i = 2; while (n in list) n = `${base} ${i++}`; return n; };
/** Every object that wears `from`, in all the levels and in the prefabs, now wears `to` (null: none, and it keeps how it looks). */
function each(from, f) { for (const o of everywhere().objects) if (o.material === from) f(o); for (const p of Object.values(S.scene.assets.prefabs || {})) for (const q of p.form) if (q.rest?.material === from) f(q.rest); }
export function changeMaterial(n, change, key = 'material' + n + Object.keys(change)) { const m = { ...S.scene.assets.materials[n], ...change }; for (const k of LOOK) if (m[k] === undefined || m[k] === false || m[k] === '') delete m[k]; S.scene.assets.materials[n] = m; each(n, o => wear(o, m)); commit(key); }
export const renameMaterial = (n, to) => each(n, o => { if (to) o.material = to; else delete o.material; });
export function putMaterial(list, n) { const m = S.scene.assets.materials[n]; for (const o of list) { if (m) { o.material = n; wear(o, m); } else delete o.material; } commit(); emit('select'); }
export const users = n => S.scene.objects.filter(o => o.material === n);
/** A texture that has a new name, or is gone, in the materials. */
export function textureRenamed(from, to) { const M = S.scene.assets.materials || {}; for (const [n, m] of Object.entries(M)) if (m.texture === from) { M[n] = { ...m, texture: to }; if (!to) delete M[n].texture; } }
