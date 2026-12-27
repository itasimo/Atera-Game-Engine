// Starter content for new projects.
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
  text("{round(fps)} FPS", 160, 158, 10, #ffffff)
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
    version: 1, type: 'polygon', name: 'Coin Island',
    settings: { sky: { enabled: true, top: '#2f74d0', horizon: '#bfe3f7' }, fog: { enabled: true, start: 0.4 }, sun: { yaw: 215, pitch: 50, color: '#fff6e0', ambient: 0.4 }, camera: { x: 0, y: 5, z: -16, yaw: 0, pitch: -14, fov: 75, far: 60 }, render: { buckets: 450, maxFace: 8 } },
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
export function blankGame() {
  n = 0;
  const g = coinGame(); n = 0;
  return { ...g, name: 'Untitled', objects: [
    obj('Floor', 'cube', [0, -0.5, 0], [20, 1, 20], '#8fa3b0', { solid: true, layer: 0 }), obj('Cube', 'cube', [0, 0.5, 0], [1, 1, 1], '#e8833a', { scripts: [] })
  ], assets: { meshes: {}, sounds: {}, scripts: {} } };
}
