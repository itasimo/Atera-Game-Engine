// Things that fall, bounce and are pushed (Physics in their Details), and solid things that turn. A game without them has none of this.
import { hull } from './order.js';

/** weight: how much of the speed of who pushes it takes, from 0 (nobody moves it) to 1. grip: how soon it stops on the ground. */
export const NEW_BODY = { gravity: 1, bounce: 0.3, grip: 0.4, push: 0.8, rolls: false };
const N = v => +(+v || 0).toFixed(4), in01 = v => N(Math.max(0, Math.min(1, v)));
export const bodyCode = b => { const q = { ...NEW_BODY, ...b }; return `on update { self.physicsStep(${N(q.gravity)}, ${in01(q.bounce)}, ${in01(q.grip)}, ${in01(q.push)}, ${q.rolls ? 1 : 0}) }`; };
/** Lists and constants of a level. */
export function bodyLists(scene) {
  const some = scene.objects.some(o => o.body), z = () => some ? scene.objects.map(() => 0) : [];
  return { lists: { oBody: some ? scene.objects.map(o => o.body ? 1 : 0) : [], oVX: z(), oVY: z(), oVZ: z(), oKX: z(), oKZ: z() }, consts: { BODIES: some ? 1 : 0 } };
}

/** Polygon 3D: the real sides of a solid thing that can turn, before it is turned. Null if the box around it is all there is. */
export function turningSides(verts, faces, most) { const l = faces.length <= 60 ? hull(verts, faces, 0.01) : null; return l && l.length <= most ? l : null; }

export const physicsRuntime = sector => `
function physicsReset() {
  for (let i = 1; i <= oBody.length; i++) { $put(oVX, i, 0); $put(oVY, i, 0); $put(oVZ, i, 0); $put(oKX, i, 0); $put(oKZ, i, 0); }
}
/** Give something a speed, besides the one that it has. */
function push(o, x, y, z) { $put(oVX, o, $at(oVX, o) + x); $put(oVY, o, $at(oVY, o) + y); $put(oVZ, o, $at(oVZ, o) + z); }
/** One frame of something that falls, bounces and is pushed. */
function physicsStep(o, gravity, bounce, grip, give, rolls) {
  let vx = $at(oVX, o), vy = $at(oVY, o), vz = $at(oVZ, o);
  if (dt > 0.001) {
    // who pushes left here how far it wanted to go
    if ($at(oKX, o) != 0) { const p = $at(oKX, o) * give / dt; if (p * vx < 0 || Math.abs(p) > Math.abs(vx)) vx = p; $put(oKX, o, 0); }
    if ($at(oKZ, o) != 0) { const p = $at(oKZ, o) * give / dt; if (p * vz < 0 || Math.abs(p) > Math.abs(vz)) vz = p; $put(oKZ, o, 0); }
  }
${sector ? '' : `  let held = 0; // attached to something: it goes with it, and falls again when it is let go
  if (ATT) if ($at(oPar, o) > 0) { held = 1; $put(oVX, o, 0); $put(oVY, o, 0); $put(oVZ, o, 0); $put(oGround, o, 0); }
`}  // still, on something that is still: a look now and then is enough
  if (${sector ? '' : 'held == 0 && '}!(vx == 0 && vy == 0 && vz == 0 && $at(oGround, o) > 0 && Math.random() > 0.2)) {
    vy -= 26 * gravity * dt;
    if (vy < -40) vy = -40;
    const y0 = $at(oY, o), far = Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz)) * dt, size = ${sector ? 'Math.min($at(oSX, o), $at(oSY, o)) * 0.8' : 'Math.min($at(hX, o) * $at(oSX, o), $at(hY, o) * $at(oSY, o), $at(hZ, o) * $at(oSZ, o)) * 1.6'};
    let n = 1;
    if (far > size) { n = Math.ceil(far / size); if (n > 6) n = 6; }
    const k = dt / n;
    $repeat(n, () => {
      const x = $at(oX, o), y = $at(oY, o), z = $at(oZ, o), yaw = $at(oRY, o);
      moveAndSlide(o, vx * k, vy * k, vz * k);
      if ($at(oRY, o) != yaw) { // through a portal: its speed turns with it
        const a = $at(oRY, o) - yaw, c = $cos(a), s = $sin(a), w = vx;
        vx = w * c + vz * s; vz = vz * c - w * s;
      } else {
        const ex = $at(oX, o) - x - vx * k, ez = $at(oZ, o) - z - vz * k, e = Math.sqrt(ex * ex + ez * ez);
        if (e > 0.0005) {
          const into = (vx * ex + vz * ez) / e;
          if (into < 0) { const b = (1 + bounce) * into / e; vx -= ex * b; vz -= ez * b; }
        }
      }
      if ($at(oGround, o)) { vy = -vy * bounce; if (vy < 1.2) vy = 0; }
      else if (vy > 0) if ($at(oY, o) - y < vy * k * 0.5) vy = 0;
    });
    const speed = Math.sqrt(vx * vx + vz * vz);
    if ($at(oGround, o)) if (speed > 0) {
      const less = grip * 20 * dt;
      if (speed <= less) { vx = 0; vz = 0; } else { vx -= vx * less / speed; vz -= vz * less / speed; }
    }
    ${sector ? '' : `if (rolls) if (speed > 0.05) { $put(oRY, o, $atan2(vx, vz)); $put(oRX, o, ($at(oRX, o) - speed * dt * 57.3 / ($at(hY, o) * $at(oSY, o))) % 360); }`}
    // what it stands on is moving: no rest
    if (vy == 0) if (Math.abs($at(oY, o) - y0) > 0.0005) vy = -0.01;
  }
  $put(oVX, o, vx); $put(oVY, o, vy); $put(oVZ, o, vz);
}
`;

