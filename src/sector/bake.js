// A map of rooms and the things in it → the lists that sector/runtime.js reads.

import { zonesOf, zoneLists } from '../engine/zones.js';
import { SkySet, NEW_SKY } from '../engine/sky.js';
import { buildCells, roomAt } from './map.js';
import { hueOf } from '../engine/hues.js';
import { particleLists } from '../engine/particles.js';
import { CUTS, stripsOf } from './strips.js';
import { TEXELS, pictureOf, PICTURES, textureOf, solidColor } from './textures.js';

export const SECTOR_SETTINGS = {
  sky: { ...NEW_SKY, top: '#27324f', horizon: '#c0705a' },
  light: { color: '#000000', distance: 36 },
  camera: { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, fov: 80, far: 60 },
  render: { column: 4, adapt: true }
};
export const NEW_ROOM = { floor: 0, ceiling: 3, light: 0.9, sky: false, floorColor: '#6b5f50', ceilingColor: '#4a4640', wallColor: '#9a6a4c', wall: 'brick' };
const SHADES = 24, ROWH = 6, NEAR = 0.05, VIEWS = 6, REACH = 1.3;
const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)), pack = c => c.reduce((a, v) => a * 256 + Math.max(0, Math.min(255, Math.round(v))), 0), mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const wrong = m => { throw Object.assign(new Error(m), { unit: 'map' }); };

