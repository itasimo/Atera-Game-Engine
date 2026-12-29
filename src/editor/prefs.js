// How the person likes the editor: kept on this computer, never in the project.
const KEY = 'atera.prefs';
/** name: [normal value, lowest, highest] for a number, otherwise [normal value, list of what it can be] or [true or false]. */
const RULES = {
  language: ['auto'], zoom: [100, 80, 160], reopen: [false], saveEvery: [0, 0, 60], copyEvery: [20, 5, 300], steps: [true],
  flySpeed: [11, 1, 100], look: [1, 0.1, 5], invert: [false], wheel: [1, 0.1, 10], grid: [true],
  snapMove: [0.25, 0.01, 10], snapTurn: [15, 1, 90], snapSize: [0.25, 0.01, 10], snapMap: [0.5, 0.05, 10],
  font: [13.5, 9, 30], wrap: [false], reference: [true],
  volume: [100, 0, 100], meter: [true], side: [true], bottom: [true]
};
export const DEFAULTS = Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r[0]]));
/** Only what is known and makes sense: anything else goes back to normal. */
export function clean(raw) {
  const out = { ...DEFAULTS }; if (!raw || typeof raw !== 'object') return out;
  for (const [k, [d, lo, hi]] of Object.entries(RULES)) { const v = raw[k]; if (typeof d === 'number' ? Number.isFinite(v) : typeof v === typeof d) out[k] = typeof d === 'number' ? Math.min(hi, Math.max(lo, v)) : v; }
  return out;
}
const read = () => { try { return JSON.parse(globalThis.localStorage?.[KEY] || '{}'); } catch { return {}; } };
export const prefs = clean(read());
const subs = [];
export const onPrefs = f => subs.push(f);
export function setPrefs(change) {
  Object.assign(prefs, clean({ ...prefs, ...change })); try { localStorage[KEY] = JSON.stringify(prefs); } catch (e) { console.warn('Settings not kept', e); }
  subs.forEach(f => f(prefs, change));
}
export const range = k => ({ min: RULES[k][1], max: RULES[k][2] });
