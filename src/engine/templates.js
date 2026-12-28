// Starter content for new projects.
import { character, CHARACTER } from './character.js';
import { copyTree } from './attach.js';
const PLAYER = `// Third-person player. Props show up in the Details panel.
prop speed = 7
prop turn = 150
prop jump = 11
prop gravity = 28

var fall = 0

on update {
  // keys: WASD or arrows, space to jump
  if key("a") or key("left")  { self.yaw -= turn * dt }
  if key("d") or key("right") { self.yaw += turn * dt }

  var walk = 0
  if key("w") or key("up")   { walk = speed }
  if key("s") or key("down") { walk = -speed * 0.6 }

  if self.grounded { fall = -1 } else { fall -= gravity * dt }
  if self.grounded and key("space") {
    fall = jump
  }

  // slide() moves the object and stops it against everything marked as Solid
  self.slide(sin(self.yaw) * walk * dt, fall * dt, cos(self.yaw) * walk * dt)

  if self.y < -12 { restart() }
  camera.follow(self, 8, 3.5, 6)
}

on touch "Coin" {
  other.hide()
  game.score += 1
  if game.score == game.total { send "win" }
}
`;
const COIN = `// Spins and floats. Every coin counts itself when the game starts.
prop spin = 140
var base = self.y

on start {
  game.total += 1
}

on update {
  self.yaw += spin * dt
  self.y = base + sin(time * 160 + self.x * 40) * 0.15
}
`;
const GAME = `// Score display and win message.
var won = false

on message "win" {
  won = true
}

on gui {
  text("COINS {game.score}/{game.total}", -228, 158, 13, #ffffff)
  watch("FPS", round(fps), 150, 174)
  if won { text("YOU WIN!", -88, 20, 32, #ffe066) }
}
`;
const PLATFORM = `// Moves back and forth along X.
prop distance = 3
prop speed = 60
const origin = self.x

on update {
  self.x = origin + sin(time * speed) * distance
}
`;
let n = 0;
const obj = (name, mesh, pos, size, color, extra = {}) => ({ id: 'o' + (++n), name, tag: '', mesh, x: pos[0], y: pos[1], z: pos[2], rx: 0, ry: 0, rz: 0, sx: size[0], sy: size[1], sz: size[2], color, mobility: 'static', solid: false, visible: true, layer: 1, scripts: [], ...extra });

