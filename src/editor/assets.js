// The Assets page: everything that gives a look to the game, to see it, make it and change it. What is made here is the same as what is imported.
import { h, raw, icon, menu, ask, dialog, num, toast } from './dom.js';
import { S, commit, emit, select, selected, chosen } from './state.js';
import { field, check, choose, number, pickColor, note, button, sec } from './fields.js';
import { strip, texUrl, textures, moving } from './textures.js';
import { hueFields } from './parts.js';
import { lift } from './drag.js';
import { pictureUrl } from './mapview.js';
import { painter, pixelsOf, loadImage, toImage, canvasOf } from './paint.js';
import { toTexture } from './pixels.js';
import { NEW_MATERIAL, changeMaterial, putMaterial, users, freeName } from './materials.js';
import { tuneEditor, playSound, silence } from './tunes.js'; import { newTune, exampleTune, tuneSound } from '../engine/music.js';
import { animated, animator, openClip, clipNow, newClip, copyClip, members } from './animator.js';
import { PATTERNS, PICTURES, TEXELS, pictureOf } from '../sector/textures.js';

const E = { kind: 'texture', name: null, asset: null }; let host = null, api = null, list = null, body = null;
const sector = () => S.scene.type === 'sector', A = () => S.scene.assets, BOX = { texture: 'textures', picture: 'images', material: 'materials', video: 'videos', sound: 'sounds' };
const kinds = () => [['texture', 'Textures'], ...(sector() ? [] : [['material', 'Materials']]), ['picture', sector() ? 'Pictures' : 'Sprites'], ...(sector() ? [] : [['clip', '3D animations']]), ['video', 'Videos'], ['sound', 'Sounds and music']];
const now = () => E.kind === 'clip' ? S.scene.objects.find(o => o.id === E.name) : A()[BOX[E.kind]]?.[E.name] || null;
const clipOwners = () => { const l = S.scene.objects.filter(o => o.clips?.length), o = animated(); return o && !l.includes(o) ? [...l, o] : l; };
const paintedCopy = (n, frames, size, fps) => { const k = freeName({ ...A().textures, ...PATTERNS }, n); A().textures[k] = toTexture({ frames, size, fps }); return k; };
const done = (kind, n) => { commit(null, 'assets'); emit('scene'); open(kind, n); };
const isBuilt = (k, n) => k === 'texture' ? !A().textures[n] && !!PATTERNS[n]?.at : k === 'picture' && !A().images[n] && !!PICTURES[n];

