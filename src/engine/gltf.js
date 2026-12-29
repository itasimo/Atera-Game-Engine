// glTF 2.0 (.glb, or .gltf with its files) → mesh. Everything in the scene of the file becomes one mesh with a color for each face:
// the color of the material, of the corners, and of the picture where the face is, which is how most low-poly models are painted.
import { fitMesh } from './meshes.js';

const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const KIND = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; // by columns, as in the files
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const move = (m, [x, y, z]) => [0, 1, 2].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
const turned = m => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]) < 0;
function local(n) {
  if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, ...t, 1];
}
const fromUri = uri => { const [, base, data] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri); const s = base ? atob(data) : decodeURIComponent(data); return Uint8Array.from(s, c => c.charCodeAt(0)); };
const linear = v => v ** 2.2, shown = v => Math.max(0, Math.min(1, v)) ** (1 / 2.2);

/** The two parts of the file: what is in it, and its data. */
function unpack(bytes) {
  const V = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), text = b => new TextDecoder().decode(b);
  if (bytes.length < 12 || V.getUint32(0, true) !== 0x46546C67) { let g; try { g = JSON.parse(text(bytes)); } catch { throw new Error('This is not a glTF file'); } return { g, bin: null }; }
  if (V.getUint32(4, true) !== 2) throw new Error('Only glTF 2.0 can be read: save the model again in a newer program'); let g = null, bin = null;
  for (let o = 12; o + 8 <= bytes.length;) { const n = V.getUint32(o, true), kind = V.getUint32(o + 4, true), part = bytes.subarray(o + 8, o + 8 + n); if (kind === 0x4E4F534A) g = JSON.parse(text(part)); else if (kind === 0x004E4942) bin ||= part; o += 8 + n; }
  if (!g) throw new Error('This GLB file is damaged'); return { g, bin };
}
/**
 * @param bytes the file
 * @param file name → bytes of a file beside it, or null. For .gltf files that are not in one piece.
 * @param picture (bytes, type) → { w, h, px: RGBA } or null, also later. What cannot be read keeps the color of the material.
 */
