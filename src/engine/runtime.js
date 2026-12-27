// The 3D engine that ships inside every exported game.
//
// It is written in the same JavaScript dialect as user scripts and goes through the same compiler, so what you
// read here is what ends up as Scratch blocks. `$name(...)` calls are thin intrinsics for single Scratch blocks.
// $at / $put index lists from 1, exactly like Scratch does.
//
// Pipeline, per frame:
//   1. bounding-sphere frustum culling per object
//   2. back-face culling with precomputed planes in object space
//   3. visible faces go straight into logarithmic depth buckets (linked lists) - no comparison sort at all
//   4. buckets are walked far → near and filled with concentric pen rings
export default String.raw`
let F = 0, near = 0;
let m1 = 0, m3 = 0, m4 = 0, m5 = 0, m6 = 0, m7 = 0, m8 = 0, m9 = 0;
let a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0, a8 = 0, a9 = 0, b1 = 0, b2 = 0, b3 = 0;
let ex = 0, ey = 0, ez = 0, lx = 0, ly = 0, lz = 0, mat = 0, lo = 0, glo = 0;
let nv = 0, nf = 0, b = 0, drawn = 0;
let polyX = [], polyY = [], polyZ = [], polyU = [], polyV = [], polyW = [];
let near_ids = [];

function reset() {
  for (let i = 1; i <= NOBJ; i++) {
    $put(oX, i, $at(iX, i)); $put(oY, i, $at(iY, i)); $put(oZ, i, $at(iZ, i));
    $put(oRX, i, $at(iRX, i)); $put(oRY, i, $at(iRY, i)); $put(oRZ, i, $at(iRZ, i));
    $put(oSX, i, $at(iSX, i)); $put(oSY, i, $at(iSY, i)); $put(oSZ, i, $at(iSZ, i));
    $put(oVis, i, $at(iVis, i)); $put(oMat, i, 0); $put(oGround, i, 0);
  }
  for (let i = 1; i <= NBUCKETS; i++) $put(bucket, i, 0);
}

// ------------------------------------------------------------------ polygon filling
// A ring at inset d, drawn with a pen 2d wide, covers everything up to 2d from the border. What is left are the
// corners, which are covered by smaller rings; k is the largest shrink factor that leaves no gap at the sharpest one.
// The last ring sits 0.6 px inside the border with a 3 px pen: it covers the outer 2.1 px, so small faces need
// nothing else, and it overlaps the neighbours by 0.9 px so no cracks show.
function fillTri(x1, y1, x2, y2, x3, y3) {
  "inline";
  const ax = x3 - x2, ay = y3 - y2, bx = x1 - x3, by = y1 - y3, cx = x2 - x1, cy = y2 - y1;
  const A = Math.sqrt(ax * ax + ay * ay), B = Math.sqrt(bx * bx + by * by), C = Math.sqrt(cx * cx + cy * cy);
  const P = A + B + C;
  const r = (cx * ay - cy * ax) / P; // radius of the inscribed circle
  const ix = (A * x1 + B * x2 + C * x3) / P, iy = (A * y1 + B * y2 + C * y3) / P;
  let t = 0.5;
  if (r > 2.1) {
    const dx1 = ix - x1, dy1 = iy - y1, dx2 = ix - x2, dy2 = iy - y2, dx3 = ix - x3, dy3 = iy - y3;
    // the sharpest corner is opposite to the shortest side
    if (A < B && A < C) t = dx1 * dx1 + dy1 * dy1;
    else if (B < C) t = dx2 * dx2 + dy2 * dy2;
    else t = dx3 * dx3 + dy3 * dy3;
    const k = 0.5 - 0.5 * r / Math.sqrt(t);
    t = k;
    $size(2 * r); $goto(ix, iy); $down();
    $repeat(Math.log(1.05 / r) / Math.log(k) - 0.55, () => {
      $size(2 * r * t + 1);
      const px = x1 + t * dx1, py = y1 + t * dy1;
      $goto(px, py);
      $goto(x2 + t * dx2, y2 + t * dy2);
      $goto(x3 + t * dx3, y3 + t * dy3);
      $goto(px, py);
      t *= k;
    });
    t = 0.6 / r;
    $size(3);
    const qx = x1 + t * dx1, qy = y1 + t * dy1;
    $goto(qx, qy);
    $goto(x2 + t * dx2, y2 + t * dy2);
    $goto(x3 + t * dx3, y3 + t * dy3);
    $goto(qx, qy);
  } else {
    if (r > 1.2) { t = 0.6 / r; $size(3); } else $size(r + 1.8);
    const qx = x1 + t * (ix - x1), qy = y1 + t * (iy - y1);
    $goto(qx, qy); $down();
    $goto(x2 + t * (ix - x2), y2 + t * (iy - y2));
    $goto(x3 + t * (ix - x3), y3 + t * (iy - y3));
    $goto(qx, qy);
  }
  $up();
}
function triangle(x1, y1, x2, y2, x3, y3) { fillTri(x1, y1, x2, y2, x3, y3); }

function fillQuad(x1, y1, x2, y2, x3, y3, x4, y4) {
  "inline";
  const ex1 = x2 - x1, ey1 = y2 - y1, ex2 = x3 - x2, ey2 = y3 - y2, ex3 = x4 - x3, ey3 = y4 - y3, ex4 = x1 - x4, ey4 = y1 - y4;
  const L1 = Math.sqrt(ex1 * ex1 + ey1 * ey1), L2 = Math.sqrt(ex2 * ex2 + ey2 * ey2);
  const L3 = Math.sqrt(ex3 * ex3 + ey3 * ey3), L4 = Math.sqrt(ex4 * ex4 + ey4 * ey4);
  let d = ((x3 - x1) * (y4 - y2) - (x4 - x2) * (y3 - y1)) / (2 * (L1 + L2 + L3 + L4)); // area / perimeter
  if (d > 1.05) {
    const ux1 = ex1 / L1, uy1 = ey1 / L1, ux2 = ex2 / L2, uy2 = ey2 / L2;
    const ux3 = ex3 / L3, uy3 = ey3 / L3, ux4 = ex4 / L4, uy4 = ey4 / L4;
    const c1 = ux4 * uy1 - uy4 * ux1, c2 = ux1 * uy2 - uy1 * ux2, c3 = ux2 * uy3 - uy2 * ux3, c4 = ux3 * uy4 - uy3 * ux4;
    let ok = 0;
    if (c1 > 0.05) if (c2 > 0.05) if (c3 > 0.05) if (c4 > 0.05) {
      // cotangent of the half angle at each corner: how fast the two edges shorten while insetting
      const q1 = (1 - ux4 * ux1 - uy4 * uy1) / c1, q2 = (1 - ux1 * ux2 - uy1 * uy2) / c2;
      const q3 = (1 - ux2 * ux3 - uy2 * uy3) / c3, q4 = (1 - ux3 * ux4 - uy3 * uy4) / c4;
      if (L1 > d * (q1 + q2)) if (L2 > d * (q2 + q3)) if (L3 > d * (q3 + q4)) if (L4 > d * (q4 + q1)) {
        ok = 1;
        let q = q1;
        if (q2 > q) q = q2;
        if (q3 > q) q = q3;
        if (q4 > q) q = q4;
        const k = 0.5 - 0.5 / Math.sqrt(1 + q * q);
        const vx1 = (ux1 - ux4) / c1, vy1 = (uy1 - uy4) / c1, vx2 = (ux2 - ux1) / c2, vy2 = (uy2 - uy1) / c2;
        const vx3 = (ux3 - ux2) / c3, vy3 = (uy3 - uy2) / c3, vx4 = (ux4 - ux3) / c4, vy4 = (uy4 - uy3) / c4;
        $size(2 * d + 1);
        $goto(x1 + d * vx1, y1 + d * vy1); $down();
        $repeat(Math.log(1.05 / d) / Math.log(k) + 0.45, () => {
          $size(2 * d + 1);
          const px = x1 + d * vx1, py = y1 + d * vy1;
          $goto(px, py);
          $goto(x2 + d * vx2, y2 + d * vy2);
          $goto(x3 + d * vx3, y3 + d * vy3);
          $goto(x4 + d * vx4, y4 + d * vy4);
          $goto(px, py);
          d *= k;
        });
        $size(3);
        $goto(x1 + 0.6 * vx1, y1 + 0.6 * vy1);
        $goto(x2 + 0.6 * vx2, y2 + 0.6 * vy2);
        $goto(x3 + 0.6 * vx3, y3 + 0.6 * vy3);
        $goto(x4 + 0.6 * vx4, y4 + 0.6 * vy4);
        $goto(x1 + 0.6 * vx1, y1 + 0.6 * vy1);
        $up();
      }
    }
    if (ok == 0) { triangle(x1, y1, x2, y2, x3, y3); triangle(x1, y1, x3, y3, x4, y4); }
  } else {
    // tiny: one ring, inset towards the centre
    const mx = (x1 + x2 + x3 + x4) * 0.25, my = (y1 + y2 + y3 + y4) * 0.25;
    if (d > 0.6) { $size(3); d = 0.3 / d; } else { $size(1.8 + d); d = 0.5; }
    $goto(x1 + d * (mx - x1), y1 + d * (my - y1)); $down();
    $goto(x2 + d * (mx - x2), y2 + d * (my - y2));
    $goto(x3 + d * (mx - x3), y3 + d * (my - y3));
    $goto(x4 + d * (mx - x4), y4 + d * (my - y4));
    $goto(x1 + d * (mx - x1), y1 + d * (my - y1));
    $up();
  }
}
function quad(x1, y1, x2, y2, x3, y3, x4, y4) { fillQuad(x1, y1, x2, y2, x3, y3, x4, y4); }

// ------------------------------------------------------------------ clipping (only for faces that touch the near plane)
function clipPlane(px, py, pz, qx, qy, qz, A, B, C, D) {
  "inline";
  qx.length = 0; qy.length = 0; qz.length = 0;
  const n = px.length;
  let j = n, dj = $at(px, n) * A + $at(py, n) * B + $at(pz, n) * C + D;
  for (let i = 1; i <= n; i++) {
    const di = $at(px, i) * A + $at(py, i) * B + $at(pz, i) * C + D;
    if ((di > 0) != (dj > 0)) {
      const t = dj / (dj - di);
      qx.push($at(px, j) + t * ($at(px, i) - $at(px, j)));
      qy.push($at(py, j) + t * ($at(py, i) - $at(py, j)));
      qz.push($at(pz, j) + t * ($at(pz, i) - $at(pz, j)));
    }
    if (di > 0) { qx.push($at(px, i)); qy.push($at(py, i)); qz.push($at(pz, i)); }
    dj = di; j = i;
  }
}
function loadCorner(v) {
  "inline";
  polyX.push($at(sx, v) * $at(cz, v)); polyY.push($at(sy, v) * $at(cz, v)); polyZ.push($at(cz, v));
}
function clipFace(f) {
  polyX.length = 0; polyY.length = 0; polyZ.length = 0;
  loadCorner($at(fa, f)); loadCorner($at(fb, f)); loadCorner($at(fc, f));
  if ($at(fd, f) > 0) loadCorner($at(fd, f));
  clipPlane(polyX, polyY, polyZ, polyU, polyV, polyW, 0, 0, 1, -NEAR);
  clipPlane(polyU, polyV, polyW, polyX, polyY, polyZ, 1, 0, 250, 0);
  clipPlane(polyX, polyY, polyZ, polyU, polyV, polyW, -1, 0, 250, 0);
  clipPlane(polyU, polyV, polyW, polyX, polyY, polyZ, 0, 1, 190, 0);
  clipPlane(polyX, polyY, polyZ, polyU, polyV, polyW, 0, -1, 190, 0);
  const n = polyU.length;
  if (n > 2) {
    if (nv + n < VMAX) if (nf + 4 < FMAX) {
      let z = 0;
      for (let i = 1; i <= n; i++) {
        z += $at(polyW, i);
        $put(sx, nv + i, $at(polyU, i) / $at(polyW, i));
        $put(sy, nv + i, $at(polyV, i) / $at(polyW, i));
      }
      b = lo + BUCKET_A - BUCKET_B * Math.log(z / n);
      if (b > lo + NB) b = lo + NB;
      if (b < lo + 1) b = lo + 1;
      let i = 2;
      while (i < n) {
        nf += 1;
        $put(fa, nf, nv + 1); $put(fb, nf, nv + i); $put(fc, nf, nv + i + 1);
        if (i + 1 < n) $put(fd, nf, nv + i + 2); else $put(fd, nf, 0);
        $put(shade, nf, $at(shade, f));
        $put(next, nf, $at(bucket, b)); $put(bucket, b, nf);
        i += 2;
      }
      nv += n;
    }
  }
}

// ------------------------------------------------------------------ per-object work
/** Does every corner of the face lie beyond the same screen border? */
function offscreen(list, limit, va, vb, vc, vd, isQuad) {
  "inline";
  let out = 0;
  if ($at(list, va) > limit) {
    if ($at(list, vb) > limit) if ($at(list, vc) > limit) { if (isQuad) { if ($at(list, vd) > limit) out = 1; } else out = 1; }
  } else if ($at(list, va) < -limit) {
    if ($at(list, vb) < -limit) if ($at(list, vc) < -limit) { if (isQuad) { if ($at(list, vd) < -limit) out = 1; } else out = 1; }
  }
  return out;
}
function light(f, moving) {
  "inline";
  if (moving) {
    if (mat > 0) $put(shade, f, mat + glo + $at(fnx, f) * lx + $at(fny, f) * ly + $at(fnz, f) * lz);
    else $put(shade, f, $at(fmat, f) + glo + $at(fnx, f) * lx + $at(fny, f) * ly + $at(fnz, f) * lz);
  }
}
function insertTri(f, va, vb, vc) {
  "inline";
  b = lo + BUCKET_A3 - BUCKET_B * Math.log($at(cz, va) + $at(cz, vb) + $at(cz, vc));
  $put(next, f, $at(bucket, b)); $put(bucket, b, f);
}
function insertQuad(f, va, vb, vc, vd) {
  "inline";
  b = lo + BUCKET_A4 - BUCKET_B * Math.log($at(cz, va) + $at(cz, vb) + $at(cz, vc) + $at(cz, vd));
  $put(next, f, $at(bucket, b)); $put(bucket, b, f);
}
/** Light the face and drop it into its depth bucket unless it is completely off screen. */
function submitChecked(f, va, vb, vc, vd, isQuad, moving) {
  "inline";
  if (offscreen(sx, 240, va, vb, vc, vd, isQuad) == 0)
    if (offscreen(sy, 180, va, vb, vc, vd, isQuad) == 0) {
      light(f, moving);
      if (isQuad) insertQuad(f, va, vb, vc, vd); else insertTri(f, va, vb, vc);
    }
}
function faces(first, count, isQuad, moving, edge) {
  "inline";
  let f = first;
  $repeat(count, () => {
    if ($at(fnx, f) * ex + $at(fny, f) * ey + $at(fnz, f) * ez > $at(fnd, f)) {
      if (edge) {
        const va = $at(fa, f), vb = $at(fb, f), vc = $at(fc, f), vd = $at(fd, f);
        submitChecked(f, va, vb, vc, vd, isQuad, moving);
      } else {
        light(f, moving);
        if (isQuad) insertQuad(f, $at(fa, f), $at(fb, f), $at(fc, f), $at(fd, f)); else insertTri(f, $at(fa, f), $at(fb, f), $at(fc, f));
      }
    }
    f += 1;
  });
}
function safeCorner(v) {
  "inline";
  if ($at(cz, v) < SAFE_NEAR) near = 1;
  else if (Math.abs($at(sx, v)) > 900) near = 1;
  else if (Math.abs($at(sy, v)) > 900) near = 1;
}
function facesNear(first, count, isQuad, moving) {
  "inline";
  let f = first;
  $repeat(count, () => {
    if ($at(fnx, f) * ex + $at(fny, f) * ey + $at(fnz, f) * ez > $at(fnd, f)) {
      near = 0;
      const va = $at(fa, f), vb = $at(fb, f), vc = $at(fc, f), vd = $at(fd, f);
      safeCorner(va); safeCorner(vb); safeCorner(vc);
      if (isQuad) safeCorner(vd);
      if (near == 1) { light(f, moving); clipFace(f); }
      else submitChecked(f, va, vb, vc, vd, isQuad, moving);
    }
    f += 1;
  });
}
function transform(first, count, r1, r2, r3, r4, r5, r6, r7, r8, r9, tx, ty, tz) {
  "inline";
  let i = first, z = 0;
  $repeat(count, () => {
    z = $at(vx, i) * r7 + $at(vy, i) * r8 + $at(vz, i) * r9 + tz;
    $put(cz, i, z);
    $put(sx, i, ($at(vx, i) * r1 + $at(vy, i) * r2 + $at(vz, i) * r3 + tx) / z);
    $put(sy, i, ($at(vx, i) * r4 + $at(vy, i) * r5 + $at(vz, i) * r6 + ty) / z);
    i += 1;
  });
}
function emitFaces(g, moving, zc, R, border) {
  "inline";
  // g: which version of the mesh to draw (far objects use simpler ones)
  if (zc - R > SAFE_NEAR) {
    if (border) { faces($at(oT0, g), $at(oTN, g), false, moving, true); faces($at(oQ0, g), $at(oQN, g), true, moving, true); }
    else { faces($at(oT0, g), $at(oTN, g), false, moving, false); faces($at(oQ0, g), $at(oQN, g), true, moving, false); }
  } else { facesNear($at(oT0, g), $at(oTN, g), false, moving); facesNear($at(oQ0, g), $at(oQN, g), true, moving); }
}

/** Ease the light on a movable object towards what the baked light grid says about the place where it is. */
function probe(o) {
  "inline";
  let ix = Math.floor(($at(oX, o) - PX0) / PCELL), iy = Math.floor(($at(oY, o) - PY0) / PCELL), iz = Math.floor(($at(oZ, o) - PZ0) / PCELL);
  if (ix < 0) ix = 0; else if (ix > PNX - 1) ix = PNX - 1;
  if (iy < 0) iy = 0; else if (iy > PNY - 1) iy = PNY - 1;
  if (iz < 0) iz = 0; else if (iz > PNZ - 1) iz = PNZ - 1;
  const p = (iy * PNZ + iz) * PNX + ix + 1;
  let k = 0.25;
  if (time < 0.3) k = 1;
  $put(oPO, o, $at(oPO, o) + ($at(pO, p) - $at(oPO, o)) * k);
  $put(oPX, o, $at(oPX, o) + ($at(pX, p) - $at(oPX, o)) * k);
  $put(oPY, o, $at(oPY, o) + ($at(pY, p) - $at(oPY, o)) * k);
  $put(oPZ, o, $at(oPZ, o) + ($at(pZ, p) - $at(oPZ, o)) * k);
}

function render() {
  // camera matrix, rows already multiplied by the focal length
  F = 240 / $tan(camFov / 2);
  const cp = $cos(camPitch), sp = $sin(camPitch), cy = $cos(camYaw), sy_ = $sin(camYaw);
  m1 = cy * F; m3 = -sy_ * F;
  m4 = -sy_ * sp * F; m5 = cp * F; m6 = -cy * sp * F;
  m7 = sy_ * cp; m8 = sp; m9 = cy * cp;
  const kx = Math.sqrt(F * F + 57600), ky = Math.sqrt(F * F + 32400);
  const w1 = -(m1 * camX + m3 * camZ), w2 = -(m4 * camX + m5 * camY + m6 * camZ), w3 = -(m7 * camX + m8 * camY + m9 * camZ);
  nv = NV; nf = NF; drawn = 0;

  let count = NOBJ, from = 0, o = 0;
  if (PVS) {
    // the part of the level where the camera is knows which objects are not behind a wall; outside: draw everything
    const ix = Math.floor((camX - VX0) / VCELL), iy = Math.floor((camY - VY0) / VCELL), iz = Math.floor((camZ - VZ0) / VCELL);
    let row = 1;
    if (ix >= 0) if (ix < VNX) if (iy >= 0) if (iy < VNY) if (iz >= 0) if (iz < VNZ) row = $at(visRow, (iy * VNZ + iz) * VNX + ix + 1);
    from = $at(visFrom, row); count = $at(visCount, row);
  }
  for (let k = 1; k <= count; k++) {
    if (PVS) o = $at(visIds, from + k); else o = k;
    if ($at(oVis, o)) {
      const px = $at(oX, o) - camX, py = $at(oY, o) - camY, pz = $at(oZ, o) - camZ;
      const zc = m7 * px + m8 * py + m9 * pz;
      let R = $at(oR, o);
      if ($at(oDyn, o)) {
        let s = Math.abs($at(oSX, o));
        if (Math.abs($at(oSY, o)) > s) s = Math.abs($at(oSY, o));
        if (Math.abs($at(oSZ, o)) > s) s = Math.abs($at(oSZ, o));
        R *= s;
      }
      if (zc > NEAR - R) if (zc - R < camFar) if (R * F > 0.8 * zc) { // in front, near enough, bigger than a pixel
        const xc = Math.abs(m1 * px + m3 * pz);
        if (xc - R * kx < 240 * zc) {
          const yc = Math.abs(m4 * px + m5 * py + m6 * pz);
          if (yc - R * ky < 180 * zc) {
            const border = xc + R * kx > 240 * zc || yc + R * ky > 180 * zc;
            lo = $at(oLayer, o);
            let g = o;
            if (LODS) if (zc > $at(oFar1, o)) { g = $at(oLod, o); if (zc > $at(oFar2, o)) g += 1; }
            if ($at(oDyn, o)) {
              const cx1 = $cos($at(oRX, o)), sx1 = $sin($at(oRX, o)), cy1 = $cos($at(oRY, o)), sy1 = $sin($at(oRY, o)), cz1 = $cos($at(oRZ, o)), sz1 = $sin($at(oRZ, o));
              const r1 = cy1 * cz1 - sy1 * sx1 * sz1, r2 = -cy1 * sz1 - sy1 * sx1 * cz1, r3 = sy1 * cx1;
              const r4 = cx1 * sz1, r5 = cx1 * cz1, r6 = sx1;
              const r7 = -sy1 * cz1 - cy1 * sx1 * sz1, r8 = sy1 * sz1 - cy1 * sx1 * cz1, r9 = cy1 * cx1;
              const s1 = $at(oSX, o), s2 = $at(oSY, o), s3 = $at(oSZ, o);
              a1 = (m1 * r1 + m3 * r7) * s1; a2 = (m1 * r2 + m3 * r8) * s2; a3 = (m1 * r3 + m3 * r9) * s3;
              a4 = (m4 * r1 + m5 * r4 + m6 * r7) * s1; a5 = (m4 * r2 + m5 * r5 + m6 * r8) * s2; a6 = (m4 * r3 + m5 * r6 + m6 * r9) * s3;
              a7 = (m7 * r1 + m8 * r4 + m9 * r7) * s1; a8 = (m7 * r2 + m8 * r5 + m9 * r8) * s2; a9 = (m7 * r3 + m8 * r6 + m9 * r9) * s3;
              b1 = m1 * px + m3 * pz; b2 = m4 * px + m5 * py + m6 * pz; b3 = zc;
              // eye and sun in object space: every face test becomes a single dot product
              ex = -(px * r1 + py * r4 + pz * r7) / s1; ey = -(px * r2 + py * r5 + pz * r8) / s2; ez = -(px * r3 + py * r6 + pz * r9) / s3;
              if (PROBES) {
                probe(o);
                lx = $at(oPX, o) * r1 + $at(oPY, o) * r4 + $at(oPZ, o) * r7; ly = $at(oPX, o) * r2 + $at(oPY, o) * r5 + $at(oPZ, o) * r8; lz = $at(oPX, o) * r3 + $at(oPY, o) * r6 + $at(oPZ, o) * r9;
                glo = $at(oPO, o);
              } else {
              lx = sunX * r1 + sunY * r4 + sunZ * r7; ly = sunX * r2 + sunY * r5 + sunZ * r8; lz = sunX * r3 + sunY * r6 + sunZ * r9;
              }
              mat = $at(oMat, o);
              transform($at(oV0, g), $at(oVN, g), a1, a2, a3, a4, a5, a6, a7, a8, a9, b1, b2, b3);
              emitFaces(g, true, zc, R, border);
            } else {
              ex = camX; ey = camY; ez = camZ;
              // already in world space: the camera matrix is enough (and it never tilts, so x ignores height)
              transform($at(oV0, g), $at(oVN, g), m1, 0, m3, m4, m5, m6, m7, m8, m9, w1, w2, w3);
              emitFaces(g, false, zc, R, border);
            }
          }
        }
      }
    }
  }

  $clear();
  if (SKY) {
    // sky gradient that follows the horizon
    const h = F * $tan(camPitch);
    $size(SKY_STEP + 2);
    for (let i = 1; i <= SKY_BANDS; i++) {
      const yy = SKY_STEP * (i - 0.5) - h;
      if (Math.abs(yy) < 180 + SKY_STEP) { $color($at(sky, i)); $goto(-240, yy); $down(); $goto(240, yy); $up(); }
    }
  }
  let f = 0, fog = 0;
  for (let i = 1; i <= NBUCKETS; i++) if ($at(bucket, i)) {
    f = $at(bucket, i); $put(bucket, i, 0);
    fog = $at(fogOf, i);
    $until(f < 1, () => {
      $color($at(ramp, $at(shade, f) + fog));
      if ($at(fd, f)) fillQuad($at(sx, $at(fa, f)), $at(sy, $at(fa, f)), $at(sx, $at(fb, f)), $at(sy, $at(fb, f)), $at(sx, $at(fc, f)), $at(sy, $at(fc, f)), $at(sx, $at(fd, f)), $at(sy, $at(fd, f)));
      else fillTri($at(sx, $at(fa, f)), $at(sy, $at(fa, f)), $at(sx, $at(fb, f)), $at(sy, $at(fb, f)), $at(sx, $at(fc, f)), $at(sy, $at(fc, f)));
      drawn += 1;
      f = $at(next, f);
    });
  }
}

// ------------------------------------------------------------------ gameplay helpers
function moveForward(o, d) {
  $put(oX, o, $at(oX, o) + d * $sin($at(oRY, o)));
  $put(oZ, o, $at(oZ, o) + d * $cos($at(oRY, o)));
}
function moveRight(o, d) {
  $put(oX, o, $at(oX, o) + d * $cos($at(oRY, o)));
  $put(oZ, o, $at(oZ, o) - d * $sin($at(oRY, o)));
}
function distanceTo(o, p) {
  const dx = $at(oX, o) - $at(oX, p), dy = $at(oY, o) - $at(oY, p), dz = $at(oZ, o) - $at(oZ, p);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function lookAt(o, x, y, z) {
  const dx = x - $at(oX, o), dy = y - $at(oY, o), dz = z - $at(oZ, o);
  $put(oRY, o, $atan2(dx, dz)); $put(oRX, o, $atan2(dy, Math.sqrt(dx * dx + dz * dz)));
}
function cameraLookAt(x, y, z) {
  const dx = x - camX, dy = y - camY, dz = z - camZ;
  camYaw = $atan2(dx, dz); camPitch = $atan2(dy, Math.sqrt(dx * dx + dz * dz));
}
function cameraFollow(o, dist, height, smooth) {
  let k = 1;
  if (smooth > 0) k = 1 - Math.exp(-dt * smooth);
  camX += ($at(oX, o) - dist * $sin($at(oRY, o)) - camX) * k;
  camZ += ($at(oZ, o) - dist * $cos($at(oRY, o)) - camZ) * k;
  camY += ($at(oY, o) + height - camY) * k;
  cameraLookAt($at(oX, o), $at(oY, o) + height * 0.4, $at(oZ, o));
}
function overlap(list, half, off, scale, o, s) {
  "inline";
  return Math.abs($at(list, o) + $at(off, o) * $at(scale, o) - $at(list, s) - $at(off, s) * $at(scale, s)) < $at(half, o) * $at(scale, o) + $at(half, s) * $at(scale, s) - 0.0001;
}
function touches(o, p) {
  let r = 0;
  if ($at(oVis, o)) if ($at(oVis, p))
    if (overlap(oX, hX, cX, oSX, o, p)) if (overlap(oY, hY, cY, oSY, o, p)) if (overlap(oZ, hZ, cZ, oSZ, o, p)) r = 1;
  return r;
}
/** Push o out of solid s along one axis after moving by d. */
function solveAxis(list, half, off, scale, o, d) {
  "inline";
  let hit = 0;
  for (let i = 1; i <= near_ids.length; i++) {
    const s = $at(near_ids, i);
    if (overlap(oX, hX, cX, oSX, o, s)) if (overlap(oY, hY, cY, oSY, o, s)) if (overlap(oZ, hZ, cZ, oSZ, o, s)) {
      hit = 1;
      const e = $at(half, o) * $at(scale, o) + $at(half, s) * $at(scale, s);
      const c = $at(list, s) + $at(off, s) * $at(scale, s) - $at(off, o) * $at(scale, o);
      if (d > 0) $put(list, o, c - e); else $put(list, o, c + e);
    }
  }
  return hit;
}
/** Move with sliding collisions against every solid object. Returns true if something was hit. */
function moveAndSlide(o, dx, dy, dz) {
  near_ids.length = 0;
  const rx = $at(hX, o) * $at(oSX, o) + Math.abs(dx), ry = $at(hY, o) * $at(oSY, o) + Math.abs(dy), rz = $at(hZ, o) * $at(oSZ, o) + Math.abs(dz);
  const x = $at(oX, o) + $at(cX, o) * $at(oSX, o), y = $at(oY, o) + $at(cY, o) * $at(oSY, o), z = $at(oZ, o) + $at(cZ, o) * $at(oSZ, o);
  for (let i = 1; i <= NSOLID; i++) {
    const s = $at(solids, i);
    if (Math.abs(x - $at(oX, s) - $at(cX, s) * $at(oSX, s)) < rx + $at(hX, s) * $at(oSX, s))
      if (Math.abs(z - $at(oZ, s) - $at(cZ, s) * $at(oSZ, s)) < rz + $at(hZ, s) * $at(oSZ, s))
        if (Math.abs(y - $at(oY, s) - $at(cY, s) * $at(oSY, s)) < ry + $at(hY, s) * $at(oSY, s))
          if ($at(oVis, s)) if (s != o) near_ids.push(s);
  }
  let hits = 0;
  $put(oX, o, $at(oX, o) + dx); if (near_ids.length > 0) hits += solveAxis(oX, hX, cX, oSX, o, dx);
  $put(oZ, o, $at(oZ, o) + dz); if (near_ids.length > 0) hits += solveAxis(oZ, hZ, cZ, oSZ, o, dz);
  $put(oY, o, $at(oY, o) + dy);
  let floor = 0;
  if (near_ids.length > 0) floor = solveAxis(oY, hY, cY, oSY, o, dy);
  hits += floor;
  $put(oGround, o, 0);
  if (floor > 0) if (dy < 0) $put(oGround, o, 1);
  return hits > 0;
}

// ------------------------------------------------------------------ HUD (stroke font, drawn with the pen)
function hudText(text, x, y, size, color) {
  $color(color);
  const s = size / 6;
  $size(Math.max(1.4, s * 0.9));
  let cx = x;
  for (let i = 1; i <= $len(text); i++) {
    const g = $indexOf(glyphs, $letter(text, i));
    if (g > 0) {
      let p = $at(glyphAt, g);
      $repeat($at(glyphAt, g + 1) - p, () => {
        if ($at(strokeX, p) < 0) $up();
        else { $goto(cx + $at(strokeX, p) * s, y + $at(strokeY, p) * s); $down(); }
        p += 1;
      });
      $up();
    }
    cx += 6 * s;
  }
}
function hudRect(x, y, w, h, color) { $color(color); quad(x, y, x + w, y, x + w, y + h, x, y + h); }
function hudBar(x, y, w, h, value, color, back) {
  hudRect(x, y, w, h, back);
  let v = value;
  if (v > 1) v = 1;
  if (v > 0.01) hudRect(x + 2, y + 2, (w - 4) * v, h - 4, color);
}
`;
