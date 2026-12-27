// Rooms drawn as polygons → convex cells in a tree, like Doom did.
//
// Rooms can overlap: where they do, the last one in the list wins, so a platform or a pit is just a small room drawn over a
// big one. The plane is cut along the borders between different rooms until every piece is convex and belongs to one room (or
// to none: solid rock). The tree of the cuts gives the order from near to far from anywhere, with no sorting in the game.
const EPS = 1e-6, NEAR = 1e-4;
const area = p => p.reduce((s, [x, z], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * z; }, 0) / 2;
export const inside = (p, x, z) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, d] = p[j]; if (b > z !== d > z && x < (c - a) * (z - b) / (d - b) + a) r = !r; } return r; };
/** Index of the room at this point, or -1. */
export const roomAt = (rooms, x, z) => { for (let i = rooms.length - 1; i >= 0; i--) if (inside(rooms[i].points, x, z)) return i; return -1; };
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Pieces of the outlines of the rooms that really separate two different rooms, or a room from the rock. */
export function borders(rooms) {
  const segs = rooms.flatMap(r => r.points.map((p, i) => [p, r.points[(i + 1) % r.points.length]])).filter(([a, b]) => dist(a, b) > NEAR), out = new Map();
  for (const [a, b] of segs) {
    const L = dist(a, b), cuts = [0, 1];
    for (const [c, d] of segs) {
      const p = cross(a, b, c) / L, q = cross(a, b, d) / L;
      for (const [v, k] of [[c, p], [d, q]]) if (Math.abs(k) < NEAR) cuts.push(((v[0] - a[0]) * (b[0] - a[0]) + (v[1] - a[1]) * (b[1] - a[1])) / L / L);
      if (p * q < 0 && Math.abs(p) > NEAR && Math.abs(q) > NEAR) { const x = lerp(c, d, p / (p - q)); cuts.push(((x[0] - a[0]) * (b[0] - a[0]) + (x[1] - a[1]) * (b[1] - a[1])) / L / L); }
    }
    const ts = cuts.filter(t => t > -EPS && t < 1 + EPS).sort((x, y) => x - y), n = [-(b[1] - a[1]) / L * 1e-3, (b[0] - a[0]) / L * 1e-3];
    for (let i = 1; i < ts.length; i++) {
      if ((ts[i] - ts[i - 1]) * L < 1e-3) continue; const p = lerp(a, b, ts[i - 1]), q = lerp(a, b, ts[i]), m = lerp(p, q, 0.5);
      if (roomAt(rooms, m[0] + n[0], m[1] + n[1]) === roomAt(rooms, m[0] - n[0], m[1] - n[1])) continue;
      const key = [p, q].map(v => v.map(k => Math.round(k * 1000)).join()).sort().join(' '); if (!out.has(key)) out.set(key, [p, q]);
    }
  }
  return [...out.values()];
}
/** The two parts of a convex polygon, on the left and on the right of the line a → b. */
function cutPoly(poly, a, b) {
  const L = dist(a, b), l = [], r = [], k = poly.map(p => cross(a, b, p) / L);
  poly.forEach((p, i) => {
    const j = (i + 1) % poly.length; if (k[i] > -NEAR) l.push(p); if (k[i] < NEAR) r.push(p);
    if (k[i] * k[j] < 0 && Math.abs(k[i]) >= NEAR && Math.abs(k[j]) >= NEAR) { const x = lerp(p, poly[j], k[i] / (k[i] - k[j])); l.push(x); r.push(x); }
  });
  return [l, r];
}
/**
 * @returns { nodes: [{ a, b, c, left, right }], cells: [{ room, points, edges: [{ a, b, to }] }], root }
 * A child is the number of a node from 1, minus the number of a cell, or 0 for solid rock. A point is on the left when a * x + b * z > c.
 */
