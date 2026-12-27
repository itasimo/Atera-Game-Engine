// Example levels for games made of rooms.
import { SECTOR_SETTINGS } from './bake.js';

const PLAYER = `// First person: W A S D to walk, arrows to turn, Space to shoot, E to press buttons
prop speed = 4.5
prop turn = 130
var fall = 0
var wait = 0
var flash = 0
var bob = 0

on start {
  game.health = 100
  game.key = 0
  game.gems = 0
  game.say = ""
  game.sayTime = 0
  game.won = 0
}

fn say(what) {
  game.say = what
  game.sayTime = 3
}

on update {
  if game.health <= 0 or game.won == 1 {
    if pressed("space") { restart() }
    return
  }
  if key("right") { self.yaw += turn * dt }
  if key("left") { self.yaw -= turn * dt }
  var ahead = 0
  var side = 0
  if key("w") or key("up") { ahead += 1 }
  if key("s") or key("down") { ahead -= 1 }
  if key("d") { side += 1 }
  if key("a") { side -= 1 }
  if ahead != 0 and side != 0 { ahead *= 0.7
    side *= 0.7 }
  var s = sin(self.yaw) * speed * dt
  var c = cos(self.yaw) * speed * dt
  fall -= 14 * dt
  self.slide(s * ahead + c * side, fall * dt, c * ahead - s * side)
  if self.grounded { fall = 0 }
  if ahead != 0 or side != 0 { bob += dt * 600 }
  // the portal turns self.yaw, so the camera only has to follow it
  camera.pos = (self.x, self.y + 1.5 + 0.05 * sin(bob), self.z)
  camera.yaw = self.yaw

  if pressed("e") { self.use() }
  wait -= dt
  flash -= dt
  if key("space") and wait <= 0 {
    wait = 0.35
    flash = 0.08
    spawn("Bolt", (self.x + sin(self.yaw) * 0.5, self.y + 1, self.z + cos(self.yaw) * 0.5), self.yaw)
  }
  game.sayTime -= dt
}

on touch "Medkit" { if game.health < 100 { game.health = min(100, game.health + 40)
    say("Much better")
    other.hide() } }
on touch "Gem" { other.hide()
  game.gems += 1
  say("A gem!") }
on touch "Key" { other.hide()
  game.key = 1
  say("The key of the vault!") }
on touch "Treasure" { game.won = 1 }

on gui {
  bar(-230, -170, 120, 12, game.health / 100, #e0503c)
  text("Gems {game.gems}/3", -230, -150, 12, #ffe066)
  if game.key == 1 { text("KEY", -100, -170, 12, #ffd050) }
  rect(-1, -7, 2, 14, #ffffff)
  rect(-7, -1, 14, 2, #ffffff)
  if game.sayTime > 0 { text(game.say, -110, -100, 14, #ffffff) }
  if game.health <= 0 { text("You died. Space to try again", -165, 20, 14, #ff6050) }
  if game.won == 1 { text("You found the treasure!", -140, 30, 14, #ffe066)
    text("Space to play again", -115, 0, 12, #ffffff) }
}
`;
const BOLT = `prop speed = 16
var life = 0

on update {
  life += dt
  if self.slide(sin(self.yaw) * speed * dt, 0, cos(self.yaw) * speed * dt) or life > 2 { self.destroy() }
}
`;
const DEMON = `// Sleeps until it sees the player, then runs to them
prop speed = 2.4
prop lives = 3
var fall = 0
var hurt = 0
var awake = 0

every 0.3 seconds { if self.sees($Player) and self.distanceTo($Player) < 14 { awake = 1 } }

on update {
  if awake == 0 or game.health <= 0 or game.won == 1 { return }
  var d = self.distanceTo($Player)
  self.yaw = atan2($Player.x - self.x, $Player.z - self.z)
  hurt -= dt
  fall -= 14 * dt
  var go = d > 1 ? speed * dt : 0
  self.slide(sin(self.yaw) * go, fall * dt, cos(self.yaw) * go)
  if self.grounded { fall = 0 }
  if d < 1.3 and hurt <= 0 { hurt = 0.8
    game.health = max(0, game.health - 12) }
}

on touch "Bolt" {
  lives -= 1
  awake = 1
  other.destroy()
  if lives <= 0 { self.destroy() }
}
`;
const DOOR = `// A button that opens the first door
var open = 0

on press { open = 1 }

on update {
  room("Door").ceiling = clamp(room("Door").ceiling + (open == 1 ? 2 : -2) * dt, 0, 2.4)
}
`;
const LIFT = `// The lift waits a little at the top, then comes back
var time = 0

on press { time = 5 }

on update {
  time -= dt
  room("Lift").floor = clamp(room("Lift").floor + (time > 0 ? 1.5 : -1.5) * dt, 0, 2.6)
}
`;
const LOOP = `// The corridor shows itself again and again, until this button sends it to the garden
on press {
  if self.on { portal("Loop end").to = portal("Garden gate") }
  else { portal("Loop end").to = portal("Loop start") }
}
`;
const VAULT = `// Opens when the player comes near with the key
var open = 0

on update {
  if self.distanceTo($Player) < 2.5 {
    if game.key == 1 { open = 1 }
    else { game.say = "It needs a key"
      game.sayTime = 0.5 }
  }
  if open == 1 { room("Vault door").ceiling = min(2.6, room("Vault door").ceiling + 1.5 * dt) }
}
`;
const FLICKER = `// A lamp that is about to break
every 0.12 seconds { room("Corridor").light = random(0, 1) < 0.2 ? 0.35 : 0.8 }
`;

