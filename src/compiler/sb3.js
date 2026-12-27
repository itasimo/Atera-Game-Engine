// Packs compiled programs and assets into a vanilla Scratch 3 project (.sb3).
import { zipSync, strToU8 } from 'fflate';
import { BlockWriter } from './ir.js';

export function md5(bytes) {
  const K = md5.K ||= Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const len = bytes.length, total = ((len + 8 >> 6) + 1) * 64;
  const buf = new Uint8Array(total); buf.set(bytes); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, len * 8, true); dv.setUint32(total - 4, Math.floor(len / 2 ** 29), true);
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  for (let o = 0; o < total; o += 64) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4; let f, g;
      if (r === 0) { f = b & c | ~b & d; g = i; } else if (r === 1) { f = d & b | ~d & c; g = (5 * i + 1) & 15; } else if (r === 2) { f = b ^ c ^ d; g = (3 * i + 5) & 15; } else { f = c ^ (b | ~d); g = 7 * i & 15; }
      f = f + a + K[i] + dv.getInt32(o + g * 4, true) | 0;
      a = d; d = c; c = b;
      const s = S[r * 4 + (i & 3)];
      b = b + (f << s | f >>> 32 - s) | 0;
    }
    a0 = a0 + a | 0; b0 = b0 + b | 0; c0 = c0 + c | 0; d0 = d0 + d | 0;
  }
  return [a0, b0, c0, d0].map(v => [0, 8, 16, 24].map(s => (v >>> s & 255).toString(16).padStart(2, '0')).join('')).join('');
}

export const svgAsset = (name, svg, cx = 0, cy = 0) => ({ name, data: strToU8(svg), format: 'svg', cx, cy });
const MAX_LIST = 200000;

/**
 * @param program { vars: Map, lists: Map, procs: [{proc, body}], scripts: [{op, fields, body}] }
 * @param assets { costumes: [{name,data,format,cx,cy}], sounds: [{name,data,format,rate,samples}], backdrop }
 */
export function buildProject(program, assets, meta = {}) {
  const files = {};
  const store = a => { const id = md5(a.data); files[`${id}.${a.format}`] = a.data; return id; };
  const varIds = new Map(), listIds = new Map();
  const idOf = (m, p) => name => { if (!m.has(name)) m.set(name, p + m.size.toString(36)); return m.get(name); };
  const vid = idOf(varIds, 'v'), lid = idOf(listIds, 'l');

  const w = new BlockWriter(vid, lid);
  for (const s of program.scripts) w.hat(s.op, s.fields || {}, s.body);
  for (const p of program.procs) w.define(p.proc, p.body);

  const variables = {}, lists = {};
  for (const [n, id] of varIds) variables[id] = [n, program.vars.get(n) ?? 0];
  for (const [n, id] of listIds) {
    const v = program.lists.get(n) || [];
    if (v.length > MAX_LIST) throw new Error(`The list "${n}" has ${v.length} items: Scratch allows at most ${MAX_LIST}. Use simpler meshes.`);
    lists[id] = [n, v];
  }
  const costume = c => { const id = store(c); return { assetId: id, name: c.name, md5ext: `${id}.${c.format}`, dataFormat: c.format, rotationCenterX: c.cx, rotationCenterY: c.cy, ...(c.format === 'svg' ? {} : { bitmapResolution: c.res || 1 }) }; };
  const sound = s => { const id = store(s); return { assetId: id, name: s.name, dataFormat: s.format, format: '', rate: s.rate || 44100, sampleCount: s.samples || 0, md5ext: `${id}.${s.format}` }; };
  const target = (o) => ({ variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: [], sounds: [], volume: 100, ...o });

  const comment = meta.comment ? { c1: { blockId: null, x: -520, y: 0, width: 420, height: 260, minimized: false, text: meta.comment } } : {};
  const json = {
    targets: [
      target({ isStage: true, name: 'Stage', layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: 'off', textToSpeechLanguage: null, costumes: [costume(assets.backdrop)] }),
      target({ isStage: false, name: meta.spriteName || 'Atera', layerOrder: 1, visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around', variables, lists, blocks: w.blocks, comments: comment, costumes: assets.costumes.map(costume), sounds: (assets.sounds || []).map(sound) })
    ],
    monitors: [],
    extensions: ['pen'],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: 'Atera Game Engine' }
  };
  return { json, files, blockCount: Object.keys(w.blocks).length };
}

export function packSb3(project) {
  const json = strToU8(JSON.stringify(project.json));
  // scratch.mit.edu refuses to save projects above these sizes
  if (json.length > 5 * 1024 * 1024) throw new Error(`The project is ${(json.length / 1048576).toFixed(1)} MB: Scratch accepts at most 5 MB of blocks and data. Use simpler meshes or fewer scripted objects.`);
  for (const f in project.files) if (project.files[f].length > 10 * 1024 * 1024) throw new Error('A sound is larger than 10 MB, the most Scratch accepts.');
  const entries = { 'project.json': json };
  for (const f in project.files) entries[f] = project.files[f];
  return zipSync(entries, { level: 6 });
}
