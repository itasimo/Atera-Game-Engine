// Objects attached to others (an arm to a body, a wheel to a car) and animations made of poses.
//
// In a project every object has its own place in the world, and `parent` is the id of the one it is attached to. The export works
// out where it is relative to that one; in the game its place in the world is worked out again in each frame, parents first.
import { rotation, apply } from './meshes.js';

const D = 180 / Math.PI, flip = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], R4 = v => Math.round(v * 1e4) / 1e4 || 0;
const mul = (a, b) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
/** Rotation matrix → rx, ry, rz in degrees. */
export function angles(m) {
  const s = Math.max(-1, Math.min(1, m[5])); if (Math.abs(s) > 0.99999) return [Math.asin(s) * D, Math.atan2(-m[6], m[0]) * D, 0].map(R4);
  return [Math.asin(s) * D, Math.atan2(m[2], m[8]) * D, Math.atan2(m[3], m[4]) * D].map(R4);
}
const place = o => [o.x || 0, o.y || 0, o.z || 0], turn = o => rotation(o.rx || 0, o.ry || 0, o.rz || 0);
/** Where o is as seen from p: [rx, ry, rz, x, y, z]. */
export function localOf(p, o) { const r = flip(turn(p)), a = place(p); return [...angles(mul(r, turn(o))), ...apply(r, place(o).map((v, k) => v - a[k])).map(R4)]; }
/** The opposite: the place in the world of something at `l` from p. */
export function worldOf(p, l, k = 1) { const r = turn(p), a = place(p), q = apply(r, l.slice(3).map(v => v * k)).map((v, i) => R4(v + a[i])), [rx, ry, rz] = angles(mul(r, rotation(l[0], l[1], l[2]))); return { x: q[0], y: q[1], z: q[2], rx, ry, rz }; }

