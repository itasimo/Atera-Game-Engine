// The sky of a level: one of the ready-made ones, one saved in the project, or its own; and day and night.
import { h, ask, toast } from './dom.js';
import { S, commit, emit } from './state.js';
import { check, choose, number, note, button, remove, pickColor, pick, sec, field } from './fields.js';
import { SKIES, PAINTED, CYCLE, NEW_SKY, paintedSvg, skyOf, turnsFor } from '../engine/sky.js';
import { edges } from './images.js';
import { skyNames } from './parts.js';
import { give, land, sortable } from './drag.js';

const pics = new Map();
/** The picture around the horizon as an <img>, or null. `ready` is called when it can be drawn. */
export function skyPicture(name, ready) {
  const own = S.scene.assets.images?.[name], src = own ? `data:image/${own.format};base64,${own.data}` : PAINTED[name] ? 'data:image/svg+xml,' + encodeURIComponent(paintedSvg(name)) : null; if (!src) return null;
  if (!pics.has(src)) { const i = new Image(); i.onload = () => { i.ok = true; ready?.(); }; i.src = src; pics.set(src, i); } const i = pics.get(src); if (!i.ok && ready) i.addEventListener('load', ready, { once: true }); return i.ok ? i : null;
}
/** All around, 360 degrees by 180. */
export function paintSky(c, s, ready) {
  const g = c.getContext('2d'), W = c.width, H = c.height, m = H / 2, l = g.createLinearGradient(0, 0, 0, m); l.addColorStop(0, s.enabled === false ? s.horizon : s.top); l.addColorStop(1, s.horizon); g.fillStyle = l; g.fillRect(0, 0, W, H);
  const i = s.enabled !== false && s.picture ? skyPicture(s.picture, ready) : null; if (i) { const w = W / Math.max(1, Math.round(s.turns || 1)), k = w * i.naturalHeight / i.naturalWidth; for (let x = 0; x < W - 1; x += w) g.drawImage(i, x, m - k - (s.raise || 0) * H / 360, w, k); }
}
function preview(s) { const c = h('canvas.sky', { width: 480, height: 240 }), draw = () => paintSky(c, s, draw); draw(); return c; }
/** A picture of the user becomes the sky: a ready-made one lends its colors, and day and night stop. The level is read again, because importing draws the panel anew. */
export async function wear(made) {
  const n = made.find(m => m.k === 'picture2')?.n, a = n && S.scene.assets.images[n]; if (!a) return; const [top, horizon] = await edges(a), A = S.scene.assets, own = S.scene.settings.sky; const saved = own.use && A.skies?.[own.use];
  if (own.use && !saved) { Object.assign(own, NEW_SKY, SKIES[own.use]); delete own.use; } if (own.cycle?.on) own.cycle = { ...own.cycle, on: false }; own.enabled = true;
  Object.assign(saved || own, { picture: n, turns: turnsFor(a.w, a.h), raise: 0, drift: 0, ...(top && { top }), ...(horizon && { horizon }) }); commit(); emit('details');
}
export function skySection(sectorSky) {
  const st = S.scene.settings, own = st.sky, A = S.scene.assets, saved = own.use && A.skies?.[own.use], sky = saved || own, cycle = own.cycle, done = () => { commit(); emit('details'); }, solved = skyOf(st, A, sectorSky);
  const put = (k, v) => { sky[k] = v; commit('sky' + k); shown.replaceWith(shown = preview(skyOf(st, A, sectorSky))); }; let shown = preview(solved);
  const all = [['', 'Its own colors'], ...skyNames().map(n => [n, n + (A.skies?.[n] ? ' (saved)' : '')])], pictures = [['', 'None'], ...Object.entries(PAINTED).map(([k, p]) => [k, p.label]), ...Object.keys(A.images || {}).map(k => [k, k])], v = k => sky[k] ?? NEW_SKY[k];
  const free = !cycle?.on && !(own.use && !saved), onSky = d => d.k === 'files' ? { say: 'Use as the sky', run: async l => wear(await give.import(l, 'Sky')) } : !['picture', 'picture2'].includes(d.k) || !A.images[d.n] ? null : free ? { say: `${d.n} in the sky`, run: () => { put('picture', d.n); done(); } } : { no: cycle?.on ? 'Turn Day and night off first' : 'Press Change its colors first' };
  const order = (cycle?.list || []).map((n, i) => ({ n, first: i === cycle.start }));
  return land(sec('Sky', shown, check('Sky', own.enabled !== false, x => { own.enabled = x; done(); }), note(button('Load your own picture…', async () => wear(await give.pick('Picture of the sky', 'Sky')), 'image'), h('p', {}, 'PNG, JPG or GIF, or drop the file here. Its lower edge is on the horizon and it repeats all around; above and below, the sky takes the colors of its edges.')), cycle?.on ? null : choose('Kind', own.use || '', all, x => { if (x) own.use = x; else delete own.use; done(); }),
    ...(cycle?.on ? [] : own.use && !saved ? [note(button('Change its colors', () => { Object.assign(own, NEW_SKY, SKIES[own.use]); delete own.use; done(); }))] : [pickColor('Top', v('top'), x => put('top', x)), pickColor('Horizon', v('horizon'), x => put('horizon', x)), choose('Picture', v('picture'), pictures, x => { put('picture', x); done(); }),
      ...(v('picture') ? [number('Times around', v('turns'), x => put('turns', Math.round(x)), { step: 1, min: 1, max: 12 }), number('Raise', v('raise'), x => put('raise', x), { step: 2 }), number('Drift', v('drift'), x => put('drift', x), { step: 0.2 })] : []), number('Darkens the world', v('dark'), x => put('dark', x), { step: 0.05, min: 0, max: 0.95 }), v('dark') ? pickColor('Tone', v('veil'), x => put('veil', x)) : null,
      saved ? note(button('Delete this sky', () => { Object.assign(own, saved); delete own.use; delete A.skies[Object.keys(A.skies).find(k => A.skies[k] === saved)]; done(); }), h('p', {}, 'Changes count wherever it is used.')) : note(button('Save as a sky…', async () => { const n = (await ask('Name of the sky', 'My sky'))?.trim(); if (!n) return; if (skyNames().includes(n)) return toast('That name is already used', true); (A.skies ||= {})[n] = Object.fromEntries(Object.keys(NEW_SKY).map(k => [k, v(k)])); own.use = n; done(); }), h('p', {}, 'For day and night, for triggers and for setSky("name") in scripts. An animated GIF moves.'))]),
    check('Day and night', !!cycle?.on, x => { own.cycle = { ...CYCLE, ...cycle, on: x }; done(); }),
    ...(cycle?.on ? [number('Seconds in a day', cycle.seconds, x => { cycle.seconds = x; commit('skyseconds'); }, { step: 10, min: 4 }), ...cycle.list.map((n, i) => sortable(field(i === cycle.start ? 'Begins with' : 'Then', h('div.row', {}, pick('Sky ' + (i + 1), n, skyNames().map(k => [k, k]), x => { cycle.list[i] = x; done(); }), i === cycle.start ? null : h('button.btn', { title: 'Begin with this', onclick: () => { cycle.start = i; done(); } }, 'First'), cycle.list.length > 2 ? remove('Remove sky ' + (i + 1), () => { cycle.list.splice(i, 1); cycle.start = Math.min(cycle.start, cycle.list.length - 1); done(); }) : null)), 'skies', order, i, () => { cycle.list = order.map(q => q.n); cycle.start = order.findIndex(q => q.first); done(); })),
      note(button('Add sky', () => { cycle.list.push('Day'); done(); }, 'plus', cycle.list.length > 7), h('p', {}, 'sky.time in a script goes from 0 to 1 in a day.'))] : [])), onSky);
}
