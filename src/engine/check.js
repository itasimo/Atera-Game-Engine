// Build a project and say what is wrong with it, with the place: for the editor and for the MCP server.
import { exportSb3 } from './game.js';
import { doing } from './progress.js';
import { parseAteraScript } from '../lang/aterascript.js'; import { checkTypes } from '../lang/types.js';
const plain = (e, unit) => ({ unit: e.unit?.name || e.unit || unit, message: e.message, line: e.line, column: e.column || 0, start: e.start, end: e.end, crash: e.line ? null : e.stack });

/** @returns { problems: [{ unit, message, line, column }], result: { data, stats, baked } or null } */
export function tryExport(scene, opt) {
  const problems = []; doing('check');
  for (const [name, src] of Object.entries(scene.assets?.scripts || {})) try { parseAteraScript(src); } catch (e) { problems.push({ line: 1, ...plain(e, name), unit: name }); }
  if (!problems.length) problems.push(...checkTypes(scene.assets?.scripts));
  let result = null; if (!problems.length) try { result = exportSb3(scene, opt); } catch (e) { const p = plain(e); if (e.level != null && scene.levels) p.message = `[${scene.levels[e.level].name}] ${p.message}`; problems.push(p); }
  return { problems, result };
}
