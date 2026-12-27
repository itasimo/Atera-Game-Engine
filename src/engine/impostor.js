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
 * @param items [{ id, name, key, verts, faces, R }] with vertices relative to the object
 */
export function impostors(items, limit = 400) {
  const by = new Map(); for (const it of items) { if (!by.has(it.key)) by.set(it.key, []); by.get(it.key).push(it); }
  const costumes = [], known = new Map(), table = [], at = new Map();
  for (const group of [...by.values()].sort((a, b) => b.length * b[0].faces.length - a.length * a[0].faces.length)) {
    if (group.reduce((s, g) => s + g.faces.length, 0) < 12) continue; // too little to gain
    const [a] = group, same = group.filter(g => g.faces.length === a.faces.length);
    // they share one picture, so the baked light is averaged
    const faces = a.faces.map((f, i) => ({ v: f.v, rgb: [0, 1, 2].map(k => same.reduce((s, g) => s + g.faces[i].rgb[k], 0) / same.length) }));
    const svgs = pictures(a.verts, faces, a.R); if (costumes.length + new Set(svgs.filter(s => !known.has(s))).size > limit) continue;
    const base = table.length; svgs.forEach((s, i) => { if (!known.has(s)) { known.set(s, costumes.length + 2); costumes.push(svgAsset(`${a.name} ${i % VIEWS * 360 / VIEWS}° from ${TILTS[Math.floor(i / VIEWS)]}° above`, s, HALF, HALF)); } table.push(known.get(s)); });
    for (const g of group) at.set(g.id, base);
  }
  return { costumes, table, at };
}
