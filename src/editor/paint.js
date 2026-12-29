// The picture editor of the Assets page: textures and sprites, one frame or many. It writes the same data that importing a file gives.
import { h, icon, num, toast } from './dom.js';
import { S, commit, emit } from './state.js';
import { field, note, button, colorInput } from './fields.js';
import { lift, land, moved } from './drag.js';
import { takeOut, putDown, rectOf, brush, line, flood, swap, colorsOf, reduce, toTexture, fromTexture, resize, MOST_COLORS, MOST_FRAMES } from './pixels.js';
import { solidColor } from '../sector/textures.js';

const T = { tool: 'pen', color: '#e0703a', size: 1, mirror: false, ghost: false, kept: null }; // the same for every picture
const TOOLS = [['pen', 'pencil', 'Draw (B)', 'Draw'], ['erase', 'eraser', 'Erase (E)', 'Erase'], ['fill', 'bucket', 'Bucket: fill an area with the color (G)', 'Bucket'], ['select', 'select', 'Select: draw a rectangle, then drag it to move only those pixels. Ctrl + drag leaves a copy; arrows, Delete, Ctrl+C and Ctrl+V work too (S)', 'Select'], ['swap', 'swap', 'Change a color everywhere, in all the frames', 'Recolor'], ['pick', 'picker', 'Take a color (or right-click with any tool)', 'Pick'], ['hand', 'hand', 'Move the view (or hold Space, or drag with the wheel pressed) (H)', 'Move']];
const hex2 = v => v.toString(16).padStart(2, '0');
/** The pixels of something that can be drawn. */
export function pixelsOf(img, w, h, y = 0) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); y === null ? g.drawImage(img, 0, 0, w, h) : g.drawImage(img, 0, y, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, out = []; for (let i = 0; i < d.length; i += 4) out.push(d[i + 3] < 8 ? null : '#' + hex2(d[i]) + hex2(d[i + 1]) + hex2(d[i + 2]) + (d[i + 3] > 250 ? '' : hex2(d[i + 3]))); return out;
}
const canvases = new WeakMap();
/** A small canvas with these pixels, one for each. */
export function canvasOf(px, w, h) {
  let c = canvases.get(px); if (c) return c; c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h);
  px.forEach((v, i) => { if (v) { const n = parseInt(v.slice(1, 7), 16); d.data.set([n >> 16, n >> 8 & 255, n & 255, v.length > 7 ? parseInt(v.slice(7), 16) : 255], i * 4); } }); g.putImageData(d, 0, 0); canvases.set(px, c); return c;
}
export const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This picture cannot be read')); i.src = src; });
const urls = new WeakMap(), png = (px, w, h) => { if (!urls.has(px)) urls.set(px, canvasOf(px, w, h).toDataURL('image/png').split(',')[1]); return urls.get(px); };
/** Frames as a picture for sprites, the way importing makes it. */
export const toImage = ({ frames, w, h, fps }) => { const all = frames.map(f => png(f, w, h)); return { data: all[0], format: 'png', w, h, ...(all.length > 1 && { frames: all, fps }) }; };
async function read(kind, asset) {
  if (kind === 'texture') return fromTexture(asset); const { w, h } = asset, frames = [];
  for (const d of asset.frames || [asset.data]) frames.push(pixelsOf(await loadImage(`data:image/${asset.format};base64,${d}`), w, h, null)); return { w, h, fps: asset.fps || 8, frames };
}
const checks = (g, w, h, s = 8) => { for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = (x + y) / s % 2 ? '#2b2d32' : '#222428'; g.fillRect(x, y, s, s); } };

