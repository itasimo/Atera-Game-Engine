// Pixel textures on the faces of 3D objects. The pen cannot copy a picture on a tilted face, so a texture becomes a
// few straight strokes over the main color of the face: a line stays a line in perspective, and only its two ends
// have to be projected. The strokes of a tile are made once here, cut at the borders of the face, and shared by all
// the tiles that are cut in the same way.
import { TEXELS, textureOf } from '../sector/textures.js';
import { normal, dot, rotation } from './meshes.js';

const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)), hexOf = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const R4 = v => Math.round(v * 1e4) / 1e4, MOST = [44, 14, 5], OWN = [110, 30, 8], ROOM = 110000, cache = new WeakMap(), known = new Map();

/** Rectangles of one color that make up a picture of n × n pixels, without the color `main`: [x0, y0, x1, y1, color]. */
export function rectangles(px, n, main) {
  const done = new Uint8Array(n * n), out = [], same = (x, y, c) => x < n && y < n && px[y * n + x] === c;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = px[y * n + x]; if (done[y * n + x] || c === main) continue; let best = null;
    for (const wide of [true, false]) {
      let w = 1, h = 1; const row = (j, w) => { for (let i = 0; i < w; i++) if (!same(x + i, y + j, c)) return false; return true; }, col = (i, h) => { for (let j = 0; j < h; j++) if (!same(x + i, y + j, c)) return false; return true; };
      if (wide) { while (same(x + w, y, c)) w++; while (row(h, w)) h++; } else { while (same(x, y + h, c)) h++; while (col(w, h)) w++; }
      let fresh = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) fresh += 1 - done[(y + j) * n + x + i]; if (!best || fresh > best.fresh) best = { w, h, fresh };
    }
    for (let j = 0; j < best.h; j++) for (let i = 0; i < best.w; i++) done[(y + j) * n + x + i] = 1; out.push([x, y, x + best.w, y + best.h, c]);
  }
  return out;
}
/** A texture in the color of an object: its colors (the first one fills the faces), and for each frame its rectangles at three sizes, in tiles. */
export function prepare(scene, name, hex) {
  const T = textureOf(scene.assets, name, true); if (!T) return null; const own = T.own; let by = own ? cache.get(own) : known; if (!by) cache.set(own, by = new Map()); const key = name + (own ? own.size : hex); if (by.has(key)) return by.get(key);
  const base = rgb(hex), tint = k => typeof k === 'string' ? k.toLowerCase() : hexOf(base.map(v => v * k)), amount = new Map();
  const frames = T.frames.map(at => Array.from({ length: TEXELS ** 2 }, (_, i) => { const c = tint(at(i % TEXELS, Math.floor(i / TEXELS))); amount.set(c, (amount.get(c) || 0) + 1); return c; }));
  const colors = [...amount].sort((a, b) => b[1] - a[1]).map(c => c[0]), main = colors[0];
  const levels = frames.map(px => {
    const sets = [1, 2, 4].map(f => { // each pixel of a smaller version is what most of the big ones are; lines as thick as half a pixel stay
      const n = TEXELS / f, small = Array.from({ length: n * n }, (_, i) => { const c = new Map(); for (let j = 0; j < f * f; j++) { const k = px[(Math.floor(i / n) * f + Math.floor(j / f)) * TEXELS + (i % n) * f + j % f]; c.set(k, (c.get(k) || 0) + 1); } return [...c].sort((a, b) => b[1] - a[1] || (a[0] === main) - (b[0] === main))[0][0]; });
      return rectangles(small, n, main).map(([a, b, c, d, k]) => [a / n, b / n, c / n, d / n, colors.indexOf(k)]);
    });
    // what can be seen best stays: long pieces, far from the main color. The simpler versions of our own textures only have fewer of the same strokes
    const lum = rgb(main), seen = r => Math.max(r[2] - r[0], r[3] - r[1]) * Math.hypot(...rgb(colors[r[4]]).map((v, k) => v - lum[k])), most = own ? OWN : MOST; return (own ? sets : [sets[0], sets[0].slice(), sets[0].slice()]).map((s, k) => s.sort((a, b) => seen(b) - seen(a)).slice(0, most[k]));
  });
  // how thick its largest pieces are, in pixels of the texture: wide bands can be seen from further away than thin lines
  const thick = levels.flatMap(l => l[2].map(r => Math.min(r[2] - r[0], r[3] - r[1]) * TEXELS)).sort((a, b) => a - b), wide = Math.min(2, Math.max(1, thick[thick.length >> 1] || 1));
  // how thick a line of each color has to look to be worth drawing, in pixels: one that is nearly the main color can hardly be seen
  const least = colors.map(c => Math.round(Math.min(2.5, Math.max(0.4, 40 / (1 + Math.hypot(...rgb(c).map((v, k) => v - rgb(main)[k]))))) * 100) / 100);
  const r = { name, least, size: T.size, fps: T.fps, colors, main, levels, wide }; by.set(key, r); return r;
}

