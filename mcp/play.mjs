// Runs an exported game in the real Scratch VM, without a window: what it shows, what it says and how much work each frame is.
import { createRequire } from 'node:module';
import { unzipSync, strFromU8 } from 'fflate';
import { Canvas, useFont } from './raster.mjs';
import { STROKES } from '../src/engine/font.js'; import { Profiler } from '../src/editor/profile.js';
useFont(STROKES);

// ms for a block and for a movement of the pen, on the PC of the measures in the README
const COST = { block: 0.000145, move: 0.0045, base: 1 };
const KEYS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', space: ' ', enter: 'Enter' }, keyOf = k => KEYS[String(k).toLowerCase()] || String(k);
let Machine = null;
function machine() {
  if (Machine) return Machine; const require = createRequire(import.meta.url);
  try { const m = require('./machine.cjs'); m.quiet.disable(); return Machine = m; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } // beside the server when it is installed with the app
  try { Machine = { VM: require('scratch-vm'), Storage: require('scratch-storage') }; try { require('minilog').disable(); } catch { /* it only writes messages */ } return Machine; } catch { throw new Error('The Scratch VM is not installed: run "npm install --ignore-scripts" in the folder of Atera'); }
}
/**
 * steps, one after the other: { seconds, keys, mouse: { x, y, down } }, and also { click: [x, y] }, { go: [x, z], who, near }: walks there with the arrows, { face }: turns there,
 * { set: { 'game.lives': 1, 'Player.x': 3 } }, { picture }. pictures: 'last' or 'each'. parts: what the compiler says of the game, to find objects by name.
 * The clock of the game is made of the work it does, so Keep 30 FPS behaves as on the PC of the measures.
 */
