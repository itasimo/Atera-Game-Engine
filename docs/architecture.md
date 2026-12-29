# How Atera works

Atera turns a project into one Scratch project, an `.sb3` made only of normal blocks. This page explains the parts that both types of project share: what Scratch costs, what happens at export, the compiler, the loop of a game and how it adapts to the computer.

- [Renderer of Polygon 3D](polygon-renderer.md)
- [Renderer of Sector 3D](sector-renderer.md)
- [Kinds of objects](objects.md): what each one becomes, and what it costs
- [AteraScript](aterascript.md): the language
- [MCP server](mcp.md): let an AI assistant work on a project

The times on these pages come from the README, where each one is with the PC, the scene and the version of Scratch it was measured on.

## What Scratch costs
Scratch has no depth buffer, no triangles and no pixels to write. A picture is made of three things: lines of the pen, stamps of costumes, and clones. Blocks run one at a time in an interpreter, and at 30 FPS a frame has 33 ms.

The estimates of `bench/variety.mjs` use these prices, measured on one PC:

| Thing | Price |
|---|---|
| A block | 0.000145 ms, so 7,000 blocks are about 1 ms |
| A movement with the pen down, or a pen down | 0.0045 ms, like 31 blocks |
| A stamp | about four pen movements in these estimates |
| A frame that does nothing | 1 ms |

Nearly every choice follows from two facts:
1. **The number of blocks decides the time.** So the export works out all that does not depend on the player, and writes it in lists. Reading an item of a list is one block, whatever it took to compute.
2. **The size of a line does not matter, the number of lines does.** One thick line costs like a thin one. So big shapes are filled with few wide lines.

Not used: several sprites that draw at the same time. Scratch runs them one after the other, and the same work took 172 ms with one sprite and 174 ms with eight.

## From a project to a game
```mermaid
flowchart LR
  P[".atera project"] --> E["on export runs:<br>values, objects, pictures"]
  E --> C["Settings without code<br>become scripts"]
  C --> S["Copies for spawn()"]
  S --> B["Bake: geometry, light,<br>order, visibility"]
  B --> K["Compile engine + scripts"]
  K -- "a script moves a<br>static object" --> B
  K --> W["Write lists, costumes,<br>sprites"]
  W --> F[".sb3"]
```

| Step | File | What it does |
|---|---|---|
| Levels | `engine/levels.js` | Each level is a scene with its own objects and settings |
| Early code | `engine/atexport.js`, `engine/raster.js` | Runs the `on export` of the scripts with an interpreter in JavaScript, on a copy of the project, and draws its pictures. Then the code is taken out of the scripts, with the functions that only it uses |
| Cameras | `engine/camera.js` | Each camera becomes a script; the film of a cutscene becomes lists |
| Components | `engine/components.js` | Movements, triggers, colors, state machines and properties become AteraScript |
| Copies | `engine/spawn.js` | Finds the names in `spawn("…")` and adds copies that are switched off |
| Bake | `engine/bake.js`, `sector/bake.js` | Everything that can be known before the game starts |
| Compile | `compiler/compile.js` | Engine and scripts to blocks |
| Pack | `compiler/sb3.js` | Project file, costumes and sounds in a zip |

**Static or movable is decided by the scripts too.** The compiler notes every object that a script moves, hides or colors. If one of them was static, it is promoted to movable and the level is compiled again, up to four times. So an object that is really still gets all the work done at export, without the user having to know which ones are.

**A final pass finds what walls hide.** It is the slowest one, so Play and *Check* skip it (`quick`). Light, visibility and reach of the moving lamps are kept for the last 12 different scenes: changing a script does not light the level again.

## The compiler
The engine itself is written in a small dialect of JavaScript (`engine/runtime.js`, `sector/runtime.js`), and AteraScript is parsed to the same tree. Both go through the same compiler. `$name(...)` is one Scratch block, and `$at` and `$put` read and write an item of a list.