/** Where a texture lies on the faces of an object: verts are in its own axes, in world units. Bricks start at the top left of each side. */
export function mapper(verts) {
  const least = new Map(), min = a => { const k = a.map(v => v.toFixed(3)).join(); if (!least.has(k)) least.set(k, verts.reduce((m, v) => Math.min(m, dot(v, a)), 1e9)); return least.get(k); }, unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  return (corners, n) => {
    const U = Math.abs(n[1]) > 0.9 ? unit([1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]]) : unit([-n[2], 0, n[0]]);
    const V = Math.abs(n[1]) > 0.9 ? unit([n[0] * n[2], n[1] * n[2], n[2] * n[2] - 1]) : unit([n[0] * n[1], n[1] * n[1] - 1, n[2] * n[1]]), u0 = min(U), v0 = min(V);
    return corners.map(p => [dot(p, U) - u0, dot(p, V) - v0]);
  };
}
/** The inverse of the rotation of an object, for the corners of static ones, which are in the world. */
export const unplace = (o, pos) => { const m = rotation(o.rx || 0, o.ry || 0, o.rz || 0); return ([x, y, z]) => { const d = [x - pos[0], y - pos[1], z - pos[2]]; return [0, 1, 2].map(k => m[k] * d[0] + m[k + 3] * d[1] + m[k + 6] * d[2]); }; };

const cut = (poly, a, b, c) => { const out = [], d = p => p[0] * a + p[1] * b + c; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], e = d(p), f = d(q); if (e >= 0) out.push(p); if ((e > 0 && f < 0) || (e < 0 && f > 0)) { const t = e / (e - f); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); return out; };
const area = p => Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0) / 2);

