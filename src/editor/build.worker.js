// Lighting, LODs and compilation run here, so the editor stays responsive in big scenes.
import { tryExport } from '../engine/check.js';
import { watched } from '../engine/progress.js';
onmessage = ({ data: { id, scene, quick, first, tell } }) => { const go = () => tryExport(scene, { quick, first }); postMessage({ id, ...(tell ? watched(doing => postMessage({ id, doing }), go) : go()) }); };
