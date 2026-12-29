# AteraScript

Scripts are `.as` files attached to objects. Inside a script, `self` is the object it is attached to.
Every script is compiled to Scratch blocks, one specialised copy per object, so `self.x` costs one list lookup.

```
prop speed = 7          // editable per object in the Details panel
var fall = 0            // private to this object
const home = self.pos

on start { game.lives = 3 }

on update {             // every frame; dt = seconds since the last one
  if key("w") { self.forward(speed * dt) }
  if self.y < -10 { self.pos = home }
}

on touch "Coin" {       // a tag, or an object: on touch $Door
  other.hide()
  game.score += 1       // game.* is shared by every script
  send "coin"
}

on message "coin" { log("score: {game.score}") }

on gui { text("SCORE {game.score}", -228, 158, 13, #ffffff) }
```

## Values
Numbers, `"text with {expressions}"`, `true`/`false`, `#ff8800` colors, `(x, y, z)` vectors.
`$Player` or `$"Block A"` refers to an object of the scene. Vectors work with `.pos`, `.rot`, `.size` and `camera.pos`: `self.pos += (0, 1, 0) * dt`.

## Control flow
`if / else`, `while`, `repeat 5 { }`, `for i in 0..10 { }` (0 to 9), `for i in 1..=10 { }`, `for c in all("Coin") { }`, `break`, `continue`, `return`, `and`, `or`, `not`, `a ? b : c`.

`x++` and `x--` add or take 1, and so do `++x` and `--x`. Alone they are the same. Inside something else, `++x` changes it first and gives the new value, `x++` gives the value it had before: with `x = 5`, `log(++x)` writes 6 and `log(x++)` writes 5. They work on variables, items of a list and properties: `game.score++`, `bag[i]--`, `self.y++`.

`match` chooses among several cases, and runs only the first that fits:

```
match game.level {
  1 { spawn("Bat") }
  2, 3 { spawn("Wolf") }       // one of these
  4..10 { spawn("Dragon") }    // from 4 to 9; 4..=10 has 10 too
  else { log("The end") }
}
```

The values can be numbers, texts or any expression. A `break` in a case leaves the loop around the `match`.

## Functions
```
fn double(n) { return n * 2 }
fn between(a, b, t = 0.5) { return a + (b - a) * t }

on update { self.pos = between($A.pos, $B.pos) }
```
Parameters and results can be numbers, texts, objects or vectors. There is nothing to write for vectors: it is known from how the function is used. For this, the same parameter has to be a vector in every call, or in none, and so does what `return` gives.

A comment `/** … */` right before a function, or a variable, is its documentation. The editor shows it when the mouse is over the name, here and in the other scripts:

```
/**
 * Takes some health away.
 * @param {number} much how much, from 0 to 10
 * @returns {bool} is it over?
 * @example if hurt(3) { restart() }
 */
fn hurt(much) { hp -= much  return hp <= 0 }
```

## Types
A variable keeps the type of its first value: after `var speed = 3`, `speed = "fast"` is an error, underlined in the editor, and the game is not exported until it is right. The same goes for props, for `game.` variables in all the scripts, for the arguments of functions (`clamp("a", 0, 1)`), for properties (`self.x = "a"`) and for maths with a text.

Types can also be written, after the name. They are optional:

```
var name: text = "Bob"
fn heal(much: number, who: object): number { return much * 2 }
```

They are `number` (or `int`, `float`), `text` (or `string`), `bool`, `color`, `vector`, `object`, `list` and `any`. The ones in a `/** … */` comment count too. Some things to know:
- Only what is certain is an error. Where the type cannot be known, such as the items of a list or what `ask()` gives, nothing is said.
- `any`, or a variable declared without a value, can hold everything: `var target: any = 0`.
- `true` and `false` can go where a number is, and the other way around, since Scratch counts them as 1 and 0.
- A variable that begins with 0 can hold an object: 0 is how "none" is written.
- To make a text of a number, write `"{score}"`.

## Variables of other objects
What a script declares outside of events with `var`, `prop` or `const` can be read and changed from any other script, as if it was a property of the object:

```
// Enemy.as
prop hp = 3
on update { if hp <= 0 { self.destroy() } }

// Bullet.as
on touch "Enemy" { other.hp -= 1; self.destroy() }

// Anywhere
log($Player.speed)
for e in all("Enemy") { e.hp = 10 }
var b = spawn("Bullet", self.pos); b.power = 5
```

