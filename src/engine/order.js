// Drawing order. Sorting faces by the distance of their centre goes wrong when a long face passes in front of or
// behind another. So the export builds a tree of planes that keep the static objects apart (a BSP tree): from any
// position the side of the camera comes first, which gives the exact order with one test per plane.
// Parts of a face buried inside another object are cut away first, or the two could not be kept apart.
import { normal, dot } from './meshes.js';

const EPS = 0.02;
/** The planes of a convex shape [{ n, d }], or null when it is not convex. */
export function hull(verts, faces, slack = 1e-3) {
  const pts = [...new Set(faces.flatMap(f => f.v))].map(i => verts[i]), planes = [], seen = new Set();
  for (const f of faces) {
    const n = normal(verts, f.v), d = dot(n, verts[f.v[0]]), key = [...n, d].map(v => Math.round(v * 200) || 0).join(); if (seen.has(key)) continue; seen.add(key);
    if (pts.some(p => dot(n, p) > d + slack)) return null;
    planes.push({ n, d });
  }
  return planes;
}
export const clip = (poly, n, d) => { // keeps n·p > d
  const out = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = dot(n, p) - d, b = dot(n, q) - d; if (a > 0) out.push(p); if (a > 0 !== b > 0) out.push(p.map((v, k) => v + (q[k] - v) * a / (a - b))); });
  return out;
};
export const area = p => { let s = [0, 0, 0]; for (let i = 1; i + 1 < p.length; i++) { const a = p[i].map((v, k) => v - p[0][k]), b = p[i + 1].map((v, k) => v - p[0][k]); s = [s[0] + a[1] * b[2] - a[2] * b[1], s[1] + a[2] * b[0] - a[0] * b[2], s[2] + a[0] * b[1] - a[1] * b[0]]; } return Math.hypot(...s) / 2; };

/** Remove what lies inside other solid objects. Only when the rest is still one face: extra faces would cost more. */
export function bury(items) {
  const solids = items.filter(s => s.closed && s.verts.length && !s.o.doubleSided && s.o.visible !== false).map(s => ({ s, planes: hull(s.verts, s.world), box: bounds(s.verts) })).filter(s => s.planes);
  for (const it of items) {
    const box = bounds(it.verts); let changed = false;
    for (const { s, planes, box: b } of solids) {
      if (s === it || [0, 1, 2].some(k => b.lo[k] > box.hi[k] || b.hi[k] < box.lo[k])) continue;
      it.faces = it.faces.flatMap(f => {
        let rest = f.v.map(i => it.verts[i]); const whole = area(rest), out = [];
        for (const { n, d } of planes) { const o = clip(rest, n, d - EPS); if (o.length > 2 && area(o) > whole * 1e-4 && !o.every(p => planes.every(q => dot(q.n, p) < q.d + 1e-3))) out.push(o); rest = clip(rest, n.map(v => -v), EPS - d); if (rest.length < 3) return [f]; }
        if (area(rest) < whole * 1e-3 || out.length > 1 || out[0]?.length > 4) return [f];
        if (!changed) { changed = true; it.verts = it.verts.slice(); }
        if (!out.length) return [];
        return [{ ...f, v: out[0].map(p => { const at = it.verts.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-5); return at < 0 ? it.verts.push(p) - 1 : at; }) }];
      });
    }
  }
}
/**
 * What a floor of the background with nothing under it (a sea) hides: the part of the others that is below it is not made.
 */
