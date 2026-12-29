# MCP server

An AI assistant that speaks the [Model Context Protocol](https://modelcontextprotocol.io) can make and change Atera projects: add objects and rooms, write scripts, **look at the scene from any point, play the game with the keys** and export it. It works on `.atera` files, with the editor open or closed.

## Connect it
The server is installed with the app, in the folder `mcp` beside `atera.exe`: you only need [Node.js](https://nodejs.org) (tried with version 24). To run it from this repository instead, run `npm install --ignore-scripts` once.

The steps below, with the right path already written and a button to copy them, are in Atera: *Editor Settings > MCP*. It also says if the server and Node.js were found.

**Claude Code**, in this folder: nothing to do. `.mcp.json` is already here, and Claude Code asks if you want to use it. From any other folder:

```
claude mcp add --scope user atera -- node "C:/path/to/Atera-Game-Engine/mcp/server.mjs"
```

**Claude Desktop** and other programs: add this to their file of MCP servers (in Claude Desktop, *Settings > Developer > Edit Config*), then open the program again.

```json
{
  "mcpServers": {
    "atera": { "command": "node", "args": ["C:/path/to/Atera-Game-Engine/mcp/server.mjs"] }
  }
}
```

Then ask for something, for example: *make a Polygon 3D game in D:/games/island.atera, where I collect 5 gems on an island with a lighthouse, then play it and show me how it looks.*

An assistant that has never seen Atera starts from the guide [first-game](first-game.md): the ideas, the language in one page, and two small games written as calls of these tools. A test runs all of them, so they always work.

## Tools
| Tool | What it does |
|---|---|
| `read_guide` | These pages, whole or one `section`, plus `catalogue` (meshes, textures, pictures, particles, actions, settings) and `api` (all of AteraScript) |
| `create_project` | A new file, empty or from an example |
| `read_project` | A summary, or everything about some things |
| `add_items` | Objects, rooms, portals, screens, levels, textures, sounds made of notes, materials, skies |
| `update_items` | Changes some values. Attached objects follow, and copies of a prefab stay the same |
| `remove_items` | Removes things, with what is attached to them |
| `write_script` | A script, put on some objects. Mistakes come back with line and column |
| `edit_script` | Changes a few lines of a script |
| `change_settings` | Sky, fog, sun, camera, rendering, controls on the screen |
| `import_file` | `.obj` with its `.mtl`, `.png`, `.wav`, `.as` |
| `check_project` | Compiles, and says what is wrong or how big the game is |
| `look_at_scene` | A picture from any point or, with `map`, the level from above with the names on it |
| `play_game` | Plays up to 60 seconds. Steps hold keys, walk to a point or an object (`go`), turn towards one (`face`), click a button by name (`click`) or put values in the game (`set`). Gives pictures, what `log()` wrote, the values of `game.`, how long the frames take and, with `cost`, which objects take the time |
| `export_game` | The `.sb3` for scratch.mit.edu |
| `undo_change` | Undoes the last change made by the server, up to 30 for each project |

Things are found by name, by `tag:Coin`, or with a star: `Tree *`. Some short ways to write them:

```json
{ "name": "Lamp post", "mesh": "cylinder", "pos": [4, 1.5, 0], "size": [0.2, 3, 0.2], "color": "#444444", "solid": true }
{ "light": { "range": 8, "color": "#ffd9a0" }, "pos": [4, 3.2, 0] }
{ "particles": "fire", "pos": [0, 0, 3] }
{ "character": { "name": "Mara", "pos": [2, 0.9, 5], "shirt": "#c8503c" } }
{ "name": "Hall", "rect": [0, 0, 12, 8], "ceiling": 4, "wall": "stone" }
```

## With the editor open
Save in the editor before you ask for something. When the file changes, the editor shows the new version within a couple of seconds, and *Undo* goes back. If there are changes that you have not saved, it asks which ones to keep.

## How it sees the game
`play_game` and `look_at_scene` export the project and run it in the real Scratch VM. There is no browser: a small program (`mcp/raster.mjs`) draws the lines, the stamps and the clones. So the pictures show what the engine draws, but:
- texts are in one simple font, sounds and videos are not played, and imported fonts are not there;
- the edge of a line can differ by a pixel from the one of Scratch;
- times are **estimates**, from the number of blocks and pen movements, at the prices of the PC used for the measures in the README. To be sure, try the game on scratch.mit.edu.

## What it can touch
- It writes only `.atera` and `.sb3` files, in the folders that the assistant names. Each one is written to the side first, so a project is never left half written.
- `create_project` never writes over a file. `export_game` replaces the `.sb3` with the same name.
- It reads the files that you ask to import. It never uses the network, and does not upload anything to Scratch.
- Your program asks you before each tool, if you want it to. `read_guide`, `read_project`, `check_project`, `look_at_scene` and `play_game` say that they only read.

## The protocol
Standard input and output, one JSON-RPC 2.0 message on each line, versions from 2024-11-05 to 2025-11-25. No packages besides the ones of the engine. Requests are answered one at a time, in order. The guides are also resources, at `atera://guide/<name>`. Code: `mcp/server.mjs` (tools and protocol), `mcp/project.mjs` (projects), `mcp/play.mjs` (the game), `mcp/raster.mjs` (the drawing). Try it by hand:

```
echo {"jsonrpc":"2.0","id":1,"method":"tools/list"} | node mcp/server.mjs
```