export function coinGame() {
  n = 0;
  const S = { solid: true };
  const tree = (i, x, z, s = 1) => [obj(`Trunk ${i}`, 'cylinder', [x, 0.75 * s, z], [0.5 * s, 1.5 * s, 0.5 * s], '#7a5230', S), obj(`Leaves ${i}`, 'cone', [x, 2.7 * s, z], [2.4 * s, 3 * s, 2.4 * s], '#3f9b4f')];
  const coin = (i, x, y, z) => obj(`Coin ${i}`, 'cylinder', [x, y, z], [0.8, 0.15, 0.8], '#ffd23f', { tag: 'Coin', mobility: 'movable', rx: 90, scripts: [{ asset: 'Coin.as', props: {} }] });
  return {
    version: 1, type: 'polygon', name: 'Coin Island', touch: { on: true, shown: false, hold: false, buttons: [{ key: 'space', label: 'Jump' }] },
    settings: { sky: { enabled: true, top: '#2f74d0', horizon: '#bfe3f7' }, fog: { enabled: true, start: 0.4 }, sun: { yaw: 215, pitch: 50, color: '#fff6e0', ambient: 0.4 }, camera: { x: 0, y: 5, z: -16, yaw: 0, pitch: -14, fov: 75, far: 60 }, render: { buckets: 450, maxFace: 8 } , bake: { shadows: true, indoor: 0.35, faces: 50 } },
    objects: [
      obj('Player', 'cube', [0, 1.5, -8], [0.9, 1.4, 0.9], '#ff5a4f', { mobility: 'movable', scripts: [{ asset: 'Player.as', props: {} }] }),
      obj('Game', 'empty', [0, 0, 0], [1, 1, 1], '#ffffff', { scripts: [{ asset: 'Game.as', props: {} }] }),
      obj('Island', 'cube', [0, -0.5, 0], [30, 1, 30], '#6cc05a', { ...S, layer: 0 }),
      obj('Block A', 'cube', [-5, 0.6, -1], [3, 1.2, 3], '#c98b5b', S),
      obj('Block B', 'cube', [-9, 1.3, 2], [3, 2.6, 3], '#b87848', S),
      obj('Block C', 'cube', [-9, 2, 7], [4, 4, 3], '#a86a3e', S),
      obj('Lift', 'cube', [-3.5, 4, 8], [2.6, 0.5, 2.6], '#8f7bea', { ...S, mobility: 'movable', scripts: [{ asset: 'Platform.as', props: {} }] }),
      obj('Tower', 'cylinder', [4, 2.5, 9], [4, 5, 4], '#d9d4c7', S),
      obj('Roof', 'cone', [4, 6.2, 9], [5, 2.4, 5], '#d4574a'),
      obj('Rock', 'lowsphere', [8, 0.4, -4], [2.6, 1.8, 2.2], '#8d959e', S),
      ...tree(1, 10, 3), ...tree(2, 12, -9, 0.8), ...tree(3, -12, -8, 1.1), ...tree(4, -4, 12, 0.9),
      coin(1, -5, 2.1, -1), coin(2, -9, 3.5, 2), coin(3, -9, 5, 7), coin(4, 8, 2.2, -4), coin(5, 4, 1, 3), coin(6, 11, 1, 10)
    ],
    assets: { meshes: {}, sounds: {}, scripts: { 'Player.as': PLAYER, 'Coin.as': COIN, 'Game.as': GAME, 'Platform.as': PLATFORM } }
  };
}
/** Textures on everything, still and animated ones: do not fall in the lava. */
export function lavaGame() {
  const g = coinGame(); n = 0; const S = { solid: true }, t = (texture, extra = {}) => ({ ...S, texture, ...extra });
  const coin = (i, x, y, z) => obj(`Coin ${i}`, 'cylinder', [x, y, z], [0.8, 0.15, 0.8], '#ffd23f', { tag: 'Coin', mobility: 'movable', rx: 90, scripts: [{ asset: 'Coin.as', props: {} }] });
  return { ...g, name: 'Lava Temple', settings: { ...g.settings, sky: { enabled: true, top: '#2a1c3c', horizon: '#c8603c' }, sun: { yaw: 215, pitch: 50, color: '#ffe2c8', ambient: 0.45 } }, objects: [
    obj('Player', 'cube', [0, 1.9, -9], [0.9, 1.4, 0.9], '#58b8ff', { mobility: 'movable', scripts: [{ asset: 'Player.as', props: {} }] }),
    obj('Game', 'empty', [0, 0, 0], [1, 1, 1], '#ffffff', { scripts: [{ asset: 'Game.as', props: {} }] }),
    obj('Lava', 'cube', [2, -0.5, 0], [30, 1, 26], '#e85a18', { texture: 'lava', textureSize: 5, glow: true, layer: 0 }),
    obj('Start', 'cube', [0, 0.5, -9], [6, 1, 5], '#a39a8c', t('tiles', { textureSize: 1.5 })), obj('Bridge', 'cube', [0, 0.8, -4], [2, 0.4, 5], '#a8703e', t('wood')),
    obj('Temple floor', 'cube', [0, 0.5, 3], [12, 1, 9], '#8f8a94', t('tiles', { textureSize: 1.5 })), obj('Temple wall', 'cube', [0, 3, 7.2], [12, 4, 0.6], '#a8583c', t('brick', { textureSize: 1.5 })),
    obj('Pool', 'cube', [-3.6, 1.04, 2.4], [3, 0.08, 3], '#3f88c8', { texture: 'water', textureSize: 1.5 }), obj('Monitor', 'cube', [2.6, 2.2, 6.6], [2, 2.4, 0.6], '#707a88', t('monitor', { textureSize: 2 })), obj('Energy field', 'cube', [-1.2, 2.2, 6.8], [2, 2.4, 0.3], '#6a4ce0', { texture: 'energy', textureSize: 2, glow: true }),
    obj('Pillar 1', 'cylinder', [-5.2, 2.6, -0.6], [1, 3.2, 1], '#b0a898', t('stone')), obj('Pillar 2', 'cylinder', [5.2, 2.6, -0.6], [1, 3.2, 1], '#b0a898', t('stone')),
    obj('Crate 1', 'cube', [3, 1.6, 3], [1.2, 1.2, 1.2], '#b88850', t('crate', { textureSize: 1.2 })), obj('Crate 2', 'cube', [4.3, 2.2, 3.4], [1.2, 2.4, 1.2], '#b88850', t('crate', { textureSize: 1.2 })),
    obj('Lift', 'cube', [8.6, 0.8, 2], [2.4, 0.4, 2.4], '#46505c', t('arrows', { mobility: 'movable', textureSize: 1.2, scripts: [{ asset: 'Platform.as', props: { distance: 1.6 } }] })),
    obj('Tower', 'cube', [13, 1, 2], [4, 2, 5], '#8a8078', t('stone')), obj('Danger', 'cube', [13, 2.3, 4.2], [4, 0.6, 0.4], '#e0b82c', t('hazard', { textureSize: 0.6 })),
    coin(1, 0, 2, -4), coin(2, -3.6, 2, 2.4), coin(3, 4.3, 4.3, 3.4), coin(4, 13, 3, 1), coin(5, 0, 2, 4)
  ], assets: { ...g.assets, scripts: { ...g.assets.scripts, 'Player.as': PLAYER.replace('self.y < -12', 'self.y < 0.4') } } };
}
const WALKER = `// First-person walk. W/S or up/down to walk, A/D or left/right to turn.
prop speed = 5
prop turn = 120
prop eyes = 0.6

var fall = 0

on update {
  if key("a") or key("left")  { self.yaw -= turn * dt }
  if key("d") or key("right") { self.yaw += turn * dt }

  var walk = 0
  if key("w") or key("up")   { walk = speed }
  if key("s") or key("down") { walk = -speed }

  if self.grounded { fall = -1 } else { fall -= 25 * dt }
  self.slide(sin(self.yaw) * walk * dt, fall * dt, cos(self.yaw) * walk * dt)

  camera.pos = self.pos + (0, eyes, 0)
  camera.yaw = self.yaw
  camera.pitch = 0
}
`;
const SPIN = `prop speed = 60

on update {
  self.yaw += speed * dt
}
`;
const PATROL = `prop side = 4
prop front = 1.5
prop speed = 40

var x = 0
var z = 0

on start {
  x = self.x
  z = self.z
}

// Walks in an oval around the place where it was put, and flickers a little
on update {
  self.x = x + sin(time * speed) * side
  self.z = z + cos(time * speed) * front
  self.intensity = 1.2 + sin(time * 500) * 0.1
}
`;
/** A house at dusk: a lamp in each room and a spotlight over the door. */
export function houseGame() {
  n = 0; const S = { solid: true }, W = '#e6d8c0', lamp = (name, pos, light, extra = {}) => obj(name, 'empty', pos, [1, 1, 1], '#ffffff', { light: { type: 'point', color: '#ffd9a0', intensity: 1, range: 8, angle: 60, shadows: true, ...light }, ...extra });
  const wall = (name, pos, size) => obj(name, 'cube', pos, size, W, S);
  return {
    version: 1, type: 'polygon', name: 'House',
    settings: { sky: { enabled: true, top: '#141b3d', horizon: '#c9795a' }, fog: { enabled: true, start: 0.4 }, sun: { yaw: 250, pitch: 14, color: '#ffb48a', ambient: 0.3 }, camera: { x: 0, y: 1.8, z: -13, yaw: 0, pitch: 0, fov: 75, far: 60 }, render: { buckets: 450, maxFace: 5, lod: 1 }, bake: { shadows: true, indoor: 0.3, faces: 110 } },
    objects: [
      obj('Player', 'empty', [0, 1.2, -13], [0.7, 1.8, 0.7], '#ffffff', { mobility: 'movable', scripts: [{ asset: 'Walker.as', props: {} }] }),
      obj('Ground', 'cube', [0, -0.5, 0], [40, 1, 40], '#5d8a4c', { ...S, layer: 0 }),
      wall('Front left', [-3.1, 1.5, -4], [4.2, 3, 0.3]), wall('Front right', [3.1, 1.5, -4], [4.2, 3, 0.3]), wall('Over the door', [0, 2.7, -4], [2, 0.6, 0.3]),
      wall('Back', [0, 1.5, 6], [10.4, 3, 0.3]), wall('Right side', [5.05, 1.5, 1], [0.3, 3, 9.7]),
      wall('Left side front', [-5.05, 1.5, -1.9], [0.3, 3, 3.9]), wall('Left side back', [-5.05, 1.5, 4], [0.3, 3, 3.7]), wall('Under the window', [-5.05, 0.5, 1.1], [0.3, 1, 2.1]), wall('Over the window', [-5.05, 2.65, 1.1], [0.3, 0.7, 2.1]),
      wall('Divider', [1.5, 1.5, 2], [6.8, 3, 0.25]),
      obj('Floor', 'cube', [0, 0.02, 1], [9.9, 0.06, 9.9], '#a9794f', S), obj('Ceiling', 'cube', [0, 2.9, 1], [9.9, 0.2, 9.8], '#d8cfc0', S), obj('Roof', 'pyramid', [0, 4, 1], [10.35, 2, 10.25], '#a5483c'),
      obj('Table', 'cube', [3, 0.8, -0.6], [2, 0.12, 1.4], '#8a5a34', S), obj('Table leg', 'cube', [3, 0.37, -0.6], [0.3, 0.74, 0.3], '#6f4628', S),
      obj('Vase', 'cube', [3, 1.25, -0.6], [0.5, 0.5, 0.5], '#4fa3e0', { mobility: 'movable', scripts: [{ asset: 'Spin.as', props: {} }] }),
      obj('Bed', 'cube', [3.2, 0.3, 4.7], [2.6, 0.6, 1.8], '#5d6fc4', S),
      obj('Bulb', 'lowsphere', [0.5, 2.55, -1], [0.35, 0.35, 0.35], '#fff2c0', { glow: true }), lamp('Lamp', [0.5, 2.5, -1], { range: 9 }),
      lamp('Bedroom lamp', [2, 2.4, 4], { color: '#8fb4ff', intensity: 0.8, range: 6 }),
      lamp('Moving lantern', [0, 1.4, -7.5], { color: '#ff7a3a', intensity: 1.2, range: 7 }, { mobility: 'movable', scripts: [{ asset: 'Patrol.as', props: {} }] }),
      lamp('Door spotlight', [0, 2.9, -4.4], { type: 'spot', color: '#ffe2b0', intensity: 1.3, range: 11, angle: 75 }, { rx: -55, ry: 180 }),
      obj('Trunk', 'cylinder', [-9, 1, -6], [0.7, 2, 0.7], '#5e4128', S), obj('Leaves', 'sphere', [-9, 3.2, -6], [4, 3.4, 4], '#39733f'),
      obj('Trunk 2', 'cylinder', [10, 1, -3], [0.7, 2, 0.7], '#5e4128', S), obj('Leaves 2', 'sphere', [10, 3.2, -3], [4.4, 3.6, 4.4], '#39733f')
    ],
    assets: { meshes: {}, sounds: {}, scripts: { 'Walker.as': WALKER, 'Spin.as': SPIN, 'Patrol.as': PATROL } }
  };
}
const HERO = `// WASD or arrows to move, space to jump, F or the mouse button to shoot.
prop speed = 6
prop turn = 150
prop jump = 10

var fall = 0
var safe = 0        // seconds without damage after a hit

on start { game.lives = 3 }

on update {
  if key("a") or key("left")  { self.yaw -= turn * dt }
  if key("d") or key("right") { self.yaw += turn * dt }
  var walk = 0
  if key("w") or key("up")   { walk = speed }
  if key("s") or key("down") { walk = -speed }

  // slide() climbs ramps and low steps by itself
  if self.grounded { fall = -1 } else { fall -= 26 * dt }
  if self.grounded and key("space") { fall = jump }
  self.slide(sin(self.yaw) * walk * dt, fall * dt, cos(self.yaw) * walk * dt)

  safe -= dt
  if self.y < -10 or game.lives < 1 { restart() }
  camera.follow(self, 8, 3.5, 6)
}

every 0.25 {
  if key("f") or mouse.down { spawn("Bullet", self.pos, self.yaw) }
}

on touch "Enemy" {
  if safe <= 0 {
    game.lives -= 1
    safe = 1.5
  }
}
`;
const BULLET = `prop speed = 18
var life = 0

on update {
  life += dt
  // slide() is true when it hits something solid
  if self.slide(sin(self.yaw) * speed * dt, 0, cos(self.yaw) * speed * dt) or life > 1.5 { self.destroy() }
}

on touch "Enemy" {
  other.destroy()
  self.destroy()
  game.score += 1
}
`;
const CHASER = `prop speed = 2.5
var fall = 0

on update {
  self.lookAt(($Player.x, self.y, $Player.z))
  if self.grounded { fall = -1 } else { fall -= 26 * dt }
  self.slide(sin(self.yaw) * speed * dt, fall * dt, cos(self.yaw) * speed * dt)
  if self.y < -10 { self.destroy() }
}
`;
const WAVES = `// A new enemy every now and then, while there are free copies (see Copies in the Details of Enemy).
every 1.5 {
  var side = randomInt(0, 1) * 2 - 1
  spawn("Enemy", (side * 12, 3, random(-10, 10)))
}

on gui {
  text("SCORE {game.score}", -228, 158, 13, #ffffff)
  text("LIVES {game.lives}", -228, 138, 11, #ffe066)
  watch("FPS", round(fps), 150, 174)
}
`;
/** Bullets and enemies made by spawn(), a deck with ramps and stairs. */
export function arenaGame() {
  const g = coinGame(); n = 0; const S = { solid: true }, scr = asset => ({ scripts: [{ asset, props: {} }] });
  const wall = (name, x, z, sx, sz) => obj(name, 'cube', [x, 0.75, z], [sx, 1.5, sz], '#8d95a8', S);
  return { ...g, name: 'Arena', objects: [
    obj('Player', 'cube', [0, 1, -9], [0.8, 1.4, 0.8], '#4fa3ff', { mobility: 'movable', ...scr('Hero.as') }),
    obj('Game', 'empty', [0, 0, 0], [1, 1, 1], '#ffffff', scr('Waves.as')),
    obj('Bullet', 'cube', [-3, 1, -12], [0.2, 0.2, 0.5], '#ffe066', { mobility: 'movable', glow: true, copies: 8, ...scr('Bullet.as') }),
    obj('Enemy', 'lowsphere', [3, 1, -12], [1.1, 1.3, 1.1], '#e0503c', { mobility: 'movable', copies: 6, ...scr('Chaser.as') }),
    obj('Ground', 'cube', [0, -0.5, 0], [30, 1, 30], '#c9b18a', { ...S, layer: 0 }),
    wall('North wall', 0, 14.5, 30, 1), wall('South wall', 0, -14.5, 30, 1), wall('East wall', 14.5, 0, 1, 28), wall('West wall', -14.5, 0, 1, 28),
    obj('Deck', 'cube', [0, 1, 6], [8, 2, 6], '#7f8bb0', S),
    obj('Front ramp', 'wedge', [0, 1, 0.5], [4, 2, 5], '#9aa6cc', S),
    ...[0, 1, 2, 3, 4, 5, 6].map(i => obj(`Step ${i + 1}`, 'cube', [7.25 - i * 0.5, 0.125 + i * 0.125, 6], [0.5, 0.25 + i * 0.25, 3], '#b08d5e', S)),
    obj('Plank', 'cube', [-8, 0.55, -3], [2.6, 0.3, 6], '#a8703e', { ...S, rx: 14, ry: 35 }),
    obj('Turned crate', 'cube', [8, 0.9, -5], [2.4, 1.8, 2.4], '#a8703e', { ...S, ry: 30 }), obj('Crate', 'cube', [2.4, 2.6, 7.4], [1.2, 1.2, 1.2], '#a8703e', S)
  ], assets: { meshes: {}, sounds: {}, scripts: { 'Hero.as': HERO, 'Bullet.as': BULLET, 'Chaser.as': CHASER, 'Waves.as': WAVES } } };
}
export function blankGame() {
  n = 0;
  const g = coinGame(); n = 0;
  return { ...g, touch: undefined, name: 'Untitled', objects: [
    obj('Floor', 'cube', [0, -0.5, 0], [20, 1, 20], '#8fa3b0', { solid: true, layer: 0 }), obj('Cube', 'cube', [0, 0.5, 0], [1, 1, 1], '#e8833a', { scripts: [] })
  ], assets: { meshes: {}, sounds: {}, scripts: {} } };
}

