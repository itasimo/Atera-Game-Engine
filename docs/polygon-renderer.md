# Renderer of Polygon 3D

A free camera, meshes, lights, shadows and textures, drawn with the pen and with stamps. The code of the game is `src/engine/runtime.js`, and the one of the export starts from `src/engine/bake.js`. [How Atera works](architecture.md) has the parts shared with Sector 3D.

```mermaid
flowchart TD
  subgraph Export
    G["Geometry in the world,<br>quads, blocks, simpler versions"] --> L["Light and shadows"]
    L --> O["Tree of planes"]
    O --> V["What is seen from where"]
    V --> I["Pictures of far objects"]
  end
  subgraph "Each frame"
    A["Walk the tree, near to far"] --> C["Skip what is out of view,<br>far or hidden"]
    C --> F["Faces that look at the camera,<br>corners projected"]
    F --> Q["Queue"]
    Q --> D["Paint, far to near"]
  end
  I --> A
```

## At export

### Geometry
1. Triangles on the same plane that make a convex quad are joined (`mergeQuads`). A quad is one face to test and to fill instead of two.
2. Corners of static objects are written in the world, so the game never turns or moves them. Corners are shared between faces and projected once.
3. Faces are cut to at most 8 units (*maxFace*), except in layer 0. Pieces of a face inside another solid object are removed if what is left is still one face. What is under a sea (a flat plane of layer 0, with nothing solid or moving under it) is removed too.
   - Layer 0 is painted before the rest, so it could never hide the posts of a jetty that go down beyond its edge. When its floors are convex solids that nothing goes deep into (0.35 units), the export puts them in the same tree as the other objects, and only the sea is still painted first.
4. Every face keeps its plane `n · p = d`, and big static objects are cut into blocks, 10 units wide or more, 48 at most. Each block is checked, sorted and simplified by itself.
5. Quads on the same plane with corners of their own become a *group*, where one test decides for all of them. It is done only when it pays: `17 × faces + 52 × 0.4 × corners > 45 + 52 × corners shared with others`, in blocks.

### Light
`light.js`. Static faces get their final color here, so in the game light costs nothing.

For a point `p` of a face with normal `n`, and for each of red, green and blue:

```
light = ambient × (indoor + (1 − indoor) × sky)          how open the place is
      + (1 − ambient) × sun color × (wrap × sky + direct)  direct only if no wall is in between
      + Σ lamps: intensity × (1 − (r/range)²)² × cone × max(0, n · direction) × color
```

- `sky` is how much of 24 directions is free, weighted by the angle. Rays towards the ground are mirrored upwards, because sunlit ground lights walls too.
- Shadows are rays in a tree of boxes (`bvh.js`) over all the static triangles.
- A face takes the average of up to 20 × 20 points.

**Faces are cut where light changes.** All faces start whole. The one with the highest score, `deviation × √area × √length`, is cut in half across its longest side, again and again, until the budget ends (*Baked light*, 80 cuts normally). The bright spot of a lamp in the middle of a big floor also counts, or the average would hide it. In the end, cuts that made no visible difference are undone. Textured faces are cut only between one tile and the next.

**Light for what moves.** A grid of up to 2,500 cells has a brightness and a direction in each one. A movable object takes the ones of its cell, one quarter closer at each frame.

### Colors and fog
All colors of the game are in one list, `ramp`. A place in it is `material + shade + fog step × 20`:
- 20 shades: 4 darker than the ambient light, for closed rooms, and 16 from ambient to full sun. Colors that are already lit share one block of 20.
- 8 steps of fog. A face has one step, for its distance. A floor with a face wider than the view, such as a sea, has none: one color would be wrong nearly everywhere, and change when the camera turns.

So the color of a face, with its fog, is one sum and one item of a list.

### Drawing order
What is far must be painted first. Sorting by distance goes wrong when a long wall meets a small thing, so `order.js` builds a **BSP tree**: planes that keep the static objects apart.
- At each step it tries the sides of the objects, and the planes of their faces if those are not enough. The best one splits the list evenly. Objects can stick out by 0.06 units freely, and by 0.35 at a price.
- Pieces of a convex shape that are all on the outside of each other need no plane: they never cover one another.
- 8 to 80 small things that are apart, right on top of each other like leaves on a trunk, or so much inside each other that no plane divides them, stay together and are sorted by distance. A plane for each one would cost more.
- When no plane works, up to 24 objects are compared in pairs during the game, in the way described below for movable ones.

