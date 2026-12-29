# Making a game, from nothing

What an assistant, or a person, needs to know before the first line. The game at the end is complete and tried: each block is a call of the [MCP server](mcp.md), and the same things can be made by hand in the editor.

## How a game is made
- A **project** has **objects**, **scripts** that are put on them, **screens** (menus, points) and **settings**. There is no main program: every script runs for the object it is on, and `self` is that object.
- **Static** objects never move. Their light and order are worked out at export, so they are cheap: ground, walls, trees. **Movable** ones are moved by scripts and cost more. An object that a script moves is made movable by itself.
- `solid: true` stops things that move with `self.slide()`. An object without it is walked through, which is right for coins and triggers.
- **Tags** group objects: `tag: "Coin"`, then `on touch "Coin"`, `all("Coin")`, `count("Coin")`.
- `prop` is a number that each object can have different, `var` belongs to one object, and `game.anything` is shared by all scripts and by the screens.
- **Positions are the centre** of an object, not its feet. A cube of size 1 on a ground whose top is at 0 has y 0.5. A character is 1.8 high: y is the ground + 0.9. What is attached to something is still given in the coordinates of the world.
- x is right, y up, z forward. `yaw` 0 looks along z, 90 along x. A `wedge` (ramp) rises towards z: turn it with `ry`.
- Floors have `layer: 0`: they are painted first, under everything else. Put the top of one a little above the other, 0.05 or more, never at the same height.

## The language in one page
```
prop speed = 5              // one value for each object, changed with props
var hits = 0                // only of this object
const home = self.pos       // where it was at the start

on start { game.lives = 3 }             // once, at the start of the level
on update {                             // every frame; dt: seconds since the last one
  if key("right") { self.yaw += 150 * dt }
  if pressed("space") { log("once for each press, x is {self.x}") }
  for c in all("Coin") { c.yaw += 90 * dt }
}
on touch "Coin" { other.destroy() game.coins += 1 }   // when it starts to touch one; other is that one
on message "open" { self.hide() }       // some script did: send "open"
every 2 seconds { hits = 0 }
fn hurt(n) { game.lives -= n }          // called with hurt(1)
```
- Values: numbers, `"text with {values}"`, `true`, `#ff8800`, vectors `(1, 2, 3)`, lists `[1, 2]`. `$Player` and `$"Red door"` are objects by name.
- `and`, `or`, `not`, `a ? b : c`, `else if`, `while`, `repeat 5 { }`, `for i in 0..10 { }`, `match`, `return`. No `;`. Angles are in degrees, also for `sin` and `cos`.
- Always multiply by `dt` what goes on in time: `self.x += 3 * dt` is 3 units a second.
- A variable keeps its type: one that begins as a number stays a number.

Everything there is: guide `api`. How it all works: guide `aterascript`.

## Moving and jumping
`self.slide(dx, dy, dz)` moves and stops against what is solid. With some fall in every frame `self.grounded` is true on the ground. A character from the server comes with this script, `Character.as`: read it with `read_project`, and write your own in its place.

With jump `j` and gravity `g` the highest point is `j * j / (2 * g)` and the time in the air `2 * j / g`. With 10 and 26: 1.9 high and 0.77 seconds, so 3.8 far at speed 5. Leave some room: steps of 1.4 and gaps of 2.5 are comfortable. Up to 0.3 is climbed without jumping, and ramps up to 50°.

## Menus, losing and beginning again
- A screen with `show: "start"` is there when the game begins, `"level"` when any level begins (points and lives), `"script"` when `showScreen("Lose")` is called. `pause: true` stops the game while it is on, `alone: true` hides the other screens and the texts.
- `key: "p"` shows **and** hides it with that key.
- What a button does is in `actions`. `{ "do": "screen", "screen": "Menu", "on": false }` closes a menu. `{ "do": "restart" }` begins **the level** again: objects go back, `on start` runs, the screens that paused the game close, and the start screen does not come back. `game.` values stay as they are, so set them in `on start`. To begin the whole game again, start screen included: `{ "do": "code", "code": "restart()" }`.
- A text on a screen can have values in it: `"COINS {game.coins}"`.

## If it is slow
Scratch has 33 ms for a frame, on every computer. `play_game` with `"cost": true` says which objects take the time. Then, more or less in this order: fewer and simpler things in view; static instead of movable; no texture on what fills the picture, because textures are the most expensive thing to paint; lower `bake.faces` (into how many faces shadows cut the ground: try 20); `bake: false` on what has many shadows on it; no movable lamps, or with a small range. *Keep 30 FPS* is on already, and simplifies far things by itself.