- An object without that variable gives 0, when only the game knows which object it is. With `$Name` it is an error, that you see while you write.
- Lists work with an object that is written directly: `$Player.bag.push(3)`, `$Player.bag[0]`. A vector is read one component at a time: `$Player.home.x`.
- An object can have such values without any script: *Details > Properties > Add property*, with a number, a text, yes or no, or a color. They work in the same way, `self.hp` in its own scripts and `$Enemy.hp` in the others, and each object has its own value.
- If the engine has a property with the same name, like `scale`, that is what you get.
- `$Player.speed` is as fast as a variable of the script itself. `other.hp` is kept in a list, which costs about the same as `other.x`: changing it 1200 times in a frame took 2.5 ms, and 1.8 ms for a variable of the script itself.

## Messages
`send "open"` runs every `on message "open"` at once. Values can follow, and are given names by who listens:

```
send "hit", 5, self

on message "hit" (damage, who) { health -= damage; self.lookAt(who.pos) }
```
Who listens can use fewer of them, or none. A value that was not sent is 0. A vector counts as three values: `send "at", self.pos` and `on message "at" (x, y, z)`.

## Time and states
```
on touch "Player" {
  self.color = #ff3333
  wait 0.2
  self.color = #ffffff
  repeat 3 { self.y++; wait 0.5 }
}
```
`wait 0.2` stops there and goes on after that time, while the rest of the game continues. Its variables, and `other`, are still there. It can be inside `if`, `match` and loops. `wait 0` is until the next frame.

- `on update` and `every` do not begin again while they are waiting. The other events do, from the start, and what was left of the time before is lost.
- In a state, what was waiting stops when the state changes.
- While it waits it costs next to nothing: 60 objects that wait, 0.4 ms of the 33 of a frame.
- It cannot be used in `fn`, `on gui` and `on leave`.
- `after 0.5 { }` does not stop: it does that later, and what follows it goes on at once. In a loop each one counts; if the same event happens again its time begins again.

```
every 2 { game.wave += 1 }

on key "space" { after 0.5 { self.show() } }

state Idle  { on update { if self.distanceTo($Player) < 6 { become Chase } } }
state Chase {
  on enter  { self.color = #ff3333 }
  on update {
    self.lookAt($Player.pos)
    self.forward(3 * dt)
  }
}
```

## Before the game: on export
`on export` runs once, inside the engine, while the project is exported. The game only gets the result, so it can be slow and it still costs nothing in the game, not even at the start.

```
prop trees = 40
var heights = []

on export {
  for i in 0..trees {                       // a wood, never the same place twice
    var x = random(-30, 30)
    var z = random(-30, 30)
    place("Tree", (x, heightAt(x, z), z), random(0, 360))
  }
  newImage("Map", 120, 90, #203040)         // a picture, from the bottom left corner
  drawMap(0, 0, 80)                         // the level from above, 80 units wide
  drawText("NORTH", 44, 80, 8, #ffffff)
  for i in 0..100 { heights.push(sin(i * 3.6) * 2) }   // a table ready to be read
  log("trees: {count("Tree")}")             // in the Output Log of the editor
}

on gui { image("Map", 130, 95, 100) }
```

| Use | When it runs | For |
|---|---|---|
| `on export` | once, in the engine | what is always the same: maps, pictures, tables, objects placed by a rule |
| `on start` | each time the game starts, behind the loading screen | what depends on the player or has to change each time: a random dungeon, a saved code |
| `on update` | every frame | what moves |

What stays in the game: the values of the `var`s of the script and of `game.*`, the objects as they were left (place, size, color, removed or added with `place`), the start camera, rooms (`room("Hall").floorColor = …`), and the pictures and textures that were made, which can be used by sprites, materials, screens and `image()` like imported ones. They appear in the Content Browser, and are made again at each export.

What there is only here: `place`, `heightAt`, `newImage`, `newTexture`, `drawRect`, `drawCircle`, `drawLine`, `drawText`, `drawImage`, `drawMap`, `pixelAt`, `rgb`, `mix`, `seed`. The API panel has all of them. What there is not: anything that needs the game to be running, like `key()`, `wait`, `spawn()` or messages.

- `random` gives the same numbers at each export, so the level does not change under your hands. `seed(2)` gives others.
- Functions that only `on export` uses are not in the game.
- Limits: 20 seconds, 2000 objects, pictures of 480 pixels. A loop that never ends is stopped, with the line.

## Objects made during the game
```
every 0.25 {
  if key("f") { spawn("Bullet", self.pos, self.yaw) }
}
```
Put one Bullet in the scene, with its own script: `spawn` makes copies of it.

- `spawn("Bullet")` uses the place and rotation it has in the scene; a position and then a direction (yaw) can follow. The name is written directly, or as `$Bullet`.
- It gives the new object: `var b = spawn("Bullet", self.pos)`, then `b.scale = 2`. Its variables start from scratch and its `on start` runs later in the same frame, so what you set here is already there.
- `self.destroy()` or `other.destroy()` takes an object out of the game and stops its scripts. `hide()` only makes it invisible: its scripts go on.
- `count("Bullet")` is how many are in the game and visible. `all("Bullet")`, `on touch "Bullet"` and messages skip those that are not in the game.
- *Copies* (Details > Gameplay, shown for objects that a script spawns) is how many can be in the game together, 10 if not changed and 100 at most. When all are in use `spawn` does nothing and gives 0.
- An object that is spawned is not in the game at the beginning, unless *There at the start* is on. `$Bullet` is always the first copy. Lamps cannot be spawned.

