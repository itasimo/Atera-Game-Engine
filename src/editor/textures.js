// Pictures of textures for the editor: small previews, and strips with all the frames for the 3D view.
import { S } from './state.js';
import { PATTERNS, TEXELS, textureOf } from '../sector/textures.js';

const strips = new Map(), ids = new WeakMap(); let next = 0;
/** All the frames of a texture, one below the other: { canvas, frames, fps, size, key }. coarse: as it is on 3D objects. */
export function strip(name, hex, coarse = false) {
  const own = S.scene.assets.textures[name]; if (own && !ids.has(own)) ids.set(own, ++next); const key = own ? '#' + ids.get(own) : name + hex + coarse; if (strips.has(key)) return strips.get(key);
  const T = textureOf(S.scene.assets, name, coarse), frames = T ? T.frames : [() => 1], canvas = document.createElement('canvas'); canvas.width = TEXELS; canvas.height = TEXELS * frames.length;
  const g = canvas.getContext('2d'), rgb = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16));
  frames.forEach((at, k) => { for (let y = 0; y < TEXELS; y++) for (let x = 0; x < TEXELS; x++) { const v = at(x, y); g.fillStyle = typeof v === 'string' ? v : `rgb(${rgb.map(c => Math.min(255, Math.round(c * v))).join()})`; g.fillRect(x, y + k * TEXELS, 1, 1); } });
  const r = { canvas, frames: frames.length, fps: T?.fps || 0, size: T?.size || 2, key }; strips.set(key, r); return r;
}
const urls = new Map();
export function texUrl(name, hex) {
  const s = strip(name, hex); if (urls.has(s.key)) return urls.get(s.key); const c = document.createElement('canvas'); c.width = c.height = TEXELS; c.getContext('2d').drawImage(s.canvas, 0, 0); const u = c.toDataURL(); urls.set(s.key, u); return u;
}
export const textures = () => [...Object.entries(PATTERNS).map(([k, p]) => [k, p.label + (p.frames ? ' (animated)' : '')]), ...Object.keys(S.scene.assets.textures).map(k => [k, k])];
export const moving = name => (S.scene.assets.textures[name]?.frames || Array(PATTERNS[name]?.frames || 1)).length > 1;