export function buildCells(rooms) {
  rooms = rooms.map(r => ({ ...r, points: r.points.map(p => [+p[0], +p[1]]) }));
  const segs = borders(rooms), nodes = [], cells = []; if (!segs.length) return { nodes, cells, root: 0 };
  const all = segs.flat(), box = [0, 1].map(k => [Math.min(...all.map(p => p[k])) - 4, Math.max(...all.map(p => p[k])) + 4]);
  const build = (poly, list) => {
    if (!list.length) {
      const m = [0, 1].map(k => poly.reduce((s, p) => s + p[k], 0) / poly.length), room = roomAt(rooms, ...m); if (room < 0 || Math.abs(area(poly)) < 1e-5) return 0;
      cells.push({ room, points: area(poly) > 0 ? poly.slice().reverse() : poly }); return -cells.length; // clockwise from above: from inside, every edge goes from left to right
    }
    let best = null;
    for (const [a, b] of list.length > 60 ? list.filter((_, i) => i % Math.ceil(list.length / 60) === 0) : list) {
      const L = dist(a, b); let cut = 0, l = 0, r = 0; for (const [c, d] of list) { const p = cross(a, b, c) / L, q = cross(a, b, d) / L; if (p > NEAR && q < -NEAR || p < -NEAR && q > NEAR) cut++; else if (p > NEAR || q > NEAR) l++; else if (p < -NEAR || q < -NEAR) r++; }
      const cost = cut * 6 + Math.abs(l - r); if (!best || cost < best.cost) best = { a, b, cost };
    }
    const { a, b } = best, L = dist(a, b), [lp, rp] = cutPoly(poly, a, b), ls = [], rs = [];
    for (const [c, d] of list) {
      const p = cross(a, b, c) / L, q = cross(a, b, d) / L; if (Math.abs(p) < NEAR && Math.abs(q) < NEAR) continue;
      if (p > -NEAR && q > -NEAR) ls.push([c, d]); else if (p < NEAR && q < NEAR) rs.push([c, d]);
      else { const x = lerp(c, d, p / (p - q)); if (p > 0) { ls.push([c, x]); rs.push([x, d]); } else { rs.push([c, x]); ls.push([x, d]); } }
    }
    const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, node = { a: nx, b: nz, c: nx * a[0] + nz * a[1], left: 0, right: 0 }; nodes.push(node); const id = nodes.length;
    node.left = build(lp, ls); node.right = build(rp, rs); return id;
  };
  const root = build([[box[0][0], box[1][0]], [box[0][1], box[1][0]], [box[0][1], box[1][1]], [box[0][0], box[1][1]]], segs);
  const find = (x, z) => { let n = root; while (n > 0) { const k = nodes[n - 1]; n = k.a * x + k.b * z > k.c ? k.left : k.right; } return -n; };
  // an edge can touch several cells: cut it where their corners are, and look at who is on the other side
  const corners = cells.flatMap(c => c.points);
  for (const c of cells) {
    c.edges = [];
    c.points.forEach((a, i) => {
      const b = c.points[(i + 1) % c.points.length], L = dist(a, b); if (L < 1e-3) return;
      const ts = [0, 1, ...corners.filter(p => Math.abs(cross(a, b, p)) / L < 1e-3).map(p => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L / L).filter(t => t * L > 2e-3 && (1 - t) * L > 2e-3)].sort((x, y) => x - y);
      let from = 0; const nx = -(b[1] - a[1]) / L * 2e-3, nz = (b[0] - a[0]) / L * 2e-3; // outwards
      for (let k = 1; k < ts.length; k++) {
        if ((ts[k] - from) * L < 2e-3) continue; const p = lerp(a, b, from), q = lerp(a, b, ts[k]), m = lerp(p, q, 0.5), to = find(m[0] + nx, m[1] + nz), last = c.edges.at(-1); from = ts[k];
        if (last && last.i === i && last.to === to) last.b = q; else c.edges.push({ i, a: p, b: q, to });
      }
    });
  }
  return { nodes, cells, root, find };
}