export function sink(items, moving = []) {
  const low = o => (o.layer ?? 1) === 0;
  for (const s of items) {
    if (!low(s.o) || s.o.doubleSided || s.o.visible === false || s.world.length !== 1) continue; const n = normal(s.verts, s.world[0].v); if (n[1] < 0.999) continue;
    const b = bounds(s.verts), y = b.lo[1], on = v => v[0] > b.lo[0] - EPS && v[0] < b.hi[0] + EPS && v[2] > b.lo[2] - EPS && v[2] < b.hi[2] + EPS, rest = items.filter(i => i !== s && i.verts.length);
    // it has to be all the box, and nobody lives under it: nothing to walk on, and nothing that moves
    if (Math.abs(area(s.world[0].v.map(i => s.verts[i])) - (b.hi[0] - b.lo[0]) * (b.hi[2] - b.lo[2])) > 0.01 || rest.some(i => i.o.solid && i.verts.every(v => v[1] < y - EPS)) || moving.some(i => i.pos[1] < y - 0.5)) continue;
    for (const it of rest) {
      if (bounds(it.verts).lo[1] > y - EPS || !it.verts.every(on)) continue; it.verts = it.verts.slice();
      it.faces = it.faces.flatMap(f => { const p = f.v.map(i => it.verts[i]); if (p.every(v => v[1] >= y - EPS)) return [f]; const q = clip(p, [0, 1, 0], y - EPS); if (q.length < 3) return []; const v = q.map(v => it.verts.push(v) - 1); return v.length > 4 ? [{ ...f, v: v.slice(0, 4) }, { ...f, v: [v[0], ...v.slice(3)] }] : [{ ...f, v }]; });
    }
  }
}
/**
 * A floor of the background is painted before everything, so it can never hide what is beyond its edge and lower: the posts of a jetty, who falls.
 * If it is a convex solid that nothing goes deep into, it can be put in order with the others. Returns those.
 * They go together: what stays painted first has to be under all of them, as a sea is; or else none of them is moved.
 */
export function raised(items) {
  const low = items.filter(s => (s.o.layer ?? 1) === 0 && s.o.visible !== false && s.verts.length && s.faces.length), out = new Set(), flat = s => s.world.length === 1 && normal(s.verts, s.world[0].v)[1] > 0.999;
  const used = s => bounds(s.faces.flatMap(f => f.v.map(i => s.verts[i]))), can = s => {
    if (!s.closed && !flat(s) || s.o.doubleSided) return false; const planes = hull(s.verts, s.world); if (!planes) return false; const b = bounds(s.world.flatMap(f => f.v.map(i => s.verts[i])));
    return !items.some(it => { if (it === s || !it.verts.length || !it.faces.length || (low.includes(it) && flat(it) && used(s).lo[1] > used(it).lo[1] - EPS * 2)) return false; const c = bounds(it.verts); if ([0, 1, 2].some(k => c.lo[k] > b.hi[k] - MOST || c.hi[k] < b.lo[k] + MOST)) return false; return it.faces.some(f => { let p = f.v.map(i => it.verts[i]); for (const { n, d } of planes) { p = clip(p, n.map(v => -v), MOST - d); if (p.length < 3) return false; } return area(p) > 1e-6; }); });
  };
  for (const s of low) if (!flat(s) && can(s)) out.add(s);
  for (let again = out.size > 0; again;) {
    again = false;
    for (const r of low) if (!out.has(r) && [...out].some(s => !flat(r) || used(s).lo[1] < used(r).lo[1] - EPS * 2)) { if (!flat(r) || !can(r)) return new Set(); out.add(r); again = true; }
  }
  return new Set([...out].map(s => s.o));
}
/** The sides that leave room for something in the box around the object: a thin trunk has none that matter. */
const roomy = r => (r.sides || []).filter(({ n, d }) => n.reduce((s, v, k) => s + Math.max(v * r.lo[k], v * r.hi[k]), 0) - d > 0.35);
const bounds = vs => ({ lo: [0, 1, 2].map(k => vs.reduce((m, v) => Math.min(m, v[k]), 1e9)), hi: [0, 1, 2].map(k => vs.reduce((m, v) => Math.max(m, v[k]), -1e9)) });