## Trying it
`look_at_scene` is the quickest way to see if things are in the right place, and with `"map": true` it draws the level from above with the names on it. In `play_game` the steps go one after the other, and the game begins again at every call:
- `{ "keys": ["up", "space"], "seconds": 1 }` holds keys.
- `{ "go": [4, -2] }` walks the object called Player to x 4, z -2 with the arrow keys, for games where left and right turn and up walks. Add `"keys": ["space"]` to jump on the way. It does not go around things: use more points.
- `{ "face": "Ghost" }` turns towards an object, or a point, to shoot or to press a button. `go` takes a name too.
- `{ "click": "Menu/Play" }` clicks a button of a screen.
- `{ "set": { "game.lives": 1, "Player.x": 3 } }` puts the game in the state you want to try, so there is no need to play up to there.
- `log("…")` in a script, and the values of `game.` at the end, say what happened. Pictures say if it looks right.

## A whole game
Gems to collect on an island, one up on crates, a crab that chases, water, lives, and screens for the start, the win and the loss.

```json
{ "tool": "create_project", "arguments": { "template": "blank", "name": "Three gems" } }
```
```json
{ "tool": "remove_items", "arguments": { "kind": "object", "match": ["*"] } }
```
```json
{ "tool": "change_settings", "arguments": { "settings": { "sky": { "top": "#3b7dd8", "horizon": "#ffe0b0" }, "sun": { "yaw": 210, "pitch": 45 }, "bake": { "faces": 25 }, "camera": { "x": 0, "y": 4, "z": -14, "pitch": -12 } } } }
```
```json
{ "tool": "add_items", "arguments": { "kind": "object", "items": [
  { "name": "Sea", "size": [140, 1, 140], "pos": [0, -1.5, 0], "color": "#2a78b8", "layer": 0 },
  { "name": "Island", "size": [22, 2, 22], "pos": [0, -1, 0], "color": "#6fae4a", "layer": 0, "solid": true },
  { "name": "Low crate", "size": [2, 1.2, 2], "pos": [6, 0.6, 3], "color": "#b07a3e", "solid": true },
  { "name": "High crate", "size": [2, 2.4, 2], "pos": [6, 1.2, 5.4], "color": "#9a6832", "solid": true },
  { "name": "Trunk", "mesh": "cylinder", "size": [0.5, 2, 0.5], "pos": [-6, 1, 6], "color": "#7a5230", "solid": true },
  { "name": "Leaves", "mesh": "cone", "size": [3, 3.4, 3], "pos": [-6, 3.4, 6], "color": "#3f8a3c" },
  { "character": { "name": "Player", "pos": [0, 0.9, -7], "shirt": "#e0483c" } },
  { "name": "Crab", "mesh": "lowsphere", "size": [1.1, 0.6, 0.9], "pos": [-5, 0.3, 2], "color": "#d8432e", "tag": "Crab", "mobility": "movable" }
] } }
```
```json
{ "tool": "add_items", "arguments": { "kind": "sound", "items": [
  { "name": "gem", "notes": [["E5", 0.07], ["B5", 0.16]] }, { "name": "ouch", "wave": "saw", "notes": [["A3", 0.3]], "slide": -12 }
] } }
```
```json
{ "tool": "write_script", "arguments": { "name": "Hero.as", "source": "prop speed = 5\nprop jump = 10\nprop gravity = 26\nconst home = self.pos\nvar fall = 0\nvar safe = 0            // seconds in which nothing hurts\n\non start {\n  game.gems = 0\n  game.lives = 3\n}\n\nfn hurt() {\n  game.lives -= 1\n  safe = 2\n  play(\"ouch\")\n  if game.lives < 1 { showScreen(\"Lose\") }\n}\n\non update {\n  if key(\"left\") or key(\"a\") { self.yaw -= 150 * dt }\n  if key(\"right\") or key(\"d\") { self.yaw += 150 * dt }\n  var walk = 0\n  if key(\"up\") or key(\"w\") { walk = speed }\n  if key(\"down\") or key(\"s\") { walk = -speed / 2 }\n\n  if self.grounded { fall = -1 } else { fall -= gravity * dt }\n  if self.grounded and key(\"space\") { fall = jump }\n  self.slide(sin(self.yaw) * walk * dt, fall * dt, cos(self.yaw) * walk * dt)\n\n  if fall > 1 or fall < -4 { self.animate(\"Jump\") }\n  else if walk != 0 { self.animate(\"Walk\", 1.2) }\n  else { self.animate(\"Idle\") }\n\n  if self.y < -3 {       // in the water\n    self.pos = home\n    self.yaw = 0\n    fall = 0\n    hurt()\n  }\n  if safe > 0 {\n    safe -= dt\n    self.visible = safe <= 0 or sin(time * 1500) > 0\n  } else {\n    for c in all(\"Crab\") { if safe <= 0 and self.touches(c) { hurt() } }\n  }\n  camera.follow(self, 7, 3, 6)\n}\n\non touch \"Gem\" {\n  other.destroy()\n  game.gems += 1\n  play(\"gem\")\n  if game.gems == 3 { showScreen(\"Win\") }\n}\n" } }
```
```json
{ "tool": "update_items", "arguments": { "kind": "object", "match": ["Player"], "set": { "scripts": ["Hero.as"] } } }
```
```json
{ "tool": "write_script", "arguments": { "name": "Crab.as", "source": "prop speed = 2.2\nconst home = self.pos\non update {\n  if self.distanceTo($Player) < 6 and $Player.y < 2 { self.walkTo($Player, speed, 0.3) }\n  else { self.walkTo(home, speed, 0.4) }\n}\n", "attach": ["Crab"] } }
```
```json
{ "tool": "write_script", "arguments": { "name": "Gem.as", "source": "on update { self.yaw += 120 * dt }\n" } }
```
```json
{ "tool": "add_items", "arguments": { "kind": "object", "items": [
  { "name": "Gem 1", "mesh": "lowsphere", "size": [0.6, 0.9, 0.6], "pos": [4, 0.8, -4], "color": "#40e0ff", "glow": true, "tag": "Gem", "scripts": ["Gem.as"] },
  { "name": "Gem 2", "mesh": "lowsphere", "size": [0.6, 0.9, 0.6], "pos": [-7, 0.8, -3], "color": "#40e0ff", "glow": true, "tag": "Gem", "scripts": ["Gem.as"] },
  { "name": "Gem 3", "mesh": "lowsphere", "size": [0.6, 0.9, 0.6], "pos": [6, 3.2, 5.4], "color": "#40e0ff", "glow": true, "tag": "Gem", "scripts": ["Gem.as"] }
] } }
```
```json
{ "tool": "add_items", "arguments": { "kind": "screen", "items": [
  { "name": "Menu", "show": "start", "pause": true, "alone": true, "items": [
    { "type": "box", "w": 340, "h": 220 }, { "type": "text", "y": 60, "w": 320, "text": "Three gems", "size": 32 },
    { "type": "text", "y": 15, "w": 320, "text": "Arrows: walk and turn   Space: jump", "size": 14 },
    { "type": "button", "name": "Play", "y": -50, "text": "Play", "actions": [{ "do": "screen", "screen": "Menu", "on": false }] } ] },
  { "name": "Points", "show": "level", "items": [
    { "type": "text", "x": -160, "y": 160, "w": 150, "h": 26, "align": "left", "text": "GEMS {game.gems}/3", "size": 18 },
    { "type": "text", "x": 160, "y": 160, "w": 150, "h": 26, "align": "right", "text": "LIVES {game.lives}", "size": 18 } ] },
  { "name": "Win", "pause": true, "items": [
    { "type": "box", "w": 300, "h": 160 }, { "type": "text", "y": 35, "text": "You found them all!", "size": 24 },
    { "type": "button", "name": "Again", "y": -35, "text": "Play again", "actions": [{ "do": "restart" }] } ] },
  { "name": "Lose", "pause": true, "items": [
    { "type": "box", "w": 300, "h": 160 }, { "type": "text", "y": 35, "text": "The crab wins", "size": 24 },
    { "type": "button", "name": "Again", "y": -35, "text": "Try again", "actions": [{ "do": "restart" }] } ] }
] } }
```
```json
{ "tool": "check_project", "arguments": {} }
```
```json
{ "tool": "play_game", "arguments": { "steps": [
  { "click": "Menu/Play" }, { "go": [4, -4] }, { "go": [6, 0.5] }, { "go": [6, 3], "keys": ["space"], "seconds": 3 }, { "seconds": 0.6 }, { "go": [6, 5.4], "keys": ["space"], "seconds": 3, "picture": true }, { "seconds": 0.6 },
  { "set": { "Player.x": -7, "Player.z": -5, "Player.y": 1, "Player.yaw": 0 } }, { "go": [-7, -3], "seconds": 3 }, { "seconds": 0.3, "picture": true }
] } }
```
```json
{ "tool": "play_game", "arguments": { "steps": [ { "click": "Menu/Play" }, { "set": { "game.lives": 1, "Player.z": -16 } }, { "seconds": 1.5, "picture": true }, { "click": "Lose/Again" }, { "seconds": 0.5, "picture": true } ] } }
```
```json
{ "tool": "export_game", "arguments": {} }
```

