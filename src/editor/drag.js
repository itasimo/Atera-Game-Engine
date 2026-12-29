// Drag and drop, the same everywhere: what is lifted, where it can land, and a label that says what would happen.
import { h, icon, tr } from './dom.js';
let held = null, shown = null, badge = null, clear = null;
const places = new WeakMap();
/** What the page of the screens needs from the editor: how to import files. */
export const give = { import: null, pick: null };
/** Attributes of something that can be dragged. `more`: other facts about it, or a function that gives them. */
export const lift = (k, n, more = {}) => ({ draggable: true, ondragstart: e => { e.stopPropagation(); held = { k, n, ...(typeof more === 'function' ? more() : more) }; e.dataTransfer.setData('atera', k); e.dataTransfer.effectAllowed = 'all'; }, ondragend: end });
/**
 * Where things can land. `f(held, event)` gives null when it is not for this place (then what is around it is asked),
 * { say, run } for what would happen, or { no } for why it cannot. `side`: 'before' or 'after' for a line between rows.
 * Files from outside the app are { k: 'files' }: then run() gets the list of files.
 */
export const land = (el, f) => { places.set(el, f); return el; };

/** The move of a row in its list, or null if it would stay where it is. */
export function moved(from, list, i, after) {
  let to = i + (after ? 1 : 0); if (from.list === list) { if (to === from.i || to === from.i + 1) return null; if (from.i < to) to--; }
  return () => { const [x] = from.list.splice(from.i, 1); list.splice(to, 0, x); };
}
/** Rows that change place. `flip`: the list is shown from the last to the first. */
export const sorting = (group, list, i, done, flip = false) => (d, e) => {
  if (d.sort?.group !== group) return null; const r = e.currentRow.getBoundingClientRect(), low = e.clientY > r.top + r.height / 2, go = moved(d.sort, list, i, low !== flip);
  return go ? { say: 'Move here', side: low ? 'after' : 'before', run: () => { go(); done(); } } : { quiet: true };
};
/** A row of a list with something to hold it by, so that its fields can still be used with the mouse. */
export function sortable(el, group, list, i, done, holder = el) {
  holder.prepend(h('span.grip', { title: 'Drag to change the order', ...lift('row', '', { sort: { group, list, i } }) }, icon('grip', 12))); return land(el, sorting(group, list, i, done));
}

const FIELDS = { sound: /sound/i, video: /video/i, picture: /^(image|picture)$/i, picture2: /^(image|picture)$/i, texture: /^(texture|wall|floor texture|ceiling texture|changing texture)$/i, material: /^material$/i, shape: /^mesh$/i, mesh: /^mesh$/i, screen: /screen|before this level/i, room: /^object$/i, objects: /^(object|who|from|attached to|zone)$/i };
/** Any list of choices takes what is one of its choices. */
export function choice(d, el) {
  const label = el.getAttribute('aria-label') || ''; if (el.disabled || !FIELDS[d.k]?.test(label)) return null; const list = el.tagName === 'SELECT' ? [...el.options] : [...el.list.options];
  const o = d.k === 'objects' ? d.ids.length === 1 && list.find(x => x.value === d.ids[0] || x.value === d.n) : list.find(x => x.value === (d.k === 'room' ? 'room:' + d.id : d.n));
  return o ? { say: `${label}: ${d.label || d.n}`, run: () => { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })); } } : { no: `${d.label || d.n || 'That'} cannot be used here` };
}
function find(e) {
  const d = held || (e.dataTransfer?.types.includes('Files') ? { k: 'files' } : null); if (!d || document.querySelector('dialog[open]')) return null;
  for (let el = e.target.nodeType === 1 ? e.target : e.target.parentElement; el; el = el.parentElement) {
    e.currentRow = el; const r = places.get(el)?.(d, e) || (el.matches('select, input[list]') && choice(d, el)); if (r) return { ...r, el };
  }
  return null;
}
function unmark() { shown?.classList.remove('drop', 'before', 'after'); shown = null; badge?.remove(); badge = null; clear?.(); clear = null; }
function end() { held = null; unmark(); }
function over(e) {
  const r = find(e); if (!r || r.quiet) return unmark(); const cls = r.side || 'drop';
  if (shown !== r.el || !shown.classList.contains(cls)) { unmark(); if (r.run) { shown = r.el; shown.classList.add(cls); } }
  if (r.run) { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = r.side ? 'move' : 'copy'; } clear = r.clear || clear;
  const t = r.say || r.no; if (!badge) document.body.append(badge = h('div.dragsay')); badge.textContent = tr(t); badge.classList.toggle('bad', !r.run);
  badge.style.left = Math.min(e.clientX + 16, innerWidth - badge.offsetWidth - 6) + 'px'; badge.style.top = Math.min(e.clientY + 18, innerHeight - badge.offsetHeight - 6) + 'px';
}
function drop(e) {
  const r = find(e), files = [...e.dataTransfer?.files || []]; if (held || files.length) e.preventDefault(); end(); if (!r?.run) return; e.preventDefault(); e.stopPropagation(); r.run(files);
}
addEventListener('dragover', over, true); addEventListener('drop', drop, true); addEventListener('dragleave', e => { if (!e.relatedTarget) unmark(); }, true);
