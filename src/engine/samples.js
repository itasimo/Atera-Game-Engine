// Scripts to start from: chosen in the editor when a script is made, and read by assistants as the guide "samples".
// Each one works by itself: it names no object that has to be there. The ones about the player look for what is called Player, by name or by tag.

export const EMPTY = `// Runs on every object that has this script. "self" is that object.
prop speed = 90

on start {

}

on update {
  self.yaw += speed * dt
}
`;
/** Falling and jumping, the same for all the ones that walk. `move`: the two numbers of the ground, x and z. */
const walk = (x, z) => `  if self.grounded { fall = -1 } else { fall -= gravity * dt }
  if self.grounded and key("space") { fall = jump }
  self.slide(${x} * dt, fall * dt, ${z} * dt)   // stops against Solid objects, climbs ramps and low steps`;
const BODY = `prop speed = 5
prop jump = 10
prop gravity = 26`;
const STEPS = `  var ahead = 0
  var side = 0
  if key("w") { ahead += speed }
  if key("s") { ahead -= speed }
  if key("d") { side += speed }
  if key("a") { side -= speed }
  if ahead != 0 and side != 0 {   // not faster on the diagonal
    ahead *= 0.7
    side *= 0.7
  }`;
const [X, Z] = ['(sin(self.yaw) * ahead + cos(self.yaw) * side)', '(cos(self.yaw) * ahead - sin(self.yaw) * side)'];
/** Turn to where it goes, by the shortest way. */
const FACE = `  if goX != 0 or goZ != 0 {
    var turn = atan2(goX, goZ) - self.yaw
    turn -= round(turn / 360) * 360   // the short way round
    self.yaw += turn * clamp(12 * dt, 0, 1)
  }`;