## Sample scripts

**New script** asks what to start from: an empty script, or one that works as it is. Put it on an object, and change its `prop` values in Details. Samples that look for the player need an object with `Player` as its name or tag.

| Sample | Project | What it does |
| --- | --- | --- |
| First person | Polygon 3D | WASD walks, the arrows look around, space jumps |
| First person with the mouse | Polygon 3D | The view turns towards the pointer, WASD walks, space jumps |
| Third person | Polygon 3D | The camera stays behind. WASD walks, the left and right arrows turn |
| Third person, camera that orbits | Polygon 3D | The arrows or a drag of the mouse move the camera around. WASD walks where it looks |
| Seen from above | Polygon 3D | WASD or the arrows walk, the camera looks down |
| Platform game from the side | Polygon 3D | A and D or the arrows walk along one line, space jumps |
| Car | Polygon 3D | W and S drive, A and D steer, space brakes |
| First person | Sector 3D | WASD walks, the left and right arrows turn, E presses buttons |
| First person with the mouse | Sector 3D | The view turns towards the pointer, WASD walks, E presses buttons |
| Camera that goes around this | Polygon 3D | It circles the object by itself: for menus and endings |
| Free camera | Polygon 3D | It flies through everything: WASD, Q and E, the arrows look around |
| Orbit around a place | both | It goes in a circle around where it was put |
| Back and forth | both | A platform or a danger that moves between two places |
| Turn and float | both | For things to pick up |
| Something to pick up | both | The player takes it by touching it: game.score goes up |
| Enemy that chases | both | When the player is near it runs after it, around the walls, then goes home |
| Door that opens | Polygon 3D | It goes up when the player is near, and comes down after |
| Goes back when it falls | Polygon 3D | Under a height it returns to where it began |
| Score and time | both | Writes game.score and the seconds on the screen |
| Health bar | both | Shows game.health and starts again when it is over |

## Working with scripts in the editor
- While a call is being written, a box shows what it takes, with the argument at the cursor marked. Esc closes it.
- **F12** or **Ctrl+click** on a name goes to where it is declared. **Shift+F12** lists every place that uses it, in all the scripts.
- **F2** renames a variable or a function everywhere: in the script, in the others that use it (`other.hp`), in the Details of the objects that set it, and, for `game.` and `cloud.` variables, in the texts and bars of the screens. A variable inside a block is renamed only there. When several scripts have a variable with that name and it is not known which object `other` is, that place is left as it is and the editor says how many there are.
- **Ctrl+Shift+F** searches in all the scripts.

## Looking inside a game that plays
The tab **Variables**, below the viewport, shows the `game.` variables and, for each object with a script, where it is and its variables, with the values they have now. A click on a value changes it in the game that is playing: the project does not change. Some things to know:
- A variable that no script changes is not there: at export it becomes a fixed number.
- Of the copies made by `spawn()`, only the first is shown. Lists and variables inside functions are not shown.

**F6** pauses the game and lets it go on, **F7** plays one frame, as if 1/30 of a second had passed. They are also beside Stop, in the toolbar.

### Where the time goes
The tab **Performance**, beside Variables, says how the time of a frame is spent: by part of the game (scripts, finding what is in view, painting faces, textures, walls…) and by object or room. A click on an object stops the game and shows it in the scene; hold the mouse on it to see what it spends its time on. On the right there is what the numbers say, and what can cost less.
- The bars are in proportion to the 33 ms that a frame has at 30 FPS, or to the whole frame if it takes longer.
- The numbers are of this computer, and of what is in view now. Slower computers take longer.
- It measures only while the tab is open, one frame in three. In a paused game the numbers stay still.
- Things that are far and drawn as one picture are together in *Far objects, together*.

## Drag and drop in the editor
While you drag, a label says what will happen.

- From the **Content Browser**: shapes, meshes, prefabs and things into the scene, or onto an object in the Outliner to attach them; pictures into a Polygon scene, where they become sprites; scripts, sounds and textures onto an object (textures also onto a room), or Details; sounds, videos, pictures, meshes and textures onto the field that uses them; pictures and videos onto a screen of the UI page, pictures onto the sky. The tab of an open script can be dragged onto an object too.
- From the **Outliner**: onto another object to attach it, between two to change the order, onto a zone to put it there, onto empty space to detach it, onto the Content Browser to make a prefab, onto a field that asks for an object (*Object*, *Who*, *Attached to*).
- Onto the **code**: an object writes `$Door`, a sound `play("Bell")`, a video `playVideo("Intro")`, a screen `showScreen("Menu")`.
- The dots on the left of actions, path points and skies change their order. Screens and parts of a screen move in their lists.
- **Files** from your folders are imported and put where you drop them. An `.atera` file is opened.

