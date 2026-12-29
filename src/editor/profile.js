// Where the time of a frame goes, measured while the game plays: scripts, drawing, each object. The exported blocks are not touched:
// the compiler says which block begins which part (`marks`), and here a clock is read when the Scratch VM gets to one of those blocks.
// One frame in three is measured. The game chooses how much to draw from the faster of its last two frames, so what measuring costs does not change it.
export const EVERY = 3;
const KINDS = ['engine', 'script', 'gui', 'ready', 'order', 'find', 'sky', 'paint', 'face', 'texture', 'floor', 'wall', 'thing', 'hud'], K = Object.fromEntries(KINDS.map((k, i) => [k, i])), WIDE = 1e6;
/** The parts, as they are shown: what is measured in each, and what it is. */
export const PARTS = [
  ['Scripts', ['script'], 'What the scripts do: on update, messages, timers, moving and hitting things'],
  ['Texts of scripts', ['gui', 'hud'], 'on gui, and the letters that change on the screen'],
  ['Finding what is in view', ['ready', 'order', 'find', 'paint'], 'Which objects or rooms are seen, in which order, where their corners are, and moving the particles'],
  ['Painting faces', ['face'], 'Filling the faces with the pen, stamping pictures of far objects and particles'],
  ['Painting textures', ['texture'], 'The lines of the textures over the faces'],
  ['Floors and ceilings', ['floor'], ''], ['Walls', ['wall'], ''], ['Things', ['thing'], 'Enemies, objects, buttons, particles'],
  ['Sky', ['sky'], ''], ['Rest of the engine', ['engine'], 'Time, keys, camera, zones, loading']
];

