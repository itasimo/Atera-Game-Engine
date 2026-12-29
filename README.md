# Atera Game Engine

A desktop 3D game editor that exports to **vanilla Scratch** (not TurboWarp). Build a scene, script it in AteraScript, press Play, export an `.sb3` and upload it to scratch.mit.edu.

- **Start screen**: recent projects with a picture of each one, and ten scenes to start from, eight of Polygon 3D and two of Sector 3D, with what each one shows. Projects can also be dropped on the window.
- **Editor**: viewport with gizmos, outliner, details, content browser, code editor with completion (Tab or Enter), live errors, types, and an explanation of what is under the mouse: arguments, an example, how to change it, and the `/** … */` comments of your own functions. A name can be followed to where it is declared, renamed in the whole project, and searched in all the scripts. Ctrl+P finds any command, object, script or level; F1 lists the shortcuts; Editor Settings (Ctrl+,) has the size of the interface, camera speed, snapping steps, code size, automatic saving, volume, and how to connect an AI assistant (MCP). They stay on the computer, not in the project.
- **Play** runs the exported project in Scratch's own VM and renderer, so what you see is what the exported game does. A meter shows the time per frame against Scratch's 33 ms limit. The game can be paused and played one frame at a time, and the tab Variables shows what the scripts hold, to read and to change while it plays. The tab Performance says where the time of a frame goes, by part and by object, and what can cost less.
- **[AteraScript](docs/aterascript.md)**: a small text language for games, compiled to Scratch blocks. Objects can be made and removed during the game with `spawn()` and `destroy()`. Scripts read and change the variables of other objects (`other.hp -= 1`), send messages with values (`send "hit", 5, self`), stop in the middle (`wait 0.5`) while the game goes on, and have functions that take and give vectors, `match`, `++` and `--`. All of this was tried on scratch.mit.edu too: the same results as in the tests, and The Camp with a script that uses them runs at 30 FPS, median 12.2 to 13.9 ms.
- **Sample scripts** to start from: players in first and third person, a camera that orbits, seen from above, from the side, a car, enemies, doors, things to pick up, score and health.
- **Renderer**: pen based; fog, sky, collisions, HUD text, walkable ramps and steps, automatic LODs, rooms and objects behind walls skipped, near things drawn over far ones in the right order. Import of glTF/GLB (colors, objects in a tree, bones) and OBJ/MTL.
- **Lights**: sun, point lights and spotlights, with shadows and dark interiors, baked into static objects at export. Movable objects have a round shadow below them, and get lighter or darker from a baked light grid, and so does any object with *Bake light* turned off. Lights set to *Movable*, or moved by a script, work in real time: they can move, blink, dim and change color, and walls stop them. Their shadows are approximate, worked out per area of the level, and movable objects cast only the round one below them.
- **Textures**, still or animated, in both types of project: bricks, wood, tiles, grass, water, lava, monitors and more, in any color, or your own PNG, JPG and GIF.
- **Changing textures**: a single color that goes through a list, every so many frames, at once or blended, on any object, wall, floor or ceiling. They run by themselves, or any trigger, button, movement or script starts them, stops them or chooses the color.
- **Sprites in the 3D scene**: flat pictures that always face the camera, for trees, coins, flames and enemies. They keep their place among the solid objects, get darker in the shade, can be animated, and have a round shadow.
- **Particles** in both types of project: fire, smoke, sparks, explosions, fountains, rain, snow, magic and dust, or your own, with color, transparency and size from start to end, how many, lifetime, speed, spread, gravity, wander and more. They move in the editor as in the game.
- **3D sound** in both types of project: a sound comes from an object, louder when the camera is near, on the left or on the right.