## Sector 3D: what is different
A game in first person made of rooms, like Doom. The language, the screens and the tools are the same. The rest is not:
- There are no meshes. The world is **rooms**, seen from above as rectangles or polygons, each with its floor and ceiling. Everything else is a flat **picture** that always faces the camera.
- **y is where the feet are**, not the centre: a thing on a floor at 0 has y 0. `size` is `[width, height]`.
- Rooms that share a piece of a wall are open to each other there. To have a passage and not a whole open side, put a thin room between two rooms that do not touch.
- A **door** is a thin room with `ceiling` equal to `floor`. A script raises the ceiling, a little in each frame.
- A room inside another one is a platform, a step, a pit or a pillar (floor equal to ceiling), and the last one in the list wins. Steps up to 0.5 are climbed; nobody jumps in the script of the empty project, but it can be added as above.
- `sector-blank` already has a Room and a Player with a script that walks (W A S D), turns (arrows), presses buttons (E) and moves the camera. Keep it, and add your script beside it: an object can have more than one. A script that is put on an object does not take away the ones that are there.
- A **button** (`picture: "button"`) hangs on a wall and looks where its `ry` points, into the room: 180 on the wall with the highest z, 0 on the one with the lowest, 90 on the one with the lowest x, 270 on the highest. The player is in front of it, looks at it and calls `self.use()`; `on press { }` runs in the script of the button.
- When a level begins again, floors, ceilings, doors and buttons go back too.
- Enemies, shots, locked doors, a lift and portals are all in the example `vault`: make one beside your game and read its scripts with `read_project`.
- Light is a number for each room, `light: 0.2` to `1`, and `glow: true` for things that shine in the dark.