let n = 0;
const box = (name, x, z, w, d, o = {}) => ({ id: 'r' + ++n, name, points: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], floor: 0, ceiling: 3, light: 0.9, sky: false, floorColor: '#6b5f50', ceilingColor: '#4a4640', wallColor: '#a06a4c', wall: 'brick', ...o });
const thing = (name, picture, x, y, z, sx, sy, o = {}) => ({ id: 'o' + ++n, name, tag: '', picture, x, y, z, ry: 0, sx, sy, solid: false, visible: true, scripts: [], ...o });
const scr = asset => ({ scripts: [{ asset, props: {} }] }), settings = camera => ({ ...structuredClone(SECTOR_SETTINGS), camera: { ...SECTOR_SETTINGS.camera, ...camera } });

export function vaultGame() {
  n = 0; const stone = { wall: 'stone', wallColor: '#a39e92', floorColor: '#5f5a55', ceilingColor: '#3d3b3c' }, tech = { wall: 'tech', wallColor: '#7b8794', floorColor: '#4c5058', ceilingColor: '#3a3d44' }, out = { sky: true, ceiling: 6, light: 1, wall: 'rock', wallColor: '#a08d74', floorColor: '#6f8a4c' };
  const by = Object.fromEntries([
    box('Cell', 0, 0, 8, 8), box('Hall', -4, 8.5, 16, 12, { ceiling: 5, ...stone }), box('Door', 3, 8, 2, 0.5, { ceiling: 0, wall: 'door', wallColor: '#8f7448' }),
    box('Deck', -4, 16.5, 5, 4, { floor: 0.9, ceiling: 5, ...stone, wall: 'panel', wallColor: '#8a93a2' }), box('Step', 1, 17.5, 1, 2, { floor: 0.45, ceiling: 5, ...stone, wall: 'panel', wallColor: '#8a93a2' }),
    box('Pillar 1', 1, 11.5, 1, 1, { floor: 5, ceiling: 5, ...stone }), box('Pillar 2', 7, 11.5, 1, 1, { floor: 5, ceiling: 5, ...stone }),
    box('Lift', 9, 17.5, 3, 3, { ceiling: 5, ...stone, wall: 'panel', wallColor: '#b89a3c', floorColor: '#8a7a4c' }), box('Balcony', 12, 15.5, 4, 5, { floor: 2.6, ceiling: 5, ...stone, wall: 'wood', wallColor: '#a07a4c' }),
    box('Corridor', -14, 12, 10, 3, { ...tech, light: 0.8 }), box('Loop', 40, 0, 10, 3, { ...tech, light: 0.8 }),
    box('Garden', 60, 0, 14, 14, out), box('Gate', 74, 5.5, 1, 3, { ...out, sky: false, ceiling: 3 }), box('Pond', 63, 4, 5, 5, { ...out, floor: -0.4, wall: 'stone', wallColor: '#8a8a80', floorColor: '#3f78a8' }), box('Rock', 64.5, 10, 2, 2, { ...out, floor: 1.6 }),
    box('Vault door', 4.5, 20.5, 2, 0.5, { ceiling: 0, wall: 'door', wallColor: '#a89048' }), box('Vault', 1.5, 21, 8, 6, { ...stone, wall: 'computer', wallColor: '#6f7a88', light: 1 })
  ].map(r => [r.name, r]));
  return { type: 'sector', name: 'The Vault', settings: settings({ x: 4, z: 1.5 }), map: { rooms: Object.values(by), portals: [
    { name: 'Corridor end', room: by.Corridor.id, wall: 3, to: 'Loop start', open: true }, { name: 'Loop start', room: by.Loop.id, wall: 1, to: 'Corridor end', open: true },
    { name: 'Loop end', room: by.Loop.id, wall: 3, to: 'Loop start', open: true }, { name: 'Garden gate', room: by.Gate.id, wall: 1, to: 'Loop end', open: true }
  ] }, objects: [
    thing('Player', 'none', 4, 0, 1.5, 0.7, 1.7, scr('Player.as')), thing('Bolt', 'fireball', 1, 1, 1, 0.3, 0.3, { glow: true, copies: 6, ...scr('Bolt.as') }),
    thing('Door button', 'button', 6.4, 1.1, 7.98, 0.5, 0.5, { ry: 180, ...scr('DoorButton.as') }), thing('Lift button', 'button', 10.5, 3.7, 20.48, 0.5, 0.5, { ry: 180, y: 1.1, ...scr('LiftButton.as') }), thing('Loop button', 'button', 45, 1.1, 0.02, 0.5, 0.5, { ry: 0, ...scr('LoopButton.as') }),
    thing('Vault lock', 'none', 5.5, 0, 20.3, 0.5, 1, scr('VaultDoor.as')), thing('Lamp', 'none', -9, 2, 13.5, 0.5, 0.5, scr('Flicker.as')),
    thing('Demon 1', 'demon', 5, 0, 17, 1.1, 1.6, { ry: 180, tag: 'Enemy', ...scr('Demon.as') }), thing('Demon 2', 'demon', -2.5, 0.9, 18.5, 1.1, 1.6, { ry: 150, tag: 'Enemy', ...scr('Demon.as') }), thing('Ghost', 'ghost', 66, 0, 11, 1, 1.5, { ry: 90, tag: 'Enemy', ...scr('Demon.as') }),
    thing('Torch 1', 'torch', 0.4, 0, 7.4, 0.4, 1.5, { glow: true }), thing('Torch 2', 'torch', -3.5, 0, 9, 0.4, 1.5, { glow: true }), thing('Torch 3', 'torch', 11.4, 0, 9, 0.4, 1.5, { glow: true }),
    thing('Barrel 1', 'barrel', 1, 0, 1.2, 0.8, 1.1, { solid: true }), thing('Barrel 2', 'barrel', 10.8, 0, 11.5, 0.8, 1.1, { solid: true }), thing('Plant 1', 'plant', 61.5, 0, 2, 1, 1.3), thing('Plant 2', 'plant', 70, 0, 12, 1, 1.3), thing('Plant 3', 'plant', 72, 0, 1.6, 1, 1.3),
    thing('Medkit 1', 'medkit', -2, 0.9, 19.7, 0.6, 0.5), thing('Gem 1', 'gem', 15, 2.6, 19.5, 0.5, 0.6, { glow: true }), thing('Gem 2', 'gem', 65.5, 1.6, 11, 0.5, 0.6, { glow: true }), thing('Gem 3', 'gem', 7.2, 0, 1, 0.5, 0.6, { glow: true }),
    thing('Key', 'key', 65.5, -0.4, 6.5, 0.6, 0.7, { glow: true }), thing('Treasure', 'gem', 5.5, 0, 25.5, 1.2, 1.5, { glow: true })
  ], assets: { scripts: { 'Player.as': PLAYER, 'Bolt.as': BOLT, 'Demon.as': DEMON, 'DoorButton.as': DOOR, 'LiftButton.as': LIFT, 'LoopButton.as': LOOP, 'VaultDoor.as': VAULT, 'Flicker.as': FLICKER }, meshes: {}, sounds: {}, textures: {}, images: {} } };
}
export function blankLevel() {
  n = 0; return { type: 'sector', name: 'New level', settings: settings({ x: 0, z: -3 }), map: { rooms: [box('Room', -5, -5, 10, 10)], portals: [] }, objects: [thing('Player', 'none', 0, 0, -3, 0.7, 1.7, scr('Player.as'))], assets: { scripts: { 'Player.as': WALK }, meshes: {}, sounds: {}, textures: {}, images: {} } };
}
const WALK = `// First person: W A S D to walk, left and right arrows to turn, E to press buttons
prop speed = 4.5
prop turn = 130
var fall = 0

on update {
  if key("right") { self.yaw += turn * dt }
  if key("left") { self.yaw -= turn * dt }
  var ahead = 0
  var side = 0
  if key("w") or key("up") { ahead += 1 }
  if key("s") or key("down") { ahead -= 1 }
  if key("d") { side += 1 }
  if key("a") { side -= 1 }
  var s = sin(self.yaw) * speed * dt
  var c = cos(self.yaw) * speed * dt
  fall -= 14 * dt
  self.slide(s * ahead + c * side, fall * dt, c * ahead - s * side)
  if self.grounded { fall = 0 }
  if pressed("e") { self.use() }
  camera.pos = (self.x, self.y + 1.5, self.z)
  camera.yaw = self.yaw
}
`;