const VILLAGER = `// Walks around, stops now and then, and says hello to the player.
prop speed = 1.6
var wait = 0
var moving = false

on update {
  wait -= dt
  if self.distanceTo($Player) < 2.5 {
    self.lookAt(($Player.x, self.y, $Player.z))
    self.animate("Hello")
    wait = 0.5
    moving = false
  } else if wait < 0 {
    moving = not moving
    wait = random(1, 4)
    self.yaw = random(0, 360)
  } else if moving {
    self.animate("Walk", 0.6)
    self.slide(sin(self.yaw) * speed * dt, -0.05, cos(self.yaw) * speed * dt)
  } else {
    self.animate("Idle")
  }
}
`;
const MILL = 'prop speed = 40\n\non update { self.roll += speed * dt }\n';
const SIGN = 'on gui {\n  text("Three villages in a row: only the near ones are loaded", -228, 160, 9, #ffffff)\n  watch("FPS", round(fps), 150, 174)\n}\n';
/** Characters with animations, prefabs and zones: a long world where only the near part is loaded. */
export function villageGame() {
  const g = coinGame(); n = 0; const S = { solid: true }, scr = asset => ({ scripts: [{ asset, props: {} }] }), id = () => 'o' + (++n), objects = [];
  const whole = (name, prefab, x, z, parts, extra) => { const top = obj(name, 'empty', [x, 0, z], [1, 1, 1], '#ffffff', { prefab, ...extra }); return [top, ...parts.map(([part, mesh, p, size, color, more]) => obj(part, mesh, [x + p[0], p[1], z + p[2]], size, color, { parent: top.id, part, ...more }))]; };
  const house = (i, x, z) => whole('House ' + i, 'House', x, z, [['Walls', 'cube', [0, 1.4, 0], [4.4, 2.8, 3.6], '#e6d3b0', S], ['Roof', 'pyramid', [0, 3.6, 0], [5.2, 1.6, 4.4], '#b4503c'], ['Door', 'cube', [0, 0.95, -1.82], [0.9, 1.9, 0.1], '#7a5230'], ['Window', 'cube', [1.4, 1.6, -1.82], [0.8, 0.8, 0.06], '#8fc6e8']]);
  const tree = (i, x, z) => whole('Tree ' + i, 'Tree', x, z, [['Trunk', 'cylinder', [0, 0.7, 0], [0.45, 1.4, 0.45], '#7a5230', S], ['Leaves', 'cone', [0, 2.6, 0], [2.3, 3, 2.3], '#3f9b4f']]);
  const player = character(id, { name: 'Player', pos: [0, 0.9, -5], shirt: '#d8503c' }); player[0].ry = 90; objects.push(...player, obj('Game', 'empty', [0, 0, 0], [1, 1, 1], '#ffffff', scr('Sign.as')));
  const [body, ...parts] = character(id, { name: 'Villager 1', pos: [0, 0.9, 0], shirt: '#4a9a6a', trousers: '#5a4a3a', script: 'Villager.as' }); body.prefab = 'Villager'; for (const p of parts) p.part = p.name;
  const arm = parts.find(p => p.name === 'Right arm').id, still = body.clips[0].keys[0].pose, up = a => ({ ...still, [arm]: [a, 0, 20, ...still[arm].slice(3)] }); body.clips = [...body.clips.slice(0, 2), { name: 'Hello', length: 0.8, keys: [{ t: 0, pose: up(150) }, { t: 0.4, pose: up(185) }] }];
  for (let v = 0; v < 3; v++) {
    const X = v * 44; objects.push(obj(['West', 'Middle', 'East'][v] + ' village', 'empty', [X, 5, 0], [43, 14, 30], '#46d9ff', { zone: { loading: 'near', near: 14 } }), obj('Ground ' + (v + 1), 'cube', [X, -0.5, 0], [44, 1, 26], v === 1 ? '#b9a25e' : '#6cb05a', { ...S, layer: 0 }), obj('Road ' + (v + 1), 'plane', [X, 0.02, -5], [44, 1, 3], '#c9b98f', { layer: 0 }));
    objects.push(...house(v * 2 + 1, X - 8, 3), ...house(v * 2 + 2, X + 5, 4), ...tree(v * 3 + 1, X - 1, 6), ...tree(v * 3 + 2, X + 12, 0), ...tree(v * 3 + 3, X - 15, -9));
    for (let k = 0; k < 2; k++) { const c = v || k ? copyTree([body, ...parts], id) : [body, ...parts], x = X - 4 + k * 9, z = -1 - k * 2; if (v || k) for (const p of c) { p.x += x + 4; p.z += z + 1; } if (v || k) c[0].name = 'Villager ' + (v * 2 + k + 1); objects.push(...c); }
  }
  for (const p of [body, ...parts]) { p.x -= 4; p.z -= 1; } // the first one was the model for the others
  const top = whole('Windmill', undefined, 49, 9, [['Tower', 'cylinder', [0, 2.5, 0], [2.4, 5, 2.4], '#e4ddcf', S], ['Cap', 'cone', [0, 5.6, 0], [2.8, 1.2, 2.8], '#8a4a3a']]); delete top[0].prefab; for (const p of top) delete p.part;
  const hub = obj('Sails', 'cube', [49, 4.6, 7.6], [0.4, 0.4, 0.4], '#5a4a3a', { mobility: 'movable', ...scr('Mill.as') }); objects.push(...top, hub, ...[0, 90, 180, 270].map(a => obj('Sail ' + (a / 90 + 1), 'cube', [49 + Math.sin(a * Math.PI / 180) * 1.6, 4.6 + Math.cos(a * Math.PI / 180) * 1.6, 7.5], a % 180 ? [2.6, 0.6, 0.08] : [0.6, 2.6, 0.08], '#f2ead8', { parent: hub.id, mobility: 'movable' })));
  return { ...g, name: 'Villages', settings: { ...g.settings, camera: { x: -6, y: 3.5, z: -5, yaw: 90, pitch: -12, fov: 75, far: 50 } }, objects, assets: { meshes: {}, sounds: {}, scripts: { 'Character.as': CHARACTER, 'Villager.as': VILLAGER, 'Mill.as': MILL, 'Sign.as': SIGN } } };
}