A small one: take the key, the door opens, get to the gem behind the ghost.

```json sector
{ "tool": "create_project", "arguments": { "template": "sector-blank", "name": "The key" } }
```
```json sector
{ "tool": "add_items", "arguments": { "kind": "room", "items": [
  { "name": "Door", "rect": [-1, 5, 2, 0.4], "ceiling": 0, "wall": "door", "wallColor": "#8a6a3a" },
  { "name": "Cellar", "rect": [-6, 5.4, 12, 10], "floor": -0.4, "ceiling": 3.4, "wall": "stone", "light": 0.45 },
  { "name": "Pillar", "rect": [-1, 9, 2, 1], "floor": 3.4, "ceiling": 3.4, "wall": "stone", "light": 0.45 }
] } }
```
```json sector
{ "tool": "add_items", "arguments": { "kind": "object", "items": [
  { "name": "Key", "picture": "key", "pos": [3.5, 0, 2], "tag": "Key" },
  { "name": "Gem", "picture": "gem", "pos": [0, -0.4, 13.5], "tag": "Gem", "glow": true },
  { "name": "Ghost", "picture": "ghost", "pos": [4.5, -0.4, 13.5], "glow": true },
  { "name": "Torch", "picture": "torch", "pos": [-5.6, -0.4, 10], "glow": true }
] } }
```
```json sector
{ "tool": "write_script", "arguments": { "name": "Quest.as", "attach": ["Player"], "source": "on start {\n  game.key = 0\n  game.lives = 1\n}\non update {\n  if game.key == 1 { room(\"Door\").ceiling = min(2.4, room(\"Door\").ceiling + 2 * dt) }\n}\non touch \"Key\" {\n  other.destroy()\n  game.key = 1\n}\non touch \"Gem\" {\n  other.destroy()\n  showScreen(\"Won\")\n}\non touch $Ghost {\n  game.lives = 0\n  showScreen(\"Lost\")\n}\n" } }
```
```json sector
{ "tool": "write_script", "arguments": { "name": "Ghost.as", "attach": ["Ghost"], "source": "prop speed = 1.6\non update {\n  if self.sees($Player) { self.walkTo($Player, speed, 0.3) }\n}\n" } }
```
```json sector
{ "tool": "add_items", "arguments": { "kind": "screen", "items": [
  { "name": "Won", "pause": true, "items": [{ "type": "box", "w": 280, "h": 150 }, { "type": "text", "y": 30, "text": "The gem is yours" }, { "type": "button", "name": "Again", "y": -35, "text": "Again", "actions": [{ "do": "restart" }] }] },
  { "name": "Lost", "pause": true, "items": [{ "type": "box", "w": 280, "h": 150 }, { "type": "text", "y": 30, "text": "Boo!" }, { "type": "button", "name": "Retry", "y": -35, "text": "Again", "actions": [{ "do": "restart" }] }] }
] } }
```
```json sector
{ "tool": "play_game", "arguments": { "steps": [ { "seconds": 0.3, "picture": true }, { "go": [3.5, 2] }, { "go": [0, 3.5] }, { "seconds": 1, "picture": true }, { "go": [0, 7] }, { "go": [-2.5, 9.5] }, { "go": [-1.5, 12] }, { "go": [0, 13.5], "seconds": 3, "picture": true } ] } }
```