/** `extra`: more rows for the panel on the right. `saved(asset)`: what is in the project now. */
export async function painter(host, kind, name, { extra = () => [], saved }) {
  const list = S.scene.assets[kind === 'texture' ? 'textures' : 'images'], flat = kind === 'texture'; let P; try { P = await read(kind, list[name]); } catch (e) { return host.replaceChildren(note(e.message)); }
  if (!host.isConnected) return; let at = 0, zoom = 0, base = null, vx = 0, vy = 0, space = false, sel = null; // zoom 0: all of it, in the middle. vx, vy: how far from the middle it was moved
  const cv = h('canvas.paper'), room = h('div.paperroom', {}, cv), tools = h('div.pagebar.wraps'), strip = h('div.frames'), side = h('div.inspect'), look = h('canvas.look', { width: 256, height: flat ? 160 : 200 });
  const save = (key = null) => { list[name] = flat ? { ...(list[name].size && {}), ...toTexture(P) } : toImage(P); saved(list[name]); commit(key, 'assets'); emit('scene'); };
  const put = (frames, key) => { P.frames = frames; at = Math.min(at, frames.length - 1); save(key); all(); }, one = px => P.frames.map((f, i) => i === at ? px : f);
  const fit = () => Math.max(1, Math.min(24, Math.floor(Math.min((room.clientWidth - 30) / P.w, (room.clientHeight - 30) / P.h))));
  const said = h('span.zoomed');
  /** Puts the picture where the view wants it. Some of it always stays in sight. */
  const place = () => {
    const z = zoom || fit(), W = room.clientWidth, H = room.clientHeight, w = P.w * z, hh = P.h * z, mx = Math.max(0, (W + w) / 2 - 40), my = Math.max(0, (H + hh) / 2 - 40);
    if (!zoom) vx = vy = 0; vx = Math.max(-mx, Math.min(mx, vx)); vy = Math.max(-my, Math.min(my, vy)); cv.style.transform = `translate(${Math.round((W - w) / 2 + vx)}px, ${Math.round((H - hh) / 2 + vy)}px)`; said.textContent = z * 100 + '%';
  };
  const draw = (px = P.frames[at]) => {
    const z = zoom || fit(), g = cv.getContext('2d'); if (cv.width !== P.w * z || cv.height !== P.h * z) { cv.width = P.w * z; cv.height = P.h * z; } g.imageSmoothingEnabled = false; checks(g, cv.width, cv.height);
    if (T.ghost && at > 0) { g.globalAlpha = 0.3; g.drawImage(canvasOf(P.frames[at - 1], P.w, P.h), 0, 0, cv.width, cv.height); g.globalAlpha = flat ? 0.75 : 1; } g.drawImage(canvasOf(px, P.w, P.h), 0, 0, cv.width, cv.height); g.globalAlpha = 1;
    if (z >= 7) { g.fillStyle = 'rgba(0,0,0,.22)'; for (let x = 1; x < P.w; x++) g.fillRect(x * z, 0, 1, cv.height); for (let y = 1; y < P.h; y++) g.fillRect(0, y * z, cv.width, 1); } if (T.mirror) { g.fillStyle = '#ff8a3d'; g.fillRect(cv.width / 2 - 1, 0, 1, cv.height); }
    if (sel) { g.lineWidth = 1; for (const [c, o] of [['#000', 0], ['#fff', 4]]) { g.strokeStyle = c; g.setLineDash([4, 4]); g.lineDashOffset = o; g.strokeRect(sel.x * z + 0.5, sel.y * z + 0.5, sel.w * z - 1, sel.h * z - 1); } g.setLineDash([]); } place();
  };
  /** Bigger or smaller, with the point (x, y) of the window that stays where it is. */
  const zoomTo = (z, x, y) => {
    const was = zoom || fit(), r = room.getBoundingClientRect(); z = Math.max(1, Math.min(40, z)); if (z === was) return; const dx = (x ?? r.left + r.width / 2) - r.left - r.width / 2, dy = (y ?? r.top + r.height / 2) - r.top - r.height / 2;
    vx = dx - (dx - vx) * z / was; vy = dy - (dy - vy) * z / was; zoom = z; draw();
  };
  const step = (d, x, y) => { const z = zoom || fit(); zoomTo(z + d * Math.max(1, Math.round(z / 8)), x, y); };
  /** The selected pixels, off the frame. After a move they are still apart from what is below them, until the frame changes. */
  const taken = (copy = false) => { const px = P.frames[at]; if (sel.made !== px) { Object.assign(sel, takeOut(px, P.w, sel, flat ? T.color : null), { cw: sel.w }); } if (copy) sel.rest = px; };
  const shift = (x, y) => { sel.x = x; sel.y = y; return putDown(sel.rest, P.w, P.h, sel.cut, sel.cw, x, y); }, settle = px => { sel.made = px; put(one(px)); };
  const inSel = ([x, y]) => sel && x >= sel.x && y >= sel.y && x < sel.x + sel.w && y < sel.y + sel.h;
  const choose = r => { sel = r; draw(); };
  const wipe = () => { taken(); const px = sel.rest; sel = null; put(one(px)); }, keep = () => { const px = P.frames[at]; T.kept = sel.made === px ? { cut: sel.cut, w: sel.w, h: sel.h } : { cut: takeOut(px, P.w, sel).cut, w: sel.w, h: sel.h }; };
  const paste = () => { const { cut, w, h: hh } = T.kept, x = Math.floor((P.w - w) / 2), y = Math.floor((P.h - hh) / 2), rest = P.frames[at]; T.tool = 'select'; sel = { x, y, w, h: hh, cut, cw: w, rest }; settle(shift(x, y)); bar(); };
  const hand = () => room.classList.toggle('hand', space || T.tool === 'hand');
  const where = e => { const r = cv.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / r.width * P.w), Math.floor((e.clientY - r.top) / r.height * P.h)]; }, inside = ([x, y]) => x >= 0 && y >= 0 && x < P.w && y < P.h;
  cv.oncontextmenu = e => e.preventDefault();
  room.onpointerdown = e => {
    if (e.target !== cv && e.target !== room) return;
    if (room.onpointermove) return; // one thing at a time
    if (e.button === 1 || (e.button === 0 && (space || T.tool === 'hand'))) { // move the view
      e.preventDefault(); zoom ||= fit(); let x = e.clientX, y = e.clientY; room.setPointerCapture(e.pointerId); room.classList.add('moving');
      room.onpointermove = m => { vx += m.clientX - x; vy += m.clientY - y; x = m.clientX; y = m.clientY; place(); }; room.onpointerup = room.onpointercancel = () => { room.onpointermove = room.onpointerup = room.onpointercancel = null; room.classList.remove('moving'); }; return;
    }
    if (T.tool === 'select' && !e.button) {
      const p = where(e), end = f => { room.onpointerup = room.onpointercancel = () => { room.onpointermove = room.onpointerup = room.onpointercancel = null; f(); }; }; room.setPointerCapture(e.pointerId);
      if (inSel(p)) { taken(e.ctrlKey || e.metaKey); const { x, y } = sel; let now = null; room.onpointermove = m => { const q = where(m), X = x + q[0] - p[0], Y = y + q[1] - p[1]; if (X === sel.x && Y === sel.y) return; now = shift(X, Y); draw(now); }; return end(() => { if (now) settle(now); }); }
      let drawn = false; choose(null); room.onpointermove = m => { const q = where(m); if (!drawn && q[0] === p[0] && q[1] === p[1]) return; drawn = true; choose(rectOf(p, q, P.w, P.h)); }; return end(() => {});
    }
    const p = where(e), px = P.frames[at]; if (e.button === 2 || T.tool === 'pick') { const c = inside(p) && px[p[1] * P.w + p[0]]; if (c) { T.color = c.slice(0, 7); if (e.button !== 2) T.tool = 'pen'; bar(); panel(); } return; } if (e.button) return;
    if (T.tool === 'fill') return inside(p) && put(one(flood(px, P.w, P.h, ...p, T.color))); if (T.tool === 'swap') { const c = inside(p) && px[p[1] * P.w + p[0]]; return c && c !== T.color ? put(P.frames.map(f => swap(f, c, T.color))) : null; }
    const ink = T.tool === 'erase' ? null : T.color, now = px.slice(); let last = p, changed = false; base = px; room.setPointerCapture(e.pointerId);
    const to = q => { for (const [x, y] of line(...last, ...q)) for (const k of brush(P.w, P.h, x, y, T.size, T.mirror)) if (now[k] !== ink) { now[k] = ink; changed = true; } last = q; canvases.delete(now); draw(now); };
    to(p); room.onpointermove = m => to(where(m)); room.onpointerup = room.onpointercancel = () => { room.onpointermove = room.onpointerup = room.onpointercancel = null; if (changed) put(one(now)); };
  };
  // the wheel zooms where the mouse is; with Shift, or sideways on a touchpad, it moves
  room.onwheel = e => { e.preventDefault(); if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { zoom ||= fit(); vx -= e.deltaX || e.deltaY; place(); } else if (e.deltaY) step(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY); };
  const typing = e => e.target.closest?.('input:not([type=checkbox]),textarea,select,.cm-editor') || document.querySelector('dialog'), stop = new AbortController(), listen = (n, f) => addEventListener(n, e => cv.isConnected ? f(e) : stop.abort(), { signal: stop.signal, capture: true });
  listen('keydown', e => {
    if (typing(e) || !room.offsetParent) return; const key = e.key.toLowerCase(), did = () => { e.preventDefault(); e.stopPropagation(); };
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey) { if (key === 'c' && sel) { keep(); return did(); } if (key === 'x' && sel) { keep(); wipe(); return did(); } if (key === 'v' && T.kept) { paste(); return did(); } if (key === 'a') { T.tool = 'select'; bar(); choose({ x: 0, y: 0, w: P.w, h: P.h }); return did(); } }
    if (sel && !e.ctrlKey && !e.metaKey && !e.altKey) { const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key]; if (d) { taken(); settle(shift(sel.x + d[0], sel.y + d[1])); return did(); } if (key === 'delete' || key === 'backspace') { wipe(); return did(); } if (key === 'escape') { choose(null); return did(); } }
    const tool = !e.ctrlKey && !e.metaKey && !e.altKey && { b: 'pen', e: 'erase', g: 'fill', s: 'select', h: 'hand' }[key]; if (tool) { if (!(flat && tool === 'erase')) take(tool); return did(); }
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || !room.offsetParent || e.target.matches?.('button:focus-visible')) return; const by = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
    if (e.code === 'Space') { space = true; hand(); } else if (by) { zoom ||= fit(); vx += by[0]; vy += by[1]; place(); } else if (e.key === '+' || e.key === '=') step(1); else if (e.key === '-') step(-1); else if (e.key === '0') { zoom = 0; draw(); } else return;
    e.preventDefault(); e.stopPropagation();
  });
  listen('keyup', e => { if (e.code === 'Space' && space) { space = false; hand(); e.preventDefault(); } }); listen('blur', () => { space = false; hand(); });
  new ResizeObserver(() => { if (cv.isConnected) draw(); }).observe(room);
  const take = k => { T.tool = k; if (k !== 'select' && k !== 'hand') sel = null; bar(); draw(); };
  function bar() {
    if (flat && T.tool === 'erase') T.tool = 'pen'; hand();
    tools.replaceChildren(...TOOLS.filter(([k]) => !flat || k !== 'erase').map(([k, i, l, short]) => h('button.tb.named' + (T.tool === k ? '.on' : ''), { title: l, 'aria-label': l, 'aria-pressed': String(T.tool === k), onclick: () => take(k) }, icon(i), h('small', {}, short))), h('span.sep'), colorInput('Color', T.color, v => { T.color = v; }), h('span.sep'),
      h('label.row', {}, 'Brush', h('span', { style: 'width:46px' }, num(T.size, v => { T.size = Math.round(v); }, { step: 1, min: 1, max: 16, label: 'Brush' }))), h('button.tb' + (T.mirror ? '.on' : ''), { title: 'Draw on both sides', 'aria-label': 'Draw on both sides', 'aria-pressed': String(T.mirror), onclick: () => { T.mirror = !T.mirror; bar(); draw(); } }, icon('mirror')),
      h('button.tb' + (T.ghost ? '.on' : ''), { title: 'See the frame before through this one', 'aria-label': 'See the frame before', 'aria-pressed': String(T.ghost), onclick: () => { T.ghost = !T.ghost; bar(); draw(); } }, icon('eye')), h('span.grow'), h('button.tb', { title: 'Smaller (-)', 'aria-label': 'Zoom out', onclick: () => step(-1) }, '−'), said, h('button.tb', { title: 'Bigger (+)', 'aria-label': 'Zoom in', onclick: () => step(1) }, icon('plus')), button('Fit', () => { zoom = 0; draw(); }));
  }
  function frames() {
    sel = sel?.made && sel.made !== P.frames[at] ? null : sel; const n = P.frames.length, move = d => { const f = P.frames.slice(), [x] = f.splice(at, 1); f.splice(at + d, 0, x); at += d; put(f); };
    strip.replaceChildren(...P.frames.map((f, i) => { const c = h('canvas', { width: 48, height: 48 }), g = c.getContext('2d'), k = Math.min(48 / P.w, 48 / P.h); g.imageSmoothingEnabled = k < 1; checks(g, 48, 48, 6); g.drawImage(canvasOf(f, P.w, P.h), (48 - P.w * k) / 2, (48 - P.h * k) / 2, P.w * k, P.h * k); return h('button.fr' + (i === at ? '.on' : ''), { 'aria-label': 'Frame ' + (i + 1), title: 'Drag it to change the order', 'aria-pressed': String(i === at), ...lift('frame', '', { of: cv, i }), onclick: () => { at = i; sel = null; draw(); frames(); } }, c, h('span', {}, i + 1)); }).map((b, i) => land(b, (d, e) => {
      if (d.k !== 'frame' || d.of !== cv) return null; const r = b.getBoundingClientRect(), late = e.clientX > r.left + r.width / 2, f = P.frames.slice(), go = moved({ list: f, i: d.i }, f, i, late), now = P.frames[at];
      return go ? { say: 'Move here', side: late ? 'after' : 'before', run: () => { go(); at = Math.max(0, f.indexOf(now)); put(f); } } : { quiet: true }; })),
      h('div.frtools', {}, button('Add a frame', () => { if (P.frames.length >= MOST_FRAMES) return toast(`${MOST_FRAMES} frames at most`, true); const f = P.frames.slice(); f.splice(at + 1, 0, P.frames[at].slice()); at++; put(f); }, 'plus', n >= MOST_FRAMES), h('button.tb', { title: 'Move this frame back', 'aria-label': 'Move this frame back', disabled: at === 0, onclick: () => move(-1) }, icon('left')), h('button.tb', { title: 'Move this frame forward', 'aria-label': 'Move this frame forward', disabled: at === n - 1, onclick: () => move(1) }, icon('right')), h('button.tb', { title: 'Delete this frame', 'aria-label': 'Delete this frame', disabled: n < 2, onclick: () => put(P.frames.filter((_, i) => i !== at)) }, icon('x'))),
      h('span.dim', {}, n > 1 ? `${n} frames, ${(n / P.fps).toFixed(1)} s` : 'Add a frame to make it move: the new one starts as a copy.'));
  }
  function panel() {
    const cs = colorsOf(P.frames), many = cs.length > MOST_COLORS && flat, one = flat && solidColor(S.scene.assets, name);
    const size = (k, l) => field(l, num(P[k], v => { v = Math.round(v); const o = { w: P.w, h: P.h }; o[k] = v; if (P[k] === v) return; const f = P.frames.map(p => resize(p, P.w, P.h, o.w, o.h)); Object.assign(P, o); put(f); }, { step: 1, min: 4, max: 160, label: l }));
    side.replaceChildren(look, ...extra(), P.frames.length > 1 ? field('Frames a second', num(P.fps, v => { P.fps = v; save('fps' + name); frames(); }, { step: 1, min: 0.5, max: 30, label: 'Frames a second' })) : '', ...(flat ? [field('Tile size', num(P.size, v => { P.size = v; save('size' + name); }, { step: 0.5, min: 0.25, label: 'Tile size' }))] : [size('w', 'Width'), size('h', 'Height')]),
      h('h4', {}, `Colors (${cs.length})`), h('div.swatches', {}, cs.slice(0, 36).map(c => h('button' + (c.slice(0, 7) === T.color ? '.on' : ''), { title: c, 'aria-label': 'Use ' + c, style: 'background:' + c, onclick: () => { T.color = c.slice(0, 7); if (T.tool === 'erase' || T.tool === 'pick') T.tool = 'pen'; bar(); panel(); } }))),
      many ? note(`The pen draws one line for each stretch of a color: with more than ${MOST_COLORS} colors the game is slower.`, h('br'), button(`Keep the best ${MOST_COLORS}`, () => put(reduce(P.frames)))) : '', one && P.frames.length === 1 ? note('It is all one color: the game draws it as a single color, which costs nothing.') : '');
  }
  const all = () => { draw(); frames(); panel(); };
  host.replaceChildren(h('div.painter', {}, tools, room, strip), side); bar(); all();
  const t0 = performance.now(), play = () => { if (!look.isConnected) return; requestAnimationFrame(play); const g = look.getContext('2d'), f = canvasOf(P.frames[Math.floor((performance.now() - t0) / 1000 * P.fps) % P.frames.length], P.w, P.h); g.imageSmoothingEnabled = false; if (flat) { for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) g.drawImage(f, x * 64, y * 64, 64, 64); } else { checks(g, look.width, look.height); const k = Math.min(240 / P.w, 190 / P.h); g.drawImage(f, 128 - P.w * k / 2, 195 - P.h * k, P.w * k, P.h * k); } }; play();
}
