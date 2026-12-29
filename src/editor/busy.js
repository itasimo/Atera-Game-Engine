// The bar that says how ready a game is while it is built and loaded, and what goes on: next to the button, and over the screen of the game.
import { h, tr } from './dom.js';
import { BUILD, Progress } from '../engine/progress.js';
const PLAY = [...BUILD, ['player', 'Starting Scratch', 900], ['load', 'Loading the project in Scratch', 900], ['begin', 'Starting the game', 700]], EXPORT = [...BUILD, ['save', 'Saving the file', 50]];
const KEY = 'atera.times', times = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
/** The bars that show a piece of work. They move by themselves between one stage and the next, also while the page is busy. */
export class Busy {
  constructor(kind, project) { this.kind = kind; this.key = kind + '/' + project; this.p = new Progress(kind === 'play' ? PLAY : EXPORT, times[this.key]); this.views = []; this.now = null; this.enter('read'); this.clock = setInterval(() => this.count(), 120); }
  /** One more place where it is seen. */
  view(big) {
    const fill = h('span.fill'), text = h('span.what'), pct = h('span.pct'), el = h(big ? 'div.busy.big' : 'div.busy', { role: 'progressbar', 'aria-label': this.kind === 'play' ? 'Getting the game ready' : 'Exporting the game', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span.says', {}, text, pct), h('span.rail', {}, fill));
    const v = { el, fill, text, pct }; this.views.push(v); this.draw(v); return el;
  }
  enter(id) { const s = this.p.enter(id); if (!s) return; this.now = { ...s, t: performance.now() }; this.views = this.views.filter(v => v.el.isConnected); for (const v of this.views) this.draw(v); }
  /** Where the bar should be now, a little short of the next stage until it really begins. */
  part() { const { from, to, ms, t } = this.now, done = Math.min(1, (performance.now() - t) / (ms * 1.1 + 60)); return { from, near: from + (to - from) * 0.95, done, at: from + (to - from) * 0.95 * (1 - (1 - done) ** 2) }; }
  count() { if (this.views.length && !this.views.some(v => v.el.isConnected)) return clearInterval(this.clock); const n = Math.round(this.part().at * 100); for (const v of this.views) { v.pct.textContent = n + '%'; v.el.setAttribute('aria-valuenow', n); } }
  draw(v) {
    const { ms, text } = this.now, { near, done, at } = this.part(), n = Math.round(at * 100); v.text.textContent = tr(text); v.pct.textContent = n + '%'; v.el.setAttribute('aria-valuenow', n); v.el.setAttribute('aria-valuetext', tr(text));
    v.move?.cancel(); v.move = v.fill.animate?.([{ transform: `scaleX(${at})` }, { transform: `scaleX(${near})` }], { duration: Math.max(1, (ms * 1.1 + 60) * (1 - done)), fill: 'forwards', easing: 'ease-out' });
  }
  /** It is ready. */
  end() { clearInterval(this.clock); times[this.key] = this.p.end(); const keys = Object.keys(times); if (keys.length > 40) delete times[keys[0]]; try { localStorage.setItem(KEY, JSON.stringify(times)); } catch { /* only for a better guess next time */ } }
}
