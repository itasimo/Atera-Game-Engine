// Far away, a whole object is one stamp: a picture of it, drawn at export time from several directions.
// One stamp costs about as much as three pen strokes, while an object made of 25 faces needs hundreds.
import { normal, dot } from './meshes.js';
import { svgAsset } from '../compiler/sb3.js';

export const VIEWS = 16, HALF = 52, TILTS = [8, 35, 62]; // directions around the object, and degrees from above
const D = Math.PI / 180;
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v / 6) * 6)).toString(16).padStart(2, '0')).join('');

/** @param faces [{ v, rgb: 0..255 }] around the origin; R: radius. @returns one svg per direction */
export function pictures(verts, faces, R) {
  return TILTS.flatMap(tilt => Array.from({ length: VIEWS }, (_, i) => {
    const TILT = -tilt * D, a = i * 360 / VIEWS * D, sa = Math.sin(a), ca = Math.cos(a), sp = Math.sin(TILT), cp = Math.cos(TILT);
    const r = [ca, 0, -sa], u = [-sa * sp, cp, -ca * sp], f = [sa * cp, sp, ca * cp], S = 50 / R;
    const seen = faces.filter(q => dot(normal(verts, q.v), f) < -0.01).map(q => ({ q, z: q.v.reduce((s, k) => s + dot(verts[k], f), 0) / q.v.length })).sort((x, y) => y.z - x.z);
    const poly = seen.map(({ q }) => { const c = hex(q.rgb); return `<polygon points="${q.v.map(k => `${(HALF + dot(verts[k], r) * S).toFixed(1)},${(HALF - dot(verts[k], u) * S).toFixed(1)}`).join(' ')}" fill="${c}" stroke="${c}" stroke-width=".7"/>`; }).join('');
    return `<svg version="1.1" width="${2 * HALF}" height="${2 * HALF}" viewBox="0 0 ${2 * HALF} ${2 * HALF}" xmlns="http://www.w3.org/2000/svg"><rect width="${2 * HALF}" height="${2 * HALF}" fill="none"/>${poly}</svg>`;
  }));
}

/**
 * Choose which objects get pictures. Similar objects (same mesh, color, proportions, rotation) share them.
 * Pictures are found by number, base + tilt * VIEWS + direction: Scratch would search a name through the whole list and
 * would have to build it first. The names only say what each one is, for whoever opens the project.
 * @param items [{ id, name, key, verts, faces, R, looks }] with vertices relative to the object. looks: for what changes color, its faces in each one: their pictures follow, STEP numbers apart
 */
export const STEP = VIEWS * TILTS.length;
export function impostors(items, limit = 400) {
  const by = new Map(); for (const it of items) { if (!by.has(it.key)) by.set(it.key, []); by.get(it.key).push(it); }
  const costumes = [], known = new Map(), table = [], at = new Map();
  for (const group of [...by.values()].sort((a, b) => b.length * b[0].faces.length - a.length * a[0].faces.length)) {
    if (group.reduce((s, g) => s + g.faces.length, 0) < 12) continue; // too little to gain
    const [a] = group, same = group.filter(g => g.faces.length === a.faces.length);
    // they share one picture, so the baked light is averaged
    const mean = of => of(a).map((f, i) => ({ v: f.v, rgb: [0, 1, 2].map(k => same.reduce((s, g) => s + of(g)[i].rgb[k], 0) / same.length) }));
    const svgs = a.looks ? a.looks.flatMap((_, n) => pictures(a.verts, mean(g => g.looks[n]), a.R)) : pictures(a.verts, mean(g => g.faces), a.R); if (costumes.length + new Set(svgs.filter(s => !known.has(s))).size > limit) continue;
    const base = table.length; svgs.forEach((s, i) => { if (!known.has(s)) { known.set(s, costumes.length + 2); costumes.push(svgAsset(`${a.name} ${i % VIEWS * 360 / VIEWS}° from ${TILTS[Math.floor(i / VIEWS) % TILTS.length]}° above`, s, HALF, HALF)); } table.push(known.get(s)); });
    for (const g of group) at.set(g.id, base);
  }
  return { costumes, table, at };
}

/**
 * Small static objects on top of each other, like a trunk and its leaves, share one picture when they are far.
 * @param T the tree of order.js: only objects in the same place can be together. Its ids are reordered, so that each pack is in a row
 * @param items objects that may become a picture, by id: { name, key, verts, faces, R, pos }, with vertices relative to pos
 * @param join false: only make rows
 * @returns { packs: [{ ids, first: place of the first in tIds, name, key, verts, faces, R, pos }], rows: [{ first, count, pos, R }] }
 *   rows: neighbours that are out of view together, so that one test is enough for all of them
 */
