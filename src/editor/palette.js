// Ctrl+P: one box that finds commands, objects, scripts and levels.
import { h, icon, tr } from './dom.js';

/** Best first: what starts with the words, then a word that starts with them, then anything that has them all. */
export function search(items, text, most = 50) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean), t = words.join(' ');
  const score = i => { const l = tr(i.label).toLowerCase(), all = `${l} ${tr(i.kind || '').toLowerCase()} ${i.label.toLowerCase()}`; if (!words.every(w => all.includes(w))) return -1; return l === t ? 4 : l.startsWith(t) ? 3 : l.split(/[\s_.]+/).some(w => w.startsWith(words[0] ?? '')) ? 2 : 1; };
  return items.map((i, at) => [score(i), at, i]).filter(r => r[0] >= 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, most).map(r => r[2]);
}
/** `from(words)`: what to show for what is written, instead of choosing among `items`. */
export function palette(items, { hint = 'Find a command, an object, a script or a level', from, start = '', none = 'Nothing found' } = {}) {
  document.querySelector('.menu')?.remove(); let found = [], at = 0;
  const list = h('div.found', { role: 'listbox', id: 'found' }), find = h('input', { value: start, placeholder: hint, 'aria-label': 'Find', 'aria-controls': 'found', oninput: () => { at = 0; draw(); } });
  const d = h('dialog.palette', {}, h('div.search', {}, icon('search', 16), find), list);
  const run = i => { if (!i) return; d.close(); i.run(); };
  const mark = () => { [...list.children].forEach((b, k) => { b.classList?.toggle('on', k === at); b.setAttribute('aria-selected', k === at); }); list.children[at]?.scrollIntoView({ block: 'nearest' }); };
  const draw = () => { found = from ? from(find.value) : search(items, find.value); list.replaceChildren(...(found.length ? found.map((i, k) => h('button', { role: 'option', tabIndex: -1, onclick: () => run(i), onpointermove: () => { if (at !== k) { at = k; mark(); } } }, i.icon ? icon(i.icon, 14) : h('span.ic'), h('span.nm', {}, i.label), h('span.dim', {}, i.kind || ''), i.key ? h('kbd', {}, i.key) : null)) : [h('div.note', {}, none)])); if (found.length) mark(); };
  find.addEventListener('keydown', e => { const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (by && found.length) { e.preventDefault(); at = (at + by + found.length) % found.length; mark(); } else if (e.key === 'Enter') { e.preventDefault(); run(found[at]); } });
  d.addEventListener('pointerdown', e => { if (e.target === d) d.close(); }); d.addEventListener('close', () => d.remove());
  document.body.append(d); draw(); d.showModal(); find.focus(); find.select();
}
