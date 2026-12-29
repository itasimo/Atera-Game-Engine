// The 3D engine that ships inside every exported game.
//
// It is written in the same JavaScript dialect as user scripts and goes through the same compiler, so what you
// read here is what ends up as Scratch blocks. `$name(...)` calls are thin intrinsics for single Scratch blocks.
// $at / $put index lists from 1, exactly like Scratch does.
//
// Pipeline, per frame:
//   1. a tree of planes prepared at export gives the objects from the nearest to the farthest (see order.js)
//   2. bounding-sphere frustum culling per object
//   3. back-face culling with precomputed planes in object space (once per group of coplanar faces)
//   4. visible faces are added to a queue. Only the ones of hollow or touching objects are sorted by distance first,
//      with logarithmic buckets (linked lists, depth read from a table)
//   5. the queue is walked backwards, far → near, and faces are filled with concentric pen rings
import { zoneRuntime } from './zones.js';
import { attachRuntime } from './attach.js';
import { skyRuntime } from './sky.js';
import { uiRuntime } from './screens.js';
import { reachPolygon } from './camera.js';
import { soundRuntime } from './sound.js';
import { hueRuntime } from './hues.js';
import { spriteRuntime } from './sprites.js';
import { particleRuntime } from './particles.js';
import { physicsRuntime, turnRuntime } from './physics.js';

