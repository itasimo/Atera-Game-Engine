// The engine of the games made of rooms, in the same dialect as engine/runtime.js.
//
// Per frame:
//   1. walk the tree of cells from near to far. Each cell knows between which columns of the screen it can be seen: at the
//      start only the one with the camera, then every opening passes its columns on. When no cell is waiting, stop.
//      A portal is a wall that shows another place: it becomes one more view, with the camera moved and turned as if the two
//      places were joined, and only the columns of the portal. Its cells are painted just before the one with the portal.
//   2. paint the cells from far to near: floor and ceiling in rows, walls in columns with a pattern, then the things in it.
//      Both have one depth for each stroke, so light can fade with distance.
import base from '../engine/runtime.js';
import { zoneRuntime } from '../engine/zones.js';
import { skyRuntime } from '../engine/sky.js';
import { uiRuntime } from '../engine/screens.js';
import { reachSector } from '../engine/camera.js';
import { soundRuntime } from '../engine/sound.js';
import { hueRuntime } from '../engine/hues.js';
import { particleRuntime } from '../engine/particles.js';
import { physicsRuntime } from '../engine/physics.js';

/** Functions of the polygon engine that work here as they are. */
const grab = name => { const L = base.split('\n'), i = L.findIndex(l => l.startsWith(`function ${name}(`)); return L.slice(i, L[i].endsWith('}') ? i + 1 : L.indexOf('}', i) + 1).join('\n'); };
const hudVars = ['let hudN', 'let folO'].map(k => base.split('\n').find(l => l.startsWith(k))).join('\n');

