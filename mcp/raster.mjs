// The drawing of the engine (src/engine/raster.js), with files as Buffers.
export * from '../src/engine/raster.js';
import * as R from '../src/engine/raster.js';
const buffer = f => (...a) => Buffer.from(f(...a));
export const encodePng = buffer(R.encodePng), pngOf = buffer(R.pngOf);