export function assetsPage(el, tools) {
  host = el; api = tools; if (!kinds().some(([k]) => k === E.kind)) E.kind = 'texture'; if (!now() && !isBuilt(E.kind, E.name)) E.name = null;
  list = h('div.uilist.assetlist'); body = h('div.pagebody'); host.replaceChildren(h('div.pagebar'), h('div.pagebody', {}, list, body)); draw();
}
/** Something changed elsewhere: another look at the list, and at the thing itself only if it is not what this page has just written. */
export function refreshAssets() { if (!host?.isConnected || host.hidden || !list?.isConnected) return; if (E.busy) return; if (E.kind === 'clip' && E.name && now()) { if (now().clips?.length) E.clip = clipNow(); if (solo) api.view.solo(members(now())); } if (E.kind === 'clip' && E.name && !now()) { E.name = null; return draw(); } if (E.name && now() !== E.asset && E.kind !== 'clip') { if (!now() && !isBuilt(E.kind, E.name)) E.name = null; return draw(); } bar(); side(); if (E.use?.isConnected) E.use.fill(); }
let solo = true;
/** Show this one, from anywhere in the editor. */
export function open(kind, name) { E.kind = kind; E.name = name; if (S.tab !== '#assets') api?.show?.(); else draw(); }
export const target = (kind, name) => { E.kind = kind; E.name = name; };
function newMusic(tune) { const n = freeName(A().sounds, 'Music'); A().sounds[n] = tuneSound(tune); done('sound', n); }
function soundOf() {
  const n = E.name, a = A().sounds[n]; if (a.tune) { body.replaceChildren(); return tuneEditor(body, n, { extra: () => [titled('sound', n)], saved: x => { E.asset = x; } }); } let on = false;
  const b = h('button.btn'), show = () => b.replaceChildren(icon(on ? 'stop' : 'play', 14), on ? 'Stop' : 'Play'); b.addEventListener('click', () => { if (on) return silence(); on = true; show(); playSound(a, () => { on = false; show(); }).catch(() => { on = false; show(); toast('This sound cannot be played here', true); }); }); show();
  body.replaceChildren(h('div.showcase', {}, h('div.blank', {}, icon('sound', 60), h('p', {}, `${(a.samples / a.rate).toFixed(1)} seconds, ${a.format.toUpperCase()}`), b)), h('div.inspect', {}, titled('sound', n), note(`play("${n}") in a script plays it once, music("${n}") again and again.`), note('It was imported: its notes cannot be changed.')));
}
function draw() { silence(); bar(); side(); show(); }
function bar() {
  const b = host.querySelector('.pagebar');
  b.replaceChildren(...kinds().map(([k, l]) => h('button.cat' + (E.kind === k ? '.on' : ''), { 'aria-pressed': String(E.kind === k), onclick: () => { if (E.kind !== k) { E.kind = k; E.name = null; } draw(); } }, l)), h('span.sep'),
    ...({ texture: [button('New texture', newTexture, 'plus'), button('New: color that changes', () => { const n = api.newHue(); done('texture', n); }, 'plus')], material: [button('New material', newMaterial, 'plus')], picture: [button(sector() ? 'New picture' : 'New sprite', newPicture, 'plus')], clip: [button('New character', () => { api.addCharacter(); E.name = S.sel; E.clip = 0; draw(); }, 'person'), button('New animation', async () => { const o = now() || animated(); if (!o) return toast('Make a character first, or select an object that has others attached to it', true); if (await newClip(o)) { E.name = o.id; E.clip = clipNow(); draw(); } }, 'plus')], video: [], sound: [button('New music', () => newMusic(newTune()), 'plus'), button('New from an example', () => newMusic(exampleTune()), 'plus')] }[E.kind]), ['texture', 'picture', 'video', 'sound'].includes(E.kind) ? button('Import…', api.importFiles) : '');
}
const cloneClip = (o, i, to) => { if (copyClip(o, i, to)) { E.name = to.id; E.clip = clipNow(); draw(); } };
const clipMenu = (e, o, i) => { e.preventDefault(); const others = S.scene.objects.filter(q => q !== o && (q.clips?.length || S.scene.objects.some(x => x.parent === q.id) && !q.parent)); menu(e.clientX, e.clientY, [{ label: 'Duplicate', run: () => cloneClip(o, i, o) }, ...(others.length ? ['-', { title: 'Copy to' }, ...others.slice(0, 12).map(q => ({ label: q.name, icon: 'person', run: () => cloneClip(o, i, q) }))] : [])]); };
const row = (kind, n, label, pic, sub, on = E.name === n) => h('button.arow' + (on ? '.on' : ''), { 'aria-pressed': String(on), title: label, onclick: () => { E.name = n; draw(); }, oncontextmenu: e => { e.preventDefault(); if (A()[BOX[kind]]?.[n]) menu(e.clientX, e.clientY, [{ label: 'Rename…', run: () => rename(kind, n) }, { label: 'Duplicate', run: () => copy(kind, n) }, { label: 'Delete', run: () => api.remove(BOX[kind], n) }]); }, ...(kind === 'clip' ? {} : lift(kind, n, { label })) }, pic, h('span.nm', {}, label), sub ? h('span.dim', {}, sub) : null);
function side() {
  const top = list.scrollTop, part = (t, l) => l.length ? [h('h4', {}, t), ...l] : [], tex = ([n, l]) => row('texture', n, l.replace(' (animated)', ''), h('img.pix', { src: texUrl(n, '#a08470'), alt: '' }), moving(n) ? 'moves' : ''), pic = (n, p) => row('picture', n, p?.label || n, h('img', { src: pictureUrl(S.scene, n), alt: '' }), (p || A().images[n]).frames ? 'moves' : '');
  const none = t => [note(t)], l = { texture: () => { const all = textures(), own = all.filter(([n]) => A().textures[n]); return [...(own.length ? part('In this project', own.map(tex)) : none('No textures of yours yet.')), ...part('Included with Atera', all.filter(([n]) => isBuilt('texture', n)).map(tex))]; },
    material: () => Object.keys(A().materials).length ? Object.entries(A().materials).map(([n, m]) => row('material', n, n, h('img', { src: materialUrl(m), alt: '' }), String(users(n).length || ''))) : none('A material is a color, a texture and a finish that many objects share: change it here, and it changes on all of them.'),
    picture: () => [...(Object.keys(A().images).length ? part('In this project', Object.keys(A().images).map(n => pic(n))) : none('No pictures of yours yet.')), ...part('Included with Atera', Object.entries(PICTURES).map(([n, p]) => pic(n, p)))],
    clip: () => clipOwners().length ? clipOwners().flatMap(o => [h('h4', {}, raw(o.name)), ...(o.clips?.length ? o.clips.map((c, i) => h('button.arow' + (E.name === o.id && E.clip === i ? '.on' : ''), { onclick: () => { E.name = o.id; E.clip = i; draw(); }, oncontextmenu: e => clipMenu(e, o, i) }, icon('film', 16), h('span.nm', {}, raw(c.name)), h('span.dim', {}, `${c.length} s`))) : [h('button.arow', { onclick: () => { E.name = o.id; E.clip = 0; draw(); } }, icon('plus', 16), h('span.nm', {}, 'New animation'))])]) : none('Animations of 3D characters and objects. A new character comes with four, to change or copy.'),
    sound: () => Object.keys(A().sounds).length ? Object.entries(A().sounds).map(([n, a]) => row('sound', n, n, icon(a.tune ? 'music' : 'sound', 22), `${(a.samples / a.rate).toFixed(1)} s`)) : none('No sounds yet. Make some music, or import a WAV or MP3 file.'),
    video: () => Object.keys(A().videos).length ? Object.entries(A().videos).map(([n, v]) => row('video', n, n, h('img', { src: `data:image/jpeg;base64,${v.frames[v.frames.length >> 2]}`, alt: '' }), `${(v.frames.length / v.fps).toFixed(1)} s`)) : none('Import an MP4 or WebM video, or an animated GIF, for cutscenes and screens.') }[E.kind]();
  list.replaceChildren(...l); list.scrollTop = top;
}
const blank = (i, t, ...more) => body.replaceChildren(h('div.blank', {}, icon(i, 34), h('p', {}, t), ...more));
function show() {
  E.asset = now(); api.stage(null); const { kind, name } = E;
  if (!name) return blank({ texture: 'image', material: 'cube', picture: 'image', clip: 'person', video: 'film', sound: 'sound' }[kind], { sound: 'Choose a sound, or make a tune: notes on a grid, for up to 8 instruments.', texture: 'Choose a texture on the left, or make one: 32 x 32 pixels, drawn here.', material: 'Choose a material, or make one.', picture: 'Choose a picture, or draw one here. With more frames it moves.', clip: 'Choose an animation: the object is shown here, and you turn and move its parts.', video: 'Choose a video.' }[kind]);
  if (isBuilt(kind, name)) return built(kind, name); if (kind === 'clip') return clip(); if (kind === 'material') return material(); if (kind === 'video') return video(); if (kind === 'sound') return soundOf(); if (E.asset.colors) return hue();
  body.replaceChildren(); painter(body, kind, name, { extra: () => [titled(kind, name), use(kind, name)], saved: a => { E.asset = a; } });
}
const titled = (kind, n) => h('div.dhead', {}, h('b.nm', {}, n), button('Rename', () => rename(kind, n)), h('button.mini', { title: 'Delete', 'aria-label': 'Delete ' + n, onclick: () => api.remove(BOX[kind], n) }, icon('x', 13)));
function use(kind, n) { const e = h('div'); e.fill = () => e.replaceChildren(useRow(kind, n)); e.fill(); return E.use = e; }
function useRow(kind, n) { const o = selected(), ok = kind === 'picture' ? true : kind === 'texture' ? api.canPaint() : chosen().some(api.solid); return note(kind === 'picture' ? button('Add to the scene', () => api.addPicture(n), 'plus') : button(o ? `Put on ${chosen().length > 1 ? chosen().length + ' objects' : o.name}` : api.canPaint() ? 'Put on the room' : sector() ? 'Select a room to put it on' : 'Select an object to put it on', () => { if (kind === "texture") return api.paint(n); putMaterial(chosen().filter(api.solid), n); draw(); }, null, !ok)); }
async function rename(kind, n) { const box = A()[BOX[kind]], had = new Set(Object.keys(box)); await api.rename(BOX[kind], n); const to = Object.keys(A()[BOX[kind]]).find(k => !had.has(k)); if (to) { if (E.name === n || !now()) E.name = to; draw(); } }
function copy(kind, n) { const box = A()[BOX[kind]], k = freeName({ ...box, ...(kind === 'texture' ? PATTERNS : kind === 'picture' ? PICTURES : {}) }, n + ' copy'); box[k] = structuredClone(box[n]); done(kind, k); }
async function newTexture() { const n = await naming('New texture', 'Texture', { ...A().textures, ...PATTERNS }); if (!n) return; A().textures[n] = toTexture({ frames: [Array.from({ length: TEXELS ** 2 }, () => '#8d857a')] }); done('texture', n); }
async function naming(title, base, used) { const n = (await ask(title, freeName(used, base)))?.trim(); if (!n) return null; if (n in used || n === 'none' || n === 'button' || n === 'empty') { toast('That name is already used', true); return null; } return n; }
async function newPicture() {
  const n = await naming(sector() ? 'New picture' : 'New sprite', 'Sprite', { ...A().images, ...PICTURES }); if (!n) return; const q = { w: 32, h: 32 };
  if (await dialog('How many pixels', h('div', {}, number('Width', q.w, v => { q.w = Math.round(v); }, { step: 8, min: 4, max: 160 }), number('Height', q.h, v => { q.h = Math.round(v); }, { step: 8, min: 4, max: 160 }), note('It can be changed later.')), ['Cancel', 'Create']) !== 'Create') return;
  A().images[n] = toImage({ ...q, fps: 8, frames: [Array(q.w * q.h).fill(null)] }); done('picture', n);
}
async function newMaterial() { const o = selected(), from = o && api.solid(o) ? { color: o.color || '#c8ccd2', ...(o.texture && { texture: o.texture }), ...(o.glow && { glow: true }) } : NEW_MATERIAL, n = await naming('New material', 'Material', A().materials); if (!n) return; A().materials[n] = { ...from }; done('material', n); }

