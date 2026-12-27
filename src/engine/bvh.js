// Bounding volume hierarchy over triangles: makes the rays cast while exporting fast.
export class Bvh {
  /** @param tris [[a, b, c, twoSided]] with corners as [x, y, z] */
  constructor(tris) {
    const n = tris.length, T = this.t = new Float64Array(n * 9), two = this.two = new Uint8Array(n), box = tris.map(([a, b, c]) => [0, 1, 2].flatMap(k => [Math.min(a[k], b[k], c[k]) - 1e-6, Math.max(a[k], b[k], c[k]) + 1e-6]));
    const ids = tris.map((_, i) => i), N = []; // node: x0 x1 y0 y1 z0 z1, first/left, count (0 = inner)
    const build = (lo, hi) => {
      const me = N.length, b = [1e30, -1e30, 1e30, -1e30, 1e30, -1e30]; N.push(null);
      for (let i = lo; i < hi; i++) { const q = box[ids[i]]; for (let k = 0; k < 6; k += 2) { if (q[k] < b[k]) b[k] = q[k]; if (q[k + 1] > b[k + 1]) b[k + 1] = q[k + 1]; } }
      if (hi - lo <= 4) { N[me] = [...b, lo, hi - lo]; return me; }
      const e = [b[1] - b[0], b[3] - b[2], b[5] - b[4]], k = e.indexOf(Math.max(...e)) * 2, part = ids.slice(lo, hi).sort((x, y) => box[x][k] + box[x][k + 1] - box[y][k] - box[y][k + 1]); part.forEach((v, i) => { ids[lo + i] = v; });
      const m = (lo + hi) >> 1; build(lo, m); const right = build(m, hi); N[me] = [...b, right, 0]; return me; // the left child is the next node
    };
    if (n) build(0, n); this.n = Float64Array.from(N.flat()); this.stack = new Int32Array(64);
    ids.forEach((id, i) => { const [a, b, c, w] = tris[id]; T.set([...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]], i * 9); two[i] = w ? 1 : 0; }); this.ids = ids;
  }
  /** Is anything between p and p + d·max? With `front`, one-sided triangles only count when seen from their front. */
  hit(p, d, max, front = false) { return this.first(p, d, max, front, true) >= 0; }
  /** Index of the nearest triangle hit, or -1 (`any`: whichever is found first). */
  first(p, d, max, front = false, any = false) {
    let found = -1; const N = this.n, T = this.t, S = this.stack; if (!N.length) return -1; let top = 0, node = 0;
    const ox = p[0], oy = p[1], oz = p[2], dx = d[0], dy = d[1], dz = d[2], ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    for (;;) {
      const q = node * 8; let a = (N[q] - ox) * ix, b = (N[q + 1] - ox) * ix, t0 = Math.min(a, b), t1 = Math.max(a, b);
      a = (N[q + 2] - oy) * iy; b = (N[q + 3] - oy) * iy; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      a = (N[q + 4] - oz) * iz; b = (N[q + 5] - oz) * iz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      if (t1 >= t0 && t1 > 0 && t0 < max) {
        const count = N[q + 7]; if (!count) { S[top++] = N[q + 6]; node++; continue; }
        for (let j = N[q + 6], end = j + count; j < end; j++) {
          const i = j * 9, e1x = T[i + 3], e1y = T[i + 4], e1z = T[i + 5], e2x = T[i + 6], e2y = T[i + 7], e2z = T[i + 8];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue; if (front && det * this.side < 0 && !this.two[j]) continue;
          const sx = ox - T[i], sy = oy - T[i + 1], sz = oz - T[i + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 1e-6 && t < max) { if (any) return j; max = t; found = this.ids[j]; }
        }
      }
      if (!top) return found; node = S[--top];
    }
  }
}
Bvh.prototype.side = 1; // sign of the determinant for a triangle seen from its front
