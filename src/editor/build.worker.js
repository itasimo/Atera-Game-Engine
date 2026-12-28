// Lighting, LODs and compilation run here, so the editor stays responsive in big scenes.
import { tryExport } from '../engine/check.js';
onmessage = ({ data: { id, scene, quick, first } }) => postMessage({ id, ...tryExport(scene, { quick, first }) });
