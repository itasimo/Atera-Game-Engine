// Zones: parts of one continuous world that are loaded when the player gets near, and put away when they are far.
//
// All the work is done when a zone changes. Putting it away hides its objects, takes its part out of the drawing tree and stops its
// scripts, so in the other frames it costs one test for each group of scripts and nothing else. Nor does the game ask in every frame
// where the camera is: each time it does, it finds how far the nearest change is, and until the camera has gone that far there is nothing to ask.
// In Polygon 3D a zone is a box in the scene, and has the objects whose centre is in it. In Sector 3D it is a name given to rooms.
import { parentsOf } from './attach.js';

/** loading: 'near' (distance from the zone), 'area' (while the camera is in a box of its own) or 'script'. */
export const NEW_ZONE = { loading: 'near' };
/** The box that loads a zone 'by area'. Without one, a bit more than the zone itself. */
export const areaOf = (z, lo, hi) => { const a = z.box; return a ? [['x', 'sx'], ['y', 'sy'], ['z', 'sz']].map(([p, s]) => a[s] === undefined ? [-1e6, 1e6] : [a[p] - Math.abs(a[s]) / 2, a[p] + Math.abs(a[s]) / 2]) : lo.map((v, k) => [v - 2, hi[k] + 2]); };

/** @returns { list: [{ name, lo, hi, auto, on, near }], of: zone of each object, from 1, or 0 for the ones that are always there; rooms: the same for rooms } */
export function zonesOf(scene, far, inPool = new Set()) {
  const list = [], scripts = scene.assets?.scripts || {}, sector = scene.type === 'sector', add = (name, z, lo, hi) => { const area = z.loading === 'area', box = area && areaOf(z, lo, hi); list.push({ name, lo, hi, from: area ? box.map(b => b[0]) : lo, to: area ? box.map(b => b[1]) : hi, auto: z.loading !== 'script', on: z.on !== false, near: area ? 0 : Math.max(0, +(z.near ?? far)), late: area ? 0.3 : Math.max(0, +(z.near ?? far)) * 0.1 + 1 }); };
  // the player, and whatever moves the camera, goes from one zone to the other; so do the copies made by spawn()
  // an object without a look that only has scripts is there for the whole game: rules, texts on screen, music
  const holders = new Set(scene.objects.map(o => o.parent).filter(Boolean)), rules = o => o.area === undefined && (sector ? (o.picture ?? 'none') === 'none' : o.mesh === 'empty') && !!o.scripts?.length && !o.particles && !o.trigger && !o.motion && !holders.has(o.id);
  const roams = (o, i) => rules(o) || o.area === 'always' || inPool.has(i + 1) || (o.layer ?? 1) === 0 || (o.area === undefined && (o.scripts || []).some(s => /\bcamera\s*\./.test(String(scripts[s.asset] ?? '').replace(/\/\/.*/g, ''))));
  let rooms = [];
  if (sector) {
    const all = scene.map?.rooms || [], names = [...new Set(all.map(r => r.zone).filter(Boolean))];
    for (const n of names) { const pts = all.filter(r => r.zone === n).flatMap(r => r.points); add(n, { ...NEW_ZONE, ...scene.map.zones?.[n] }, [Math.min(...pts.map(p => p[0])), -1e6, Math.min(...pts.map(p => p[1]))], [Math.max(...pts.map(p => p[0])), 1e6, Math.max(...pts.map(p => p[1]))]); }
    rooms = all.map(r => r.zone ? names.indexOf(r.zone) + 1 : 0);
  } else for (const o of scene.objects) if (o.zone) { const c = [o.x || 0, o.y || 0, o.z || 0], h = [o.sx ?? 1, o.sy ?? 1, o.sz ?? 1].map(v => Math.abs(v) / 2); add(o.name, { ...NEW_ZONE, ...o.zone }, c.map((v, k) => v - h[k]), c.map((v, k) => v + h[k])); }
  const size = z => z.hi.reduce((s, v, k) => s * (v - z.lo[k]), 1), small = list.map((z, i) => i).sort((a, b) => size(list[a]) - size(list[b]));
  const of = scene.objects.map((o, i) => {
    if (!list.length || o.zone || roams(o, i)) return 0;
    if (o.area) return list.findIndex(z => z.name === o.area) + 1;
    if (sector) return 0; // by room, see SectorBaker
    const p = [o.x || 0, o.y || 0, o.z || 0]; return (small.find(k => p.every((v, a) => v >= list[k].lo[a] && v <= list[k].hi[a])) ?? -1) + 1;
  });
  // what is attached to something goes with it
  parentsOf(scene.objects).forEach((p, i, all) => { if (p >= 0 && !sector) { while (all[p] >= 0) p = all[p]; of[i] = of[p]; } });
  return { list, of, rooms, roams: scene.objects.map((o, i) => !!o.zone || roams(o, i)) };
}