/** name: of the script. in: for which kind of project, both if it is not there. */
export const SAMPLES = [
  { group: 'Players', name: 'FirstPerson', label: 'First person', about: 'WASD walks, the arrows look around, space jumps', in: 'polygon', code: `// First person: WASD walks, the arrows look around, space jumps.
// Put it on the object that is the player.
${BODY}
prop turn = 130
prop eyes = 0.7   // how high the camera is, from the middle of the object

var fall = 0
var look = 0      // up and down

on update {
  if key("left")  { self.yaw -= turn * dt }
  if key("right") { self.yaw += turn * dt }
  if key("up")    { look = min(60, look + turn * 0.6 * dt) }
  if key("down")  { look = max(-60, look - turn * 0.6 * dt) }

${STEPS}

${walk(X, Z)}

  camera.pos = self.pos + (0, eyes, 0)
  camera.yaw = self.yaw
  camera.pitch = look
}
` },
  { group: 'Players', name: 'FirstPersonMouse', label: 'First person with the mouse', about: 'The view turns towards the pointer, WASD walks, space jumps', in: 'polygon', code: `// First person with the mouse: the view turns while the pointer is away from the middle. WASD walks, space jumps.
// Scratch cannot hold the pointer, so it does not turn "as far as the mouse moves", as in other games.
${BODY}
prop turn = 200   // how fast it turns with the pointer at the side of the screen
prop still = 30   // around the middle nothing turns
prop eyes = 0.7   // how high the camera is, from the middle of the object

var fall = 0
var look = 0

on update {
  const away = clamp(mouse.x, -240, 240)
  if abs(away) > still { self.yaw += (away - sign(away) * still) / (240 - still) * turn * dt }
  look = lerp(look, clamp(mouse.y, -180, 180) / 3, clamp(10 * dt, 0, 1))

${STEPS}

${walk(X, Z)}

  camera.pos = self.pos + (0, eyes, 0)
  camera.yaw = self.yaw
  camera.pitch = look
}
` },
  { group: 'Players', name: 'ThirdPerson', label: 'Third person', about: 'The camera stays behind. WASD walks, the left and right arrows turn', in: 'polygon', code: `// Third person: the camera stays behind. WASD walks, the left and right arrows turn, space jumps.
${BODY}
prop turn = 150
prop distance = 7
prop height = 3

var fall = 0

on update {
  if key("left")  { self.yaw -= turn * dt }
  if key("right") { self.yaw += turn * dt }

${STEPS}

${walk(X, Z)}

  camera.follow(self, distance, height, 6)   // the last number: how fast it catches up
}
` },
  { group: 'Players', name: 'ThirdPersonOrbit', label: 'Third person, camera that orbits', about: 'The arrows or a drag of the mouse move the camera around. WASD walks where it looks', in: 'polygon', code: `// Third person with a camera that goes around the player: the arrows, or a drag of the mouse.
// WASD walks towards where the camera looks, and the player turns that way by itself. Space jumps.
${BODY}
prop distance = 8
prop orbit = 130

var fall = 0
var angle = 0      // where the camera looks
var tilt = 20      // how high it is
var lastX = 0
var lastY = 0

on start { angle = self.yaw }

on update {
  if key("left")  { angle -= orbit * dt }
  if key("right") { angle += orbit * dt }
  if key("up")    { tilt += orbit * 0.5 * dt }
  if key("down")  { tilt -= orbit * 0.5 * dt }
  if mouse.down {
    angle += (mouse.x - lastX) * 0.6
    tilt -= (mouse.y - lastY) * 0.4
  }
  lastX = mouse.x
  lastY = mouse.y
  tilt = clamp(tilt, 5, 70)

${STEPS}
  const goX = sin(angle) * ahead + cos(angle) * side
  const goZ = cos(angle) * ahead - sin(angle) * side
${FACE}

${walk('goX', 'goZ')}

  const back = cos(tilt) * distance
  camera.pos = (self.x - sin(angle) * back, self.y + 1 + sin(tilt) * distance, self.z - cos(angle) * back)
  camera.yaw = angle
  camera.pitch = -tilt
}
` },
  { group: 'Players', name: 'TopDown', label: 'Seen from above', about: 'WASD or the arrows walk, the camera looks down', in: 'polygon', code: `// Seen from above: WASD or the arrows walk, and the player turns where it goes. Space jumps.
${BODY}
prop height = 12
prop behind = 6

var fall = 0

on update {
  var goX = 0
  var goZ = 0
  if key("w") or key("up")    { goZ += speed }
  if key("s") or key("down")  { goZ -= speed }
  if key("d") or key("right") { goX += speed }
  if key("a") or key("left")  { goX -= speed }
  if goX != 0 and goZ != 0 {
    goX *= 0.7
    goZ *= 0.7
  }
${FACE}

${walk('goX', 'goZ')}

  camera.pos = self.pos + (0, height, -behind)
  camera.yaw = 0
  camera.pitch = -atan2(height, behind)
}
` },
  { group: 'Players', name: 'SideScroller', label: 'Platform game from the side', about: 'A and D or the arrows walk along one line, space jumps', in: 'polygon', code: `// A platform game seen from the side: A and D or the arrows, space or W jumps. It only moves along x.
prop speed = 6
prop jump = 11
prop gravity = 28
prop distance = 12
prop lowest = -10   // under this it goes back to where it began

const home = self.pos
var fall = 0

on update {
  var goX = 0
  if key("d") or key("right") { goX += speed }
  if key("a") or key("left")  { goX -= speed }
  if goX != 0 { self.yaw = goX > 0 ? 90 : -90 }

  if self.grounded { fall = -1 } else { fall -= gravity * dt }
  if self.grounded and (key("space") or key("w") or key("up")) { fall = jump }
  if self.slide(goX * dt, fall * dt, 0) and fall > 0 and not self.grounded { fall = min(fall, 2) }   // a ceiling
  if self.y < lowest {
    self.pos = home
    fall = 0
  }

  const near = clamp(6 * dt, 0, 1)
  camera.pos = (lerp(camera.x, self.x, near), lerp(camera.y, self.y + 2, near), self.z - distance)
  camera.yaw = 0
  camera.pitch = -6
}
` },
  { group: 'Players', name: 'Car', label: 'Car', about: 'W and S drive, A and D steer, space brakes', in: 'polygon', code: `// A car: W and S or the arrows drive, A and D steer, space brakes. It is longer along z.
prop power = 9
prop fastest = 14
prop steer = 110
prop gravity = 26

var going = 0
var fall = 0

on update {
  if key("w") or key("up")   { going += power * dt }
  if key("s") or key("down") { going -= power * dt }
  going -= going * (key("space") ? 4 : 0.5) * dt
  going = clamp(going, -fastest / 3, fastest)

  const grip = clamp(going / 4, -1, 1)   // a car that stands still does not turn
  if key("a") or key("left")  { self.yaw -= steer * grip * dt }
  if key("d") or key("right") { self.yaw += steer * grip * dt }

  if self.grounded { fall = -1 } else { fall -= gravity * dt }
  const x = self.x
  const z = self.z
  self.slide(sin(self.yaw) * going * dt, fall * dt, cos(self.yaw) * going * dt)
  // against a wall it loses its speed
  const made = sqrt((self.x - x) * (self.x - x) + (self.z - z) * (self.z - z))
  if made < abs(going) * dt * 0.5 { going *= 0.5 }

  camera.follow(self, 9, 3.5, 5)
}
` },
  { group: 'Players', name: 'RoomPlayer', label: 'First person', about: 'WASD walks, the left and right arrows turn, E presses buttons', in: 'sector', code: `// First person: WASD walks, the left and right arrows turn, E presses buttons.
prop speed = 4.5
prop turn = 130
prop eyes = 1.5
prop gravity = 14

var fall = 0

on update {
  if key("left")  { self.yaw -= turn * dt }
  if key("right") { self.yaw += turn * dt }

${STEPS}

  fall -= gravity * dt
  self.slide(${X} * dt, fall * dt, ${Z} * dt)
  if self.grounded { fall = 0 }
  if pressed("e") { self.use() }

  camera.pos = (self.x, self.y + eyes, self.z)
  camera.yaw = self.yaw
}
` },
  { group: 'Players', name: 'RoomPlayerMouse', label: 'First person with the mouse', about: 'The view turns towards the pointer, WASD walks, E presses buttons', in: 'sector', code: `// First person with the mouse: the view turns while the pointer is away from the middle. WASD walks, E presses buttons.
prop speed = 4.5
prop turn = 200   // how fast it turns with the pointer at the side of the screen
prop still = 30   // around the middle nothing turns
prop eyes = 1.5
prop gravity = 14

var fall = 0

on update {
  const away = clamp(mouse.x, -240, 240)
  if abs(away) > still { self.yaw += (away - sign(away) * still) / (240 - still) * turn * dt }

${STEPS}

  fall -= gravity * dt
  self.slide(${X} * dt, fall * dt, ${Z} * dt)
  if self.grounded { fall = 0 }
  if pressed("e") { self.use() }

  camera.pos = (self.x, self.y + eyes, self.z)
  camera.yaw = self.yaw
}
` },
  { group: 'Camera', name: 'CameraAround', label: 'Camera that goes around this', about: 'It circles the object by itself: for menus and endings', in: 'polygon', code: `// The camera goes around this object by itself: for menus, endings and showing something.
prop distance = 10
prop height = 4
prop speed = 25   // degrees in a second; below zero it goes the other way

var angle = 0

on update {
  angle += speed * dt
  camera.pos = self.pos + (sin(angle) * distance, height, cos(angle) * distance)
  camera.lookAt(self.pos)
}
` },
  { group: 'Camera', name: 'FreeCamera', label: 'Free camera', about: 'It flies through everything: WASD, Q and E, the arrows look around', in: 'polygon', code: `// A camera that flies through everything: WASD moves, E and Q go up and down, the arrows look around.
// Put it on any object, such as an empty one.
prop speed = 10
prop turn = 100

on update {
  if key("left")  { camera.yaw -= turn * dt }
  if key("right") { camera.yaw += turn * dt }
  if key("up")    { camera.pitch = min(85, camera.pitch + turn * dt) }
  if key("down")  { camera.pitch = max(-85, camera.pitch - turn * dt) }

  var ahead = 0
  var side = 0
  if key("w") { ahead += speed * dt }
  if key("s") { ahead -= speed * dt }
  if key("d") { side += speed * dt }
  if key("a") { side -= speed * dt }
  camera.x += sin(camera.yaw) * ahead + cos(camera.yaw) * side
  camera.z += cos(camera.yaw) * ahead - sin(camera.yaw) * side
  if key("e") { camera.y += speed * dt }
  if key("q") { camera.y -= speed * dt }
}
` },
  { group: 'Movement', name: 'Orbit', label: 'Orbit around a place', about: 'It goes in a circle around where it was put', code: `// Goes in a circle around the place where it was put. To go around another object, write its position
// in the place of home: $Sun.pos
prop radius = 3
prop speed = 60   // degrees in a second
prop start = 0    // another angle for each one, and they do not go together

const home = self.pos
var angle = 0

on start { angle = start }

on update {
  angle += speed * dt
  self.pos = home + (sin(angle) * radius, 0, cos(angle) * radius)
}
` },
  { group: 'Movement', name: 'BackAndForth', label: 'Back and forth', about: 'A platform or a danger that moves between two places', code: `// Moves from where it was put to another place and back, slower near the ends.
prop moveX = 4
prop moveY = 0
prop moveZ = 0
prop seconds = 4   // to go and come back

const home = self.pos

on update {
  const k = 0.5 - cos(time * 360 / seconds) / 2
  self.pos = home + (moveX, moveY, moveZ) * k
}
` },
  { group: 'Movement', name: 'SpinAndFloat', label: 'Turn and float', about: 'For things to pick up', code: `// Turns and goes slowly up and down.
prop spin = 120
prop high = 0.2
prop speed = 160

const base = self.y

on update {
  self.yaw += spin * dt
  self.y = base + high + sin(time * speed) * high
}
` },
  { group: 'Things', name: 'PickUp', label: 'Something to pick up', about: 'The player takes it by touching it: game.score goes up', code: `// The player takes it by touching it. The object that is the player has "Player" as its name or tag.
prop points = 1

on touch "Player" {
  game.score += points
  self.hide()
}
` },
  { group: 'Things', name: 'Chase', label: 'Enemy that chases', about: 'When the player is near it runs after it, around the walls, then goes home', code: `// Runs after the player when it is near, around walls and up ramps, then goes back to where it was.
// When it gets there the player loses a bit of game.health.
prop speed = 3
prop sight = 8
prop damage = 10

const home = self.pos
var rest = 0

on update {
  rest -= dt
  var busy = false
  for p in all("Player") {
    if self.distanceTo(p) < sight {
      busy = true
      if self.walkTo(p, speed, 1.2) and rest <= 0 {
        rest = 1
        game.health -= damage
      }
    }
  }
  if not busy { self.walkTo(home, speed, 0.5) }
}
` },
  { group: 'Things', name: 'SlidingDoor', label: 'Door that opens', about: 'It goes up when the player is near, and comes down after', in: 'polygon', code: `// Goes up when the player is near, and comes down after. Tick Solid in its Details, so that it stops who walks.
prop near = 3
prop high = 3
prop speed = 4

const shut = self.y

on update {
  var open = false
  for p in all("Player") {
    if abs(p.x - self.x) < near and abs(p.z - self.z) < near { open = true }
  }
  if open { self.y = min(shut + high, self.y + speed * dt) }
  else { self.y = max(shut, self.y - speed * dt) }
}
` },
  { group: 'Things', name: 'BackToStart', label: 'Goes back when it falls', about: 'Under a height it returns to where it began', in: 'polygon', code: `// For the player, or a ball: when it falls out of the world it goes back to where it began.
prop lowest = -10

const home = self.pos

on update {
  if self.y < lowest { self.pos = home }
}
` },
  { group: 'Score and health', name: 'ScoreAndTime', label: 'Score and time', about: 'Writes game.score and the seconds on the screen', code: `// Writes the points and the time on the screen. Put it on one object only.
// The points are game.score: any script can change them.
on start { game.score = 0 }

on gui {
  text("SCORE {game.score}", -228, 158, 13, #ffffff)
  text("TIME {floor(time)}", 130, 158, 13, #ffffff)
}
` },
  { group: 'Score and health', name: 'HealthBar', label: 'Health bar', about: 'Shows game.health and starts again when it is over', code: `// Shows game.health, and at 0 the game starts again. Put it on one object only.
// Any script can hurt the player: game.health -= 10
prop full = 100

var over = false

on start { game.health = full }

on update {
  game.health = clamp(game.health, 0, full)
  if game.health <= 0 and not over {
    over = true
    after 2 seconds { restart() }
  }
}

on gui {
  bar(-228, -166, 120, 12, game.health / full, #e0503c)
  if over { text("GAME OVER", -110, 0, 28, #ff6050) }
}
` }
];
export const samplesFor = type => SAMPLES.filter(s => !s.in || s.in === type);