Compared with a real depth buffer over 60 views, wrong pixels went from 1.34% to 0.09% in the House, and from 0.10% to 0.00% in Coin Island.

### What walls hide
`visibility.js` makes a **potentially visible set**:
1. The level is divided into up to 900 cells, at least 1.25 units wide.
2. From 9 points of each cell, 400 rays in all directions find the big faces, and rays to points of each face find the others.
3. What a neighbour cell sees and this one does not is looked at again, from 16 more points.
4. For each cell the export writes which entries of the tree have something to draw, and for each object the list of its faces and of the corners those faces need.

If less than 7% of the faces would be saved, none of this is written. Rays can miss a thin gap: turn off *Skip hidden objects* if something disappears.

16 furnished rooms went from 41 to 31 ms, and the House from 22.7 to 16.5 ms with the lists of single faces.

### Simpler versions
| On the screen | Drawn as |
|---|---|
| Radius above 48 px | the mesh |
| 48 to 28 px | 45% of the triangles |
| below 28 px | **one stamp**, if the object is less than 12 units in radius |
| below 18 px, without a picture | 15% of the triangles |
| below 0.8 px | nothing |

- Simpler meshes come from quadric error edge collapse (Garland and Heckbert, 1997), which keeps borders and changes of color in place. The light of each new face is the one of the nearest old one.
- The stamp is a vector picture of the lit object, from 16 directions and 3 heights (8°, 35° and 62° above). Similar objects share the pictures, 400 at most in a level.
- Static things on top of each other, like a trunk and its leaves, share one picture.
- Up to six neighbours have a sphere around all of them, tested once.

A forest of 120 trees went from 72 to 24 ms with the stamps.

## In the game
The camera has a yaw and a pitch, and never tilts sideways, so the first row of its matrix has no height in it. Rows are already multiplied by the focal length `F = 240 / tan(fov / 2)`:

```
x' = (m1·x + m3·z) / depth        depth = m7·x + m8·y + m9·z
y' = (m4·x + m5·y + m6·z) / depth
```

Because it never tilts sideways, `y'` needs only the height and the depth, which is known already: `y' = y·F/cos(pitch) / depth − F·tan(pitch)`. All corners use this, except those of movable objects that are tilted.

### 1. Order: `arrange`
Each movable object goes down the tree, one test per plane, to the place where all of it is, or to a plane that goes through it. In that case its centre is not enough: the centre of a player behind a low wall can be higher than the wall. So `between` compares its box with those of the objects on both sides of the plane.
- If two boxes are apart along an axis, only the one on the side of the camera can cover the other. If they are not apart along any, the side where they are least inside each other decides; for a ramp or a turned box, one of its real sides.
- The object goes after all that covers it and before all that it covers. If the tree has two of those the other way round, the ones that cover it are moved too.

In 540 random views of 12 random maps, and in 480 of six example games, the pixels wrong because of a movable box went from 1.1% of the screen in the worst view to less than 0.1% (`node bench/movers.mjs`). It costs 0 to 2% more blocks, 5% in Villages, which has many movable objects.

Where at least two movable objects are in the same place of the tree and one of them is long (more than 1.6 units, and more than twice as long as it is wide), their faces are no longer sorted together by distance: the objects are compared in pairs too. In 200 random views full of long crates, the pixels in the wrong order went from 0.13% to 0.001% of the screen on average, and from 2.5% to about 0.1% in the worst view.

 Then the tree is walked with a stack, the side of the camera first. The result, `todo`, is all the objects from near to far. On the way it drops:
- parts of the tree that the current cell cannot see (one item of a list);
- parts of a zone that is away;
- groups of six or more objects whose sphere is out of view;
- rows, joined objects and single ones that are out of view. If they are far, the stamp is ready here and their faces are never touched.

### 2. Objects
For each one, in this order: in front of the camera, nearer than the end of the view, bigger than a pixel, inside the left and right sides, inside top and bottom. All of it is with a sphere of radius R: it crosses the side border if `|x| − R·√(F² + 240²) > 240·depth`. Objects that do not touch a border need no more checks for their single faces.

