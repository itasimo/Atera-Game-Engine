# Atera Game Engine

A desktop 3D game editor that exports to **vanilla Scratch** (not TurboWarp). Build a scene, script it in AteraScript, press Play, export an `.sb3` and upload it to scratch.mit.edu.

- **Editor**: viewport with gizmos, outliner, details, content browser, code editor with completion and live errors.
- **Play** runs the exported project in Scratch's own VM and renderer, so what you see is what the exported game does. A meter shows the time per frame against Scratch's 33 ms limit.
- **[AteraScript](docs/aterascript.md)**: a small text language for games, compiled to Scratch blocks.
- **Renderer**: pen based; fog, sky, collisions, HUD text, automatic LODs, rooms and objects behind walls skipped, near things drawn over far ones in the right order. OBJ/MTL import.
- **Lights**: sun, point lights and spotlights, with shadows and dark interiors, baked into static objects at export. Movable objects get lighter or darker from a baked light grid, and so does any object with *Bake light* turned off. Lights set to *Movable*, or moved by a script, work in real time: they can move, blink, dim and change color, and walls stop them. Their shadows are approximate, worked out per area of the level, and movable objects do not cast any.

Only *Polygon 3D* projects exist today. *Sector 3D* (Doom-style rooms) is planned.

## Run
```
npm install --ignore-scripts
npm run dev            # editor in a browser, http://localhost:5173
npm run tauri dev      # desktop app (needs Rust)
npm run tauri build    # builds the .exe
npm test
```
On Windows without Visual Studio, use the GNU toolchain: `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu` with a MinGW gcc on PATH.

## Drawing order
Scratch has no depth buffer, so what is far must be drawn first. At export Atera builds a tree of planes that keep the static objects apart (a BSP tree). During the game, one test per plane gives their order from wherever the camera is, and each movable object is placed in the same tree.

Compared with a real depth buffer over 60 views, the share of wrong pixels went from 1.34% to 0.09% in the House and from 0.10% to 0.00% in Coin Island. Sorting faces by distance, as before, went wrong where long walls, floors and roofs meet. The House's roof was also raised by 8 cm, so that it no longer cuts into the walls.

It is still approximate, sorted by the distance of each face, for:
- objects that go through each other by more than 0.35 units, and hollow or concave meshes: split them into simple parts where it matters;
- large groups of small scattered objects, such as a forest, where it is faster and looks the same;
- movable objects that are long, because only their centre decides their place.

## Speed
Median ms per frame, same mesh and camera, measured with `bench/` on one PC in the Scratch VM. Lower is better; numbers vary by computer and scene.

| Scene | Reference engine | Atera (movable) | Atera (static) |
|---|---|---|---|
| 644 triangles, scratch-vm 5.0.300 | Lunar 37.5 | 20.1 | 19.1 |
| 644 triangles, scratch-vm 3.0.0 | Lunar 50.3 | 27.3 | 25.6 |

These figures were taken without baked light. Two more, same PC, scratch-vm 3.0.0: a forest of 120 trees takes 220 ms without LODs and 97 ms with them; the House example takes 15 ms with flat light and 30 ms with lamps and shadows, because of the extra faces.

Skipping what walls hide, worked out during export (scratch-vm 5.0.300, same PC): 16 furnished rooms 41 → 31 ms, House seen from behind 22 → 11 ms, House seen from the front, where most of it is in view, 22 → 21 ms.

The same check on every single face (scratch-vm 5.0.300, same PC, median of 40-50 frames): for each part of the level the export keeps a list of the faces that can be seen from there, and the game visits only those. House 22.7 → 16.5 ms, inside the House 12 → 9.8 ms. The price is a longer export: about 7 s for the House.

Far objects, static and movable, are drawn as one stamped costume. At export each kind of object is drawn from 16 directions and 3 heights (8°, 35° and 62° from above); similar objects share the pictures. In the game a few blocks work out the direction, the height, the position and the size. Same PC and VM: the forest 72 → 24 ms, Coin Island 18.8 → 16 ms. Near objects stay on the pen: a stamp can only be turned and scaled evenly, so it cannot follow a face in perspective.

The costumes have readable names (`Coin 45° from 35° above`), but the game picks them by number: in a test with 193 costumes, building the name and letting Scratch look for it took 2.9 µs, the number 0.25 µs. Distance is not in the name because the costumes are vectors, so one picture works at every size.

*Keep 30 FPS* (World Settings > Rendering, on by default): the game times its own frames. When one gets close to the 33 ms that Scratch allows, simpler meshes and pictures are used nearer to the camera, and they go back when there is time. On a test game, a forest of 120 solid trees with 6 moving enemies and three lines of text, the strongest setting takes 27.5 → 21.6 ms.

The sky is one stamp. Texts, rectangles and bars are clones of a second sprite, *HUD*, in front of the picture: each frame the game only compares what the scripts want to show with what is already there, and wakes up the clones that differ. A screen with four texts, two bars and a box takes about 800 blocks per frame, instead of 2,600 with stamps and pen. `watch("FPS", round(fps))` shows a value in a normal Scratch variable box. Moving objects only check collisions with the solid objects around them, from lists made at export. Stamps and collisions together, same PC and VM: the test game 32 → 26.6 ms, Coin Island 15.7 → 14.8 ms, House unchanged.

A moving lamp that changes every frame adds roughly 2 to 5 ms, depending on how many faces it reaches (Coin Island 17 → 21 ms). One that stands still costs almost nothing.

Not used: several sprites drawing in parallel. Scratch runs them one after another, so the same work took 172 ms with one sprite and 174 ms with eight.

How: whole-object culling, back faces rejected in object space before projection, a prepared tree for the drawing order instead of sorting every face, colors precomputed per material, and fewer pen strokes per polygon.

## Credits
The design was informed by studying [Lunar 3D Engine](https://scratch.mit.edu/projects/701357596) and its successors by TheGoodGuy8000. No code or assets from them are included. Play uses Scratch's BSD-3 packages by the Scratch Foundation; Atera is not affiliated with Scratch.

MIT licence.