export function packs(T, items, join = true) {
  const out = [], rows = [], sphere = ids => {
    const pts = ids.flatMap(id => { const o = items.get(id); return o.faces.flatMap(f => f.v).map(i => o.verts[i].map((v, k) => v + o.pos[k])); }), lo = [0, 1, 2].map(k => pts.reduce((m, p) => Math.min(m, p[k]), 1e9)), hi = [0, 1, 2].map(k => pts.reduce((m, p) => Math.max(m, p[k]), -1e9)), c = lo.map((v, k) => (v + hi[k]) / 2);
    return { ids, lo, hi, c, R: pts.reduce((m, p) => Math.max(m, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])), 0) };
  };
  T.tCount.forEach((count, n) => {
    if (T.tA[n] || count < 2) return; const from = T.tFrom[n], ids = T.tIds.slice(from, from + count);
    let sets = ids.map(id => items.has(id) ? { ...sphere([id]) } : { ids: [id] }); for (const s of sets) s.most = s.R;
    if (join) for (let i = 0; i < sets.length; i++) for (let j = 0; j < sets.length; j++) {
      const a = sets[i], b = sets[j]; if (i === j || !a?.R || !b?.R || items.get(a.ids[0]).looks || items.get(b.ids[0]).looks || items.get(a.ids[0]).zone !== items.get(b.ids[0]).zone || [0, 1, 2].some(k => a.lo[k] > b.hi[k] + 0.1 || b.lo[k] > a.hi[k] + 0.1)) continue;
      const u = sphere([...a.ids, ...b.ids]); u.most = Math.max(a.most, b.most); if (u.R > 1.7 * u.most || Math.hypot(a.c[0] - b.c[0], a.c[2] - b.c[2]) > 0.4 * u.most) continue; // side by side: every pair would need pictures of its own
      sets[i] = u; sets[j] = null; j = -1;
    }
    sets = sets.filter(Boolean); let at = from; const starts = new Map();
    const split = l => { // in halves along the longest side, down to a few neighbours
      if (l.length <= 6) { if (l.length > 2) starts.set(l[0], l); return l; }
      const size = k => Math.max(...l.map(s => s.c[k])) - Math.min(...l.map(s => s.c[k])), k = [0, 1, 2].reduce((a, b) => size(b) > size(a) ? b : a), o = l.slice().sort((a, b) => a.c[k] - b.c[k]), half = Math.ceil(l.length / 2); return [...split(o.slice(0, half)), ...split(o.slice(half))];
    };
    if (sets.length >= 8) sets = [...split(sets.filter(s => s.R)), ...sets.filter(s => !s.R)];
    for (const s of sets) {
      const row = starts.get(s);
      if (row) { const lo = [0, 1, 2].map(k => Math.min(...row.map(q => q.lo[k]))), pos = lo.map((v, k) => (v + Math.max(...row.map(q => q.hi[k]))) / 2); rows.push({ first: at, count: row.reduce((n, q) => n + q.ids.length, 0), pos, R: Math.max(...row.map(q => q.R + Math.hypot(...q.c.map((v, k) => v - pos[k])))) }); }
      if (s.ids.length > 1) {
        const all = s.ids.map(id => items.get(id)), verts = [], faces = [];
        for (const o of all) { const v0 = verts.length; verts.push(...o.verts.map(v => v.map((x, k) => x + o.pos[k] - s.c[k]))); faces.push(...o.faces.map(f => ({ v: f.v.map(i => i + v0), rgb: f.rgb }))); }
        out.push({ ids: s.ids, first: at, name: [...new Set(all.map(o => o.name))].join(' + '), key: JSON.stringify(all.map(o => [o.key, (o.R / s.R).toFixed(2), o.pos.map((v, k) => Math.round((v - s.c[k]) / s.R * 10))])), verts, faces, R: s.R, pos: s.c });
      }
      for (const id of s.ids) T.tIds[at++] = id;
    }
  });
  return { packs: out, rows };
}

export const FLATS = 12;
/** Round shadows for the ground, one for each height they are looked at from: from the side they are nearly a line. */
export const roundShadows = () => Array.from({ length: FLATS }, (_, i) => {
  const ry = 50 * (i + 1) / FLATS, h = 2 * ry + 4;
  return svgAsset(`shadow ${i + 1}/${FLATS}`, `<svg version="1.1" width="104" height="${h.toFixed(1)}" viewBox="0 0 104 ${h.toFixed(1)}" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="g"><stop offset=".6" stop-color="#000" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs><ellipse cx="52" cy="${(h / 2).toFixed(1)}" rx="50" ry="${ry.toFixed(1)}" fill="url(#g)"/></svg>`, 52, h / 2);
});
