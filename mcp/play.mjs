// Runs an exported game in the real Scratch VM, without a window: what it shows, what it says and how much work each frame is.
import { createRequire } from 'node:module';
import { unzipSync, strFromU8 } from 'fflate';
import { Canvas, useFont } from './raster.mjs';
import { STROKES } from '../src/engine/font.js';
useFont(STROKES);

// ms for a block and for a movement of the pen, on the PC of the measures in the README
const COST = { block: 0.000145, move: 0.0045, base: 1 };
const KEYS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', space: ' ', enter: 'Enter' }, keyOf = k => KEYS[String(k).toLowerCase()] || String(k);
let Machine = null;
function machine() {
  if (Machine) return Machine; const require = createRequire(import.meta.url);
  try { Machine = { VM: require('scratch-vm'), Storage: require('scratch-storage') }; try { require('minilog').disable(); } catch { /* it only writes messages */ } return Machine; } catch { throw new Error('The Scratch VM is not installed: run "npm install --ignore-scripts" in the folder of Atera'); }
}
/**
 * steps: [{ seconds, keys, mouse: { x, y, down } }], one after the other. pictures: 'last' or 'each'.
 * The clock of the game is made of the work it does, so Keep 30 FPS behaves as on the PC of the measures.
 */
export async function playGame(sb3, { steps = [{ seconds: 1 }], pictures = 'last' } = {}) {
  const { VM, Storage } = machine(), files = unzipSync(sb3), json = JSON.parse(strFromU8(files['project.json'])), vm = new VM(), said = { ...console }; for (const k of ['log', 'info', 'warn', 'error']) console[k] = () => {}; // standard output belongs to the protocol
  try {
  vm.attachStorage(new Storage()); await vm.loadProject(sb3); const rt = vm.runtime; rt.currentStepTime = 1000 / 30;
  const costumes = new Map(), costumeOf = (name, i) => { const id = name + '/' + i; if (!costumes.has(id)) { const t = json.targets.find(t => t.name === name), c = t?.costumes[i]; costumes.set(id, c ? { data: files[c.md5ext], format: c.dataFormat, cx: c.rotationCenterX, cy: c.rotationCenterY, res: c.bitmapResolution || 1 } : null); } return costumes.get(id); };
  let ops = [], blocks = 0, moves = 0, now = 0, start = 0; const cost = () => blocks * COST.block + moves * COST.move, P = rt._primitives, pens = new Map(), pen = t => { if (!pens.has(t)) pens.set(t, { size: 1, color: [0, 0, 0], alpha: 1, down: false, scale: 100, ghost: 0, bright: 0 }); return pens.get(t); };
  const draw = (p, x0, y0, x1, y1) => { moves++; ops.push([x0, y0, x1, y1, p.size, p.color, p.alpha]); };
  const watch = {
    pen_clear: () => { ops = []; rt.requestRedraw(); }, pen_penDown: (a, t, p) => { p.down = true; draw(p, t.x, t.y, t.x, t.y); }, pen_penUp: (a, t, p) => { p.down = false; }, pen_setPenSizeTo: (a, t, p) => { p.size = Math.max(1, Math.min(1200, +a.SIZE || 0)); },
    pen_setPenColorToColor: (a, t, p) => { const c = a.COLOR, v = typeof c === 'string' && c[0] === '#' ? parseInt(c.slice(1), 16) : +c || 0, k = v >> 24 & 255; p.color = [v >> 16 & 255, v >> 8 & 255, v & 255]; p.alpha = k ? k / 255 : 1; },
    pen_stamp: (a, t, p) => { moves += 4; ops.push({ c: costumeOf(t.sprite.name, t.currentCostume), x: t.x, y: t.y, size: p.scale, direction: t.direction, ghost: p.ghost, bright: p.bright }); },
    looks_setsizeto: (a, t, p) => { p.scale = +a.SIZE; }, looks_seteffectto: (a, t, p) => { if (a.EFFECT === 'GHOST') p.ghost = +a.VALUE; else if (a.EFFECT === 'BRIGHTNESS') p.bright = +a.VALUE; }, looks_cleargraphiceffects: (a, t, p) => { p.ghost = p.bright = 0; }
  };
  for (const k in P) { const f = P[k], w = watch[k]; P[k] = k === 'motion_gotoxy' || k === 'motion_sety' ? function (a, u) { blocks++; const t = u.target, x = t.x, y = t.y, r = f.call(this, a, u), p = pen(t); if (p.down) draw(p, x, y, t.x, t.y); return r; } : function (a, u) { blocks++; w?.(a, u.target, pen(u.target)); return f.call(this, a, u); }; }
  P.sensing_dayssince2000 = () => 9000 + (now + cost() - start) / 864e5; for (const t of rt.targets) t.blocks.resetCache();
  const values = name => { for (const t of rt.targets) if (t.isOriginal) for (const v of Object.values(t.variables)) if (v.name === name) return v.value; }, frames = [], shots = [], shot = () => {
    const c = new Canvas(), stage = rt.getTargetForStage(); c.costume(costumeOf(stage.sprite.name, stage.currentCostume), 0, 0); for (const o of ops) if (Array.isArray(o)) c.line(...o); else c.costume(o.c, o.x, o.y, o.size, o);
    // clones start with the look of what they are made from
    for (const t of rt.executableTargets) if (!t.isStage && t.visible) { const p = pens.get(t) || {}; c.costume(costumeOf(t.sprite.name, t.currentCostume), t.x, t.y, p.scale ?? t.size, { direction: t.direction, ghost: p.ghost ?? t.effects?.ghost ?? 0, bright: p.bright ?? 0 }); } return c.png();
  };
    vm.greenFlag(); let held = new Set(), log = [];
    for (const s of steps) {
      const want = new Set((s.keys || []).map(keyOf)); for (const k of held) if (!want.has(k)) vm.postIOData('keyboard', { key: k, isDown: false }); for (const k of want) if (!held.has(k)) vm.postIOData('keyboard', { key: k, isDown: true }); held = want;
      if (s.mouse) vm.postIOData('mouse', { x: (s.mouse.x || 0) + 240, y: 180 - (s.mouse.y || 0), isDown: !!s.mouse.down, canvasWidth: 480, canvasHeight: 360 });
      for (let i = 0, n = Math.max(1, Math.round((s.seconds ?? 1) * 30)); i < n; i++) { start = cost(); rt._step(); const ms = cost() - start + COST.base; frames.push(ms); now += Math.max(1000 / 30, ms); start = cost(); if (i % 15 === 14) await new Promise(r => setImmediate(r)); }
      if (pictures === 'each') shots.push(shot());
    }
    if (pictures !== 'each') shots.push(shot()); const c = values('console'); if (Array.isArray(c)) log = c.map(String);
    const shown = (json.monitors || []).map(m => [m.params.VARIABLE, values(m.params.VARIABLE)]), real = frames.slice(Math.min(20, frames.length >> 1)).sort((a, b) => a - b), q = v => +real[Math.floor((real.length - 1) * v)].toFixed(1);
    return { pictures: shots, log, shown, camera: ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].map(k => +(+values(k) || 0).toFixed(2)), ms: { median: q(0.5), p90: q(0.9), worst: q(1), over: +(real.filter(v => v > 33.4).length / real.length * 100).toFixed(1) }, frames: frames.length };
  } finally { Object.assign(console, said); try { vm.quit?.(); } catch { /* it was never started */ } }
}
