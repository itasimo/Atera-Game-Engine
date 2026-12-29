import { tr } from './words.js';
export { tr, raw } from './words.js';
const SHOWN = new Set(['title', 'aria-label', 'placeholder']);
export function h(tag, attrs = {}, ...kids) {
  const [t, ...cls] = tag.split('.'); const e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const k in attrs) {
    const v = SHOWN.has(k) ? tr(attrs[k]) : attrs[k];
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className += ' ' + v; else if (k === 'html') e.innerHTML = v;
    else if (k in e && k !== 'list') e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat(3).filter(k => k != null && k !== false).map(k => t === 'code' || t === 'pre' ? k : tr(k))); return e;
}
const P = {
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  grip: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z', next: 'M5 4l10 8-10 8zM18 4v16',
  save: 'M4 3h11l4 4v13H4zM8 3v5h7V3M8 20v-7h8v7', play: 'M7 4l13 8-13 8z', stop: 'M6 6h12v12H6z', export: 'M12 3v12M7 8l5-5 5 5M4 15v5h16v-5', plus: 'M12 5v14M5 12h14',
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3', rotate: 'M20 12a8 8 0 1 1-3-6.2M20 3v5h-5', scale: 'M4 20h7M4 20v-7M4 20L20 4M20 4h-7M20 4v7',
  magnet: 'M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4zM5 8h4M15 8h4', cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', eyeoff: 'M3 12s4-6 9-6 9 6 9 6M4 20L20 4',
  bulb: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4z', spot: 'M9 3h6l2 6H7zM7 9L3 20M17 9l4 11M12 12v7',
  particles: 'M12 21c-3 0-5-2-5-5 0-3 3-4 3-8 3 2 7 4 7 8 0 3-2 5-5 5zM5 7h.01M18 4h.01M20 9h.01M7 3h.01', rect: 'M4 6h16v12H4z', group: 'M3 5h8v8H3zM13 11h8v8h-8zM11 9h6v2', person: 'M12 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7 11h10M12 9v7M12 16l-4 5M12 16l4 5', prefab: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM9 10h6v5H9z', right: 'M9 6l6 6-6 6', zone: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z', levels: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', states: 'M3 5h7v5H3zM14 14h7v5h-7zM10 7.5h5a2 2 0 0 1 2 2V14M15 12l2 2 2-2', ui: 'M3 4h18v16H3zM3 9h18M7 13h6v4H7z', film: 'M3 5h18v14H3zM7 5v14M17 5v14M3 10h4M3 14h4M17 10h4M17 14h4', text: 'M5 6V4h14v2M12 4v16M9 20h6', image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 9a1 1 0 1 0 .01 0', trigger: 'M5 5h4M15 5h4v4M19 15v4h-4M9 19H5v-4M5 9V5M13 7l-4 6h6l-4 5', world: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', check: 'M5 12l5 5 9-11', poly: 'M5 19L4 9l8-5 8 6-4 9z', portal: 'M12 3c-4 0-6 4-6 9s2 9 6 9 6-4 6-9-2-9-6-9zM12 7c-2 0-3 2-3 5s1 5 3 5 3-2 3-5-1-5-3-5z',
  select: 'M4 8V4h4M11 4h2M16 4h4v4M20 11v2M20 16v4h-4M13 20h-2M8 20H4v-4M4 13v-2',
  hand: 'M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4-1-6-4l-2-3.5c-.7-1.5 1.3-2.5 2.3-1.2L8 15',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13 4l-2 16', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', empty: 'M12 4v16M4 12h16M6 6l12 12M18 6L6 18', x: 'M6 6l12 12M18 6L6 18', search: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5', gear: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3', camera: 'M3 7h12v10H3zM15 11l6-4v10l-6-4', left: 'M15 6l-6 6 6 6', pencil: 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4', eraser: 'M4 15l9-10 7 6-8 9H8zM9 10l7 6', bucket: 'M4.5 11.5L12 4l7.5 7.5-7 7a1.5 1.5 0 0 1-2.2 0zM4.5 11.5h15M9 7V4a2 2 0 0 1 4 0v5M21 15.5c1 1.6 1.3 2.3 1.3 3a1.3 1.3 0 0 1-2.6 0c0-.7.3-1.4 1.3-3z', swap: 'M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3', picker: 'M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M14 6l2-2 4 4-2 2', mirror: 'M12 3v18M9 7l-6 10h6zM15 7l6 10h-6z', tune: 'M4 7h8M16 7h4M4 17h4M12 17h8M14 5v4M10 15v4', redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h3', undo: 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3', folder: 'M3 6h6l2 2h10v11H3z', rooms: 'M3 4h18v16H3zM3 12h7M14 12h7M12 4v5M12 15v5'
};
export const icon = (n, size = 16) => { const s = document.createElement('span'); s.className = 'ic'; s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`; return s; };
export function menu(x, y, items) {
  document.querySelector('.menu')?.remove();
  const m = h('div.menu', { role: 'menu' }, items.map(i => i === '-' ? h('hr') : i.title ? h('div.mt', {}, i.title) : h('button', { role: 'menuitem', disabled: !!i.off, onclick: () => { m.remove(); i.run(); } }, i.icon ? icon(i.icon, 14) : h('span.ic'), h('span', {}, i.label), i.key ? h('kbd', {}, i.key) : null)));
  document.body.append(m);
  m.addEventListener('keydown', e => { const l = [...m.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement), by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (by) { e.preventDefault(); l.at((i + by) % l.length)?.focus(); } if (e.key === 'Escape') m.remove(); if (by || e.key === 'Escape') e.stopPropagation(); }); m.tabIndex = -1;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px'; m.focus();
  setTimeout(() => { const off = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); } }; addEventListener('pointerdown', off, true); });
  return m;
}
/** A key that closed a dialog can still be down, and the button that opened the dialog has the focus again: Enter must not press it. */
function release() { const off = e => { if (e.repeat && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }; const early = { capture: true }; addEventListener('keydown', off, early); addEventListener('keyup', () => removeEventListener('keydown', off, early), { capture: true, once: true }); }
/** Enter in a field is a button of its dialog. */
export function enter(field, button) { field.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); if (e.repeat) return; release(); field.closest('dialog').close(button); }); return field; }
export function dialog(title, body, buttons) {
  return new Promise(ok => {
    const d = h('dialog', {}, h('h3', {}, title), body, h('div.row.end', {}, buttons.map((b, i) => h('button.btn' + (i === buttons.length - 1 ? '.primary' : ''), { onclick: () => { release(); d.close(b); } }, b))));
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue || null); }); document.body.append(d); d.showModal();
  });
}
export async function ask(title, value = '') {
  const i = enter(h('input.field', { value }), 'OK');
  const p = dialog(title, i, ['Cancel', 'OK']); i.select(); return (await p) === 'OK' ? i.value.trim() : null;
}
export function toast(text, bad) { const t = h('div.toast' + (bad ? '.bad' : ''), { role: 'status' }, text); document.body.append(t); setTimeout(() => t.remove(), bad ? 6000 : 3200); }
/** A number that is being dragged. The panel it is in is made again only at the end. */
export const dragging = { on: false, after: null };
/** Drag sideways as far as wanted: the pointer is held, and the one drawn here goes round, from one side of the page to the other. */
function dragNumber(e, move, end) {
  let d = 0, x = e.clientX, last = e.clientX, held = false, moved = false, cur = null; const root = document.documentElement, id = e.pointerId;
  const go = m => {
    if (m.pointerId !== id && !held) return; const by = held ? m.movementX : m.clientX - last; last = m.clientX; d += by * (m.shiftKey ? 10 : 1); x += by;
    if (!moved) { if (Math.abs(d) < 4) return; moved = true; dragging.on = true; document.body.classList.add('numdrag'); try { const p = root.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* then it goes as far as the screen */ } }
    if (held) { const w = innerWidth; x = ((x % w) + w) % w; cur.style.left = x + 'px'; } move(d);
  };
  const lock = () => { if (document.pointerLockElement === root) { if (!dragging.on) return document.exitPointerLock(); held = true; cur = h('div.numcur', { style: `left:${x}px;top:${e.clientY}px` }); document.body.append(cur); } else if (held) stop(); };
  const stop = () => {
    removeEventListener('pointermove', go, true); removeEventListener('pointerup', stop, true); removeEventListener('pointercancel', stop, true); removeEventListener('blur', stop); held = false; cur?.remove(); document.body.classList.remove('numdrag');
    const { after } = dragging; Object.assign(dragging, { on: false, after: null }); if (document.pointerLockElement === root) document.exitPointerLock(); setTimeout(() => document.removeEventListener('pointerlockchange', lock), 500); end(moved); after?.();
  };
  addEventListener('pointermove', go, true); addEventListener('pointerup', stop, true); addEventListener('pointercancel', stop, true); addEventListener('blur', stop); document.addEventListener('pointerlockchange', lock);
}
/** Number field: type, or drag sideways on the label/field like in Unreal. */
export function num(value, set, { step = 0.1, axis = '', min = -Infinity, max = Infinity, label = 'Value' } = {}) {
  const show = v => String(+(+v).toFixed(3));
  const i = h('input.num' + (axis ? '.' + axis : ''), { value: show(value), 'aria-label': label, spellcheck: false });
  const put = v => { v = Math.min(max, Math.max(min, v)); i.value = show(v); set(v); };
  i.addEventListener('change', () => { const v = Number(i.value.replace(',', '.')); if (isNaN(v)) i.value = show(value); else put(v); });
  i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); put(+i.value + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1)); } });
  i.addEventListener('pointerdown', e => {
    if (document.activeElement === i) return; if (e.button) return; e.preventDefault(); const v0 = +i.value; let was = v0;
    dragNumber(e, d => { const v = Math.round((v0 + d * step * 0.25) / step * 4) * step / 4; if (v !== was) put(was = v); }, moved => { if (!moved) { i.focus(); i.select(); } });
  });
  i.refresh = v => { if (document.activeElement !== i) i.value = show(v); };
  return i;
}
