// Random games to measure the engine on, so that it is not tuned for one example. The same seed always gives the same scene.
import { PATTERNS } from '../src/sector/textures.js';
import { blankGame } from '../src/engine/templates.js';

export const random = seed => { let s = seed * 2654435761 >>> 0; return () => { s = s + 0x6d2b79f5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
export const KINDS = ['field', 'rooms', 'city', 'platforms', 'hills', 'corridor', 'clutter', 'open'];
const SPIN = 'prop speed = 40\non update { self.yaw += speed * dt }';

/** @returns {{ scene, views }} a game and some places to look from. */
export function makeScene(seed) {
  const R = random(seed), r = (a, b) => a + R() * (b - a), n = (a, b) => Math.floor(r(a, b + 1)), pick = l => l[Math.floor(R() * l.length)], kind = KINDS[seed % KINDS.length];
  const hex = () => '#' + [0, 0, 0].map(() => Math.floor(r(50, 230)).toString(16).padStart(2, '0')).join('');
  // textures of the user: something like a photo, large shapes, thin stripes
  const own = f => { const c = Array.from({ length: 12 }, hex), px = Array.from({ length: 1024 }, (_, i) => c[f(i % 32, i >> 5) % 12]); return { size: r(1, 4), pixels: px }; }, blob = random(seed + 999), field = Array.from({ length: 81 }, blob), at = (x, y) => field[(y >> 2) * 9 + (x >> 2)];
  const textures = { photo: own((x, y) => Math.floor(at(x, y) * 8 + blob() * 5)), shapes: own((x, y) => Math.floor(at(x & ~3, y & ~3) * 4)), stripes: own(x => x >> 1 & 1), flag: own((x, y) => Math.floor(y / 11)) };
  const names = [...Object.keys(PATTERNS).filter(k => k !== 'plain'), ...Object.keys(textures)], some = Array.from({ length: n(3, 9) }, () => pick(names)), share = pick([0.5, 0.8, 1]), still = pick([1, 0.95, 0.8]);
  const objects = []; let k = 0;
  const add = (mesh, p, s, o = {}) => { const moves = !o.fixed && R() > still; objects.push({ id: 'o' + ++k, name: mesh + k, tag: '', mesh, x: p[0], y: p[1], z: p[2], rx: 0, ry: 0, rz: 0, sx: s[0], sy: s[1], sz: s[2], color: hex(), layer: 1, visible: true, solid: true, mobility: moves ? 'movable' : 'static', scripts: moves ? [{ asset: 'spin.as', props: {} }] : [], ...(R() < share && { texture: pick(some), textureSize: Math.round(Math.exp(r(-0.9, 1.1)) * 20) / 20 }), ...o }); };
  const ground = (w, d = w) => add('cube', [0, -0.5, 0], [w, 1, d], { layer: 0, fixed: 1 }), shape = () => pick(['cube', 'cube', 'cube', 'cylinder', 'cone', 'pyramid', 'wedge', 'lowsphere']);
  let views = [], w = 30, cam = () => [r(-w, w) * 0.4, r(1.5, 7), r(-w, w) * 0.4, r(0, 360), r(-30, 5)]; const meshes = {};
  if (kind === 'field') { ground(w = r(30, 90)); for (let i = n(15, 70); i--;) { const h = r(0.6, 5); add(shape(), [r(-w, w) / 2, h / 2, r(-w, w) / 2], [r(0.6, 4), h, r(0.6, 4)], { ry: r(0, 360) }); } }
  if (kind === 'rooms') { const c = r(5, 9), m = n(2, 4); w = c * m; ground(w); const t = pick(names), size = r(0.6, 2); for (let i = 0; i <= m; i++) for (let j = 0; j < m; j++) for (const turn of [0, 1]) { if (i % m && R() < 0.4) continue; const a = i * c - w / 2, b = j * c - w / 2 + c / 2; add('cube', turn ? [b, 1.6, a] : [a, 1.6, b], turn ? [c, 3.2, 0.3] : [0.3, 3.2, c], { texture: t, textureSize: size, fixed: 1 }); } for (let i = m * m * 3; i--;) { const h = r(0.4, 1.8); add(shape(), [r(-w, w) * 0.45, h / 2, r(-w, w) * 0.45], [r(0.4, 1.6), h, r(0.4, 1.6)], { ry: r(0, 90) }); } cam = () => [r(-w, w) * 0.4, 1.7, r(-w, w) * 0.4, r(0, 360), r(-10, 5)]; }
  if (kind === 'city') { const c = r(7, 13), m = n(3, 7); w = c * m; ground(w + 10); for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { if (R() < 0.15) continue; const h = r(3, 22); add('cube', [i * c - w / 2 + c / 2, h / 2, j * c - w / 2 + c / 2], [c * r(0.4, 0.75), h, c * r(0.4, 0.75)]); } }
  if (kind === 'platforms') { w = r(20, 45); for (let i = n(12, 45); i--;) add(pick(['cube', 'cube', 'cylinder', 'wedge']), [r(-w, w) / 2, r(-4, 8), r(-w, w) / 2], [r(1, 7), r(0.3, 2), r(1, 7)], { rx: pick([0, 0, r(-25, 25)]), ry: r(0, 90) }); }
  if (kind === 'hills') { const g = n(8, 16), H = Array.from({ length: (g + 1) ** 2 }, () => r(-0.06, 0.06)), verts = H.map((h, i) => [i % (g + 1) / g - 0.5, h, Math.floor(i / (g + 1)) / g - 0.5]), faces = []; for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const a = j * (g + 1) + i, b = a + 1, c = b + g + 1, d = a + g + 1; faces.push({ v: [a, c, b] }, { v: [a, d, c] }); } meshes.hills = { verts, faces }; w = r(30, 60); add('hills', [0, 0, 0], [w, w * 0.6, w], { fixed: 1, texture: pick(['grass', 'dirt', 'rock', 'photo']) }); for (let i = n(8, 30); i--;) { const h = r(1, 4); add(shape(), [r(-w, w) / 2, h / 2, r(-w, w) / 2], [r(0.8, 3), h, r(0.8, 3)]); } cam = () => [r(-w, w) * 0.4, r(4, 9), r(-w, w) * 0.4, r(0, 360), r(-30, -5)]; }
  if (kind === 'corridor') { const l = r(25, 70), b = r(2.5, 6), h = r(2.5, 5); w = l; ground(b, l); add('cube', [0, h, 0], [b, 0.3, l]); for (const s of [-1, 1]) add('cube', [s * b / 2, h / 2, 0], [0.3, h, l], { texture: pick(some) }); for (let i = n(4, 16); i--;) add(shape(), [r(-b, b) * 0.35, 0.6, r(-l, l) / 2], [r(0.4, 1.2), 1.2, r(0.4, 1.2)]); cam = () => [r(-0.5, 0.5), 1.7, r(-l, l) * 0.45, pick([0, 180]) + r(-25, 25), r(-8, 4)]; }
  if (kind === 'clutter') { ground(w = 14); for (let i = n(40, 110); i--;) { const h = r(0.3, 1.6); add(shape(), [r(-w, w) / 2, h / 2 + r(0, 1.5), r(-w, w) / 2], [r(0.3, 1.5), h, r(0.3, 1.5)], { ry: r(0, 360), rz: pick([0, 0, r(-40, 40)]) }); } }
  if (kind === 'open') { ground(w = r(60, 150)); for (let i = n(3, 14); i--;) { const h = r(1, 9); add(shape(), [r(-w, w) / 4, h / 2, r(-w, w) / 4], [r(1, 9), h, r(1, 9)], { ry: pick([0, 0, r(0, 90)]) }); } }
  views = [0, 1, 2].map(cam); const g = blankGame(), [x, y, z, yaw, pitch] = views[0];
  g.name = `${kind} ${seed}`; g.objects = objects; g.assets = { ...g.assets, textures, meshes, scripts: { 'spin.as': SPIN } };
  g.settings = { ...g.settings, fog: { enabled: R() < 0.5, start: 0.4 }, bake: { ...g.settings.bake, shadows: R() < 0.75 }, camera: { ...g.settings.camera, x, y, z, yaw, pitch } };
  return { scene: g, views, kind };
}
/** A random map for Sector 3D: rooms of different heights next to each other, pits, pillars and platforms in them, things. */
export function makeMap(seed) {
  const R = random(seed + 5000), r = (a, b) => a + R() * (b - a), n = (a, b) => Math.floor(r(a, b + 1)), pick = l => l[Math.floor(R() * l.length)], hex = () => '#' + [0, 0, 0].map(() => Math.floor(r(50, 200)).toString(16).padStart(2, '0')).join('');
  const walls = Object.keys(PATTERNS).filter(k => k !== 'plain'), rooms = [], xs = [0], zs = [0], m = n(2, 5), l = n(2, 5); for (let i = 0; i < m; i++) xs.push(xs[i] + r(3, 14)); for (let i = 0; i < l; i++) zs.push(zs[i] + r(3, 14)); const base = r(3, 6);
  const add = (x0, z0, x1, z1, floor, ceiling) => rooms.push({ name: 'R' + rooms.length, points: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], floor, ceiling, light: r(0.5, 1), sky: R() < 0.25, floorColor: hex(), ceilingColor: hex(), wallColor: hex(), wall: pick(walls) });
  for (let i = 0; i < m; i++) for (let j = 0; j < l; j++) if (i + j === 0 || R() < 0.85) add(xs[i], zs[j], xs[i + 1], zs[j + 1], pick([0, 0, 0.4, 0.8, -0.6]), base + pick([0, 0, 1.5, -0.8]));
  const main = rooms.slice(); for (let i = n(0, main.length * 2); i--;) { const q = pick(main), [a, b] = [q.points[0], q.points[2]], w = b[0] - a[0], d = b[1] - a[1], x = a[0] + w * r(0.15, 0.6), z = a[1] + d * r(0.15, 0.6); add(x, z, x + w * r(0.08, 0.22), z + d * r(0.08, 0.22), pick([q.floor + 0.5, q.floor + 1.2, q.ceiling, q.floor - 0.5]), q.ceiling); }
  const inside = () => { const q = pick(main), [a, b] = [q.points[0], q.points[2]]; return [r(a[0] + 0.5, b[0] - 0.5), r(a[1] + 0.5, b[1] - 0.5), q.floor]; };
  const objects = Array.from({ length: n(0, 30) }, (_, i) => { const [x, z, y] = inside(); return { id: 't' + i, name: 'T' + i, picture: pick(['barrel', 'torch', 'demon']), x, y, z, ry: 0, sx: 0.8, sy: 1.6, scripts: [] }; });
  const views = [0, 1, 2].map(() => { const [x, z, y] = inside(); return [x, y + 1.6, z, r(0, 360), 0]; }), [x, y, z, yaw] = views[0];
  return { kind: 'sector', views, scene: { type: 'sector', version: 1, name: 'sector ' + seed, map: { rooms }, objects, assets: { scripts: {}, sounds: {}, meshes: {}, textures: {}, images: {} }, settings: { camera: { x, y, z, yaw, pitch: 0, fov: 80 }, render: {} } } };
}
/** The same game with single colors. */
export const plain = g => ({ ...g, objects: g.objects.map(({ texture, ...o }) => o), ...(g.map && { map: { rooms: g.map.rooms.map(q => ({ ...q, wall: 'plain' })) } }) });
