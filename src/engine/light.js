// Lighting that is computed while exporting, so it costs nothing while the game runs.
//   - static faces get their final color here: sun, sky, lamps and the shadows of static objects
//   - faces are split where light changes, spending a fixed budget where it is most visible
//   - movable objects read a grid of light probes: a direction and a brightness for each cell of the level
import { normal, dot, edgePoints, cutAt } from './meshes.js';
import { Bvh } from './bvh.js';
import { hull, clip, area as areaOf } from './order.js';

const D = Math.PI / 180, EPS = 2e-3;
const clamp = v => Math.max(0, Math.min(1, v));
// evenly spread directions on a sphere (golden spiral)
const DIRS = Array.from({ length: 24 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 24, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; });
const UP = DIRS.filter(d => d[1] > 0);

/** Is every edge shared by two faces? Then the mesh has an inside. */
export function isClosed(mesh) {
  const e = new Set(); for (const f of mesh.faces) f.v.forEach((a, k) => e.add(a + '_' + f.v[(k + 1) % f.v.length]));
  for (const k of e) { const [a, b] = k.split('_'); if (!e.has(b + '_' + a)) return false; }
  return e.size > 0;
}

export class Lighting {
  /** @param lights [{type, pos, dir, color:[r,g,b] 0..1, intensity, range, angle, shadows}] */
  constructor({ sun, sunColor, ambient, indoor, shadows, lights }) {
    Object.assign(this, { sun, sunColor, ambient, indoor, shadows, lights }); this.solids = [];
  }
  /** Add a static object that blocks light (world-space mesh). */
  occluder(verts, faces, closed) {
    const lo = [0, 1, 2].map(k => Math.min(...verts.map(v => v[k])) - 1e-6), hi = [0, 1, 2].map(k => Math.max(...verts.map(v => v[k])) + 1e-6);
    const t = [];
    for (const f of faces) for (let i = 1; i + 1 < f.v.length; i++) { const a = verts[f.v[0]], b = verts[f.v[i]], c = verts[f.v[i + 1]]; t.push(...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]); }
    if (t.length) this.solids.push({ lo, hi, t: Float64Array.from(t), closed, verts, faces });
  }
  /** Number of surfaces of `s` crossed by the ray before `max`; stops at the first one unless `count`. */
  cross(s, p, d, max, count) {
    let a = 0, b = max;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-12) { if (p[k] < s.lo[k] || p[k] > s.hi[k]) return 0; continue; }
      let t0 = (s.lo[k] - p[k]) / d[k], t1 = (s.hi[k] - p[k]) / d[k]; if (t0 > t1) [t0, t1] = [t1, t0];
      if (t0 > a) a = t0; if (t1 < b) b = t1; if (a > b) return 0;
    }
    const T = s.t; let n = 0;
    for (let i = 0; i < T.length; i += 9) {
      const e1x = T[i + 3], e1y = T[i + 4], e1z = T[i + 5], e2x = T[i + 6], e2y = T[i + 7], e2z = T[i + 8];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) continue;
      const sx = p[0] - T[i], sy = p[1] - T[i + 1], sz = p[2] - T[i + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 1e-6 && t < max) { n++; if (!count) return 1; }
    }
    return n;
  }
  blocked(p, d, max = 1e6) {
    this.bvh ||= new Bvh(this.solids.flatMap(({ t }) => Array.from({ length: t.length / 9 }, (_, i) => { const a = [...t.subarray(i * 9, i * 9 + 3)], q = k => a.map((v, j) => v + t[i * 9 + k + j]); return [a, q(3), q(6)]; })));
    return this.bvh.hit(p, d, max);
  }
  /** Buried in a closed object: nobody can see this point. */
  inside(p) { for (const s of this.solids) if (s.closed && p[0] > s.lo[0] && p[0] < s.hi[0] && p[1] > s.lo[1] && p[1] < s.hi[1] && p[2] > s.lo[2] && p[2] < s.hi[2] && this.cross(s, p, [0.5377, 0.7071, 0.4594], 1e6, true) % 2) return true; return false; }
  /** What closed objects leave in view of a flat piece: a list of pieces. Points can all miss a thin strip, this cannot. */
  open(poly) {
    let left = [poly]; const thin = p => areaOf(p) < 0.02 * Math.max(...p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }));
    for (const s of this.solids) {
      if (!s.closed || [0, 1, 2].some(k => poly.every(p => p[k] < s.lo[k]) || poly.every(p => p[k] > s.hi[k]))) continue; if (s.planes === undefined) s.planes = hull(s.verts, s.faces);
      left = left.flatMap(p => {
        if (!s.planes) return [p]; const out = []; let rest = p;
        for (const { n, d } of s.planes) { const o = clip(rest, n, d); if (o.length > 2 && !thin(o)) out.push(o); rest = clip(rest, n.map(v => -v), -d); if (rest.length < 3) return [p]; } return out;
      }); if (!left.length) return left;
    }
    // in one that is not convex, only points can say it
    const mid = p => [0, 1, 2].map(k => p.reduce((a, v) => a + v[k], 0) / p.length); return left.filter(p => { const m = mid(p); return !this.inside(m) || p.some(v => !this.inside(v.map((x, k) => x + (m[k] - x) * 0.02))); });
  }
  sky(p, n) {
    if (!this.shadows) return 1; let open = 0, all = 0;
    for (const q of DIRS) {
      // rays that would hit the ground are mirrored upwards: sunlit ground lights walls too
      let d = q, c = dot(q, n); if (q[1] < 0) { const m = [q[0], -q[1], q[2]], k = dot(m, n); if (k > 0.05) { d = m; c = k; } }
      if (c < 0.05) continue; all += c; if (!this.blocked(p, d)) open += c;
    }
    return all ? open / all : 1;
  }
  skyAround(p) { if (!this.shadows) return 1; return UP.filter(d => !this.blocked(p, d)).length / UP.length; }
  sunVisible(p) { return !this.shadows || !this.blocked(p, this.sun); }
  /** Lamps that reach p, with their strength and direction. */
  lamps(p) {
    const out = [];
    for (const l of this.lights) {
      const v = l.pos.map((c, k) => c - p[k]), r = Math.hypot(...v); if (r >= l.range) continue;
      const d = v.map(c => c / (r || 1)); let a = l.intensity * (1 - (r / l.range) ** 2) ** 2;
      if (l.type === 'spot') { const c = -dot(d, l.dir), out_ = Math.cos(l.angle * D / 2), in_ = Math.cos(l.angle * D / 2 * 0.75); a *= clamp((c - out_) / (in_ - out_ || 1e-6)) ** 1.5; }
      if (a > 0.004 && !(l.shadows && this.blocked(p, d, r - 0.02))) out.push({ d, a, color: l.color });
    }
    return out;
  }
  /** Light arriving on a surface: factors for red, green and blue. */
  combine(n, sky, sunny, lamps) {
    const am = this.ambient, t = clamp((dot(n, this.sun) + 1) / 2) ** 1.4, wrap = Math.min(t, 0.38);
    const base = am * (this.indoor + (1 - this.indoor) * sky), s = (1 - am) * (wrap * sky + (sunny ? t - wrap : 0));
    const c = this.sunColor.map(k => base + s * k);
    for (const l of lamps) { const k = l.a * Math.max(0, dot(n, l.d)); for (let i = 0; i < 3; i++) c[i] += k * l.color[i]; }
    return c;
  }
  /** Light a quad or triangle; returns { rgb: average factor, dev: how uneven it is }, or null if fully buried. */
  face(verts, v) {
    const q = v.map(i => verts[i]), n = normal(verts, v), P = q.length === 4 ? q : [q[0], q[1], q[2], q[2]];
    const L = Math.max(...q.map((a, i) => { const b = q[(i + 1) % q.length]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }));
    const N = Math.max(2, Math.min(12, Math.ceil(L / 0.7)), Math.min(20, Math.ceil(L / 2))), at = (u, w) => [0, 1, 2].map(k => (P[0][k] * (1 - u) + P[1][k] * u) * (1 - w) + (P[3][k] * (1 - u) + P[2][k] * u) * w + n[k] * EPS);
    const M = Math.max(1, Math.ceil(N / 3)), sky = []; for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) { const p = at((i + 0.5) / M, (j + 0.5) / M); sky.push(this.inside(p) ? null : this.sky(p, n)); }
    const known = sky.filter(s => s !== null), mean = known.length ? known.reduce((a, b) => a + b) / known.length : 1;
    const got = []; const lit = dot(n, this.sun) > 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const p = at((i + 0.5) / N, (j + 0.5) / N); if (this.solids.length && this.inside(p)) continue;
      got.push(this.combine(n, sky[Math.floor(i / N * M) * M + Math.floor(j / N * M)] ?? mean, lit && this.sunVisible(p), this.lamps(p)));
    }
    if (!got.length) {
      for (const p of this.open(q.map(v => v.map((c, k) => c + n[k] * EPS)))) { const m = [0, 1, 2].map(k => p.reduce((a, v) => a + v[k], 0) / p.length); got.push(this.combine(n, this.sky(m, n), lit && this.sunVisible(m), this.lamps(m))); }
      if (!got.length) return null;
    }
    const rgb = [0, 1, 2].map(k => got.reduce((a, c) => a + c[k], 0) / got.length);
    const lum = c => Math.min(1.1, (c[0] + c[1] + c[2]) / 3), m = got.reduce((a, c) => a + lum(c), 0) / got.length;
    const dev = Math.sqrt(got.reduce((a, c) => a + (lum(c) - m) ** 2, 0) / got.length);
    // a lamp over a big floor lights a small part of it, which the average hides: what counts is also how far the brightest place is from it
    let peak = 0; if (L > 2 && this.lights.length) {
      for (const c of got) peak = Math.max(peak, Math.abs(lum(c) - m));
      for (const l of this.lights) { const h = dot(n, l.pos) - dot(n, q[0]), p = l.pos.map((c, k) => c - n[k] * (h - EPS)); if (h > 0 && h < l.range && q.every((a, i) => { const b = q[(i + 1) % q.length], e = b.map((c, k) => c - a[k]), w = p.map((c, k) => c - a[k]); return dot(n, [e[1] * w[2] - e[2] * w[1], e[2] * w[0] - e[0] * w[2], e[0] * w[1] - e[1] * w[0]]) >= 0; }) && !this.inside(p)) peak = Math.max(peak, Math.abs(lum(this.combine(n, mean, lit && this.sunVisible(p), this.lamps(p))) - m)); }
    }
    // partly buried: worth splitting, because the buried part does not have to be drawn at all
    return { rgb, dev: got.length < N * N * 0.9 ? Math.max(dev, 0.12) : dev, peak, size: L };
  }
  /** Six brightness values (±x, ±y, ±z) for a movable object standing at p. */
  probe(p) {
    const sky = this.skyAround(p), sunny = this.sunVisible(p), lamps = this.lamps(p);
    return [0, 1, 2].flatMap(k => [1, -1].map(s => { const n = [0, 0, 0]; n[k] = s; const c = this.combine(n, sky, sunny, lamps); return (c[0] + c[1] + c[2]) / 3; }));
  }
}