/** Lists and constants for zoneRuntime. `ids[z]`: objects of each zone, `parts[z]`: entries of the drawing tree, or rooms. */
export function zoneLists(L, list, of, parts) {
  const names = ['zX', 'zY', 'zZ', 'zHX', 'zHY', 'zHZ', 'zNear', 'zLate', 'zAuto', 'iZon', 'zFrom', 'zN', 'zIds', 'zPart', 'zPartN', 'zParts']; for (const n of names) L[n] = [];
  list.forEach((z, i) => {
    ['X', 'Y', 'Z'].forEach((a, k) => { L['z' + a].push((z.from[k] + z.to[k]) / 2); L['zH' + a].push((z.to[k] - z.from[k]) / 2); }); L.zNear.push(z.near); L.zLate.push(z.near + z.late); L.zAuto.push(z.auto ? 1 : 0); L.iZon.push(z.on ? 1 : 0);
    const ids = of.map((v, o) => v === i + 1 ? o + 1 : 0).filter(Boolean); L.zFrom.push(L.zIds.length); L.zN.push(ids.length); L.zIds.push(...ids);
    L.zPart.push(L.zParts.length); L.zPartN.push(parts[i].length); L.zParts.push(...parts[i]);
  });
  L.zOn = list.map(() => 1); L.zOf = of.slice(); L.oWant = list.length ? of.map(() => 0) : [];
  return { ZONES: list.length };
}

/** The part of the engine that does it, the same for both types of project except for what else goes away: `part` does it for one entry of zParts. */
export const zoneRuntime = (part, changed = '') => String.raw`
let zCX = 0, zCY = 0, zCZ = 0, zGap = 0;
function zoneSet(z, on) {
  if (!($at(zOn, z) == on)) {
    $put(zOn, z, on);
    let i = $at(zFrom, z);
    if (on) $repeat($at(zN, z), () => { i += 1; $put(oVis, $at(zIds, i), $at(oWant, $at(zIds, i))); });
    else $repeat($at(zN, z), () => { i += 1; $put(oWant, $at(zIds, i), $at(oVis, $at(zIds, i))); $put(oVis, $at(zIds, i), 0); });
    i = $at(zPart, z);
    $repeat($at(zPartN, z), () => { i += 1; const p = $at(zParts, i); ${part} });
    ${changed}
  }
}
function zoneNear(z) {
  if ($at(zAuto, z)) {
    let d = Math.abs(camX - $at(zX, z)) - $at(zHX, z);
    const dy = Math.abs(camY - $at(zY, z)) - $at(zHY, z), dz = Math.abs(camZ - $at(zZ, z)) - $at(zHZ, z);
    if (dy > d) d = dy;
    if (dz > d) d = dz;
    // a little farther to put it away than to load it, or it would do both again and again at the border
    if (d < $at(zNear, z)) zoneSet(z, 1); else if (d > $at(zLate, z)) zoneSet(z, 0);
    if ($at(zOn, z)) d = $at(zLate, z) - d; else d -= $at(zNear, z);
    if (d < zGap) zGap = d;
  }
}
/** Ask again only when the camera has gone as far as the nearest change. */
function zones() {
  if (Math.abs(camX - zCX) + Math.abs(camY - zCY) + Math.abs(camZ - zCZ) >= zGap) {
    zGap = 1e6;
    for (let z = 1; z <= ZONES; z++) zoneNear(z);
    if (zGap < 0.1) zGap = 0.1;
    zCX = camX; zCY = camY; zCZ = camZ;
  }
}
function zoneReset() {
  zGap = 0;
  for (let z = 1; z <= ZONES; z++) { $put(zOn, z, 1); if ($at(zAuto, z)) zoneNear(z); else zoneSet(z, $at(iZon, z)); }
}
/** Show or hide an object that can be in a zone that is not loaded. */
function setVisible(o, v) {
  if ($at(zOf, o) > 0 && $at(zOn, $at(zOf, o)) == 0) $put(oWant, o, v); else $put(oVis, o, v);
}
function setCeiling(room, v) {
  if ($at(zRoom, room) > 0 && $at(zOn, $at(zRoom, room)) == 0) $put(zC, room, v); else $put(sC, room, v);
}
`;