What it does to run fewer blocks:
- **Constants are folded and branches that cannot happen are removed.** Every part of the engine is behind a constant: `TEX`, `DYN`, `PVS`, `PARTS`, `ZONES`… A game without particles has no block about particles.
- **Functions marked `"inline"` are written in place.** Calling a custom block costs time, and arguments that are constants disappear: `faces(..., border = false)` is a loop with no border check in it.
- **One copy of a script for each object.** `self` is a number known at export, so `self.x` is "item 12 of oX".
- **Loops that count become *repeat* or *for each*.** *For each* counts from 1 by itself, with no block to add 1.
- **Conditions are nested `if`s.** Scratch works out both sides of its *and*, while nested ones stop at the first that is false.
- **Every function runs without screen refresh**, so a frame is never seen half drawn.
- **Costumes are chosen by number.** A number typed in the block is a text for Scratch, which then looks for a costume with that name, so numbers are kept in variables: 0.25 µs instead of 2.9.
- **The pen color is a number**, not a text: `red * 65536 + green * 256 + blue`. With a value above 24 bits the rest is how opaque it is.

Lists that differ from level to level are written one after the other in a long list, and the part of a level is copied when it begins.

## The loop of a game
Each frame, in the sprite *Game*:
1. `dt`, `time`, `fps` and the keys.
2. Scripts: `on update` of every object that is in the game. The ones of a zone are together behind one test.
3. Sound, camera and colors that change.
4. `render()`: the 3D picture. While a menu stops the game it is not run, and the old picture stays.
5. Texts and bars: only what changed is sent to the clones of the sprite *HUD*.
6. The time that this frame took, to decide the detail of the next one.

The sprite has an infinite size, given by `1 / 0` while its costume is empty. That way Scratch never stops it at the border of the stage, and no movement needs a check.

## Keep 30 FPS
The same scene can take 5 ms on one computer and 40 on another. So a game measures itself, and draws less when it is late. There are two numbers:

| | At 1 | Going up |
|---|---|---|
| `grain` (Polygon 3D with textures) | all the lines of the textures | fewer lines, up to 8: none |
| `detail` | all the detail | Polygon 3D, up to 2.4: things count as farther than they are, so they become simpler models and pictures sooner. Sector 3D, up to 3: columns and rows are wider |

**After each frame.** `load` is the time of the *faster* of the last two, so that one hiccup of the browser changes nothing.
- Above 28 ms: `grain`, and when that is at its end `detail`, is multiplied by `load / 26`. One step is about enough, because the time is nearly in proportion.
- Below 25 ms: detail comes back first, then textures, by 0.4 to 0.5% for each ms that is left, so nobody sees a jump.
- Polygon 3D, ten frames in a row above 28 ms with `detail` at its end: `strain` goes to 40, and static objects use a version without the cuts made for the light (`oRough`). When `detail` is back at 1 and a frame takes less than `rest`, it goes down by 0.2 a frame, and under 10 the shadows are back. `rest` is 22 ms the first time, and 4 less each time the shadows had to go again, down to 10: the cuts can take up to half of a frame, and the shadows must not come and go.
- If the camera turned more than 1.5° in this frame, `load` counts 10% more.

**During a frame**, when it is known what is in view and nothing is painted yet, this same frame can get simpler:
- Polygon 3D with textures looks at the clock. If finding what is in view took at least 1 ms more than in the last frame, painting will too: twice the difference is added to `load`.
- Sector 3D counts the borders in view. A frame takes about as long as 56 borders plus those in view, which explains four fifths of the differences between frames.

**Particles have their own measure**, taken in the first frames of the game. See [Emitters](objects.md#particle-emitters).

It is one option, in *World Settings > Rendering*. Turning it off removes all of its blocks.

## How it is measured
- `node bench/variety.mjs 401 408 adapt turn` makes random games and counts blocks and pen movements in the real Scratch VM, so the result does not depend on what else the PC is doing. Add `sector` for the other type. The numbers are the seeds: use some that were never looked at.
- `node bench/particles.mjs` does the same for each ready-made emitter.
- `bench/index.html` measures the time in a browser, with the renderer of Scratch.
- The tab Performance of the editor (`src/editor/profile.js`) says where the time of each frame goes. In the engine, `$phase('walls', s)` names the block that comes after it, and adds no block to the export: the compiler gives the list of the named blocks beside the project. While the tab is open, the player reads the clock when the VM gets to one of them, in one frame of three. The other two say how long a frame takes without measuring, and the numbers are scaled to that.
- `node bench/same.mjs save <folder>` before a change of the Polygon engine, `node bench/same.mjs check <folder>` after it: do 7 example games and 16 random ones paint the same? It compares every movement of the pen, color and stamp, with movable boxes put through walls and in front of the camera. An optimisation has to give the same pictures.
- `npm test` compiles small programs and games, runs them in the Scratch VM and compares the results.
