// The Animation panel: poses at some times of an object made of parts. The scene itself does not change while a pose is edited:
// the viewport shows the parts where the animation puts them.
import { h, raw, icon, ask, num, toast } from './dom.js';
import { S, commit, emit, selected } from './state.js';
import { below, clipOnto, keysOf, localOf, parentsOf, poseAt, worldOf } from '../engine/attach.js';

const A = { id: null, clip: 0, t: 0, playing: false, copied: null }; let host = null, view = null, last = 0;
const root = () => S.scene?.objects.find(o => o.id === A.id) || null, clipOf = () => root()?.clips?.[A.clip] || null, r3 = v => Math.round(v * 1e3) / 1e3;
/** The object that the panel is about: the selected one, or the one it is attached to, that has animations or parts. */
export function animated(o = selected()) { let best = null; const byId = new Map(S.scene?.objects.map(q => [q.id, q])); for (let k = 0; o && k < 99; o = byId.get(o.parent), k++) if (o.clips?.length) return o; else if (S.scene.objects.some(q => q.parent === o.id)) best = o; return best; }
const partsOf = o => { const all = S.scene.objects, p = parentsOf(all); return below(all, o.id).filter(q => p[all.indexOf(q)] >= 0); };
const restOf = parts => { const by = new Map(S.scene.objects.map(q => [q.id, q])); return parts.map(q => localOf(by.get(q.parent), q)); };
const poseNow = () => { const o = root(), c = clipOf(), parts = partsOf(o); return { parts, pose: poseAt(keysOf(c), A.t, parts.map(q => q.id), restOf(parts)) }; };
/** Tell the viewport where the parts are now, or that they are where the scene says. */
function show() {
  if (!view?.setPose) return; const o = root(); if (!o || !clipOf()) return view.setPose(null); const { parts, pose } = poseNow(), at = new Map([[o.id, o]]);
  parts.forEach((q, i) => at.set(q.id, worldOf(at.get(q.parent), pose[i]))); at.delete(o.id); view.setPose(at);
}
/** The viewport moved a part: its new place becomes part of the pose at this time. */
export function posed(id, world) {
  const o = root(), c = clipOf(), q = S.scene.objects.find(x => x.id === id); if (!o || !c || !q) return; const up = view.pose.get(q.parent) || o, l = localOf(up, { ...q, ...world }).map(r3), k = keyHere() || addKey(); k.pose[id] = l; show();
}
const keyHere = () => clipOf()?.keys.find(k => Math.abs(k.t - A.t) < 0.011);
function addKey() { const c = clipOf(), { parts, pose } = poseNow(), k = { t: r3(A.t), pose: Object.fromEntries(parts.map((q, i) => [q.id, pose[i].map(r3)])) }; c.keys.push(k); c.keys.sort((a, b) => a.t - b.t); return k; }
export function closeAnimator() { A.id = null; A.playing = false; host = null; view?.setPose?.(null); }
const save = () => { commit(); show(); draw(); };
const step = t => { if (!A.playing || !host) return; const c = clipOf(); if (!c) { A.playing = false; return; } A.t += Math.min(0.1, (t - last) / 1000); last = t; if (A.t > c.length) { if (c.loop === false) { A.t = c.length; A.playing = false; draw(); } else A.t %= c.length; } show(); head(); requestAnimationFrame(step); };
const head = () => { const c = clipOf(), e = host?.querySelector('.ahead'); if (!e) return; e.style.left = A.t / c.length * 100 + '%'; host.querySelector('.atime').textContent = `${A.t.toFixed(2)} s`; };
/** Draw the panel in `el`. */
export function animator(el, v) { host = el; view = v; const o = animated(); if (o && o.id !== A.id) { A.id = o.id; A.clip = 0; A.t = 0; A.playing = false; } if (!root()) A.id = null; draw(); show(); }
/** This animation of this object is the one to work on. */
export function openClip(id, i) { A.id = id; A.clip = i; A.t = 0; A.playing = false; }
export const clipNow = () => A.clip;
/** What belongs to the object that is animated: itself and its parts. */
export const members = o => new Set([o.id, ...partsOf(o).map(q => q.id)]);
const nameFree = (o, n) => { let k = n, i = 2; while (o.clips?.some(c => c.name === k)) k = `${n} ${i++}`; return k; };
export async function newClip(o) { const n = (await ask('New animation', nameFree(o, o.clips?.length ? 'Animation' : 'Idle')))?.trim(); if (!n) return false; if (o.clips?.some(q => q.name === n)) { toast('That name is already used', true); return false; } (o.clips ||= []).push({ name: n, length: 1, keys: [] }); A.id = o.id; A.clip = o.clips.length - 1; A.t = 0; A.playing = false; addKey(); commit(); return true; }
/** A copy of an animation, on the same object or on another whose parts have the same names. */
export function copyClip(from, i, to) { const c = clipOnto(from.clips[i], partsOf(from), partsOf(to)); if (!c) { toast(`The parts of ${to.name} have other names`, true); return false; } c.name = nameFree(to, c.name + (from === to ? ' copy' : '')); (to.clips ||= []).push(c); A.id = to.id; A.clip = to.clips.length - 1; A.t = 0; A.playing = false; commit(); return true; }
export const refresh = () => { if (host) animator(host, view); };
function draw() {
  if (!host) return; const o = root(), c = clipOf();
  if (!o) return host.replaceChildren(h('div.note', {}, h('p', {}, 'Select an object that has others attached to it: an animation moves those. Attach one with Details > Attached to, or by dragging it onto the other in the Outliner.'), h('p', {}, 'Add > Character makes a person with its animations ready.')));
  const fresh = async () => { if (await newClip(o)) { show(); draw(); } };
  const pick = h('select', { 'aria-label': 'Animation', onchange: () => { A.clip = +pick.value; A.t = 0; draw(); show(); } }, (o.clips || []).map((q, i) => h('option', { value: i }, raw(q.name)))); pick.value = A.clip;
  if (!c) return host.replaceChildren(h('div.bar', {}, h('b', {}, raw(o.name)), h('button.btn.primary', { onclick: fresh }, icon('plus', 14), 'New animation')), h('div.note', {}, 'It has no animations yet.'));
  const k = keyHere(), track = h('div.atrack', { onpointerdown: e => {
    const box = track.getBoundingClientRect(), at = m => Math.max(0, Math.min(1, (m.clientX - box.left) / box.width)) * c.length, key = c.keys[e.target.dataset?.key]; track.setPointerCapture(e.pointerId); A.playing = false; let moved = false; const put = m => { const t = Math.round(at(m) * 50) / 50; if (key) { if (Math.abs(key.t - t) > 0.01) moved = true; if (moved) key.t = r3(t); A.t = key.t; } else A.t = t; show(); if (key && moved) { const b = track.querySelector(`[data-key="${c.keys.indexOf(key)}"]`); if (b) b.style.left = key.t / c.length * 100 + '%'; } head(); };
    put(e); track.onpointermove = put; track.onpointerup = () => { track.onpointermove = track.onpointerup = null; if (moved) { c.keys = c.keys.filter(q => q === key || Math.abs(q.t - key.t) > 0.011).sort((a, b) => a.t - b.t); save(); } else draw(); };
  } }, h('div.aline'), Array.from({ length: Math.floor(c.length * 10) + 1 }, (_, i) => h('i' + (i % 5 ? '' : '.big'), { style: `left:${i / 10 / c.length * 100}%` }, i % 5 ? null : h('span', {}, (i / 10).toFixed(1)))), c.keys.map((q, i) => h('button.akey' + (q === k ? '.on' : ''), { 'data-key': i, style: `left:${q.t / c.length * 100}%`, title: `Pose at ${q.t} s: drag to move it`, 'aria-label': `Pose at ${q.t} seconds` })), h('div.ahead', { style: `left:${A.t / c.length * 100}%` }));
  host.replaceChildren(h('div.bar', {}, h('b', {}, raw(o.name)), pick, h('button.btn', { title: 'New animation', 'aria-label': 'New animation', onclick: fresh }, icon('plus', 14)), h('button.btn', { onclick: async () => { const n = (await ask('Rename animation', c.name))?.trim(); if (!n || n === c.name) return; if (o.clips.some(q => q.name === n)) return toast('That name is already used', true); c.name = n; save(); } }, 'Rename'), h('button.btn', { onclick: () => { o.clips.splice(A.clip, 1); if (!o.clips.length) delete o.clips; A.clip = 0; A.t = 0; save(); } }, 'Delete'), h('span.sep'),
    h('button.btn' + (A.playing ? '.primary' : ''), { onclick: () => { A.playing = !A.playing; if (A.playing) { if (A.t >= c.length) A.t = 0; last = performance.now(); requestAnimationFrame(step); } draw(); } }, icon(A.playing ? 'stop' : 'play', 14), A.playing ? 'Stop' : 'Play'), h('span.atime', {}, `${A.t.toFixed(2)} s`), h('span.sep'),
    h('label.row', {}, 'Length', h('span', { style: 'width:62px' }, num(c.length, v => { const f = v / c.length; c.length = r3(v); for (const q of c.keys) q.t = r3(q.t * f); A.t *= f; save(); }, { step: 0.1, min: 0.1, max: 20, label: 'Length' }))), h('label.row', {}, h('input', { type: 'checkbox', checked: c.loop !== false, onchange: e => { if (e.target.checked) delete c.loop; else c.loop = false; save(); } }), 'Loop'), h('span.grow')),
  h('div.abar', {}, track), h('div.bar', {}, h('button.btn', { onclick: () => { if (!k) addKey(); save(); }, disabled: !!k }, icon('plus', 14), 'Pose here'), h('button.btn', { disabled: !k || c.keys.length < 2, onclick: () => { c.keys = c.keys.filter(q => q !== k); save(); } }, 'Delete pose'), h('button.btn', { onclick: () => { const { parts, pose } = poseNow(); A.copied = Object.fromEntries(parts.map((q, i) => [q.id, pose[i]])); toast('Pose copied'); } }, 'Copy pose'), h('button.btn', { disabled: !A.copied || !partsOf(o).some(q => A.copied[q.id]), onclick: () => { const q = keyHere() || addKey(); for (const p of partsOf(o)) if (A.copied[p.id]) q.pose[p.id] = A.copied[p.id].slice(); save(); } }, 'Paste pose')),
  h('div.note', {}, `Choose a time, then turn and move the parts in the viewport: the pose is recorded there. In a script: self.animate("${c.name}").`));
}