## Levels
A project can have several levels: the menu with the name of the level, in the toolbar, adds and opens them. Each one has its own objects, map and Level Settings (sky, light, fog, camera). World Settings are the same for all: loading screen, first video, scripts that run in every level, controls for phones, rendering. Scripts, textures, meshes and sounds belong to the project, so all levels can use them.

- `loadLevel("Cave")`, or `loadLevel(2)`, goes there at the end of the frame. `nextLevel()` goes to the next one (after the last, to the first) and `restartLevel()` begins this one again. A screen that had paused the game closes when a level begins. `level` is the number of this level and `levels` how many there are.
- `game.*` is kept from one level to the other: points, lives, keys. Everything else begins again. `restart()` begins the whole game again, from the first level.
- Only the current level is in the lists that the engine works with, so a game with many levels is as fast as one with that level alone. They all count for the 5 MB that Scratch accepts.
- Scripts are checked in every level: `$Door` has to exist wherever the script is used.

## Objects attached to others
An object attached to another goes and turns with it: an arm with a body, a wheel with a car, a sword with a hand. Drag it onto the other in the Outliner, or use *Details > Attached to*.

- Scripts move it from there: `$Arm.localRot.x = 30`, `self.localPos.y += dt`. Its `pos` and `rot` tell where it is in the world.
- `self.part("Arm")` is what is attached to this object, by name. Copies made by `spawn` or Duplicate each find their own.
- `$Sword.attach($Hand)` and `$Sword.detach()` do it during the game. `$Sword.parent` is what it is attached to, 0 if nothing.
- What is attached during the game can still go around by itself: `slide`, `self.x += 1`, turning and jumping work as before, and the movement of the other one is added.
- Any object can be attached to any other: shapes, sprites, lamps, particles, cameras, copies made by `spawn`. One with *Physics* stops falling while it is attached, and falls again from there when it is let go: a crate that is picked up, carried and dropped. What an object carries is not in its way when it walks, also if it is *Solid*.
- Hiding or destroying an object does the same to what is attached to it.

**Moving platforms**: who stands on one is attached to it, and let go when leaving. `self.ground` is the object under the feet after `slide()`, 0 in the air. In the script of the player, after `self.slide(…)`:

```
if self.ground == $Raft {
  if self.parent == 0 { self.attach($Raft) }
} else if self.parent == $Raft { self.detach() }
```

With many platforms, use `self.attach(self.ground)` when `self.ground != self.parent`, and `self.detach()` when `self.ground == 0`. All this is for Polygon 3D.

**Animations** are poses at some times. Select the object, open the *Animation* panel, choose a time, and turn the parts in the viewport. Then:

```
on update {
  if walk != 0 { self.animate("Walk") } else { self.animate("Idle") }
}
```

`animate` can be called in every frame: it begins again only when the animation changes, and goes from one pose to the other in a moment. One that does not loop stays at its last pose; `self.animating("Jump")` tells if it is still playing. All the poses in between are worked out at export.

*Add > Character* makes a person with Idle, Walk, Run and Jump. Each one near the camera takes about 2 to 4 ms of the 33 of a frame on a slow computer, much less when it is far: five or six near ones are fine in a simple scene.

## Saves, records, leaderboard
Scratch forgets the variables of a game when it is closed. There are two ways to keep something.

**A code** that the player writes down and types the next time. It has numbers in it, and three digits that find typing mistakes:

```
on key "p" { game.code = saveCode(level, game.coins) }
on key "l" {
  var c = ask("Your code?")
  if validCode(c) {
    game.coins = readCode(c, 2)
    loadLevel(readCode(c, 1))
  }
}
on gui { text("{game.code}", -230, 150, 12) }
```

**Cloud variables**, which are the same for everybody: `if game.points > cloud.best { cloud.best = game.points }`. And a leaderboard with the best 5 players: `submitScore(game.points)`, then `topName(1)` and `topScore(1)`.

The rules of Scratch: only numbers, 10 names in a project, and only accounts that are no longer "New Scratchers" can share projects that use them. Who plays must have signed in, and Scratch tells them that the project can see their name. If two players write in the same moment, one of the two scores can be lost. Do not trust the scores much: anybody can remix a project and write any number. In the editor of Atera they last until you press Stop.

## Phones and tablets
*World Settings > Phone and tablet* puts a pad and up to four buttons on the screen. They count as keys, so `key("w")`, `key("left arrow")` and `pressed("space")` work without changes. A small icon at the bottom of the game shows and hides them. Scratch follows one finger only: *Pad keeps its direction* lets the player walk and jump together.