/** The outermost points, which are enough to tell on which side of a plane an object is. */
function extremes(pts) {
  if (pts.length < 20) return pts; const out = new Set();
  for (let y = 0; y < 18; y++) for (const h of [-1, -0.8, -0.4, 0, 0.4, 0.8, 1]) { const a = y * Math.PI / 9, w = [Math.sin(a) * Math.sqrt(1 - h * h), h, Math.cos(a) * Math.sqrt(1 - h * h)]; let b = null, m = -1e9; for (const p of pts) { const d = dot(p, w); if (d > m) { m = d; b = p; } } out.add(b); }
  return [...out];
}
/** Is there a side of one of the two that keeps them apart, or nearly? */
const split = (a, b) => [0, 1, 2].some(k => a.lo[k] > b.hi[k] - MOST || b.lo[k] > a.hi[k] - MOST) || [[a, b], [b, a]].some(([p, q]) => p.sides.some(({ n, d }) => q.few.every(v => dot(n, v) > d - MOST)));
/** Small things apart from each other, or one right on top of the other like leaves on a trunk. */
const scattered = list => list.every(a => a.r < 3) && list.every((a, i) => list.every((b, j) => j <= i || Math.hypot(...a.c.map((v, k) => v - b.c[k])) > 0.6 * (a.r + b.r) || !split(a, b) || Math.hypot(a.c[0] - b.c[0], a.c[2] - b.c[2]) < 0.1 * (a.r + b.r)));
const TOUCH = 0.05, T = 0.06, MOST = 0.35; // how much objects may enter each other: freely, and at most
/**
 * @param records [{ id, layer, verts, faces }] static objects in world space
 * @returns lists for the game. Entry n of the tree is a plane (tA: entry on its positive side, tB: on the other) or, when
 * tA is 0, a place with objects tIds[tFrom + 1 ...]. tKind 0: they never cover each other; 1: sort their faces by distance; 2: compare them in pairs.
 */
