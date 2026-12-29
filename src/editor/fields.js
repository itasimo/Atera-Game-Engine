// The rows of the panels on the right.
import { h, icon, num } from './dom.js';
export const field = (label, ...c) => h('div.f', { 'data-f': label }, h('label', { title: label }, label), ...c);
export const check = (label, v, set, disabled = false) => field(label, h('input', { type: 'checkbox', checked: !!v, disabled, 'aria-label': label, onchange: e => set(e.target.checked) }));
/** A color, and its code to type or paste. */
export function colorInput(label, v, set) {
  const code = h('input', { value: v, 'aria-label': label + ' hex', onchange: e => { const x = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(x)) { set(x); box.value = x; } else e.target.value = v; } }), box = h('input', { type: 'color', value: v, 'aria-label': label, oninput: e => { code.value = e.target.value; set(e.target.value); } });
  return h('div.row', {}, box, code);
}
export const pickColor = (label, v, set) => field(label, colorInput(label, v, set));
export const pick = (label, v, opts, set) => { const s = h('select', { 'aria-label': label, onchange: () => set(s.value) }, opts.map(([k, l]) => h('option', { value: k }, l))); s.value = v ?? ''; return s; };
export const choose = (label, v, opts, set) => field(label, pick(label, v, opts, set));
export const typed = (label, v, set, placeholder = '', list) => h('input', { value: v ?? '', 'aria-label': label, placeholder, list, onchange: e => set(e.target.value.trim()) });
export const text = (label, ...rest) => field(label, typed(label, ...rest));
export const number = (label, v, set, o = {}) => field(label, num(v, set, { step: 0.5, label, ...o }));
export const note = (...c) => h('div.note', {}, ...c);
export const button = (label, run, i, off) => h('button.btn', { onclick: run, disabled: !!off }, i ? icon(i, 14) : null, label);
export const remove = (label, run) => h('button.mini', { title: label, 'aria-label': label, onclick: run }, icon('x', 13));
const closed = new Set();
export const sec = (title, ...kids) => { const d = h('details.sec', { 'data-f': title, open: !closed.has(title) }, h('summary', {}, title), ...kids); d.addEventListener('toggle', () => d.open ? closed.delete(title) : closed.add(title)); return d; };