## Screens, loading and videos
The *UI* page makes menus, HUDs, message boxes and loading screens out of parts: text, buttons, boxes, images, bars, spinners and films. Each part is a sprite, with an animation when it appears and one while it stays. A part whose text changes in the game uses the letters of the HUD instead. *Drawn by the pen* is there for text, boxes and bars, if you want them under the sprites.

- A screen is shown when the game begins, at the beginning of each level, with a key, by a trigger or a button, or by a script: `showScreen("Menu")`, `hideScreen("Menu")`, `screenShown("Menu")`.
- *Stops the game*: scripts, time and the 3D picture wait. `pauseGame()` and `resumeGame()` do the same without a screen, and `paused` tells if it waits.
- What a button does is a list of actions. In a script, `if clicked("Menu/Play") { … }`.
- `{game.score}` in a text shows a value, and *Value* of a bar is any expression from 0 to 1. In a loading screen, `loading` is the progress: from 0 to 1 in a bar, from 0 to 100 in a text.
- *World Settings > Loading screen* chooses the one shown while a level is loaded, and for how long at least. A level can have its own.
- Videos: import an MP4, a WebM, an animated GIF, or numbered pictures. They become the costumes of a sprite, 10 a second and 200 at most, 320 pixels wide at most. `playVideo("Intro")` stops the game until the end; space or a click skips it. A *Film* part shows one inside a screen.

## Triggers and movements
Details has these sections for an object. Each one becomes a small script at export, so an object without them costs nothing.

