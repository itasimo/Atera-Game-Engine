// Finding the way: walkTo(). All of it is worked out at export.
//
// The places where a walker can stand are cut into rectangles, on a grid of small cells. From every rectangle the best way to every other one is
// known: a table says through which passage to go next. Inside a rectangle nothing is in the way, so the game only walks straight to the next passage.
// The size of the walker is counted here: obstacles are taken as wider by half of it, so its centre can go anywhere in a rectangle.

const DROP = 3, NEAR = 0.2, CELLS = 14000, MOST = 1200, R3 = v => Math.round(v * 1000) / 1000;
/** Who calls walkTo in these scripts: { r, tall }, or null. */
export function walkers(scene, sources, sizeOf) {
  const who = scene.objects.map((o, i) => (o.scripts || []).some(s => /\bwalkTo\s*\(/.test(sources[s.asset] || s.code || '')) ? sizeOf(o, i) : null).filter(Boolean);
  if (!who.length) return Object.values(sources).some(s => /\bwalkTo\s*\(/.test(s)) ? { r: 0.45, tall: 1.6 } : null;
  return { r: Math.min(2, Math.max(0.05, ...who.map(w => w.r))), tall: Math.min(5, Math.max(0.1, ...who.map(w => w.tall))) };
}

/** Polygon 3D: what a walker can stand on and what stops it, from the solid static objects of the baker. */
export function solidGround(L, NFIXED, { r, tall }) {
  const S = L.solIn.slice(0, NFIXED).map(id => {
    const s = id - 1, c = [], h = []; for (const a of ['X', 'Y', 'Z']) { const k = L['iS' + a][s]; c.push(L['i' + a][s] + L['c' + a][s] * k); h.push(Math.abs(L['h' + a][s] * k)); }
    const sides = []; for (let q = L.sP[s]; q < L.sP[s] + L.sN[s]; q++) sides.push({ n: [L.qX[q], L.qY[q], L.qZ[q]], d: L.qD[q] + (Math.abs(L.qX[q]) + Math.abs(L.qZ[q])) * r });
    return { lo: [c[0] - h[0] - r, c[1] - h[1], c[2] - h[2] - r], hi: [c[0] + h[0] + r, c[1] + h[1], c[2] + h[2] + r], sides };
  });
  const step = Math.min(0.3, tall / 4); if (!S.length) return null;
  return {
    lo: [0, 2].map(k => Math.min(...S.map(s => s.lo[k]))), hi: [0, 2].map(k => Math.max(...S.map(s => s.hi[k]))), step, tall,
    index(at, put) { for (const s of S) at(s.lo[0], s.lo[2], s.hi[0], s.hi[2], put, s); },
    /** What there is over a point, from these objects: the height of each one, from lo to hi, and how its top is slanted. */
    spans(x, z, near, cs) {
      const out = []; for (const s of near) {
        if (x <= s.lo[0] || x >= s.hi[0] || z <= s.lo[2] || z >= s.hi[2]) continue; let lo = s.lo[1], hi = s.hi[1], sx = 0, sz = 0, ny = 1, off = false;
        for (const { n, d } of s.sides) { const k = d + (Math.abs(n[1]) < 1e-3 ? Math.min(Math.abs(n[0]), Math.abs(n[2])) * cs / 2 : 0) - n[0] * x - n[2] * z; if (n[1] > 1e-3) { if (k / n[1] < hi) { hi = k / n[1]; ny = n[1]; sx = -n[0] / n[1]; sz = -n[2] / n[1]; } } else if (n[1] < -1e-3) lo = Math.max(lo, k / n[1]); else if (k < 0) off = true; }
        if (!off && hi > lo) out.push({ lo, hi, sx, sz, steep: ny < 0.64 });
      } return out;
    }
  };
}
/** Sector 3D: the floors of the rooms. sides: the borders of the cells they are cut into. moving: rooms that scripts open and close like doors, always taken as open. */
export function roomGround(rooms, sides, roomAt, moving, { r, tall }) {
  const pts = rooms.flatMap(q => q.points), R = r * 0.99;
  return {
    lo: [0, 1].map(k => Math.min(...pts.map(p => p[k]))), hi: [0, 1].map(k => Math.max(...pts.map(p => p[k]))), step: 0.5, tall,
    index(at, put) { for (const s of sides) at(Math.min(s[0][0], s[1][0]) - r, Math.min(s[0][1], s[1][1]) - r, Math.max(s[0][0], s[1][0]) + r, Math.max(s[0][1], s[1][1]) + r, put, s); },
    spans(x, z, near) {
      // a round walker: the room it is in, and those on both sides of the borders that it touches
      const pts = [[x, z]]; for (const [a, b] of near) { const ux = b[0] - a[0], uz = b[1] - a[1], l = Math.hypot(ux, uz) || 1, t = Math.max(0.002 / l, Math.min(1 - 0.002 / l, ((x - a[0]) * ux + (z - a[1]) * uz) / l / l)), px = a[0] + ux * t, pz = a[1] + uz * t; if (Math.hypot(px - x, pz - z) < R) pts.push([px - uz / l * 0.001, pz + ux / l * 0.001], [px + uz / l * 0.001, pz - ux / l * 0.001]); }
      let floor = -1e9, top = 1e9; for (const [ax, az] of pts) { const i = roomAt(ax, az); if (i < 0) return []; const q = rooms[i]; floor = Math.max(floor, +q.floor); if (!moving.has(q.name)) top = Math.min(top, +q.ceiling); }
      return [{ lo: -1e9, hi: floor, sx: 0, sz: 0, steep: false }, ...(top < 1e8 ? [{ lo: top, hi: 1e9, sx: 0, sz: 0, steep: true }] : [])];
    }
  };
}

/**
 * @param G ground, from one of the two above @param doors ways that jump to another place: [{ x, z, y, ax, az, tx, tz, ty }]: from (x, z) walk to (ax, az), and be at (tx, tz)
 * @returns { lists, consts, regions, find(x, y, z) }
 */
export function navOf(G, r, doors = []) {
  const size = [0, 1].map(k => G.hi[k] - G.lo[k]); let cs = Math.max(0.3, Math.min(0.5, r), Math.sqrt(size[0] * size[1] / CELLS));
  for (; ; cs *= 1.4) { const out = build(G, r, doors, cs); if (out) return out; }
}
function build(G, r, doors, cs) {
  const W = Math.ceil((G.hi[0] - G.lo[0]) / cs) + 1, H = Math.ceil((G.hi[1] - G.lo[1]) / cs) + 1, X0 = G.lo[0] - cs / 2, Z0 = G.lo[1] - cs / 2, near = Array.from({ length: W * H }, () => []);
  const xOf = i => X0 + (i + 0.5) * cs, zOf = j => Z0 + (j + 0.5) * cs, lim = (v, n) => Math.max(0, Math.min(n - 1, v));
  G.index((x0, z0, x1, z1, _, s) => { for (let j = lim(Math.floor((z0 - Z0) / cs), H); j <= lim(Math.floor((z1 - Z0) / cs), H); j++) for (let i = lim(Math.floor((x0 - X0) / cs), W); i <= lim(Math.floor((x1 - X0) / cs), W); i++) near[j * W + i].push(s); });
  // where one can stand
  const spans = near.map((l, k) => G.spans(xOf(k % W), zOf(Math.floor(k / W)), l, cs)), clear = (k, a, b) => spans[k].every(s => s.lo >= b - 0.001 || s.hi <= a + 0.001);
  const free = (l, a, b) => l.every(s => s.lo >= b - 0.001 || s.hi <= a + 0.001), cells = spans.map((l, k) => { const out = []; for (const s of l) if (!s.steep && clear(k, s.hi + 0.005, s.hi + G.tall) && !out.some(q => Math.abs(q.y - s.hi) < 0.01)) out.push({ k, y: s.hi, sx: s.sx, sz: s.sz, at: 0 }); return out.sort((a, b) => b.y - a.y); });
  // between the middles of two cells something thin can stick out, or there can be a gap
  const between = new Map(), mid = (k, dx, dz) => { const key = k * 2 + (dx ? 0 : 1); let l = between.get(key); if (!l) between.set(key, l = G.spans(xOf(k % W) + dx * cs / 2, zOf(Math.floor(k / W)) + dz * cs / 2, near[k], cs)); return l; };
  const joined = (a, b, dx, dz) => { const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y), l = dx + dz > 0 ? mid(a.k, dx, dz) : mid(b.k, -dx, -dz); return over(l, lo, hi); };
  const over = (l, lo, hi) => l.some(s => !s.steep && s.hi > lo - G.step && s.hi < hi + G.step && free(l, s.hi + 0.005, Math.max(s.hi, hi - 0.01) + G.tall - 0.05));
  const part = (a, b, dx, dz, t) => over(G.spans(xOf(a.k % W) + dx * cs * t, zOf(Math.floor(a.k / W)) + dz * cs * t, near[t < 0.5 ? a.k : b.k], cs), Math.max(a.y, b.y - 0.001), Math.max(a.y, b.y));
  // rectangles
  const regions = [], like = (k, a, dx, dz) => cells[k].find(q => !q.at && Math.abs(q.sx - a.sx) < 0.01 && Math.abs(q.sz - a.sz) < 0.01 && Math.abs(q.y - a.y - a.sx * dx - a.sz * dz) < 0.02);
  const order = cells.flat(); // from the biggest: how far a square can grow from each cell
  const side = new Map(); for (let n = order.length - 1; n >= 0; n--) { const a = order[n], i = a.k % W, j = Math.floor(a.k / W), g = (di, dj) => i + di < W && j + dj < H ? side.get(like((j + dj) * W + i + di, a, di * cs, dj * cs)) || 0 : 0; side.set(a, 1 + Math.min(g(1, 0), g(0, 1), g(1, 1))); }
  order.sort((a, b) => side.get(b) - side.get(a) || a.k - b.k);
  for (const a of order) {
    if (a.at) continue; const i = a.k % W, j = Math.floor(a.k / W), at = (u, v) => u >= 0 && v >= 0 && u < W && v < H && like(v * W + u, a, (u - i) * cs, (v - j) * cs); let i0 = i, i1 = i, j0 = j, j1 = j, grow = true;
    const row = (v, d) => { for (let u = i0; u <= i1; u++) { const c = at(u, v); if (!c || !joined(at(u, v - d), c, 0, d) || (u > i0 && !joined(at(u - 1, v), c, 1, 0))) return false; } return true; }, col = (u, d) => { for (let v = j0; v <= j1; v++) { const c = at(u, v); if (!c || !joined(at(u - d, v), c, d, 0) || (v > j0 && !joined(at(u, v - 1), c, 0, 1))) return false; } return true; };
    while (grow) { grow = false; if (col(i1 + 1, 1)) { i1++; grow = true; } if (row(j1 + 1, 1)) { j1++; grow = true; } if (col(i0 - 1, -1)) { i0--; grow = true; } if (row(j0 - 1, -1)) { j0--; grow = true; } }
    const id = regions.length + 1, mine = []; for (let v = j0; v <= j1; v++) for (let u = i0; u <= i1; u++) mine.push(at(u, v)); for (const c of mine) c.at = id;
    regions.push({ i0, i1, j0, j1, sx: a.sx, sz: a.sz, h: a.y - a.sx * xOf(i) - a.sz * zOf(j), edges: [] }); if (regions.length > MOST) return null;
  }
  // passages
  const pass = (a, k, dx, dz) => { let best = null; for (const b of cells[k]) { const up = b.y - a.y; if (up > G.step + 0.005 + cs * (Math.max(0, a.sx * dx + a.sz * dz, b.sx * dx + b.sz * dz) - Math.max(Math.abs(a.sx * dz + a.sz * dx), Math.abs(b.sx * dz + b.sz * dx)) * 0.9) || up < -DROP) continue; if (up < -G.step && !clear(k, b.y + 0.005, a.y + G.tall)) continue; if (up >= -G.step && !(joined(a, b, dx, dz) && part(a, b, dx, dz, 0.2) && part(a, b, dx, dz, 0.35) && part(a, b, dx, dz, 0.65) && part(a, b, dx, dz, 0.8))) continue; if (!best || b.y > best.y) best = b; } return best; };
  regions.forEach((q, n) => {
    const own = k => cells[k].find(c => c.at === n + 1);
    const walk = (count, cell, next, line, dx, dz) => { let run = null; const end = () => { if (run) { const l = line(run.from, run.to); q.edges.push({ to: run.to_, ...l, cost: run.drop ? 2 : 0 }); } run = null; };
      for (let t = 0; t <= count; t++) { const a = t < count && own(cell(t)), k = t < count ? next(t) : -1, b = a && k >= 0 ? pass(a, k, dx, dz) : null; if (run && (!b || b.at !== run.to_)) end(); if (b) { run ||= { from: t, to_: b.at, drop: b.y < a.y - G.step }; run.to = t; } } };
    const nx = q.i1 - q.i0 + 1, nz = q.j1 - q.j0 + 1, cut = (a, b) => b - a < 1 ? [(a + b) / 2, (a + b) / 2] : [a, b];
    for (const [u, d] of [[q.i1, 1], [q.i0, -1]]) if (u + d >= 0 && u + d < W) walk(nz, t => (q.j0 + t) * W + u, t => (q.j0 + t) * W + u + d, (a, b) => { const [s, e] = cut(q.j0 + a, q.j0 + b), x = xOf(u + d); return { p: [d * cs, 0], a: [x, zOf(s)], b: [x, Math.max(zOf(e), zOf(s) + 0.001)] }; }, d, 0);
    for (const [v, d] of [[q.j1, 1], [q.j0, -1]]) if (v + d >= 0 && v + d < H) walk(nx, t => v * W + q.i0 + t, t => (v + d) * W + q.i0 + t, (a, b) => { const [s, e] = cut(q.i0 + a, q.i0 + b), z = zOf(v + d); return { p: [0, d * cs], a: [xOf(s), z], b: [Math.max(xOf(e), xOf(s) + 0.001), z] }; }, 0, d);
  });
  // close to walls and corners the centre of something bigger, or of who jumps, can be out of all of them: there the nearest one counts
  const around = cells.map(l => l.map(c => ({ y: c.y, at: c.at }))); let ring = around.flatMap((l, k) => l.map(c => ({ k, ...c })));
  for (let n = Math.ceil((r + 0.3) / cs) + 1; n > 0 && ring.length; n--) { const more = []; for (const c of ring) { const i = c.k % W, j = Math.floor(c.k / W); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + di, v = j + dj; if (u < 0 || v < 0 || u >= W || v >= H) continue; const l = around[v * W + u]; if (l.some(q => Math.abs(q.y - c.y) < NEAR)) continue; l.push({ y: c.y, at: c.at }); more.push({ k: v * W + u, y: c.y, at: c.at }); } } ring = more; }
  const heightIn = (q, x, z) => q.h + q.sx * x + q.sz * z, find = (x, y, z) => { const i = Math.floor((x - X0) / cs), j = Math.floor((z - Z0) / cs); if (i < 0 || j < 0 || i >= W || j >= H) return 0; const l = around[j * W + i].slice().sort((a, b) => b.y - a.y); return (l.find(c => heightIn(regions[c.at - 1], x, z) < y + NEAR) || l.at(-1))?.at || 0; };
  for (const d of doors) { const a = find(d.x, d.y, d.z), b = find(d.tx, d.ty, d.tz); if (a && b && a !== b) regions[a - 1].edges.push({ to: b, a: [d.ax, d.az], b: [d.ax, d.az], p: [d.ax - d.x, d.az - d.z], out: [d.tx, d.tz], cost: 0 }); }
  const N = regions.length, half = e => [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], centre = q => [xOf((q.i0 + q.i1) / 2), zOf((q.j0 + q.j1) / 2)], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const into = regions.map(() => []); regions.forEach((q, n) => { if (q.edges.length > 255) q.edges = q.edges.sort((a, b) => far(b.a, b.b) - far(a.a, a.b)).slice(0, 255); q.edges.forEach((e, i) => into[e.to - 1].push({ from: n, i: i + 1, mid: half(e), out: e.out || half(e), cost: e.cost })); });
  // the best way to each one from all the others
  const ways = regions.map((goal, g) => {
    const dist = new Float64Array(N).fill(1e9), at = [], step = new Uint8Array(N), heap = [[0, g]]; dist[g] = 0; at[g] = centre(goal);
    const push = v => { let i = heap.push(v) - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= v[0]) break; heap[i] = heap[p]; i = p; } heap[i] = v; }, pop = () => { const top = heap[0], v = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= v[0]) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return top; };
    while (heap.length) { const [d, n] = pop(); if (d > dist[n]) continue; for (const e of into[n]) { const c = d + e.cost + far(e.out, at[n]) + 0.01; if (c < dist[e.from] - 1e-9) { dist[e.from] = c; at[e.from] = e.mid; step[e.from] = e.i; push([c, e.from]); } } }
    return [...step].map(v => v.toString(16).padStart(2, '0')).join('');
  });
  const L = { navG: [], navL: [0], navH: [], navSX: [], navSZ: [], navA: [], navB: [], navC: [], navD: [], navE: [], navT: [], navX: [], navZ: [], navU: [], navV: [], navPX: [], navPZ: [], navW: ways };
  for (const l of around) { const s = l.slice().sort((a, b) => b.y - a.y); if (s.length < 2) L.navG.push(s[0]?.at || 0); else { L.navG.push(-L.navL.length); L.navL.push(...s.map(c => c.at), 0); } }
  for (const q of regions) { L.navH.push(R3(q.h)); L.navA.push(R3(xOf(q.i0))); L.navB.push(R3(xOf(q.i1))); L.navC.push(R3(zOf(q.j0))); L.navD.push(R3(zOf(q.j1))); L.navSX.push(R3(q.sx)); L.navSZ.push(R3(q.sz)); L.navE.push(L.navT.length); for (const e of q.edges) { L.navT.push(e.to); L.navX.push(R3(e.a[0])); L.navZ.push(R3(e.a[1])); L.navU.push(R3(e.b[0] - e.a[0])); L.navV.push(R3(e.b[1] - e.a[1])); L.navPX.push(R3(e.p[0])); L.navPZ.push(R3(e.p[1])); } }
  return { lists: L, consts: { NAVW: W, NAVH: H, NAVC: R3(cs), NAVX: R3(X0), NAVZ: R3(Z0) }, regions, find, heightIn, cell: cs };
}