const area = (V, v) => { let s = 0; for (let i = 1; i + 1 < v.length; i++) { const a = V[v[0]], b = V[v[i]], c = V[v[i + 1]], x = [0, 1, 2].map(k => b[k] - a[k]), y = [0, 1, 2].map(k => c[k] - a[k]); s += Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) / 2; } return s; };

/**
 * Light all static faces and split the ones where light varies most.
 * @param items [{ verts, faces, tile }] world-space meshes; verts may grow. tile: size of the texture, if there is one: its lines are drawn again
 * in every piece and hide small steps of light, so those faces are split less, and between one tile and the next. @returns for each item, a tree per face: { v, f, rgb, size, kids }
 */
export function lightTrees(light, items, budget) {
  const heap = [], score = n => n.dev < (n.tile ? 0.1 : 0.05) && !(n.peak > 0.2) || n.size < Math.max(0.6, n.tile * 1.3) ? 0 : n.dev * Math.sqrt(area(n.V, n.v)) * Math.sqrt(n.size);
  const node = (V, f, mids, tile) => {
    const r = f.glow ? { rgb: [1, 1, 1], dev: 0, size: 0 } : light.face(V, f.v) || { rgb: [light.ambient, light.ambient, light.ambient], dev: 0, size: 0, buried: true };
    const n = { V, f, v: f.v, mids, tile, kids: null, ...r }; n.score = score(n); if (n.score) heap.push(n); return n;
  };
  const trees = items.map(({ verts, faces, tile = 0 }) => { const mids = new Map(); return faces.map(f => node(verts, f, mids, tile)); });
  while (budget > 0 && heap.length) {
    let b = 0; for (let i = 1; i < heap.length; i++) if (heap[i].score > heap[b].score) b = i;
    const n = heap[b]; heap[b] = heap[heap.length - 1]; heap.pop(); budget--;
    const { V, v, mids } = n, len = (a, c) => Math.hypot(...V[a].map((x, k) => x - V[c][k]));
    const at = edgePoints(V, mids);
    let two;
    if (v.length === 4) { const s = len(v[0], v[1]) + len(v[2], v[3]) >= len(v[1], v[2]) + len(v[3], v[0]) ? v : [v[1], v[2], v[3], v[0]], t = cutAt(len(s[0], s[1]), n.tile), m = at(s[0], s[1], t), o = at(s[2], s[3], 1 - t); two = [[s[0], m, o, s[3]], [m, s[1], s[2], o]]; }
    else { const e = v.map((a, k) => len(a, v[(k + 1) % 3])), k = e.indexOf(Math.max(...e)), a = v[k], c = v[(k + 1) % 3], d = v[(k + 2) % 3], m = at(a, c); two = [[a, m, d], [m, c, d]]; }
    n.kids = two.map(w => node(V, { ...n.f, v: w }, mids, n.tile));
  }
  // a split that made no visible difference is undone
  // (light above 1 still shows on a dark color: `cap` is where each channel of this one is full)
  const near = (a, b, most, cap) => a.every((x, k) => Math.abs(Math.min(cap[k], x) - Math.min(cap[k], b[k])) < most), WHITE = [1, 1, 1];
  const tidy = n => { if (!n.kids) return; n.kids.forEach(tidy); const [a, b] = n.kids; if (a.kids || b.kids || !a.buried !== !b.buried) return; if (a.buried) { n.kids = null; n.buried = true; } else if (near(a.rgb, b.rgb, n.tile ? 0.1 : 0.04, n.f.cap || WHITE)) n.kids = null; };
  trees.forEach(t => t.forEach(tidy)); return trees;
}
/** Faces to draw, at a level of detail; faces nobody can see are left out. */
export const leaves = (n, min, out = []) => { if (!n.kids || n.size <= min) { if (!n.buried) out.push(n); } else n.kids.forEach(k => leaves(k, min, out)); return out; };