export function tree(records, layers) {
  const t = { root: [], tX: [], tY: [], tZ: [], tD: [], tA: [], tB: [], tFrom: [], tCount: [], tKind: [], tAx: [], tUp: [], tLow: [], tR: [], tIds: [] }; for (const k of ['X', 'Y', 'Z']) t['tLo' + k] = [], t['tHi' + k] = [];
  const all = records.map(r => { const pts = [...new Set(r.faces.flatMap(f => f.v))].map(i => r.verts[i]); return { ...r, pts, ...bounds(pts), planes: hull(r.verts, r.faces, 0.01), few: extremes(pts) }; }).map(r => { const c = r.lo.map((v, k) => (v + r.hi[k]) / 2); return { ...r, c, sides: roomy(r), r: Math.max(...r.few.map(p => Math.hypot(...p.map((v, k) => v - c[k])))) }; });
  const add = () => { for (const k in t) if (k !== 'root' && k !== 'tIds') t[k].push(0); return t.tA.length; };
  const place = (n, list, kind) => {
    const i = n - 1, b = bounds(list.flatMap(r => [r.lo, r.hi])); t.tFrom[i] = t.tIds.length; t.tCount[i] = list.length; t.tKind[i] = kind; t.tIds.push(...list.map(r => r.id));
    if (list.length) ['X', 'Y', 'Z'].forEach((a, k) => { t['tLo' + a][i] = b.lo[k]; t['tHi' + a][i] = b.hi[k]; });
  };
  const build = list => {
    const n = add(), i = n - 1; 
    if (list.length < 2) { place(n, list, list.length && (!list[0].planes || list[0].sprite) ? 1 : 0); return n; }
    // pieces of one convex object can stay together
    if (!list.some(r => r.sides?.length) && list.every(r => r.planes) && list.every(r => r.planes.every(({ n, d }) => list.every(q => q === r || q.pts.every(p => dot(n, p) < d + 1e-3))))) { place(n, list, 0); return n; }
    // small objects, nearly all apart from each other (a forest), come out right by distance, and that is cheaper than a plane for each
    if (list.length >= 8 && list.length <= 80 && scattered(list)) { place(n, list, 1); return n; }
    // the plane that splits the list most evenly; objects may stick out a little on the other side of it, which costs points
    // better not through the picture of a sprite, which is wider than its place here
    let best = null; const flat = list.filter(r => r.sprite), test = (n, d) => {
      let a = 0, out = 0; const side = [];
      for (const r of list) { let lo = 1e9, hi = -1e9; for (const p of r.few) { const z = dot(n, p) - d; if (z < lo) lo = z; if (z > hi) hi = z; } const up = lo + hi > 0, over = up ? -lo : hi; if (over > MOST) return; if (over > out) out = over; side.push(up); if (up) a++; }
      if (!a || a === list.length) return; const cost = Math.max(a, list.length - a) / list.length + (out > T ? 1 + out * 4 : 0) + (n[1] < 0.9 && flat.some(r => Math.abs(dot(n, r.c) - d) < r.wide) ? 0.6 : 0); if (!best || cost < best.cost) best = { n, d, cost, side, out };
    };
    // between two sprites the plane goes half way: who walks close to one of them has to be on its side, and there the distance decides
    if (flat.length) for (const k of [0, 2]) { const e = [0, 0, 0], by = [...list].sort((a, b) => a.c[k] - b.c[k]); e[k] = 1; by.forEach((r, j) => { if (j && r.lo[k] > by[j - 1].hi[k]) test(e, (r.lo[k] + by[j - 1].hi[k]) / 2); }); }
    for (let k = 0; k < 3; k++) { const e = [0, 0, 0]; e[k] = 1; const at = [...new Set(list.flatMap(r => [r.lo[k], r.hi[k]]).map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b); for (let j = 0; j < at.length; j++) { test(e, at[j]); if (j && at[j] - at[j - 1] < 2 * MOST) test(e, (at[j] + at[j - 1]) / 2); } }
    if (!best || best.cost > 1) for (const r of list) if (r.planes && r.planes.length < 13) for (const { n, d } of r.planes) test(n, d);
    const pairs = most => list.length <= most && list.every((a, i) => list.every((b, j) => j <= i || split(a, b)));
    if (!best) { place(n, list, pairs(24) ? 2 : 1); return n; }
    if (best.cost > 1 && best.out > T && pairs(14)) { place(n, list, 2); return n; } // rather than a plane that some of them go through
    let near = list.filter((_, j) => best.side[j]), far = list.filter((_, j) => !best.side[j]);
    // big groups get a sphere around them (kept in tLo), so the game can skip those out of view all at once
    if (list.length >= 6) { const b = bounds(list.flatMap(r => [r.lo, r.hi])), c = b.lo.map((v, k) => (v + b.hi[k]) / 2); t.tR[i] = Math.max(...list.flatMap(r => r.few.map(p => Math.hypot(...p.map((v, k) => v - c[k]))))); ['X', 'Y', 'Z'].forEach((a, k) => { t['tLo' + a][i] = c[k]; }); }
    // a plane across an axis: the game can tell with one number, and see if a movable object goes through it. Always with the positive side first
    const ax = best.n.findIndex(v => Math.abs(v) > 0.99999); if (ax >= 0) { t.tAx[i] = ax + 1; if (best.n[ax] < 0) { best.n = best.n.map(v => -v || 0); best.d = -best.d; near = [far, far = near][0]; } }
    // where one side really ends: things may stick out a little beyond the plane
    if (ax < 0) t.tAx[i] = 4;
    t.tUp[i] = Math.max(best.d, ...far.flatMap(r => r.few.map(p => dot(best.n, p)))) - TOUCH; t.tLow[i] = Math.min(best.d, ...near.flatMap(r => r.few.map(p => dot(best.n, p)))) + TOUCH;
    [t.tX[i], t.tY[i], t.tZ[i], t.tD[i]] = [...best.n, best.d]; const a = build(near), b = build(far); t.tA[i] = a; t.tB[i] = b; return n;
  };
  for (let l = 0; l < layers; l++) t.root.push(build(all.filter(r => r.layer === l)));
  return t;
}