export async function playGame(sb3, { steps = [{ seconds: 1 }], pictures = 'last', parts = null, level = 1, cost: costs = false } = {}) {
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
    vm.greenFlag(); let held = new Set(), log = [], at = [0, 0], down = false, ran = 0; const notes = [], prof = costs && parts ? new Profiler(vm, parts) : null;
    const press = l => { const want = new Set(l.map(keyOf)); for (const k of held) if (!want.has(k)) vm.postIOData('keyboard', { key: k, isDown: false }); for (const k of want) if (!held.has(k)) vm.postIOData('keyboard', { key: k, isDown: true }); held = want; };
    const point = (x, y, on) => { at = [x, y]; down = on; vm.postIOData('mouse', { x: x + 240, y: 180 - y, isDown: on, canvasWidth: 480, canvasHeight: 360 }); };
    const run = async () => { start = cost(); const step = () => { const t = performance.now(); rt._step(); return performance.now() - t; }; if (prof) prof.frame(step); else step(); const ms = cost() - start + COST.base; frames.push(ms); now += Math.max(1000 / 30, ms); start = cost(); if (++ran % 15 === 0) await new Promise(r => setImmediate(r)); };
    const variable = name => { for (const t of rt.targets) if (t.isOriginal) for (const v of Object.values(t.variables)) if (v.name === name) return v; }, names = () => parts?.levels[(+values('level') || level) - 1]?.objects || [], LISTS = { x: 'oX', y: 'oY', z: 'oZ', yaw: 'oRY' };
    const body = who => { const i = names().indexOf(who); if (i < 0) throw new Error(`There is no object "${who}" in this level`); return i; }, num = (l, i) => +values(l)?.[i] || 0;
    const set = (name, v) => {
      const m = /^(.*)\.(x|y|z|yaw)$/.exec(name); if (m && names().includes(m[1])) { values(LISTS[m[2]])[body(m[1])] = v; return; } const q = variable(name); if (q && !Array.isArray(q.value)) { q.value = v; return; }
      const all = rt.targets.filter(t => t.isOriginal).flatMap(t => Object.values(t.variables)).filter(v => !Array.isArray(v.value) && /^game\./.test(v.name)).map(v => v.name); throw new Error(`"${name}" cannot be set: there is no such variable in the exported game. One that no script changes becomes a fixed number. There are ${all.join(', ') || 'no game. variables'}, and x, y, z, yaw of objects`);
    };
    for (let i = 0; i < 6; i++) await run(); // a key that is down when a level begins counts only after it has been released
    for (const s of steps) {
      if (s.set) for (const [k, v] of Object.entries(s.set)) set(k, v); if (s.mouse) point(s.mouse.x || 0, s.mouse.y || 0, !!s.mouse.down); else if (down) point(...at, false);
      if (s.click) { press([]); for (const [on, n] of [[false, 2], [true, 3], [false, 4]]) { point(...s.click, on); for (let i = 0; i < n; i++) await run(); } }
      const n = Math.max(s.set || s.click ? 0 : 1, Math.round((s.seconds ?? (s.go || s.face ? 10 : s.click ? 0.3 : s.set ? 0 : 1)) * 30));
      if (s.go || s.face) {
        const who = s.who || 'Player', near = s.near ?? 0.4, to = s.go || s.face, goal = typeof to === 'string' ? body(to) : -1; let [x, z] = goal < 0 ? to : [0, 0]; let far = 1e9, i = 0, was = [0, 0], still = 0; const see = () => { if (goal >= 0) { x = +num('oX', goal).toFixed(2); z = +num('oZ', goal).toFixed(2); } const o = body(who), dx = x - num('oX', o), dz = z - num('oZ', o); far = Math.hypot(dx, dz); return ((Math.atan2(dx, dz) * 180 / Math.PI - num('oRY', o)) % 360 + 540) % 360 - 180; };
        for (let turn = see(); i < n && (s.go ? far > near : Math.abs(turn) > 3); i++, turn = see()) { press([...(s.keys || []), ...(turn > 4 ? ['right'] : turn < -4 ? ['left'] : !s.go ? [turn > 0 ? 'right' : 'left'] : []), ...(s.go && Math.abs(turn) < (far > 2.5 ? 40 : 10) ? ['up'] : [])]); await run(); const o = body(who), p = [num('oX', o), num('oZ', o)]; still = Math.hypot(p[0] - was[0], p[1] - was[1]) < 0.005 && Math.abs(turn) < 10 ? still + 1 : 0; was = p; }
        const o = body(who), p = ['oX', 'oY', 'oZ'].map(l => +num(l, o).toFixed(2)).join(', '); notes.push(s.face && !s.go ? `${who} ${Math.abs(see()) <= 8 ? 'looks' : 'could not turn'} towards ${typeof to === 'string' ? to : to.join(', ')}` : far > near ? `${who} did not get to ${x}, ${z}: after ${(i / 30).toFixed(1)} s it is at ${p}${still > 15 ? '. It stopped before the end: something is in the way, or a screen has paused the game' : ''}` : `${who} got to ${x}, ${z} in ${(i / 30).toFixed(1)} s: it is at ${p}`);
      } else { press(s.keys || []); for (let i = 0; i < n; i++) await run(); }
      if (s.picture ?? pictures === 'each') shots.push(shot());
    }
    if (!shots.length || pictures !== 'each' && !steps.at(-1).picture) shots.push(shot()); prof?.off?.();
    const state = rt.targets.filter(t => t.isOriginal).flatMap(t => Object.values(t.variables)).filter(v => /^game\./.test(v.name) && !Array.isArray(v.value)).map(v => [v.name, typeof v.value === 'number' ? +v.value.toFixed(2) : v.value]), me = names().indexOf('Player'); if (me >= 0) state.unshift(['Player', ['oX', 'oY', 'oZ', 'oRY'].map(l => +num(l, me).toFixed(2)).join(', ')]); const c = values('console'); if (Array.isArray(c)) log = c.map(String);
    const shown = (json.monitors || []).map(m => [m.params.VARIABLE, values(m.params.VARIABLE)]), real = frames.slice(Math.min(20, frames.length >> 1)).sort((a, b) => a - b), q = v => +real[Math.floor((real.length - 1) * v)].toFixed(1);
    return { pictures: shots, log, shown, notes, state, spent: prof?.take() || null, camera: ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].map(k => +(+values(k) || 0).toFixed(2)), ms: { median: q(0.5), p90: q(0.9), worst: q(1), over: +(real.filter(v => v > 33.4).length / real.length * 100).toFixed(1) }, frames: frames.length };
  } finally { Object.assign(console, said); try { vm.quit?.(); } catch { /* it was never started */ } }
}
