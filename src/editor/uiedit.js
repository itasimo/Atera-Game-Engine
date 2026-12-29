// The UI page: screens made of parts, over a stage as big as the one of Scratch.
import { h, raw, icon, menu, ask, toast, dialog, num } from './dom.js';
import { S, commit, emit, newId, renamed } from './state.js';
import { check, choose, text, number, note, button, remove, field, pickColor } from './fields.js';
import { actionList } from './parts.js';
import { lift, land, sorting, give } from './drag.js';
import { PARTS, FONTS, ENTER, LOOPS, NEW_SCREEN, partSvg, lives } from '../engine/screens.js';
import sans from '../../node_modules/scratch-render-fonts/src/NotoSans-Medium.ttf?url';
import serif from '../../node_modules/scratch-render-fonts/src/SourceSerifPro-Regular.otf?url';
import hand from '../../node_modules/scratch-render-fonts/src/handlee-regular.ttf?url';
import marker from '../../node_modules/scratch-render-fonts/src/Knewave.ttf?url';
import curly from '../../node_modules/scratch-render-fonts/src/Griffy-Regular.ttf?url';
import pixel from '../../node_modules/scratch-render-fonts/src/Grand9K-Pixel.ttf?url';

const U = { at: 0, part: null, grid: true }; let host = null, k = 1, clip = null, fonts = false;
const list = () => S.scene.screens, screen = () => list()[U.at] || null, part = () => screen()?.items.find(p => p.id === U.part) || null, make = (type, o = {}) => ({ id: 'u' + newId(), type, name: PARTS[type][0], x: 0, y: 0, ...structuredClone(PARTS[type][1]), ...o });
const uniq = (names, base) => { let n = base, i = 2; while (names.includes(n)) n = `${base} ${i++}`; return n; };
const save = () => { commit(); draw(); };
/** Ready-made screens. */
const READY = {
  'Main menu': () => ({ show: 'start', pause: true, alone: true, items: [make('box', { name: 'Back', w: 480, h: 360, fill: '#0c1424', radius: 0, clear: 35 }), make('text', { name: 'Title', y: 90, w: 440, h: 60, text: S.scene.name, size: 42, enter: 'drop' }), make('button', { name: 'Play', y: -10, w: 150, h: 42, enter: 'rise', actions: [{ do: 'screen', screen: uniq(list().map(s => s.name), 'Main menu'), on: false }] })] }),
  'Pause menu': () => ({ key: 'p', pause: true, items: [make('box', { name: 'Back', w: 240, h: 170, enter: 'fade' }), make('text', { name: 'Title', y: 45, text: 'Paused', size: 28 }), make('button', { name: 'Continue', y: -5, w: 150, text: 'Continue', actions: [{ do: 'screen', screen: uniq(list().map(s => s.name), 'Pause menu'), on: false }] }), make('button', { name: 'Again', y: -52, w: 150, text: 'Start again', fill: '#4a5262', actions: [{ do: 'screen', screen: uniq(list().map(s => s.name), 'Pause menu'), on: false }, { do: 'restart' }] })] }),
  'Game HUD': () => ({ show: 'level', items: [make('box', { name: 'Back', x: -160, y: 150, w: 140, h: 44, clear: 45 }), make('text', { name: 'Score', x: -160, y: 158, w: 130, h: 20, text: 'Score {game.score}', size: 16 }), make('bar', { name: 'Life', x: -160, y: 141, w: 120, h: 10, value: 'game.life / 100' })] }),
  'Loading screen': () => ({ items: [make('box', { name: 'Back', w: 480, h: 360, fill: '#10141c', radius: 0, clear: 0 }), make('spinner', { name: 'Spinner', y: 40 }), make('bar', { name: 'Progress', y: -40, w: 260, h: 12, value: 'loading', fill: '#4aa3ff' }), make('text', { name: 'Percent', y: -70, text: 'Loading {loading}%', size: 16 })] }),
  'Message box': () => ({ items: [make('box', { name: 'Back', y: -125, w: 440, h: 80, enter: 'rise', clear: 12 }), make('text', { name: 'Who', x: -110, y: -103, w: 200, h: 24, text: 'Villager', size: 15, color: '#ffd36a', align: 'left' }), make('text', { name: 'Words', y: -132, w: 420, h: 40, text: 'Welcome! Follow me.', size: 17, align: 'left' })] })
};
export function uiPage(el) { host = el; if (!fonts) { fonts = true; Promise.all([['Sans Serif', sans], ['Serif', serif], ['Handwriting', hand], ['Marker', marker], ['Curly', curly], ['Pixel', pixel]].map(([n, u]) => new FontFace(n, `url(${u})`).load().then(f => document.fonts.add(f)))).then(() => refreshUi()).catch(e => console.warn('Fonts', e)); } draw(); }
export const refreshUi = () => { if (host?.isConnected && host.offsetParent) { const a = document.activeElement; if (host.querySelector('.inspect')?.contains(a) && a.matches('input,textarea')) paint(); else draw(); } };
const DEMO = { text: v => v.replace(/\{([^{}]*)\}/g, (_, e) => e.trim() === 'loading' ? '60' : '12') };
function look(p) {
  const A = S.scene.assets, img = (d, f) => h('img', { src: `data:image/${f === 'jpg' ? 'jpeg' : f};base64,${d}`, alt: '', draggable: false });
  if (p.type === 'image') { const a = A.images[p.image]; return a ? img(a.data, a.format) : h('div.hole', {}, icon('image', 20), 'Choose an image'); } if (p.type === 'film') { const a = A.videos[p.video]; return a ? img(a.frames[0], a.format) : h('div.hole', {}, icon('film', 20), 'Choose a video'); }
  return h('div', { html: partSvg({ ...p, ...(p.text && { text: DEMO.text(p.text) }) }, p.type === 'bar' ? (isNaN(p.value) ? 0.6 : +p.value) : 0) });
}
const style = p => `left:${240 + p.x - p.w / 2}px;top:${180 - p.y - p.h / 2}px;width:${p.w}px;height:${p.h}px;opacity:${1 - (p.clear || 0) / 100}`;
let stage = null;
function paint() {
  const s = screen(); if (!stage || !s) return; stage.replaceChildren(...s.items.map(p => h('div.part' + (p.id === U.part ? '.on' : ''), { style: style(p) + (p.hidden ? ';display:none' : ''), 'data-id': p.id }, look(p))));
  const p = part(); if (p && !p.hidden) stage.append(h('div.frame', { style: `left:${240 + p.x - p.w / 2}px;top:${180 - p.y - p.h / 2}px;width:${p.w}px;height:${p.h}px;--k:${k}` }, ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e'].map(c => h('i.' + c, { 'data-c': c }))));
}
function grab(e) {
  if (e.button) return; const s = screen(), r = stage.getBoundingClientRect(), at = x => [(x.clientX - r.left) / k, (x.clientY - r.top) / k], c = e.target.dataset?.c, from = at(e), inside = p => !p.hidden && Math.abs(from[0] - 240 - p.x) <= p.w / 2 && Math.abs(180 - from[1] - p.y) <= p.h / 2;
  if (!c) { const now = part(), hit = now && inside(now) && now.w * now.h < 480 * 300 ? now : s.items.findLast(inside); if ((hit?.id || null) !== U.part) { U.part = hit?.id || null; draw(); } if (!hit) return; } const p = part(); if (!p) return; e.preventDefault(); host.focus?.();
  const was = { ...p }, g = U.grid ? 5 : 1, q = v => Math.round(v / g) * g; let moved = false; const guides = h('div.guides'); stage.append(guides);
  const mv = x => {
    const b = at(x), dx = b[0] - from[0], dy = from[1] - b[1]; if (!moved && Math.hypot(dx, dy) * k < 3) return; moved = true;
    if (!c) { p.x = q(was.x + dx); p.y = q(was.y + dy); const lines = []; for (const [ax, z] of [['x', 'w'], ['y', 'h']]) for (const o of [{ x: 0, y: 0, w: 480, h: 360 }, ...s.items.filter(o => o !== p && !o.hidden)]) for (const e2 of [0, 1, -1]) if (Math.abs(p[ax] + e2 * p[z] / 2 - o[ax] - e2 * o[z] / 2) < 4 / k) { p[ax] = o[ax] + e2 * (o[z] - p[z]) / 2; lines.push([ax, o[ax] + e2 * o[z] / 2]); break; } guides.replaceChildren(...lines.map(([ax, v]) => h('i', { style: ax === 'x' ? `left:${240 + v}px;top:0;width:${1 / k}px;height:360px` : `top:${180 - v}px;left:0;height:${1 / k}px;width:480px` }))); }
    else { const l = [was.x - was.w / 2, was.x + was.w / 2], t = [was.y - was.h / 2, was.y + was.h / 2]; if (c.includes('w')) l[0] = Math.min(l[1] - 4, q(l[0] + dx)); if (c.includes('e')) l[1] = Math.max(l[0] + 4, q(l[1] + dx)); if (c.includes('s')) t[0] = Math.min(t[1] - 4, q(t[0] + dy)); if (c.includes('n')) t[1] = Math.max(t[0] + 4, q(t[1] + dy)); Object.assign(p, { x: (l[0] + l[1]) / 2, y: (t[0] + t[1]) / 2, w: l[1] - l[0], h: t[1] - t[0] }); }
    const d = stage.querySelector('.part.on'), f = stage.querySelector('.frame'); if (d) { d.style.cssText = style(p); if (c) d.replaceChildren(look(p)); } if (f) for (const z of ['left', 'top', 'width', 'height']) f.style[z] = d.style[z];
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); guides.remove(); if (moved) save(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
/** Where the mouse is on the stage, on the grid. */
const spot = e => { const r = stage.getBoundingClientRect(), g = U.grid ? 5 : 1, q = v => Math.round(v / g) * g; return { x: Math.max(-240, Math.min(240, q((e.clientX - r.left) / k - 240))), y: Math.max(-180, Math.min(180, q(180 - (e.clientY - r.top) / k))) }; };
/** A picture or a video dropped on the stage. */
function place(d, at, into) {
  const film = d.k === 'video', a = S.scene.assets[film ? 'videos' : 'images'][d.n]; if (!a) return; const z = Math.min(1, 480 / a.w, 360 / a.h), w = Math.round(a.w * z), t = Math.round(a.h * z), one = { [film ? 'video' : 'image']: d.n };
  if (into) { Object.assign(into, one, { h: Math.round(into.w * a.h / a.w) }); U.part = into.id; return save(); } addPart(film ? 'film' : 'image', { ...one, name: d.n, w, h: t, ...at });
}
function onStage(d, e) {
  if (d.k === 'part') { const at = spot(e); return { say: `Add ${PARTS[d.n][0]} here`, run: () => addPart(d.n, at) }; }
  if (d.k === 'files') { const at = spot(e); return { say: 'Import and put here', run: async l => { for (const m of await give.import(l, 'Picture for the screen')) if (['video', 'picture2'].includes(m.k)) place(m, at); } }; }
  if (!['picture', 'picture2', 'video'].includes(d.k)) return null; if (d.k !== 'video' && !S.scene.assets.images[d.n]) return { no: 'Only imported pictures can be on a screen' };
  const type = d.k === 'video' ? 'film' : 'image', at = spot(e), hole = screen().items.findLast(p => p.type === type && !p.hidden && !S.scene.assets[type === 'film' ? 'videos' : 'images'][p[type === 'film' ? 'video' : 'image']] && Math.abs(at.x - p.x) <= p.w / 2 && Math.abs(at.y - p.y) <= p.h / 2);
  return { say: hole ? `${d.n} in ${hole.name}` : `Add ${d.n} here`, run: () => place(d, at, hole) };
}
function addPart(type, o) { const s = screen(), p = make(type, o); p.name = uniq(s.items.map(q => q.name), p.name); s.items.push(p); U.part = p.id; save(); }
function addScreen(kind) { const n = uniq(list().map(s => s.name), kind || 'Screen'); list().push({ ...structuredClone(NEW_SCREEN), ...(kind ? READY[kind]() : {}), id: newId(), name: n }); U.at = list().length - 1; U.part = null; if (kind === 'Loading screen' && !S.scene.world.loading?.screen) { S.scene.world.loading = { screen: n, seconds: 1 }; toast('It is now the loading screen of the game: see World Settings'); } save(); }
const drop = () => { const s = screen(); s.items = s.items.filter(p => p.id !== U.part); U.part = null; save(); }, copy = (p, by = 10) => { const s = screen(), c = { ...structuredClone(p), id: 'u' + newId(), name: uniq(s.items.map(q => q.name), p.name.replace(/ \d+$/, '')), x: p.x + by, y: p.y - by }; s.items.push(c); U.part = c.id; save(); };
/** Keys while this page is open. True if it was for it. */
export function uiKey(e) {
  const p = part(), c = e.ctrlKey || e.metaKey, n = e.key.toLowerCase(), d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[n]; if (c && n === 'v') { if (clip && screen()) copy(clip); return true; } if (!p) return ['delete', 'd', 'c', 'g', 'a'].includes(n);
  if (n === 'delete') drop(); else if (c && n === 'd') copy(p); else if (c && n === 'c') clip = structuredClone(p); else if (n === 'escape') { U.part = null; draw(); } else if (d) { const m = e.shiftKey ? 10 : 1; p.x += d[0] * m; p.y += d[1] * m; commit('uimove'); draw(); } else return c && 'ga'.includes(n); return true;
}
function draw() {
  if (!host) return; const L = list(); if (U.at >= L.length) U.at = Math.max(0, L.length - 1); const s = screen(), news = e => menu(e.clientX, e.clientY, [{ label: 'Empty screen', icon: 'ui', run: () => addScreen() }, '-', ...Object.keys(READY).map(n => ({ label: n, icon: 'ui', run: () => addScreen(n) }))]);
  if (!s) return host.replaceChildren(h('div.blank', {}, icon('ui', 34), h('h3', {}, 'Screens'), h('p', {}, 'Menus, HUDs, message boxes and loading screens. They are made of sprites, so they cost almost nothing while the game runs.'), button('Add a screen', news, 'plus')));
  stage = h('div.uistage'); const wrap = h('div.uiroom', { onpointerdown: grab, oncontextmenu: e => { e.preventDefault(); if (part()) menu(e.clientX, e.clientY, [{ label: 'Duplicate', key: 'Ctrl+D', run: () => copy(part()) }, { label: 'Bring to front', run: () => order(1e9) }, { label: 'Send to back', run: () => order(-1e9) }, '-', { label: 'Delete', key: 'Del', run: drop }]); } }, h('div.uibox', {}, stage));
  const order = by => { const p = part(), a = s.items, i = a.indexOf(p), to = Math.max(0, Math.min(a.length - 1, i + by)); a.splice(i, 1); a.splice(to, 0, p); save(); };
  const row = p => land(h('div.item' + (p.id === U.part ? '.on' : ''), { ...lift('uipart', p.name, { sort: { group: 'uipart', list: s.items, i: s.items.indexOf(p) } }), role: 'option', onclick: () => { U.part = p.id; draw(); } }, h('button', { title: p.hidden ? 'Not in the game' : 'In the game', 'aria-label': 'Show or hide', onclick: e => { e.stopPropagation(); if (p.hidden) delete p.hidden; else p.hidden = true; save(); } }, icon(p.hidden ? 'eyeoff' : 'eye', 14)), h('span.nm', {}, raw(p.name)), h('span.ty', {}, PARTS[p.type][0])), sorting('uipart', s.items, s.items.indexOf(p), save, true));
  const old = host.querySelector('.inspect')?.scrollTop || 0;
  host.replaceChildren(h('div.pagebar', {}, Object.entries(PARTS).map(([t, [l]]) => Object.assign(button(l, () => addPart(t), { text: 'text', button: 'rect', box: 'rect', image: 'image', bar: 'rect', spinner: 'rotate', film: 'film' }[t]), { title: 'Click, or drag onto the screen' }, lift('part', t))), h('span.grow'), h('button.tb' + (U.grid ? '.on' : ''), { title: 'Snap to a grid of 5', 'aria-label': 'Snap', onclick: () => { U.grid = !U.grid; draw(); } }, icon('magnet'))),
    h('div.pagebody', {}, h('div.uilist', {}, h('header', {}, h('b', {}, 'Screens'), h('span.grow'), h('button.mini', { title: 'Add a screen', 'aria-label': 'Add a screen', onclick: news }, icon('plus', 14))), h('div.list', {}, L.map((q, i) => land(h('div.item' + (i === U.at ? '.on' : ''), { ...lift('screen', q.name, { sort: { group: 'screen', list: L, i } }), role: 'option', onclick: () => { U.at = i; U.part = null; draw(); } }, icon('ui', 14), h('span.nm', {}, raw(q.name)), h('span.ty', {}, q.key || { start: 'start', level: 'levels' }[q.show] || '')), sorting('screen', L, i, () => { U.at = L.indexOf(s); save(); })))), h('header', {}, h('b', {}, 'Parts')), h('div.list', {}, s.items.toReversed().map(row))), wrap, h('div.inspect', {}, part() ? about(part(), s, order) : aboutScreen(s))));
  land(wrap, onStage); const fit = () => { const w = wrap.clientWidth - 40, t = wrap.clientHeight - 40; if (w < 50 || t < 50) return; k = Math.min(w / 480, t / 360, 2.5); stage.parentNode.style.cssText = `width:${480 * k}px;height:${360 * k}px`; stage.style.transform = `scale(${k})`; paint(); }; fit(); new ResizeObserver(fit).observe(wrap); host.querySelector('.inspect').scrollTop = old;
}
function aboutScreen(s) {
  const n = (k, v) => { s[k] = v; save(); };
  return [h('h4', {}, 'Screen'), text('Name', s.name, v => { if (!v || v === s.name) return; const to = uniq(list().filter(q => q !== s).map(q => q.name), v); renamed('screen', s.name, to); s.name = to; save(); }), choose('Shown', s.show, [['script', 'When a trigger, a button or a script says so'], ['start', 'When the game begins'], ['level', 'At the beginning of each level']], v => n('show', v)), text('Keyboard key', s.key, v => n('key', v), 'shows and hides it'),
    check('Stops the game', s.pause, v => n('pause', v)), check('Hides the other screens', s.alone, v => n('alone', v)), note(`In a script: showScreen("${s.name}"), hideScreen("${s.name}")`), note('While the game is stopped the 3D view is not drawn again, so a menu is always smooth.'),
    note(button('Duplicate', () => { const c = structuredClone(s); c.id = newId(); c.name = uniq(list().map(q => q.name), s.name); for (const p of c.items) p.id = 'u' + newId(); list().push(c); U.at = list().length - 1; save(); }), button('Delete', async () => { if (await dialog(`Delete ${s.name}?`, h('p', {}, 'You can undo this.'), ['Cancel', 'Delete']) !== 'Delete') return; list().splice(U.at, 1); renamed('screen', s.name, ''); U.part = null; save(); }))];
}
function about(p, s, order) {
  const put = (k2, v) => { p[k2] = v; commit(p.id + k2); paint(); }, now = (k2, v) => { p[k2] = v; save(); }, A = S.scene.assets, words = p.type === 'text' || p.type === 'button', pair = (l, a, b, min) => field(l, h('div.v3.two', {}, num(p[a], v => put(a, v), { step: 1, axis: 'x', label: l + ' X', min }), num(p[b], v => put(b, v), { step: 1, axis: 'y', label: l + ' Y', min })));
  const area = words ? field('Text', h('textarea', { rows: 2, value: p.text || '', 'aria-label': 'Text', oninput: e => put('text', e.target.value) })) : null, game = lives(p) === 'game';
  return [h('h4', {}, PARTS[p.type][0]), text('Name', p.name, v => { if (v) { p.name = uniq(s.items.filter(q => q !== p).map(q => q.name), v); save(); } }), pair('Position', 'x', 'y'), pair('Size', 'w', 'h', 2), note(button('Centre', () => { p.x = 0; save(); }), button('Middle', () => { p.y = 0; save(); }), button('Fill', () => { Object.assign(p, { x: 0, y: 0, w: 480, h: 360 }); save(); })),
    area, words ? note('{game.score} shows a value of the game.', game ? ' It is drawn with the letters of the HUD, which are fast to change: the font is not used.' : '') : null, ...(words ? [number('Text size', p.size, v => put('size', v), { step: 1, min: 4, max: 120 }), pickColor('Text color', p.color, v => put('color', v)), game ? null : choose('Font', p.font, FONTS.map(f => [f, f]), v => put('font', v)), choose('Align', p.align, [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], v => put('align', v))] : []),
    p.fill ? pickColor('Color', p.fill, v => put('fill', v)) : null, p.type === 'bar' ? pickColor('Behind', p.back, v => put('back', v)) : null, p.type === 'bar' ? text('Value', p.value, v => put('value', v || '0'), 'game.life / 100') : null, p.type === 'bar' ? note('From 0 (empty) to 1 (full). Write loading for the progress of a loading screen.') : null, ['box', 'button'].includes(p.type) ? number('Round corners', p.radius || 0, v => put('radius', v), { step: 1, min: 0 }) : null,
    p.type === 'image' ? choose('Image', p.image, [['', Object.keys(A.images).length ? 'Choose…' : 'Import one first'], ...Object.keys(A.images).map(n => [n, n])], v => { const a = A.images[v]; if (a) p.h = Math.round(p.w * a.h / a.w); now('image', v); }) : null, p.type === 'film' ? choose('Video', p.video, [['', Object.keys(A.videos).length ? 'Choose…' : 'Import one first'], ...Object.keys(A.videos).map(n => [n, n])], v => { const a = A.videos[v]; if (a) p.h = Math.round(p.w * a.h / a.w); now('video', v); }) : null,
    p.pen || game && p.type !== 'button' ? null : number('Transparent %', p.clear || 0, v => put('clear', v), { step: 5, min: 0, max: 100 }),
    ...(p.pen || game && p.type !== 'button' ? [] : [choose('Appears', p.enter || 'none', Object.entries(ENTER), v => now('enter', v)), choose('Then', p.loop || 'none', Object.entries(LOOPS), v => now('loop', v))]),
    ['text', 'box', 'bar'].includes(p.type) ? check('Drawn by the pen', p.pen, v => { if (v) p.pen = true; else delete p.pen; save(); }) : null, p.pen ? note('It is under everything made of sprites, has square corners, and costs time in every frame. Sprites are faster.') : null,
    ...(p.type === 'button' ? [text('Keyboard key', p.key, v => now('key', v), 'does the same'), note(h('b', {}, 'When it is clicked')), ...actionList(p.actions ||= [], { byName: true, done: save }), note(`In a script: clicked("${s.name}/${p.name}")`)] : []), note(button('Forward', () => order(1)), button('Back', () => order(-1)), button('Delete', drop))];
}