/** Around who is in the way: the others that walk, and solid things that can move. Only where there is ground to walk on. */
const around = sector => {
  const half = i => sector ? `$at(oSX, ${i}) * 0.5` : `$at(hX, ${i}) * $at(oSX, ${i})`;
  return `
let stX = 0, stZ = 0, stWait = 0;
/** Is this among the places where a walker can be? */
function standsAt(x, y, z) {
  navFind(x, y, z);
  let ok = 0;
  if (navAt > 0) if (x > $at(navA, navAt) - NAVC * 0.6) if (x < $at(navB, navAt) + NAVC * 0.6) if (z > $at(navC, navAt) - NAVC * 0.6) if (z < $at(navD, navAt) + NAVC * 0.6) if (Math.abs(y - $at(navH, navAt) - $at(navSX, navAt) * x - $at(navSZ, navAt) * z) < 0.7) ok = 1;
  return ok;
}
/** x, z: where it wants to go in the end. ux, uz: the way it goes now. Leaves in stX, stZ another way, or 0. */
function goAround(o, x, z, y, ux, uz) {
  const ox = $at(oX, o), oz = $at(oZ, o), mine = ${half('o')} + 0.12;
  let best = 2.5, who = 0, side = 0, wide = 0;
  stX = 0; stZ = 0; stWait = 0;
  for (let i = 1; i <= CROWD; i++) {
    const s = $at(avO, i), px = $at(oX, s) - ox, pz = $at(oZ, s) - oz, f = px * ux + pz * uz;
    if (f > 0) if (f - ${half('s')} < best) if (s != o) if ($at(oVis, s)) {
      const w = px * uz - pz * ux, r = ${sector ? `mine + ${half('s')}` : `(mine + ${half('s')}) * (Math.abs(ux) + Math.abs(uz))`};
      // not what it is going to
      if (Math.abs(w) < r) if (Math.abs(y - $at(oY, s)) < 2) if (Math.abs(x - $at(oX, s)) + Math.abs(z - $at(oZ, s)) > 0.3) { best = f - ${half('s')}; who = s; side = w; wide = r; }
    }
  }
  if (who == 0) $put(oAv, o, 0);
  else {
    // the same side as before, if it is still about the same one
    let go = 1;
    if (Math.abs($at(oAv, o)) == who) { if ($at(oAv, o) < 0) go = -1; } else if (side > 0) go = -1;
    const cx = $at(oX, who), cz = $at(oZ, who), rx = uz * wide, rz = -ux * wide;
    if (standsAt(cx + rx * go, y, cz + rz * go) == 0) { go = -go; if (standsAt(cx + rx * go, y, cz + rz * go) == 0) go = 0; }
    $put(oAv, o, go * who);
    if (go != 0) { 
      stX = cx + rx * go - ox; stZ = cz + rz * go - oz;
      // already close to it: only sideways, or the last bit before the corner would be slower and slower
      if (best < mine + 0.15) { const f = stX * ux + stZ * uz; if (f > 0) { stX -= f * ux; stZ -= f * uz; } }
    }
    // two that push each other on the same side: one stops and lets the other pass, in turns
    if (Math.abs($at(oAv, who)) == o) if (best < mine + 0.1) { if (o > who) stWait = Math.floor(time) % 2; else stWait = 1 - Math.floor(time) % 2; }
  }
}
`;
};

