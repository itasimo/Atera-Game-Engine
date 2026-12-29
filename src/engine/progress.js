// What the engine is doing while it builds a game, for who is waiting. Building goes on in one breath: each part says when it begins.
/** In the order in which they come; how long each one takes on an ordinary computer (ms) is only for the first time. */
export const BUILD = [
  ['read', 'Reading the project', 40], ['check', 'Checking the scripts', 60], ['export', 'Running the scripts of on export', 20], ['scene', 'Preparing the objects of the scene', 80],
  ['light', 'Baking the light and the shadows', 350], ['probes', 'Baking the light for what moves', 100], ['reach', 'Finding what the lamps reach', 60], ['scripts', 'Turning the scripts into blocks', 250], ['hidden', 'Finding what walls hide', 1200],
  ['blocks', 'Computing the blocks', 500], ['sb3', 'Converting the project to SB3', 250]
];
let tell = null;
/** The part `id` begins now. */
export const doing = id => tell?.(id);
/** Run f, and call `to` with the id of each part when it begins. */
export function watched(to, f) { const was = tell; tell = to; try { return f(); } finally { tell = was; } }

/** How far a list of stages is, from 0 to 1, and in how long the one that goes on now should end. It learns from the times before. */
export class Progress {
  /** @param stages [id, text, ms] @param known ms of each id, from the last time: it is written here */
  constructor(stages, known = {}, now = () => performance.now()) { this.stages = stages; this.known = known; this.now = now; this.at = -1; this.since = now(); this.took = {}; const ms = stages.map(([id, , d]) => Math.max(1, known[id] ?? d)), all = ms.reduce((a, b) => a + b, 0); let s = 0; this.from = ms.map(v => { const f = s / all; s += v; return f; }); this.ms = ms; }
  /** @returns { from, to, ms, text }: the bar is at `from`, and in `ms` it goes towards `to`. Null for a stage that is not in the list, or that comes back: the bar only goes forward. */
  enter(id) {
    const i = this.stages.findIndex(s => s[0] === id); if (i <= this.at) return null; const t = this.now(), was = this.stages[this.at]?.[0]; if (was) this.took[was] = t - this.since; this.since = t; this.at = i;
    return { from: this.from[i], to: this.from[i + 1] ?? 1, ms: this.ms[i], text: this.stages[i][1] };
  }
  /** Everything has ended. What was not needed this time counts nothing the next one. */
  end() { const was = this.stages[this.at]?.[0]; if (was) this.took[was] = this.now() - this.since; for (const [id] of this.stages) this.known[id] = Math.round(this.took[id] || 0); return this.known; }
}
