// Lighting, LODs and compilation run here, so the editor stays responsive in big scenes.
import { exportSb3 } from '../engine/game.js';
import { parseAteraScript } from '../lang/aterascript.js';
const plain = (e, unit) => ({ unit: e.unit?.name || e.unit || unit, message: e.message, line: e.line, column: e.column || 0, start: e.start, end: e.end, crash: e.line ? null : e.stack });
onmessage = ({ data: { id, scene, quick, first } }) => {
  const problems = [];
  for (const [name, src] of Object.entries(scene.assets.scripts)) try { parseAteraScript(src); } catch (e) { problems.push({ line: 1, ...plain(e, name), unit: name }); }
  let result = null; if (!problems.length) try { result = exportSb3(scene, { quick, first }); } catch (e) { const p = plain(e); if (e.level != null && scene.levels) p.message = `[${scene.levels[e.level].name}] ${p.message}`; problems.push(p); }
  postMessage({ id, problems, result });
};