/** Place in the list of the parent of each object, or -1. Wrong and circular ones count as none. */
export function parentsOf(objects) {
  const at = new Map(objects.map((o, i) => [o.id, i])), p = objects.map((o, i) => { const k = o.parent !== undefined ? at.get(o.parent) ?? -1 : -1; return k === i ? -1 : k; });
  p.forEach((_, i) => { const seen = new Set([i]); for (let k = p[i]; k >= 0; k = p[k]) { if (seen.has(k)) { p[i] = -1; break; } seen.add(k); } }); return p;
}
/** Everything attached to this object, near and far, parents first. */
export function below(objects, id) { const out = [], go = q => { for (const o of objects) if (o.parent === q && !out.includes(o) && o.id !== id) { out.push(o); go(o.id); } }; go(id); return out; }
/** New ids for a set of objects that is copied; the links between them, and the poses, follow. */
export function copyTree(list, newId) { const ids = new Map(list.map(o => [o.id, newId(o)])); return list.map(o => { const c = structuredClone(o); c.id = ids.get(o.id); if (ids.has(o.parent)) c.parent = ids.get(o.parent); for (const a of c.clips || []) for (const k of a.keys) k.pose = Object.fromEntries(Object.entries(k.pose).map(([id, v]) => [ids.get(id) || id, v])); for (const a of [c.motion, ...(c.motion?.then || []), ...(c.trigger?.actions || []), ...(c.trigger?.leave || [])]) if (ids.has(a?.target)) a.target = ids.get(a.target); return c; }); }
/** What is attached to something that moves, moves too. */
export function moveTogether(scene) {
  const p = parentsOf(scene.objects); if (p.every(k => k < 0)) return scene; const moves = i => i >= 0 && (scene.objects[i].mobility === 'movable' || moves(p[i]));
  // one round shadow for all of it, the one of the biggest part
  const top = i => p[i] < 0 ? i : top(p[i]), drawn = o => o.mesh !== 'empty' && !o.light && o.visible !== false && o.castShadow !== false, wide = o => Math.abs(o.sx * o.sz), big = new Map();
  scene.objects.forEach((o, i) => { const t = top(i), b = big.get(t); if (drawn(o) && (b === undefined || wide(o) > wide(scene.objects[b]))) big.set(t, i); });
  return { ...scene, objects: scene.objects.map((o, i) => { const t = top(i); return !moves(i) || !(p[i] >= 0 || p.includes(i)) ? o : { ...o, ...(p[i] >= 0 && { mobility: 'movable' }), castShadow: big.get(t) === i }; }) };
}
/** Does some script ask what an object stands on? */
export const grounds = scene => Object.values(scene.assets?.scripts || {}).some(s => /\.\s*ground\b/.test(String(s)));
export const attaches = scene => Object.values(scene.assets?.scripts || {}).some(s => /\.\s*(attach|detach)\s*\(/.test(String(s)));

const CH = ['RX', 'RY', 'RZ', 'X', 'Y', 'Z'], FOLLOWS = c => !!c && c.view !== 'fixed' && c.view !== 'scene';
/** The keys of an animation, in order and with one at the beginning and one at the end. */
export function keysOf(c) {
  const length = Math.max(0.05, +c.length || 1), loop = c.loop !== false, keys = (c.keys || []).filter(k => k.t <= length + 1e-6).sort((a, b) => a.t - b.t); if (!keys.length) keys.push({ t: 0, pose: {} });
  if (keys[0].t > 0) keys.unshift({ ...(loop ? keys.at(-1) : keys[0]), t: 0 }); if (keys.at(-1).t < length - 1e-6) keys.push({ ...(loop ? keys[0] : keys.at(-1)), t: length }); return { keys, length, loop };
}
/** The place of each part at time t: ids of the parts, and where they are when a pose says nothing. */
export function poseAt({ keys, length, loop }, t, ids, rest) {
  t = loop ? ((t % length) + length) % length : Math.min(t, length); let k = 0; while (k < keys.length - 2 && keys[k + 1].t <= t) k++; const a = keys[k], b = keys[k + 1] || a, f = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 0;
  return ids.map((id, i) => (a.pose[id] || rest[i]).map((v, c) => v + ((b.pose[id] || rest[i])[c] - v) * f));
}
function sample(clip, ids, rest) {
  const c = keysOf(clip); let fast = 0; // the fastest change, in steps small enough not to be seen
  for (let k = 0; k + 1 < c.keys.length; k++) { const dt = c.keys[k + 1].t - c.keys[k].t; if (dt > 0) ids.forEach((id, i) => { const a = c.keys[k].pose[id] || rest[i], b = c.keys[k + 1].pose[id] || rest[i]; a.forEach((v, j) => { fast = Math.max(fast, Math.abs(b[j] - v) / dt / (j < 3 ? 1.5 : 0.012)); }); }); }
  const n = Math.max(1, Math.round(c.length * Math.min(30, Math.max(3, fast), 400 / c.length))), rate = n / c.length; return { rate, loop: c.loop, rows: Array.from({ length: c.loop ? n : n + 1 }, (_, i) => poseAt(c, i / rate, ids, rest)) };
}

/** Lists and constants for attachRuntime. dyn(i): does object i move? */
export function attachLists(L, scene, dyn) {
  const objects = scene.objects, p = parentsOf(objects).map((k, i) => k >= 0 && dyn(i) ? k : -1), n = objects.length, depth = i => p[i] < 0 ? 0 : 1 + depth(p[i]);
  const att = p.map((k, i) => i).filter(i => p[i] >= 0).sort((a, b) => depth(a) - depth(b) || p[a] - p[b]), on = att.length > 0 || attaches(scene), zeros = () => new Array(on ? n : 0).fill(0);
  const rest = objects.map((o, i) => p[i] < 0 ? [0, 0, 0, 0, 0, 0] : localOf(objects[p[i]], o)), names = ['RX', 'RY', 'RZ', 'X', 'Y', 'Z'];
  names.forEach((k, j) => { L['i_L' + k] = on ? rest.map(r => r[j]) : []; L['l' + k] = L['i_L' + k].slice(); });
  // a camera that follows somebody is attached in its own way: its script puts it in its place, and only has to know who it goes with
  const loose = attaches(scene), at = new Map(objects.map((o, i) => [o.id, i + 1])), soft = objects.map(o => loose && FOLLOWS(o.camera) && at.get(o.camera.target) || 0);
  L.oSoft = soft.some(Boolean) ? soft.map(k => k ? 1 : 0) : []; for (const k of ['oRide', ...CH.flatMap(c => ['q' + c, 'w' + c])]) L[k + '_'] = loose ? zeros() : []; L.oBase = grounds(scene) ? new Array(n).fill(0) : [];
  L.iAtt = att.map(i => i + 1); L.att = on ? [...L.iAtt, ...new Array(n - att.length).fill(0)] : []; L.iPar = on ? p.map((k, i) => soft[i] || k + 1) : []; L.oPar = L.iPar.slice(); L.oShow = zeros(); L.oK = zeros();
  // Animations: poses at some times. All the poses in between are worked out here, so that the game only copies numbers, and only the ones
  // that change in that animation. Slow animations have fewer of them. Parts that a pose does not have are where they were at the beginning
  for (const k of ['rO', 'uFrom', 'uPart', 'cRate', 'cCount', 'cLoop', 'cPose', 'cWide', 'sFrom', 'sPart', 'sOff', 'pose', 'aClip', 'aTime', 'aSpeed', 'aBlend', 'aFrame', ...CH.map(c => 'uN' + c), ...CH.map(c => 'sN' + c)]) L[k] = [];
  const clips = new Map(), known = new Map();
  objects.forEach((o, i) => {
    if (!o.clips?.length) return; const parts = below(objects, o.id).map(q => objects.indexOf(q)).filter(j => p[j] >= 0), r = parts.map(j => rest[j]); if (!parts.length) return;
    const made = o.clips.map(c => sample(c, parts.map(j => objects[j].id), r)), mine = {}, moved = (k, v) => made.some(m => m.rows.some(q => Math.abs(q[k][v] - r[k][v]) > 1e-3)), used = CH.map((c, v) => parts.map((j, k) => k).filter(k => moved(k, v)));
    L.rO.push(i + 1); L.uFrom.push(L.uPart.length); CH.forEach((c, v) => { L['uN' + c].push(used[v].length); L.uPart.push(...used[v].map(k => parts[k] + 1)); });
    o.clips.forEach((c, at) => {
      const { rows, loop, rate } = made[at], data = rows.flatMap(q => used.flatMap((ks, v) => ks.map(k => R4(q[k][v])))), key = data.join(); if (!known.has(key)) { known.set(key, L.pose.length); for (const v of data) L.pose.push(v); } // copies share it
      L.cRate.push(rate); L.cCount.push(rows.length); L.cLoop.push(loop ? 1 : 0); L.cPose.push(known.get(key)); L.cWide.push(used.flat().length); L.sFrom.push(L.sPart.length); let off = 0;
      CH.forEach((ch, v) => { let n = 0; for (const k of used[v]) { off++; if (rows.some(q => Math.abs(q[k][v] - rows[0][k][v]) > 1e-3)) { L.sPart.push(parts[k] + 1); L.sOff.push(off); n++; } } L['sN' + ch].push(n); });
      mine[c.name] = L.cRate.length;
    });
    clips.set(i, mine);
  });
  if (clips.size) for (const k of ['aClip', 'aTime', 'aSpeed', 'aBlend', 'aFrame']) L[k] = new Array(n).fill(0);
  return { parents: p, clips, consts: { RIDES: loose ? 1 : 0, SOFT: L.oSoft.length ? 1 : 0, GROUNDS: L.oBase.length ? 1 : 0, ATT: on ? 1 : 0, NATT: att.length, NCLIP: clips.size } };
}

export const attachRuntime = String.raw`
let natt = 0;
function attachReset() {
  natt = NATT;
  for (let i = 1; i <= iPar.length; i++) {
    $put(oPar, i, $at(iPar, i)); $put(oShow, i, $at(iVis, i)); $put(oK, i, 1); if (RIDES) $put(oRide_, i, 0);
    $put(lX, i, $at(i_LX, i)); $put(lY, i, $at(i_LY, i)); $put(lZ, i, $at(i_LZ, i)); $put(lRX, i, $at(i_LRX, i)); $put(lRY, i, $at(i_LRY, i)); $put(lRZ, i, $at(i_LRZ, i));
    if (NCLIP) $put(aClip, i, 0);
  }
  for (let i = 1; i <= NATT; i++) $put(att, i, $at(iAtt, i));
}
/** Put what is attached where it goes, now that the scripts have moved the rest. */
function attached() {
  if (NCLIP) animate();
  let i = 0, was = 0, k = 1, cy = 0, sy = 0;
  $repeat(natt, () => {
    i += 1;
    const o = $at(att, i), p = $at(oPar, o);
    if ($at(oVis, p) && $at(oShow, o)) {
      if (LIVES) if ($at(oLive, o) == -1) $put(oLive, o, 1);
      if (RIDES && $at(oRide_, o) == 1) carry(o); else {
      if (!(p == was)) { was = p; k = $at(oSX, p) / $at(iSX, p); cy = $cos($at(oRY, p)); sy = $sin($at(oRY, p)); } // parts of the same thing are one after the other
      if (!(k == $at(oK, o))) { $put(oK, o, k); $put(oSX, o, $at(iSX, o) * k); $put(oSY, o, $at(iSY, o) * k); $put(oSZ, o, $at(iSZ, o) * k); }
      const x = $at(lX, o) * k, y = $at(lY, o) * k, z = $at(lZ, o) * k;
      if ($at(oRX, p) == 0 && $at(oRZ, p) == 0) {
        // the usual case, something that stands up: only its direction matters
        $put(oX, o, $at(oX, p) + cy * x + sy * z); $put(oY, o, $at(oY, p) + y); $put(oZ, o, $at(oZ, p) + cy * z - sy * x);
        $put(oRX, o, $at(lRX, o)); $put(oRY, o, $at(oRY, p) + $at(lRY, o)); $put(oRZ, o, $at(lRZ, o));
      } else {
        const cx = $cos($at(oRX, p)), sx = $sin($at(oRX, p)), cz = $cos($at(oRZ, p)), sz = $sin($at(oRZ, p));
        const r1 = cy * cz - sy * sx * sz, r2 = -cy * sz - sy * sx * cz, r3 = sy * cx, r4 = cx * sz, r5 = cx * cz, r6 = sx, r7 = -sy * cz - cy * sx * sz, r8 = sy * sz - cy * sx * cz, r9 = cy * cx;
        $put(oX, o, $at(oX, p) + r1 * x + r2 * y + r3 * z); $put(oY, o, $at(oY, p) + r4 * x + r5 * y + r6 * z); $put(oZ, o, $at(oZ, p) + r7 * x + r8 * y + r9 * z);
        if ($at(lRX, o) == 0 && $at(lRY, o) == 0 && $at(lRZ, o) == 0) { $put(oRX, o, $at(oRX, p)); $put(oRY, o, $at(oRY, p)); $put(oRZ, o, $at(oRZ, p)); }
        else { combined(r1, r2, r3, r4, r5, r6, r7, r8, r9, $at(lRX, o), $at(lRY, o), $at(lRZ, o)); $put(oRX, o, trx); $put(oRY, o, tr_y); $put(oRZ, o, trz); }
      }
      }
      $put(oVis, o, 1);
    } else {
      $put(oVis, o, 0);
      // what hangs from something that is out of the game is out too, and ready for when it is used again
      if (LIVES) { if ($at(oLive, p) == 0 || $at(oLive, p) == -1) { if (!($at(oLive, o) == -1)) waits(o); } else if ($at(oLive, o) == -1) $put(oLive, o, 1); }
    }
  });
}
function waits(o) {
  $put(oLive, o, -1); $put(oShow, o, $at(iVis, o));
  $put(lX, o, $at(i_LX, o)); $put(lY, o, $at(i_LY, o)); $put(lZ, o, $at(i_LZ, o)); $put(lRX, o, $at(i_LRX, o)); $put(lRY, o, $at(i_LRY, o)); $put(lRZ, o, $at(i_LRZ, o));
}
function setShown(o, v) {
  if ($at(oPar, o) > 0) { $put(oShow, o, v); if (!v) $put(oVis, o, 0); } else setVisible(o, v);
}
let trx = 0, tr_y = 0, trz = 0;
/** Angles of a rotation (a matrix) followed by another one (angles). */
function combined(r1, r2, r3, r4, r5, r6, r7, r8, r9, rx, ry, rz) {
  const cy = $cos(ry), sy = $sin(ry), cx = $cos(rx), sx = $sin(rx), cz = $cos(rz), sz = $sin(rz);
  const q1 = cy * cz - sy * sx * sz, q2 = -cy * sz - sy * sx * cz, q3 = sy * cx, q4 = cx * sz, q5 = cx * cz, q7 = -sy * cz - cy * sx * sz, q8 = sy * sz - cy * sx * cz, q9 = cy * cx;
  let s = r4 * q3 + r5 * sx + r6 * q9;
  if (s > 1) s = 1;
  if (s < -1) s = -1;
  trx = $asin(s);
  if (Math.abs(s) > 0.99999) { tr_y = $atan2(-(r7 * q1 + r8 * q4 + r9 * q7), r1 * q1 + r2 * q4 + r3 * q7); trz = 0; }
  else { tr_y = $atan2(r1 * q3 + r2 * sx + r3 * q9, r7 * q3 + r8 * sx + r9 * q9); trz = $atan2(r4 * q1 + r5 * q4 + r6 * q7, r4 * q2 + r5 * q5 + r6 * q8); }
}
/** Where o is, seen from something at (px, py, pz) with these angles, k times its first size. */
function seenFrom(o, px, py, pz, prx, pry, prz, k) {
  const cy = $cos(pry), sy = $sin(pry), x = ($at(oX, o) - px) / k, y = ($at(oY, o) - py) / k, z = ($at(oZ, o) - pz) / k;
  if (prx == 0 && prz == 0) {
    $put(lX, o, cy * x - sy * z); $put(lY, o, y); $put(lZ, o, sy * x + cy * z);
    $put(lRX, o, $at(oRX, o)); $put(lRY, o, $at(oRY, o) - pry); $put(lRZ, o, $at(oRZ, o));
  } else {
    const cx = $cos(prx), sx = $sin(prx), cz = $cos(prz), sz = $sin(prz);
    const r1 = cy * cz - sy * sx * sz, r2 = -cy * sz - sy * sx * cz, r3 = sy * cx, r4 = cx * sz, r5 = cx * cz, r6 = sx, r7 = -sy * cz - cy * sx * sz, r8 = sy * sz - cy * sx * cz, r9 = cy * cx;
    $put(lX, o, r1 * x + r4 * y + r7 * z); $put(lY, o, r2 * x + r5 * y + r8 * z); $put(lZ, o, r3 * x + r6 * y + r9 * z);
    combined(r1, r4, r7, r2, r5, r8, r3, r6, r9, $at(oRX, o), $at(oRY, o), $at(oRZ, o));
    $put(lRX, o, trx); $put(lRY, o, tr_y); $put(lRZ, o, trz);
  }
}
/** Remember where o and the one it is attached to are now. */
function remember(o, p) {
  $put(qX_, o, $at(oX, p)); $put(qY_, o, $at(oY, p)); $put(qZ_, o, $at(oZ, p)); $put(qRX_, o, $at(oRX, p)); $put(qRY_, o, $at(oRY, p)); $put(qRZ_, o, $at(oRZ, p));
  $put(wX_, o, $at(oX, o)); $put(wY_, o, $at(oY, o)); $put(wZ_, o, $at(oZ, o)); $put(wRX_, o, $at(oRX, o)); $put(wRY_, o, $at(oRY, o)); $put(wRZ_, o, $at(oRZ, o));
}
/** Something attached during the game can still go around by itself, like who walks on a boat: what its own scripts did since the last time
 * is kept, and then it goes where the other one went. It can be called more than once in a frame. */
function carry(o) {
  if ($at(oRide_, o) == 1) {
    const p = $at(oPar, o), k = $at(oSX, p) / $at(iSX, p);
    if (!($at(oX, o) == $at(wX_, o) && $at(oY, o) == $at(wY_, o) && $at(oZ, o) == $at(wZ_, o) && $at(oRY, o) == $at(wRY_, o) && $at(oRX, o) == $at(wRX_, o) && $at(oRZ, o) == $at(wRZ_, o)))
      seenFrom(o, $at(qX_, o), $at(qY_, o), $at(qZ_, o), $at(qRX_, o), $at(qRY_, o), $at(qRZ_, o), $at(oK, o));
    if (!(k == $at(oK, o))) { $put(oK, o, k); $put(oSX, o, $at(iSX, o) * k); $put(oSY, o, $at(iSY, o) * k); $put(oSZ, o, $at(iSZ, o) * k); }
    const x = $at(lX, o) * k, y = $at(lY, o) * k, z = $at(lZ, o) * k, cy = $cos($at(oRY, p)), sy = $sin($at(oRY, p));
    if ($at(oRX, p) == 0 && $at(oRZ, p) == 0) {
      $put(oX, o, $at(oX, p) + cy * x + sy * z); $put(oY, o, $at(oY, p) + y); $put(oZ, o, $at(oZ, p) + cy * z - sy * x);
      $put(oRX, o, $at(lRX, o)); $put(oRY, o, $at(oRY, p) + $at(lRY, o)); $put(oRZ, o, $at(lRZ, o));
    } else {
      const cx = $cos($at(oRX, p)), sx = $sin($at(oRX, p)), cz = $cos($at(oRZ, p)), sz = $sin($at(oRZ, p));
      const r1 = cy * cz - sy * sx * sz, r2 = -cy * sz - sy * sx * cz, r3 = sy * cx, r4 = cx * sz, r5 = cx * cz, r6 = sx, r7 = -sy * cz - cy * sx * sz, r8 = sy * sz - cy * sx * cz, r9 = cy * cx;
      $put(oX, o, $at(oX, p) + r1 * x + r2 * y + r3 * z); $put(oY, o, $at(oY, p) + r4 * x + r5 * y + r6 * z); $put(oZ, o, $at(oZ, p) + r7 * x + r8 * y + r9 * z);
      combined(r1, r2, r3, r4, r5, r6, r7, r8, r9, $at(lRX, o), $at(lRY, o), $at(lRZ, o)); $put(oRX, o, trx); $put(oRY, o, tr_y); $put(oRZ, o, trz);
    }
    remember(o, p);
  }
}
function attachTo(o, p) {
  let up = p;
  $until(up == 0 || up == o, () => { up = $at(oPar, up); });
  if (SOFT) if (up == 0) if ($at(oSoft, o)) { $put(oPar, o, p); up = -1; }
  if (up == 0) { // never to itself, or to something that hangs from it
    detach(o);
    const k = $at(oSX, p) / $at(iSX, p);
    seenFrom(o, $at(oX, p), $at(oY, p), $at(oZ, p), $at(oRX, p), $at(oRY, p), $at(oRZ, p), k); $put(oK, o, k); remember(o, p); $put(oRide_, o, 1); $put(oShow, o, $at(oVis, o));
    natt += 1; $put(att, natt, o); $put(oPar, o, p);
    // what hangs from it has to come after it
    let i = 1;
    $repeat(natt - 1, () => {
      const c = $at(att, i);
      let q = $at(oPar, c);
      $until(q == 0 || q == o, () => { q = $at(oPar, q); });
      if (q == o) { let j = i; $until(j >= natt, () => { $put(att, j, $at(att, j + 1)); j += 1; }); $put(att, natt, c); } else i += 1;
    });
  }
}
function detach(o) {
  if (SOFT && $at(oSoft, o) == 1) $put(oPar, o, 0);
  if ($at(oPar, o) > 0) {
    if ($at(oRide_, o) == 1) carry(o); // where the other one is by now
    $put(oRide_, o, 0);
    let i = 1;
    $until($at(att, i) == o, () => { i += 1; });
    $until(i >= natt, () => { $put(att, i, $at(att, i + 1)); i += 1; });
    natt -= 1; $put(oPar, o, 0);
  }
}
function playClip(o, c, speed) {
  $put(aSpeed, o, speed);
  // one that is over stays at its last pose
  if (!(Math.abs($at(aClip, o)) == c)) { $put(aClip, o, c); $put(aTime, o, 0); $put(aBlend, o, 0); }
}
function animate() {
  for (let r = 1; r <= NCLIP; r++) {
    const o = $at(rO, r), c = $at(aClip, o);
    if (c > 0) if ($at(oVis, o)) {
      const count = $at(cCount, c);
      let t = $at(aTime, o) + dt * $at(cRate, c) * $at(aSpeed, o), last = 0;
      if (t >= count) { if ($at(cLoop, c)) t = t % count; else { t = count - 1; last = 1; } }
      $put(aTime, o, t);
      const k = Math.floor(t);
      if ($at(aBlend, o) == 1) {
        if (!(k == $at(aFrame, o))) {
          $put(aFrame, o, k);
          const a = $at(cPose, c) + k * $at(cWide, c);
          let i = $at(sFrom, c);
          $repeat($at(sNRX, c), () => { i += 1; $put(lRX, $at(sPart, i), $at(pose, a + $at(sOff, i))); });
          $repeat($at(sNRY, c), () => { i += 1; $put(lRY, $at(sPart, i), $at(pose, a + $at(sOff, i))); });
          $repeat($at(sNRZ, c), () => { i += 1; $put(lRZ, $at(sPart, i), $at(pose, a + $at(sOff, i))); });
          $repeat($at(sNX, c), () => { i += 1; $put(lX, $at(sPart, i), $at(pose, a + $at(sOff, i))); });
          $repeat($at(sNY, c), () => { i += 1; $put(lY, $at(sPart, i), $at(pose, a + $at(sOff, i))); });
          $repeat($at(sNZ, c), () => { i += 1; $put(lZ, $at(sPart, i), $at(pose, a + $at(sOff, i))); });
        }
        if (last) $put(aClip, o, -c);
      } else {
        // a moment to go from the pose of the animation before to this one
        let w = $at(aBlend, o) + dt * 7, i = $at(uFrom, r), a = $at(cPose, c) + k * $at(cWide, c);
        if (w > 1) w = 1;
        $put(aBlend, o, w); $put(aFrame, o, -1);
        $repeat($at(uNRX, r), () => { i += 1; a += 1; const q = $at(uPart, i); $put(lRX, q, $at(lRX, q) + ($at(pose, a) - $at(lRX, q)) * w); });
        $repeat($at(uNRY, r), () => { i += 1; a += 1; const q = $at(uPart, i); $put(lRY, q, $at(lRY, q) + ($at(pose, a) - $at(lRY, q)) * w); });
        $repeat($at(uNRZ, r), () => { i += 1; a += 1; const q = $at(uPart, i); $put(lRZ, q, $at(lRZ, q) + ($at(pose, a) - $at(lRZ, q)) * w); });
        $repeat($at(uNX, r), () => { i += 1; a += 1; const q = $at(uPart, i); $put(lX, q, $at(lX, q) + ($at(pose, a) - $at(lX, q)) * w); });
        $repeat($at(uNY, r), () => { i += 1; a += 1; const q = $at(uPart, i); $put(lY, q, $at(lY, q) + ($at(pose, a) - $at(lY, q)) * w); });
        $repeat($at(uNZ, r), () => { i += 1; a += 1; const q = $at(uPart, i); $put(lZ, q, $at(lZ, q) + ($at(pose, a) - $at(lZ, q)) * w); });
      }
    }
  }
}
`;
/** An animation made on some parts, for others that have the same names; null if none has. */
export function clipOnto(clip, from, to) {
  const id = new Map(from.map(q => [q.id, to.find(p => p.id === q.id) || to.find(p => plain(p.name) === plain(q.name))]).filter(e => e[1]).map(([a, p]) => [a, p.id])); if (!id.size) return null;
  return { ...structuredClone(clip), keys: clip.keys.map(k => ({ t: k.t, pose: Object.fromEntries(Object.entries(k.pose).filter(([a]) => id.has(a)).map(([a, v]) => [id.get(a), v.slice()])) })) };
}
const plain = n => n.replace(/ \d+$/, '').toLowerCase();