- **Trigger**: a box. When somebody with a name or a tag comes in (or presses a key inside) a list of actions runs: start a movement, show a screen, play a video, change the sky, look from another object, load a zone, change level, send a message, wait… Another list runs when they leave.
- **Movement**: along a path whose points are dragged in the view, spinning, going up and down, or following an object, also around what is in the way (*Finds its way*). It starts with the game or when asked: `$Guide.startMotion()`, `$Guide.stopMotion()`. A character walks or runs by itself while it moves, and at the end of a path more actions can run.
- **Changing colors**: from one to the next every so many frames, at once or blended; also for the floor, ceiling or walls of a room. `$Lamp.startColors()`, `$Lamp.stopColors()`. In a script, `self.tint(k, #ff0000, #00ff00)` takes the color number `k`, from 0.
- **Changing textures**: a texture that is a single color going through a list, every so many frames, at once or blended. It is made in the Content Browser (*Changing texture*) or from the list of textures, and goes on any object, wall, floor or ceiling: all the things that have it change together. It can start with the game, or when anything asks: a trigger, a button, the end of a movement or a script, with `startTexture("Colors")`, `stopTexture("Colors")` and `setTexture("Colors", 1)`, that stops on the color number 1, from 0. Static objects stay static. An imported GIF whose frames are all of one color works in the same way.
- **Sound**: a sound that comes from the object, once or again and again. See [Sounds from a place](#sounds-from-a-place).
- `camera.from($Eye, 1)` looks from a camera or any other object, gliding there in a second, until `camera.back()`. See [Cameras and cutscenes](#cameras-and-cutscenes).

## Cameras and cutscenes
A camera is an object. Every level has one, called *Camera*: select it in the Outliner to move and turn it, or drag it onto the player to attach it. Scripts move the camera of the level with `camera.pos`, `camera.follow` and the like, or as any other object: `$Camera.pos`. More cameras: *Add > Camera*.

| Kind | What it does |
|---|---|
| First person | from the eyes of who it follows |
| Third person, over the shoulder | behind, at a distance, height and side of your choice. Walls can stop it |
| From the side, from above | does not turn with who it follows (only Polygon 3D) |
| Stays where it is | a security camera; it can look at somebody, or move with *Movement* or attached to an object |
| Cutscene | a list of shots: place, direction, field of view, how long to get there, how long to stay, or a cut |

The one *at the start of the level* is in use first. The others take over with the action *Change camera* of a trigger, or in a script:

```
on touch "Door" { camera.from($Hall, 1.5) }     // glides there in 1.5 seconds; without the number, at once
on message "out" { camera.back(1) }              // back to the scripts
on message "boss" { $Intro.startCutscene() }     // and stopCutscene()
on update {
  if key("z") { $Back.distance = 3 } else { $Back.distance = 7 }   // zoom of the camera called Back
}
```

In Polygon 3D a camera can leave who it goes with and come back, for example for a scene made by a script. It works for one attached to an object and for one that follows somebody (first person, third person…):

```
on message "scene" {
  $Camera.detach()                 // no longer with the player: it stays where it is
  $Camera.pos = (0, 9, -20)        // move it, turn it, animate it
  $Camera.lookAt($Tower.pos)
  wait 3
  $Camera.attach($Player, 1)       // with the player again, gliding there in 1 second
}
```

A camera that follows goes back to its own place. One that stays where it is, and was only attached, keeps the place it has: write it down first (`const seat = $Camera.localPos`) and give it back after attaching (`$Camera.localPos = seat`).

`.distance`, `.height`, `.side` and `.fov` of a camera that follows can be changed while it is in use; `.side` only if it is not 0 in the Details. `camera.object` is the one in use (0: the scripts), `camera.cutscene` is 1 during a cutscene. A cutscene can stop the game, show black bars and be skipped with a key; at its end the camera before comes back and a list of actions runs.

## Sprites in the 3D scene
In Polygon 3D, *Add > Sprites* or a picture dragged into the scene makes a flat picture that always faces the camera: trees, coins, flames, enemies. (In Sector 3D all the objects are like this.)
- `object.picture = "ghost"` changes the picture: a ready-made one or an imported PNG, JPG or GIF. An animated GIF and the torch move by themselves.
- *Height* is `sy`; the width follows from the picture. *Body*, `sx` and `sz`, is only for collisions. Rotations turn the direction in which it walks, not the picture.
- A sprite gets lighter or darker from the light of the place where it is, unless it glows, and has a round shadow. It has one brightness everywhere, takes no color from the lamps, and casts no other shadow.
- It stands on its lower edge. Seen from high above it still looks upright, like a card.
- It works with movements, triggers, state machines (they choose the picture), `spawn()` and zones.

## Particles
*Add > Particles*, or a card of the Content Browser dragged into the scene, makes an emitter. Details has all its values, and they are seen at once: in the 3D view, or in a small preview in Sector 3D.
- **Particles**: shape (dot, streak, soft puff, star, square, ring or a picture), color, opacity and size at the start and at the end. Dots and streaks cost less than the others.
- **Emission**: all the time, so many per second, or all at once, once or again every some seconds; lifetime; at most 300 in the air for each emitter. *Goes away when finished* is for explosions made with `spawn()`. *Stay behind when it moves* leaves a trail; without it they go with the emitter.
- **Motion**: from a point, a disc, a ring, a flat square or a ball; speed and its variation, spread, gravity, air drag, wander, swirl. They go up from the emitter: turn it to aim them. In Sector 3D they always go up, or down with a negative speed.
- `$Fire.emitting = false` stops it, and what is in the air goes on until its end; `$Fire.emitting = true` starts it again. `$Boom.emit()` is another burst. `$Fire.color = #40ff80` gives one color to dots and streaks. The actions of triggers and buttons can start, stop and emit too.
- The game times the computer when it starts: when there is no time for all the particles, it draws fewer and bigger ones (World Settings > Rendering > *Keep 30 FPS*).
- They do not hit anything, and no light falls on them. The other values are fixed at export: a script cannot change them during the game.

```
on touch "Bullet" {
  spawn("Explosion", self.pos)
  self.destroy()
}
```

## Sounds from a place
`play("Bell")` is always as loud. `self.play("Bell")` comes from the object: louder when the camera is near, on the left or on the right. `self.play("Bell", 30, 80)` is heard up to 30 units away, at 80% of the volume (20 and 100 if you do not say).
- The *Sound* section of Details gives an object its own sound, like the crackle of a fire. It starts with the game or with `$Fire.startSound()`, and ends with `$Fire.stopSound()`. While the object is too far, hidden or in a zone that is away, it does not play; a sound that repeats begins again from its start when you come back.
- *Play a sound* in the actions of a trigger can come from an object too.
- At most 6 of these sounds play together. If there are more, a new one takes the place of the quietest, when it is louder. With more than a minute of such sounds in all they are 3, because each one needs its own copy of them in memory.
- Left and right are heard with two speakers or headphones. Front and back sound the same.

## State machines
The *States* page chooses the animation of an object (its picture, for sprites and in Sector 3D) by what it does. States have an animation; links between them have conditions: faster or slower than, on the ground, in the air, rising, falling, after some seconds, animation over, a message, or any expression. A link from *Any state* is followed from everywhere. Speed is measured from the place of the object, so it works for the player, for an object on a path and for any other. A script of the same object should not call `animate` too.

## Sky
*Level Settings > Sky*: **Load your own picture…** (or drop the file there) puts a PNG, JPG or GIF of yours around the horizon, and takes the other colors from its edges. Then colors, a picture around the horizon (ready-made or imported, still or an animated GIF), how much it drifts, and how much the sky darkens the world. *Day and night* goes through a list of skies. `setSky("Night", 3)` changes it in 3 seconds and `setSky("", 3)` goes back; `sky.time` is the time of the day from 0 to 1. Fog follows the color of the horizon.

## Zones of one big world
A zone is a part of a level that is loaded when the camera gets near, and put away when it is far. While it is away it is not drawn, it stops nobody and its scripts wait. When it comes back everything is as it was, so an enemy that was destroyed does not return.

- **Polygon 3D**: Add > Zone puts a box in the scene. It has the objects whose centre is in it; *Gameplay > Zone* of an object changes that. The player, objects whose script moves the camera, empty objects that only have scripts (rules, texts on the screen), and the copies made by `spawn` are never put away.
- **Sector 3D**: write the same zone name in the *Zone* field of some rooms. The things in them go with the rooms. A room that is away is closed, like a door.
- *Loading* is by distance; or by an area, a box that you draw: the zone is there while the camera is inside it; or *By scripts*: then `loadZone("Cave")` and `unloadZone("Cave")` decide. `zoneLoaded("Cave")` tells if it is there.
- Distances and areas are not checked in every frame. Each time, the engine works out how far the camera has to go before anything can change, and looks again only then.
- Scratch always keeps the whole project in memory. What a zone saves is time in each frame, which is what limits a game, and it is worth it above all where many movable objects and scripts are.

## Walking and collisions
`self.slide(dx, dy, dz)` moves an object, stops it against everything *Solid*, and is true if it hit something. Call it with a small downward movement also when standing, as in the examples: that is how `self.grounded` is known.

**Finding the way**: `self.walkTo($Player, 3)` walks to an object, or to a position, at 3 units a second. It goes around walls, up and down steps and ramps, through doors and portals, turns where it goes and falls by itself, so nothing else has to move the object. It is true when it is there; a third number says how near is enough (1 if left out).

```
on update {
  if self.walkTo($Player, 2.5, 1.2) { game.health -= 20 * dt }
}
```

- All the ways are worked out at export, so in the game it costs little more than walking straight. That also means it only knows what stays where it is: *Solid* static objects in Polygon 3D, rooms in Sector 3D. Other walkers, and *Solid* objects that can move, are not in the ways: when one of them is in front, it steps aside and goes around, if there is ground there.
- In Sector 3D a room whose ceiling is changed by a script counts as open: who arrives at a closed door waits in front of it. Portals count if they are open when the game starts.
- If there is no way, it stays where it is. It never jumps, but it goes down from heights of up to 3 units.
- The ways are as wide as the largest object that uses `walkTo` in the level. If one is very big, it closes narrow passages to all of them.
- Without scripts: *Movement > Follows an object > Finds its way*.

- **Ramps**: use the *Ramp* shape, or tilt a box. Up to 50° it can be walked, up and down, without leaving the ground; steeper ones are walls, and what falls on them slides down.
- **Steps** up to 0.3 units, and at most a quarter of its height, are climbed while on the ground.
- Static solid objects with at most 8 slanted sides, such as ramps, pyramids, cylinders, cones, and tilted or turned boxes, collide with their real shape. Balls and hollow meshes collide as the box around them. Movable solid objects also collide with their real shape while they are turned, such as a door that opens or a plank that tilts. Only what moves with `slide`, `walkTo` or *Physics* is always an upright box, whatever its rotation.

**Physics**: *Details > Physics > Falls and can be pushed*, without a script. The object falls, bounces, stops with some grip, is pushed by who walks into it, and pushes the others like it. *Easy to push* goes from 0 (a rock) to 1 (it takes all the speed), *Grip* 0 is ice, and *Rolls* turns a ball while it goes.

```
on update { if self.touches($Ball) { $Ball.push(sin(self.yaw) * 8, 5, cos(self.yaw) * 8) } }  // a kick
```

- `object.push(x, y, z)` adds a speed, in units a second. `object.speedX`, `.speedY` and `.speedZ` can be read and changed.
- It is simple on purpose: boxes do not tip over, and what lies on something that goes sideways stays where it is. A thing at rest costs almost nothing.

The full list of functions is next to the code editor, and in [`src/lang/api.js`](../src/lang/api.js).

## Rooms, doors, portals and buttons (Sector 3D)
In a project made of rooms, objects are pictures that always face the camera. `x, y, z` is where their feet are, `sx` how wide they are and `sy` how tall. They have `object.picture = "ghost"` instead of a color.

- `room("Door").ceiling = 0` closes a room like a door, and raising it opens it again. `room("Lift").floor` moves a lift, with what stands on it. `room("Hall").light` goes from 0 to 1. Change them a little every frame, with `dt`.
- `self.slide(dx, dy, dz)` stops against walls, closed doors and Solid objects, and climbs steps up to 0.5. `self.sees($Player)` tells if there is no wall between the two (it does not look through portals).
- **Buttons** are objects with the picture *Button*, flat on a wall. `self.use()` in the player's script presses the one in front, within 1.8 units. Then `on press { ... }` runs in the script of the button, and `self.on` changes between true and false.
- **Portals** join two walls of the same length, anywhere on the map. What is beyond is seen and walked into without a jump, even if there is no space for it. `slide()` takes an object through and turns its `yaw`: in first person, use `camera.yaw = self.yaw` and nobody will notice.
- `portal("Loop end").open = false` makes it a wall. `portal("Loop end").to = portal("Garden gate")` sends it to another place.

```
// Player
if pressed("e") { self.use() }

// Button: opens and closes a door
on update {
  room("Door").ceiling = clamp(room("Door").ceiling + (self.on ? 2 : -2) * dt, 0, 2.4)
}
```

## Coordinates
x is right, y is up, z is forward. Angles are in degrees; `yaw` turns clockwise, positive `pitch` looks up. `text`, `rect` and `bar` use Scratch stage coordinates (-240…240, -180…180).

## Performance
- **Static** objects cost far less than **Movable** ones. An object that a script moves, hides or recolors is made movable automatically.
- Visible faces are the budget. Watch the frame meter while playing: Scratch needs each frame under 33 ms, and slower computers need headroom.
- Light and shadows on static objects are calculated during export. Lamps cost nothing by themselves; the extra faces that show their edges do. Set how many under *World Settings > Baked light*.
- A lamp whose Mobility is *Movable*, or that a script moves or changes, is worked out during the game instead. Besides `pos`, `rot`, `visible`, `hide()` and `show()` it has `intensity` (0 is off) and `color` (written directly, like `#ff8800`):

  ```
  on update {
    self.x = sin(time * 90) * 4
    self.intensity = 1 + sin(time * 600) * 0.2
  }
  ```

  Its range, cone and shadows setting are fixed at export. It costs time only in frames where some movable lamp changes, in proportion to the faces it reaches: keep the range small. *World Settings > Baked light > Moving light detail* sets how finely faces are cut near it. It changes the brightness of movable objects, not their color, and walls do not shade them from it.
- Objects that look small on screen switch to simpler meshes automatically, and static objects larger than 10 units are culled in blocks.
- Static objects behind walls are skipped, and so are the single faces that cannot be seen from where the camera is. Only static objects with *Bake light* on hide things, and movable objects are never hidden this way, so keep walls static.
- `text`, `rect` and `bar` are clones of a separate sprite, in front of the 3D scene: while they stay the same they cost almost nothing. For this the color must be written directly (`#ffffff`), and so must the width and height of `rect` and `bar`; otherwise they are drawn with the pen every frame, behind the others. Put what changes at the end of a text: `"SCORE {score}"` keeps `SCORE ` as one picture, and uses one clone per letter only for the number. At most 280 pieces and 100 texts, rectangles and bars at a time, 4 text colors and 6 kinds of bar.
- `watch("FPS", round(fps), 150, 174)` shows a value in a Scratch variable box, the cheapest way to show a number. The position is the top left corner. The box is always visible, also when the script does not reach that line.
- *Bake light* (Details > Lighting) decides, object by object, if light and shadows are computed at export. Turn it off for something that must react to the lamps around it. It then costs as much as a movable object, casts no baked shadow and hides nothing. Movable objects are never baked.
- Below a radius of 28 pixels an object becomes one picture, chosen from 16 directions and 3 heights. Static objects on top of each other, like a trunk and its leaves, become one picture together: build trees and lamp posts from static pieces, and repeat the same few shapes, because equal ones share their pictures. A movable object keeps its real shape instead while it is tilted (`rx`, `rz`) differently from how it started, or after a script changes its color.
- Movable objects have a round shadow below them, on the highest *Solid* static or movable object under their centre. It gets lighter as they go up and ends 6 units above the ground. Each one costs about 600 blocks per frame, near half a percent of a busy scene. Turn them off one by one (*Round shadow* in Details > Mesh) or all together (*World Settings > Rendering*). Objects that glow and lamps have none. At the edge of a platform the shadow sticks out a little.
- Textures (Details > Mesh, or drag one from the Content Browser onto an object) are drawn with extra lines on top of the faces, so they are the first thing to leave out when a game is slow. *Texture scale* makes the tiles bigger: bigger tiles, fewer lines. An animated texture costs as much as a still one. If a script changes the color of an object, its texture disappears.
- Your own textures: PNG, JPG or GIF, reduced to 32 x 32 pixels and 12 colors. An animated GIF moves, and so does a picture made of equal squares in a row or in a column. At most 12 frames. Few flat colors with sharp edges look best and cost least; photos cost most.
- Large floors: draw order **Background**. They are then always drawn before everything else, so they never sort in front of objects standing on them.
- Let static objects touch instead of going deep into each other: up to 0.35 units is fine, more than that and their faces are sorted by distance, which can go wrong when they are long.