**Static ones** use the camera matrix as it is. In the visible sets, corners that are one above the other are in pairs: across and away are found once for both. If the camera is where it was in the last frame, corners that were already found are used again (`oAt`, `view`). While it is still, detail does not come back for the first 90 frames, or it would go away again as soon as the camera moves. **Movable ones** have one matrix that joins theirs and the one of the camera. The eye and the light are brought into the space of the object, so that the test of a face stays the same one.

### 3. Faces
- `n · eye > d`: does it look at the camera? It comes before anything else. For a list of the visible set, corners of the other faces are not even projected.
- A face whose corners are all beyond the same border is dropped.
- Faces that touch the near plane, or go more than 900 px away, are cut against the view first. Only objects nearer than their own radius can have them. Corners are counted by side: a side with none outside is skipped, one with all of them outside drops the face.
- Light of movable ones: `material + brightness + n · light`, a place in the ramp.

### 4. Queue
Faces of one convex object never cover each other, so they go straight into the queue. Hollow meshes, and objects in the same place of the tree, go through **450 buckets by distance**, in a logarithmic scale: near and far have the same relative precision. The bucket comes from a table of 20,001 distances, without a logarithm. Buckets are linked lists, so nothing is ever compared or moved.

### 5. Painting
The queue is read backwards.

**Triangles.** The largest circle inside is one dot of the pen. Then a ring near the border covers what is left at the corners, and thinner ones follow until less than a pixel remains. If θ is half of the sharpest angle, each ring is `k = (1 − sin θ) / 2` times the one before. With that number the inner side of a ring just touches the round corner of the last one: no gaps, and no lines wasted.

**Quads** are the same, with four corners. The corners of a ring move along the bisectors, found with the cotangent of the half angles. A quad that is too long for this is painted as two triangles, and a tiny one is one ring.

This takes 1,687 lines instead of 3,198 on the demo mesh of Lunar 3D, and 1,256 instead of 1,705 on the one of Interstellar 3D.

**Stamps** are a movement, a costume, a size and a stamp. Fog is their transparency.

## Textures
The pen cannot put a picture on a tilted face. So a texture is **the main color plus straight lines** (`texture.js`): a line stays straight in perspective, and only its two ends are projected.

At export:
- The picture becomes rectangles of one color, without the main one. Each one is a line as thick as the rectangle.
- Three versions: the 44, 14 or 5 lines that can be seen best. For imported pictures they are up to 110, 30 and 8, from versions of 32, 16 and 8 pixels.
- Tiles are cut at the border of the face. Tiles with the same shape share their lines.
- Up to 4 × 4 tiles make a bigger piece, with lines that go on joined.

In the game, how much of the screen a pixel of the texture covers is `K / depth³`, where K is a constant of the face. One comparison tells which version a tile needs, or if it needs none. Tiles that face the camera, where perspective cannot be seen, are drawn without a division for each end. A line close to the main color is left out sooner than one that stands out.

Animated textures have the lines of all their frames, and only the place where the reading starts changes. A texture that is all one color becomes that color, and costs nothing.

## Lights that move
`moving.js`. At export, for each cell of the level: which faces a lamp in that cell can reach, and how much of it walls hide. The game visits those only, and **only when a lamp has changed**. The light is added to the baked color as a number, because `red × 65536 + green × 256 + blue` can be summed if no channel goes over 255. A list remembers how much room each face has left.

Fading with distance is a table of 200 values by `(r / range)²`, with no square root. Near the lamp, objects use a version with smaller faces. A lamp that changes in every frame takes 2 to 5 ms.

## Collisions
Solid static objects are in a grid seen from above, and each cell also has the ones that are up to 2.5 units away. Something that moves looks at those, plus the solid ones that can move. Movement is solved one axis at a time, so it slides along walls. Shapes are boxes, plus up to 8 slanted sides for ramps and turned boxes. Things with more sides count as the box around them.

The ways of `walkTo()` are described in [Objects](objects.md#finding-the-way).

## Limits
- About 700 visible faces near the camera. A slower computer has room for less.
- The order is approximate for objects that go through each other by more than 0.35 units and for hollow meshes.
- Shadows of movable objects are round.
- Baked light has steps between a face and the next: the pen cannot shade a face.