// ---------------------------------------------------------------- what comes with Atera: to see, and to copy
let tint = '#a08470';
function built(kind, n) {
  const cv = h('canvas.big', { width: 480, height: 360 }), P = kind === 'texture' ? PATTERNS[n] : PICTURES[n], t0 = performance.now(), g = cv.getContext('2d'); let pics = [];
  if (kind === 'picture') Promise.all(Array.from({ length: P.frames || 1 }, (_, i) => frame(n, i))).then(l => { pics = l; });
  const play = () => { if (!cv.isConnected) return; requestAnimationFrame(play); const k = Math.floor((performance.now() - t0) / 1000 * (P.fps || 1)); g.imageSmoothingEnabled = kind !== 'texture'; g.clearRect(0, 0, 480, 360); if (kind === 'texture') { const s = strip(n, tint); for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) g.drawImage(s.canvas, 0, k % s.frames * TEXELS, TEXELS, TEXELS, x * 128, y * 128, 128, 128); } else if (pics.length) { const i = pics[k % pics.length], z = 340 / P.h; g.drawImage(i, 240 - 50 * z, 10, 100 * z, 340); } };
  body.replaceChildren(h('div.showcase', {}, cv), h('div.inspect', {}, h('div.dhead', {}, h('b.nm', {}, P.label)), note(`Comes with Atera${P.frames ? `, ${P.frames} frames` : ''}. It cannot be changed, but a copy of it can.`), kind === 'texture' ? pickColor('Color', tint, v => { tint = v; }) : null, note(button('Make a copy to edit', () => copyBuilt(kind, n), 'plus')), use(kind, n))); play();
}
const frame = (n, i) => loadImage(URL.createObjectURL(new Blob([pictureOf(n, i).data], { type: 'image/svg+xml' })));
async function copyBuilt(kind, n) {
  const P = kind === 'texture' ? PATTERNS[n] : PICTURES[n]; if (kind === 'texture') { const s = strip(n, tint); return done('texture', paintedCopy(P.label + ' copy', Array.from({ length: s.frames }, (_, k) => pixelsOf(s.canvas, TEXELS, TEXELS, k * TEXELS)), P.size, P.fps || 8)); }
  const f = Math.min(1, 160 / P.h), w = Math.round(100 * f), t = Math.round(P.h * f), frames = []; for (let i = 0; i < (P.frames || 1); i++) frames.push(pixelsOf(await frame(n, i), w, t, null)); const k = freeName({ ...A().images, ...PICTURES }, P.label + ' copy'); A().images[k] = toImage({ frames, w, h: t, fps: P.fps || 8 }); done('picture', k);
}
// ---------------------------------------------------------------- a color that changes
function hue() {
  const n = E.name, cv = h('canvas.big', { width: 480, height: 360 }), t0 = performance.now(), g = cv.getContext('2d');
  const play = () => { if (!cv.isConnected) return; requestAnimationFrame(play); const t = A().textures[n]; if (!t) return; const s = strip(n, '#ffffff'); g.drawImage(s.canvas, 0, Math.floor((performance.now() - t0) / 1000 * s.fps) % s.frames * TEXELS, 1, 1, 0, 0, 480, 360); };
  body.replaceChildren(h('div.showcase', {}, cv), h('div.inspect', {}, titled('texture', n), use('texture', n), ...hueFields(A().textures[n], c => { const was = A().textures[n]; A().textures[n] = E.asset = { ...was, ...c }; commit('texture' + n + Object.keys(c), 'assets'); emit('scene'); if (c.colors && c.colors.length !== was.colors.length) show(); }))); play();
}
// ---------------------------------------------------------------- materials
const tile = document.createElement('canvas'); tile.width = tile.height = TEXELS;
/** A cube two units wide with this look. */
export function drawMaterial(cv, m, t = 0) {
  const g = cv.getContext('2d'), k = cv.width / 100, s = m.texture ? strip(m.texture, m.color || '#c8ccd2', true) : null; let fill = m.color; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.imageSmoothingEnabled = false;
  if (s) { const c = tile.getContext('2d'); c.clearRect(0, 0, TEXELS, TEXELS); c.drawImage(s.canvas, 0, -(Math.floor(t * s.fps) % s.frames) * TEXELS); fill = g.createPattern(tile, 'repeat'); }
  const px = s ? TEXELS * 2 / (s.size * (m.textureSize || 1)) : 1; // pixels of the texture on one side of the cube
  for (const [a, b, c, d, x, y, dark] of [[38, 19, -38, 19, 50, 8, 0], [38, 19, 0, 46, 12, 27, 0.22], [38, -19, 0, 46, 50, 46, 0.45]]) { g.setTransform(a * k / px, b * k / px, c * k / px, d * k / px, x * k, y * k); g.fillStyle = fill; g.fillRect(0, 0, px, px); if (!m.glow) { g.fillStyle = `rgba(0,0,0,${dark})`; g.fillRect(0, 0, px, px); } }
}
const looks = new WeakMap(); export const materialUrl = m => { if (!looks.has(m)) { const c = document.createElement('canvas'); c.width = c.height = 72; drawMaterial(c, m); looks.set(m, c.toDataURL()); } return looks.get(m); };
function material() {
  const n = E.name, m = A().materials[n], cv = h('canvas.big', { width: 420, height: 420 }), t0 = performance.now(), set = c => { const again = 'texture' in c; E.busy = true; try { changeMaterial(n, c); emit('assets'); } finally { E.busy = false; } E.asset = A().materials[n]; side(); if (again) show(); };
  const play = () => { if (!cv.isConnected) return; requestAnimationFrame(play); const q = A().materials[n]; if (q) drawMaterial(cv, q, (performance.now() - t0) / 1000); }, who = users(n), own = A().textures[m.texture];
  body.replaceChildren(h('div.showcase', {}, cv), h('div.inspect', {}, titled('material', n), use('material', n), own ? null : pickColor('Color', m.color, v => set({ color: v })), choose('Texture', m.texture || '', [['', 'None (single color)'], ...textures().filter(([k]) => k !== 'plain')], v => set({ texture: v || undefined })), m.texture ? note(button('Open the texture', () => open('texture', m.texture))) : null, m.texture && !own?.colors ? number('Texture scale', m.textureSize ?? 1, v => set({ textureSize: v === 1 ? undefined : v }), { step: 0.25, min: 0.1 }) : null,
    check('Glow (no shading)', !!m.glow, v => set({ glow: v })), check('Double-sided', !!m.doubleSided, v => set({ doubleSided: v })), h('h4', {}, who.length ? `On ${who.length} object${who.length > 1 ? 's' : ''} of this level` : 'On nothing yet'), who.length ? note(...who.slice(0, 30).map(o => h('button.btn', { onclick: () => { api.toScene(); select(o.id); api.view.focus(); } }, o.name))) : note('Drag it from the list, or from the Content Browser, onto an object.'))); play();
}
// ---------------------------------------------------------------- animations of objects, with the 3D view
function clip() { const o = now(), one = () => api.view.solo(solo ? members(o) : null), slot = h('div.viewslot', {}, h('div.viewtools', {}, h('label.row', {}, h('input', { type: 'checkbox', checked: solo, onchange: e => { solo = e.target.checked; one(); } }), 'Only ' + o.name), E.clip in (o.clips || []) ? h('button.btn', { onclick: e => clipMenu(e, o, clipNow()) }, 'Copy animation…') : null)), box = h('div.anim'); body.replaceChildren(h('div.clipper', {}, slot, box)); select(E.name); openClip(E.name, E.clip || 0); api.stage(slot); animator(box, api.view); one(); requestAnimationFrame(() => api.view.focus()); }
// ---------------------------------------------------------------- videos
function video() {
  const n = E.name, v = A().videos[n], img = h('img.big', { alt: n }), t0 = performance.now(), set = c => { A().videos[n] = E.asset = { ...A().videos[n], ...c }; commit('video' + n + Object.keys(c), 'assets'); emit('scene'); }; let last = -1;
  const play = () => { if (!img.isConnected) return; requestAnimationFrame(play); const q = A().videos[n]; if (!q) return; const k = Math.floor((performance.now() - t0) / 1000 * (q.fps || 10)) % q.frames.length; if (k !== last) { last = k; img.src = `data:image/jpeg;base64,${q.frames[k]}`; } };
  body.replaceChildren(h('div.showcase', {}, img), h('div.inspect', {}, titled('video', n), number('Frames a second', v.fps || 10, x => set({ fps: x }), { step: 1, min: 1, max: 30 }), choose('Sound', v.sound || '', [['', 'None'], ...Object.keys(A().sounds).map(k => [k, k])], x => set({ sound: x })), check('Can be skipped', v.skip !== false, x => set({ skip: x })), note(`${v.frames.length} frames, ${v.w} x ${v.h}. playVideo("${n}") in a script, or an action of a trigger.`))); play();
}