export class SectorBaker {
  constructor(scene, { shared, inPool, skies = new SkySet([scene], 260), at = 0 } = {}) {
    const k = skies.costumes; shared ??= { costumes: k.slice(), pics: new Map(), picH: [1, ...k.map(() => 1)], picN: [1, ...k.map(() => 1)], picCut: [0, ...k.map(() => 0)], picA: [1, ...k.map(() => 1)], picFps: [0, ...k.map(() => 0)] }; this.skies = skies; this.at = at;
    this.inPool = inPool;
    this.shared = shared;
    const s = scene.settings || {}; this.scene = scene; this.set = Object.fromEntries(Object.entries(SECTOR_SETTINGS).map(([k, v]) => [k, { ...v, ...s[k] }]));
    this.set.sky = skies.levels[at].sky;
    this.costumes = shared.costumes; this.colors = new Map(); this.mats = new Map(); this.lamps = []; this.view = []; this.records = []; this.sunHalf = [0, 1, 0]; this.mid = 0; this.pictures = 0; this.nearFaces = 0;
  }
  /** Where the shades of a color begin in the ramp. */
  color(hex) { const k = hex.toLowerCase(); if (!this.colors.has(k)) this.colors.set(k, this.colors.size * SHADES); return this.colors.get(k); }
  bake() {
    const { scene } = this, rooms = scene.map?.rooms || [], L = this.lists = {}, R = rooms.map(r => ({ ...NEW_ROOM, ...r }));
    if (!rooms.length) wrong('The map has no rooms: draw one in the Map tab');
    for (const r of R) if (!Array.isArray(r.points) || r.points.length < 3) wrong(`Room "${r.name}" needs at least three corners`);
    const { nodes, cells, root } = this.map = buildCells(R); if (!cells.length) wrong('The map has no rooms: draw one in the Map tab');
    const list = (...names) => names.forEach(n => { if (L[n]) throw new Error(`Two lists of the engine are called ${n}`); L[n] = []; });
    // walls
    list('mFr', 'mFps', 'mCol', 'mSize', 'mFlat', 'mCols', 'mLine', 'mLineN', 'lAt', 'lH', 'lCol', 'tCols', 'tEnd', 'tCol', 'tLen', 'tAfter'); const runs = new Map(), hexOf = c => '#' + pack(c).toString(16).padStart(6, '0');
    const material = (name, hex) => {
      const one = solidColor(scene.assets, name); if (one) return material('plain', one); if (hueOf(scene.assets, name)) return material('plain', hex);
      const T = textureOf(scene.assets, name), key = T?.own ? name : name + hex; if (this.mats.has(key)) return this.mats.get(key); const id = L.mSize.length + 1, frames = T?.frames || [null]; this.mats.set(key, id); let flat = 0;
      frames.forEach((at, frame) => { const P = { size: T?.size || 2, at }; L.mFr.push(frames.length); L.mFps.push(T?.fps || 0);
      const base = rgb(hex), tint = k => typeof k === 'string' ? k.toLowerCase() : hexOf(base.map(v => Math.min(255, v * k)));
      L.mSize.push(P.size); L.mCols.push(P.at ? 1 : 0); L.mCol.push(L.tCols.length); L.mLine.push(L.lAt.length); if (!P.at) { L.mLineN.push(0); L.mFlat.push(this.color(tint(1))); return; }
      const pic = Array.from({ length: TEXELS }, (_, y) => Array.from({ length: TEXELS }, (_, x) => tint(P.at(x, y)))), mean = pic.flat().reduce((s, c) => s.map((v, k) => v + rgb(c)[k]), [0, 0, 0]).map(v => v / TEXELS ** 2); if (!frame) flat = this.color(hexOf(mean)); L.mFlat.push(flat);
      // a row that is the same everywhere is a line along the wall, and does not cut the strokes of the columns
      const line = pic.map(row => row.every(c => c === row[0])), from = L.lAt.length; if (line.every(Boolean)) line.fill(false);
      for (let y = 0; y < TEXELS; y++) if (line[y]) { let h = 1; while (y + h < TEXELS && line[y + h] && pic[y + h][0] === pic[y][0]) h++; L.lAt.push((y + h / 2) / TEXELS); L.lH.push(h / TEXELS); L.lCol.push(this.color(pic[y][0])); y += h - 1; } L.mLineN.push(L.lAt.length - from);
      for (let y = 0; y < TEXELS; y++) if (line[y]) { let k = y; while (line[(k + TEXELS) % TEXELS]) k--; pic[y] = pic[(k + TEXELS) % TEXELS]; }
      for (const n of [TEXELS, TEXELS / 2, TEXELS / 4]) {
        const f = TEXELS / n, common = (x, y) => { const c = new Map(); for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const k = pic[y * f + j][x * f + i]; c.set(k, (c.get(k) || 0) + 1); } return [...c].sort((a, b) => b[1] - a[1])[0][0]; };
        for (let x = 0; x < n; x++) {
          const col = Array.from({ length: n }, (_, y) => common(x, y)), k = n + col.join();
          if (!runs.has(k)) { const first = L.tEnd.length + 1; let from = 0; runs.set(k, first); col.forEach((c, y) => { if (y === n - 1 || col[y + 1] !== c) { L.tEnd.push((y + 1) / n); L.tLen.push((from - y - 1) / n); from = y + 1; L.tCol.push(this.color(c)); L.tAfter.push(y === n - 1 ? first : L.tEnd.length + 1); } }); }
          L.tCols.push(runs.get(k));
        }
      } });
      return id;
    };
    this.wall = material; this.hues = [];
    // floors and ceilings with a texture: the same picture at 16, 8 and 4 pixels for each side, row after row. The game walks along each row of the screen from one pixel to the next
    list('fAt', 'fSize', 'fFlat', 'fFr', 'fFps', 'fCol', 'sFT', 'sCT'); const flats = new Map();
    const flat = (name, hex) => {
      const T = textureOf(scene.assets, name); if (!T) return 0; const key = T.own ? name : name + hex; if (flats.has(key)) return flats.get(key); const id = L.fAt.length + 1, base = rgb(hex); flats.set(key, id); let main = 0;
      T.frames.forEach((at, frame) => {
        const tint = k => typeof k === 'string' ? k.toLowerCase() : hexOf(base.map(v => Math.min(255, v * k))), pic = Array.from({ length: TEXELS }, (_, y) => Array.from({ length: TEXELS }, (_, x) => tint(at(x, y))));
        if (!frame) main = this.color(hexOf(pic.flat().reduce((s, c) => s.map((v, k) => v + rgb(c)[k]), [0, 0, 0]).map(v => v / TEXELS ** 2)));
        L.fAt.push(L.fCol.length); L.fSize.push(T.size); L.fFlat.push(main); L.fFr.push(T.frames.length); L.fFps.push(T.fps || 0);
        // a thin joint is in less than half of a pixel: a color that is there and is not the main one of the picture wins earlier
        const count = new Map(); for (const c of pic.flat()) count.set(c, (count.get(c) || 0) + 1);
        for (const n of [16, 8, 4]) { const f = TEXELS / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = new Map(); for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const k = pic[y * f + j][x * f + i]; c.set(k, (c.get(k) || 0) + 1 + 0.4 * (1 - count.get(k) / TEXELS ** 2)); } L.fCol.push(this.color([...c].sort((a, b) => b[1] - a[1])[0][0])); } }
      });
      return id;
    }; this.flat = flat;
    // colors that change: the rooms show the first one
    R.forEach((r, i) => { for (const [k, c, what] of [['floorTexture', 'floorColor', 1], ['ceilingTexture', 'ceilingColor', 2], ['wall', 'wallColor', 3]]) {
      const h = hueOf(scene.assets, r[k]); if (h) { this.hues.push({ name: r[k], at: i + 1, what, cols: h.list.map(x => what < 3 ? this.color(x) : material('plain', x)) }); r[c] = h.list[0]; if (what === 3) r.wall = 'plain'; }
      else if (what < 3 && r[k]) { const one = solidColor(scene.assets, r[k]); if (one) r[c] = one; }
    } });
    // rooms
    list('sF', 'sC', 'sL', 'sFM', 'sCM', 'sWM', 'sSky');
    for (const r of R) { L.sF.push(+r.floor); L.sC.push(Math.max(+r.ceiling, +r.floor)); L.sL.push(+r.light); L.sFM.push(this.color(r.floorColor)); L.sCM.push(this.color(r.ceilingColor)); L.sWM.push(material(r.wall, r.wallColor)); L.sSky.push(r.sky ? 1 : 0); for (const [k, c, t, m] of [['floorTexture', 'floorColor', 'sFT', 'sFM'], ['ceilingTexture', 'ceilingColor', 'sCT', 'sCM']]) { const id = r[k] && !hueOf(scene.assets, r[k]) && !solidColor(scene.assets, r[k]) ? flat(r[k], r[c]) : 0; L[t].push(id); if (id) L[m][L[m].length - 1] = L.fFlat[id - 1]; } }
    L.iFT = L.sFT.slice(); L.iCT = L.sCT.slice(); L.iFM = L.sFM.slice(); L.iCM = L.sCM.slice(); L.iWM = L.sWM.slice(); L.iF = L.sF.slice(); L.iC = L.sC.slice(); L.iL = L.sL.slice();
    // tree and cells
    list('nA', 'nB', 'nC', 'nL', 'nR', 'cS', 'cE', 'cEN', 'eX', 'eZ', 'eEX', 'eEZ', 'eIn', 'eTo', 'eFrom', 'eU', 'eLen', 'eK', 'eNX', 'eNZ', 'eD', 'cNear', 'cNearN', 'nearE');
    for (const n of nodes) { L.nA.push(n.a); L.nB.push(n.b); L.nC.push(n.c); L.nL.push(n.left); L.nR.push(n.right); }
    const edges = [];
    cells.forEach((c, i) => {
      L.cS.push(c.room + 1); L.cE.push(edges.length); L.cEN.push(c.edges.length);
      for (const { a, b, to } of c.edges) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz, nz = dx; edges.push({ a, b, to, from: i + 1 });
        L.eX.push(a[0]); L.eZ.push(a[1]); L.eEX.push(b[0]); L.eEZ.push(b[1]); L.eTo.push(to); L.eFrom.push(i + 1); const u = a[0] * dx + a[1] * dz; L.eU.push(u - Math.floor(u / 6) * 6 + 60); // every pattern repeats after 6 units
        L.eLen.push(len); L.eNX.push(nx); L.eNZ.push(nz); L.eD.push(nx * a[0] + nz * a[1]); L.eK.push(Math.abs(nx) * 2.5); // walls that look east and west are a little darker, so corners can be seen
      }
    });
    // portals: a wall of a room that shows, and leads to, a wall of another one. The other side sees nothing: { name, room, wall, to, open }
    list('eP', 'pX', 'pZ', 'pNX', 'pNZ', 'pHalf', 'pSec', 'pAt', 'pN', 'pEdge', 'iOpen', 'iTo'); L.eP = edges.map(() => 0); const portals = scene.map.portals || [];
    portals.forEach((p, k) => {
      const r = R.findIndex(r => r.id !== undefined && r.id === p.room || r.name === p.room); if (r < 0) wrong(`Portal "${p.name}" is in a room that does not exist`);
      const a = R[r].points[p.wall], b = R[r].points[(p.wall + 1) % R[r].points.length]; if (!a) wrong(`Portal "${p.name}": room "${R[r].name}" has no wall ${p.wall + 1}`);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), along = q => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / len, off = q => Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / len;
      const mine = edges.map((e, i) => i).filter(i => cells[edges[i].from - 1].room === r && [edges[i].a, edges[i].b].every(q => off(q) < 2e-3 && along(q) > -2e-3 && along(q) < len + 2e-3)); if (!mine.length) wrong(`Portal "${p.name}": wall ${p.wall + 1} of room "${R[r].name}" is covered by other rooms`);
      const ts = mine.flatMap(i => [along(edges[i].a), along(edges[i].b)]), t0 = Math.min(...ts), t1 = Math.max(...ts), m = (t0 + t1) / 2 / len; p = { ...p, half: (t1 - t0) / 2 };
      L.pX.push(a[0] + (b[0] - a[0]) * m); L.pZ.push(a[1] + (b[1] - a[1]) * m); L.pNX.push(L.eNX[mine[0]]); L.pNZ.push(L.eNZ[mine[0]]); L.pHalf.push(p.half); L.pSec.push(r + 1); L.pAt.push(L.pEdge.length); L.pN.push(mine.length);
      for (const i of mine) { if (L.eP[i]) wrong(`Portals "${p.name}" and "${portals[L.eP[i] - 1].name}" are on the same wall`); L.eP[i] = k + 1; L.eTo[i] = 0; edges[i].to = 0; L.pEdge.push(i + 1); }
      const to = p.to ? portals.findIndex(q => q.name === p.to) : -1; if (p.to && to < 0) wrong(`Portal "${p.name}" leads to "${p.to}", which does not exist`); L.iTo.push(to + 1); L.iOpen.push(p.open === false ? 0 : 1);
    });
    portals.forEach((p, k) => { const j = L.iTo[k] - 1; if (j >= 0 && Math.abs(L.pHalf[j] - L.pHalf[k]) > 0.01) wrong(`Portals "${p.name}" and "${p.to}" must have the same width: they are ${(L.pHalf[k] * 2).toFixed(2)} and ${(L.pHalf[j] * 2).toFixed(2)}`); });
    L.eIn = edges.map(e => e.to && cells[e.from - 1].room === cells[e.to - 1].room ? 1 : 0); // between two cells of the same room
    L.pOpen = L.iOpen.slice(); L.pTo = L.iTo.slice(); L.pBy = portals.map(() => 0); L.pView = portals.map(() => 0);
    const Z = this.zones = zonesOf(scene, this.set.light.distance, this.inPool); if (Z.list.length) scene.objects.forEach((o, i) => { if (!Z.of[i] && !Z.roams[i]) Z.of[i] = Z.rooms[roomAt(R, o.x || 0, o.z || 0)] || 0; });
    const zoned = zoneLists(L, Z.list, Z.of, Z.list.map((_, k) => Z.rooms.map((z, r) => z === k + 1 ? r + 1 : 0).filter(Boolean))); L.zRoom = Z.rooms; L.zC = Z.list.length ? R.map(() => 0) : [];
    // borders near each cell that can stop something: solid ones, and those between rooms that are not on the same level all the time
    const moving = this.moving = new Set(scene.movingRooms || []), level = r => [L.sF[r], L.sC[r]].join();
    const stops = edges.map((e, i) => [e, i + 1]).filter(([e, i]) => { if (!e.to) return true; if (L.eP[i - 1]) return true; if (e.from > e.to && edges.some(f => f.from === e.to && f.to === e.from && Math.hypot(f.a[0] - e.b[0], f.a[1] - e.b[1]) < 0.01)) return false; const a = cells[e.from - 1].room, b = cells[e.to - 1].room; return a !== b && (Z.rooms[a] !== Z.rooms[b] || level(a) !== level(b) || moving.has(a) || moving.has(b)); });
    const reach = Math.max(REACH, ...scene.objects.map(o => (o.sx || 1) * 0.5 + 0.3)), gap = (p, a, b) => { const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)); return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1])); };
    for (const c of cells) {
      L.cNear.push(L.nearE.length); const own = c.points.map((p, i) => [p, c.points[(i + 1) % c.points.length]]);
      const hold = ([x, z]) => own.every(([a, b]) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0);
      const near = stops.filter(([e]) => hold(e.a) || hold(e.b) || own.some(([a, b]) => gap(e.a, a, b) < reach || gap(e.b, a, b) < reach || gap(a, e.a, e.b) < reach || gap(b, e.a, e.b) < reach)); near.forEach(([, i]) => L.nearE.push(i)); L.cNearN.push(near.length);
    }
    // a cell can be seen from the camera and again through each portal
    const views = portals.length ? VIEWS : 1, seen = Math.min(4000, cells.length * views + 2), parts = Math.min(8000, edges.length * views + 2);
    for (const [n, k] of [['cLo', 999], ['cHi', -999], ['cT', 0], ['cB', 0], ['seq', 0]]) L[n] = new Array(cells.length + 1).fill(k);
    for (const n of ['vCell', 'vLo', 'vHi', 'vNear', 'vSmall', 'vFrom', 'vT', 'vB', 'vKid', 'vFirst']) L[n] = new Array(seen).fill(0);
    for (const n of ['gE', 'gX0', 'gX1', 'gL0', 'gL1', 'gS', 'gD', 'gU', 'gV', 'gP', 'skirt']) L[n] = new Array(parts).fill(0);
    for (const n of ['wX', 'wY', 'wZ', 'wC', 'wS', 'wLo', 'wHi', 'wT', 'wB', 'wP', 'wNext', 'wFrom', 'wTo', 'wCur']) L[n] = new Array(views + 1).fill(0);
    const TMAX = (scene.objects.length * 3 + 6) * views; for (const n of ['tO', 'tZ', 'tNext', 'tCut', 'tCuts']) if (L[n]) throw new Error(`Two lists of the engine are called ${n}`); else L[n] = new Array(TMAX).fill(0);
    L.stack = new Array(nodes.length + 4 + views).fill(0);
    const ROWS = 360 / ROWH; L.rowL = new Array(ROWS + 2).fill(0); L.rowR = new Array(ROWS + 2).fill(0);
    // things
    list('iX', 'iY', 'iZ', 'iRX', 'iRY', 'iRZ', 'iSX', 'iSY', 'iSZ', 'iVis', 'iLive', 'iPic', 'iOn', 'butO', 'oFlat', 'oGlow', 'solidO', 'hX', 'hY', 'hZ', 'cX', 'cY', 'cZ'); const { pics, picH, picN, picFps, picCut, picA } = this.shared; Object.assign(L, { picH, picN, picFps, picCut, picA });
    this.picture = name => {
      if (!name || name === 'none') return 0; if (pics.has(name)) return pics.get(name); const own = scene.assets?.images?.[name];
      const cs = own ? (own.frames || [own.data]).map((d, i) => ({ name: 'thing ' + name + (i ? ' ' + (i + 1) : ''), data: Uint8Array.from(atob(d), x => x.charCodeAt(0)), format: own.format, res: 1, cx: own.w / 2, cy: own.h })) : pictureOf(name) && Array.from({ length: PICTURES[name].frames || 1 }, (_, i) => pictureOf(name, i)); if (!cs) return -1;
      pics.set(name, this.costumes.length + 2); for (const c of cs) { this.costumes.push(c); L.picH.push(own ? own.h : PICTURES[name].h); L.picN.push(cs.length); L.picFps.push((own || PICTURES[name]).fps || 0); picCut.push(0); picA.push(own ? own.w / own.h : 100 / PICTURES[name].h); this.pictures++; }
      // the same in strips, for when only a part of the thing is behind something
      const first = this.costumes.length - cs.length; for (const [i, c] of cs.entries()) { const strips = stripsOf(c, CUTS, own ? own.w : 100, own ? own.h : PICTURES[name].h); if (!strips) break; picCut[first + 1 + i] = this.costumes.length + 2; for (const t of strips) { this.costumes.push(t); L.picH.push(own ? own.h : PICTURES[name].h); L.picN.push(1); L.picFps.push(0); picCut.push(0); picA.push(1); } }
      return pics.get(name);
    };
    scene.objects.forEach((o, i) => {
      for (const [l, k, d] of [['iX', 'x', 0], ['iY', 'y', 0], ['iZ', 'z', 0], ['iRX', 'rx', 0], ['iRY', 'ry', 0], ['iRZ', 'rz', 0], ['iSX', 'sx', 1], ['iSY', 'sy', 1]]) L[l].push(+(o[k] ?? d)); L.iSZ.push(+(o.sx ?? 1));
      const button = o.picture === 'button', p = button || o.particles ? 1 : this.picture(o.picture); if (button) L.butO.push(i + 1); L.oFlat.push(button ? 1 : 0); L.iOn.push(o.on ? 1 : 0); if (p < 0) wrong(`"${o.name}" uses the picture "${o.picture}", which does not exist`);
      L.iPic.push(p); L.iVis.push(o.visible === false ? 0 : 1); L.iLive.push(o.unborn ? 0 : 1); L.oGlow.push(o.glow ? 1 : 0); if (o.solid) L.solidO.push(i + 1);
      for (const k of ['hX', 'hY', 'hZ', 'cY']) L[k].push(0.5); L.cX.push(0); L.cZ.push(0); // touches() of the other engine: a box around the thing, which stands on its feet
    });
    for (const k of ['X', 'Y', 'Z', 'RX', 'RY', 'RZ', 'SX', 'SY', 'SZ', 'Vis', 'Live', 'Pic']) L['o' + k] = L['i' + k].slice();
    L.oOn = L.iOn.slice(); for (const k of ['oGround', 'oCell', 'oCX', 'oCZ', 'oPress', 'oPressed']) L[k] = new Array(scene.objects.length).fill(0);
    const some = Z.list.length > 0, n = scene.objects.length; L.allStop = L.solidO.slice(); L.allBut = L.butO.slice(); L.hereO = new Array(some ? n : 0).fill(0); L.isHere = new Array(some ? n : 0).fill(0); L.skyD = [];
    const DIM = SHADES / Math.max(1, this.set.light.distance), fov = Math.max(30, Math.min(120, this.set.camera.fov)); this.set.camera.fov = fov;
    const clouds = particleLists(L, scene.objects, () => true, (name, own) => { if (!own) return (n => ({ n, frames: picN[n - 1], high: picH[n - 1] }))(this.picture(name)); const k = '@' + own.name; if (!pics.has(k)) { pics.set(k, this.costumes.push(own) + 1); picH.push(64); picN.push(1); picFps.push(0); picCut.push(0); picA.push(1); } return { n: pics.get(k) }; });
    this.nearFaces = edges.filter(e => !e.to).length;
    this.consts = { BRIGHTS: 1, ATT: 0, RIDES: 0, SOFT: 0, GROUNDS: 0, ...zoned, ...this.skies.consts(this.at, L), ...clouds, FOG: 0, OPEN: R.some(r => r.sky) ? 1 : 0, LEVELS: 1, FOGK: 1, NCLIP: 0, SPRITES: 0, NOBJ: scene.objects.length, NSEC: R.length, NCELL: cells.length, ROOT: root, NSOLID: L.solidO.length, NPORT: portals.length, NBUT: L.butO.length, VIEWS: views, PLATE: this.color('#4a4e58'), OFF: this.color('#e0483a'), ON: this.color('#58e078'), SHADES, DIM, CUTS, TMAX, ROWH, NEAR, STEP: 0.5, COLW: Math.max(2, Math.min(12, Math.round(this.set.render.column))), ADAPT: this.set.render.adapt ? 1 : 0, MOVING: L.mFr.some(n => n > 1) ? 1 : 0, FLOORS: L.fAt.length ? 1 : 0, MOVES: 1, NF: this.nearFaces, NV: edges.length };
    return this;
  }
  finish() {
    const dark = rgb(this.set.light.color); this.lists.ramp = [];
    for (const hex of this.colors.keys()) for (let i = 0; i < SHADES; i++) this.lists.ramp.push(pack(mix(rgb(hex), dark, 1 - (1 - i / SHADES) ** 1.2)));
    for (const k of ['sky', 'lStep', 'lGain', 'lMax']) this.lists[k] = [];
    return this.lists;
  }
}