- **Characters and animations**: objects attached to others, animations made of poses on a timeline, and a ready-made character that walks, runs and jumps.
- **Cameras** as objects: first person, third person, over the shoulder, from the side, from above, still, and cutscenes made of shots, with a preview in the editor. Every level has one in the Outliner, that can be attached to the player, let go by a script and attached again. They follow softly, stop at walls, and glide from one to the other.
- **Enemies that find their way**: `self.walkTo($Player, 3)`, or a checkbox without scripts. Around walls, up steps and ramps, through doors and portals; the ways are worked out at export.
- **Code before the game**: `on export` runs in the engine while the project is exported, to place objects, draw a map or a picture, or fill a table. The game only has the result.
- **Big games**: several levels, and zones of one continuous world that are loaded when the camera gets near and put away when it leaves.
- **Screens and scenes**: a UI editor for menus, HUDs and loading screens made of sprites, videos for cutscenes, triggers with actions, characters and objects that move along paths, and state machines that choose the animations. No code needed.
- **Assets tab**: textures, materials, sprites, animations and videos in one place. Textures and sprites are painted here, one frame or up to 12 (brush, bucket, selecting pixels to move or copy them, change a color everywhere, mirror, the frame before in transparency; the wheel zooms, Space or the wheel pressed moves the view, and frames are dragged to change their order), and are saved exactly as if they had been imported. What comes with Atera can be copied and changed. A material is one look for many objects: change it once, in every level. Animations of 3D characters are made here too: the character alone in the 3D view, its parts turned and moved pose by pose on a timeline, and any animation copied to another character.
- **Properties**: any object can have values of its own (health, price, team color), written in Details and read by every script as `self.hp` or `$Enemy.hp`.
- **Panels** can all be resized by dragging the line between them, down to closing the Content Browser. Double-click a line for its normal size; *View > Panels back to normal* resets them all.
- **Skies**: gradients, pictures, animated skies, day and night, changed by triggers or scripts.
- **Drag and drop** everywhere: from the Content Browser onto the scene, an object (a sound too), or the field that uses it; objects in the Outliner; parts and pictures onto a screen; the order of lists; files from your folders. A label says what will happen before you let go.
- **Editing**: groups, selection of many objects, prefabs (change one copy and all the others change, in every level), and an automatic copy of what is not saved.
- **On Scratch**: save codes, cloud records and a leaderboard, and controls on the screen for phones and tablets.

- **Physics**: things that fall, bounce, roll and are pushed; solid things that turn collide with their real shape; enemies go around each other. Nothing is paid by games that do not use it.
- **Music editor**: notes on a grid for eight instruments, played in the background of the game.
- **Guided tutorial**: a small game in ten minutes, one step at a time, for both types of project. A frame shows where to look, and it goes on when the step is done.
- **Languages**: the editor is in English and Italian, and changes without closing the project. AteraScript, its documents and its errors are in English. Another language is one more file in `src/editor/languages/`, with a line in `src/editor/words.js`.
- **Safe files**: a project is written whole or not at all, the last 10 versions are kept, and a file made by a newer Atera is refused instead of being damaged.
- **AI assistants**: an [MCP server](docs/mcp.md) lets Claude and other programs build a project, write its scripts, look at it from any point, play it and export it. It is installed with the app. The editor shows their changes as they arrive.

