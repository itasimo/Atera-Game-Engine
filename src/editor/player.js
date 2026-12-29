// Runs an .sb3 inside the official Scratch VM and renderer: what you see here is what Scratch will do.
import { prefs } from './prefs.js';
let loading;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Cannot load ' + src)); document.head.append(s); });
const libs = () => loading ||= (async () => { for (const f of ['scratch-storage', 'scratch-render', 'scratch-vm']) await script(`${window.SCRATCH_LIBS || import.meta.env.BASE_URL + 'vendor/'}${f}.js`);
  window.Buffer ||= class extends Uint8Array { static isBuffer(v) { return v instanceof Uint8Array; } }; // all scratch-parser needs
})();
const pick = v => v?.default || v;
const KEY = { ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown' };

export class Player {
  /** screen: where to show the variables of the game, over the canvas */
  constructor(canvas, screen) { this.canvas = canvas; this.screen = screen; this.profiler = null; }
  /** tell(id): what goes on now, for who is waiting */
  async load(sb3, tell = () => {}) {
    const seen = () => new Promise(ok => setTimeout(ok, 30)); // the page is drawn before a long step begins
    tell('player'); await seen(); await libs();
    const VM = pick(window.VirtualMachine), Render = pick(window.ScratchRender), Storage = window.Scratch?.Storage || pick(window.ScratchStorage);
    const vm = this.vm = new VM();
    vm.attachStorage(new (Storage.ScratchStorage || Storage)());
    this.renderer = new Render(this.canvas);
    vm.attachRenderer(this.renderer);
    vm.attachV2BitmapAdapter({ // bitmap costumes: draw to the requested size
      resize(img, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); return c; },
      convertDataURIToBinary: uri => Uint8Array.from(atob(uri.split(',')[1]), x => x.charCodeAt(0)),
      convertResolution1Bitmap: (uri, done) => done(null, uri)
    });
    try { const A = pick(await import('scratch-audio')); vm.attachAudioEngine(this.audio = new (A.AudioEngine || A)()); this.volume(); } catch (e) { console.warn('No sound:', e); }
    vm.setCompatibilityMode?.(true); // Scratch runs at 30 frames per second
    tell('load'); await seen(); await vm.loadProject(sb3);
    tell('begin'); await seen();
    return this;
  }
  /** How loud it is here: the game does not know. */
  volume() { const g = this.audio?.inputNode?.gain; if (g) g.value = prefs.volume / 100; }
  start() {
    const { vm, canvas } = this;
    const post = (e, isDown) => { const r = canvas.getBoundingClientRect(); vm.postIOData('mouse', { x: e.clientX - r.left, y: e.clientY - r.top, canvasWidth: r.width, canvasHeight: r.height, isDown }); };
    this.on = [
      [window, 'keydown', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; vm.postIOData('keyboard', { key: KEY[e.key] || e.key, isDown: true }); if (/Arrow| /.test(e.key)) e.preventDefault(); }],
      [window, 'keyup', e => vm.postIOData('keyboard', { key: KEY[e.key] || e.key, isDown: false })],
      [canvas, 'mousemove', e => post(e)], [canvas, 'mousedown', e => post(e, true)], [window, 'mouseup', e => post(e, false)]
    ];
    for (const [t, n, f] of this.on) t.addEventListener(n, f);
    // measure how long each Scratch frame takes: it has to stay under 33 ms
    const step = vm.runtime._step.bind(vm.runtime); this.ms = 0; this.frames = 0;
    // the game sees a clock that stops with the pause: everything that waits or moves goes on from where it was
    const rt = vm.runtime; this.lost = 0; rt.updateCurrentMSecs = () => { rt.currentMSecs = Date.now() - this.lost; };
    const days = rt._primitives.sensing_dayssince2000; if (days) rt._primitives.sensing_dayssince2000 = (...a) => days(...a) - this.lost / 864e5; // what dt comes from
    vm.runtime._step = () => { if (this.paused) return; const run = () => { const t = performance.now(); step(); return performance.now() - t; }, d = this.profiler ? this.profiler.frame(run) : run(); this.ms = this.ms ? this.ms * 0.9 + d * 0.1 : d; this.frames++; if (this.first && this.frames > 2 && this.drawn()) { const f = this.first; this.first = null; f(); } };
    if (this.screen) { this.watches = new Map(); vm.on('MONITORS_UPDATE', s => this.drawWatches(s)); }
    vm.runtime.on('QUESTION', q => this.question(q));
    vm.postIOData('userData', { username: 'Player' }); // on Scratch it is the name of who plays
    vm.start(); vm.greenFlag();
  }
  /** Stop the game where it is, or let it go on. */
  pause(on) {
    if (!this.vm || !!on === !!this.paused) return; this.paused = !!on; const c = this.audio?.audioContext;
    if (on) { this.since = Date.now(); c?.suspend?.(); } else { this.lost += Date.now() - this.since; c?.resume?.(); }
  }
  /** One frame, as if 1/30 of a second had passed. */
  next() { if (!this.paused) return; this.lost += Date.now() - this.since - 1000 / 30; this.since = Date.now(); this.paused = false; this.vm.runtime._step(); this.paused = true; }
  /** The variables and lists of the game: name to { value }. */
  vars() { const t = this.target; return t ? new Map([...Object.values(this.vm.runtime.getTargetForStage()?.variables || {}), ...Object.values(t.variables)].map(v => [v.name, v])) : new Map(); }
  /** The box of ask(). */
  question(q) {
    this.asking?.remove(); this.asking = null; if (q === null || q === undefined || !this.screen) return;
    const f = this.asking = document.createElement('form'), l = document.createElement('label'), i = document.createElement('input'), b = document.createElement('button'); f.className = 'asking'; l.textContent = q; b.className = 'btn primary'; b.textContent = 'OK'; l.append(i); f.append(l, b);
    f.onsubmit = e => { e.preventDefault(); f.remove(); this.asking = null; this.vm?.runtime.emit('ANSWER', i.value); }; this.screen.append(f); i.focus();
  }
  /** The variables that Scratch shows on the stage. */
  drawWatches(state) {
    const seen = new Set();
    state.forEach((m, id) => {
      if (!m.get('visible') || m.get('opcode') !== 'data_variable') return; seen.add(id);
      let w = this.watches.get(id);
      if (!w) {
        const el = document.createElement('div'), value = document.createElement('b'); el.className = 'watch'; el.append(Object.values(m.get('params'))[0], value);
        el.style.left = m.get('x') / 4.8 + '%'; el.style.top = m.get('y') / 3.6 + '%'; this.screen.append(el); this.watches.set(id, w = { el, value });
      }
      const v = m.get('value'), t = typeof v === 'number' ? String(+v.toFixed(6)) : String(v); if (w.text !== t) w.value.textContent = w.text = t;
    });
    for (const [id, w] of this.watches) if (!seen.has(id)) { w.el.remove(); this.watches.delete(id); }
  }
  /** Has the game drawn something? Before, it is still getting ready. */
  drawn() { const v = this.read('drawn'); return v === undefined || +v > 0 || this.frames > 90 || !!this.vm.runtime.targets.find(t => !t.isStage && !t.isOriginal && t.visible); }
  get target() { return this.vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal); }
  read(name) { const t = this.target; if (!t) return; return Object.values(t.variables).find(v => v.name === name)?.value; }
  /** Measure where the time goes, or stop doing it (null). */
  measure(p) { this.profiler?.off?.(); this.profiler = p; }
  stop() {
    this.measure(null);
    this.asking?.remove(); if (this.paused) this.audio?.audioContext?.resume?.();
    for (const [t, n, f] of this.on || []) t.removeEventListener(n, f);
    if (this.vm) { this.vm.stopAll(); this.vm.quit?.(); clearInterval(this.vm.runtime._steppingInterval); this.vm.runtime._steppingInterval = null; }
    this.renderer?._gl?.getExtension('WEBGL_lose_context')?.loseContext();
    // the audio context is shared by every AudioEngine: closing it would mute the next Play
    this.vm = this.renderer = this.audio = null;
  }
}
