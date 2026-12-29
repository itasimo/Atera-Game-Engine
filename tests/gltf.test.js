// glTF import, on files written by three.js, so that the reader is not only checked against itself.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as THREE from 'three'; import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { parseGltf } from '../src/engine/gltf.js'; import { parseObj, PRIMITIVES } from '../src/engine/meshes.js';
globalThis.FileReader ||= class { read(b, f) { b.arrayBuffer().then(a => { this.result = f(a, b); this.onloadend?.(); this.onload?.({ target: this }); }); } readAsArrayBuffer(b) { this.read(b, a => a); } readAsDataURL(b) { this.read(b, (a, q) => `data:${q.type || 'application/octet-stream'};base64,${Buffer.from(a).toString('base64')}`); } };
const write = (scene, binary = true) => new Promise((ok, no) => new GLTFExporter().parse(scene, r => ok(binary ? new Uint8Array(r) : new TextEncoder().encode(JSON.stringify(r))), no, { binary }));
const mat = (c, more) => new THREE.MeshStandardMaterial({ color: c, ...more }), box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const span = m => [0, 1, 2].map(k => { const v = m.verts.map(p => p[k]); return [Math.min(...v), Math.max(...v)].map(q => +q.toFixed(3)); });
/** Positive when the faces look out: the volume of what they close, with the sign that a cube of Atera has. */
const volume = m => m.faces.reduce((s, f) => { for (let i = 1; i + 1 < f.v.length; i++) { const [a, b, c] = [f.v[0], f.v[i], f.v[i + 1]].map(q => m.verts[q]); s += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return s; }, 0);
const obj = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nf 5 6 7 8\nf 2 1 4 3\nf 6 2 3 7\nf 1 5 8 4\nf 8 7 3 4\nf 1 2 6 5';

test('a box: size, six faces, looking out, its color', async () => {
  const s = new THREE.Scene(); s.add(box(2, 1, 1, mat('#cc3311'))); const { mesh } = await parseGltf(await write(s)); assert.equal(mesh.faces.length, 6); assert.deepEqual(span(mesh), [[-0.5, 0.5], [-0.25, 0.25], [-0.25, 0.25]]);
  assert.deepEqual([...new Set(mesh.faces.map(f => f.color))].length, 1); const c = mesh.faces[0].color.match(/\w\w/g).map(v => parseInt(v, 16)); [0xcc, 0x33, 0x11].forEach((v, k) => assert.ok(Math.abs(v - c[k]) < 9, `${mesh.faces[0].color}`)); assert.equal(Math.sign(volume(mesh)), Math.sign(volume(parseObj(obj))));
});
test('moved, turned and mirrored parts of a tree of objects', async () => {
  const s = new THREE.Scene(), g = new THREE.Group(), a = box(1, 1, 1, mat('#ffffff')), b = box(1, 1, 1, mat('#0000ff')); g.position.set(0, 0, 3); g.rotation.y = Math.PI / 2; b.position.x = 4; b.scale.set(-1, 2, 1); g.add(b); s.add(a, g); s.updateMatrixWorld(true);
  const { mesh } = await parseGltf(await write(s, false)), at = new THREE.Box3().setFromObject(s), k = Math.max(...at.getSize(new THREE.Vector3()).toArray()); assert.deepEqual(span(mesh).map(([l, h]) => +(h - l).toFixed(2)), at.getSize(new THREE.Vector3()).toArray().map(v => +(v / k).toFixed(2)));
  const blue = mesh.faces.filter(f => f.color === '#0000ff'), white = mesh.faces.filter(f => f.color === '#ffffff'); assert.equal(blue.length, 6); assert.equal(white.length, 6); const sign = Math.sign(volume(parseObj(obj)));
  for (const part of [blue, white]) { const used = [...new Set(part.flatMap(f => f.v))].map(i => mesh.verts[i]), m = [0, 1, 2].map(q => used.reduce((t, v) => t + v[q], 0) / used.length); assert.equal(Math.sign(volume({ faces: part, verts: mesh.verts.map(v => v.map((c, q) => c - m[q])) })), sign, 'also the mirrored one looks out'); }
  // in the file z goes towards the viewer, in Atera away
  const mid = l => l.flatMap(f => f.v.map(i => mesh.verts[i][2])).reduce((t, v, _, q) => t + v / q.length, 0), three = b.getWorldPosition(new THREE.Vector3()).z; assert.equal(Math.sign(mid(blue) - mid(white)), -Math.sign(three));
});
test('the colors of corners and of a picture', async () => {
  const s = new THREE.Scene(), g = new THREE.PlaneGeometry(1, 1); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(0.5), 3)); s.add(new THREE.Mesh(g, mat('#ffffff', { vertexColors: true }))); const { mesh } = await parseGltf(await write(s)); const v = parseInt(mesh.faces[0].color.slice(1, 3), 16); assert.ok(Math.abs(v - 186) < 8, mesh.faces[0].color);
  const f32 = l => Buffer.from(new Float32Array(l).buffer), pos = f32([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0]), uv = f32([0, 0, .4, 0, 0, .9, .6, 0, .9, 0, .6, .9]), bin = Buffer.concat([pos, uv]);
  const file = { asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ uri: 'colors.png' }], buffers: [{ uri: 'model.bin', byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 72 }, { buffer: 0, byteOffset: 72, byteLength: 48 }], accessors: [{ bufferView: 0, componentType: 5126, count: 6, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 6, type: 'VEC2' }] };
  const px = new Uint8Array([252, 0, 0, 255, 0, 252, 0, 255]), bytes = new TextEncoder().encode(JSON.stringify(file)), beside = { 'model.bin': new Uint8Array(bin), 'colors.png': new Uint8Array(1) };
  const r = await parseGltf(bytes, { file: n => beside[n], picture: () => ({ w: 2, h: 1, px }) }); assert.deepEqual(r.mesh.faces.map(f => f.color), ['#fc0000', '#00fc00']); assert.equal(r.notes.length, 0);
  assert.match((await parseGltf(bytes, { file: n => beside[n] })).notes[0], /could not be read/); await assert.rejects(parseGltf(bytes), /needs the file model\.bin/);
});
test('a model with bones is in the pose of the file', async () => {
  const g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.position.count; g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
  const bone = new THREE.Bone(), m = new THREE.SkinnedMesh(g, mat('#808080')); m.add(bone); m.bind(new THREE.Skeleton([bone])); bone.scale.set(1, 3, 1); const s = new THREE.Scene(); s.add(m); s.updateMatrixWorld(true); const { mesh } = await parseGltf(await write(s)); assert.deepEqual(span(mesh)[1], [-0.5, 0.5]); assert.ok(Math.abs(span(mesh)[0][1] - 1 / 6) < 0.01);
});
test('what cannot be read is said', async () => {
  await assert.rejects(parseGltf(new Uint8Array([1, 2, 3])), /not a glTF/); const say = async g => parseGltf(new TextEncoder().encode(JSON.stringify(g)));
  await assert.rejects(say({ asset: { version: '1.0' } }), /2\.0/); await assert.rejects(say({ asset: { version: '2.0' }, extensionsRequired: ['KHR_draco_mesh_compression'] }), /compressed/); await assert.rejects(say({ asset: { version: '2.0' } }), /no faces/); assert.ok(PRIMITIVES.cube);
});
