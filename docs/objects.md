# Kinds of objects

What each kind of object becomes at export, what the game does with it in each frame, and what it costs. The two renderers are in [Polygon 3D](polygon-renderer.md) and [Sector 3D](sector-renderer.md).

| Kind | Types of project | In the game it is | Each frame |
|---|---|---|---|
| [Static mesh](#static-meshes) | Polygon | faces, or one stamp when far | cheap: no matrix, no light |
| [Movable mesh](#movable-meshes) | Polygon | the same | one matrix and the light of each face |
| [Attached parts, characters](#attached-parts-and-characters) | Polygon | movable meshes | 3.3 ms for a near character |
| [Sprite](#sprites) | Polygon | one stamp | 380 blocks static, 580 movable |
| [Thing](#things-of-sector-3d) | Sector | one stamp | |
| [Room](#rooms-doors-and-lifts), [portal](#portals), [button](#buttons) | Sector | borders and rows | depends on what is in view |
| [Lamp](#lamps) | Polygon | baked, or added to faces | nothing if baked, 2 to 5 ms if it moves |
| [Emitter](#particle-emitters) | both | dots, lines or stamps | 0.3 to 2.7 ms for the ready-made ones |
| [Sound](#sounds-from-a-place) | both | one of 6 small sprites | 140 blocks if heard, 12 if not |
| [Zone](#zones) | both | a switch on the lists | nothing until the camera has moved enough |
| [Trigger, movement, state machine](#triggers-movements-colors-state-machines) | both | scripts | 0.005 to 0.055 ms each |
| [Copies of `spawn()`](#copies-made-by-spawn) | both | objects switched off | nothing while off |
| [Camera](#cameras) | both | a script | only the one in use |
| [Text, bars](#texts-and-bars), [screens](#screens-and-videos) | both | clones | a clone that does not change runs no blocks |
| [Sky](#skies) | both | one to three stamps | |

## Static meshes
The best case, and the one to aim for: walls, floors, trees, furniture.

At export the corners are put in the world, faces are lit and cut where light changes, and the object gets a place in the tree that gives the order. Then come its simpler versions and its picture for when it is far. What the walls hide from each part of the level is known too.

In the game only the faces that can be seen from there are tested, and the corners of the ones that look at the camera are projected with the matrix of the camera.

- Many equal objects cost little when they are far: they share the pictures, but each one is still a stamp.
- An object is static if its *Mobility* says so **and** no script moves it, hides it or changes its color. Otherwise the export makes it movable.
- **Solid** is a separate choice. It adds the object to the grid of collisions and nothing to the drawing.
- **Layer 0** is for floors: they are painted before everything else and their faces are not cut by size.
- With *Bake light* off a mesh is drawn like a movable one, with the light of the place where it is.

## Movable meshes
The corners stay in the space of the object. Each frame its matrix is joined with the one of the camera, all corners are projected, and each face that is in view gets its shade from `n · light`.

- The place in the drawing order comes from the box around it, compared with those of the objects near it. For long things that turn, use two shorter ones.
- They do not cast shadows on the scene, but have a **round shadow**: one stamp out of 12, from flat to round, on the highest solid thing below. The ground is looked for again only after the object has moved.
- Far away they are one stamp too, turned by choosing another picture. That needs the tilt it had at the start; if a script tilts it, the simpler mesh is used.

## Attached parts and characters
An object with a `parent` keeps its place relative to it. Each frame the places in the world are worked out again, parents first, only for what moved. Parts of one thing share the light of the whole.

A character is an empty object with six parts. An animation is a list of poses, and the game turns the parts from one to the next. A near character takes about 3.3 ms on the PC of the measures, one at middle distance 2, a far one 1.1: count on four or five near ones. When a part is far enough to be a stamp, nobody sees how it swings, so its tilt is ignored.

**Prefabs and materials** exist only in the editor. They keep copies the same, and at export every object already has its own values.

## Sprites
A flat picture that faces the camera, in one stamp. For the order it is a thin post in the middle: the player is in front of a tree or behind it by where the trunk is. To know if a wall hides it, it is the box it fills. A static one is lit at export, a movable one reads the grid of light.

It costs 380 blocks if static and 580 if movable, plus 300 with its round shadow, whatever the picture. Use sprites for coins, flames, plants and crowds: a near character made of parts costs like about 30 of them.

## Things of Sector 3D
The same stamp, standing on its feet, drawn with its cell. The shade follows the light of the room and the distance; *Glow* keeps it bright. Animated pictures choose the costume by the time. A thing out of the columns in view is dropped after one projection.

## Rooms, doors and lifts
A room is an outline with heights, colors and light. The outline is fixed at export, everything else can change during the game: `room("Door").ceiling += 2 * dt`. So a door is a thin room that starts closed, and a lift is a room whose floor moves. The export finds which rooms a script moves, and keeps their borders in the lists of collisions.

What costs is borders in view, not the size: a big square hall is four borders. A room without a ceiling has the sky.

## Portals
A wall that shows another wall, with up to 6 views in a frame. Each one costs like the rooms seen through it, because only the columns of the portal are drawn. A portal can be closed, or lead somewhere else, during the game.

## Buttons
Two rectangles on a wall, with a color that says if they are on. They are pressed by looking at them from near, and seen from the front only.

## Lamps
**Baked** (*Mobility* static, and no script touches it): it is only in the colors of the faces. It costs nothing by itself, but its light cuts big faces into more pieces, up to the budget in *World Settings > Baked light*.

**Moving**: the export writes which faces it can reach from each part of the level. When the lamp moves, turns or changes, the light of those faces is added again; if it stands still, nothing is done. Movable objects near it are lit in each frame.

A *spot* is a cone with a soft edge. Shadows of baked lamps are exact for each point that is looked at. For moving ones, they are how much of the face is hidden from that part of the level.

## Particle emitters
Nothing is simulated in the game. The export follows some particles from birth to death, with speed, gravity, air, wander and swirl, and writes where they are at every thirtieth of a second. Up to 300 in the air for an emitter, and up to 8,000 places written.

- Particles are born at a steady pace, so they are in order of age. About ten **bands** of the same age take color, size and transparency once each. After that a dot is a movement, a pen down and a pen up.
- If depth changes no place by more than 8 px, all of them use the distance of the emitter, without a division each.
- Smaller than 45 px on the screen it draws half of them, below 18 a quarter, 1.4 times bigger at each step.
- An emitter is one item in the drawing order. Out of view, behind a wall or in the fog, its particles are not computed.
- If the emitter moves, a trail of its last 20 places is kept, so the smoke stays behind.

| Shape | How | Cost |
|---|---|---|
| Dot | a dot of the pen | lowest |
| Streak | a line, from now to a few steps later | one more movement |
| Soft puff, star, square, ring, picture | a stamp | about twice a dot |

**As many as the computer can draw.** At the start, 2,700 dots that nobody sees are timed five times, and the best counts. In Sector 3D that alone gives how many fit. In Polygon 3D it gives the price of one, and the time that the rest of the scene really takes is subtracted. Above that, each emitter draws one particle in two, three or four, a bit bigger.

## Sounds from a place
In Scratch, volume and direction belong to a sprite. So the export adds up to 6 small sprites, the voices (3 when the sounds are longer than a minute in all, because each voice has its own copy of them).

Volume is `(1 − distance / range)²`, and the side comes from the angle to the camera. When all voices are busy a new sound takes the place of the quietest, if it is louder. Objects with a sound of their own are looked at four in each frame, so a hundred far ones cost 0.2 ms.

## Zones
Parts of one world that are loaded when the camera gets near. Memory is not the problem in Scratch, blocks are: a zone that is away stays in the lists, but its objects are not drawn, not solid and run no scripts.

All the work is done when a zone changes. And the game does not ask at every frame where the camera is: when it does, it also finds how far the nearest change is, and until the camera has gone that far there is nothing to ask. A world with 14 villages and 140 villagers went from 84 to 35 ms.

In Polygon 3D a zone is a box and has the objects with their centre in it. In Sector 3D it is a name given to rooms, and a room that is away is closed like a door.

## Triggers, movements, colors, state machines
Each one becomes a script in AteraScript at export, and is compiled like the others. 20 at once, in ms for each frame: triggers 0.1, movements on a path 0.4, colors that change 1, state machines 1.1.

**Textures that change color** are another thing, and much cheaper: every color is ready at export in the light of each face, and only the number of the color of a face is written when it changes. 100 cubes that change every 15 frames cost 0.1 ms, and they stay static.

## Copies made by spawn()
Scratch cannot make new objects, so the export adds copies that are switched off: 10 for each object that some script spawns, or as many as *Copies* says, 100 at most. `spawn()` takes a free one, and `destroy()` gives it back. If none is free, nothing appears. Scripts of a copy that is off do not run.

## Cameras
Each one becomes a script that runs after all the others of the frame, so it sees where everybody has gone. It places its object, and the engine looks from there. The scripts of the cameras that are not in use only check that.

- **Following** is an exponential approach, `1 - exp(-softness * dt)`, so it is the same at 20 and at 30 frames a second.
- **Walls**: a line from who is followed to the camera is tested against the boxes of the solid objects (Polygon 3D) or walked room by room (Sector 3D), and the camera stops before what it meets. Only the camera in use does it.
- **A cutscene** is worked out at export: a smooth curve through the shots, as 15 places a second for each value that changes. The game reads two of them and takes the point between. A film of 20 seconds is up to 6 lists of 300 numbers.
- **Gliding** from one camera to another mixes the two places for the time that was asked.

## Texts and bars
Clones of the sprite *HUD*, in front of the 3D picture. Each frame the game compares what scripts ask for with what is there, and wakes only the clones that differ. There is room for 100 texts, boxes and bars, and 280 letters or pieces, because Scratch allows 300 clones. `watch()` uses the variable boxes of Scratch.

## Screens and videos
Every part of a screen made in the UI editor is a clone with a picture made at export. Parts that move run a few blocks in their own clone. A screen that stops the game also stops the 3D drawing, so a menu is nearly free. Videos are costumes, one for each frame.

## Skies
One stamp for the gradient, one or two for the picture around the horizon, one for the veil that darkens the world. While a sky turns into another there are both. The fog has the color of the first sky, and the difference is added to the shades that are already there.

## What to choose
- Static first. Movable only for what moves.
- Sprites or stamps for what is small, many or far.
- One color for what is far, textures near the player.
- In Sector 3D, few big rooms instead of many small ones in view together.
- Zones for long worlds, and levels where a loading screen is fine.
- Press Play and look at the meter: it shows the time of each frame against the 33 ms of Scratch.

## Finding the way

`walkTo()` works on places prepared at export (`src/engine/nav.js`), only if a script or a *Movement* uses it.

1. **Ground.** A grid of cells of 0.3 to 0.5 units (larger in big levels, up to 14,000 cells). In each cell: at which heights the walker can stand with nothing over its head. Obstacles are widened by half of the walker, so from here on it is a point. Halfway between two cells the same test is done again, for thin corners and gaps.
2. **Places.** Cells next to each other on the same plane are joined in rectangles, from the largest. Up to 1,200; if there are more, the cells are made larger.
3. **Passages.** Two rectangles are joined where one can walk from one to the other: a step up of 0.3 (0.5 in Sector 3D), a slope, or a drop of up to 3. A portal is a passage too.
4. **Table.** For each destination, the best way from all the others (Dijkstra). What is kept is only the number of the first passage: two letters for each pair, in one string for each destination. 120 to 200 places take 30 to 70 KB before compression.

In the game: find the rectangle of the destination in the grid, read two letters, and aim at the point of that passage which is on the line to the next one. The middles of the cells of a rectangle are all free, so the walker stays among them, crosses the passage straight, and only then counts as being in the next rectangle. Walls and gravity are the ones of `slide()`.

On the development computer one walker takes 0.53 ms a frame in Polygon 3D, against 0.37 when it walks straight at its target, and 0.34 against 0.33 in Sector 3D. On random maps full of walls, steps and ramps, all of the last 123 walks in Polygon 3D and 179 in Sector 3D arrived (`node bench/walks.mjs polygon 1`).

Limits: movable objects are not in the grid, a walker does not go around another one, and the grid can close a passage that is less than one cell wider than the walker.