/** The part of the game. feet, tall: how each engine tells them. */
export const navRuntime = (sector, crowd) => `${crowd ? around(sector) : ''}
let navAt = 0;
/** The rectangle under a point. */
function navFind(x, y, z) {
  const i = Math.floor((x - NAVX) / NAVC), j = Math.floor((z - NAVZ) / NAVC);
  navAt = 0;
  if (i >= 0) if (j >= 0) if (i < NAVW) if (j < NAVH) {
    navAt = $at(navG, j * NAVW + i + 1);
    if (navAt < 0) {
      // more than one, from the highest: the first that is not over the feet
      let k = 1 - navAt;
      navAt = $at(navL, k);
      $until($at(navL, k + 1) == 0 || $at(navH, navAt) + $at(navSX, navAt) * x + $at(navSZ, navAt) * z < y + ${NEAR}, () => { k += 1; navAt = $at(navL, k); });
    }
  }
}
/** Walk towards a place, around what is in the way. True when it is there.
 * The middles of the cells of a rectangle are all free, and so is the way between them. So one stays among these: up to the row in front of the
 * passage, over to the first row of the next rectangle, and only then it counts as being in that one. */
function walkTo(o, x, y, z, speed, near) {
  const ox = $at(oX, o), oz = $at(oZ, o), oy = ${sector ? '$at(oY, o)' : '$at(oY, o) + ($at(cY, o) - $at(hY, o)) * $at(oSY, o)'};
  let gx = x - ox, gz = z - oz, there = 0, go = 1;
  if (gx * gx + gz * gz < near * near) if (Math.abs(y - oy) < 2) { there = 1; go = 0; }
  if (go) {
    navFind(x, y, z);
    const b = navAt;
    // where it was, if it is still around there
    let a = $at(oNav, o), ok = 0;
    if (a > 0) if (Math.random() > 0.01) if (ox > $at(navA, a) - NAVC) if (ox < $at(navB, a) + NAVC) if (oz > $at(navC, a) - NAVC) if (oz < $at(navD, a) + NAVC) {
      const h = oy - $at(navH, a) - $at(navSX, a) * ox - $at(navSZ, a) * oz;
      if (h > -0.6) if (h < ${DROP + 0.4}) ok = 1;
    }
    if (ok == 0) { navFind(ox, oy, oz); a = navAt; $put(oNav, o, a); }
    if (a != b) if (a > 0) if (b > 0) {
      let e = ('0x' + ($at(navW, b).charAt(a * 2 - 2) + $at(navW, b).charAt(a * 2 - 1))) * 1;
      if (e == 0) { go = 0; $put(oNav, o, 0); } // no way
      else {
        e += $at(navE, a);
        const u = $at(navU, e), v = $at(navV, e), px = $at(navPX, e), pz = $at(navPZ, e);
        gx = $at(navX, e) - ox; gz = $at(navZ, e) - oz;
        let over = 0;
        if (u + v > 0) {
          // where the line to the passage after this one, or to the end, goes through it
          const n = $at(navT, e);
          let tx = x - ox, tz = z - oz;
          if (n != b) { let f = ('0x' + ($at(navW, b).charAt(n * 2 - 2) + $at(navW, b).charAt(n * 2 - 1))) * 1; f += $at(navE, n); tx = $at(navX, f) + $at(navU, f) / 2 - ox; tz = $at(navZ, f) + $at(navV, f) / 2 - oz; }
          let t = 0.5;
          if (u > 0) { if (gx < 0.05) if (gx + u > -0.05) over = 1; if (tz * gz > 0) t = (tx * gz / tz - gx) / u; else t = (tx - gx) / u; }
          else { if (gz < 0.05) if (gz + v > -0.05) over = 1; if (tx * gx > 0) t = (tz * gx / tx - gz) / v; else t = (tz - gz) / v; }
          if (t < 0) t = 0; else if (t > 1) t = 1;
          gx += u * t; gz += v * t;
        } else if (Math.abs(gx * pz - gz * px) < 0.05) over = 1;
        if (over) { if (gx * gx + gz * gz < 0.01) $put(oNav, o, $at(navT, e)); }
        else {
          gx -= px; gz -= pz;
          // close to a corner, out of the middles of the cells: back among them first
          let cx = ox, cz = oz;
          if (ox < $at(navA, a)) cx = $at(navA, a); else if (ox > $at(navB, a)) cx = $at(navB, a);
          if (oz < $at(navC, a)) cz = $at(navC, a); else if (oz > $at(navD, a)) cz = $at(navD, a);
          if (Math.abs(cx - ox) + Math.abs(cz - oz) > 0.05) { gx = cx - ox; gz = cz - oz; }
        }
      }
    }
  }
  let k = 0;
  if (go) {
    const d = Math.sqrt(gx * gx + gz * gz);
    if (d > 0.001) {
      k = speed * dt / d;
      if (k > 1) k = 1;${crowd ? `
      if (CROWD) {
        goAround(o, x, z, oy, gx / d, gz / d);
        if (stX != 0 || stZ != 0) { gx = stX; gz = stZ; k = speed * dt / Math.sqrt(gx * gx + gz * gz); }
        if (stWait) k = 0;
      }` : ''}
      const turn = ($atan2(gx, gz) - $at(oRY, o) + 540) % 360 - 180, most = 540 * dt;
      if (turn > most) $put(oRY, o, $at(oRY, o) + most); else if (turn < -most) $put(oRY, o, $at(oRY, o) - most); else $put(oRY, o, $at(oRY, o) + turn);
    }
  }
  moveAndSlide(o, gx * k, -7 * dt, gz * k);${crowd ? `
  // it does not get on: after a while, the other side
  if (CROWD) if ($at(oAv, o) != 0) if (Math.abs($at(oX, o) - ox) + Math.abs($at(oZ, o) - oz) < (Math.abs(gx) + Math.abs(gz)) * k * 0.3) if (Math.random() < 0.1) $put(oAv, o, 0 - $at(oAv, o));` : ''}
  return there;
}
`;