export async function parseGltf(bytes, { file = () => null, picture = () => null, angle = 12 } = {}) {
  const { g, bin } = unpack(bytes); if (!/^2\./.test(g.asset?.version || '')) throw new Error('Only glTF 2.0 can be read');
  const hard = (g.extensionsRequired || []).filter(x => /draco|meshopt/i.test(x)); if (hard.length) throw new Error('This model is compressed (' + hard.join(', ') + '): export it again without compression');
  const beside = uri => { if (/^data:/.test(uri)) return fromUri(uri); const b = file(decodeURIComponent(uri).split(/[\\/]/).pop()); if (!b) throw new Error(`The model needs the file ${uri}: import them together`); return b; };
  const buffers = (g.buffers || []).map((b, i) => b.uri ? beside(b.uri) : i === 0 && bin ? bin : null), view = i => { const v = g.bufferViews[i], b = buffers[v.buffer]; if (!b) throw new Error('This model has no data'); return { b: b.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), step: v.byteStride }; };
  /** The items of an accessor: numbers, or lists of them. */
  const take = i => {
    const a = g.accessors[i], n = PARTS[a.type], read = (at, kind, off, count, parts, norm) => { const [f, size, top] = KIND[kind], { b, step = size * parts } = view(at), V = new DataView(b.buffer, b.byteOffset, b.length); return Array.from({ length: count }, (_, k) => Array.from({ length: parts }, (_, p) => { const v = V[f](off + k * step + p * size, true); return norm ? Math.max(-1, v / top) : v; })); };
    const out = a.bufferView === undefined ? Array.from({ length: a.count }, () => new Array(n).fill(0)) : read(a.bufferView, a.componentType, a.byteOffset || 0, a.count, n, a.normalized);
    if (a.sparse) { const s = a.sparse, at = read(s.indices.bufferView, s.indices.componentType, s.indices.byteOffset || 0, s.count, 1), v = read(s.values.bufferView, a.componentType, s.values.byteOffset || 0, s.count, n, a.normalized); at.forEach(([k], j) => { out[k] = v[j]; }); }
    return out;
  };
  const pics = new Map(), notes = new Set();
  const pictureOf = async t => {
    const at = g.textures?.[t]?.source ?? g.textures?.[t]?.extensions?.EXT_texture_webp?.source, im = g.images?.[at]; if (!im) return null;
    if (!pics.has(at)) { let p = null; try { p = await picture(im.uri ? beside(im.uri) : view(im.bufferView).b, im.mimeType || (/\.jpe?g/i.test(im.uri) ? 'image/jpeg' : 'image/png')); } catch { /* the color of the material is used */ } if (!p) notes.add('a picture of the model could not be read: those faces have one color'); pics.set(at, p); } return pics.get(at);
  };
  const world = (g.nodes || []).map(() => null), place = (i, m) => { if (world[i]) return; world[i] = mul(m, local(g.nodes[i])); for (const c of g.nodes[i].children || []) place(c, world[i]); };
  const tops = g.scenes?.[g.scene ?? 0]?.nodes || (g.nodes || []).map((_, i) => i).filter(i => !g.nodes.some(n => n.children?.includes(i))); tops.forEach(i => place(i, ONE));
  const verts = [], faces = [], seen = new Map(), vert = p => { const q = [p[0], p[1], -p[2]], k = q.map(v => v.toFixed(5)).join(); if (!seen.has(k)) { seen.set(k, verts.length); verts.push(q); } return seen.get(k); };
  for (const [i, n] of (g.nodes || []).entries()) if (world[i] && n.mesh !== undefined) {
    const skin = g.skins?.[n.skin], bind = skin && (skin.inverseBindMatrices === undefined ? skin.joints.map(() => ONE) : take(skin.inverseBindMatrices)), bones = skin?.joints.map((j, k) => mul(world[j] || ONE, bind[k]));
    for (const p of g.meshes[n.mesh].primitives) {
      const mode = p.mode ?? 4; if (mode < 4 || p.attributes?.POSITION === undefined) continue; const A = p.attributes, at = take(A.POSITION), idx = p.indices === undefined ? at.map((_, k) => k) : take(p.indices).map(v => v[0]);
      const J = bones && A.JOINTS_0 !== undefined && take(A.JOINTS_0), W = J && take(A.WEIGHTS_0), pos = at.map((v, k) => { if (!J) return move(world[i], v); const out = [0, 0, 0]; let sum = 0; J[k].forEach((j, q) => { const w = W[k][q]; if (w > 0) { move(bones[j], v).forEach((c, r) => { out[r] += c * w; }); sum += w; } }); return sum > 0 ? out.map(c => c / sum) : move(world[i], v); }), ids = pos.map(vert), flip = !J && turned(world[i]);
      const mat = g.materials?.[p.material], pbr = mat?.pbrMetallicRoughness || {}, spec = mat?.extensions?.KHR_materials_pbrSpecularGlossiness, factor = pbr.baseColorFactor || spec?.diffuseFactor || [1, 1, 1, 1], tex = pbr.baseColorTexture || spec?.diffuseTexture, pic = tex && await pictureOf(tex.index), set = tex?.extensions?.KHR_texture_transform?.texCoord ?? tex?.texCoord ?? 0, uv = pic && A['TEXCOORD_' + set] !== undefined ? take(A['TEXCOORD_' + set]) : null, tint = A.COLOR_0 !== undefined ? take(A.COLOR_0) : null, T = tex?.extensions?.KHR_texture_transform, c = Math.cos(T?.rotation || 0), s = Math.sin(T?.rotation || 0), [su, sv] = T?.scale || [1, 1], [ou, ov] = T?.offset || [0, 0];
      const pixel = (u, v) => { const x = u * su * c + v * sv * s + ou, y = -u * su * s + v * sv * c + ov, wrap = (q, size) => Math.min(size - 1, Math.floor((q - Math.floor(q)) * size)), o = (wrap(y, pic.h) * pic.w + wrap(x, pic.w)) * 4; return [0, 1, 2].map(k => linear(pic.px[o + k] / 255)); };
      const color = t => {
        let rgb = factor.slice(0, 3); if (tint) rgb = rgb.map((v, k) => v * (tint[t[0]][k] + tint[t[1]][k] + tint[t[2]][k]) / 3);
        // the middle of the face, and half way from there to each corner
        if (uv) { const m = [0, 1].map(k => (uv[t[0]][k] + uv[t[1]][k] + uv[t[2]][k]) / 3), all = [m, ...t.map(q => uv[q].map((v, k) => (v + m[k]) / 2))].map(q => pixel(...q)); rgb = rgb.map((v, k) => v * all.reduce((a, q) => a + q[k], 0) / all.length); }
        return '#' + rgb.map(v => { const q = Math.round(shown(v) * 255); return (uv || tint ? Math.min(255, Math.round(q / 6) * 6) : q).toString(16).padStart(2, '0'); }).join(''); // near colors become one, so that flat parts can be joined
      };
      const tri = (a, b, d) => { const v = [ids[a], ids[b], ids[d]]; if (v[0] !== v[1] && v[1] !== v[2] && v[0] !== v[2]) faces.push({ v: flip ? v : v.reverse(), color: color([a, b, d]) }); }; // the mirrored z turns them the other way
      if (mode === 4) for (let k = 0; k + 2 < idx.length; k += 3) tri(idx[k], idx[k + 1], idx[k + 2]); else for (let k = 0; k + 2 < idx.length; k++) if (mode === 6) tri(idx[0], idx[k + 1], idx[k + 2]); else if (k % 2) tri(idx[k + 1], idx[k], idx[k + 2]); else tri(idx[k], idx[k + 1], idx[k + 2]);
    }
  }
  if (!faces.length) throw new Error('This glTF file has no faces'); if (g.animations?.length) notes.add('its animations are not imported: make them in the Animation tab');
  return { mesh: fitMesh(verts, faces, angle), notes: [...notes] };
}
