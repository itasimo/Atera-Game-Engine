// Flat pictures inside the 3D scene of Polygon projects: each one is a single stamp that always faces the camera. For trees, enemies, coins,
// flames. They have a place in the drawing order like the solid objects, and take their light from where they are.
import { PICTURES, pictureOf } from '../sector/textures.js';

export const isSprite = o => o.mesh === 'sprite';
const box = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2]];
/** Width of a picture whose height is 1. */
export function aspectOf(assets, name) { const own = assets?.images?.[name]; return own ? own.w / own.h : PICTURES[name] ? 100 / PICTURES[name].h : 1; }
/**
 * What a sprite is for the export. For the tree that gives the drawing order it is a thin post in its middle, so that who stands under a tree is
 * in front of it or behind it by the place of the trunk. To know if a wall hides it (`units`) it is the box it fills from any direction.
 */
export function spriteBox(o, aspect) {
  const wide = Math.abs(o.sy ?? 1) * aspect / 2; return { ...block(o, Math.min(0.1, wide)), units: block(o, wide), wide };
}
function block(o, w) {
  const h = Math.abs(o.sy ?? 1) / 2, at = (x, y, z) => [(o.x || 0) + x * w, (o.y || 0) + y * h, (o.z || 0) + z * w];
  return { verts: [at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), at(1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(1, 1, 1), at(1, -1, 1)], faces: box.map((v, i) => ({ v, i })) };
}

/** The pictures of a whole game: the levels share them. Lists by number of picture, where an animation is many in a row. */
export class Pictures {
  constructor() { this.known = new Map(); this.costumes = []; this.lists = { picC: [], picH: [], picR: [], picN: [], picFps: [] }; }
  /** The number of a picture, from 1. 0: none; -1: there is no such picture. */
  get(assets, name) {
    if (!name || name === 'none') return 0; if (this.known.has(name)) return this.known.get(name);
    const own = assets?.images?.[name], P = PICTURES[name], L = this.lists; if (!own && !P) return -1;
    const w = own ? own.w : 100, h = own ? own.h : P.h, all = own ? (own.frames || [own.data]).map((d, i) => ({ name: `sprite ${name}${i ? ' ' + (i + 1) : ''}`, data: Uint8Array.from(atob(d), c => c.charCodeAt(0)), format: own.format, res: 1, cx: w / 2, cy: h / 2 }))
      : Array.from({ length: P.frames || 1 }, (_, i) => ({ ...pictureOf(name, i), name: `sprite ${name}${i ? ' ' + (i + 1) : ''}`, cy: h / 2 }));
    const n = this.costumes.length + 1; this.known.set(name, n);
    for (const c of all) { this.costumes.push(c); L.picC.push(0); L.picH.push(h); L.picR.push(Math.hypot(w / h, 1) / 2); L.picN.push(all.length); L.picFps.push((own || P).fps || 0); } return n;
  }
  /** A picture made by the engine, the same for all who ask for it. */
  own(c) { const k = '@' + c.name; if (!this.known.has(k)) { const L = this.lists; this.known.set(k, this.costumes.push(c)); L.picC.push(0); L.picH.push(c.cy * 2); L.picR.push(1); L.picN.push(1); L.picFps.push(0); } return this.known.get(k); }
  /** Now that all the costumes before these ones are known. */
  place(before) { this.costumes.forEach((_, i) => { this.lists.picC[i] = before + i + 1; }); }
}

/** Adds the stamp of sprite o to the queue. px, py, pz: from the camera to it; zc: how far it is. */
export const spriteRuntime = String.raw`
function sprite(o, px, py, pz, zc) {
  "inline";
  // it stands on its lower edge: seen from above, the foot stays where it touches the ground
  const low = $at(oSY, o) / 2, y = py - low, z = zc - m8 * low;
  if (z > SAFE_NEAR) {
    let p = $at(oPic, o);
    if ($at(picN, p) > 1) p += Math.floor(time * $at(picFps, p)) % $at(picN, p);
    glo = $at(oSpot, o); lx = 0; ly = 0; lz = 0;
    if (PROBES) if ($at(oDyn, o)) { probe(o); glo = $at(oPO, o); }
    if (DYN) lampsOn(o);
    let l = Math.round(glo + MID);
    if ($at(oPlain, o)) l = 0; else if (l < 1) l = 1; else if (l > LEVELS) l = LEVELS;
    nf += 1; nv += 1;
    $put(sx, nv, (m1 * px + m3 * pz) / z); $put(sy, nv, (m4 * px + m5 * y + m6 * pz + F * low) / z);
    $put(fa, nf, nv); $put(fb, nf, $at(picC, p)); $put(fc, nf, 100 * $at(oSY, o) * F / (z * $at(picH, p))); $put(fd, nf, -1);
    $put(shade, nf, l ? $at(picB, l) : 0);
    where((z + m8 / 2) * DEPTH1 + 1); // half a unit above its foot, about where the middle of who is near it is
    enqueue(nf);
  }
}
`;
