// The map of a game made of rooms, seen from above: draw rooms, move corners and walls, place things, join walls with portals.
import { h, menu, toast, tr } from './dom.js';
import { samples } from '../engine/components.js';
import { prefs } from './prefs.js';
import { S, on, emit, commit, select, selected, chosen, newId } from './state.js';
import { roomAt, inside } from '../sector/map.js';
import { NEW_ROOM } from '../sector/bake.js';
import { PICTURES, pictureOf } from '../sector/textures.js';
import { placeOf, putCamera, filmFor, shotOf, startsWith } from './cameras.js';

export const selectedRoom = () => S.scene?.map?.rooms.find(r => r.id === S.sel) || null;
const imgs = new Map();
/** Picture of a thing, as an address for <img>. */
export function pictureUrl(scene, name) {
  const own = scene.assets.images?.[name]; if (own) return `data:image/${own.format};base64,${own.data}`; if (!PICTURES[name]) return null; const d = pictureOf(name).data;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(typeof d === 'string' ? d : new TextDecoder().decode(d));
}
const imageFor = (name, done) => { const url = pictureUrl(S.scene, name); if (!url) return null; let i = imgs.get(url); if (!i) { i = new Image(); i.onload = done; i.src = url; imgs.set(url, i); } return i.complete && i.naturalWidth ? i : null; };
const dist = (p, a, b) => { const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0; return [Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1])), t]; };
const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
export const uniqueIn = (list, base) => { const names = new Set(list.map(r => r.name)); if (!names.has(base)) return base; let i = 2; const b = base.replace(/ \d+$/, ''); while (names.has(`${b} ${i}`)) i++; return `${b} ${i}`; };
export const wallLength = (r, i) => { const a = r.points[i], b = r.points[(i + 1) % r.points.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };

export class MapView {
  constructor() {
    this.canvas = h('canvas', { tabIndex: 0, 'aria-label': 'Map' }); this.host = h('div', { style: 'position:absolute;inset:0' }, this.canvas); this.geo = new Map(); this.mode = null; this.k = 26; this.cx = 0; this.cz = 0; this.mouse = null; this.draft = null; this.wall = -1; this.link = null;
    new ResizeObserver(() => this.draw()).observe(this.host); on('scene select tool transform', () => this.draw());
    const c = this.canvas; c.addEventListener('pointerdown', e => this.down(e)); c.addEventListener('pointermove', e => this.move(e)); c.addEventListener('pointerup', e => this.up(e)); c.addEventListener('dblclick', e => this.double(e)); c.addEventListener('contextmenu', e => { e.preventDefault(); if (!this.panned) this.context(e); });
    c.addEventListener('wheel', e => { e.preventDefault(); const p = this.at(e), f = Math.exp(-e.deltaY * 0.0012); this.k = Math.max(3, Math.min(160, this.k * f)); const q = this.at(e); this.cx += p[0] - q[0]; this.cz += p[1] - q[1]; this.draw(); }, { passive: false });
    c.addEventListener('pointerleave', () => { this.mouse = null; this.draw(); });
  }
  // the rest of the editor talks to this view as to the 3D one
  setBaked() {} set paused(v) { this.host.style.visibility = v ? 'hidden' : ''; } view() { const c = S.scene.settings.camera; return { x: this.cx, z: this.cz, y: (this.floorAt(this.cx, this.cz) || 0) + 1.6, yaw: c.yaw, pitch: 0 }; }
  floorAt(x, z) { const r = S.scene.map.rooms[roomAt(S.scene.map.rooms, x, z)]; return r ? +r.floor || 0 : 0; }
  dropPoint() { const { x, z } = { x: this.snap(this.cx), z: this.snap(this.cz) }; return [x, this.floorAt(x, z), z]; }
  /** Shows where something that is dragged would go: a room, a thing or a place. */
  aim(hit, id) { const key = hit && [id, id ? '' : hit.point.join()].join('|'); if (key === this.aimed?.key) return; this.aimed = hit ? { key, id, point: hit.point } : null; this.draw(); }
  hit(e) { const [x, z] = this.at(e), o = this.thingAt([x, z]), r = S.scene.map.rooms[roomAt(S.scene.map.rooms, x, z)]; return { id: o?.id, room: r, point: [this.snap(x), this.floorAt(x, z), this.snap(z)] }; }
  opened() { this.focus(); }
  focus() { const o = selected(), r = selectedRoom(), pts = o ? [[o.x - 3, o.z - 3], [o.x + 3, o.z + 3]] : r ? r.points : S.scene.map.rooms.flatMap(r => r.points); if (!pts.length) { this.cx = this.cz = 0; this.k = 26; return this.draw(); }
    const X = pts.map(p => p[0]), Z = pts.map(p => p[1]), w = this.host.clientWidth || 800, H = this.host.clientHeight || 500; this.cx = (Math.min(...X) + Math.max(...X)) / 2; this.cz = (Math.min(...Z) + Math.max(...Z)) / 2; this.k = Math.max(3, Math.min(60, Math.min((w - 90) / (Math.max(...X) - Math.min(...X) + 0.1), (H - 90) / (Math.max(...Z) - Math.min(...Z) + 0.1)))); this.draw(); }
  snap(v) { const s = S.snap ? prefs.snapMap : 0.05; return +(Math.round(v / s) * s).toFixed(4); }
  at(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / this.k + this.cx, -(e.clientY - r.top - r.height / 2) / this.k + this.cz]; }
  px([x, z]) { return [(x - this.cx) * this.k + this.w / 2, -(z - this.cz) * this.k + this.h / 2]; }
  /** What is under the mouse. A camera is often where the player is: it comes after the other things, unless it is selected. */
  thingAt(p) { const cam = o => o.camera && o.id !== S.sel; return this.thingLike(p, o => o.camera && o.id === S.sel) || this.thingLike(p, o => !o.camera) || this.thingLike(p, cam); }
  thingLike(p, ok) { return S.scene.objects.findLast(o => !o.hiddenInEditor && ok(o) && ((q = o.camera ? placeOf(o, this) : o) => Math.hypot(q.x - p[0], q.z - p[1]))() < Math.max(o.trigger ? 0 : o.sx / 2, 9 / this.k)); }
  wallAt(p, rooms = S.scene.map.rooms) { let best = null; for (const r of rooms) r.points.forEach((a, i) => { const [d, t] = dist(p, a, r.points[(i + 1) % r.points.length]); if (d * this.k < 8 && (!best || d < best.d - 1e-6 || (Math.abs(d - best.d) < 1e-6 && inside(r.points, ...p)))) best = { r, i, d, t }; }); return best; }

  down(e) {
    this.canvas.focus(); this.panned = false; const p = this.at(e), M = S.scene.map; if (e.button !== 0) { this.drag = { kind: 'pan', x: e.clientX, y: e.clientY }; this.canvas.setPointerCapture(e.pointerId); return; }
    this.canvas.setPointerCapture(e.pointerId); const q = [this.snap(p[0]), this.snap(p[1])];
    if (S.tool === 'room') { this.drag = { kind: 'room', a: q }; return; }
    if (S.tool === 'poly') { const d = this.draft ||= []; if (d.length > 2 && same(d[0], q)) this.closePoly(); else if (!d.length || !same(d.at(-1), q)) d.push(q); this.draw(); return; }
    if (S.tool === 'portal') { const w = this.wallAt(p); if (!w) { this.link = null; this.draw(); return; } if (!this.link) this.link = w; else this.join(this.link, w); this.draw(); return; }
    const cam = S.scene.settings.camera; if (!startsWith(S.scene.objects) && Math.hypot(cam.x - p[0], cam.z - p[1]) * this.k < 11) { this.drag = { kind: 'camera' }; return; }
    const own = S.scene.objects.find(o => o.id === S.sel && o.motion?.type === 'path'), n0 = own ? own.motion.points.findIndex(q => Math.hypot(own.x + q[0] - p[0], own.z + q[2] - p[1]) * this.k < 9) : -1; if (n0 >= 0) { this.drag = { kind: 'point', o: own, i: n0 }; return; }
    const cut = S.scene.objects.find(o => o.id === S.sel && o.camera?.view === 'scene'), n1 = cut ? cut.camera.shots.findIndex(q => Math.hypot(q.x - p[0], q.z - p[1]) * this.k < 9) : -1; if (n1 >= 0) { this.point = { id: cut.id, shot: true, i: n1 }; this.drag = { kind: 'shot', o: cut }; emit('details'); return this.draw(); }
    const o = this.thingAt(p); if (o) { const more = e.ctrlKey || e.metaKey || e.shiftKey; if (more || !(o.id === S.sel || S.more.includes(o.id))) select(o.id, more ? 'toggle' : undefined); this.wall = -1; this.drag = { kind: 'thing', o, dx: o.x - p[0], dz: o.z - p[1] }; return; }
    const r = selectedRoom();
    if (r) {
      const i = r.points.findIndex(c => Math.hypot(c[0] - p[0], c[1] - p[1]) * this.k < 9); if (i >= 0) { this.drag = { kind: 'corner', r, i }; return; }
      const w = this.wallAt(p, [r]); if (w) { this.wall = w.i; emit('select'); this.drag = { kind: 'wall', r, i: w.i, from: p, a: r.points[w.i].slice(), b: r.points[(w.i + 1) % r.points.length].slice() }; return; }
    }
    const n = roomAt(M.rooms, ...p), room = M.rooms[n]; this.wall = -1; if (room && S.sel === room.id) emit('select'); select(room?.id || null);
    this.drag = room ? { kind: 'move', r: room, from: q, last: q, things: S.scene.objects.filter(o => M.rooms[roomAt(M.rooms, o.x, o.z)] === room) } : { kind: 'pan', x: e.clientX, y: e.clientY };
  }
  move(e) {
    const p = this.at(e), d = this.drag; this.mouse = p; if (!d) return this.draw(); const q = [this.snap(p[0]), this.snap(p[1])];
    if (d.kind === 'pan') { const x = e.clientX - d.x, y = e.clientY - d.y; if (Math.abs(x) + Math.abs(y) > 2) this.panned = true; this.cx -= x / this.k; this.cz += y / this.k; d.x = e.clientX; d.y = e.clientY; }
    if (d.kind === 'room') d.b = q;
    if (d.kind === 'shot' || (d.kind === 'thing' && d.o.camera && d.o.camera.view !== 'fixed')) { const v = placeOf(d.o, this), x = d.kind === 'shot' ? q[0] : this.snap(p[0]), z = d.kind === 'shot' ? q[1] : this.snap(p[1]); if (v.x !== x || v.z !== z) { putCamera(d.o, { ...v, x, z }, this); d.moved = true; } return this.draw(); }
    if (d.kind === 'thing') { const x = this.snap(p[0] + d.dx), z = this.snap(p[1] + d.dz), up = d.o.y - this.floorAt(d.o.x, d.o.z); if (x !== d.o.x || z !== d.o.z) { for (const q of chosen()) if (q !== d.o) { const h = q.y - this.floorAt(q.x, q.z); q.x += x - d.o.x; q.z += z - d.o.z; q.y = this.floorAt(q.x, q.z) + h; } d.o.x = x; d.o.z = z; if (d.o.picture === 'button') this.stick(d.o, p); d.o.y = this.floorAt(d.o.x, d.o.z) + up; d.moved = true; emit('transform'); } }
    if (d.kind === 'point') { const w = d.o.motion.points[d.i], x = q[0] - d.o.x, z = q[1] - d.o.z; if (w[0] !== x || w[2] !== z) { w[0] = +x.toFixed(3); w[2] = +z.toFixed(3); d.moved = true; } }
    if (d.kind === 'camera') { const c = S.scene.settings.camera, up = c.y - this.floorAt(c.x, c.z); if (c.x !== q[0] || c.z !== q[1]) { [c.x, c.z] = q; c.y = this.floorAt(...q) + up; d.moved = true; } }
    if (d.kind === 'corner' && !same(d.r.points[d.i], q)) { d.r.points[d.i] = q; d.moved = true; }
    if (d.kind === 'wall') { // along its own direction
      const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) || 1, n = [-(d.b[1] - d.a[1]) / L, (d.b[0] - d.a[0]) / L], k = this.snap((p[0] - d.from[0]) * n[0] + (p[1] - d.from[1]) * n[1]), m = d.r.points.length;
      if (k !== (d.k || 0)) { d.k = k; d.moved = true; d.r.points[d.i] = [d.a[0] + n[0] * k, d.a[1] + n[1] * k].map(v => +v.toFixed(4)); d.r.points[(d.i + 1) % m] = [d.b[0] + n[0] * k, d.b[1] + n[1] * k].map(v => +v.toFixed(4)); }
    }
    if (d.kind === 'move' && !same(q, d.last)) { const x = q[0] - d.last[0], z = q[1] - d.last[1]; d.last = q; d.moved = true; d.r.points = d.r.points.map(c => [c[0] + x, c[1] + z]); for (const o of d.things) { o.x += x; o.z += z; } }
    this.draw();
  }
  up() {
    const d = this.drag; this.drag = null; if (!d) return;
    if (d.kind === 'room' && d.b && Math.abs(d.a[0] - d.b[0]) > 0.1 && Math.abs(d.a[1] - d.b[1]) > 0.1) { const [x0, x1] = [d.a[0], d.b[0]].sort((a, b) => a - b), [z0, z1] = [d.a[1], d.b[1]].sort((a, b) => a - b); this.addRoom([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); }
    if (d.moved) { commit(); if (d.kind === 'point' || d.o?.camera) emit('details'); } this.draw();
  }
  double(e) {
    if (S.tool === 'poly') return this.closePoly(); if (S.tool !== 'translate') return; const r = selectedRoom(), p = this.at(e), w = r && this.wallAt(p, [r]);
    if (w) { r.points.splice(w.i + 1, 0, [this.snap(p[0]), this.snap(p[1])]); for (const q of S.scene.map.portals) if (q.room === r.id && q.wall > w.i) q.wall++; this.wall = -1; commit(); emit('select'); }
  }
  context(e) {
    const p = this.at(e), r = selectedRoom(), i = r ? r.points.findIndex(c => Math.hypot(c[0] - p[0], c[1] - p[1]) * this.k < 9) : -1, o = this.thingAt(p), items = [];
    if (i >= 0 && r.points.length > 3) items.push({ label: 'Remove corner', run: () => { r.points.splice(i, 1); S.scene.map.portals = S.scene.map.portals.filter(q => !(q.room === r.id && (q.wall === i || q.wall === (i + r.points.length) % (r.points.length + 1)))); for (const q of S.scene.map.portals) if (q.room === r.id && q.wall > i) q.wall--; commit(); emit('select'); } });
    if (o) select(o.id); else if (i < 0) select(S.scene.map.rooms[roomAt(S.scene.map.rooms, ...p)]?.id || null);
    if (S.sel) items.push(...this.actions()); if (items.length) menu(e.clientX, e.clientY, items);
  }
  camera(g, o) {
    const on = o.id === S.sel || S.more.includes(o.id), v = placeOf(o, this), [x, y] = this.px([v.x, v.z]), a = v.yaw * Math.PI / 180, f = v.fov / 2 * Math.PI / 180, col = on ? '#f0a83c' : '#ffc24d'; g.save(); g.globalAlpha = on ? 0.3 : 0.13; g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 38, a - f - Math.PI / 2, a + f - Math.PI / 2); g.fill(); g.globalAlpha = on ? 1 : 0.8;
    if (o.camera.view === 'scene') { const film = filmFor(o); g.strokeStyle = col; g.lineWidth = 1.5; if (film) { g.beginPath(); for (let t = 0; t <= film.seconds; t += 0.1) { const q = film.at(t); g.lineTo(...this.px([q.x, q.z])); } g.stroke(); } if (on) o.camera.shots.forEach((s, i) => { const [u, w] = this.px([s.x, s.z]); g.fillStyle = i === shotOf(o, this) ? '#fff' : col; g.beginPath(); g.arc(u, w, 5, 0, 7); g.fill(); g.fillStyle = '#ffd08a'; g.font = '10.5px system-ui,sans-serif'; g.fillText(i + 1, u, w - 11); }); }
    g.fillStyle = col; g.translate(x, y); g.rotate(a); g.fillRect(-5, -4, 10, 10); g.beginPath(); g.moveTo(-6, -10); g.lineTo(6, -10); g.lineTo(2, -4); g.lineTo(-2, -4); g.fill(); g.restore(); if (on || this.k > 34) { g.font = '10.5px system-ui,sans-serif'; g.fillStyle = on ? '#ffd08a' : 'rgba(255,255,255,.6)'; g.fillText(o.name, x, y + 18); }
  }
  addRoom(points) {
    const M = S.scene.map, like = selectedRoom() || M.rooms.at(-1), look = like ? Object.fromEntries(Object.keys(NEW_ROOM).map(k => [k, like[k] ?? NEW_ROOM[k]])) : { ...NEW_ROOM }, r = { id: 'r' + newId(), name: uniqueIn(M.rooms, 'Room'), points, ...look };
    M.rooms.push(r); S.sel = r.id; this.wall = -1; commit(); emit('select');
  }
  closePoly() { const d = this.draft; this.draft = null; if (d && d.length > 1 && same(d.at(-1), d.at(-2) || [])) d.pop(); if (d?.length > 2) this.addRoom(d); this.draw(); }
  cancel() { if (this.draft || this.link) { this.draft = this.link = null; this.draw(); return true; } return false; }
  join(a, b) {
    const M = S.scene.map; this.link = null; if (a.r === b.r && a.i === b.i) return; const la = wallLength(a.r, a.i), lb = wallLength(b.r, b.i);
    if (Math.abs(la - lb) > 0.01) return toast(`The two walls must have the same length: they are ${la.toFixed(2)} and ${lb.toFixed(2)}`, true);
    M.portals = M.portals.filter(p => !(p.room === a.r.id && p.wall === a.i) && !(p.room === b.r.id && p.wall === b.i)); const one = { name: uniqueIn(M.portals, a.r.name), room: a.r.id, wall: a.i, open: true }; M.portals.push(one); const two = { name: uniqueIn(M.portals, b.r.name), room: b.r.id, wall: b.i, open: true }; M.portals.push(two); one.to = two.name; two.to = one.name;
    S.sel = a.r.id; commit(); emit('select'); toast('Portal made: the two walls are now the same place');
  }
  /** A button goes flat against the nearest wall, looking into the room. */
  stick(o, p) {
    const M = S.scene.map; let best = null; const n = roomAt(M.rooms, ...p); if (n < 0) return;
    for (const r of M.rooms) r.points.forEach((a, i) => { const b = r.points[(i + 1) % r.points.length], [d, t] = dist(p, a, b), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!best || d < best.d) { let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (nx * (p[0] - x) + nz * (p[1] - z) < 0) { nx = -nx; nz = -nz; } best = { d, x, z, nx, nz }; } });
    if (best) { o.x = +(best.x + best.nx * 0.02).toFixed(3); o.z = +(best.z + best.nz * 0.02).toFixed(3); o.ry = Math.round(Math.atan2(best.nx, best.nz) * 180 / Math.PI); }
  }

  draw() {
    if (!S.scene?.map || !this.host.isConnected) return; const c = this.canvas, d = devicePixelRatio || 1, w = this.w = this.host.clientWidth, H = this.h = this.host.clientHeight; if (!w || !H) return;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(H * d)) { c.width = Math.round(w * d); c.height = Math.round(H * d); c.style.width = w + 'px'; c.style.height = H + 'px'; }
    const g = c.getContext('2d'), M = S.scene.map, k = this.k; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#17181b'; g.fillRect(0, 0, w, H);
    const path = pts => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...this.px(p))); g.closePath(); }, line = (a, b) => { g.beginPath(); g.moveTo(...this.px(a)); g.lineTo(...this.px(b)); g.stroke(); };
    const sel = selectedRoom();
    for (const r of M.rooms) { path(r.points); const solid = +r.ceiling <= +r.floor; g.globalAlpha = 1; g.fillStyle = solid ? '#2c2e33' : r.floorColor || NEW_ROOM.floorColor; g.fill(); if (!solid) { g.fillStyle = `rgba(8,9,12,${0.25 + (1 - (r.light ?? 0.9)) * 0.55})`; g.fill(); } }
    const step = !prefs.grid ? 1e9 : k > 14 ? 1 : k > 5 ? 5 : 20; g.lineWidth = 1; for (let i = Math.floor((this.cx - w / 2 / k) / step); i * step < this.cx + w / 2 / k; i++) { g.strokeStyle = i ? 'rgba(255,255,255,.055)' : 'rgba(255,255,255,.2)'; const x = Math.round(this.px([i * step, 0])[0]) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let i = Math.floor((this.cz - H / 2 / k) / step); i * step < this.cz + H / 2 / k; i++) { g.strokeStyle = i ? 'rgba(255,255,255,.055)' : 'rgba(255,255,255,.2)'; const y = Math.round(this.px([0, i * step])[1]) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (const r of M.rooms) { path(r.points); g.strokeStyle = r === sel ? '#f0a83c' : '#b9bec8'; g.lineWidth = r === sel ? 2.5 : 1.4; g.stroke(); }
    // portals: the two walls have the same color, and a curve joins them
    const hue = p => { const i = M.portals.indexOf(p), j = M.portals.findIndex(q => q.name === p.to); return `hsl(${(Math.min(i, j < 0 ? i : j) * 67 + 285) % 360} 85% 66%)`; };
    for (const p of M.portals) { const r = M.rooms.find(r => r.id === p.room); if (!r?.points[p.wall]) continue; const a = r.points[p.wall], b = r.points[(p.wall + 1) % r.points.length]; g.strokeStyle = hue(p); g.lineWidth = 5; g.setLineDash(p.open === false ? [4, 4] : []); line(a, b); g.setLineDash([]); const q = M.portals.find(q => q.name === p.to), s = q && M.rooms.find(r => r.id === q.room); if (!s?.points[q.wall] || (q.to === p.name && M.portals.indexOf(q) < M.portals.indexOf(p))) continue;
      const m = this.px([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), u = s.points[q.wall], v = s.points[(q.wall + 1) % s.points.length], n = this.px([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]); g.lineWidth = 1.2; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(...m); g.quadraticCurveTo((m[0] + n[0]) / 2 + (n[1] - m[1]) * 0.18, (m[1] + n[1]) / 2 - (n[0] - m[0]) * 0.18, ...n); g.stroke(); g.setLineDash([]); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of M.rooms) { const X = r.points.map(p => p[0]), Z = r.points.map(p => p[1]), W = (Math.max(...X) - Math.min(...X)) * k, T = (Math.max(...Z) - Math.min(...Z)) * k; if (W < 56 || T < 30) { if (r !== sel) continue; } const [x, y] = this.px([(Math.min(...X) + Math.max(...X)) / 2, Math.max(...Z)]); g.font = '11.5px system-ui,sans-serif'; g.fillStyle = r === sel ? '#ffd08a' : 'rgba(255,255,255,.75)'; g.fillText(r.name, x, y + 12); if (T > 44) { g.font = '10.5px system-ui,sans-serif'; g.fillStyle = 'rgba(255,255,255,.45)'; g.fillText(+r.ceiling <= +r.floor ? 'closed' : `${+(+r.floor).toFixed(2)} to ${+(+r.ceiling).toFixed(2)}${r.sky ? ' (sky)' : ''}`, x, y + 26); } }
    for (const [n, z] of Object.entries(M.zones || {})) if (z.loading === 'area' && z.box && M.rooms.some(r => r.zone === n)) { const b = z.box, [x0, y0] = this.px([b.sx == null ? -1e3 : (b.x || 0) - b.sx / 2, b.sz == null ? 1e3 : (b.z || 0) + b.sz / 2]), [x1, y1] = this.px([b.sx == null ? 1e3 : (b.x || 0) + b.sx / 2, b.sz == null ? -1e3 : (b.z || 0) - b.sz / 2]); g.strokeStyle = sel?.zone === n ? '#46d9ff' : 'rgba(70,217,255,.4)'; g.lineWidth = 1.5; g.setLineDash([7, 5]); g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]); g.textAlign = 'left'; g.fillStyle = '#46d9ff'; g.font = '11px system-ui,sans-serif'; g.fillText('Area of ' + n, x0 + 6, y0 + 10); g.textAlign = 'center'; }
    for (const o of S.scene.objects) if (!o.hiddenInEditor) {
      if (o.trigger) { const [x, y] = this.px([o.x, o.z]), w2 = (o.sx || 1) * k, t2 = (o.sz ?? o.sx ?? 1) * k; g.fillStyle = 'rgba(125,255,106,.1)'; g.strokeStyle = o.id === S.sel ? '#7dff6a' : 'rgba(125,255,106,.5)'; g.lineWidth = 1.5; g.fillRect(x - w2 / 2, y - t2 / 2, w2, t2); g.strokeRect(x - w2 / 2, y - t2 / 2, w2, t2); }
      const s = o.motion?.type === 'path' && samples(o.motion); if (s) { const on = o.id === S.sel; g.strokeStyle = on ? '#ff7ad9' : 'rgba(255,122,217,.45)'; g.lineWidth = 2; g.beginPath(); s.x.forEach((x, i) => g[i ? 'lineTo' : 'moveTo'](...this.px([o.x + x, o.z + s.z[i]]))); g.stroke(); if (on) for (const p of o.motion.points) { g.fillStyle = '#ff7ad9'; g.beginPath(); g.arc(...this.px([o.x + p[0], o.z + p[2]]), 5, 0, 7); g.fill(); } }
    }
    for (const o of S.scene.objects) {
      if (o.hiddenInEditor) continue; if (o.camera) { this.camera(g, o); continue; } const [x, y] = this.px([o.x, o.z]), a = (o.ry || 0) * Math.PI / 180, R = o.trigger ? 8 : Math.max(8, o.sx * k / 2), on = o.id === S.sel || S.more.includes(o.id);
      if (o.picture === 'button') { const tx = Math.cos(a) * R * 0.8, ty = Math.sin(a) * R * 0.8; g.strokeStyle = on ? '#f0a83c' : o.on ? '#58e078' : '#ff6a5a'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - tx, y - ty); g.lineTo(x + tx, y + ty); g.stroke(); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * 9, y - Math.cos(a) * 9); g.stroke(); continue; }
      g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = on ? 'rgba(240,168,60,.28)' : 'rgba(20,22,26,.55)'; g.fill(); g.strokeStyle = on ? '#f0a83c' : o.picture && o.picture !== 'none' ? 'rgba(255,255,255,.5)' : '#6db3ff'; g.lineWidth = on ? 2 : 1; g.stroke();
      g.beginPath(); g.moveTo(x + Math.sin(a) * R, y - Math.cos(a) * R); g.lineTo(x + Math.sin(a) * (R + 7), y - Math.cos(a) * (R + 7)); g.stroke();
      if (o.particles) { g.fillStyle = o.particles.color || '#ffd34a'; for (const [u, v, r] of [[0, 0.25, 0.3], [-0.35, -0.2, 0.17], [0.32, -0.3, 0.2], [0, -0.55, 0.12]]) { g.beginPath(); g.arc(x + u * R, y + v * R, r * R, 0, 7); g.fill(); } }
      const i = imageFor(o.picture, () => this.draw()); if (i) { const q = R * 1.7, f = Math.min(q / i.naturalWidth, q / i.naturalHeight); g.drawImage(i, x - i.naturalWidth * f / 2, y - i.naturalHeight * f / 2, i.naturalWidth * f, i.naturalHeight * f); }
      if (on || k > 34) { g.font = '10.5px system-ui,sans-serif'; g.fillStyle = on ? '#ffd08a' : 'rgba(255,255,255,.6)'; g.fillText(o.name, x, y + R + 9); }
    }
    if (!startsWith(S.scene.objects)) { const m = S.scene.settings.camera, [x, y] = this.px([m.x, m.z]), a = (m.yaw || 0) * Math.PI / 180, f = (m.fov || 80) / 2 * Math.PI / 180; g.fillStyle = 'rgba(109,179,255,.16)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 42, a - f - Math.PI / 2, a + f - Math.PI / 2); g.fill(); g.fillStyle = '#6db3ff'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    if (sel && S.tool === 'translate') { if (this.wall >= 0 && sel.points[this.wall]) { g.strokeStyle = '#fff'; g.lineWidth = 3; line(sel.points[this.wall], sel.points[(this.wall + 1) % sel.points.length]); } for (const p of sel.points) { const [x, y] = this.px(p); g.fillStyle = '#17181b'; g.strokeStyle = '#f0a83c'; g.lineWidth = 2; g.fillRect(x - 4, y - 4, 8, 8); g.strokeRect(x - 4, y - 4, 8, 8); } }
    if (this.aimed) { const { id, point } = this.aimed, r = M.rooms.find(q => q.id === id), o = S.scene.objects.find(q => q.id === id), [x, y] = this.px(o ? [o.x, o.z] : [point[0], point[2]]); g.globalAlpha = 1; g.strokeStyle = '#4aa3ff'; g.lineWidth = 2.5; if (r) { path(r.points); g.stroke(); } else { g.beginPath(); g.arc(x, y, o ? 13 : 7, 0, 7); g.stroke(); } }
    if (this.drag?.kind === 'room' && this.drag.b) { const { a, b } = this.drag, [x0, y0] = this.px(a), [x1, y1] = this.px(b); g.strokeStyle = '#f0a83c'; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = '#ffd08a'; g.font = '12px system-ui,sans-serif'; g.fillText(`${Math.abs(b[0] - a[0]).toFixed(1)} x ${Math.abs(b[1] - a[1]).toFixed(1)}`, (x0 + x1) / 2, (y0 + y1) / 2); }
    if (S.tool === 'poly' && this.mouse) { const q = [this.snap(this.mouse[0]), this.snap(this.mouse[1])], pts = [...(this.draft || []), q]; g.strokeStyle = '#f0a83c'; g.lineWidth = 2; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...this.px(p))); g.stroke(); for (const p of pts) { g.fillStyle = '#f0a83c'; g.beginPath(); g.arc(...this.px(p), 3.5, 0, 7); g.fill(); } }
    if (S.tool === 'portal') { g.lineWidth = 6; const w2 = this.mouse && this.wallAt(this.mouse); for (const [w, col] of [[this.link, '#d98cff'], [w2, 'rgba(217,140,255,.6)']]) if (w) { g.strokeStyle = col; line(w.r.points[w.i], w.r.points[(w.i + 1) % w.r.points.length]); } if (this.link && this.mouse) { const a = this.link.r.points[this.link.i], b = this.link.r.points[(this.link.i + 1) % this.link.r.points.length]; g.lineWidth = 1.5; g.setLineDash([5, 5]); g.strokeStyle = '#d98cff'; line([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], this.mouse); g.setLineDash([]); } }
    c.style.cursor = S.tool === 'translate' ? 'default' : 'crosshair'; const help = { translate: 'Drag rooms, walls, corners and things. Double-click a wall for a new corner. Right drag to pan, wheel to zoom', room: 'Drag to draw a room. A room drawn over another one takes its place there', poly: 'Click the corners, then the first one again to close', portal: this.link ? 'Now click the wall where it leads (same length)' : 'Click a wall: beyond it there will be another room' }[S.tool]; if (this.hint) this.hint.textContent = tr(help);
  }
}
