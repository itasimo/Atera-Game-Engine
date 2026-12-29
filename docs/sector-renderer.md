# Renderer of Sector 3D

Rooms with different heights, seen from inside, as in Doom. The code of the game is `src/sector/runtime.js`, and the export is `src/sector/map.js` and `src/sector/bake.js`. [How Atera works](architecture.md) has the parts shared with Polygon 3D.

**It does not send a ray for each column.** Walls are known from their two ends, and all that is in between is found with sums.

```mermaid
flowchart TD
  subgraph Export
    R["Rooms drawn on the map"] --> C["Convex cells in a tree"]
    C --> E["Borders of each cell"]
    T["Textures"] --> S["Columns as lists of strokes"]
  end
  subgraph "Each frame"
    V["Visit cells, near to far,<br>through a window"] --> P["Portals: one more view"]
    P --> V
    V --> D["Paint cells, far to near"]
    D --> F["Floor and ceiling in rows"] --> W["Walls in columns"] --> H["Things"]
  end
  E --> V
  S --> W
```

## At export

### From rooms to cells
Rooms can overlap: the last one in the list wins, so a platform is a small room over a big one. The plane is cut along the borders between different rooms until each piece is convex and belongs to one room, or to solid rock. The cuts are a **BSP tree**: from anywhere, one test per cut gives the cells from near to far.

Each cell has its borders in order, so that each one ends where the next begins and a corner is turned only once. A border knows its length, its normal, where its texture starts and which cell is on the other side, or 0 for a wall.

Floor and ceiling heights are **not** in the cells. They are in the lists of the rooms, read in every frame, so a door or a lift is only a number that changes.

### Textures
All are 32 × 32 pixels. For each column the export writes a list of strokes: color, and where it ends. Runs of the same color are one stroke. There are also versions with 16 and 8 columns, for far walls, and equal columns are written once.

Rows that are the same along the whole width, like the joints between bricks, are taken out: the game draws them as one line along the wall.

An animated texture is one texture for each frame.

### Colors
Each color has 24 shades, from its own to the dark (or to the color of the haze). The shade is `light of the room + depth × constant`. Walls that look east and west are up to 2.5 shades darker, so corners can be seen.

## In the game

### 1. What can be seen
The camera is in one cell, with a window as big as the stage: columns −240 to 240, heights −180 to 180. The cells are walked from near to far. Each cell that has a window:
1. Turns the corners of its borders towards the camera and skips the borders seen from behind.
2. Cuts each border to the window. For what is left it writes `s = F / depth` at x = 0 and how much it changes for each pixel, and the same for the place on the texture multiplied by `s`. Both are straight lines on the screen, so one sum gives them at any column.
3. If there is a cell on the other side, the opening goes from the higher floor to the lower ceiling. Its columns and heights are the window of that cell. When a cell is reached twice, the window is the one that holds both.

The visit ends when no cell is waiting. **What is behind a wall costs nothing**, not even a test. A closed door is an opening without height.

Looking up and down moves the horizon instead of turning the picture, so walls stay vertical and a column has one depth.

### 2. Portals
A portal is a wall that shows, and leads to, another wall. It adds one more **view**: the camera is moved and turned as if the two walls touched, and its window is the part of the portal that is seen. The visit starts from the cells along the other wall. Up to 6 views in a frame, so a portal can show another portal. The two walls can have different directions and heights, but must have the same width.

### 3. Painting
Cells are painted from far to near. The ones of a portal come just before the cell where the portal is.

**Floors and ceilings** are horizontal lines, 6 px high. In a row all points have the same depth, so there is one color for each row. Where a row begins and ends comes from the borders of the cell, in one pass over them. The function for the ceiling is the same, upside down.

With a texture, a row is walked from one pixel of the picture to the next: all along a row a pixel of the screen is the same piece of world, so where the next border is comes from one addition. The pen changes color only where the picture does. The picture has 16, 8 or 4 pixels for each side, chosen so that one is about 12 px wide on the screen and not much lower than the row; farther away there is its mean color.

It is the most expensive thing in this renderer. On 6 random maps where every floor and every ceiling has a texture, without *Keep 30 FPS*, the median frame goes from 24 to 35 ms with textures on the walls too, and from 9 to 23 ms with plain walls. With *Keep 30 FPS*, 94% of the places stay under 33 ms, and the worst takes 36 ms (`node bench/variety.mjs 401 406 sector floors adapt`). A map without them costs what it did before.

 Where the other side is lower, the edge is followed by a line, because no wall will cover it. A strip lower than a row and a half is one line.

**Walls** are vertical lines, one for each column of 4 px. Every column takes its strokes from the list of its texture, and going down only changes y and color. The version depends on how high one tile looks:

| Height of a tile on the screen | Columns of the texture |
|---|---|
| above 112 px | 32 |
| 48 to 112 px | 16 |
| 12 to 48 px | 8 |
| below 12 px | none: one color for each step of light |

Height, depth and place on the texture go on by adding. When a wall is inside the window from top to bottom at both ends, a copy of the loop without any check is used. This and a shorter visit run 12 to 14% fewer blocks.

An opening is two pieces of wall, above and below it.

**Things** are stamps, painted with the cell they are in, from far to near. At export each picture is also cut into 6 vertical strips. When a thing sticks out into another cell, each strip is painted with the cell where it is, so a block or a corner in front hides only what is behind it. The other things are still one stamp.
- A step that is too high, or a low ceiling, does not cut a thing that is in front of it.
- Where two cells meet, one strip is painted twice if nothing is in front of it: the round columns of the wall behind would leave a line.
- JPEG pictures are not cut. They go with the cell that is painted last. Atera makes PNG when you import a picture.

On 16 random maps, points of a picture painted over what hides them went from 1.25% to 0.03%, with 0.6 to 1% more blocks (`node bench/things.mjs`).

Under everything there is a dot as big as the stage, in the color of the floor in the dark. If a pixel between two far borders is left out, nobody sees it.

## Moving around
Every cell has a list of the borders near it that can stop something: walls, and openings between rooms at different heights. A thing that moves is a circle. It is pushed out of the borders it cannot pass, and its floor is the highest one under the whole circle. Steps up to the height set in the script are climbed. Something that goes through a portal is moved and turned as the view is.

## Speed
Textures are what costs. The same four places, with textures and with plain walls:

| | Cell | Hall | Garden | Corridor |
|---|---|---|---|---|
| Plain walls | 4 ms | 19 ms | 13 ms | 13 ms |
| Textures | 14 ms | 32 ms | 26 ms | 24 ms |

*Keep 30 FPS* multiplies the width of columns, the height of rows and the distances of the smaller textures by `detail`, up to 3. See [How Atera works](architecture.md#keep-30-fps).

Tried and not used:
- Painting a wall in its main color and then only the pixels that differ: as slow, or slower.
- Closing openings one or two pixels wide: the wall that closes them costs like the room behind.

## Limits
- A room cannot be above another one.
- Things always face the camera.
- Many small rooms, pillars and platforms in view together are the slowest case: each one adds borders.