export class Profiler {
  /** parts: what the compiler gives with the project, { marks, levels }. */
  constructor(vm, parts) {
    this.vm = vm; this.parts = parts; this.marks = new Map(Object.entries(parts.marks).map(([id, [name, v]]) => [id, [K[name] ?? K.engine, v || null]])); this.procs = new Map(); this.sum = new Map(); this.frames = 0; this.all = 0; this.count = 0; this.now = 0; this.plain = 0; this.others = 0; this.calls = [];
  }
  get target() { return this.vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal); }
  /** One frame of the game: `step` runs it, and gives how many ms it took. */
  frame(step) {
    if (this.count++ % EVERY) { const ms = step(); this.plain += ms; this.others++; return ms; } const main = this.target; if (!main) return step(); this.hook();
    this.vars ||= new Map(Object.values(main.variables).map(v => [v.name, v])); if (this.vars.size !== Object.keys(main.variables).length) this.vars = new Map(Object.values(main.variables).map(v => [v.name, v]));
    const stage = this.vm.runtime.getTargetForStage(), level = this.vars.get('level') || Object.values(stage?.variables || {}).find(v => v.name === 'level'); this.at = Math.max(0, (level?.value || 1) - 1); this.made = []; this.nf = this.get('nf') || 0;
    this.main = main; this.inside = 0; let ms; try { ms = step(); } finally { this.main = null; }
    this.frames++; this.all += ms; this.add(WIDE * 50, Math.max(0, ms - this.inside)); return ms;
  }
  get(name) { return this.vars.get(name)?.value; }
  add(key, ms) { this.sum.set(key, (this.sum.get(key) || 0) + ms); }
  /** From now the time is of this part. */
  go(key) { if (key === this.now) return; const t = performance.now(); this.add(this.now + this.at / 100, t - this.t); this.t = t; this.now = key; }
  /** The five functions of the VM that say where a program is. They are changed once, for all threads: doing it to one thread in one frame of three made
   *  the browser forget how to run them fast, and all the frames took a third longer. */
  hook() {
    if (this.off) return; const me = this, first = this.vm.runtime.threads[0]; if (!first) return; const T = Object.getPrototypeOf(first), Q = Object.getPrototypeOf(this.vm.runtime.sequencer), marks = this.marks, { goToNextBlock, pushStack, popStack } = T, { stepThread, stepToProcedure } = Q; let on = null; // the thread that is measured
    T.goToNextBlock = function () { goToNextBlock.call(this); if (on === this) { const m = marks.get(this.stack[this.stack.length - 1]); if (m !== undefined) me.mark(m); } };
    T.pushStack = function (id) { pushStack.call(this, id); if (on === this) { const m = marks.get(id); if (m !== undefined) me.mark(m); } };
    T.popStack = function () { const r = popStack.call(this); if (on === this) { const c = me.calls; while (c.length && this.stack.length < c[c.length - 1].deep) me.go(c.pop().back); } return r; };
    Q.stepThread = function (thread) {
      if (!me.main || thread.target !== me.main) return stepThread.call(this, thread); const t0 = performance.now(); me.now = 0; me.t = t0; me.calls.length = 0; on = thread;
      try { stepThread.call(this, thread); } finally { on = null; me.go(0); me.inside += performance.now() - t0; }
    };
    Q.stepToProcedure = function (thread, code) { stepToProcedure.call(this, thread, code); if (on === thread) me.enter(thread, code); };
    this.off = () => { Object.assign(T, { goToNextBlock, pushStack, popStack }); Object.assign(Q, { stepThread, stepToProcedure }); this.off = null; };
  }
  enter(thread, code) {
    let k = this.procs.get(code); if (k === undefined) this.procs.set(code, k = this.whose(code)); this.calls.push({ deep: thread.stack.length, back: this.now }); if (k !== null) this.go(k);
  }
  /** A block of the scripts of an object ("ƒ Player.$tick"), or of the engine. */
  whose(code) {
    const name = code.replace(/^ƒ /, ''); if (/^hud(Reset|End)\b/.test(name)) return K.hud * WIDE; let best = null, long = 0;
    this.parts.levels.forEach((l, at) => l.objects.forEach((o, i) => { const p = l.title + o + '.'; if (p.length > long && name.startsWith(p)) { long = p.length; best = (name.startsWith('$gui', p.length) ? K.gui : K.script) * WIDE + i + 1; } })); return best;
  }
  mark([kind, v]) {
    let n = v ? this.get(v) | 0 : 0;
    if (kind === K.find) { const nf = this.get('nf'); if (nf !== this.nf) { this.made.push([this.nf, nf, this.last]); this.nf = nf; } this.last = n > 0 ? n : 0; if (n <= 0) { kind = n < -9 ? K.find : K.order; n = n < -9 ? WIDE - 1 : 0; } }
    else if (kind === K.face || kind === K.texture) {
      if (kind === K.face) {
        if (this.get('nf') !== this.nf) { this.made.push([this.nf, this.get('nf'), this.last]); this.nf = this.get('nf'); }
        const f = this.get('queue')?.[n - 1], of = this.parts.levels[this.at]?.faces; let o = of?.[f - 1]; if (!o) { o = this.made.find(m => f > m[0] && f <= m[1])?.[2]; } this.face = o || WIDE - 1;
      }
      n = this.face;
    }
    this.go(kind * WIDE + n);
  }
  /** The mean of the frames measured since the last time, or null: { ms, frames, parts: [{ name, tip, ms }], items: [{ name, room, ms, of: { find, face, … } }] }. */
  take() {
    if (!this.frames || !this.others) return null; const mean = this.plain / this.others, n = this.frames / Math.min(1, mean * this.frames / this.all || 1), // reading the clock takes time too: the other frames say how long one is without
       by = {}, items = new Map(); let scratch = 0;
    for (const [key, ms] of this.sum) {
      if (key === WIDE * 50) { scratch = ms / n; continue; } const whole = Math.floor(key + 1e-6), at = Math.round((key - whole) * 100), kind = KINDS[Math.floor(whole / WIDE)], id = whole % WIDE; by[kind] = (by[kind] || 0) + ms / n; if (!id) continue;
      const l = this.parts.levels[at], room = kind === 'floor' || kind === 'wall', name = id === WIDE - 1 ? 'Far objects, together' : room ? l?.rooms?.[id - 1] : l?.objects[id - 1]; if (!name) continue;
      const q = (room ? 'room ' : 'object ') + name; if (!items.has(q)) items.set(q, { name, room, ms: 0, of: {} }); const i = items.get(q); i.ms += ms / n; i.of[kind] = (i.of[kind] || 0) + ms / n;
    }
    const r = { ms: this.all / n, frames: this.frames, parts: [...PARTS.map(([name, k, tip]) => ({ name, tip, ms: k.reduce((s, q) => s + (by[q] || 0), 0) })), { name: 'Scratch itself', tip: 'Putting the picture on the screen, and the other sprites', ms: scratch }].filter(p => p.ms >= 0.05).sort((a, b) => b.ms - a.ms), items: [...items.values()].sort((a, b) => b.ms - a.ms) };
    this.sum.clear(); this.frames = this.others = 0; this.all = this.plain = 0; return r;
  }
}
/** Half of what was there and half of what is new, so that the numbers can be read. */
export function smooth(was, now) {
  if (!was || !now) return now || was; const mix = (a = 0, b = 0) => a / 2 + b / 2;
  const join = (A, B, key, f) => { const m = new Map(A.map(x => [key(x), [x, null]])); for (const b of B) { const k = key(b); if (m.has(k)) m.get(k)[1] = b; else m.set(k, [null, b]); } return [...m.values()].map(([a, b]) => ({ ...(b || a), ms: mix(a?.ms, b?.ms), ...f?.(a, b) })).filter(x => x.ms >= 0.02).sort((a, b) => b.ms - a.ms); };
  return { ...now, ms: mix(was.ms, now.ms), parts: join(was.parts, now.parts, p => p.name), items: join(was.items, now.items, i => i.room + i.name, (a, b) => ({ of: Object.fromEntries([...new Set([...Object.keys(a?.of || {}), ...Object.keys(b?.of || {})])].map(k => [k, mix(a?.of[k], b?.of[k])])) })) };
}
const ms = v => v.toFixed(1) + ' ms';
/** What can be done, from what was measured. objects: the ones of the level; how: { detail, grain, strain } of the game, 1 1 0 if nothing is reduced. */
export function advice(r, objects = [], how = {}, faces = () => 0) {
  const out = [], drawn = i => i.ms - (i.of.script || 0) - (i.of.gui || 0), big = Math.max(2, r.ms * 0.12);
  if (r.ms > 33) out.push(['bad', `A frame takes ${ms(r.ms)}: above 33 the game goes under 30 FPS on this computer.`]); else out.push(['good', `A frame takes ${ms(r.ms)}: ${ms(33 - r.ms)} are left on this computer.`]);
  if (how.detail > 1.05 || how.strain > 9) out.push(['warn', 'To hold 30 FPS the game is drawing less now: far things are simpler' + (how.strain > 9 ? ', and floors have no shadows.' : '.')]); else if (how.grain > 1.2) out.push(['warn', 'To hold 30 FPS the textures have fewer lines now.']);
  for (const i of r.items) {
    if (out.length > 5) break; const o = objects.find(q => q.name === i.name), s = i.of.script || 0;
    if (s > big) out.push(['tip', `The scripts of ${i.name} take ${ms(s)}. What is not needed in every frame can go in every 0.2 { … }, and a loop can do a piece at a time.`, i.name]);
    if ((i.of.gui || 0) > big) out.push(['tip', `The texts and bars of ${i.name} take ${ms(i.of.gui)}. The ones that stay the same cost almost nothing: change them less often.`, i.name]);
    if (i.room && i.ms > Math.max(6, r.ms * 0.35)) { const w = (i.of.wall || 0) > (i.of.floor || 0); out.push(['tip', `${w ? 'The walls' : 'The floor and the ceiling'} of ${i.name} take ${ms(w ? i.of.wall : i.of.floor)}: a texture with less in it, or Plain, costs less.`, i.name]); }
    if (!o || drawn(i) <= big) continue; const n = faces(i.name);
    if (o.particles) out.push(['tip', `${i.name} takes ${ms(drawn(i))}: fewer particles, or a shorter life, cost less.`, i.name]);
    else if ((i.of.texture || 0) > big) out.push(['tip', `The texture of ${i.name} takes ${ms(i.of.texture)}. A bigger Texture size has fewer lines, a single color has none.`, i.name]);
    else if (o.mesh && o.mesh !== 'sprite') out.push(['tip', `${i.name} takes ${ms(drawn(i))} to draw${n > 1 ? `, with ${n} faces` : ''}. ` + (o.mobility !== 'movable' && n > 40 ? 'The shadows of the baked light cut it in more faces: with Bake light off, or a simpler model, it costs less.' : 'A simpler model costs less.'), i.name]);
  }
  return out;
}