// movable objects of zones that are away are not even looked at
export default zoneRuntime('$put(tOff, p, 1 - on);', 'zDirty = 1;').replace(/function setCeiling[^]*$/, '') + attachRuntime + turnRuntime + physicsRuntime(false) + skyRuntime + uiRuntime + reachPolygon + soundRuntime + hueRuntime('if (w == 0) $put(shade, f, c); else if (w == 1) $put(fmat, f, c); else if (w == 2) $put(kImp, f, c); else $put(oImp, f, c);') + spriteRuntime + particleRuntime(false) + String.raw`
let F = 0, near = 0;
let m1 = 0, m3 = 0, m4 = 0, m5 = 0, m6 = 0, m7 = 0, m8 = 0, m9 = 0;
let a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0, a8 = 0, a9 = 0, b1 = 0, b2 = 0, b3 = 0;
let ex = 0, ey = 0, ez = 0, lx = 0, ly = 0, lz = 0, mat = 0, glo = 0;
let w1 = 0, w2 = 0, w3 = 0;
// the camera never tilts sideways, so y' = depth * hor + height * tall: how high a corner is on the screen comes from its depth and its height only
let hor = 0, tall = 0;
// costume numbers, kept in variables: a number written in the block is a text for Scratch, that looks for a costume with that name
let none = 1, zDirty = 0, nmov = 0;
let at_ = 0, rowIds = 0;
let nv = 0, nf = 0, b = 0, drawn = 0;
let nq = 0, haze_ = 0, foggy = 0, clear = 0, direct = 0, least = 0, most = 0, nt = 0, tick = 0;
let lampKey = '', born = 0;
let polyX = [], polyY = [], polyZ = [];
let near_ids = [];
let underId = 0, attDone = 0, falls_ = 0;
let wideX = 0, wideY = 0, mist = 0, ox = 0, oy = 0, oz = 0, off = 0, pal = 0, hand = 1, lr = 0, lg = 0, lb = 0;

function reset() {
  for (let i = 1; i <= NOBJ; i++) {
    $put(oX, i, $at(iX, i)); $put(oY, i, $at(iY, i)); $put(oZ, i, $at(iZ, i));
    $put(oRX, i, $at(iRX, i)); $put(oRY, i, $at(iRY, i)); $put(oRZ, i, $at(iRZ, i));
    $put(oSX, i, $at(iSX, i)); $put(oSY, i, $at(iSY, i)); $put(oSZ, i, $at(iSZ, i));
    $put(oVis, i, $at(iVis, i)); $put(oMat, i, 0); $put(oGround, i, 0); $put(oLive, i, $at(iLive, i));
    if (ROUND) { $put(oUX, i, 1e9); $put(oUS, i, 0); }
    if (SPRITES) $put(oPic, i, $at(iPic, i));
    if (DYN) { $put(oPow, i, $at(iPow, i)); $put(oLC, i, $at(iLC, i)); }
  }
  for (let i = 1; i <= NB; i++) $put(bucket, i, 0);
  for (let i = 1; i <= tHas.length; i++) $put(tHas, i, 0);
  if (ZONES) { for (let i = 1; i <= tOff.length; i++) $put(tOff, i, 0); zoneReset(); zDirty = 1; }
  if (BODIES) physicsReset();
  if (TURNS) for (let i = 1; i <= tuS.length; i++) $put(tuS, i, 0);
  if (SKY) skyReset();
  if (ATT) attachReset();
  if (GROUNDS) for (let i = 1; i <= NOBJ; i++) $put(oBase, i, 0);
  if (VOICES) soundReset();
  if (HUES) hueReset();
  if (PARTS) partsReset();
  for (let i = 1; i <= oAt.length; i++) $put(oAt, i, 0);
  view = 1; sameF = 0; held = 0; folO = 0;
  tick = 0; born = 0;
  lampKey = 'new';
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
    $until(r * t < 1.1, () => {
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
      // how the corners move when the outline is inset by 1; along an edge that is the cotangent of the half angle
      const vx1 = (ux1 - ux4) / c1, vy1 = (uy1 - uy4) / c1, vx2 = (ux2 - ux1) / c2, vy2 = (uy2 - uy1) / c2;
      const vx3 = (ux3 - ux2) / c3, vy3 = (uy3 - uy2) / c3, vx4 = (ux4 - ux3) / c4, vy4 = (uy4 - uy3) / c4;
      const q1 = vx1 * ux1 + vy1 * uy1, q2 = vx2 * ux2 + vy2 * uy2, q3 = vx3 * ux3 + vy3 * uy3, q4 = vx4 * ux4 + vy4 * uy4;
      if (L1 > d * (q1 + q2)) if (L2 > d * (q2 + q3)) if (L3 > d * (q3 + q4)) if (L4 > d * (q4 + q1)) {
        ok = 1;
        if (d > 1.45) {
          let q = q1;
          if (q2 > q) q = q2;
          if (q3 > q) q = q3;
          if (q4 > q) q = q4;
          const k = 0.5 - 0.5 / Math.sqrt(1 + q * q);
          $until(d < 1.45, () => {
            $size(2 * d + 1);
            const px = x1 + d * vx1, py = y1 + d * vy1;
            $goto(px, py); $down();
            $goto(x2 + d * vx2, y2 + d * vy2);
            $goto(x3 + d * vx3, y3 + d * vy3);
            $goto(x4 + d * vx4, y4 + d * vy4);
            $goto(px, py);
            d *= k;
          });
          if (d < 1) d = 1;
        }
        // last ring: 0.9 px over the border, and as wide as what is left inside
        $size(2 * d + 1);
        d -= 0.4;
        const px = x1 + d * vx1, py = y1 + d * vy1;
        $goto(px, py); $down();
        $goto(x2 + d * vx2, y2 + d * vy2);
        $goto(x3 + d * vx3, y3 + d * vy3);
        $goto(x4 + d * vx4, y4 + d * vy4);
        $goto(px, py);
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
let base = 0, outN = 0, outL = 0, outR = 0, outB = 0, outT = 0;
/** Cut the polygon, whose corners come after "base" in the lists: the new one is written after it. */
function clipPlane(A, B, C, D) {
  "inline";
  const n = polyX.length;
  let i = base, j = n, dj = $at(polyX, n) * A + $at(polyY, n) * B + $at(polyZ, n) * C + D;
  $repeat(n - base, () => {
    i += 1;
    const di = $at(polyX, i) * A + $at(polyY, i) * B + $at(polyZ, i) * C + D;
    if ((di > 0) != (dj > 0)) {
      const t = dj / (dj - di);
      polyX.push($at(polyX, j) + t * ($at(polyX, i) - $at(polyX, j)));
      polyY.push($at(polyY, j) + t * ($at(polyY, i) - $at(polyY, j)));
      polyZ.push($at(polyZ, j) + t * ($at(polyZ, i) - $at(polyZ, j)));
    }
    if (di > 0) { polyX.push($at(polyX, i)); polyY.push($at(polyY, i)); polyZ.push($at(polyZ, i)); }
    dj = di; j = i;
  });
  base = n;
}
/** z: depth, as a position in the tables. Faces of a solid object never cover each other: they need no sorting. */
function where(z) {
  "inline";
  if (direct) { if (FOG) if (foggy) haze_ = $at(hazeAt, z); }
  else { b = $at(depth, z); if (b < least) least = b; if (b > most) most = b; }
}
function enqueue(f) {
  "inline";
  if (direct) { nq += 1; $put(queue, nq, f); if (FOG) $put(haze, nq, haze_); }
  else { $put(next, f, $at(bucket, b)); $put(bucket, b, f); if (WIDE) $put(crisp, f, clear); }
}
function loadCorner(v) {
  "inline";
  const z = $at(cz, v), x = $at(sx, v) * z, y = $at(sy, v) * z;
  polyX.push(x); polyY.push(y); polyZ.push(z);
  if (z <= NEAR) outN += 1;
  if (x + 250 * z <= 0) outL += 1;
  if (250 * z - x <= 0) outR += 1;
  if (y + 190 * z <= 0) outB += 1;
  if (190 * z - y <= 0) outT += 1;
}
function clipFace(f) {
  polyX.length = 0; polyY.length = 0; polyZ.length = 0;
  base = 0; outN = 0; outL = 0; outR = 0; outB = 0; outT = 0;
  loadCorner($at(fa, f)); loadCorner($at(fb, f)); loadCorner($at(fc, f));
  if ($at(fd, f) > 0) loadCorner($at(fd, f));
  // a side with all the corners inside cuts nothing, and one with all of them outside leaves nothing
  let n = polyX.length;
  if (outN < n && outL < n && outR < n && outB < n && outT < n) {
  if (outN) clipPlane(0, 0, 1, -NEAR);
  if (outL) clipPlane(1, 0, 250, 0);
  if (outR) clipPlane(-1, 0, 250, 0);
  if (outB) clipPlane(0, 1, 190, 0);
  if (outT) clipPlane(0, -1, 190, 0);
  }
  else base = n;
  n = polyX.length - base;
  if (n > 2) {
    if (nv + n < VMAX) if (nf + 4 < FMAX) {
      let z = 0;
      for (let i = 1; i <= n; i++) {
        const w = $at(polyZ, base + i);
        z += w;
        $put(sx, nv + i, $at(polyX, base + i) / w);
        $put(sy, nv + i, $at(polyY, base + i) / w);
      }
      where(z / n * DEPTH1 + 1);
      let i = 2, r = 0; const f0 = nf + 1;
      while (i < n) {
        nf += 1; if (TEX) $put(tex, nf, 0);
        $put(fa, nf, nv + 1); $put(fb, nf, nv + i); $put(fc, nf, nv + i + 1);
        if (i + 1 < n) $put(fd, nf, nv + i + 2); else $put(fd, nf, 0);
        $put(shade, nf, $at(shade, f));
        if (DYN) $put(dyn, nf, $at(dyn, f));
        enqueue(nf);
        i += 2;
      }
      if (TEX) if ($at(tex, f)) { if (direct) $put(tex, f0, $at(tex, f)); else $put(tex, nf, $at(tex, f)); } // on the piece that is painted last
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
  if (FOG ? foggy || direct == 0 : direct == 0) where(($at(cz, va) + $at(cz, vb) + $at(cz, vc)) * DEPTH3);
  enqueue(f);
}
function insertQuad(f, va, vb, vc, vd) {
  "inline";
  if (FOG ? foggy || direct == 0 : direct == 0) where(($at(cz, va) + $at(cz, vb) + $at(cz, vc) + $at(cz, vd)) * DEPTH4);
  enqueue(f);
}
/** Light the face and queue it unless it is completely off screen. */
function submitChecked(f, va, vb, vc, vd, isQuad, moving) {
  "inline";
  if (offscreen(sx, 240, va, vb, vc, vd, isQuad) == 0)
    if (offscreen(sy, 180, va, vb, vc, vd, isQuad) == 0) {
      light(f, moving);
      if (isQuad) insertQuad(f, va, vb, vc, vd); else insertTri(f, va, vb, vc);
    }
}
function face(f, isQuad, moving, edge, seen) {
  "inline";
  if (seen || $at(fnx, f) * ex + $at(fny, f) * ey + $at(fnz, f) * ez > $at(fnd, f)) {
    if (edge) {
      const va = $at(fa, f), vb = $at(fb, f), vc = $at(fc, f), vd = $at(fd, f);
      submitChecked(f, va, vb, vc, vd, isQuad, moving);
    } else {
      light(f, moving);
      if (isQuad) insertQuad(f, $at(fa, f), $at(fb, f), $at(fc, f), $at(fd, f)); else insertTri(f, $at(fa, f), $at(fb, f), $at(fc, f));
    }
  }
}
function faces(first, count, isQuad, moving, edge, seen) {
  "inline";
  let f = first;
  $repeat(count, () => { face(f, isQuad, moving, edge, seen); f += 1; });
}
/** The same for a list of faces, that starts at at_ + 1. */
function facesOf(count, isQuad, edge, seen) {
  "inline";
  $repeat(count, () => { at_ += 1; const f = $at(vset, at_); face(f, isQuad, false, edge, seen); });
}
function safeCorner(v) {
  "inline";
  if ($at(cz, v) < SAFE_NEAR) near = 1;
  else if (Math.abs($at(sx, v)) > 900) near = 1;
  else if (Math.abs($at(sy, v)) > 900) near = 1;
}
function faceNear(f, isQuad, moving, seen) {
  "inline";
  if (seen || $at(fnx, f) * ex + $at(fny, f) * ey + $at(fnz, f) * ez > $at(fnd, f)) {
    near = 0;
    const va = $at(fa, f), vb = $at(fb, f), vc = $at(fc, f), vd = $at(fd, f);
    safeCorner(va); safeCorner(vb); safeCorner(vc);
    if (isQuad) safeCorner(vd);
    if (near == 1) { light(f, moving); clipFace(f); }
    else submitChecked(f, va, vb, vc, vd, isQuad, moving);
  }
}
function facesNear(first, count, isQuad, moving, seen) {
  "inline";
  let f = first;
  $repeat(count, () => { faceNear(f, isQuad, moving, seen); f += 1; });
}
function facesNearOf(count, isQuad, seen) {
  "inline";
  $repeat(count, () => { at_ += 1; const f = $at(vset, at_); faceNear(f, isQuad, false, seen); });
}
/** Corners that are already in world space, or of an object that is not tilted: x has no height in it, y nothing else. */
function upright(first, count, r1, r3, r5, r7, r8, r9, tx, ty, tz) {
  "inline";
  let i = first, z = 0;
  $repeat(count, () => {
    z = $at(vx, i) * r7 + $at(vy, i) * r8 + $at(vz, i) * r9 + tz;
    $put(cz, i, z);
    $put(sx, i, ($at(vx, i) * r1 + $at(vz, i) * r3 + tx) / z);
    $put(sy, i, ($at(vy, i) * r5 + ty) / z + hor);
    i += 1;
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
// view: a number for each place of the camera. held: for how many frames it has been still. kept: the corners of this object are already where they have to be
let folO = 0, folX = 0, folY = 0, folZ = 0; // who camera.follow follows, and where it was
let view = 0, held = 0, kept = 0, sameX = 0, sameY = 0, sameZ = 0, sameYaw = 0, samePitch = 0, sameF = 0;
/** Project a list of corners of a static object, unless the camera and the object are where they were when it was done. */
function corners() {
  if (kept) { at_ += 1; at_ += $at(vset, at_) * 2 + 1; at_ += $at(vset, at_); }
  else {
  // two at a time where they are one above the other: only their heights are different
  at_ += 1;
  $repeat($at(vset, at_), () => {
    const i = $at(vset, at_ + 1), across = $at(vx, i) * m1 + $at(vz, i) * m3 + w1, away = $at(vx, i) * m7 + $at(vz, i) * m9 + w3, z = $at(vy, i) * m8 + away;
    at_ += 2;
    $put(cz, i, z);
    $put(sx, i, across / z);
    $put(sy, i, ($at(vy, i) * tall + w2) / z + hor);
    const j = $at(vset, at_), y = $at(vy, j) * m8 + away;
    $put(cz, j, y);
    $put(sx, j, across / y);
    $put(sy, j, ($at(vy, j) * tall + w2) / y + hor);
  });
  at_ += 1;
  $repeat($at(vset, at_), () => {
    at_ += 1;
    const i = $at(vset, at_), z = $at(vx, i) * m7 + $at(vy, i) * m8 + $at(vz, i) * m9 + w3;
    $put(cz, i, z);
    $put(sx, i, ($at(vx, i) * m1 + $at(vz, i) * m3 + w1) / z);
    $put(sy, i, ($at(vy, i) * tall + w2) / z + hor);
  });
  }
}
/** Draw only the faces of a static object that the part of the level where the camera is can see (written by hidden() in bake.js). */
function emitSet(p, close, border) {
  "inline";
  at_ = p;
  corners();
  at_ += 1; if (close) facesNearOf($at(vset, at_), false, false); else facesOf($at(vset, at_), false, border, false);
  at_ += 1; if (close) facesNearOf($at(vset, at_), true, false); else facesOf($at(vset, at_), true, border, false);
  if (GROUPS) {
    at_ += 1;
    $repeat($at(vset, at_), () => {
      const f0 = $at(vset, at_ + 1);
      at_ += 2;
      if ($at(fnx, f0) * camX + $at(fny, f0) * camY + $at(fnz, f0) * camZ > $at(fnd, f0)) {
        corners();
        at_ += 1; if (close) facesNearOf($at(vset, at_), true, true); else facesOf($at(vset, at_), true, border, true);
      } else at_ += $at(vset, at_);
    });
  }
}
/** Faces on the same plane: one test for all of them, and if they look away their corners are not even projected. */
function groups(g, border, close) {
  "inline";
  let p = $at(oP0, g);
  $repeat($at(oPN, g), () => {
    const f0 = $at(pQ0, p);
    if ($at(fnx, f0) * camX + $at(fny, f0) * camY + $at(fnz, f0) * camZ > $at(fnd, f0)) {
      if (kept == 0) upright($at(pV0, p), $at(pVN, p), m1, m3, tall, m7, m8, m9, w1, w2, w3);
      if (close) facesNear(f0, $at(pQN, p), true, false, true); else faces(f0, $at(pQN, p), true, false, border, true);
    }
    p += 1;
  });
}
function emitFaces(g, moving, zc, R, border) {
  "inline";
  // g: which version of the mesh to draw (far objects use simpler ones)
  if (zc - R > SAFE_NEAR) {
    if (border) { faces($at(oT0, g), $at(oTN, g), false, moving, true, false); faces($at(oQ0, g), $at(oQN, g), true, moving, true, false); if (GROUPS) if (!moving) groups(g, true, false); }
    else { faces($at(oT0, g), $at(oTN, g), false, moving, false, false); faces($at(oQ0, g), $at(oQN, g), true, moving, false, false); if (GROUPS) if (!moving) groups(g, false, false); }
  } else { facesNear($at(oT0, g), $at(oTN, g), false, moving, false); facesNear($at(oQ0, g), $at(oQN, g), true, moving, false); if (GROUPS) if (!moving) groups(g, true, true); }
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

/**
 * Lamps that move. Only the faces that the lamp can reach from where it is are visited, and only when some lamp changed.
 * dyn holds the light added to each face as a packed color, to be summed to the baked one.
 */
function lamps() {
  let key = 0;
  for (let i = 1; i <= DYN; i++) {
    const o = $at(dL, i);
    if ($at(oVis, o)) key += i + $at(oX, o) * 1.37 + $at(oY, o) * 7.13 + $at(oZ, o) * 31.7 + $at(oRX, o) * 0.0191 + $at(oRY, o) * 0.0733 + $at(oPow, o) * 113.3 + $at(oLC, o) * 3.1;
  }
  if (key != lampKey) {
    lampKey = key;
    for (let i = 1; i <= hotF.length; i++) { $put(dyn, $at(hotF, i), 0); $put(room, $at(hotF, i), 1); }
    for (let i = 1; i <= hotO.length; i++) $put(oHot, $at(hotO, i), 0);
    hotF.length = 0; hotO.length = 0;
    for (let i = 1; i <= DYN; i++) {
      const o = $at(dL, i);
      if ($at(oVis, o)) if ($at(oPow, o) > 0) {
        const X = $at(oX, o), Y = $at(oY, o), Z = $at(oZ, o), r2 = $at(dR2, i), scale = $at(dFall, i), power = $at(oPow, o) * $at(dPow, i), color = $at(oLC, o), cone = $at(dCone, i);
        const cp = $cos($at(oRX, o)), ax = $sin($at(oRY, o)) * cp, ay = $sin($at(oRX, o)), az = $cos($at(oRY, o)) * cp;
        let ix = Math.floor((X - GX0) / GCELL), iy = Math.floor((Y - GY0) / GCELL), iz = Math.floor((Z - GZ0) / GCELL);
        if (ix < 0) ix = 0; else if (ix > GX - 1) ix = GX - 1;
        if (iy < 0) iy = 0; else if (iy > GY - 1) iy = GY - 1;
        if (iz < 0) iz = 0; else if (iz > GZ - 1) iz = GZ - 1;
        const cell = (iy * GZ + iz) * GX + ix + 1;
        let e = $at(litOAt, cell);
        $repeat($at(litON, cell), () => {
          e += 1;
          const q = $at(litO, e);
          if ($at(oHot, q) == 0) { $put(oHot, q, $at(oFine, q)); hotO.push(q); }
        });
        e = $at(litAt, cell);
        $repeat($at(litN, cell), () => {
          e += 1;
          const f = $at(litF, e); // face number, plus how much of the lamp it sees as decimals (list blocks ignore those)
          const up = $at(fnx, f) * X + $at(fny, f) * Y + $at(fnz, f) * Z - $at(fnd, f);
          if (up > 0) {
            const dx = $at(fcx, f) - X, dy = $at(fcy, f) - Y, dz = $at(fcz, f) - Z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < r2) {
              let k = up * power * $at(fall, d2 * scale + 1) * (f % 1) * 1.111;
              if (cone > -1.5) {
                // how much of the piece the cone covers: a thin beam must not fall between the centres of two pieces
                const along = dx * ax + dy * ay + dz * az;
                const c = along > 0 ? (along * $at(dTan, i) - Math.sqrt(d2 - along * along + 0.0001)) / PIECE + 0.5 : 0;
                if (c < 1) { if (c > 0) k *= c; else k = 0; }
              }
              const q = color + Math.floor(f);
              k *= $at(lGain, q);
              if (k > 0.5) {
                const most = $at(lMax, q) * $at(room, f);
                if (k > most) k = most;
                k = Math.floor(k + 0.5 * (k < most));
                if (k > 0) {
                  if ($at(room, f) == 1) hotF.push(f);
                  $put(dyn, f, $at(dyn, f) + k * $at(lStep, q));
                  $put(room, f, $at(room, f) - k / $at(lMax, q) - 0.0001);
                }
              }
            }
          }
        });
      }
    }
  }
}
/** Brightness that moving lamps add to a movable object: into glo and the direction (lx, ly, lz), in world space. */
function lampsOn(o) {
  "inline";
  for (let i = 1; i <= DYN; i++) {
    const l = $at(dL, i);
    if ($at(oVis, l)) if (l != o) {
      const dx = $at(oX, l) - $at(oX, o), dy = $at(oY, l) - $at(oY, o), dz = $at(oZ, l) - $at(oZ, o), d2 = dx * dx + dy * dy + dz * dz + 0.01;
      if (d2 < $at(dR2, i)) {
        const v = $at(inv, d2 * $at(dFall, i) + 1) * $at(dPow, i);
        let k = $at(oPow, l) * $at(fall, d2 * $at(dFall, i) + 1) / $at(inv, d2 * $at(dFall, i) + 1) * HALFL;
        if ($at(dCone, i) > -1.5) {
          const cp = $cos($at(oRX, l)), c = (-(dx * $sin($at(oRY, l)) * cp + dy * $sin($at(oRX, l)) + dz * $cos($at(oRY, l)) * cp) * v - $at(dCone, i)) * $at(dConeK, i);
          if (c < 1) { if (c > 0) k *= c; else k = 0; }
        }
        glo += k; lx += dx * v * k; ly += dy * v * k; lz += dz * v * k;
      }
    }
  }
  // stay inside the shades of the material
  if (glo > TOP - 0.5) glo = TOP - 0.5;
  const len = Math.sqrt(lx * lx + ly * ly + lz * lz);
  if (glo + len > TOP) { const k = (TOP - glo) / len; lx *= k; ly *= k; lz *= k; }
}

/** Group of movable objects that are in the same place: one by itself needs no marks around it. */
function closeGroup(start) {
  "inline";
  if (nt == start) nt -= 1;
  else if (nt == start + 1) { $put(todo, start, $at(todo, nt)); nt = start; }
  else { nt += 1; $put(todo, nt, -2); }
}
let gone = 0;
/** One static object, or a few that touch: out of view it is dropped here, and far away it becomes one stamp. Then gone = 1. */
function far(b, kx, ky) {
  "inline";
  const px = $at(kX, b) - camX, py = $at(kY, b) - camY, pz = $at(kZ, b) - camZ, R = $at(kR, b), zc = m7 * px + m8 * py + m9 * pz;
  gone = 1;
  if (zc > NEAR - R) if (zc - R < camFar) if (R * F > 0.8 * zc) {
    const x = m1 * px + m3 * pz;
    if (Math.abs(x) - R * kx < 240 * zc) {
      if ((ADAPT ? zc * detail : zc) > $at(kD, b)) {
        const y = hor * zc + tall * py;
        if (Math.abs(y) - R * ky < 180 * zc) {
          nf += 1; nv += 1;
          $put(sx, nv, x / zc); $put(sy, nv, y / zc); $put(cz, nv, zc);
          $put(fa, nf, nv); $put(fb, nf, $at(impAt, side($at(kImp, b), 0, px, py, pz))); $put(fc, nf, R * 2 * F / zc); $put(fd, nf, -1);
          if (BRIGHTS) $put(shade, nf, 0);
          nt += 1; $put(todo, nt, -9 - nf);
        }
      } else gone = 0;
    }
  }
}
const TOUCH = 0.05; // how much things may go into each other and still count as side by side
let bx = 0, by = 0, bz = 0, bd = 0, be = 0, bf = 0, cover = 0, mixed = 0, hides = 0, hidden = 0;
/** The box around a movable object: centre and half of its size. */
function box(o) {
  "inline";
  const s1 = Math.abs($at(oSX, o)), s2 = Math.abs($at(oSY, o)), s3 = Math.abs($at(oSZ, o));
  bd = $at(hX, o) * s1; be = $at(hY, o) * s2; bf = $at(hZ, o) * s3;
  bx = $at(oX, o); by = $at(oY, o) + $at(cY, o) * s2; bz = $at(oZ, o);
  if ($at(oRX, o) == 0 && $at(oRZ, o) == 0) {
    if ($at(oRY, o) != 0) if (bd != bf) { const c = Math.abs($cos($at(oRY, o))), s = Math.abs($sin($at(oRY, o))), w = bd; bd = c * w + s * bf; bf = s * w + c * bf; }
  } else { if (be > bd) bd = be; if (bf > bd) bd = bf; be = bd; bf = bd; } // tilted: as wide as its longest side
}
function boxed(o) {
  "inline";
  $put(bLX, o, bx - bd); $put(bHX, o, bx + bd); $put(bLY, o, by - be); $put(bHY, o, by + be); $put(bLZ, o, bz - bf); $put(bHZ, o, bz + bf);
}
/** One axis on which two boxes may be apart. From the side of the camera only one of them can cover the other; from between them, none. */
function apart(lo, hi, m, s, c) {
  "inline";
  if ($at(lo, s) > $at(hi, m) - TOUCH) { if (c > $at(lo, s)) hides = 0; else { hidden = 0; if (c > $at(hi, m)) hides = 0; } }
  else if ($at(lo, m) > $at(hi, s) - TOUCH) { if (c < $at(hi, s)) hides = 0; else { hidden = 0; if (c < $at(lo, m)) hides = 0; } }
}
let gap = 0;
function gapOf(lo, hi, m, s, c) {
  "inline";
  if ($at(lo, s) - $at(hi, m) > gap) { gap = $at(lo, s) - $at(hi, m); if (c > $at(lo, s)) cover = -1; else cover = 1; }
  if ($at(lo, m) - $at(hi, s) > gap) { gap = $at(lo, m) - $at(hi, s); if (c < $at(hi, s)) cover = -1; else cover = 1; }
}
/** cover: 1 if object m can cover s, -1 if s can cover m, 0 if neither. mixed: their boxes go into each other. */
function covers(m, s) {
  hides = 1; hidden = 1;
  apart(bLX, bHX, m, s, camX);
  if (hides + hidden) apart(bLZ, bHZ, m, s, camZ);
  if (hides + hidden) apart(bLY, bHY, m, s, camY);
  cover = hides - hidden; mixed = hides * hidden;
  if (mixed) {
    // the side where they are least inside each other; for a ramp or a turned box, one of its real sides
    gap = -1e9;
    gapOf(bLX, bHX, m, s, camX); gapOf(bLZ, bHZ, m, s, camZ); gapOf(bLY, bHY, m, s, camY);
    let q = $at(sP, s);
    $repeat($at(sN, s), () => {
      q += 1;
      const u = $at(qX, q), v = $at(qY, q), w = $at(qZ, q), d = $at(qD, q),
        g = (u * ($at(bLX, m) + $at(bHX, m)) + v * ($at(bLY, m) + $at(bHY, m)) + w * ($at(bLZ, m) + $at(bHZ, m)) - Math.abs(u) * ($at(bHX, m) - $at(bLX, m)) - Math.abs(v) * ($at(bHY, m) - $at(bLY, m)) - Math.abs(w) * ($at(bHZ, m) - $at(bLZ, m))) / 2 - d;
      if (g > gap) { gap = g; if (u * camX + v * camY + w * camZ > d) cover = 1; else cover = -1; }
    });
  }
}
const moved = [];
/** Put an object in "todo" after what covers it and before what it covers. Only what comes after start can do either. */
function between(m, start) {
  let i = start, front = 0, back = 0, open = 0, join = 0;
  const zc = m7 * ($at(oX, m) - camX) + m8 * ($at(oY, m) - camY) + m9 * ($at(oZ, m) - camZ);
  $until(i >= nt || join > 0, () => {
    i += 1;
    const s = $at(todo, i);
    if (s > 0) {
      covers(m, s);
      if (mixed && (open || $at(oDyn, s))) join = i; // parts of one thing: their faces are sorted together
      else if (cover < 0) front = i; else if (cover > 0) if (back == 0) back = i;
    } else if (s == -1) open = 1; else if (s == -2) open = 0;
    else if ($at(cz, $at(fa, -9 - s)) < zc) front = i; else if (back == 0) back = i;
  });
  if (join > 0) {
    if (open == 0) { todo.splice(join, 0, -2); todo.splice(join - 1, 0, -1); join += 1; nt += 2; }
    todo.splice(join, 0, m);
  } else {
    let p = nt + 1;
    if (back > 0) {
      p = back;
      if (front > back) {
        // what covers it comes after something that it covers: it moves before that, together with all that covers it in turn
        moved.length = 0; moved.push(m);
        $until(front == back, () => {
          const s = $at(todo, front);
          if (s > 0) {
            let j = moved.length;
            $until(j == 0, () => { covers($at(moved, j), s); if (cover < 0) { todo.splice(front - 1, 1); moved.push(s); j = 0; } else j -= 1; });
          }
          front -= 1;
        });
        nt -= moved.length - 1;
        let j = 1;
        $repeat(moved.length - 1, () => { todo.splice(back - 1, 0, $at(moved, j)); j += 1; nt += 1; });
        m = $at(moved, j);
      }
    } else if (front > 0) p = front + 1;
    if (p > 1) if ($at(todo, p - 1) == -1) p -= 1;
    if (p <= nt) if ($at(todo, p) == -2) p += 1;
    todo.splice(p - 1, 0, m);
  }
  nt += 1;
}
/** Fill "todo" with the objects from the nearest to the farthest. -1 ... -2: sort the faces of these together; below -9: a stamp that is ready. */
function arrange(row, kx, ky) {
  "inline";
  tick += 1; nt = 0;
  let movers = MOVERS;
  if (ZONES) {
    if (zDirty) { zDirty = 0; nmov = 0; for (let i = 1; i <= MOVERS; i++) { const o = $at(allMov, i), z = $at(zOf, o); let on = 1; if (z > 0) on = $at(zOn, z); if (on) { nmov += 1; $put(mov, nmov, o); } } }
    movers = nmov;
  }
  // find the place of each movable object, and mark the way to it
  for (let i = 1; i <= movers; i++) {
    const o = $at(mov, i);
    if ($at(oVis, o)) {
      box(o);
      const px = bx - camX, pz = bz - camZ, r = bd + be + bf, zc = m7 * px + m8 * (by - camY) + m9 * pz;
      let out = 0;
      if (zc < -r) out = 1; else if (zc - r > camFar) out = 1; else if (Math.abs(m1 * px + m3 * pz) - r * kx > 240 * zc) out = 1;
      if (out) { if (ROUND) if ($at(oRound, o)) { nt += 1; $put(todo, nt, o); } } // only its shadow can be in view
      else {
      let n = $at(root, $at(oLayer, o)), across = 0;
      boxed(o);
      // down to the place where all of it is, or to a plane that goes through it
      $until(across || $at(tA, n) == 0, () => {
        if ($at(tHas, n) != tick) { $put(tHas, n, tick); $put(tHead, n, 0); }
        const k = $at(tAx, n);
        if (k == 0) { if ($at(tX, n) * bx + $at(tY, n) * by + $at(tZ, n) * bz > $at(tD, n)) n = $at(tA, n); else n = $at(tB, n); }
        else {
          let v = by, e = be;
          if (k == 1) { v = bx; e = bd; } else if (k == 3) { v = bz; e = bf; }
          else if (k == 4) { const X = $at(tX, n), Y = $at(tY, n), Z = $at(tZ, n); v = X * bx + Y * by + Z * bz; e = Math.abs(X) * bd + Math.abs(Y) * be + Math.abs(Z) * bf; }
          if (v - e > $at(tUp, n)) n = $at(tA, n); else if (v + e < $at(tLow, n)) n = $at(tB, n); else across = 1;
        }
      });
      if ($at(tHas, n) != tick) { $put(tHas, n, tick); $put(tHead, n, 0); }
      $put(mNext, o, $at(tHead, n)); $put(tHead, n, o);
      // a platform, a door, a beam: how far its faces are says little about what it covers
      if (bd > 0.8 || be > 0.8 || bf > 0.8) if (bd > 2 * be || bf > 2 * be || bd > 2 * bf || bf > 2 * bd || be > 3 * bd || be > 3 * bf) $put(tLong, n, tick);
      }
    }
  }
  let sp = LAYERS;
  for (let i = 1; i <= LAYERS; i++) $put(stack, i, $at(root, i));
  $until(sp == 0, () => {
    const n = $at(stack, sp);
    sp -= 1;
    if (n < 0) { let m = $at(tHead, -n); $until(m == 0, () => { between(m, $at(tStart, -n)); m = $at(mNext, m); }); }
    else {
    let seen = 1;
    if (PVS) seen = $at(visFlag, row + n);
    if (ZONES) if ($at(tOff, n)) seen = 0;
    const has = $at(tHas, n) == tick;
    if (GROUPED) if ($at(tR, n)) if (seen) if (has == 0) {
      const R = $at(tR, n), x = $at(tLoX, n) - camX, y = $at(tLoY, n) - camY, z = $at(tLoZ, n) - camZ, zc = m7 * x + m8 * y + m9 * z;
      if (zc < -R) seen = 0;
      else if (zc - R > camFar) seen = 0;
      else if (Math.abs(m1 * x + m3 * z) - R * kx > 240 * zc) seen = 0;
    }
    if (seen || has) {
      if ($at(tA, n)) {
        if (has) if ($at(tHead, n)) { sp += 1; $put(stack, sp, -n); $put(tStart, n, nt); } // when both sides are done, what is across finds its place
        if ($at(tX, n) * camX + $at(tY, n) * camY + $at(tZ, n) * camZ > $at(tD, n)) { $put(stack, sp + 1, $at(tB, n)); $put(stack, sp + 2, $at(tA, n)); }
        else { $put(stack, sp + 1, $at(tA, n)); $put(stack, sp + 2, $at(tB, n)); }
        sp += 2;
      } else {
        const joint = $at(tKind, n);
        let start = 0, long = 0;
        if (has) if (joint == 0) if ($at(tLong, n) == tick) if ($at(mNext, $at(tHead, n))) long = 1;
        if (PAIRS && joint == 2) {
          // no plane keeps these apart: each one is compared with the others
          start = nt;
          if (seen) {
            let i = $at(tFrom, n);
            $repeat($at(tCount, n), () => { i += 1; let s = 1; if (PVS) s = $at(visIds, rowIds + i); if (s) { if (PVS) $put(oSet, $at(tIds, i), s); between($at(tIds, i), start); } });
          }
          if (has) { let m = $at(tHead, n); $until(m == 0, () => { between(m, start); m = $at(mNext, m); }); }
        } else {
        if (joint) { nt += 1; $put(todo, nt, -1); }
        if (long) start = nt;
        else if (has) {
          // movable objects in front of the static ones: a side of their box has it and the camera on the outside
          if (joint == 0) { nt += 1; start = nt; $put(todo, nt, -1); }
          let m = $at(tHead, n);
          if (joint || seen == 0) $until(m == 0, () => { nt += 1; $put(todo, nt, m); m = $at(mNext, m); });
          else $until(m == 0, () => {
            let front = 0, i = $at(tFrom, n);
            const end = i + $at(tCount, n);
            $until(i >= end, () => { i += 1; covers(m, $at(tIds, i)); if (cover < 0) { front = 0; i = end; } else if (cover > 0) front = 1; });
            if (front) { nt += 1; $put(todo, nt, m); $put(oFront, m, 1); } else $put(oFront, m, 0);
            m = $at(mNext, m);
          });
          if (joint == 0) closeGroup(start);
        }
        if (seen) {
          let i = $at(tFrom, n);
          const end = i + $at(tCount, n);
          $until(i == end, () => {
            i += 1;
            let s = 1;
            if (ROWS) if ($at(tRow, i)) { far($at(tRow, i), kx, ky); if (gone) { i += $at(kN, $at(tRow, i)) - 1; s = 0; } }
            if (PVS) if (s) s = $at(visIds, rowIds + i);
            if (s) {
              gone = 0; // a row in view, or none: one by one
              if (TOGETHER) if ($at(tPack, i)) { far($at(tPack, i), kx, ky); if (gone) i += $at(kN, $at(tPack, i)) - 1; }
              if (gone == 0) {
                if (PACKS) if ($at(tOne, i)) { if (DYN) { if ($at(oHot, $at(tIds, i)) == 0) far($at(tOne, i), kx, ky); } else far($at(tOne, i), kx, ky); }
                if (gone == 0) { nt += 1; $put(todo, nt, $at(tIds, i)); if (PVS) $put(oSet, $at(tIds, i), s); }
              }
            }
          });
        }
        if (long) { let m = $at(tHead, n); $until(m == 0, () => { between(m, start); m = $at(mNext, m); }); }
        else if (seen) {
          if (has) if (joint == 0) {
            nt += 1; start = nt; $put(todo, nt, -1);
            let m = $at(tHead, n);
            $until(m == 0, () => { if ($at(oFront, m) == 0) { nt += 1; $put(todo, nt, m); } m = $at(mNext, m); });
            closeGroup(start);
          }
        }
        if (joint) { nt += 1; $put(todo, nt, -2); }
        }
      }
    }
    }
  });
}
/** Which picture shows an object from here. */
function side(first, turn, px, py, pz) {
  "inline";
  let p = first;
  if (py < 0) { const up = py * py, along = px * px + pz * pz; if (up > along * TILT1) { p += VIEWS; if (up > along * TILT2) p += VIEWS; } }
  return p + Math.floor(($atan2(px, pz) - turn) / (360 / VIEWS) + 0.5) % VIEWS;
}
/** One stamp instead of the faces: the picture of the object from the nearest of the directions prepared at export. */
function picture(o, turn, bright, R, px, py, pz, zc) {
  "inline";
  nf += 1; nv += 1;
  $put(sx, nv, (m1 * px + m3 * pz) / zc); $put(sy, nv, tall * py / zc + hor);
  $put(fa, nf, nv); $put(fb, nf, $at(impAt, side($at(oImp, o), turn, px, py, pz))); $put(fc, nf, R * 2 * F / zc); $put(fd, nf, -1);
  if (BRIGHTS) $put(shade, nf, bright);
  where(zc * DEPTH1 + 1);
  enqueue(nf);
}
let under = 0, slopeX = 0, slopeY = 1, slopeZ = 0;
/** Is the top of solid s below this point, and higher than what was found so far? */
function topOf(s, x, y, z) {
  "inline";
  if (Math.abs(x - $at(oX, s) - $at(cX, s) * $at(oSX, s)) < $at(hX, s) * $at(oSX, s)) if (Math.abs(z - $at(oZ, s) - $at(cZ, s) * $at(oSZ, s)) < $at(hZ, s) * $at(oSZ, s)) {
    let top = $at(oY, s) + ($at(cY, s) + $at(hY, s)) * $at(oSY, s);
    if (SLOPES && $at(sN, s) > 0) {
      let low = -1e9, j = $at(sP, s), p = 0;
      $repeat($at(sN, s), () => {
        j += 1;
        const ny = $at(qY, j), room = $at(qD, j) - $at(qX, j) * x - $at(qZ, j) * z;
        if (ny > 0.001) { if (room / ny < top) { top = room / ny; p = j; } }
        else if (ny < -0.001) { if (room / ny > low) low = room / ny; }
        else if (room < 0) low = 1e9;
      });
      if (low < top) if (top < y) if (top > under) if ($at(oVis, s)) { under = top; if (p) { slopeX = $at(qX, p); slopeY = $at(qY, p); slopeZ = $at(qZ, p); } else { slopeX = 0; slopeY = 1; slopeZ = 0; } }
    } else if (top < y) if (top > under) if ($at(oVis, s)) { under = top; slopeX = 0; slopeY = 1; slopeZ = 0; }
  }
}
/** A round shadow on the highest solid thing below o. zo: how far the farthest part of o is. */
function roundShadow(o, zo) {
  let size = $at(oUS, o), high = $at(oUH, o);
  const x = $at(oX, o), z = $at(oZ, o);
  if (size == 0) { // for what never moves this is done once
  const y = $at(oY, o), foot = y + ($at(cY, o) - $at(hY, o)) * $at(oSY, o);
  size = ($at(hX, o) * $at(oSX, o) + $at(hZ, o) * $at(oSZ, o)) * 0.85;
  if (NMOVE > 0 || $at(oDyn, o)) {
    // wherever the ground is, not farther than FADE below its feet: is any place there in view, and near enough?
    const dx = x - camX, dz = z - camZ, d = m7 * dx + m8 * (foot - FADE / 2 - camY) + m9 * dz, reach = size + FADE + Math.abs(y - foot);
    if (d < -reach || (d - reach) * 2 > size * F || Math.abs(m1 * dx + m3 * dz) - 240 * d > reach * (F + 240)) return;
  }
  if (NMOVE > 0 || x != $at(oUX, o) || z != $at(oUZ, o) || y != $at(oUY, o)) { // still where it was: nothing to look for
    under = -1e9; slopeX = 0; slopeY = 1; slopeZ = 0;
    if (NFIXED) {
      const ix = Math.floor((x - SX0) / SCELL), iz = Math.floor((z - SZ0) / SCELL);
      if (ix >= 0) if (ix < SNX) if (iz >= 0) if (iz < SNZ) {
        let i = $at(solAt, iz * SNX + ix + 1);
        $repeat($at(solN, iz * SNX + ix + 1), () => { i += 1; const s = $at(solIn, i); topOf(s, x, y, z); });
      }
    }
    for (let i = 1; i <= NMOVE; i++) { const s = $at(solMove, i); if (s != o) topOf(s, x, y, z); }
    $put(oUnder, o, under); $put(oUX, o, x); $put(oUY, o, y); $put(oUZ, o, z); $put(oUA, o, slopeX); $put(oUB, o, slopeY); $put(oUC, o, slopeZ);
  }
  high = foot - $at(oUnder, o); // the higher it is, the lighter the shadow
  if (NMOVE == 0) if ($at(oDyn, o) == 0) { $put(oUS, o, size); $put(oUH, o, high); }
  }
  if (high < FADE) {
    const px = x - camX, py = $at(oUnder, o) - camY, pz = z - camZ, zc = m7 * px + m8 * py + m9 * pz;
    if (zc > SAFE_NEAR) if (zc < camFar) if (size * F > 2 * zc) {
      const r = size * F / zc, a = (m1 * px + m3 * pz) / zc;
      if (Math.abs(a) < 240 + r) { const c = tall * py / zc + hor; if (Math.abs(c) < 180 + r) {
        const facing = -(px * $at(oUA, o) + py * $at(oUB, o) + pz * $at(oUC, o)) / Math.sqrt(px * px + py * py + pz * pz);
        if (facing > 0.02) {
          nf += 1; nv += 1;
          $put(sx, nv, a); $put(sy, nv, c);
          $put(fa, nf, nv); $put(fb, nf, ROUND0 + Math.ceil(facing * FLATS)); $put(fc, nf, r * 2); $put(fd, nf, -2); $put(shade, nf, high > 0 ? high * (100 / FADE) : 0);
          foggy = 1; haze_ = 0;
          where((zc > zo ? zc : zo) * DEPTH1 + 1);
          enqueue(nf);
        }
      } }
    }
  }
}
/** Move the faces sorted by distance to the queue. */
function flush() {
  "inline";
  let i = most;
  least = most - least + 1; most = 0;
  $repeat(least, () => {
    if ($at(bucket, i)) {
      let f = $at(bucket, i);
      $put(bucket, i, 0);
      $until(f < 1, () => { nq += 1; $put(queue, nq, f); if (FOG) { if (WIDE && $at(crisp, f)) $put(haze, nq, 0); else $put(haze, nq, $at(fogOf, i)); } f = $at(next, f); });
    }
    i -= 1;
  });
  least = NB;
}

/** A piece of a texture with four corners: like quad(), but it does not grow over the border, and thin ones are one or two lines. */
function patch(x1, y1, x2, y2, x3, y3, x4, y4) {
  // half the thickness on both sides: a line between two opposite sides, moved across as many times as needed
  const ax = x4 - x1, ay = y4 - y1, bx = x3 - x2, by = y3 - y2, lx_ = x2 - x1, ly_ = y2 - y1, len = Math.sqrt(lx_ * lx_ + ly_ * ly_);
  const w1_ = Math.abs(ax * ly_ - ay * lx_) / len, w2_ = Math.abs(bx * ly_ - by * lx_) / len, w = w1_ > w2_ ? w1_ : w2_;
  let n = Math.ceil(w / (4 + 3 * grain));
  if (n > 14) n = 14;
  const s = 1 / n, pen = w * s + 0.5, e = pen * 0.42 / len, t = e > 0.45 ? 0.45 : e;
  // from one line to the next both ends move by the same step
  const gx = (ax + (bx - ax) * t) * s, gy = (ay + (by - ay) * t) * s, kx = (bx + (ax - bx) * t) * s, ky = (by + (ay - by) * t) * s;
  let x = x1 + lx_ * t + gx / 2, y = y1 + ly_ * t + gy / 2, X = x2 - lx_ * t + kx / 2, Y = y2 - ly_ * t + ky / 2;
  $size(pen);
  $repeat(n, () => {
    $goto(x, y); $down(); $goto(X, Y); $up();
    x += gx; y += gy; X += kx; Y += ky;
  });
}
/** Color of the pen for a run of strokes. */
function dip(c) {
  "inline";
  let v = $at(ramp, $at(tPal, pal + c) + off);
  if (SKIES && FOG) if (mist > 1) v += $at(skyD, mist);
  if (DYN && lr >= 0) $color(Math.min(255, Math.floor(v / 65536) + lr) * 65536 + Math.min(255, Math.floor(v / 256) % 256 + lg) * 256 + Math.min(255, v % 256 + lb));
  else $color(v);
}
/** The strokes of a texture that go in one direction (P), at some distance along the other (Q). thick: pixels for each unit across them. */
function strokes(first, runs, thick, Px, Py, Pz, Qx, Qy, Qz) {
  "inline";
  let r = first;
  $repeat(runs, () => {
    const wide = thick * $at(rW, r);
    if (wide > $at(rM, r) * grain) {
      dip($at(rC, r)); $size(wide + 0.4);
      let k = $at(rP, r);
      if (wide > 6) { // too thick for a pen, that is round
        const h = $at(rW, r) * hand * 0.5, e = $at(rW, r) * 0.45;
        $repeat($at(rN, r), () => {
          const q = $at(kQ, k) - h, p0 = $at(kA, k) - e, p1 = $at(kB, k) + e, X0 = ox + q * Qx + p0 * Px, Y0 = oy + q * Qy + p0 * Py, Z0 = oz + q * Qz + p0 * Pz, l = p1 - p0, Z1 = Z0 + l * Pz, X1 = X0 + l * Px, Y1 = Y0 + l * Py, hx = 2 * h * Qx, hy = 2 * h * Qy, hz = 2 * h * Qz;
          patch(X0 / Z0, Y0 / Z0, X1 / Z1, Y1 / Z1, (X1 + hx) / (Z1 + hz), (Y1 + hy) / (Z1 + hz), (X0 + hx) / (Z0 + hz), (Y0 + hy) / (Z0 + hz));
          k += 1;
        });
      } else $repeat($at(rN, r), () => {
        const q = $at(kQ, k), ax = ox + q * Qx, ay = oy + q * Qy, az = oz + q * Qz, z0 = az + $at(kA, k) * Pz, z1 = az + $at(kB, k) * Pz;
        $goto((ax + $at(kA, k) * Px) / z0, (ay + $at(kA, k) * Py) / z0); $down();
        $goto((ax + $at(kB, k) * Px) / z1, (ay + $at(kB, k) * Py) / z1); $up();
        k += 1;
      });
    }
    r += 1;
  });
}
/** The same for a piece so small, or so flat to the camera, that perspective inside it cannot be seen. x, y: its middle; P and Q: one unit on the screen. */
function strokesFlat(first, runs, thick, x, y, Px, Py, Qx, Qy) {
  "inline";
  let r = first;
  $repeat(runs, () => {
    const wide = thick * $at(rW, r);
    if (wide > $at(rM, r) * grain) {
      dip($at(rC, r));
      let k = $at(rP, r);
      if (wide > 6) {
        const h = $at(rW, r) * 0.5, e = h * 0.9, hx = h * Qx, hy = h * Qy;
        $repeat($at(rN, r), () => {
          const q = $at(kQ, k), p0 = $at(kA, k) - e, p1 = $at(kB, k) + e, ax = x + q * Qx, ay = y + q * Qy, X0 = ax + p0 * Px, Y0 = ay + p0 * Py, X1 = ax + p1 * Px, Y1 = ay + p1 * Py;
          patch(X0 - hx, Y0 - hy, X1 - hx, Y1 - hy, X1 + hx, Y1 + hy, X0 + hx, Y0 + hy);
          k += 1;
        });
      } else {
        $size(wide + 0.4);
        $repeat($at(rN, r), () => {
          const ax = x + $at(kQ, k) * Qx, ay = y + $at(kQ, k) * Qy;
          $goto(ax + $at(kA, k) * Px, ay + $at(kA, k) * Py); $down();
          $goto(ax + $at(kB, k) * Px, ay + $at(kB, k) * Py); $up();
          k += 1;
        });
      }
    }
    r += 1;
  });
}
/** The same near the camera: strokes can pass behind it, each one has its own thickness, and thick ones are filled shapes. */
function strokesNear(first, runs, Px, Py, Pz, Qx, Qy, Qz) {
  "inline";
  let r = first;
  $repeat(runs, () => {
    const w = $at(rW, r);
    dip($at(rC, r));
    let k = $at(rP, r);
    $repeat($at(rN, r), () => {
      const q = $at(kQ, k), ax = ox + q * Qx, ay = oy + q * Qy, az = oz + q * Qz;
      let p0 = $at(kA, k), p1 = $at(kB, k), z0 = az + p0 * Pz, z1 = az + p1 * Pz;
      if (z0 > 0.15 || z1 > 0.15) {
        if (z0 < 0.15) { p0 += (0.15 - z0) / Pz; z0 = 0.15; } else if (z1 < 0.15) { p1 += (0.15 - z1) / Pz; z1 = 0.15; }
        const x0 = (ax + p0 * Px) / z0, x1 = (ax + p1 * Px) / z1;
        if (x0 < 250 || x1 < 250) if (x0 > -250 || x1 > -250) {
          const y0 = (ay + p0 * Py) / z0, y1 = (ay + p1 * Py) / z1;
          if (y0 < 190 || y1 < 190) if (y0 > -190 || y1 > -190) {
            const dx = x1 - x0, dy = y1 - y0, zz = z0 + z1;
            // how thick it looks: how far the other direction goes across the line
            const wide = ((Qx * zz - (x0 * z0 + x1 * z1) * Qz) * dy - (Qy * zz - (y0 * z0 + y1 * z1) * Qz) * dx) * 2 * w / (zz * zz * Math.sqrt(dx * dx + dy * dy)), thick = Math.abs(wide);
            if (thick < 5) { if (thick > $at(rM, r) * grain) { $size(thick + 0.4); $goto(x0, y0); $down(); $goto(x1, y1); $up(); } }
            else {
              const h = wide > 0 ? w * -0.5 : w * 0.5, hx = h * Qx, hy = h * Qy, hz = h * Qz;
              if (z0 > 0.151) { p0 -= w * 0.45; z0 = az + p0 * Pz; }
              if (z1 > 0.151) { p1 += w * 0.45; z1 = az + p1 * Pz; }
              if (z0 > Math.abs(hz) + 0.05) if (z1 > Math.abs(hz) + 0.05) {
                const X0 = ax + p0 * Px, Y0 = ay + p0 * Py, X1 = ax + p1 * Px, Y1 = ay + p1 * Py;
                patch((X0 - hx) / (z0 - hz), (Y0 - hy) / (z0 - hz), (X1 - hx) / (z1 - hz), (Y1 - hy) / (z1 - hz), (X1 + hx) / (z1 + hz), (Y1 + hy) / (z1 + hz), (X0 + hx) / (z0 + hz), (Y0 + hy) / (z0 + hz));
              }
            }
          }
        }
      }
      k += 1;
    });
    r += 1;
  });
}
/** Draw the texture of a face over its color. r: which textured face; f: what was painted, with its light. */
function texture(r, f, fog) {
  const f0 = $at(xF, r), a = $at(fa, f0), b = $at(fb, f0), za = $at(cz, a), zb = $at(cz, b);
  let d = $at(fd, f0);
  if (d < 1) d = $at(fc, f0);
  const zd = $at(cz, d), last = F * $at(xT, r) * $at(xW, r) / grain;
  // the nearest point of a flat face is a corner. The fourth one follows from the others
  if (za < last || zb < last || zd < last || zb + zd - za < last) {
    const xa = $at(sx, a) * za, ya = $at(sy, a) * za;
    const Sx = $at(sx, b) * zb - xa, Sy = $at(sy, b) * zb - ya, Sz = zb - za, Tx = $at(sx, d) * zd - xa, Ty = $at(sy, d) * zd - ya, Tz = zd - za;
    // how much of the screen a pixel of the texture covers is a constant of the face / depth^3
    const solid = xa * (Sy * Tz - Sz * Ty) + ya * (Sz * Tx - Sx * Tz) + za * (Sx * Ty - Sy * Tx), turned = solid * $at(xK, r) / (grain * grain), K = Math.abs(turned), far = K * $at(xW, r) * $at(xW, r) / 0.81;
    if (za * za * za < far || zb * zb * zb < far || zd * zd * zd < far || (zb + zd - za) * (zb + zd - za) * (zb + zd - za) < far) tiles(r, f, fog, za, xa, ya, Sx, Sy, Sz, Tx, Ty, Tz, turned, K, far);
  }
}
function tiles(r, f, fog, za, xa, ya, Sx, Sy, Sz, Tx, Ty, Tz, turned, K, far) {
  off = $at(shade, f) - $at(tPal, $at(xPal, r));
  if (Math.abs(off) < LEVELS) { // not if a script changed the color
    off += fog; pal = $at(xPal, r);
    if (SKIES && FOG) mist = fog + 1;
    if (DYN) {
      lr = -1;
      if ($at(dyn, f) > 0) { const v = $at(dyn, f), k = 1 - fog / FOGK; lr = Math.floor(Math.floor(v / 65536) * k); lg = Math.floor(Math.floor(v / 256) % 256 * k); lb = Math.floor(v % 256 * k); }
    }
    const A = $at(xA, r), B = $at(xB, r), E = $at(xE, r), G = $at(xG, r), H = $at(xH, r), I = $at(xI, r);
    const Ux = A * Sx + G * Tx, Uy = A * Sy + G * Ty, Uz = A * Sz + G * Tz, Vx = B * Sx + H * Tx, Vy = B * Sy + H * Ty, Vz = B * Sz + H * Tz;
    const one = $at(xT, r) / grain, across = K / (one * one), mid = K / 2.89, fine = K / 11.56, side = turned > 0 ? 1 : -1, bend = Math.abs(Uz) + Math.abs(Vz);
    const half = $at(xR, r) / 2, R = half * 1.42, deep = half * bend, near = deep * 1.5 + 0.3, flat = deep * half * F / 2;
    const halfB = $at(xRB, r) / 2, RB = halfB * 1.42, deepB = halfB * bend, nearB = deepB * 3 + RB + 0.3, flatB = deepB * halfB * F / 2;
    const Ox = xa + E * Sx + I * Tx, Oy = ya + E * Sy + I * Ty, Oz = za + E * Sz + I * Tz;
    let b = $at(xC, r), frame = 0;
    if (ANIM) if ($at(xN, r) > 1) frame = Math.floor(time * $at(xFps, r)) % $at(xN, r) * 3;
    $repeat($at(xCN, r), () => {
      oz = Oz + $at(bU, b) * Uz + $at(bV, b) * Vz;
      if (oz > -deepB) if ((oz - deepB) * (oz - deepB) * (oz - deepB) < far || oz < near) {
        ox = Ox + $at(bU, b) * Ux + $at(bV, b) * Vx;
        if (Math.abs(ox) < 240 * oz + RB * wideX) {
          oy = Oy + $at(bU, b) * Uy + $at(bV, b) * Vy;
          if (Math.abs(oy) < 180 * oz + RB * wideY) {
            const z3 = oz * oz * oz;
            if ($at(bN, b) > 1 && oz > nearB && z3 > fine) { if (z3 < far) piece($at(bH, b) + frame, z3, mid, fine, across, side, flatB, Ux, Uy, Uz, Vx, Vy, Vz); }
            else {
              let c = $at(bC, b);
              $repeat($at(bN, b), () => {
                oz = Oz + $at(cU, c) * Uz + $at(cV, c) * Vz;
                if (oz > -deep) {
                  const y3 = oz * oz * oz;
                  if (y3 < far || oz < near) {
                    ox = Ox + $at(cU, c) * Ux + $at(cV, c) * Vx;
                    if (Math.abs(ox) < 240 * oz + R * wideX) {
                      oy = Oy + $at(cU, c) * Uy + $at(cV, c) * Vy;
                      if (Math.abs(oy) < 180 * oz + R * wideY) {
                        if (oz < near) {
                          let h = $at(cH, c) + frame;
                          if (grain > 2.5) h += 2; else if (grain > 1.6) h += 1;
                          strokesNear($at(hP, h), $at(hU, h), Ux, Uy, Uz, Vx, Vy, Vz); strokesNear($at(hP, h) + $at(hU, h), $at(hV, h), Vx, Vy, Vz, Ux, Uy, Uz);
                        } else piece($at(cH, c) + frame, y3, mid, fine, across, side, flat, Ux, Uy, Uz, Vx, Vy, Vz);
                      }
                    }
                  }
                }
                c += 1;
              });
            }
          }
        }
      }
      b += 1;
    });
  }
}
/** One piece of a texture, around (ox, oy, oz). z3: its depth to the third; h: its shape at the frame of now. */
function piece(shape, z3, mid, fine, across, side, flat, Ux, Uy, Uz, Vx, Vy, Vz) {
  "inline";
  // one unit in both directions on the screen, and the area between them
  const px = ox / oz, py = oy / oz, ux = (Ux - px * Uz) / oz, uy = (Uy - py * Uz) / oz, vx_ = (Vx - px * Vz) / oz, vy_ = (Vy - py * Vz) / oz, area = across / z3;
  let h = shape;
  if (z3 > mid) h += 2; else if (z3 > fine) h += 1;
  if (oz * oz > flat) {
    if ($at(hU, h)) strokesFlat($at(hP, h), $at(hU, h), area / Math.sqrt(ux * ux + uy * uy), px, py, ux, uy, vx_, vy_);
    if ($at(hV, h)) strokesFlat($at(hP, h) + $at(hU, h), $at(hV, h), area / Math.sqrt(vx_ * vx_ + vy_ * vy_), px, py, vx_, vy_, ux, uy);
  } else {
    hand = side;
    if ($at(hU, h)) strokes($at(hP, h), $at(hU, h), area / Math.sqrt(ux * ux + uy * uy), Ux, Uy, Uz, Vx, Vy, Vz);
    hand = -side;
    if ($at(hV, h)) strokes($at(hP, h) + $at(hU, h), $at(hV, h), area / Math.sqrt(vx_ * vx_ + vy_ * vy_), Vx, Vy, Vz, Ux, Uy, Uz);
  }
}

let litBy = 0, litX = 0, litY = 0, litZ = 0, litGlow = 0;
function render() {
  $phase('ready');
  if (ZONES) zones();
  if (ATT) if (attDone == 0) attached();
  if (DYN) lamps();
  if (PARTS) partsTick();
  if (PARTS && ADAPT) crowd();
  // camera matrix, rows already multiplied by the focal length
  F = 240 / $tan(camFov / 2);
  let cp = $cos(camPitch);
  if (Math.abs(cp) < 1e-6) cp = 1e-6; // straight up or down
  const sp = $sin(camPitch), cy = $cos(camYaw), sy_ = $sin(camYaw);
  m1 = cy * F; m3 = -sy_ * F;
  m4 = -sy_ * sp * F; m5 = cp * F; m6 = -cy * sp * F;
  m7 = sy_ * cp; m8 = sp; m9 = cy * cp;
  tall = F / cp; hor = -sp * tall;
  if (camX != sameX || camY != sameY || camZ != sameZ || camYaw != sameYaw || camPitch != samePitch || F != sameF) {
    sameX = camX; sameY = camY; sameZ = camZ; sameYaw = camYaw; samePitch = camPitch; sameF = F;
    if (ADAPT && TEX) if (held) found = 1e9; // it takes longer because the camera moves again: this does not say that there is more to paint
    view += 1; held = 0;
  } else held += 1;
  const kx = Math.sqrt(F * F + 57600), ky = Math.sqrt(F * F + 32400);
  w1 = -(m1 * camX + m3 * camZ); w2 = -tall * camY; w3 = -(m7 * camX + m8 * camY + m9 * camZ);
  nv = NV; nf = NF; drawn = 0;
  if (TEX) { wideX = kx; wideY = ky; }

  nq = 0;
  let row = 0, o = 0, batch = 0; rowIds = 0;
  if (PVS) {
    // the part of the level where the camera is knows which objects are not behind a wall; outside: draw everything
    const ix = Math.floor((camX - VX0) / VCELL), iy = Math.floor((camY - VY0) / VCELL), iz = Math.floor((camZ - VZ0) / VCELL);
    if (ix >= 0) if (ix < VNX) if (iy >= 0) if (iy < VNY) if (iz >= 0) if (iz < VNZ) { row = $at(visRow, (iy * VNZ + iz) * VNX + ix + 1); rowIds = $at(visAt, (iy * VNZ + iz) * VNX + ix + 1); }
  }
  direct = 1; least = NB; most = 0;
  if (ATT) litBy = 0;
  $phase('order');
  arrange(row, kx, ky);
  for (let k = 1; k <= nt; k++) {
    o = $at(todo, k);
    $phase('find', o);
    if (o > 0) {
    if (batch == 0) direct = $at(oHull, o);
    if (WIDE) clear = $at(oHull, o) == 2; // a sea keeps its color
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
      if (SPRITES) if ($at(oPic, o) > 0) R = $at(picR, $at(oPic, o)) * Math.abs($at(oSY, o));
      if (TRAILS) if ($at(oPt, o) > 0) R += $at(oPtE, o);
      if (zc > NEAR - R) if (zc - R < camFar) if (R * F > 0.8 * zc) { // in front, near enough, bigger than a pixel
        const xc = Math.abs(m1 * px + m3 * pz) - 240 * zc; // how far its middle is outside the border
        if (xc < R * kx) {
          const yc = Math.abs(hor * zc + tall * py) - 180 * zc;
          if (yc < R * ky) {
            const border = xc + R * kx > 0 || yc + R * ky > 0;
            if (FOG) if (direct) { foggy = zc + R > FOGZ && (WIDE == 0 || clear == 0); haze_ = 0; }
            let g = o;
            const zq = ADAPT ? zc * detail : zc; // on a slow computer things count as farther than they are
            if (LODS) if (zq > $at(oFar1, o)) { g = $at(oLod, o); if (zq > $at(oFar2, o)) g += 1; }
            if (ROUGH) if (strain > 9) if ($at(oRough, o) > 0) g = $at(oRough, o);
            let flat = 0;
            if (LIVE_STAMPS) if ($at(oDyn, o)) if ($at(oImp, o) > 0) if (zq > $at(oImpD, o) * R) if ($at(oMat, o) == 0) {
              if ($at(oRX, o) == $at(iRX, o) && $at(oRZ, o) == $at(iRZ, o)) flat = 1;
              else if (ATT) if ($at(oPar, o) > 0) if (zq > $at(oImpD, o) * R * 1.5) flat = 1; // an arm this far away: nobody sees how it swings
            }
            if (PARTS && $at(oPt, o) > 0) { nf += 1; $put(fa, nf, o); $put(fd, nf, -3); if (FOG) $put(fb, nf, zc); where(Math.max(zc, NEAR) * DEPTH1 + 1); enqueue(nf); }
            else if (SPRITES && $at(oPic, o) > 0) sprite(o, px, py, pz, zc);
            else if (LIVE_STAMPS && flat == 1) {
              glo = 0; lx = 0; ly = 0; lz = 0;
              if (PROBES) { probe(o); glo = $at(oPO, o); }
              if (DYN) lampsOn(o);
              picture(o, $at(oRY, o), glo * $at(oImpB, o), R, px, py, pz, zc);
            } else if ($at(oDyn, o)) {
              // the parts of one thing have the same light
              let by = o;
              if (ATT) if ($at(oPar, o) > 0) by = $at(oPar, o);
              if (!ATT || !(by == litBy)) {
                if (PROBES) { probe(by); lx = $at(oPX, by); ly = $at(oPY, by); lz = $at(oPZ, by); glo = $at(oPO, by); }
                else { lx = sunX; ly = sunY; lz = sunZ; glo = 0; }
                if (DYN) lampsOn(by);
                if (ATT) { litBy = by; litX = lx; litY = ly; litZ = lz; litGlow = glo; }
              } else { lx = litX; ly = litY; lz = litZ; glo = litGlow; }
              mat = $at(oMat, o);
              const cy1 = $cos($at(oRY, o)), sy1 = $sin($at(oRY, o)), s1 = $at(oSX, o), s2 = $at(oSY, o), s3 = $at(oSZ, o);
              if (Math.abs($at(oRX, o)) + Math.abs($at(oRZ, o)) > 0) {
                const cx1 = $cos($at(oRX, o)), sx1 = $sin($at(oRX, o)), cz1 = $cos($at(oRZ, o)), sz1 = $sin($at(oRZ, o));
                const c1 = cy1 * sx1, c2 = sy1 * sx1;
                const r1 = cy1 * cz1 - c2 * sz1, r2 = -cy1 * sz1 - c2 * cz1, r3 = sy1 * cx1,
                  r4 = cx1 * sz1, r5 = cx1 * cz1, r6 = sx1, r7 = -sy1 * cz1 - c1 * sz1, r8 = sy1 * sz1 - c1 * cz1, r9 = cy1 * cx1;
                a1 = (m1 * r1 + m3 * r7) * s1; a2 = (m1 * r2 + m3 * r8) * s2; a3 = (m1 * r3 + m3 * r9) * s3;
                a4 = (m4 * r1 + m5 * r4 + m6 * r7) * s1; a5 = (m4 * r2 + m5 * r5 + m6 * r8) * s2; a6 = (m4 * r3 + m5 * r6 + m6 * r9) * s3;
                a7 = (m7 * r1 + m8 * r4 + m9 * r7) * s1; a8 = (m7 * r2 + m8 * r5 + m9 * r8) * s2; a9 = (m7 * r3 + m8 * r6 + m9 * r9) * s3;
                b1 = m1 * px + m3 * pz; b2 = m4 * px + m5 * py + m6 * pz; b3 = zc;
                // eye and sun in object space: every face test becomes a single dot product
                ex = -(px * r1 + py * r4 + pz * r7) / s1; ey = -(px * r2 + py * r5 + pz * r8) / s2; ez = -(px * r3 + py * r6 + pz * r9) / s3;
                const wx = lx, wy = ly, wz = lz;
                lx = wx * r1 + wy * r4 + wz * r7; ly = wx * r2 + wy * r5 + wz * r8; lz = wx * r3 + wy * r6 + wz * r9;
                transform($at(oV0, g), $at(oVN, g), a1, a2, a3, a4, a5, a6, a7, a8, a9, b1, b2, b3);
              } else { // only turned, like most things
                a1 = (m1 * cy1 - m3 * sy1) * s1; a3 = (m1 * sy1 + m3 * cy1) * s3;
                a7 = (m7 * cy1 - m9 * sy1) * s1; a8 = m8 * s2; a9 = (m7 * sy1 + m9 * cy1) * s3;
                ex = (pz * sy1 - px * cy1) / s1; ey = -py / s2; ez = -(px * sy1 + pz * cy1) / s3;
                const wx = lx, wz = lz;
                lx = wx * cy1 - wz * sy1; lz = wx * sy1 + wz * cy1;
                upright($at(oV0, g), $at(oVN, g), a1, a3, tall * s2, a7, a8, a9, m1 * px + m3 * pz, tall * py, zc);
              }
              emitFaces(g, true, zc, R, border);
            } else {
              let hot = 0;
              if (DYN) { hot = $at(oHot, o); if (hot) g = hot; }
              {
                kept = 1;
                if ($at(oAt, g) != view) { kept = 0; $put(oAt, g, view); }
                ex = camX; ey = camY; ez = camZ;
                // already in world space: the camera matrix is enough (and it never tilts, so x ignores height)
                if (PVS && (g == o || hot > 0)) {
                  let p = $at(oSet, o);
                  if (DYN) if (hot > 0) p = $at(vset, p);
                  if (zc - R > SAFE_NEAR) { if (border) emitSet(p + 0, false, true); else emitSet(p + 0, false, false); } else emitSet(p + 0, true, true);
                } else {
                if (kept == 0) upright($at(oV0, g), $at(oVN, g), m1, m3, tall, m7, m8, m9, w1, w2, w3);
                emitFaces(g, false, zc, R, border);
                }
              }
            }
          }
        }
      }
      if (ROUND) if ($at(oRound, o)) roundShadow(o, zc + R);
    }
    }
    else if (PACKS && o < -9) {
      const f = -9 - o;
      if (WIDE) clear = 0;
      foggy = 1; haze_ = 0;
      where($at(cz, $at(fa, f)) * DEPTH1 + 1);
      enqueue(f);
    }
    else { batch = 0; if (o == -1) batch = 1; }
    if (batch) direct = 0; else if (direct == 0) { flush(); direct = 1; }
  }

  // everything in view is known and nothing is painted yet. If finding it took longer than in the last frame there is more to paint too:
  // what this frame will take is known now, so it is this frame that gets simpler, not the next one
  if (ADAPT && TEX) {
    const e = $ms(), all = load + Math.min(e - found, 6) * 2 * hurry; // from the faster of the last two frames, and not too much: this can be a hiccup
    if (load > 0 && all > 30 && e > found + 1) { grain *= all / 26; if (grain > 8) grain = 8; }
    found = e;
  }
  $phase('sky');
  $clear();
  if (SKY) drawSky(-F * $tan(camPitch));
  $phase('paint');
  let i = nq, fog = 0;
  $repeat(nq, () => {
      $phase('face', i);
      const f = $at(queue, i);
      if (FOG) fog = $at(haze, i);
      if (PARTS && $at(fd, f) == -3) { const o = $at(fa, f); particles(o, m7 * ($at(oX, o) - camX) + m8 * ($at(oY, o) - camY) + m9 * ($at(oZ, o) - camZ), fog / FOGK); }
      else if (STAMPS && $at(fd, f) < 0) {
        $goto($at(sx, $at(fa, f)), $at(sy, $at(fa, f))); // moved first: a sprite of infinite size is never stopped at the border
        // what is bigger than its picture: the size first, while the costume is the empty one, which Scratch lets grow without limits
        if (SPRITES && $at(fc, f) > 100) { $scale($at(fc, f)); $costume($at(fb, f)); } else { $costume($at(fb, f)); $scale($at(fc, f)); }
        if (ROUND && $at(fd, f) < -1) { $ghost($at(shade, f) + fog * (100 / FOGK)); if (BRIGHTS) $bright(0); } else { $ghost(fog * (100 / FOGK)); if (BRIGHTS) $bright($at(shade, f)); } $stamp();
        $costume(none); $scale(1 / 0);
      } else {
      if (DYN && $at(dyn, f) > 0) {
        if (fog == 0) $color($at(ramp, $at(shade, f)) + $at(dyn, f));
        else {
          const v = $at(dyn, f), k = 1 - fog / FOGK, r = Math.floor(v / 65536), g = Math.floor(v / 256) % 256;
          if (SKIES) $color($at(ramp, $at(shade, f) + fog) + $at(skyD, fog + 1) + Math.floor(r * k) * 65536 + Math.floor(g * k) * 256 + Math.floor((v % 256) * k));
          else $color($at(ramp, $at(shade, f) + fog) + Math.floor(r * k) * 65536 + Math.floor(g * k) * 256 + Math.floor((v % 256) * k));
        }
      } else if (SKIES && FOG) { if (fog > 0) $color($at(ramp, $at(shade, f) + fog) + $at(skyD, fog + 1)); else $color($at(ramp, $at(shade, f))); }
      else $color($at(ramp, $at(shade, f) + fog));
      if ($at(fd, f)) fillQuad($at(sx, $at(fa, f)), $at(sy, $at(fa, f)), $at(sx, $at(fb, f)), $at(sy, $at(fb, f)), $at(sx, $at(fc, f)), $at(sy, $at(fc, f)), $at(sx, $at(fd, f)), $at(sy, $at(fd, f)));
      else fillTri($at(sx, $at(fa, f)), $at(sy, $at(fa, f)), $at(sx, $at(fb, f)), $at(sy, $at(fb, f)), $at(sx, $at(fc, f)), $at(sy, $at(fc, f)));
      $phase('texture', i);
      if (TEX) if (grain < 8) if ($at(tex, f)) texture($at(tex, f), f, fog);
      }
      i -= 1;
  });
  $phase('sky');
  if (SKY && VEIL) drawVeil();
  $phase('rest');
  drawn = nq;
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
  if (smooth > 0) {
    k = 1 - Math.exp(-dt * smooth);
    // put somewhere else, and not walking there: the camera goes along, or it would fly over it and look straight down
    if (folO == o) if (Math.abs($at(oX, o) - folX) + Math.abs($at(oY, o) - folY) + Math.abs($at(oZ, o) - folZ) > 5) k = 1;
    folO = o; folX = $at(oX, o); folY = $at(oY, o); folZ = $at(oZ, o);
  }
  camX += ($at(oX, o) - dist * $sin($at(oRY, o)) - camX) * k;
  camZ += ($at(oZ, o) - dist * $cos($at(oRY, o)) - camZ) * k;
  camY += ($at(oY, o) + height - camY) * k;
  cameraLookAt($at(oX, o), $at(oY, o) + height * 0.4, $at(oZ, o));
}
/** Switch on a free copy; its numbers are in pool, from first + 1. Its script starts later in the same frame: until then oLive is 2. */
function spawnCopy(first, n, x, y, z, yaw) {
  let i = first + 1;
  $until(i > first + n || $at(oLive, $at(pool, i)) == 0, () => { i += 1; });
  if (i > first + n) return 0;
  const o = $at(pool, i);
  $put(oX, o, x); $put(oY, o, y); $put(oZ, o, z);
  $put(oRX, o, $at(iRX, o)); $put(oRY, o, yaw); $put(oRZ, o, $at(iRZ, o));
  $put(oSX, o, $at(iSX, o)); $put(oSY, o, $at(iSY, o)); $put(oSZ, o, $at(iSZ, o));
  $put(oMat, o, 0); $put(oGround, o, 0); $put(oVis, o, 1); $put(oLive, o, 2);
  if (BODIES) { $put(oVX, o, 0); $put(oVY, o, 0); $put(oVZ, o, 0); $put(oKX, o, 0); $put(oKZ, o, 0); }
  if (NCLIP) $put(aClip, o, 0);
  if (SPRITES) $put(oPic, o, $at(iPic, o));
  if (PARTS) if ($at(oPt, o) > 0) { $put(oPtV, o, 1); $put(oPtC, o, -1); partsBegin(o, time * 30); }
  born = 1;
  return o;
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
let from_ = 0, to_ = 0, in_ = 0, flat_ = 0, side_ = 0, high_ = 0;
/** Is o inside solid s, which has slanted sides? And along one axis (1 x, 2 y, 3 z), where does s begin and end for the centre of o? */
function span(s, o, axis) {
  const x = $at(oX, o) + $at(cX, o) * $at(oSX, o), y = $at(oY, o) + $at(cY, o) * $at(oSY, o), z = $at(oZ, o) + $at(cZ, o) * $at(oSZ, o);
  const rx = $at(hX, o) * $at(oSX, o), ry = $at(hY, o) * $at(oSY, o), rz = $at(hZ, o) * $at(oSZ, o);
  let c = y;
  if (axis == 1) { c = x; from_ = $at(oX, s) + $at(cX, s) * $at(oSX, s); to_ = rx + $at(hX, s) * $at(oSX, s); }
  else if (axis == 2) { from_ = $at(oY, s) + $at(cY, s) * $at(oSY, s); to_ = ry + $at(hY, s) * $at(oSY, s); }
  else { c = z; from_ = $at(oZ, s) + $at(cZ, s) * $at(oSZ, s); to_ = rz + $at(hZ, s) * $at(oSZ, s); }
  to_ += from_; from_ += from_ - to_;
  in_ = 1; flat_ = 1; side_ = 0;
  let i = $at(sP, s);
  $repeat($at(sN, s), () => {
    i += 1;
    const nx = $at(qX, i), ny = $at(qY, i), nz = $at(qZ, i);
    const room = $at(qD, i) + Math.abs(nx) * rx + Math.abs(ny) * ry + Math.abs(nz) * rz - nx * x - ny * y - nz * z;
    if (room < 0.0001) in_ = 0;
    let k = ny;
    if (axis == 1) k = nx; else if (axis == 3) k = nz;
    if (k > 0.001) { if (c + room / k < to_) { to_ = c + room / k; flat_ = ny; side_ = i; } }
    else if (k < -0.001) if (c + room / k > from_) from_ = c + room / k;
  });
}
/** Is o inside any of the solids around it? */
function blocked(o) {
  let r = 0;
  high_ = -1e9; // the top of the highest one, for the middle of o
  for (let i = 1; i <= near_ids.length; i++) {
    const s = $at(near_ids, i);
    if (overlap(oY, hY, cY, oSY, o, s)) if (overlap(oX, hX, cX, oSX, o, s)) if (overlap(oZ, hZ, cZ, oSZ, o, s)) {
      if (SLOPES && $at(sN, s) > 0) { span(s, o, 2); if (in_) { r = 1; if (to_ > high_) high_ = to_; } }
      else { r = 1; const t = $at(oY, s) + ($at(cY, s) + $at(hY, s)) * $at(oSY, s) + $at(hY, o) * $at(oSY, o); if (t > high_) high_ = t; }
    }
  }
  return r;
}
/** After moving by d along x or z: climb what is low or not too steep, and stop against the rest. */
function solveSide(list, half, off, scale, o, d, axis, step, kick) {
  "inline";
  let hit = 0;
  for (let i = 1; i <= near_ids.length; i++) {
    const s = $at(near_ids, i);
    if (overlap(oX, hX, cX, oSX, o, s)) if (overlap(oZ, hZ, cZ, oSZ, o, s)) if (overlap(oY, hY, cY, oSY, o, s)) {
      let climb = step, slanted = 0;
      if (NMOVE) if (falls_) if (climb < 0.12) if ($at(oDyn, s)) climb = 0.12; // it came up under who was falling: land on it, not beside it
      in_ = 1;
      if (SLOPES) if ($at(sN, s)) { span(s, o, 2); slanted = 1; if (flat_ > STEEP) climb += Math.abs(d) * CLIMB + 0.001; else climb = 0; }
      if (BODIES) if ($at(oBody, s)) climb = 0; // it is pushed, not climbed
      if (in_) {
        const y = $at(oY, o);
        let top = to_;
        if (slanted == 0) top = $at(oY, s) + ($at(cY, s) + $at(hY, s)) * $at(oSY, s) + $at(hY, o) * $at(oSY, o);
        top -= $at(cY, o) * $at(oSY, o);
        let up = 0;
        if (top - y < climb) { $put(oY, o, top); up = 1;
          // two that are both low, such as a ramp and the edge of a box: over the higher one
          if (blocked(o)) { up = 0; top = high_ - $at(cY, o) * $at(oSY, o); if (top - y < climb) { $put(oY, o, top); if (blocked(o) == 0) up = 1; } if (up == 0) $put(oY, o, y); } }
        if (up == 0) {
          hit = 1;
          if (BODIES) if ($at(oBody, s)) if (d != 0) $put(kick, s, d);
          if (slanted) { span(s, o, axis); if (d > 0) $put(list, o, from_ - $at(off, o) * $at(scale, o)); else $put(list, o, to_ - $at(off, o) * $at(scale, o)); }
          else {
            const e = $at(half, o) * $at(scale, o) + $at(half, s) * $at(scale, s);
            const c = $at(list, s) + $at(off, s) * $at(scale, s) - $at(off, o) * $at(scale, o);
            if (d > 0) $put(list, o, c - e); else $put(list, o, c + e);
          }
        }
      }
    }
  }
  return hit;
}
/** After moving by d along y. Returns 1: something was hit, 2: and it is a steep side, along which o slid down. */
function solveUp(o, d) {
  "inline";
  let hit = 0;
  for (let i = 1; i <= near_ids.length; i++) {
    const s = $at(near_ids, i);
    if (overlap(oX, hX, cX, oSX, o, s)) if (overlap(oZ, hZ, cZ, oSZ, o, s)) if (overlap(oY, hY, cY, oSY, o, s)) {
      if (SLOPES && $at(sN, s) > 0) {
        span(s, o, 2);
        if (in_) {
          const off = $at(cY, o) * $at(oSY, o);
          if (d > 0) { $put(oY, o, from_ - off); hit = 1; }
          else if (flat_ > STEEP) { $put(oY, o, to_ - off); hit = 1; if (GROUNDS) underId = s; }
          else {
            const x = $at(oX, o), z = $at(oZ, o), nx = $at(qX, side_), nz = $at(qZ, side_), k = (to_ - off - $at(oY, o)) * flat_ / (nx * nx + nz * nz);
            $put(oX, o, x + nx * k); $put(oZ, o, z + nz * k);
            if (blocked(o)) { $put(oX, o, x); $put(oZ, o, z); $put(oY, o, to_ - off); hit = 1; } else if (hit == 0) hit = 2;
          }
        }
      } else {
        const e = $at(hY, o) * $at(oSY, o) + $at(hY, s) * $at(oSY, s), c = $at(oY, s) + $at(cY, s) * $at(oSY, s) - $at(cY, o) * $at(oSY, o);
        hit = 1; if (GROUNDS) underId = s;
        if (d > 0) $put(oY, o, c - e); else $put(oY, o, c + e);
      }
    }
  }
  return hit;
}
function meets(s, o, x, y, z, rx, ry, rz) {
  "inline";
  if (Math.abs(x - $at(oX, s) - $at(cX, s) * $at(oSX, s)) < rx + $at(hX, s) * $at(oSX, s))
    if (Math.abs(z - $at(oZ, s) - $at(cZ, s) * $at(oSZ, s)) < rz + $at(hZ, s) * $at(oSZ, s))
      if (Math.abs(y - $at(oY, s) - $at(cY, s) * $at(oSY, s)) < ry + $at(hY, s) * $at(oSY, s))
        if ($at(oVis, s)) if (s != o) { if (!ATT || !($at(oPar, s) == o)) near_ids.push(s); } // what it carries is not in its way
}
/** Move with sliding collisions against every solid object. Returns true if something was hit. Something that stands on the ground climbs low steps
 * and ramps, and stays on them going down. */
function moveAndSlide(o, dx, dy, dz) {
  near_ids.length = 0;
  if (RIDES) carry(o); // on something that has already moved in this frame
  let step = 0, stay = 0;
  if ($at(oGround, o)) {
    step = $at(hY, o) * $at(oSY, o) * 0.5;
    if (step > STEP) step = STEP;
    if (dy < 0) stay = (Math.abs(dx) + Math.abs(dz)) * CLIMB;
  }
  const rx = $at(hX, o) * $at(oSX, o) + Math.abs(dx), ry = $at(hY, o) * $at(oSY, o) + Math.abs(dy) + step + (Math.abs(dx) + Math.abs(dz)) * CLIMB, rz = $at(hZ, o) * $at(oSZ, o) + Math.abs(dz);
  const x = $at(oX, o) + $at(cX, o) * $at(oSX, o), y = $at(oY, o) + $at(cY, o) * $at(oSY, o), z = $at(oZ, o) + $at(cZ, o) * $at(oSZ, o);
  if (NFIXED) {
    // only the static ones around here, from lists made at export
    let i = 0, n = NFIXED;
    if (rx < REACH) if (rz < REACH) {
      const ix = Math.floor((x - SX0) / SCELL), iz = Math.floor((z - SZ0) / SCELL);
      n = 0;
      if (ix >= 0) if (ix < SNX) if (iz >= 0) if (iz < SNZ) { i = $at(solAt, iz * SNX + ix + 1); n = $at(solN, iz * SNX + ix + 1); }
    }
    $repeat(n, () => { i += 1; const s = $at(solIn, i); meets(s, o, x, y, z, rx, ry, rz); });
  }
  if (TURNS) {
    $put(tuS, o, 1); // what moves like this is an upright box for the others too
    for (let i = 1; i <= NMOVE; i++) {
      const s = $at(solMove, i);
      if ($at(tuN, s) > 0 && $at(tuS, s) == 0 && Math.abs($at(oRX, s)) + Math.abs($at(oRY, s)) + Math.abs($at(oRZ, s)) > 0) meetsTurned(s, o, x, y, z, rx, ry, rz);
      else meets(s, o, x, y, z, rx, ry, rz);
    }
    if (turned_ids.length > 0) turnedIn();
  } else for (let i = 1; i <= NMOVE; i++) { const s = $at(solMove, i); meets(s, o, x, y, z, rx, ry, rz); }
  let hits = 0;
  if (dy < 0) falls_ = 1; else falls_ = 0;
  $put(oX, o, $at(oX, o) + dx); if (near_ids.length > 0) hits += solveSide(oX, hX, cX, oSX, o, dx, 1, step, oKX);
  $put(oZ, o, $at(oZ, o) + dz); if (near_ids.length > 0) hits += solveSide(oZ, hZ, cZ, oSZ, o, dz, 3, step, oKZ);
  $put(oY, o, $at(oY, o) + dy - stay);
  let floor = 0;
  if (near_ids.length > 0) floor = solveUp(o, dy);
  if (TURNS) if (turned_ids.length > 0) turnedOut();
  if (floor == 0) if (stay) $put(oY, o, $at(oY, o) + stay);
  hits += floor;
  $put(oGround, o, 0);
  if (floor == 1) if (dy < 0) $put(oGround, o, 1);
  if (GROUNDS) { if ($at(oGround, o)) $put(oBase, o, underId); else $put(oBase, o, 0); }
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
// What scripts show on screen, in order: slot 1 is the first text() of the frame. A slot is one picture, or one for each letter.
// Nothing happens while slots stay the same. hudK: which place in the scripts it comes from, hudT: its text after a "_", or the number of the picture.
let hudN = 0, hudWas = 0, hudFrom = 0, hudUsed = 0, hudDirty = 0, hudNeed = 0;
function hudReset() {
  for (let i = 1; i <= HUD_SLOTS; i++) $put(hudK, i, 0);
  for (let i = 1; i <= HUD_PIECES; i++) { $put(hudC, i, 0); $put(hudNew, i, 1); }
  hudDirty = 1;
}
/** Position and size are fixed numbers. */
function hudSame(k, text, x, y, size) {
  hudN += 1;
  if (!($at(hudK, hudN) == k && $at(hudT, hudN) == text)) hudSet(k, text, x, y, size);
}
function hudMoving(k, text, x, y, size) {
  hudN += 1;
  if (!($at(hudK, hudN) == k && $at(hudT, hudN) == text && $at(hudX, hudN) == x && $at(hudY, hudN) == y && $at(hudS, hudN) == size)) hudSet(k, text, x, y, size);
}
function hudBarStep(k, x, y, value) {
  let v = Math.round(value * HUD_BAR);
  if (v > HUD_BAR) v = HUD_BAR;
  if (v < 1) { v = 0; if (value > 0.01) v = 1; }
  hudMoving(k, v, x, y, 60);
}
function hudSet(k, text, x, y, size) {
  if (hudN <= HUD_SLOTS) {
    let n = 1;
    if ($at(hudF, k) > 0) n = $len(text) - 1;
    let fits = 0;
    if ($at(hudK, hudN) > 0) if ($at(hudL, hudN) == n) fits = 1;
    $put(hudK, hudN, k); $put(hudT, hudN, text); $put(hudX, hudN, x); $put(hudY, hudN, y); $put(hudS, hudN, size); $put(hudL, hudN, n);
    if (fits) hudPlace(hudN);
    else if (hudFrom == 0) hudFrom = hudN;
  }
}
function hudPlace(s) {
  const k = $at(hudK, s), f = $at(hudF, k), size = $at(hudS, s), y = $at(hudY, s), w = size * $at(hudW, k);
  let x = $at(hudX, s), p = $at(hudP, s), inside = 0;
  if (y < 180) if (y + size * $at(hudH, k) > -180) inside = 1;
  for (let i = 1; i <= $at(hudL, s); i++) {
    let c = 0;
    // Scratch does not let a sprite leave the screen, so hide it there
    if (inside) if (x < 240) if (x + w > -240) {
      if (f > 0) { c = $indexOf(glyphs, $letter($at(hudT, s), i + 1)); if (c > 0) c += f; }
      else c = $at(hudT, s) - f;
    }
    p += 1;
    hudPiece(p, c, x, y, size * 1.6667);
    x += size;
  }
}
function hudPiece(p, c, x, y, size) {
  if (!($at(hudC, p) == c && $at(hudPX, p) == x && $at(hudPY, p) == y && $at(hudPS, p) == size)) {
    $put(hudC, p, c); $put(hudPX, p, x); $put(hudPY, p, y); $put(hudPS, p, size); $put(hudNew, p, 1);
    hudDirty = 1;
  }
}
/** End of the frame: move the pieces when texts appeared, disappeared or changed length, then wake up the clones. */
function hudEnd() {
  if (hudN > HUD_SLOTS) hudN = HUD_SLOTS;
  if (hudN != hudWas || hudFrom > 0) {
    if (hudFrom == 0) hudFrom = hudN + 1;
    let p = 0;
    if (hudFrom > 1) p = $at(hudP, hudFrom - 1) + $at(hudL, hudFrom - 1);
    for (let s = hudFrom; s <= hudN; s++) { $put(hudP, s, p); hudPlace(s); p += $at(hudL, s); }
    if (p > HUD_PIECES) p = HUD_PIECES;
    for (let q = p + 1; q <= hudUsed; q++) hudPiece(q, 0, 0, 0, 0);
    for (let s = hudN + 1; s <= hudWas; s++) $put(hudK, s, 0);
    hudUsed = p;
    if (p > hudNeed) hudNeed = p;
    hudWas = hudN; hudFrom = 0;
  }
  if (hudDirty) { hudDirty = 0; $hudChanged(); }
  hudN = 0;
}
function hudRect(x, y, w, h, color) { $color(color); quad(x, y, x + w, y, x + w, y + h, x, y + h); }
function hudBar(x, y, w, h, value, color, back) {
  hudRect(x, y, w, h, back);
  let v = value;
  if (v > 1) v = 1;
  if (v > 0.01) hudRect(x + 2, y + 2, (w - 4) * v, h - 4, color);
}
`;