/** Polygon 3D: solid things that are turned during the game collide with their real shape, only while something moves near them. */
export const turnRuntime = `
let turned_ids = [];
/** The sides of s as it is turned now, and the box around it. */
function turnSolid(s) {
  const cy = $cos($at(oRY, s)), sy = $sin($at(oRY, s)), cx = $cos($at(oRX, s)), sx = $sin($at(oRX, s)), cz = $cos($at(oRZ, s)), sz = $sin($at(oRZ, s)), s1 = $at(oSX, s), s2 = $at(oSY, s), s3 = $at(oSZ, s);
  const c1 = cy * sx, c2 = sy * sx;
  const r1 = cy * cz - c2 * sz, r2 = -cy * sz - c2 * cz, r3 = sy * cx, r4 = cx * sz, r5 = cx * cz, r6 = sx, r7 = -sy * cz - c1 * sz, r8 = sy * sz - c1 * cz, r9 = cy * cx;
  const h1 = $at(hX, s) * s1, h2 = $at(hY, s) * s2, h3 = $at(hZ, s) * s3, k1 = $at(cX, s) * s1, k2 = $at(cY, s) * s2, k3 = $at(cZ, s) * s3;
  $put(tuHX, s, Math.abs(r1) * h1 + Math.abs(r2) * h2 + Math.abs(r3) * h3); $put(tuHY, s, Math.abs(r4) * h1 + Math.abs(r5) * h2 + Math.abs(r6) * h3); $put(tuHZ, s, Math.abs(r7) * h1 + Math.abs(r8) * h2 + Math.abs(r9) * h3);
  $put(tuCX, s, r1 * k1 + r2 * k2 + r3 * k3); $put(tuCY, s, r4 * k1 + r5 * k2 + r6 * k3); $put(tuCZ, s, r7 * k1 + r8 * k2 + r9 * k3);
  let i = $at(sP, s), j = $at(tuP, s);
  $repeat($at(tuN, s), () => {
    i += 1; j += 1;
    const a = $at(tuX, j) / s1, b = $at(tuY, j) / s2, c = $at(tuZ, j) / s3, l = Math.sqrt(a * a + b * b + c * c);
    $put(qX, i, (r1 * a + r2 * b + r3 * c) / l); $put(qY, i, (r4 * a + r5 * b + r6 * c) / l); $put(qZ, i, (r7 * a + r8 * b + r9 * c) / l); $put(tuE, j, $at(tuD, j) / l);
  });
}
/** Is a solid thing that is turned near what moves? Then it goes in the list. */
function meetsTurned(s, o, x, y, z, rx, ry, rz) {
  let near = $at(oVis, s);
  if (s == o) near = 0;
  if (ATT) if ($at(oPar, s) == o) near = 0; // what it carries is not in its way
  if (near) {
    const key = $at(oRX, s) * 1.3719 + $at(oRY, s) + $at(oRZ, s) * 0.7231 + $at(oSX, s) * 411.7 + $at(oSY, s) * 631.3 + $at(oSZ, s) * 877.9;
    if ($at(tuK, s) != key) { $put(tuK, s, key); turnSolid(s); }
    if (Math.abs(x - $at(oX, s) - $at(tuCX, s)) < rx + $at(tuHX, s)) if (Math.abs(z - $at(oZ, s) - $at(tuCZ, s)) < rz + $at(tuHZ, s)) if (Math.abs(y - $at(oY, s) - $at(tuCY, s)) < ry + $at(tuHY, s)) { near_ids.push(s); turned_ids.push(s); }
  }
}
/** For as long as something moves, these are like ramps and turned boxes that never move. Then they are again what the drawing knows. */
function turnedIn() {
  for (let i = 1; i <= turned_ids.length; i++) {
    const s = $at(turned_ids, i), s1 = $at(oSX, s), s2 = $at(oSY, s), s3 = $at(oSZ, s), x = $at(oX, s), y = $at(oY, s), z = $at(oZ, s);
    turned_ids.push2($at(hX, s), $at(hY, s), $at(hZ, s), $at(cX, s), $at(cY, s), $at(cZ, s));
    $put(hX, s, $at(tuHX, s) / s1); $put(hY, s, $at(tuHY, s) / s2); $put(hZ, s, $at(tuHZ, s) / s3); $put(cX, s, $at(tuCX, s) / s1); $put(cY, s, $at(tuCY, s) / s2); $put(cZ, s, $at(tuCZ, s) / s3);
    $put(sN, s, $at(tuN, s));
    let q = $at(sP, s), j = $at(tuP, s);
    $repeat($at(tuN, s), () => { q += 1; j += 1; $put(qD, q, $at(tuE, j) + $at(qX, q) * x + $at(qY, q) * y + $at(qZ, q) * z); });
  }
}
function turnedOut() {
  for (let i = 1; i <= turned_ids.length; i++) {
    const s = $at(turned_ids, i);
    $put(hX, s, $at(tuOX, s)); $put(hY, s, $at(tuOY, s)); $put(hZ, s, $at(tuOZ, s)); $put(cX, s, $at(tuPX, s)); $put(cY, s, $at(tuPY, s)); $put(cZ, s, $at(tuPZ, s)); $put(sN, s, 0);
  }
  turned_ids.length = 0;
}
`.replace(/^.*push2.*\n/m, '');
