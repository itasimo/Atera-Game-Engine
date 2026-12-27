# Atera Game Engine

A desktop 3D game editor that exports to **vanilla Scratch** (not TurboWarp). Build a scene, script it in AteraScript, press Play, export an `.sb3` and upload it to scratch.mit.edu.

- **Editor**: viewport with gizmos, outliner, details, content browser, code editor with completion and live errors.
- **Play** runs the exported project in Scratch's own VM and renderer, so what you see is what the exported game does. A meter shows the time per frame against Scratch's 33 ms limit.
- **[AteraScript](docs/aterascript.md)**: a small text language for games, compiled to Scratch blocks.
- **Renderer**: pen based; fog, sky, collisions, HUD text, automatic LODs, rooms and objects behind walls skipped. OBJ/MTL import.
- **Lights**: sun, point lights and spotlights, with shadows and dark interiors, baked into static objects at export. Movable objects get lighter or darker from a baked light grid. Lights set to *Movable*, or moved by a script, work in real time: they can move, blink, dim and change color, and walls stop them. Their shadows are approximate, worked out per area of the level, and movable objects do not cast any.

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

## Speed
Median ms per frame, same mesh and camera, measured with `bench/` on one PC in the Scratch VM. Lower is better; numbers vary by computer and scene.

| Scene | Reference engine | Atera (movable) | Atera (static) |
|---|---|---|---|
| 644 triangles, scratch-vm 5.0.300 | Lunar 37.5 | 20.1 | 19.1 |
| 644 triangles, scratch-vm 3.0.0 | Lunar 50.3 | 27.3 | 25.6 |

These figures were taken without baked light. Two more, same PC, scratch-vm 3.0.0: a forest of 120 trees takes 220 ms without LODs and 97 ms with them; the House example takes 15 ms with flat light and 30 ms with lamps and shadows, because of the extra faces.

Skipping what walls hide, worked out during export (scratch-vm 5.0.300, same PC): 16 furnished rooms 41 → 31 ms, House seen from behind 22 → 11 ms, House seen from the front, where most of it is in view, 22 → 21 ms.

Far static objects drawn as one stamped costume (up to 12 views each, chosen automatically), scratch-vm 5.0.300, same PC: the forest 72 → 27 ms, Coin Island 18.8 → 17.3 ms. Near objects stay on the pen: a stamp can only be turned and scaled evenly, so it cannot follow a face in perspective.

A moving lamp that changes every frame adds roughly 2 to 5 ms, depending on how many faces it reaches (Coin Island 17 → 21 ms). One that stands still costs almost nothing.

Not used: several sprites drawing in parallel. Scratch runs them one after another, so the same work took 172 ms with one sprite and 174 ms with eight.

How: whole-object culling, back faces rejected in object space before projection, linked-list depth buckets instead of a comparison sort, colors precomputed per material, and fewer pen strokes per polygon.

## Credits
The design was informed by studying [Lunar 3D Engine](https://scratch.mit.edu/projects/701357596) and its successors by TheGoodGuy8000. No code or assets from them are included. Play uses Scratch's BSD-3 packages by the Scratch Foundation; Atera is not affiliated with Scratch.

MIT licence.
