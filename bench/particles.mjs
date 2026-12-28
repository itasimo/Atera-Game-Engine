// What an emitter costs: node bench/particles.mjs. Counts blocks and pen movements of the real Scratch VM, with the prices of bench/variety.mjs.
import { exportSb3 } from '../src/engine/game.js'; import { loadVM } from '../tests/helpers.js'; import { blankGame } from '../src/engine/templates.js'; import { blankLevel as blankSector } from '../src/sector/levels.js'; import { preset, PARTICLES } from '../src/engine/particles.js';
const COST = { block: 0.000145, move: 0.0045 };
export const emitter = (p, o = {}) => ({ id: 'p' + Math.random(), name: 'Emitter', tag: '', mesh: 'empty', picture: 'none', x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, mobility: 'static', visible: true, scripts: [], ...o, particles: p });
/** slow: Keep 30 FPS is on, and the clock is the one of a computer this many times slower than the PC of the prices. */
export async function measure(g, frames = 40, warm = 60, slow = 0) {
  g.settings = { ...g.settings, render: { ...g.settings.render, adapt: slow > 0 } }; const vm = await loadVM(exportSb3(g).data), rt = vm.runtime, P = rt._primitives, dots = []; let blocks = 0, moves = 0, down = false, start = 0, now = 0, pen = {}, T;
  const cost = () => blocks * COST.block + moves * COST.move, spent = () => cost() - start;
  for (const k in P) { const f = P[k]; P[k] = function (a, u) { blocks++; if (k === 'motion_gotoxy') { moves += down; pen.x = +a.X; pen.y = +a.Y; if (down) dots.push({ ...pen, line: true }); } else if (k === 'pen_penDown') { down = true; moves++; dots.push({ ...pen }); } else if (k === 'pen_penUp') down = false; else if (k === 'pen_stamp') { moves += 4; dots.push({ ...pen, stamp: true, costume: u.target.currentCostume, scale: pen.scale }); } else if (k === 'pen_setPenSizeTo') pen.size = +a.SIZE; else if (k === 'pen_setPenColorToColor') pen.color = +a.COLOR; else if (k === 'looks_setsizeto') pen.scale = +a.SIZE; else if (k === 'looks_seteffectto' && a.EFFECT !== 'BRIGHTNESS') pen.ghost = +a.VALUE; else if (k === 'pen_clear') { dots.length = 0; rt.requestRedraw(); } return f.call(this, a, u); }; }
  P.sensing_dayssince2000 = () => 9000 + (slow ? Math.floor(now + spent() * slow) : now) / 864e5; for (const t of rt.targets) t.blocks.resetCache(); vm.greenFlag(); T = rt.targets.findLast(t => !t.isStage && t.isOriginal); const V = Object.fromEntries(Object.values(T.variables).map(v => [v.name, v]));
  const step = () => { start = cost(); rt._step(); now += Math.max(1000 / 30, slow && spent() * slow + 1); start = cost(); }; for (let i = 0; i < warm; i++) step(); const b = blocks, m = moves; for (let i = 0; i < frames; i++) step();
  return { blocks: (blocks - b) / frames, moves: (moves - m) / frames, ms: ((blocks - b) * COST.block + (moves - m) * COST.move) / frames, dots: dots.slice(), V, vm, step, all: () => dots };
}
if (process.argv[1].endsWith('particles.mjs')) {
  const f = v => v.toFixed(2).padStart(7);
  for (const sector of [false, true]) for (const far of sector ? [4] : [3, 12, 60]) {
    const base = () => { const g = sector ? blankSector() : blankGame(); g.settings = { ...g.settings, camera: { ...g.settings.camera, x: 0, y: 1.6, z: -far, yaw: 0, pitch: 0 } }; g.objects = []; if (sector) g.map.rooms = [{ ...g.map.rooms[0], points: [[-20, -20], [20, -20], [20, 20], [-20, 20]] }]; return g; }, none = await measure(base(), 10);
    for (const k in PARTICLES) { const g = base(); g.objects = [emitter({ ...preset(k), every: k === 'explosion' ? 0.8 : 0 })]; const r = await measure(g); console.log(sector ? 'sector ' : 'polygon', String(far).padStart(3), k.padEnd(10), 'drawn', String(r.dots.filter(d => !d.line).length - none.dots.length).padStart(4), 'blocks', f(r.blocks - none.blocks), 'ms', f(r.ms - none.ms)); }
  }
}