export class Texturer {
  constructor(L) {
    this.L = L; this.shapes = new Map(); this.pals = new Map(); this.faces = 0; this.full = false;
    for (const k of ['xF', 'xC', 'xCN', 'xPal', 'xT', 'xW', 'xK', 'xR', 'xN', 'xFps', 'xA', 'xB', 'xE', 'xG', 'xH', 'xI', 'cU', 'cV', 'cH', 'xRB', 'bU', 'bV', 'bH', 'bC', 'bN', 'hP', 'hU', 'hV', 'kA', 'kB', 'kQ', 'rP', 'rN', 'rW', 'rC', 'rM', 'tPal']) L[k] = [];
  }
  /** Colors of a texture in some light, as places in the ramp. */
  palette(key, make) { if (!this.pals.has(key)) { this.pals.set(key, this.L.tPal.length + 1); this.L.tPal.push(...make()); } return this.pals.get(key); }
  /** @param face number of the face; uv: its corners on the texture, in units, in the order of fa, fb, fc, fd. */
  add(face, uv, tex, scale, pal) {
    const { L } = this, tile = tex.size * scale, a = uv[0], b = uv[1], d = uv.at(-1), s = [b[0] - a[0], b[1] - a[1]], t = [d[0] - a[0], d[1] - a[1]], det = s[0] * t[1] - s[1] * t[0]; if (Math.abs(det) < 1e-6) return 0;
    const lo = [0, 1].map(k => Math.min(...uv.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...uv.map(p => p[k]))); let many = Math.max(1, Math.round(1.6 / tile)); while (((hi[0] - lo[0]) / tile / many + 1) * ((hi[1] - lo[1]) / tile / many + 1) > 300) many++;
    const size = tile * many, first = L.bU.length;
    // two sizes of pieces: the big ones, up to 4 x 4 small ones, are drawn in one go when they are far, and out of view they are skipped in one go
    const K = Math.max(1, Math.min(4, Math.ceil(Math.max(hi[0] - lo[0], hi[1] - lo[1]) / size - 1e-3))), big = size * K, i0 = Math.floor(lo[0] / size + 1e-4), j0 = Math.floor(lo[1] / size + 1e-4);
    const piece = (i, j, m) => { let p = uv.map(q => [q[0] / tile - i * many, q[1] / tile - j * many]); for (const [x, y, c] of [[1, 0, 0], [-1, 0, m], [0, 1, 0], [0, -1, m]]) p = cut(p, x, y, c); return p.length < 3 || area(p) < 2e-3 ? null : p; };
    for (let J = j0; J * size < hi[1] - 1e-3; J += K) for (let I = i0; I * size < hi[0] - 1e-3; I += K) {
      const whole = piece(I, J, many * K); if (!whole) continue; const at = L.cU.length;
      for (let j = J; j < J + K; j++) for (let i = I; i < I + K; i++) { const p = piece(i, j, many); if (p) { L.cU.push(R4((i + 0.5) * size)); L.cV.push(R4((j + 0.5) * size)); L.cH.push(this.shape(tex, tile, many, p)); } }
      const n = L.cU.length - at; if (!n) continue; L.bU.push(R4(I * size + big / 2)); L.bV.push(R4(J * size + big / 2)); L.bC.push(at + 1); L.bN.push(n); L.bH.push(n > 1 ? this.shape(tex, tile, many * K, whole, true) : 0);
    }
    if (L.bU.length === first) return 0;
    // corner a + s * side + t * other side, from a place on the texture
    L.xF.push(face); L.xC.push(first + 1); L.xCN.push(L.bU.length - first); L.xPal.push(pal); L.xT.push(tile / TEXELS); L.xW.push(tex.wide); L.xR.push(size); L.xRB.push(big); L.xN.push(tex.levels.length); L.xFps.push(tex.fps);
    const A = t[1] / det, B = -t[0] / det, C = -s[1] / det, D = s[0] / det; [A, B, -(A * a[0] + B * a[1]), C, D, -(C * a[0] + D * a[1])].forEach((v, k) => L['x' + 'ABEGHI'[k]].push(Math.round(v * 1e6) / 1e6));
    L.xK.push((A * D - B * C) * (tile / TEXELS) ** 2); return ++this.faces;
  }
  /** Strokes of some tiles inside a polygon, from the middle of them; returns where they are listed. far: only the two simpler versions. */
  shape(tex, tile, many, poly, far = false) {
    const { L } = this, mid = many / 2, whole = area(poly) > many * many - 1e-3, key = [tex.name, tex.size, tile.toFixed(4), many, tex.colors.length, far, whole ? 'all' : poly.map(p => p.map(v => v.toFixed(2))).join()].join('|'); if (this.shapes.has(key)) return this.shapes.get(key);
    const at = L.hP.length + 1; this.shapes.set(key, at);
    const lo = [0, 1].map(k => Math.min(...poly.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...poly.map(p => p[k]))), box = area(poly) > (hi[0] - lo[0]) * (hi[1] - lo[1]) - 2e-3;
    const turn = Math.sign(poly.reduce((s, [x, y], i) => { const [u, v] = poly[(i + 1) % poly.length]; return s + x * v - u * y; }, 0)), sides = poly.map((p, i) => { const q = poly[(i + 1) % poly.length], nx = -(q[1] - p[1]) * turn, ny = (q[0] - p[0]) * turn; return [nx, ny, -(nx * p[0] + ny * p[1])]; }).filter(s => Math.hypot(s[0], s[1]) > 1e-6);
    for (const levels of tex.levels) {
      let last = null;
      for (let l = 0; l < 3; l++) {
        const rects = levels[this.full && l < 2 ? 2 : far && !l ? 1 : l], from = L.rP.length + 1; if (last && last.rects === rects) { L.hP.push(last.from); L.hU.push(last.u); L.hV.push(last.v); continue; }
        const list = [[], []], stroke = (dir, p0, p1, q0, q1, c) => { // dir 0: along u
          if (!box) for (const [nx, ny, k] of sides) for (const q of [q0, q1]) { const g = dir ? ny : nx, h = (dir ? nx : ny) * q + k; if (Math.abs(g) < 1e-9) { if (h < -1e-6) return; continue; } const z = -h / g; if (g > 0) p0 = Math.max(p0, z); else p1 = Math.min(p1, z); }
          if (p1 - p0 > (q1 - q0) * 0.3) list[dir].push([p0, p1, (q0 + q1) / 2, q1 - q0, c]);
        };
        // the same line in tiles next to each other is one line
        const joined = new Map(), join = (dir, side, from, to, c) => { const k = [dir, ...side, c].join(), o = joined.get(k); if (!o) joined.set(k, [[from, to]]); else if (Math.abs(o.at(-1)[1] - from) < 1e-6) o.at(-1)[1] = to; else o.push([from, to]); };
        for (const [x0, y0, x1, y1, c] of rects) { const tall = x1 - x0 < y1 - y0; for (let a = 0; a < many; a++) for (let b = 0; b < many; b++) if (tall) join(1, [x0 + a, x1 + a], y0 + b, y1 + b, c); else join(0, [y0 + a, y1 + a], x0 + b, x1 + b, c); }
        for (const [k, spans] of joined) { const [dir_, s0, s1, c] = k.split(',').map(Number); for (const [r0, r1] of spans) {
          const [x0, y0, x1, y1] = dir_ ? [s0, r0, s1, r1] : [r0, s0, r1, s1], a = Math.max(x0, lo[0]), b = Math.min(x1, hi[0]), e = Math.max(y0, lo[1]), f = Math.min(y1, hi[1]); if (b - a < 4e-3 || f - e < 4e-3) continue; const dir = b - a >= f - e ? 0 : 1, [p0, p1, q0, q1] = dir ? [e, f, a, b] : [a, b, e, f];
          const strips = box ? 1 : Math.max(1, Math.ceil((q1 - q0) * 16)); for (let s = 0; s < strips; s++) stroke(dir, p0, p1, q0 + (q1 - q0) * s / strips, q0 + (q1 - q0) * (s + 1) / strips, c);
        } }
        // strokes of the same color and thickness go together, so that the pen is changed once. Their round ends stay inside
        const runs = list.map(d => { let n = 0, was = null; for (const [p0, p1, q, w, c] of d.map(s => { s[3] = R4(s[3]); return s; }).sort((a, b) => a[4] - b[4] || a[3] - b[3])) {
          const k = c + '_' + w; if (k !== was) { was = k; n++; L.rP.push(L.kA.length + 1); L.rN.push(0); L.rW.push(R4(w * tile)); L.rC.push(c); L.rM.push(tex.least[c]); } L.rN[L.rN.length - 1]++; const e = Math.min(w, p1 - p0) * 0.45; L.kA.push(R4((p0 + e - mid) * tile)); L.kB.push(R4((p1 - e - mid) * tile)); L.kQ.push(R4((q - mid) * tile)); } return n; });
        last = { rects, from, u: runs[0], v: runs[1] }; L.hP.push(from); L.hU.push(last.u); L.hV.push(last.v);
      }
    }
    if (L.kA.length > ROOM) this.full = true; return at;
  }
}
export { normal };