There are two types of project, chosen when you create one:
- **Polygon 3D**: free camera, meshes, lights and shadows. Most of this page is about it.
- **[Sector 3D](#sector-3d)**: Doom-style rooms drawn on a map, with different heights, pixel textures, doors, lifts, buttons and portals.

## Run
```
npm install --ignore-scripts
npm run dev            # editor in a browser, http://localhost:5173
npm run tauri dev      # desktop app (needs Rust)
npm run tauri build    # builds the .exe and its installer
npm test
```
The installer is in `src-tauri/target/release/bundle/nsis/`; one that is ready is in the [releases](https://github.com/itasimo/Atera-Game-Engine/releases). It is for Windows, in English or Italian, and installs only for you, without administrator rights. It is not signed, so Windows may show *Windows protected your PC*: choose *More info > Run anyway*. Removing Atera keeps your projects. The [MCP server](docs/mcp.md) is not in it: it needs this repository and Node.js.

![The start screen](docs/start.png)

On Windows without Visual Studio, use the GNU toolchain: `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu` with a MinGW gcc on PATH.

## Documents
- [How Atera works](docs/architecture.md): what Scratch costs, the export, the compiler, the loop of a game, *Keep 30 FPS*
- [Renderer of Polygon 3D](docs/polygon-renderer.md) and [renderer of Sector 3D](docs/sector-renderer.md), step by step
- [Kinds of objects](docs/objects.md): what each one becomes in the game, and what it costs
- [AteraScript](docs/aterascript.md): the language
- [Making a game, from nothing](docs/first-game.md): the ideas, the language in one page, and two small games step by step
- [Two games made by an AI](examples/README.md) that had never seen Atera, with its MCP server only
- [MCP server](docs/mcp.md): how to connect an AI assistant, and what it can do

The rest of this page has the measures, and the reasons for the main choices.

## Drawing order
Scratch has no depth buffer, so what is far must be drawn first. At export Atera builds a tree of planes that keep the static objects apart (a BSP tree). During the game, one test per plane gives their order from wherever the camera is, and each movable object is placed in the same tree by the box around it. Solid ramps and turned boxes add their slanted sides to the tree, so that what stands on them or in a corner beside them is in front.

Compared with a real depth buffer over 60 views, the share of wrong pixels went from 1.34% to 0.09% in the House and from 0.10% to 0.00% in Coin Island. Sorting faces by distance, as before, went wrong where long walls, floors and roofs meet. The House's roof was also raised by 8 cm, so that it no longer cuts into the walls.

It is still approximate, sorted by the distance of each face, for:
- objects that go through each other by more than 0.35 units, and hollow or concave meshes: split them into simple parts where it matters;
- large groups of small scattered objects, such as a forest, where it is faster and looks the same;
- movable objects that are long, because only their centre decides their place.

## Speed
Median ms per frame, same mesh and camera, measured with `bench/` on one PC in the Scratch VM. Lower is better; numbers vary by computer and scene.

| Same geometry and camera | Other engine | Atera (movable) | Atera (static) |
|---|---|---|---|
| Lunar 3D, its demo mesh, 644 triangles, scratch-vm 5.0.300 | 37.5 | 20.4 | 18.1 |
| Interstellar 3D, its island, scratch-vm 5.0.300 | 25.0 | not measured | 19.7 |
| Lunar 3D, its demo mesh, scratch-vm 3.0.0 (older measure) | 50.3 | 27.3 | 25.6 |

These figures were taken without baked light. Two more, same PC, scratch-vm 3.0.0: a forest of 120 trees takes 220 ms without LODs and 97 ms with them; the House example takes 15 ms with flat light and 30 ms with lamps and shadows, because of the extra faces.

Skipping what walls hide, worked out during export (scratch-vm 5.0.300, same PC): 16 furnished rooms 41 → 31 ms, House seen from behind 22 → 11 ms, House seen from the front, where most of it is in view, 22 → 21 ms.

The same check on every single face (scratch-vm 5.0.300, same PC, median of 40-50 frames): for each part of the level the export keeps a list of the faces that can be seen from there, and the game visits only those. House 22.7 → 16.5 ms, inside the House 12 → 9.8 ms. The price is a longer export: about 7 s for the House.

Far objects, static and movable, are drawn as one stamped costume. At export each kind of object is drawn from 16 directions and 3 heights (8°, 35° and 62° from above); similar objects share the pictures. In the game a few blocks work out the direction, the height, the position and the size. Same PC and VM: the forest 72 → 24 ms, Coin Island 18.8 → 16 ms. Near objects stay on the pen: a stamp can only be turned and scaled evenly, so it cannot follow a face in perspective.

Static objects on top of each other, like a trunk and its leaves, share one picture when they are far, and one check decides for all of them. Up to six neighbours also have a sphere around them: when it is out of view, none of them is looked at. Both are worked out at export. Same PC, scratch-vm 5.0.300, *Keep 30 FPS* off: 450 trees on a 200 x 200 map 31 → 24 ms, 120 trees 24 → 20 ms, the test game described below 28 → 25 ms; Coin Island, which has few objects, stays at 15 ms. Trees standing side by side are not joined: every pair looks different and would need 48 pictures of its own. With moving lamps in the scene the objects keep separate pictures, because a lamp may light only one of them.

The costumes have readable names (`Coin 45° from 35° above`), but the game picks them by number: in a test with 193 costumes, building the name and letting Scratch look for it took 2.9 µs, the number 0.25 µs. Distance is not in the name because the costumes are vectors, so one picture works at every size.

Tried on scratch.mit.edu (Chrome, project page, one PC, Arena example while walking, turning and shooting for 30 s): 30 FPS, 14.8 ms per frame, 21.9 at the 90th percentile, none of 912 frames above 33 ms. In full screen: 18.1 and 26.6 ms. The editor of Scratch opens the first sprite and draws all its blocks: with the engine first it stopped answering for 50 seconds, so the small HUD sprite comes first in the file and it opens in 0.7. Selecting the sprite *Game* there still takes that long.

*Keep 30 FPS* (World Settings > Rendering, on by default): the game times its own frames. When one gets close to the 33 ms that Scratch allows, simpler meshes and pictures are used nearer to the camera, and they go back when there is time. On a test game, a forest of 120 solid trees with 6 moving enemies and three lines of text, the strongest setting takes 27.5 → 21.6 ms. If that is not enough, for example because another program is using half of the computer, the floors lose the cuts made for their shadows (the round ones below things that move stay). They come back when the rest of the detail is back and a frame takes less than 22 ms, or less than that if they had to go again. *Coin Island* in the player of the editor, a Celeron G5905 with three other busy programs, the two ways one after the other every 20 frames: 21.1 → 16.5 ms. Blocks for each frame: Coin Island 68,500 → 52,400, Arena 81,600 → 69,000, The Camp 87,400 → 75,300; nothing changes in Lava Temple and Villages.

The sky is one stamp. Texts, rectangles and bars are clones of a second sprite, *HUD*, in front of the picture: each frame the game only compares what the scripts want to show with what is already there, and wakes up the clones that differ. A screen with four texts, two bars and a box takes about 800 blocks per frame, instead of 2,600 with stamps and pen. `watch("FPS", round(fps))` shows a value in a normal Scratch variable box. Moving objects only check collisions with the solid objects around them, from lists made at export. Stamps and collisions together, same PC and VM: the test game 32 → 26.6 ms, Coin Island 15.7 → 14.8 ms, House unchanged.

A moving lamp that changes every frame adds roughly 2 to 5 ms, depending on how many faces it reaches (Coin Island 17 → 21 ms). One that stands still costs almost nothing.

`spawn()` does not create anything: the export prepares the copies, and the game switches them on and off. Compared with the same games before, spawn and ramps added less than 1% of blocks per frame to games that do not use them (71,144 → 71,264 in Coin Island). A test game with 6 enemies, 20 bullets and 120 trees runs 139,000 blocks per frame, against 133,500 for the one with the 6 enemies alone.

Movable objects have a round shadow on the ground below them: one stamp, faded with the height, from 12 pictures of a circle that go from flat to round. The ground is found with the lists of solid objects by area made for collisions, and only when the object has moved. Same PC, scratch-vm 5.0.300, *Keep 30 FPS* off: 7 shadows in Coin Island 16.6 → 16.8 ms, 6 in the test game with 120 trees 26.3 → 27.4 ms.

### Particles
![Nine emitters together in the game](docs/particles.png)

Nothing is simulated during the game. The export follows a few dozen to a few hundred particles from birth to death, with gravity, air and wander, and writes where they are at every thirtieth of a second. The game only looks up the place that goes with the age.
- Particles come out at a steady pace, so they are already in order of age. About ten groups of the same age take color, size and transparency once each; every single dot is a move, a pen down and a pen up.
- An emitter is one item in the drawing order, like a sprite. Outside the view, behind a wall or lost in the fog, its particles are not calculated.
- When its depth changes nothing by more than 8 pixels, all its particles share one distance, which saves the division for each. Small on the screen, it draws half or a quarter of them, bigger.
- A game without emitters has none of this in it.

Counted in the Scratch VM with `node bench/particles.mjs`, at the block and pen prices measured on the same PC (Polygon 3D, 12 units away; Sector 3D is about the same). They are estimates, not times taken on scratch.mit.edu:

| Emitter | Drawn | Blocks per frame | ms |
|---|---|---|---|
| Dust, soft pictures | 6 | 1,314 | 0.3 |
| Fire, dots | 29 | 2,593 | 0.5 |
| Smoke, soft pictures | 23 | 3,186 | 0.9 |
| Sparks, streaks | 32 | 5,716 | 1.1 |
| Fountain, dots | 84 | 6,873 | 1.4 |
| Snow, dots | 110 | 8,480 | 1.7 |
| Rain, streaks | 88 | 13,366 | 2.7 |
| Any, not seen because of fog | 0 | 342 | 0.05 |

On scratch.mit.edu, in an unshared project (Chrome, same PC), with all nine ready-made emitters on screen at once and the camera still:

| Scene | FPS | Median | 95% under | Frames over 33 ms |
|---|---|---|---|---|
| Polygon 3D | 30 | 11.0 ms | 16.8 ms | 3 or 4 in 1,000 |
| Sector 3D, one room | 30 | 18.3 ms | 20.9 ms | none of 910 |

**Fewer on a slow computer.** A game with emitters times the computer when it starts: five times the same 2,700 dots, never seen, in the first six or so frames, and the best time counts. That says how many particles fit in a frame, all the emitters together. Above that, each one draws one in two, three or four, a bit bigger, and the rest of the scene keeps its detail.

In Sector 3D the test alone decides, because rooms take about the same time everywhere. On the PC of these measures nine emitters draw one in two, while three (fire, smoke and magic) stay whole.

The same nine in Sector 3D on scratch.mit.edu. In the last two rows the pen was made slower on purpose, to imitate slower computers:

| Time of the test, compared to this PC | Drawn | Median, 95% under | If all are drawn |
|---|---|---|---|
| 1 | one in two | 18.3 ms, 20.9 | 23.5 ms, 26.9 |
| 2 times | one in four | 19.8 ms, 22.7 | 26.0 ms, 30.1, and coarser walls |
| 2.9 times | one in four | 21.9 ms, 24.5 | 26.4 ms, 29.3, and coarser walls |

Scenes of Polygon 3D take from 1 to over 20 ms, so there the test gives the price of one particle on this computer, and the game subtracts what the rest of the scene really takes. A light scene keeps all of them even on a slow computer. On scratch.mit.edu, camera still, 30 FPS in all of these:

| Polygon 3D | Drawn | Median | If all are drawn |
|---|---|---|---|
| The Camp with nine more emitters | one in three | 23.2 to 24.1 ms | 26.5 to 29.8 ms, with the simplest meshes |
| The same, pen made slower (test: 1.5 times) | one in four | 24.5 ms | 29.1 ms, with the simplest meshes |
| Nine emitters on a floor | all | 10.7 ms | the same |
| The same, pen made slower (test: 1.9 times) | all | 13.0 ms | the same |
| The same, slower still (test: 3.2 times) | one in two | 9.8 ms | 16.3 ms |

The last row is more careful than it needs to be: only the pen was slow, and the test counts all the computer as slow.

It is part of *Keep 30 FPS*: with that off, there is no test and all the particles are drawn.

### Sprites and 3D sound
![The Camp in the editor](docs/camp.png)

A sprite is one stamp. At export a static one gets its light and its place in the drawing order, as a thin post in its middle: so the player goes in front of a tree or behind it by where the trunk is. If a wall hides it, the game does not look at it.

In Scratch, volume and direction belong to a sprite and not to a sound. So the export adds up to 6 small sprites, the *voices*, each with a copy of the sounds. The engine gives a voice to each sound that can be heard, and tells it every frame its volume and side. Objects with a sound of their own are checked four per frame, so many far ones cost almost nothing.

| Each one adds, in the Scratch VM | Blocks per frame | 100 of them |
|---|---|---|
| Static sprite | 380 | 5.5 ms |
| Static sprite with its round shadow | 680 | 9.9 ms |
| Movable sprite | 580 | 8.4 ms |
| Movable sprite with its round shadow | 880 | 12.7 ms |
| Sound that is heard (6 at most) | 140 | |
| Object with a sound, too far to hear | 12 | 0.2 ms |

The ms are blocks multiplied by their price on the PC used here, without the time of the stamps themselves (about 0.03 ms each).

*The Camp*, an example with 60 trees, a fire that crackles, a ghost that hums and gems that ring, runs at 30 FPS in the browser on the same PC, turning and walking for 12 seconds: median 16 ms, 90% under 24, 0.5% over 33 ms. On scratch.mit.edu, in an unshared project, with three of its objects changing color twice a second, it ran at 30 FPS too: median 12.4 ms while turning (90% under 16.9, 0.5% over 33 ms) and 11 ms while turning and walking (none over). With the particles of the fire and its light on all sides of the lawn, 12 seconds each: 16.2 ms standing still in front of the fire, 11.4 turning, 13.1 turning and walking, 90% under 18.3, 2 frames of 1,092 over 33 ms. A room of The Vault with walls, floor and ceiling that change color and a torch that crackles: 30 FPS, median 5.3 ms.

The sound was measured there on the two channels that come out of Scratch: with the fire on the left the left one was 2.3 times as strong as the right one, and the opposite with the fire on the right; from far away, silence. Nobody judged it by ear yet.

### Textures that change color
![A texture that changes color, in the Details](docs/changing-texture.png)

All the colors are ready at export, each one in the baked light of every face. The game writes the new color of a face only when it changes, so nothing is added to the drawing and static objects stay static. Far objects are still one stamp, with pictures for up to 8 colors. For 100 cubes that all change, on the same PC: 4.8 ms a frame with no texture, 4.9 ms changing every 15 frames, 7.1 ms changing at every frame (blocks multiplied by their price, as above).

Not used: several sprites drawing in parallel. Scratch runs them one after another, so the same work took 172 ms with one sprite and 174 ms with eight.

Big static objects are cut into blocks, so that the parts out of view are skipped: 10 units wide, or wider to have at most 48 per object. Without that limit an imported model in a large scale became hundreds of tiny blocks: the Lunar mesh took 32.5 ms instead of 18.1.

### Textures in Polygon 3D
![Lava Temple in the editor](docs/textures.png)

The pen cannot put a picture on a surface, and painting it pixel by pixel would take thousands of dots per face. So:
- The face is filled with the main color of the texture, as before. Only what differs is drawn on top: rectangles of one color, found at export, each one a straight line of the pen. A straight line stays straight in perspective, so only its two ends are projected.
- The export cuts the texture along the borders of each face. Tiles with the same shape share their lines.
- Tiles that look smaller use fewer lines: the 44, 14 or 5 that can be seen best (long, and far from the main color). Very far ones only have the main color, and a line close to the main color is left out sooner than one that stands out.
- Far tiles are drawn in groups of up to 4 x 4, with the lines that continue from one tile to the next joined. Groups out of view are skipped in one go.
- An imported picture that is all one color, or nearly, becomes a single color: it costs nothing. *None (single color)* is always there for objects, and *Plain* for walls.
- *Keep 30 FPS* makes textures simpler before anything else, and stops where there is just enough time.
- An animated texture has its lines for every frame. The game only starts reading from another place, so moving costs the same as standing still.

Two things made most of the difference. How much of the screen a pixel of the texture covers is a constant of the face divided by the cube of the distance, so one comparison tells which faces and tiles need no lines. And baked light cut the faces in the middle of the tiles, so the same lines were drawn again in every piece: now it cuts between one tile and the next. The light on textured objects has larger steps because of this.

They are not free. Put them on what is near the player, and leave small or far objects in a single color.

### Zones, characters
In Scratch the memory of a big world is not the problem: what counts is how many blocks run in each frame. So an object of a zone that is away stays in the lists of the project, but the game does not look at it, draw it, check collisions with it or run its scripts. A long world with 14 villages and 140 villagers went from 84 to 35 ms (same PC, *Keep 30 FPS* off).

A character has six parts that move, and each one is drawn as a movable object. On the slow PC used for these measures (2 cores) a near one takes about 3.3 ms, one at a middle distance 2, a far one 1.1. In a simple scene, count on four or five near ones. *Villages*, an example with zones, prefabs and six villagers who walk around, takes 26 ms (30 without zones). An object with parts that nothing moves costs nothing more.

### Screens, triggers, state machines
All of these become scripts or sprites at export, so a game that does not use them has nothing more. Cost of 20 at once, in the Scratch VM on the same PC (the drawing not counted):

| 20 of them | ms per frame |
|---|---|
| Triggers | 0.1 |
| Objects on a path | 0.4 |
| Objects whose color changes | 1 |
| State machines | 1.1 (the animated characters themselves: 7) |

- Parts of a screen are clones with a picture made at export. One that does not move runs no blocks, and a menu that stops the game stops the 3D drawing too.
- A sky is one to three stamps, whatever it shows. While it changes, the difference of the fog is added to the shades that already exist.

### How fast is it in *any* game?
The time of one example says little: that example can be tuned until it looks good. So `bench/variety.mjs` makes random games (fields, rooms, cities, platforms, hills, corridors, clutter, open maps, with built-in and invented textures, about 60 to 1000 faces). In two random places of each one the camera looks all around in 3 seconds, and every frame counts. These are 8 games for each type of project that were never looked at while working on the engine (seeds 401 to 408, 1440 frames per row):

| ms per frame, with textures | Median | 90% are under | Worst | Over 33 ms |
|---|---|---|---|---|
| Polygon 3D, *Keep 30 FPS* off | 21 | 50 | 67 | 33% |
| Polygon 3D, *Keep 30 FPS* on | 19 | 27 | 38 | 0.6% |
| Sector 3D, *Keep 30 FPS* off | 23 | 41 | 64 | 24% |
| Sector 3D, *Keep 30 FPS* on | 20 | 27 | 37 | 1.6% |

- The times are estimates: the blocks and pen movements of the real Scratch VM are counted and multiplied by their price on one PC. In the browser the same games were within about 20% of them. A slower computer takes longer. With *Keep 30 FPS* on, the game sees a clock with the hiccups of a real browser.
- There are limits. Some places take more than 33 ms even with everything reduced: hundreds of faces close to the camera, or in Sector 3D many small rooms, pillars and platforms in sight together.

On scratch.mit.edu, in Chrome on the same PC, two of these games with the camera always turning, 18 seconds each:

| | FPS | Median | 90% are under | 99% are under | Over 33 ms |
|---|---|---|---|---|---|
| Polygon 3D, about 1000 faces in a small space (seed 406) | 29.5 | 11 ms | 28 ms | 33 ms | 0.9% |
| Sector 3D (seed 403) | 29.8 | 19 ms | 27 ms | 30 ms | 0.4% |

*Villages*, walking through all three villages for 18 seconds with the controls on the screen: 29.6 FPS, median 19 ms, 90% under 26, 1.7% over 33 ms.

*Story*, the example with a menu, a guide on a path, message boxes, day and night and state machines, walking for 18 seconds, twice: 29.6 and 30.1 FPS, median 21 and 20 ms, 90% under 27.5, 2.3% and 0.6% over 33 ms. In each run one or two frames took from 77 to 178 ms; the cause is not known.

The *Sector 3D* example with everything new added (first video, menu, HUD, loading screen, day and night, a trigger, a moving plant and torch, a floor that changes color, a zone by area). The camera turns all around for 9.5 seconds in three places, then the player walks for 16 (the health was kept full, or the demons end the test):

| | FPS | Median | 90% are under | 99% are under | Over 33 ms |
|---|---|---|---|---|---|
| Hall, with the demons | 30.3 | 23 ms | 27 ms | 31 ms | 0.3% |
| Garden, open sky | 30.3 | 19 ms | 26 ms | 31 ms | 0% |
| Corridor with portals | 30.3 | 19 ms | 27 ms | 31 ms | 0% |
| Walking and turning | 30.3 | 12 ms | 24 ms | 29 ms | 0.2% |

While the camera turns fast the columns get wider and the top of the walls shows small steps; they go away when it stops.

In the first one of the first table the camera sees mostly sky for half of the turn. Towards the objects it stays at 26 to 28 ms by taking almost all the textures away.

**How *Keep 30 FPS* works.** It draws less: textures lose lines and then disappear, far things get simpler, and in Sector 3D columns and rows get wider. What looks smallest on the screen goes first.
- It looks at the last two frames and goes at once to about the right level. The faster of the two decides, so one hiccup of the browser changes nothing. Details come back a little at a time, so it is not seen as a jump.
- When it is known what is in view, and nothing is painted yet, this same frame can still get simpler. Polygon 3D looks at the clock: if finding it took longer than in the last frame, there is more to paint too. Sector 3D counts the borders in view, which alone explain about 80% of the differences between one frame and another.
- While the camera turns fast it keeps 10% of the time aside.

Before this it averaged about ten frames and was late: in another 8 games of each type, with the camera turning, 15% of the frames in Polygon 3D and 17% in Sector 3D were over 33 ms. With this they became 1% and 4%.

Tried and not used: closing the openings that are only a pixel or two wide (the wall that closes them costs as much as the room behind), and simpler shapes for the blocks of big terrains (they have 5 to 20 faces each, and their border cannot move or there would be holes).

`node bench/variety.mjs 401 408 adapt turn [sector]` does it again, or with other games if you change the numbers. Without `turn` it measures three still places.

## Sector 3D
![An endless corridor made with a portal](docs/sector-corridor.png) ![Open sky, a pond and a rock](docs/sector-garden.png)

You draw rooms on a map seen from above. Each one has the height of its floor and ceiling, a texture, colors, light, and a ceiling or the sky. A small room over a big one is a platform, a pit or a pillar. As in Doom, there cannot be a room above another.

**It is not a raycaster that sends a ray for each column.** At export the map is cut into convex cells (a BSP tree). In the game:
1. The cells are visited from near to far. Each one knows between which columns, and which heights, of the screen it can be seen, and passes them on through its openings. When no cell is waiting, the visit ends: what is behind a wall costs nothing.
2. For each wall in sight only the two ends are projected. Depth and texture position of all the columns in between are found with sums.
3. Cells are painted from far to near: floors and ceilings in rows, walls in textured columns, then the things in them. A floor or ceiling seen almost from the side, lower than a row and a half, is a single line.

**Textures** are 32 x 32 pixels. Each column is stored as a list of strokes, one for each change of color, and rows of a single color are drawn along the whole wall. Far walls use versions of 16 and 8 pixels. A wall that is in view from top to bottom at both ends skips every check, and heights go on by adding: with the same picture, pixel by pixel, this and a shorter visit of the cells run 12 to 14% fewer blocks. You can import your own pictures: they are reduced to 12 colors. In **animated** ones each frame is a texture of its own, and the wall picks one by the time: a room full of them took 21 ms, the same room with still bricks 22. Things can be animated too, like the torch.

**Portals** are one more visit, with the camera moved and turned as if the two walls touched, and only inside the columns of the portal. A portal can show another portal, up to 6 views in a frame.

**Why is it not faster than Polygon 3D?** Because of the textures. A polygon is filled with one color in a few lines, however big it is. A textured wall needs up to 120 columns, each with many short strokes. In the same four places, with the textures and with plain walls:

| | Cell | Hall | Garden | Corridor |
|---|---|---|---|---|
| Plain walls | 4 ms | 19 ms | 13 ms | 13 ms |
| Textures | 14 ms | 32 ms | 26 ms | 24 ms |

The texture *Plain* is there for games that need the time for something else. Painting the wall in its main color and then only the pixels that differ was tried too: it was as slow or slower, up to 34 ms in the garden.

*The Vault*, the example level, took from 15 to 30 ms per frame in 12 places on the development PC, measured in Scratch's own VM and renderer with *Keep 30 FPS* on. When a frame takes too long, this option makes columns and rows wider and textures simpler. In 400 random views of two test maps, 3 had 1 to 3 pixels left out at the edge of a far floor; now a plain background in the floor color is under everything.

What came from the raycasters studied:
| Project | Idea | Here |
|---|---|---|
| [3D Laser Tag](https://scratch.mit.edu/projects/17783489/), griffpatch | Different floor and ceiling heights: each column keeps the part still open between bottom and top, and stops when it closes | The same window, kept for whole cells instead of single columns |
| [Raycaster E7 Assets](https://scratch.mit.edu/projects/688745226/), griffpatch_tutor | Pictures turned into lists of colors for the pen | Done at export; strokes instead of pixels, and smaller versions for far walls |
| [Non-Euclidean Lemon Grab](https://scratch.mit.edu/projects/411192040/), griffpatch | The visit of the map carries both where a place seems to be and where it really is | The same for cells, with rotation and different heights |
| [Raycaster](https://scratch.mit.edu/projects/414675446/), -Rex- | If two rays hit the same wall, what is between them does not need more rays | No rays at all: walls are known from their ends |

## Compared with the projects studied
What each project does, read from its blocks, and what Atera does instead. Scratch spends most of the time on the number of blocks run, so nearly every change moves work from the game to the export.

**[Lunar 3D Engine](https://scratch.mit.edu/projects/701357596)** (TheGoodGuy8000) and **[Interstellar 3D Engine](https://scratch.mit.edu/projects/923196031)** (TheGoodGuy2000)

| Step | Lunar | Interstellar | Atera |
|---|---|---|---|
| Corners of the faces | turned into the world, then towards the camera, into lists emptied and refilled for each mesh | one combined matrix | one matrix; static objects are already in place |
| Faces looking away | dropped after projecting | dropped after projecting | dropped before, with one test in the object's own space; coplanar faces share the test |
| Drawing order | quicksort of objects, then of the faces of each one, by distance | the same | static objects: a tree of planes made at export, no sorting; the rest goes into distance buckets without comparisons |
| Color | material found by name, light worked out for each face and frame | material by number, light worked out for each face and frame | ready made for static objects, one lookup for the others |
| Shapes | triangles | triangles and quads | triangles and quads, and flat neighbouring triangles joined at export |
| Filling a face | rings towards the centre, then an outline | fewer rings (one logarithm per face), then an outline | wider rings, fewer strokes: 1,687 instead of 3,198 on Lunar's mesh, 1,256 instead of 1,705 on Interstellar's |
| Out of sight | faces off screen, after projecting every corner | the same | whole objects first, with a sphere around each; then what is behind walls, object by object and face by face |
| Far away | full detail | full detail | simpler meshes, then one stamped picture, shared by objects on top of each other |
| Light | sun | sun | sun, lamps and shadows baked at export, plus moving lamps |
| Flat sprites | yes | yes | yes, one stamp each, with the light of the place where they are |
| 3D sound | yes | yes | yes, up to 6 at a time, each one in a sprite of its own |

**[Crystal Seeker](https://scratch.mit.edu/projects/463553665)** (ggenije) is a game, not an engine, so there is no measure on the same geometry.

| In the project | In Atera |
|---|---|
| Asks at the start if the PC is slow or fast, and sets the quality | measures its own frames and adapts while playing (*Keep 30 FPS*) |
| Keeps lists of active objects and collision boxes around the camera | lists of solid objects by area, made at export, around each moving object |
| Letters of the HUD stamped as costumes | clones of a separate sprite, which run no blocks while nothing changes |
| Sky made of images | one stamped gradient that follows the horizon |
| Quads drawn as two triangles, sorted every frame | quads filled in one go, order from the tree |
| Round shadow under the player | the same, under every movable object and every sprite; lighter as it goes up |
| Coarser filling for far faces, with an outline to hide the gaps | not used: far objects are stamps, and near ones have no gaps |

## Credits
The design was informed by studying [Lunar 3D Engine](https://scratch.mit.edu/projects/701357596) by TheGoodGuy8000, [Interstellar 3D Engine](https://scratch.mit.edu/projects/923196031) by TheGoodGuy2000 and [Crystal Seeker](https://scratch.mit.edu/projects/463553665) by ggenije. No code or assets from them are included. Play uses Scratch's BSD-3 packages by the Scratch Foundation; Atera is not affiliated with Scratch.

MIT licence. The software inside the app is listed in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt), with its licences; `npm run licenses` writes that file again.