// a room that is put away is closed like a door: nothing looks or walks into it
export default [zoneRuntime('if (on) $put(sC, p, $at(zC, p)); else { $put(zC, p, $at(sC, p)); $put(sC, p, $at(sF, p)); }', 'zDirty = 1;'), skyRuntime, uiRuntime, soundRuntime, hueRuntime('if (w == 1) { $put(sFM, f, c); if (FLOORS) $put(sFT, f, 0); } else if (w == 2) { $put(sCM, f, c); if (FLOORS) $put(sCT, f, 0); } else $put(sWM, f, c);'), particleRuntime(true), physicsRuntime(true), String.raw`
let eyeX = 0, eyeZ = 0; // the camera of the current view, never exactly on the border of a cell: from there nobody could tell which side is seen
let F = 0, DIMF = 0, hor = 0, W = 3, wc = 0, ws = 0, cy = 0, sy_ = 0;
let eyeH = 1;
let RH = 6, HALF = 3, ROWS = 60; // floors and ceilings: height of a row, in pixels
let eyeY = 0, nv = 1, view = 1, nt = 0;
let ns = 0, nvis = 0, pending = 0, drawn = 0, born = 0, tx1 = 0, tz1 = 0;
let none = 1, zDirty = 0, nhere = NOBJ, nstop = NSOLID, nbut = NBUT;

/** Things, obstacles and buttons of the zones that are loaded: the others are not even looked at. */
function gather() {
  zDirty = 0; nhere = 0; nstop = 0; nbut = 0;
  for (let i = 1; i <= NOBJ; i++) { const z = $at(zOf, i); let on = 1; if (z > 0) on = $at(zOn, z); $put(hereO, i, 0); if (on) { nhere += 1; $put(hereO, nhere, i); } $put(isHere, i, on); }
  for (let i = 1; i <= NSOLID; i++) if ($at(isHere, $at(allStop, i))) { nstop += 1; $put(solidO, nstop, $at(allStop, i)); }
  for (let i = 1; i <= NBUT; i++) if ($at(isHere, $at(allBut, i))) { nbut += 1; $put(butO, nbut, $at(allBut, i)); }
}

function reset() {
  folO = 0;
  if (BODIES) physicsReset();
  for (let i = 1; i <= NOBJ; i++) {
    $put(oX, i, $at(iX, i)); $put(oY, i, $at(iY, i)); $put(oZ, i, $at(iZ, i));
    $put(oRX, i, $at(iRX, i)); $put(oRY, i, $at(iRY, i)); $put(oRZ, i, $at(iRZ, i));
    $put(oSX, i, $at(iSX, i)); $put(oSY, i, $at(iSY, i)); $put(oSZ, i, $at(iSZ, i));
    $put(oVis, i, $at(iVis, i)); $put(oGround, i, 0); $put(oLive, i, $at(iLive, i)); $put(oPic, i, $at(iPic, i)); $put(oCX, i, 1e9);
  }
  for (let i = 1; i <= NSEC; i++) { $put(sF, i, $at(iF, i)); $put(sC, i, $at(iC, i)); $put(sL, i, $at(iL, i)); }
  for (let i = 1; i <= NCELL; i++) { $put(cLo, i, 999); $put(cHi, i, -999); }
  for (let i = 1; i <= NPORT; i++) { $put(pOpen, i, $at(iOpen, i)); $put(pTo, i, $at(iTo, i)); }
  for (let i = 1; i <= NBUT; i++) { const o = $at(allBut, i); $put(oOn, o, $at(iOn, o)); $put(oPressed, o, 0); $put(oPress, o, 0); }
  for (let i = 1; i <= NSEC; i++) { $put(sFM, i, $at(iFM, i)); $put(sCM, i, $at(iCM, i)); $put(sWM, i, $at(iWM, i)); if (FLOORS) { $put(sFT, i, $at(iFT, i)); $put(sCT, i, $at(iCT, i)); } }
  if (ZONES) { zoneReset(); gather(); }
  if (SKY) skyReset();
  if (VOICES) soundReset();
  if (HUES) hueReset();
  if (PARTS) partsReset();
  born = 0;
}
/** The cell at this point, or 0 inside solid rock. */
function cellAt(x, z) {
  let n = ROOT;
  $until(n < 1, () => { if ($at(nA, n) * x + $at(nB, n) * z > $at(nC, n)) n = $at(nL, n); else n = $at(nR, n); });
  return -n;
}
/** The cell where the centre of o is, looked for only when it has moved. */
function whereIs(o) {
  if (!($at(oX, o) == $at(oCX, o) && $at(oZ, o) == $at(oCZ, o))) { $put(oCX, o, $at(oX, o)); $put(oCZ, o, $at(oZ, o)); $put(oCell, o, cellAt($at(oX, o), $at(oZ, o))); }
}

// ------------------------------------------------------------------ what can be seen
/** Cell c can be seen between these columns, and these heights of the screen. */
function show(c, x0, x1, y0, y1) {
  "inline";
  if ($at(cHi, c) < -900) { pending += 1; $put(cT, c, y1); $put(cB, c, y0); }
  else { if (y1 > $at(cT, c)) $put(cT, c, y1); if (y0 < $at(cB, c)) $put(cB, c, y0); }
  if (x0 < $at(cLo, c)) $put(cLo, c, x0);
  if (x1 > $at(cHi, c)) $put(cHi, c, x1);
}
/** Mouth p is seen from the current view: open one more view on the other side, or make the one it already has wider. */
function through(p, x0, x1, y0, y1) {
  let k = $at(pView, p);
  if (!($at(pBy, p) == view)) {
    k = 0;
    if (nv < VIEWS) if (x1 - x0 > 1) {
      const q = $at(pTo, p), c = -($at(pNX, p) * $at(pNX, q) + $at(pNZ, p) * $at(pNZ, q)), s = $at(pNZ, p) * $at(pNX, q) - $at(pNX, p) * $at(pNZ, q);
      const dx = eyeX - $at(pX, p), dz = eyeZ - $at(pZ, p);
      nv += 1; k = nv;
      $put(wX, k, $at(pX, q) + c * dx - s * dz); $put(wZ, k, $at(pZ, q) + s * dx + c * dz);
      $put(wY, k, eyeY + $at(sF, $at(pSec, q)) - $at(sF, $at(pSec, p)));
      $put(wS, k, c * sy_ - s * cy); $put(wC, k, s * sy_ + c * cy);
      $put(wLo, k, x0); $put(wHi, k, x1); $put(wB, k, y0); $put(wT, k, y1); $put(wP, k, q);
      $put(wNext, k, $at(vKid, nvis)); $put(vKid, nvis, k);
      $put(pBy, p, view); $put(pView, p, k);
    }
  } else {
    if (x0 < $at(wLo, k)) $put(wLo, k, x0);
    if (x1 > $at(wHi, k)) $put(wHi, k, x1);
    if (y0 < $at(wB, k)) $put(wB, k, y0);
    if (y1 > $at(wT, k)) $put(wT, k, y1);
  }
  $put(gP, ns, k);
}
function useView(k) {
  view = k; eyeX = $at(wX, k); eyeY = $at(wY, k); eyeZ = $at(wZ, k); cy = $at(wC, k); sy_ = $at(wS, k);
}
/** A view through a portal begins from the cells along its other side. */
function enter(k) {
  let i = $at(pAt, $at(wP, k));
  $repeat($at(pN, $at(wP, k)), () => {
    i += 1;
    const e = $at(pEdge, i), px = $at(eX, e) - eyeX, pz = $at(eZ, e) - eyeZ, len = $at(eLen, e), qx = px + $at(eNZ, e) * len, qz = pz - $at(eNX, e) * len;
    const az = sy_ * px + cy * pz, bz = sy_ * qx + cy * qz;
    let x0 = $at(wLo, k), x1 = $at(wHi, k);
    // from outside, the end of the edge is on the left
    if (bz >= NEAR) { const x = (cy * qx - sy_ * qz) * F / bz; if (x > x0) x0 = x; }
    if (az >= NEAR) { const x = (cy * px - sy_ * pz) * F / az; if (x < x1) x1 = x; }
    const c = $at(eFrom, e);
    if (x1 > x0) show(c, x0, x1, $at(wB, k), $at(wT, k));
  });
}
function visit(c) {
  const lo = $at(cLo, c), hi = $at(cHi, c), s = $at(cS, c), n = $at(cEN, c);
  $put(cLo, c, 999); $put(cHi, c, -999);
  pending -= 1; nvis += 1;
  $put(vCell, nvis, c); $put(vFrom, nvis, ns); $put(vLo, nvis, lo); $put(vHi, nvis, hi); $put(vKid, nvis, 0); $put(vFirst, nvis, 0);
  const yt = $at(cT, c), yb = $at(cB, c);
  $put(vT, nvis, yt); $put(vB, nvis, yb);
  let e = $at(cE, c), close = 1e9, small = 1e9;
  let px = $at(eX, e + 1) - eyeX, pz = $at(eZ, e + 1) - eyeZ;
  // every edge ends where the next one begins
  let ax = cy * px - sy_ * pz, az = sy_ * px + cy * pz, bx = 0, bz = 0;
  $repeat(n, () => {
    e += 1;
    px = $at(eEX, e) - eyeX; pz = $at(eEZ, e) - eyeZ; bx = cy * px - sy_ * pz; bz = sy_ * px + cy * pz;
    if (az < close) close = az;
    if (ax * bz < bx * az) if (az > NEAR || bz > NEAR) { // in front, and seen from inside
      let sa = 0, xa = 0, ua = $at(eU, e), sb = 0, xb = 0, ub = ua + $at(eLen, e);
      const u0 = ua;
      if (az < NEAR) { const t = (NEAR - az) / (bz - az); sa = F / NEAR; xa = (ax + (bx - ax) * t) * sa; ua += (ub - u0) * t; } else { sa = F / az; xa = ax * sa; }
      if (bz < NEAR) { const t = (NEAR - bz) / (az - bz); sb = F / NEAR; xb = (bx + (ax - bx) * t) * sb; ub += (u0 - ub) * t; } else { sb = F / bz; xb = bx * sb; }
      let x0 = lo, x1 = hi;
      // an end that is behind the eye: that side of the picture is all wall
      if (az >= NEAR) if (xa > lo) x0 = xa;
      if (bz >= NEAR) if (xb < hi) x1 = xb;
      if (x1 - x0 > 0.01) {
        const d = (sb - sa) / (xb - xa), v = (ub * sb - ua * sa) / (xb - xa);
        ns += 1;
        $put(gE, ns, e); $put(gX0, ns, x0); $put(gX1, ns, x1); $put(gS, ns, sa - xa * d); $put(gD, ns, d); $put(gU, ns, ua * sa - xa * v); $put(gV, ns, v); $put(gP, ns, 0);
        // how big a unit looks at the two ends: walls, floors and openings all start from these
        const l0 = sa + d * (x0 - xa), l1 = sa + d * (x1 - xa);
        $put(gL0, ns, l0); $put(gL1, ns, l1);
        if (l0 < small) small = l0;
        if (l1 < small) small = l1;
        const to = $at(eTo, e), p = $at(eP, e);
        if (to > 0 || p > 0) {
          let top = $at(sC, s), low = $at(sF, s);
          if (to > 0) {
            if ($at(eIn, e) == 0) {
              const q = $at(cS, to);
              if ($at(sC, q) < top) top = $at(sC, q);
              if ($at(sF, q) > low) low = $at(sF, q);
            }
          } else if ($at(pOpen, p) && $at(pTo, p) > 0) {
            const q = $at(pSec, $at(pTo, p)), h = low + $at(sC, q) - $at(sF, q);
            if (h < top) top = h;
          } else top = low;
          if (top > low) {
            // the opening is also a window from bottom to top: beyond it, what is above or below cannot be seen
            let y0 = hor + (low - eyeY) * l0, y1 = hor + (top - eyeY) * l0;
            const y2 = hor + (low - eyeY) * l1, y3 = hor + (top - eyeY) * l1;
            if (y2 < y0) y0 = y2;
            if (y3 > y1) y1 = y3;
            if (y0 < yb) y0 = yb;
            if (y1 > yt) y1 = yt;
            if (y1 > y0) if (to > 0) show(to, x0, x1, y0, y1); else through(p, x0, x1, y0, y1);
          }
        }
      }
    }
    ax = bx; az = bz;
  });
  if (close < NEAR) close = NEAR;
  $put(vNear, nvis, close); $put(vSmall, nvis, small);
}
function look() {
  "inline";
  ns = 0; nvis = 0; nv = 1; pending = 0;
  $put(wX, 1, camX + 0.00071); $put(wY, 1, camY); $put(wZ, 1, camZ + 0.00113); $put(wC, 1, $cos(camYaw)); $put(wS, 1, $sin(camYaw));
  for (let i = 1; i <= NPORT; i++) $put(pBy, i, 0);
  let k = 0;
  $until(k >= nv, () => {
    k += 1;
    useView(k);
    $put(wFrom, k, nvis);
    if (k == 1) { const c = cellAt(eyeX, eyeZ); if (c > 0) show(c, -240, 240, -180, 180); } else enter(k);
    let sp = 1; $put(stack, 1, ROOT);
    $until(sp < 1 || pending < 1, () => {
      const n = $at(stack, sp);
      if (n > 0) {
        if ($at(nA, n) * eyeX + $at(nB, n) * eyeZ > $at(nC, n)) { $put(stack, sp, $at(nR, n)); $put(stack, sp + 1, $at(nL, n)); }
        else { $put(stack, sp, $at(nL, n)); $put(stack, sp + 1, $at(nR, n)); }
        sp += 1;
      } else {
        sp -= 1;
        if (n < 0) if ($at(cHi, -n) > -900) visit(-n);
      }
    });
    $put(wTo, k, nvis);
  });
  $put(vFrom, nvis + 1, ns);
}

// ------------------------------------------------------------------ floors and ceilings
/** At x the border jumps from a height to another: the row in between begins, or ends, there. */
function jump(x, a, b, r0, r1) {
  let i = Math.max(a, b);
  i = Math.ceil((180 + HALF - i) / RH);
  if (i >= r0) if (i <= r1) if (180 + HALF - i * RH > Math.min(a, b)) if (b > a) { if ($at(rowL, i) == 999) $put(rowL, i, x); } else if ($at(rowR, i) == -999) $put(rowR, i, x);
}
/** side: 1 for the floor, -1 for the ceiling, which is the same thing upside down. h: distance from the eye, up or down. */
function plane(v, side, h, color, light, tex) {
  const H = side * hor, lo = $at(vLo, v), hi = $at(vHi, v), first = $at(vFrom, v), n = $at(vFrom, v + 1) - first, s = $at(cS, $at(vCell, v));
  const top = H - h * $at(vSmall, v);
  let g = first;
  // seen almost from the side, or far: a strip lower than a row and a bit is one line, whatever its borders are
  let y1_ = top, y0_ = H - h * F / $at(vNear, v);
  if (side > 0) { if (y1_ > $at(vT, v)) y1_ = $at(vT, v); if (y0_ < $at(vB, v)) y0_ = $at(vB, v); }
  else { if (y1_ > -$at(vB, v)) y1_ = -$at(vB, v); if (y0_ < -$at(vT, v)) y0_ = -$at(vT, v); }
  const thin = y1_ - y0_;
  if (thin < RH * 1.5) {
    if (thin > 0) {
      const y = (y0_ + y1_) / 2;
      let a = lo + thin / 2, b = hi - thin / 2;
      if (b < a) { a = (lo + hi) / 2; b = a; }
      shadeAt(color, light, H - y, DIMF * h);
      $size(thin + 1); $goto(a, side * y); $down(); $goto(b, side * y); $up();
    }
  } else {
  let r0 = Math.floor((180 - top) / RH) + 1, r1 = Math.ceil((180 - H + h * F / $at(vNear, v)) / RH);
  // only the rows inside the window through which this cell is seen
  let a0 = Math.floor((180 - $at(vT, v)) / RH), a1 = Math.ceil((180 - $at(vB, v)) / RH) + 1;
  if (side < 0) { a0 = Math.floor((180 + $at(vB, v)) / RH); a1 = Math.ceil((180 + $at(vT, v)) / RH) + 1; }
  if (a0 < 1) a0 = 1;
  if (a1 > ROWS) a1 = ROWS;
  if (r0 < a0) r0 = a0;
  if (r1 > a1) r1 = a1;
  if (r1 >= r0) {
    let r = r0;
    $repeat(r1 - r0 + 1, () => { $put(rowL, r, 999); $put(rowR, r, -999); r += 1; });
    let skirts = 0, last = -999, begin = -999, left = 999, right = -999, px = 999, pe = 0, fx = 999, fe = 0;
    g = first;
    $repeat(n, () => {
      g += 1;
      const x0 = $at(gX0, g), x1 = $at(gX1, g), y0 = H - h * $at(gL0, g), y1 = H - h * $at(gL1, g), to = $at(eTo, $at(gE, g));
      // a wall or a step will cover what sticks out of the border; where the other side is lower, stay inside and follow the border with a line
      let k = -HALF;
      if (to > 0) {
        const q = $at(cS, to);
        let gap = 0;
        if (q == s) gap = 0; // the same room goes on
        else if (side > 0) { if ($at(sF, q) < $at(sF, s)) gap = 1; else if ($at(sF, q) == $at(sF, s)) if (!($at(sFM, q) == color && $at(sL, q) == $at(sL, s))) gap = 1; }
        else if ($at(sC, q) > $at(sC, s)) gap = 1; else if ($at(sC, q) == $at(sC, s)) if (!($at(sCM, q) == color && $at(sL, q) == $at(sL, s))) gap = 1;
        if (gap) { k = HALF; skirts += 1; $put(skirt, skirts, g); }
      } else if ($at(gP, g) > 0) {
        const q = $at(pSec, $at(pTo, $at(eP, $at(gE, g))));
        if (side > 0 || $at(sC, q) - $at(sF, q) >= $at(sC, s) - $at(sF, s)) { k = HALF; skirts += 1; $put(skirt, skirts, g); }
      }
      // the borders are in order around the cell, but the first of the list can be in the middle of the screen
      if (x0 == px) { if (Math.abs(y0 - k - pe) > 1) jump(x0, pe, y0 - k, r0, r1); }
      if (fx == 999) { fx = x0; fe = y0 - k; }
      px = x1; pe = y1 - k;
      if (x0 < left) { left = x0; begin = y0 - k; }
      if (x1 > right) { right = x1; last = y1 - k; }
      const d = y1 - y0;
      if (Math.abs(d) > 0.01) {
        // rows whose edge, k above or below their middle, is between the two ends
        let a = y1, b = y0;
        if (d < 0) { a = y0; b = y1; }
        let i = Math.ceil((180 + HALF - a + k) / RH), j = Math.ceil((180 + HALF - b + k) / RH) - 1;
        if (i < r0) i = r0;
        if (j > r1) j = r1;
        if (j >= i) {
          const m = (x1 - x0) / d;
          let x = x0 + (180 + HALF - i * RH + k - y0) * m;
          const step = RH * m;
          if (d > 0) $repeat(j - i + 1, () => { $put(rowL, i, x); x -= step; i += 1; });
          else $repeat(j - i + 1, () => { $put(rowR, i, x); x -= step; i += 1; });
        }
      }
    });
    if (px == fx) if (Math.abs(fe - pe) > 1) jump(px, pe, fe, r0, r1);
    // below its first and last corner the floor is as wide as what can be seen
    r = Math.ceil((180 + HALF - begin) / RH);
    if (r < r0) r = r0;
    if (r1 >= r) $repeat(r1 - r + 1, () => { $put(rowL, r, lo); r += 1; });
    r = Math.ceil((180 + HALF - last) / RH);
    if (r < r0) r = r0;
    if (r1 >= r) $repeat(r1 - r + 1, () => { $put(rowR, r, hi); r += 1; });

    $size(RH + 1);
    if (FLOORS) eyeH = h;
    const deep = DIMF * h;
    const step = -side * RH;
    let y = side * (180 + HALF - r0 * RH), down = H - side * y;
    r = r0;
    let a = 999, b = -999;
    $repeat(r1 - r0 + 1, () => {
      // where two kinds of borders meet a row can have no end of its own: then it is the one of the row before
      if ($at(rowL, r) < 999) a = $at(rowL, r);
      if ($at(rowR, r) > -999) b = $at(rowR, r);
      if (b > a) {
        let l = light + deep / down;
        if (l > SHADES) l = SHADES; else if (down < 1) l = SHADES;
        if (FLOORS && tex > 0) floorRow(tex, a, b, y, h / down, l);
        else { $color($at(ramp, color + l)); $goto(a, y); $down(); $goto(b, y); $up(); }
      }
      y += step; down += RH; r += 1;
    });
    if (skirts) {
      let i = 0;
      $repeat(skirts, () => {
        i += 1;
        const f = $at(skirt, i), x0 = $at(gX0, f), x1 = $at(gX1, f), y0 = H - h * $at(gL0, f), y1 = H - h * $at(gL1, f);
        const dx = x1 - x0, dy = y1 - y0, l = Math.sqrt(dx * dx + dy * dy), nx = dy / l * HALF, ny = -dx / l * HALF;
        shadeAt(color, light, H - (y0 + y1) / 2, deep);
        $goto(x0 + nx, side * (y0 + ny)); $down(); $goto(x1 + nx, side * (y1 + ny)); $up();
      });
    }
  }
  }
}
/** One row of a floor with a texture, from a to b: from the border of a pixel of the picture to the next one, and a new color only where it changes.
 * pu: units of the world in a pixel of the screen, all along the row. The smaller pictures are for what is far: there a pixel would be thinner than what can be seen. */
function floorRow(tex_, a, b, y, pu, l) {
  let tex = tex_;
  if ($at(fFr, tex) > 1) tex += Math.floor(time * $at(fFps, tex)) % $at(fFr, tex);
  let p = $at(fAt, tex) + 1, n = 16, t = $at(fSize, tex) / 16;
  // wide enough along the row, and not lower than the row is
  const deep = pu * F, need = Math.max(pu * 12 * detail, pu * pu * F / eyeH * RH * 0.55);
  $until(t >= need || n < 4, () => { p += n * n; n /= 2; t += t; });
  if (n < 4) { $color($at(ramp, $at(fFlat, tex) + l)); $goto(a, y); $down(); $goto(b, y); $up(); }
  else {
    const du = pu * cy / t, dv = -pu * sy_ / t, u = (eyeX + deep * sy_) / t + a * du, v = (eyeZ + deep * cy) / t + a * dv, end = b - a;
    let i = Math.floor(u), j = Math.floor(v), su = 1e9, sv = 1e9, tu = 1e9, tv = 1e9, iu = 1, iv = n;
    if (du > 0.00001) { su = 1 / du; tu = (i + 1 - u) * su; } else if (du < -0.00001) { su = -1 / du; tu = (u - i) * su; iu = -1; }
    if (dv > 0.00001) { sv = 1 / dv; tv = (j + 1 - v) * sv; } else if (dv < -0.00001) { sv = -1 / dv; tv = (v - j) * sv; iv = -n; }
    i = i % n; j = j % n * n;
    let row = p + j, c = $at(fCol, row + i), at = 0;
    const all = n * n;
    $color($at(ramp, c + l)); $goto(a, y); $down();
    $until(at >= end, () => {
      if (tu < tv) { at = tu; tu += su; i = (i + iu) % n; } else { at = tv; tv += sv; j = (j + iv) % all; row = p + j; }
      if ($at(fCol, row + i) != c) if (at < end) { $goto(a + at, y); c = $at(fCol, row + i); $color($at(ramp, c + l)); }
    });
    $goto(b, y); $up();
  }
}
/** The color of a floor at a row that is "down" pixels from the horizon. */
function shadeAt(color, light, down, deep) {
  "inline";
  let l = light + deep / down;
  if (down < 1 || l > SHADES) l = SHADES;
  $color($at(ramp, color + l));
}

// ------------------------------------------------------------------ walls
let yT = 180, yB = -180;
/** A piece of wall between two heights measured from the eye. */
function wall(g, top, low, kind, light) {
  const a = $at(gL0, g), b = $at(gL1, g);
  if (hor + top * a > yB || hor + top * b > yB) if (hor + low * a < yT || hor + low * b < yT) {
    let mat = kind;
    if (MOVING) if ($at(mFr, kind) > 1) mat += Math.floor(time * $at(mFps, kind)) % $at(mFr, kind); // its frames are one after the other
    const th = $at(mSize, mat);
    if ($at(mCols, mat) == 0 || (th * a < 12 && th * b < 12)) fill(g, top, low, mat, light, a, b);
    else { columns(g, top, low, mat, light); if ($at(mLineN, mat)) lines(g, top, low, mat, light); }
  }
}
/** One color: a shape for each step of light. */
function fill(g, top, low, mat, light, a, b) {
  "inline";
  const s0 = $at(gS, g), sd = $at(gD, g), color = $at(mFlat, mat);
  let x = $at(gX0, g), s = a, l = DIMF / a + light;
  const dark = DIMF / b + light;
  let n = 1;
  if (l < SHADES || dark < SHADES) n = Math.ceil(Math.abs(dark - l) / 1.2);
  if (n < 1) n = 1;
  if (n > 12) n = 12;
  const dl = (dark - l) / n;
  let k = n;
  $repeat(n, () => {
    k -= 1;
    let t = $at(gX1, g), z = b;
    if (k > 0) { z = DIMF / (l + dl - light); t = (z - s0) / sd; }
    let m = l + dl / 2;
    if (m > SHADES) m = SHADES;
    $color($at(ramp, color + m));
    quad(x, hor + low * s, t, hor + low * z, t, hor + top * z, x, hor + top * s);
    x = t; s = z; l += dl;
  });
}
/**
 * A texture: one stroke for each column of the screen, that changes color at every change of the picture. Far away a smaller picture takes its place.
 * What changes evenly along the wall goes on by adding. Most walls are in view from top to bottom at both ends: then no column needs any check.
 */
function columns(g, top, low, mat, light) {
  const s0 = $at(gS, g), sd = $at(gD, g), tile = $at(mSize, mat), over = yT + 4, under = yB - 4;
  $size(W + 0.7);
  let n = Math.ceil(($at(gX0, g) + 240) / W - 0.5);
  const count = Math.ceil(($at(gX1, g) + 240) / W - 0.5) - n;
  if (count > 0) {
    let x = (n + 0.5) * W - 240, th = s0 + sd * x;
    let y = hor + top * th + 0.6, end = hor + low * th - 0.6, u = ($at(gU, g) + $at(gV, g) * x) * 32;
    const ds = sd * W, dy = top * ds, de = low * ds, du = $at(gV, g) * W * 32, y2 = y + dy * (count - 1), e2 = end + de * (count - 1);
    let whole = 0;
    if (y <= over) if (y2 <= over) if (end > under) if (e2 > under) if (y - end > 0.01) if (y2 - e2 > 0.01) whole = 1;
    th *= tile;
    if (whole) strokes(1, count, x, th, y, end, u, ds * tile, dy, de, du, mat, light, tile, over, under);
    else strokes(0, count, x, th, y, end, u, ds * tile, dy, de, du, mat, light, tile, over, under);
  }
}
/** th: how high one repetition of the picture looks here. u: which column of the picture, of 32. */
function strokes(whole, count, x_, th_, y_, end_, u_, dt_, dy, de, du, mat, light, tile, over, under) {
  "inline";
  const all = $at(mCol, mat) + 1, flat_ = $at(mFlat, mat), mid = 48 * detail, near = 112 * detail, haze = DIMF * tile;
  let x = x_, th = th_, y = y_, end = end_, u = u_;
  $repeat(count, () => {
    let see = 1;
    if (whole == 0) { see = 0; if (y > end) if (end < yT) if (y > yB) see = 1; }
    if (whole || see) {
      let l = light + haze / th;
      if (l > SHADES) l = SHADES;
      if (th < 12) {
        $color($at(ramp, flat_ + l));
        if (whole || y <= over) $goto(x, y - wc); else $goto(x, over - wc);
        $down();
        if (whole == 0 && end < under) $goto(x, under); else $goto(x, end + wc);
      } else {
        let p = 0, z = y, stop = end + wc;
        if (th > near) p = $at(tCols, all + Math.floor(u / th) % 32); else if (th > mid) p = $at(tCols, all + 32 + Math.floor(u / th / 2) % 16); else p = $at(tCols, all + 48 + Math.floor(u / th / 4) % 8);
        if (whole) $goto(x, y - wc);
        else {
          if (stop < under) stop = under;
          if (y > over) {
            z -= Math.floor((y - over) / th) * th;
            $until($at(tEnd, p) * th >= z - over, () => { p += 1; });
            z -= $at(tEnd, p) * th + $at(tLen, p) * th;
            $goto(x, over);
          } else $goto(x, y - wc);
        }
        $color($at(ramp, $at(tCol, p) + l));
        $down();
        z += $at(tLen, p) * th;
        $until(z < stop, () => {
          $sety(z);
          p = $at(tAfter, p);
          $color($at(ramp, $at(tCol, p) + l));
          z += $at(tLen, p) * th;
        });
        $sety(stop);
      }
      $up();
    }
    x += W; th += dt_; y += dy; end += de; u += du;
  });
}
/** The parts of a pattern that run along the whole wall, like the joints between rows of bricks: one line instead of a stroke in each column. */
function lines(g, top, low, mat, light) {
  const s0 = $at(gS, g), sd = $at(gD, g), x0 = $at(gX0, g), x1 = $at(gX1, g), tile = $at(mSize, mat), a = s0 + sd * x0, b = s0 + sd * x1;
  if (tile * a >= 20 || tile * b >= 20) {
    const n = Math.ceil((x1 - x0) / 40), dx = (x1 - x0) / n, ds = sd * dx;
    let base = top;
    // rows of the pattern above the screen
    let m = a;
    if (b < a) m = b;
    if (hor + top * m > 180) base -= Math.floor((top - (180 - hor) / m) / tile) * tile;
    $until(base <= low || (hor + base * a < -184 && hor + base * b < -184), () => {
      let i = $at(mLine, mat);
      $repeat($at(mLineN, mat), () => {
        i += 1;
        const h = base - $at(lAt, i) * tile, k = $at(lH, i) * tile;
        if (h > low) if (hor + h * a < 184 || hor + h * b < 184) {
          let x = x0 + k * a / 2, s = s0 + sd * x + ds / 2;
          $goto(x, hor + h * a);
          $repeat(n, () => {
            let l = light + DIMF / s;
            if (l > SHADES) l = SHADES;
            $size(k * s + 0.4); $color($at(ramp, $at(lCol, i) + l));
            if (tile * s >= 20) $down(); else $up();
            x += dx; 
            if (x > x1 - k * b / 2) x = x1 - k * b / 2;
            $goto(x, hor + h * (s0 + sd * x));
            s += ds;
          });
          $up();
        }
      });
      base -= tile;
    });
  }
}

// ------------------------------------------------------------------ things
/** Which of the cells in view, first + 1 to end, is cell c? 0: none. */
function slotOf(c, first, end) {
  "inline";
  let k = $at(seq, c);
  if (k > end || k <= first) k = 0; else if (!($at(vCell, k) == c)) k = 0;
  return k;
}
/** Thing o is painted with cell k, in order of distance: all of it, or n strips of its picture. */
function putThing(o, k, z, from, n) {
  if (k > 0) if (nt < TMAX) {
    nt += 1;
    $put(tO, nt, o); $put(tZ, nt, z); $put(tCut, nt, from); $put(tCuts, nt, n);
    let i = $at(vFirst, k), before = 0;
    $until(i == 0 || $at(tZ, i) < z, () => { before = i; i = $at(tNext, i); });
    $put(tNext, nt, i);
    if (before) $put(tNext, before, nt); else $put(vFirst, k, nt);
  }
}
/** Is there nothing just in front of this point of thing o? off: how far from its centre, to the right. */
function openTo(o, off, z) {
  const x = $at(oX, o) + cy * off, w = $at(oZ, o) - sy_ * off, y = $at(oY, o) + 0.05;
  let t = 0.15, ok = 1;
  $repeat(4, () => {
    if (ok) if (t < z) { const d = cellAt(x + (eyeX - x) * t / z, w + (eyeZ - w) * t / z); if (d > 0) { if ($at(sF, $at(cS, d)) > y) ok = 0; } else ok = 0; }
    t *= 2;
  });
  return ok;
}
/** Put every thing that this view can see in the list of its cell, from far to near. */
function sortThings(k0) {
  const first = $at(wFrom, k0), end = $at(wTo, k0);
  let v = first;
  $repeat(end - first, () => { v += 1; $put(seq, $at(vCell, v), v); });
  const lo = $at(wLo, k0), hi = $at(wHi, k0);
  let at_ = 0;
  $repeat(ZONES ? nhere : NOBJ, () => {
  at_ += 1;
  const o = ZONES ? $at(hereO, at_) : at_;
  if ($at(oVis, o)) if ($at(oPic, o)) {
    let wide = $at(oSX, o) * 0.5;
    if (PARTS) if ($at(oPt, o) > 0) wide = $at(ptR, $at(oPt, o)) * $at(oSY, o) + $at(oPtE, o);
    const px = $at(oX, o) - eyeX, pz = $at(oZ, o) - eyeZ, z = sy_ * px + cy * pz;
    if (z > 0.2) {
      const s = F / z, x = (cy * px - sy_ * pz) * s;
      let w = Math.min(wide, 0.6);
      if (x - wide * s < hi) if (x + wide * s > lo) {
        whereIs(o);
        const c = $at(oCell, o);
        let k = 0, across = 0;
        if (c > 0) k = slotOf(c, first, end);
        const cut = $at(picCut, $at(oPic, o)) > 0 && $at(oFlat, o) == 0;
        if (cut) w = $at(picA, $at(oPic, o)) * $at(oSY, o) / 2;
        if (c > 0) {
          let e = $at(cE, c);
          const ox = $at(oX, o), oz = $at(oZ, o);
          $repeat($at(cEN, c), () => {
            e += 1;
            const to = $at(eTo, e);
            if (to > 0) if ($at(eD, e) - $at(eNX, e) * ox - $at(eNZ, e) * oz < Math.abs($at(eNX, e) * cy - $at(eNZ, e) * sy_) * w) {
              if (cut) across = 1;
              else { // what cannot be cut goes with the cell that is painted last, or half of it would be painted over
                const j = slotOf(to, first, end);
                if (j > 0) if (k == 0 || j < k) k = j;
              }
            }
          });
        }
        if (across) {
          // it sticks out into another cell: each strip of the picture is painted with the cell where it is, so that what is in front of that strip covers it
          const own = k, y = $at(oY, o);
          let i = 0, from = 1, now = 0, at = w / CUTS - w;
          $repeat(CUTS, () => {
            i += 1;
            const d = cellAt($at(oX, o) + cy * at, $at(oZ, o) - sy_ * at);
            let j = own;
            // rock, high steps and low ceilings do not cut it when they are behind: there it is in front of them, like the rest of it
            if (d > 0) if (d != c) {
              const q = $at(cS, d), there = slotOf(d, first, end);
              if ($at(sF, q) < y + STEP && $at(sC, q) > y + STEP) j = there;
              else if (there > 0) if (own == 0 || there < own) j = there;
            }
            if (i == 1) now = j;
            if (j != now) {
              // columns of the wall behind are round and a little wider than the cell: the one painted last also has the strip next to it, if nothing is in front of that
              const wide_ = now > 0 && j > 0;
              if (wide_ && j < now) { putThing(o, now, z, from, i - from); from = i; if (openTo(o, at - 2 * w / CUTS, z)) from -= 1; }
              else { let more = 0; if (wide_) if (openTo(o, at, z)) more = 1; putThing(o, now, z, from, i - from + more); from = i; }
              now = j;
            }
            at += 2 * w / CUTS;
          });
          if (from == 1) putThing(o, now, z, 1, 0); else putThing(o, now, z, from, CUTS + 1 - from);
        } else putThing(o, k, z, 1, 0);
      }
    }
  }
  });
}
function things(v, light) {
  "inline";
  let i = $at(vFirst, v);
  $until(i == 0, () => {
    const o = $at(tO, i), z = $at(tZ, i), s = F / z;
    $phase('thing', o);
    let p = $at(oPic, o);
    if (MOVES) if ($at(picN, p) > 1) p += Math.floor(time * $at(picFps, p)) % $at(picN, p);
    let l = light + z * DIM;
    if (l > SHADES) l = SHADES;
    if ($at(oGlow, o)) l = 1;
    if (PARTS && $at(oPt, o) > 0) particles(o, z, 0);
    else if ($at(oFlat, o)) flat(o, l);
    else {
      $goto((cy * ($at(oX, o) - eyeX) - sy_ * ($at(oZ, o) - eyeZ)) * s, hor + ($at(oY, o) - eyeY) * s);
      if ($at(tCuts, i) > 0) {
        p = $at(picCut, p) + $at(tCut, i) - 1;
        $costume(p); $scale(100 * $at(oSY, o) * s / $at(picH, p)); $bright((1 - l) * (92 / SHADES)); $stamp();
        $repeat($at(tCuts, i) - 1, () => { p += 1; $costume(p); $stamp(); });
      } else { $costume(p); $scale(100 * $at(oSY, o) * s / $at(picH, p)); $bright((1 - l) * (92 / SHADES)); $stamp(); }
      $costume(none); $scale(1 / 0);
    }
    i = $at(tNext, i);
  });
}
/** A button on a wall: a plate, and a square on it that shows if it is on. */
function flat(o, light) {
  const a = $at(oRY, o), tx = $cos(a) * $at(oSX, o) * 0.5, tz = -$sin(a) * $at(oSX, o) * 0.5, px = $at(oX, o) - eyeX, pz = $at(oZ, o) - eyeZ;
  if (px * $sin(a) + pz * $cos(a) < 0) { // seen from the front
    // the ends, from left to right: facing it, its own right is on the left
    const mx = cy * px - sy_ * pz, mz = sy_ * px + cy * pz, dx = cy * tx - sy_ * tz, dz = sy_ * tx + cy * tz;
    if (mz - Math.abs(dz) > NEAR) {
      const y = $at(oY, o) - eyeY, tall = $at(oSY, o);
      $color($at(ramp, PLATE + light));
      side4(mx, mz, dx, dz, y, tall);
      if (tall * F / mz > 5) {
        let c = OFF, l = light;
        if ($at(oOn, o)) { c = ON; l = 1; }
        $color($at(ramp, c + l));
        side4(mx, mz, dx * 0.6, dz * 0.6, y + tall * 0.2, tall * 0.6);
      }
    }
  }
}
function side4(mx, mz, dx, dz, y, tall) {
  const a = F / (mz + dz), b = F / (mz - dz);
  quad((mx + dx) * a, hor + y * a, (mx - dx) * b, hor + y * b, (mx - dx) * b, hor + (y + tall) * b, (mx + dx) * a, hor + (y + tall) * a);
}

function paint(v) {
  "inline";
  const c = $at(vCell, v), s = $at(cS, c);
  let light = (1 - $at(sL, s)) * SHADES + 1;
  if (light < 1) light = 1;
  const low = $at(sF, s) - eyeY, top = $at(sC, s) - eyeY;
  yT = $at(vT, v); yB = $at(vB, v);
  $phase('floor', s);
  if (low < 0) { let t = 0; if (FLOORS) t = $at(sFT, s); plane(v, 1, -low, $at(sFM, s), light, t); }
  if (top > 0) if ($at(sSky, s) == 0) { let t = 0; if (FLOORS) t = $at(sCT, s); plane(v, -1, top, $at(sCM, s), light, t); }
  $phase('wall', s);
  let g = $at(vFrom, v);
  $repeat($at(vFrom, v + 1) - g, () => {
    g += 1;
    const e = $at(gE, g);
    if ($at(eIn, e) == 0) { // the room does not end here
    const to = $at(eTo, e), shade = light + $at(eK, e);
    if (to == 0) {
      if ($at(gP, g) > 0) {
        const q = $at(pSec, $at(pTo, $at(eP, e))), b = low + $at(sC, q) - $at(sF, q);
        if (top - b > 0.001) wall(g, top, b, $at(sWM, s), shade);
      } else if ($at(eP, e) > 0 && $at(pOpen, $at(eP, e))) wall(g, top, low, $at(sWM, s), SHADES); // too many portals one behind the other
      else wall(g, top, low, $at(sWM, s), shade);
    } else {
      const q = $at(cS, to), m = $at(sWM, q), a = $at(sF, q) - eyeY, b = $at(sC, q) - eyeY;
      if (a - low > 0.001) wall(g, Math.min(a, top), low, m, shade);
      if (top - b > 0.001) if (a < top) if ($at(sSky, s) == 0 || $at(sSky, q) == 0) wall(g, top, Math.max(Math.max(a, b), low), m, shade);
    }
    }
  });
  $phase('order');
  things(v, light);
}
let worked = 1e9;
function render() {
  $phase('ready');
  if (ZONES) { zones(); if (zDirty) gather(); }
  if (PARTS) partsTick();
  if (PARTS && ADAPT) crowd();
  F = 240 / $tan(camFov / 2); DIMF = DIM * F;
  // looking up and down moves the picture instead of turning it, so walls stay vertical
  hor = -F * $tan(camPitch);
  for (let i = 1; i <= nbut; i++) { const o = $at(butO, i); $put(oPressed, o, $at(oPress, o)); $put(oPress, o, 0); }
  $phase('order');
  look();
  // everything in view is known and nothing is painted yet. A frame takes about as long as 56 borders, plus those in view (measured on random
  // maps: this explains four fifths of the differences). So what this frame will take is known now, and it is this frame that gets simpler, not the next one
  if (ADAPT) {
    const work = ns + 56, all = load * work / worked;
    if (all > 29 && work > worked * 1.04) { detail *= all / 26; if (detail > 3) detail = 3; }
    worked = work;
  }
  W = Math.round(COLW * detail); wc = W * 0.35;
  RH = Math.round(ROWH * detail); HALF = RH / 2; ROWS = Math.ceil(360 / RH);
  nt = 0;
  $phase('sky');
  $clear();
  // under everything, the floor of this room in the dark: a pixel left out between two far borders is not seen
  if (nvis > 0) { $size(700); $color($at(ramp, $at(sFM, $at(cS, $at(vCell, 1))) + 14)); $goto(0, 0); $down(); $up(); }
  // the sky goes under the rest: rooms without a ceiling just leave it there
  if (SKY) if (OPEN) { let i = 0, open = 0; $until(open > 0 || i >= nvis, () => { i += 1; open = $at(sSky, $at(cS, $at(vCell, i))); }); if (open) drawSky(hor); }
  $phase('order');
  let sp = 1; $put(stack, 1, 1);
  useView(1); $put(wLo, 1, -240); $put(wHi, 1, 240); $put(wCur, 1, $at(wTo, 1)); sortThings(1);
  $until(sp < 1, () => {
    const k = $at(stack, sp), v = $at(wCur, k);
    if (v <= $at(wFrom, k)) { sp -= 1; if (sp > 0) useView($at(stack, sp)); }
    else {
      const kid = $at(vKid, v);
      if (kid > 0) { // what is beyond a portal of this cell comes first
        $put(vKid, v, $at(wNext, kid)); sp += 1; $put(stack, sp, kid);
        useView(kid); $put(wCur, kid, $at(wTo, kid)); sortThings(kid);
      } else { paint(v); $put(wCur, k, v - 1); }
    }
  });
  $phase('sky');
  if (SKY && VEIL) drawVeil();
  $phase('rest');
  drawn = ns;
}

// ------------------------------------------------------------------ gameplay helpers
let hit_ = 0, fl_ = 0, ce_ = 0, up_ = 0;
/** Push o out of the borders around it that it cannot pass, and find the floor and the ceiling under and over its whole circle. */
function settle(o, r, tall) {
  whereIs(o);
  const c = $at(oCell, o);
  if (c > 0) {
    let i = $at(cNear, c);
    const s = $at(cS, c), y = $at(oY, o);
    fl_ = $at(sF, s); ce_ = $at(sC, s);
    $repeat($at(cNearN, c), () => {
      i += 1;
      const e = $at(nearE, i), ex = $at(eX, e), ez = $at(eZ, e), nx = $at(eNX, e), nz = $at(eNZ, e);
      const px = $at(oX, o) - ex, pz = $at(oZ, o) - ez;
      let d = px * nx + pz * nz;
      if (Math.abs(d) < r) {
        let t = px * nz - pz * nx, qx = 0, qz = 0;
        const len = $at(eLen, e);
        let ok = 1;
        if (t < 0) { qx = px; qz = pz; ok = 0; }
        else if (t > len) { qx = px - nz * len; qz = pz + nx * len; ok = 0; }
        let k = Math.abs(d);
        if (ok == 0) k = Math.sqrt(qx * qx + qz * qz);
        if (k < r) {
          const to = $at(eTo, e), p = $at(eP, e);
          let stop = 1;
          if (p > 0) { if ($at(pOpen, p) && $at(pTo, p) > 0) { const q = $at(pSec, $at(pTo, p)), f = $at(sF, $at(pSec, p)), g = f + $at(sC, q) - $at(sF, q); if (g - f >= tall) if (g >= y + tall) { stop = 0; if (g < ce_) ce_ = g; } } }
          else          if (to > 0) {
            const a = $at(cS, $at(eFrom, e)), b = $at(cS, to);
            let f = $at(sF, a), g = $at(sC, a);
            if ($at(sF, b) > f) f = $at(sF, b);
            if ($at(sC, b) < g) g = $at(sC, b);
            if (f <= y + up_) if (g >= y + tall) if (g - f >= tall) { stop = 0; if (f > fl_) fl_ = f; if (g < ce_) ce_ = g; }
          }
          if (stop) {
            hit_ = 1;
            if (ok) { if (d > 0) d = r - d; else d = -r - d; $put(oX, o, $at(oX, o) + nx * d); $put(oZ, o, $at(oZ, o) + nz * d); }
            else if (k > 0.0001) { k = (r - k) / k; $put(oX, o, $at(oX, o) + qx * k); $put(oZ, o, $at(oZ, o) + qz * k); }
          }
        }
      }
    });
  }
}
let tc = 1, ts = 0, crossed = 0;
/** If o went from (x, z) through a portal, take it to the other side. tc, ts: how much its way turns. */
function cross(o, x, z) {
  crossed = 0;
  let p = 0;
  $repeat(NPORT, () => {
    p += 1;
    if (crossed == 0) if ($at(pOpen, p)) {
      const nx = $at(pNX, p), nz = $at(pNZ, p), dx = $at(oX, o) - $at(pX, p), dz = $at(oZ, o) - $at(pZ, p);
      if (dx * nx + dz * nz > 0) if ((x - $at(pX, p)) * nx + (z - $at(pZ, p)) * nz <= 0) if (Math.abs(dx * nz - dz * nx) < $at(pHalf, p)) {
        const q = $at(pTo, p);
        if (q > 0) {
          crossed = 1;
          tc = -(nx * $at(pNX, q) + nz * $at(pNZ, q)); ts = nz * $at(pNX, q) - nx * $at(pNZ, q);
          // a hair inside, so that it is surely in the room
          $put(oX, o, $at(pX, q) + tc * dx - ts * dz - $at(pNX, q) * 0.001); $put(oZ, o, $at(pZ, q) + ts * dx + tc * dz - $at(pNZ, q) * 0.001);
          $put(oY, o, $at(oY, o) + $at(sF, $at(pSec, q)) - $at(sF, $at(pSec, p)));
          $put(oRY, o, $at(oRY, o) - $atan2(ts, tc));
        }
      }
    }
  });
}
/** Press the button in front of o, if there is one within reach. */
function use(o) {
  let best = 1.8, b = 0;
  const fx = $sin($at(oRY, o)), fz = $cos($at(oRY, o));
  for (let i = 1; i <= nbut; i++) {
    const p = $at(butO, i), dx = $at(oX, p) - $at(oX, o), dz = $at(oZ, p) - $at(oZ, o), d = Math.sqrt(dx * dx + dz * dz);
    if (d < best) if ($at(oVis, p)) if (dx * fx + dz * fz > d * 0.5) if (dx * $sin($at(oRY, p)) + dz * $cos($at(oRY, p)) < 0) if (Math.abs($at(oY, p) - $at(oY, o)) < 2.5) { best = d; b = p; }
  }
  if (b > 0) { $put(oPress, b, 1); if ($at(oOn, b)) $put(oOn, b, 0); else $put(oOn, b, 1); }
  return b > 0;
}
/** Is the middle of o in a room, over its floor? In a closed door it can stay where it is. */
function fits(o, tall) {
  const c = cellAt($at(oX, o), $at(oZ, o));
  let ok = 0;
  if (c > 0) { const s = $at(cS, c), f = $at(sF, s), g = $at(sC, s); if (g <= f) ok = $at(oGround, o); else if (f <= $at(oY, o) + up_ + 0.001) if (g >= $at(oY, o) + tall * 0.5) ok = 1; }
  return ok;
}
/** Move with sliding collisions against walls, steps that are too high, low ceilings and solid things. Returns true if something was hit.
 * Something that stands on the ground climbs low steps, and stays on them going down. */
function moveAndSlide(o, dx, dy, dz) {
  const r = $at(oSX, o) * 0.5, tall = $at(oSY, o), was = $at(oGround, o);
  up_ = 0;
  if (was) up_ = STEP;
  hit_ = 0; fl_ = -1e9; ce_ = 1e9;
  const far = Math.abs(dx) + Math.abs(dz);
  let n = Math.ceil(far / 0.25);
  if (n < 1) n = 1;
  if (n > 12) n = 12;
  let mx = dx / n, mz = dz / n;
  $repeat(n, () => {
    let x = $at(oX, o), z = $at(oZ, o);
    $put(oX, o, x + mx); $put(oZ, o, z + mz);
    if (NPORT > 0) {
      cross(o, x, z);
      if (crossed) { const m = tc * mx - ts * mz; mz = ts * mx + tc * mz; mx = m; x = $at(oX, o); z = $at(oZ, o); }
    }
    for (let i = 1; i <= nstop; i++) {
      const s = $at(solidO, i);
      if (s != o) if ($at(oVis, s)) {
        const px = $at(oX, o) - $at(oX, s), pz = $at(oZ, o) - $at(oZ, s), k = r + $at(oSX, s) * 0.5;
        if (Math.abs(px) < k) if (Math.abs(pz) < k) if ($at(oY, o) < $at(oY, s) + $at(oSY, s)) if ($at(oY, s) < $at(oY, o) + tall) {
          const d = Math.sqrt(px * px + pz * pz);
          if (d < k) if (d > 0.0001) { hit_ = 1;
            if (BODIES) if ($at(oBody, s)) { const w = -(mx * px + mz * pz) / d * n; if (w > 0) { $put(oKX, s, -px * w / d); $put(oKZ, s, -pz * w / d); } }
            $put(oX, o, $at(oX, s) + px * k / d); $put(oZ, o, $at(oZ, s) + pz * k / d); }
        }
      }
    }
    settle(o, r, tall);
    if (hit_) settle(o, r * 0.999, tall); // the push of one wall can end inside another
    // fast and small things could have gone through: then try along one side only, or stay
    if (fits(o, tall) == 0) {
      hit_ = 1;
      $put(oX, o, x + mx); $put(oZ, o, z); settle(o, r, tall);
      if (fits(o, tall) == 0) { $put(oX, o, x); $put(oZ, o, z + mz); settle(o, r, tall); }
      if (fits(o, tall) == 0) { $put(oX, o, x); $put(oZ, o, z); settle(o, r * 0.999, tall); }
    }
  });
  let y = $at(oY, o) + dy;
  $put(oGround, o, 0);
  if (ce_ < y + tall) { y = ce_ - tall; hit_ = 1; }
  if (fl_ > y || (was && dy <= 0 && y - fl_ < STEP)) { if (fl_ > y) hit_ = 1; y = fl_; if (dy <= 0) $put(oGround, o, 1); }
  $put(oY, o, y);
  return hit_ > 0;
}
/** Is there no wall between the middle of o and the middle of p? Follows the line from cell to cell, like a ray. */
function sees(o, p) {
  whereIs(o); whereIs(p);
  const x = $at(oX, o), z = $at(oZ, o), y = $at(oY, o) + $at(oSY, o) * 0.8, dx = $at(oX, p) - x, dz = $at(oZ, p) - z, dy = $at(oY, p) + $at(oSY, p) * 0.7 - y, end = $at(oCell, p);
  let c = $at(oCell, o), i = 0;
  $until(c == end || c == 0 || i > 60, () => {
    i += 1;
    let t = 1e9, go = 0, e = $at(cE, c);
    $repeat($at(cEN, c), () => {
      e += 1;
      const k = $at(eNX, e) * dx + $at(eNZ, e) * dz;
      if (k > 0.000001) { const j = ($at(eD, e) - $at(eNX, e) * x - $at(eNZ, e) * z) / k; if (j < t) { const q = (x + dx * j - $at(eX, e)) * $at(eNZ, e) - (z + dz * j - $at(eZ, e)) * $at(eNX, e); if (q > -0.001) if (q < $at(eLen, e) + 0.001) { t = j; go = $at(eTo, e); } } }
    });
    if (go > 0) {
      const h = y + dy * t, a = $at(cS, c), b = $at(cS, go);
      if (h < $at(sF, a) || h > $at(sC, a) || h < $at(sF, b) || h > $at(sC, b)) go = 0;
    }
    c = go;
  });
  return c > 0 && c == end;
}
` + reachSector, ...['moveForward', 'moveRight', 'distanceTo', 'lookAt', 'cameraLookAt', 'cameraFollow', 'overlap', 'touches', 'fillQuad', 'quad', 'triangle', 'fillTri', 'hudText'].map(grab), hudVars,
...['hudReset', 'hudSame', 'hudMoving', 'hudBarStep', 'hudSet', 'hudPlace', 'hudPiece', 'hudEnd', 'hudRect', 'hudBar'].map(grab),
grab('spawnCopy').replace('$put(oMat, o, 0); ', '$put(oPic, o, $at(iPic, o)); $put(oCX, o, 1e9); ')].join('\n');
