// "The Camp": a wood at night made of sprites, where things are found by ear. An example of flat pictures and of sounds that come from a place.
import { preset } from './particles.js';
import { blankGame } from './templates.js';

const RATE = 11025;
/** A sound made here, so that the example needs no files. f(t): from -1 to 1. */
function wave(seconds, f) {
  const n = Math.round(seconds * RATE), d = new DataView(new ArrayBuffer(44 + n * 2)), text = (at, s) => [...s].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); text(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f(i / RATE))) * 32000, true);
  let s = ''; for (const b of new Uint8Array(d.buffer)) s += String.fromCharCode(b); return { data: btoa(s), format: 'wav', rate: RATE, samples: n };
}
function sounds() {
  let seed = 7, low = 0, snap = 0; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, T = 2 * Math.PI, sin = (hz, t) => Math.sin(T * hz * t);
  return {
    Fire: wave(3, () => { low += (r() * 2 - 1 - low) * 0.08; if (r() < 0.0012) snap = 0.4 + r() * 0.6; snap *= 0.985; return low * 0.9 + snap * (r() * 2 - 1); }),
    // whole turns in 4 seconds, so that the end joins the beginning
    Ghost: wave(4, t => (sin(220, t) + 0.6 * sin(277.25, t) + 0.4 * sin(329.75, t)) * 0.3 * (0.7 + 0.3 * sin(0.5, t))),
    Gem: wave(0.6, t => (sin(1046, t) + 0.5 * sin(t > 0.1 ? 1568 : 1318, t)) * 0.5 * Math.exp(-t * 7))
  };
}
const PLAYER = `// WASD or arrows to walk, space to jump.
prop speed = 6
prop turn = 140
var fall = 0

on start { game.total = count("Gem") }

on update {
  if key("a") or key("left")  { self.yaw -= turn * dt }
  if key("d") or key("right") { self.yaw += turn * dt }
  var walk = 0
  if key("w") or key("up")   { walk = speed }
  if key("s") or key("down") { walk = -speed * 0.6 }
  if self.grounded { fall = -1 } else { fall -= 24 * dt }
  if self.grounded and key("space") { fall = 9 }
  self.slide(sin(self.yaw) * walk * dt, fall * dt, cos(self.yaw) * walk * dt)
  if self.y < -8 { restart() }
  camera.follow(self, 7, 2.6, 6)
  text("GEMS {game.gems}/{game.total}", -228, 158, 13, #ffffff)
  if game.gems == game.total { text("ALL FOUND!", -96, 40, 30, #8fe0ff) }
}
`;
const GEM = `// Rings when the player takes it.
const base = self.y

on update { self.y = base + sin(time * 120) * 0.15 }

on touch "Player" {
  self.play("Gem", 30)
  self.hide()
  game.gems += 1
}
`;

export function campGame() {
  let n = 0; const g = blankGame(), id = () => 'o' + (++n);
  const obj = (name, mesh, pos, size, color, extra = {}) => ({ id: id(), name, tag: '', mesh, x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color, mobility: 'static', solid: false, visible: true, layer: 1, scripts: [], ...extra });
  const flat = (name, picture, [x, z], high, wide, extra = {}) => obj(name, 'sprite', [x, high / 2, z], [wide, high, wide], '#c8ccd2', { picture, ...extra });
  let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, trees = [], free = (x, z) => Math.hypot(x, z) > 6.5 && !(Math.abs(x) < 4 && z < -7) && !(Math.abs(Math.hypot(x, z) - 13) < 1.2) && trees.every(t => Math.hypot(t.x - x, t.z - z) > 2.6);
  for (let i = 0; i < 4000 && trees.length < 60; i++) { const x = r() * 46 - 23, z = r() * 46 - 23, high = 3.4 + r() * 1.8; if (free(x, z)) trees.push(flat(`Tree ${trees.length + 1}`, 'tree', [+x.toFixed(1), +z.toFixed(1)], +high.toFixed(2), 0.6, { solid: true })); }
  const round = (radius, k) => Array.from({ length: k }, (_, i) => [radius * Math.sin(i / k * 2 * Math.PI), 0, radius * Math.cos(i / k * 2 * Math.PI)].map(v => +v.toFixed(2))), way = round(13, 10);
  const objects = [
    obj('Player', 'cube', [0, 0.8, -11], [0.8, 1.5, 0.8], '#ff7a4f', { mobility: 'movable', scripts: [{ asset: 'Player.as', props: {} }] }),
    obj('Ground', 'cube', [0, -0.5, 0], [50, 1, 50], '#5b8a4a', { solid: true, layer: 0 }),
    obj('Hearth', 'cylinder', [0, 0.12, 0], [2, 0.24, 2], '#6a6460', { solid: true }),
    flat('Fire', 'torch', [0, 0], 2.6, 0.8, { glow: true, castShadow: false, sound: { name: 'Fire', loop: true, range: 16, volume: 100, start: 'auto' } }),
    obj('Smoke', 'empty', [0, 2.1, 0], [1, 1, 1], '#ffffff', { particles: { ...preset('smoke'), rate: 6, opacity: 35 } }),
    obj('Sparks', 'empty', [0, 0.8, 0], [1, 1, 1], '#ffffff', { particles: { ...preset('sparks'), rate: 14, life: 1.2, speed: 2.6, spread: 22, gravity: 1, wander: 0.8 } }),
    obj('Fire light', 'empty', [0, 2.2, 0], [1, 1, 1], '#ffffff', { light: { type: 'point', color: '#ff9a40', intensity: 1.6, range: 11 } }),
    obj('Log 1', 'cube', [2.6, 0.25, 1], [0.5, 0.5, 2.2], '#7a5230', { solid: true, ry: 20 }), obj('Log 2', 'cube', [-2.4, 0.25, 1.4], [0.5, 0.5, 2.2], '#7a5230', { solid: true, ry: -30 }),
    ...[[3.6, -2.6], [4.4, -2], [-4, -2.4]].map((p, i) => flat(`Barrel ${i + 1}`, 'barrel', p, 1.1, 0.8, { solid: true })),
    flat('Ghost', 'ghost', [way[0][0], way[0][2]], 1.8, 1, { y: 1.4, mobility: 'movable', glow: true, sound: { name: 'Ghost', loop: true, range: 14, volume: 90, start: 'auto' }, motion: { type: 'path', start: 'auto', points: way.slice(1).map(p => [+(p[0] - way[0][0]).toFixed(2), 0, +(p[2] - way[0][2]).toFixed(2)]), speed: 2.4, mode: 'loop', smooth: true, face: false } }),
    ...[[9, 9], [-10, 8], [-17, -6], [17, -12], [1, 20], [-7, -19]].map((p, i) => flat(`Gem ${i + 1}`, 'gem', p, 0.7, 0.8, { y: 1, tag: 'Gem', mobility: 'movable', glow: true, scripts: [{ asset: 'Gem.as', props: {} }] })), ...trees];
  return { ...g, name: 'The Camp', touch: { on: true, shown: false, hold: false, buttons: [{ key: 'space', label: 'Jump' }] }, objects, assets: { meshes: {}, sounds: sounds(), scripts: { 'Player.as': PLAYER, 'Gem.as': GEM } },
    settings: { ...g.settings, sky: { enabled: true, top: '#0b1236', horizon: '#34486e' }, fog: { enabled: true, start: 0.4 }, sun: { yaw: 215, pitch: 50, color: '#a8c0ff', ambient: 0.45 }, camera: { x: 0, y: 3, z: -18, yaw: 0, pitch: -8, fov: 75, far: 45 }, bake: { ...g.settings.bake, faces: 40 } } };
}
