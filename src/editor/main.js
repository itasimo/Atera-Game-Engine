import { h, icon, menu, dialog, ask, toast, num } from './dom.js';
import { S, on, emit, commit, undo, redo, openScene, select, selected, newId, uniqueName } from './state.js';
import { Viewport } from './viewport.js';
import { CodeEditor } from './code.js';
import { API } from '../lang/api.js';
import { Player } from './player.js';
import * as files from './files.js';
import { thumbnails, meshThumb } from './thumbs.js';
import { PRIMITIVES, parseObj } from '../engine/meshes.js';
import { DEFAULT_SETTINGS, DEFAULT_LIGHT, realTime } from '../engine/bake.js';
import { coinGame, blankGame, houseGame, arenaGame } from '../engine/templates.js';
import { usesOf, COPIES, MOST } from '../engine/spawn.js';
import { scriptProps } from '../lang/aterascript.js';

const app = document.getElementById('app');
const NEW_SCRIPT = `// Runs on every object that has this script. "self" is that object.\nprop speed = 90\n\non start {\n\n}\n\non update {\n  self.yaw += speed * dt\n}\n`;
let ed = null; // the editor's live pieces: { view, code, els }
let player = null, starting = false, meterTimer = 0;
const logs = []; let problems = [];

// ---------------------------------------------------------------- start screen
const DOOM_ART = `<svg viewBox="0 0 320 180"><rect width="320" height="90" fill="#33302e"/><rect y="90" width="320" height="90" fill="#4b4136"/><path d="M0 0 90 45V135L0 180z" fill="#7d4a35"/><path d="M320 0 230 45V120L320 150z" fill="#6a3e2d"/><path d="M90 45H230V108H90z" fill="#5b5f58"/><path d="M125 58H195V108H125z" fill="#1c1a19"/><path d="M90 108H230L250 120H70z" fill="#8a7a5d"/><path d="M70 120H250V134H70z" fill="#665a45"/><path d="M125 58H195L185 66H135z" fill="#3b3733"/></svg>`;
let homeType = 'coin';
function home() {
  stop(); ed = null; document.title = 'Atera';
  const name = h('input', { value: 'My Game', id: 'pn' });
  const tpl = h('select', { id: 'pt', onchange: () => { homeType = tpl.value; } }, h('option', { value: 'coin' }, 'Coin Island (playable example)'), h('option', { value: 'arena' }, 'Arena with enemies (example)'), h('option', { value: 'house' }, 'House with lamps (example)'), h('option', { value: 'blank' }, 'Blank scene')); tpl.value = homeType;
  const create = () => { const s = { coin: coinGame, house: houseGame, arena: arenaGame, blank: blankGame }[homeType](); s.name = name.value.trim() || 'My Game'; open(s); };
  const rec = files.desktop ? files.recents() : [];
  app.replaceChildren(h('div.home', {},
    h('aside', {}, h('div.brand', {}, h('img', { src: '/icon.svg', alt: '' }), 'Atera'),
      h('button.btn', { onclick: openFile }, icon('folder'), 'Open project…'),
      rec.length ? h('h4', {}, 'Recent') : null, rec.map(r => h('button.recent', { title: r.path, onclick: () => openPath(r.path) }, r.name))),
    h('main', {}, h('h1', {}, 'New project'),
      h('div.types', {},
        h('button.type.on', { 'aria-pressed': 'true' }, h('img', { src: '/polygon.png', alt: 'Low-poly island rendered by Atera' }), h('div', {}, h('b', {}, 'Polygon 3D'), h('span', {}, 'Free camera, meshes, lighting and fog. For platformers, racing, exploration.'))),
        h('button.type', { disabled: true, html: DOOM_ART + '<div><b>Sector 3D (not available yet)</b><span>Doom-style rooms with different floor and ceiling heights. Simpler and faster.</span></div>' })),
      h('div.setup', {}, h('label', { htmlFor: 'pn' }, 'Project name', name), h('label', { htmlFor: 'pt' }, 'Start from', tpl), h('button.btn.primary', { onclick: create }, 'Create')))));
}

// ---------------------------------------------------------------- project files
function open(scene, path) {
  if (scene?.type !== 'polygon' || !Array.isArray(scene.objects)) { toast('This is not an Atera project', true); return; }
  stop(); logs.length = 0; build(); openScene(scene, path);
}
async function openFile() { if (!await leave()) return; const [f] = await files.pick(['atera'], 'Atera project'); if (f) load(new TextDecoder().decode(f.bytes), f.path); }
async function openPath(p) { try { load(await files.readProject(p), p); } catch (e) { toast('Cannot open ' + p + ': ' + (e.message || e), true); files.forget(p); home(); } }
function load(text, path) { let s; try { s = JSON.parse(text); } catch { return toast('This project file is damaged', true); } open(s, path); if (path) files.remember(path, s.name); }
async function saveProject(as) {
  try {
    const p = await files.save(JSON.stringify(S.scene), S.scene.name, 'atera', 'Atera project', as === true ? null : S.path); if (!p) return false;
    if (files.desktop) { S.path = p; files.remember(p, S.scene.name); } S.dirty = false; emit('dirty'); toast('Project saved'); return true;
  } catch (e) { toast('Could not save: ' + (e.message || e), true); return false; }
}
async function leave() {
  if (!S.dirty || !ed) return true;
  const r = await dialog('Save changes first?', h('p', {}, `"${S.scene.name}" has changes that are not saved.`), ['Cancel', "Don't save", 'Save']);
  return r === 'Save' ? saveProject() : r === "Don't save";
}
const goHome = async () => { if (await leave()) { S.dirty = false; home(); } };
async function exportGame() {
  const r = await compile(); if (!r) { showLog(); return toast('Fix the errors in the Output Log first', true); }
  try { const p = await files.save(r.data, S.scene.name, 'sb3', 'Scratch project'); if (p) { log('info', `Exported ${p}: ${r.stats.blocks} blocks, ${r.stats.faces} faces, ${kb(r.data.length)}`); toast('Exported. On scratch.mit.edu: Create, then File > Load from your computer.'); } } catch (e) { toast('Could not export: ' + (e.message || e), true); }
}
const kb = n => n > 1e6 ? (n / 1e6).toFixed(2) + ' MB' : Math.ceil(n / 1000) + ' KB';

// ---------------------------------------------------------------- compile, play, log
const worker = new Worker(new URL('./build.worker.js', import.meta.url), { type: 'module' }); let buildId = 0; const waiting = new Map();
worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
worker.onerror = e => { console.error(e); for (const [id, f] of waiting) f({ id, problems: [{ message: 'The compiler stopped: ' + (e.message || 'unknown error') }], result: null }); waiting.clear(); };
/** Build the game in the background. Returns null when there are errors. */
async function compile(quick) {
  const id = ++buildId, me = ed, d = await new Promise(ok => { waiting.set(id, ok); worker.postMessage({ id, scene: S.scene, quick }); });
  if (id !== buildId || ed !== me) return d.result; // a newer build is on its way: let that one update the screen
  problems = d.problems; const r = d.result; for (const p of problems) if (p.crash) console.error(p.crash);
  ed.code.diagnose(problems.find(p => p.unit === ed.code.name)); ed.stats = r?.stats; ed.view.setBaked(r?.baked); ed.size = r?.data.length;
  if (r) for (const w of r.stats.warnings) if (!logs.some(l => l.text === w)) logs.push({ kind: 'warn', text: w });
  if (r?.stats.hidden) log('info', `Hidden behind walls: on average ${Math.round(r.stats.hidden * 100)}% of the static objects are skipped`, true);
  status(); tabs(); drawLog(); return r;
}
let compileTimer; const later = () => { clearTimeout(compileTimer); compileTimer = setTimeout(() => { if (!ed || player) return; if (waiting.size) later(); else compile(true); }, 450); };
async function play() {
  if (player || starting) return stop();
  starting = true; toolbar(); const r = await compile(); if (!starting) return; if (!r) { stop(); showLog(); return toast('Fix the errors in the Output Log first', true); }
  const canvas = h('canvas', { width: 480, height: 360 }); const meter = h('div.meter', {}, 'Loading…');
  const watches = h('div.watches'); ed.playbox.replaceChildren(h('div.screen', {}, canvas, watches), meter); ed.playbox.hidden = false; ed.view.paused = true; setTab('viewport'); toolbar();
  const p = new Player(canvas, watches);
  try { await p.load(r.data); } catch (e) { starting = false; p.stop(); stop(); console.error(e); return toast('The Scratch player could not start: ' + (e.message || e), true); }
  if (!starting) return p.stop(); // stopped while loading
  starting = false; player = p; document.activeElement?.blur?.(); p.start(); logs.splice(0, logs.length, ...logs.filter(l => l.kind !== 'game')); toolbar();
  let f0 = 0, t0 = performance.now(), seen = 0;
  meterTimer = setInterval(() => {
    const t = performance.now(), fps = (p.frames - f0) / (t - t0) * 1000; f0 = p.frames; t0 = t;
    meter.replaceChildren(h('b', { class: p.ms < 28 ? 'good' : p.ms < 40 ? 'warn' : 'badc' }, `${Math.min(30, fps).toFixed(0)} FPS`), ` ${p.ms.toFixed(1)} of 33 ms`);
    const c = p.read('console'); if (c && c.length !== seen) { if (c.length < seen) seen = 0; c.slice(seen).slice(-200).forEach(x => log('game', String(x), true)); seen = c.length; drawLog(); }
  }, 500);
}
function stop() {
  starting = false; clearInterval(meterTimer); player?.stop(); player = null;
  if (ed) { ed.playbox.hidden = true; ed.playbox.replaceChildren(); ed.view.paused = false; toolbar(); }
}
function log(kind, text, quiet) { logs.push({ kind, text }); if (logs.length > 500) logs.shift(); if (!quiet) drawLog(); }
function drawLog() {
  if (!ed) return; const n = problems.length; ed.logTab.textContent = 'Output Log' + (n ? ` (${n})` : ''); ed.logTab.style.color = n ? 'var(--red)' : '';
  if (ed.bottomTab !== 'log') return;
  ed.bottom.replaceChildren(h('div.log', {}, problems.map(p => h('div', {}, h('button.error', { onclick: () => { if (S.scene.assets.scripts[p.unit] != null) { openScript(p.unit); ed.code.goto(p.line, p.column); } } }, `${p.unit && p.line ? `${p.unit}:${p.line}: ` : ''}${p.message}`))), logs.map(l => h('div', { class: l.kind }, l.text)), !problems.length && !logs.length ? h('div.dim', {}, 'No errors. Messages from log(...) appear here while playing.') : null));
  ed.bottom.firstChild.scrollTop = 1e9;
}
const showLog = () => { ed.bottomTab = 'log'; bottom(); };

// ---------------------------------------------------------------- object actions
function addLight(type) {
  const [x, , z] = ed.view.dropPoint(); const o = { id: newId(), name: uniqueName(type === 'spot' ? 'Spotlight' : 'Lamp'), tag: '', mesh: 'empty', x, y: 3, z, rx: type === 'spot' ? -90 : 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#ffffff', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [], light: { ...DEFAULT_LIGHT, type, ...(type === 'spot' ? { range: 12, intensity: 1.3 } : {}) } };
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
function add(mesh, at) {
  const [x, y, z] = at || ed.view.dropPoint(); const label = PRIMITIVES[mesh]?.label.replace(/ \(.*/, '') || (mesh === 'empty' ? 'Empty' : mesh.replace(/\W+/g, ' ').trim());
  const o = { id: newId(), name: uniqueName(label), tag: '', mesh, x, y: y + (mesh === 'plane' || mesh === 'empty' ? 0 : 0.5), z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c8ccd2', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [] };
  if (S.scene.assets.meshes[mesh]) { o.sx = o.sy = o.sz = 2; o.y = y + 1; }
  if (mesh === 'plane') o.sx = o.sz = 4;
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
function duplicate() { const o = selected(); if (!o) return; const c = { ...structuredClone(o), id: newId(), name: uniqueName(o.name), x: o.x + 1 }; S.scene.objects.splice(S.scene.objects.indexOf(o) + 1, 0, c); S.sel = c.id; commit(); emit('select'); }
function remove() { const o = selected(); if (!o) return; S.scene.objects = S.scene.objects.filter(x => x !== o); S.sel = null; commit(); emit('select'); }
let clip = null;
const paste = () => { if (!clip) return; const c = { ...structuredClone(clip), id: newId(), name: uniqueName(clip.name), x: clip.x + 1 }; S.scene.objects.push(c); S.sel = c.id; commit(); emit('select'); };
const objectMenu = e => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Focus', key: 'F', run: () => ed.view.focus() }, { label: 'Duplicate', key: 'Ctrl+D', run: duplicate }, { label: 'Delete', key: 'Del', run: remove }]); };
const addItems = () => [{ title: 'Shapes' }, ...Object.entries(PRIMITIVES).map(([k, p]) => ({ label: p.label, icon: 'cube', run: () => add(k) })), '-', { title: 'Lights' }, { label: 'Point light', icon: 'bulb', run: () => addLight('point') }, { label: 'Spotlight', icon: 'spot', run: () => addLight('spot') }, '-', { label: 'Empty (for scripts)', icon: 'empty', run: () => add('empty') }, ...(Object.keys(S.scene.assets.meshes).length ? ['-', { title: 'Imported meshes' }, ...Object.keys(S.scene.assets.meshes).map(k => ({ label: k, icon: 'cube', run: () => add(k) }))] : [])];

// ---------------------------------------------------------------- assets
async function importFiles() {
  const list = await files.pick(['obj', 'mtl', 'wav', 'mp3', 'as'], 'Meshes, sounds and scripts', true); if (list.length) importList(list);
}
async function importList(list) {
  const A = S.scene.assets, text = f => new TextDecoder().decode(f.bytes);
  for (const f of list) {
    const [, base, ext] = /^(.*)\.(\w+)$/.exec(f.name) || [, f.name, '']; const k = ext.toLowerCase();
    try {
      if (k === 'obj') {
        const m = list.find(x => x.name.toLowerCase() === base.toLowerCase() + '.mtl') || list.find(x => /\.mtl$/i.test(x.name));
        const mesh = parseObj(text(f), m ? text(m) : ''); const n = PRIMITIVES[base] || base === 'empty' ? base + ' mesh' : base; A.meshes[n] = mesh; ed.view.geo.delete(n);
        log('info', `Imported ${n}: ${mesh.faces.length} faces after merging`);
        if (mesh.faces.length > 900) toast(`${n} has ${mesh.faces.length} faces. Scratch draws about 700 visible faces at 30 FPS: use a lower-poly mesh.`, true);
      } else if (k === 'as') A.scripts[base + '.as'] = text(f);
      else if (k === 'wav' || k === 'mp3') {
        const cx = new AudioContext(); const b = await cx.decodeAudioData(f.bytes.slice().buffer); cx.close();
        let s = ''; for (let i = 0; i < f.bytes.length; i += 0x8000) s += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
        const rate = k === 'wav' ? new DataView(f.bytes.buffer, f.bytes.byteOffset).getUint32(24, true) : b.sampleRate; // Scratch wants the file's own rate
        A.sounds[base] = { data: btoa(s), format: k, rate, samples: Math.round(b.duration * rate) };
      } else if (k !== 'mtl') toast(`${f.name}: this file type is not supported`, true);
    } catch (e) { toast(`${f.name}: ${e.message}`, true); }
  }
  commit(null, 'assets'); emit('scene');
}
async function newScript(attach) {
  let n = await ask('New script', attach ? attach.name.replace(/\W/g, '') : 'NewScript'); if (!n) return; n = n.replace(/\.as$/, '') + '.as';
  if (S.scene.assets.scripts[n] == null) S.scene.assets.scripts[n] = NEW_SCRIPT; if (attach && !attach.scripts.some(s => s.asset === n)) attach.scripts.push({ asset: n, props: {} });
  commit(null, 'assets'); emit('scene'); openScript(n);
}
function openScript(n) { if (!S.open.includes(n)) S.open.push(n); setTab(n); }
function closeScript(n) { S.open = S.open.filter(x => x !== n); if (S.tab === n) setTab('viewport'); else tabs(); }
async function deleteAsset(kind, n) {
  const used = S.scene.objects.filter(o => kind === 'meshes' ? o.mesh === n : kind === 'scripts' && (o.scripts || []).some(s => s.asset === n));
  if (used.length && await dialog(`Delete ${n}?`, h('p', {}, `It is used by ${used.length} object${used.length > 1 ? 's' : ''}. ${kind === 'meshes' ? 'They will become cubes.' : 'It will be removed from them.'}`), ['Cancel', 'Delete']) !== 'Delete') return;
  for (const o of used) if (kind === 'meshes') o.mesh = 'cube'; else o.scripts = o.scripts.filter(s => s.asset !== n);
  delete S.scene.assets[kind][n]; S.open = S.open.filter(x => x !== n); if (S.tab === n) setTab('viewport'); commit(null, 'assets'); emit('scene');
}
async function renameAsset(kind, n) {
  let v = await ask('Rename', n.replace(/\.as$/, '')); if (!v) return; if (kind === 'scripts') v = v.replace(/\.as$/, '') + '.as'; const A = S.scene.assets[kind];
  if (v === n) return; if (v in A || PRIMITIVES[v] || v === 'empty') return toast('That name is already used', true);
  A[v] = A[n]; delete A[n]; for (const o of S.scene.objects) { if (kind === 'meshes' && o.mesh === n) o.mesh = v; if (kind === 'scripts') (o.scripts || []).forEach(s => { if (s.asset === n) s.asset = v; }); }
  S.open = S.open.map(x => x === n ? v : x); if (S.tab === n) setTab(v); commit(null, 'assets'); emit('scene');
}

// ---------------------------------------------------------------- panels
const field = (label, ...c) => h('div.f', {}, h('label', { title: label }, label), ...c);
const check = (label, v, set, disabled = false) => field(label, h('input', { type: 'checkbox', checked: v, disabled, 'aria-label': label, onchange: e => set(e.target.checked) }));
const pickColor = (label, v, set) => field(label, h('div.row', {}, h('input', { type: 'color', value: v, 'aria-label': label, oninput: e => { t.value = e.target.value; set(e.target.value); } }), (() => { t = h('input', { value: v, 'aria-label': label + ' hex', onchange: e => { const x = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(x)) { set(x); e.target.closest('.row').firstChild.value = x; } else e.target.value = v; } }); return t; })())); let t;
const choose = (label, v, opts, set) => { const s = h('select', { 'aria-label': label, onchange: () => set(s.value) }, opts.map(([k, l]) => h('option', { value: k }, l))); s.value = v; return field(label, s); };
const sec = (title, ...kids) => { const d = h('details.sec', { open: !closed.has(title) }, h('summary', {}, title), ...kids); d.addEventListener('toggle', () => d.open ? closed.delete(title) : closed.add(title)); return d; }; const closed = new Set();

let live = [];
function details() {
  if (!ed) return; live = []; const o = selected(); if (!o) return worldSettings();
  const put = (k, v, key = k) => { o[k] = v; commit(o.id + key); };
  const n3 = (label, ks, step, min) => field(label, h('div.v3', {}, ks.map((k, i) => { const f = num(o[k], v => put(k, v), { step, axis: 'xyz'[i], label: label + ' ' + 'XYZ'[i], min }); live.push([f, k]); return f; })));
  const meshes = [...Object.entries(PRIMITIVES).map(([k, p]) => [k, p.label]), ['empty', 'None (empty)'], ...Object.keys(S.scene.assets.meshes).map(k => [k, k])];
  const imported = S.scene.assets.meshes[o.mesh]?.faces.some(f => f.color);
  ed.details.replaceChildren(...[
    h('div.dhead', {}, icon(o.light ? (o.light.type === 'spot' ? 'spot' : 'bulb') : o.mesh === 'empty' ? 'empty' : 'cube'), h('input', { value: o.name, 'aria-label': 'Name', onchange: e => { const v = e.target.value.trim(); if (!v) return void (e.target.value = o.name); o.name = v === o.name ? v : uniqueName(v); commit(); } })),
    sec('Transform', n3('Location', ['x', 'y', 'z'], 0.25), n3('Rotation', ['rx', 'ry', 'rz'], 5), n3('Scale', ['sx', 'sy', 'sz'], 0.25, 0)),
    o.light ? lightSection(o) : null,
    o.light ? null : sec('Mesh', choose('Mesh', o.mesh, meshes, v => { o.mesh = v; commit(); }),
      imported ? check('Single color', !!o.overrideColor, v => { o.overrideColor = v; commit(); }) : null,
      !imported || o.overrideColor ? pickColor('Color', o.color, v => put('color', v)) : null,
      check('Glow (no shading)', !!o.glow, v => put('glow', v)), check('Double-sided', !!o.doubleSided, v => put('doubleSided', v)), !realTime(o) || o.mobility === 'movable' ? check(realTime(o) ? 'Round shadow' : 'Casts shadows', o.castShadow !== false, v => put('castShadow', v)) : null, check('Visible', o.visible !== false, v => put('visible', v))),
    o.light ? null : sec('Lighting', check('Bake light', !realTime(o), v => { put('bake', v); details(); }, o.mobility === 'movable'), h('div.note', {}, o.mobility === 'movable' ? 'Movable objects are always lit in real time.' : realTime(o) ? 'Lit in real time by where it is and by the lamps near it. It costs more, and casts no baked shadow.' : 'Light and shadows are computed at export and cost nothing in the game. Turn it off to light this object in real time.')),
    o.light ? null : sec('Gameplay', choose('Mobility', o.mobility, [['static', 'Static (fastest)'], ['movable', 'Movable']], v => { put('mobility', v); details(); }), check('Solid', !!o.solid, v => put('solid', v)),
      field('Tag', h('input', { value: o.tag || '', placeholder: 'e.g. Coin', 'aria-label': 'Tag', onchange: e => put('tag', e.target.value.trim()) })),
      ...(!spawned(o.name) ? [] : [field('Copies', num(o.copies ?? COPIES, v => put('copies', Math.round(v)), { step: 1, min: 1, max: MOST, label: 'Copies' })), check('There at the start', !!o.atStart, v => put('atStart', v)),
        h('div.note', {}, 'A script makes this object with spawn(). Copies: how many can be in the game together. Each one makes the project bigger, but costs almost nothing while it is not in the game.')]),
      choose('Draw order', String(o.layer ?? 1), [['0', 'Background (floors)'], ['1', 'Normal'], ['2', 'Foreground']], v => put('layer', +v))),
    sec('Scripts', (o.scripts || []).map((s, i) => {
      const src = S.scene.assets.scripts[s.asset], ps = src != null ? scriptProps(src) : [];
      return h('div.scr', {}, h('header', {}, icon('code', 14), h('button.nm', { title: 'Edit', onclick: () => openScript(s.asset) }, s.asset), h('button.mini', { title: 'Remove from object', 'aria-label': 'Remove ' + s.asset, onclick: () => { o.scripts.splice(i, 1); commit(); } }, icon('x', 13))),
        ps === null ? h('div.note', {}, 'Fix the script to see its props.') : ps.map(p => {
          const v = s.props?.[p.name] ?? p.value, set = x => { (s.props ||= {})[p.name] = x; commit(o.id + s.asset + p.name); };
          return p.type === 'number' ? field(p.name, num(v, set, { step: Math.abs(p.value) >= 20 ? 5 : Math.abs(p.value) >= 2 ? 0.5 : 0.1, label: p.name })) : p.type === 'boolean' ? check(p.name, v, set) : p.type === 'color' ? pickColor(p.name, v, set) : field(p.name, h('input', { value: v, 'aria-label': p.name, onchange: e => set(e.target.value) }));
        }));
    }), h('div.note', {}, h('button.btn', { onclick: e => menu(e.clientX, e.clientY, [...Object.keys(S.scene.assets.scripts).filter(k => !o.scripts?.some(s => s.asset === k)).map(k => ({ label: k, icon: 'code', run: () => { (o.scripts ||= []).push({ asset: k, props: {} }); commit(); } })), '-', { label: 'New script…', icon: 'plus', run: () => newScript(o) }]) }, icon('plus', 14), 'Add script')))].filter(Boolean));
}
function lightSection(o) {
  const l = o.light = { ...DEFAULT_LIGHT, ...o.light }, put = (k, v) => { l[k] = v; commit(o.id + 'light' + k); }, n = (k, label, opt) => field(label, num(l[k], v => put(k, v), { label, ...opt }));
  return sec('Light', choose('Mobility', o.mobility, [['static', 'Static (baked, free)'], ['movable', 'Movable (real time)']], v => { o.mobility = v; commit(); details(); }), choose('Type', l.type, [['point', 'Point (all around)'], ['spot', 'Spotlight (cone)']], v => { put('type', v); details(); }), pickColor('Light color', l.color, v => put('color', v)), n('intensity', 'Intensity', { step: 0.1, min: 0, max: 10 }), n('range', 'Range', { step: 0.5, min: 0.5, max: 200 }), l.type === 'spot' ? n('angle', 'Cone angle', { step: 5, min: 5, max: 170 }) : null,
    check('Shadows', l.shadows, v => put('shadows', v)), check('On', o.visible !== false, v => { o.visible = v; commit(); }), h('div.note', {}, o.mobility === 'movable' ? 'Can move, blink and change color in scripts: self.pos, self.intensity, self.color, self.visible. Costs some frame time where it shines. Walls stop it on static objects, not on movable ones.' : 'Baked into static objects, so it costs nothing in Scratch. It becomes movable by itself if a script moves or changes it. Movable objects get brighter or darker as they pass, but do not take the light\'s color.'));
}
function worldSettings() {
  const st = S.scene.settings; for (const k in DEFAULT_SETTINGS) st[k] = { ...DEFAULT_SETTINGS[k], ...st[k] };
  const n = (g, k, label, o = {}) => field(label, num(st[g][k], v => { st[g][k] = v; commit(g + k); }, { step: 0.5, label, ...o })); const c = (g, k, label) => pickColor(label, st[g][k], v => { st[g][k] = v; commit(g + k); }); const b = (g, k, label) => check(label, st[g][k], v => { st[g][k] = v; commit(); });
  ed.details.replaceChildren(h('div.dhead', {}, icon('gear'), h('b', {}, 'World Settings')),
    sec('Sky and fog', b('sky', 'enabled', 'Sky gradient'), c('sky', 'top', 'Sky color'), c('sky', 'horizon', 'Horizon and fog'), b('fog', 'enabled', 'Fog'), n('fog', 'start', 'Fog start', { step: 0.05, min: 0, max: 0.95 })),
    sec('Sun', n('sun', 'yaw', 'Direction', { step: 5 }), n('sun', 'pitch', 'Height', { step: 5, min: -90, max: 90 }), c('sun', 'color', 'Light color'), n('sun', 'ambient', 'Ambient', { step: 0.05, min: 0, max: 1 })),
    sec('Baked light', b('bake', 'shadows', 'Shadows'), n('bake', 'indoor', 'Light in closed rooms', { step: 0.05, min: 0, max: 1 }), n('bake', 'faces', 'Detail (extra faces)', { step: 50, min: 0, max: 3000 }), h('div.note', {}, 'Faces of static objects are split where light changes, up to this many times. More detail costs frame time.'), n('bake', 'moving', 'Moving light detail', { step: 0.5, min: 1, max: 50 }), h('div.note', {}, 'Near a movable light, faces are cut into pieces of this size. Smaller is smoother and slower.')),
    sec('Start camera', field('Location', h('div.v3', {}, ['x', 'y', 'z'].map(k => num(st.camera[k], v => { st.camera[k] = v; commit('cam' + k); }, { step: 0.5, axis: k, label: 'Camera ' + k })))), n('camera', 'yaw', 'Yaw', { step: 5 }), n('camera', 'pitch', 'Pitch', { step: 5, min: -90, max: 90 }), n('camera', 'fov', 'Field of view', { step: 5, min: 30, max: 120 }), n('camera', 'far', 'Draw distance', { step: 5, min: 5, max: 500 }),
      h('div.note', {}, h('button.btn', { onclick: () => { Object.assign(st.camera, ed.view.view()); commit(); } }, icon('camera', 14), 'Set from this view'))),
    sec('Rendering', n('render', 'lod', 'LOD distance', { step: 0.25, min: 0, max: 10 }), b('bake', 'occlusion', 'Skip hidden objects'), b('render', 'stamps', 'Stamp far objects'), b('render', 'round', 'Round shadows'), b('render', 'adapt', 'Keep 30 FPS'), h('div.note', {}, 'When a computer is too slow, the game switches to simpler objects and pictures sooner, and goes back when there is time.'), h('div.note', {}, 'Static objects behind walls are not drawn, and far ones become a single picture, chosen from 48 directions. This is worked out when you press Play or export.'), h('div.note', {}, 'Objects that look small use simpler meshes, made automatically. Higher keeps detail for longer; 0 turns it off.'), n('render', 'maxFace', 'Split faces over', { step: 1, min: 1, max: 100 }), h('div.note', {}, 'Big faces are cut into pieces of this size so they sort correctly. Smaller is more accurate and slower.')));
}
const spawned = name => S.scene.objects.some(o => (o.scripts || []).some(s => usesOf(String(S.scene.assets.scripts[s.asset] ?? '')).names.includes(name)));
let filter = '';
function outliner() {
  if (!ed) return; const f = filter.toLowerCase();
  ed.outliner.replaceChildren(...S.scene.objects.filter(o => !f || (o.name + ' ' + o.tag + ' ' + o.mesh).toLowerCase().includes(f)).map(o => h('div.item' + (o.id === S.sel ? '.on' : ''), { role: 'option', tabIndex: -1, 'aria-selected': o.id === S.sel, onclick: () => select(o.id), ondblclick: () => { select(o.id); ed.view.focus(); }, oncontextmenu: e => { select(o.id); objectMenu(e); } },
    h('button', { title: 'Hide in editor', 'aria-label': 'Hide in editor', onclick: e => { e.stopPropagation(); o.hiddenInEditor = !o.hiddenInEditor; commit(); } }, icon(o.hiddenInEditor ? 'eyeoff' : 'eye', 14)), h('span.sw', { style: `background:${o.light ? o.light.color : o.mesh === 'empty' ? 'transparent' : o.color}` }), h('span.nm', {}, o.name), h('span.ty', {}, o.tag || (o.scripts?.length ? o.scripts[0].asset : '')))));
  ed.count.textContent = `${S.scene.objects.length} objects`; ed.outliner.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
let cat = 'all';
function bottom() {
  if (!ed) return; ed.contentTab.classList.toggle('on', ed.bottomTab === 'content'); ed.logTab.classList.toggle('on', ed.bottomTab === 'log'); if (ed.bottomTab === 'log') return drawLog();
  const A = S.scene.assets, show = k => cat === 'all' || cat === k;
  const card = (k, n, label, ty, th, opts = {}) => h('button.asset', { 'data-k': k, title: opts.tip || label, draggable: !!opts.drag, ondragstart: e => e.dataTransfer.setData('atera', JSON.stringify({ k, n })), ondblclick: opts.open, onkeydown: e => { if (e.key === 'Enter') opts.open?.(); }, oncontextmenu: e => { e.preventDefault(); if (opts.kind) menu(e.clientX, e.clientY, [{ label: 'Rename…', run: () => renameAsset(opts.kind, n) }, { label: 'Delete', run: () => deleteAsset(opts.kind, n) }]); } }, h('span.th', {}, th), h('span.nm', {}, label), h('span.ty', {}, ty));
  const img = (k) => h('img', { src: k in PRIMITIVES ? thumbnails()[k] : meshThumb(S.scene, k), alt: '', draggable: false });
  ed.bottom.replaceChildren(h('div.bar', {}, h('button.btn.primary', { onclick: importFiles }, 'Import…'), h('button.btn', { onclick: () => newScript() }, icon('plus', 14), 'Script'), h('span.sep'), [['all', 'All'], ['shape', 'Shapes'], ['mesh', 'Meshes'], ['script', 'Scripts'], ['sound', 'Sounds']].map(([k, l]) => h('button.cat' + (cat === k ? '.on' : ''), { onclick: () => { cat = k; bottom(); } }, l)), h('span.grow'), h('span.dim', {}, 'Drag onto the scene, or double-click')),
    h('div.assets', {},
      show('script') && Object.entries(A.scripts).map(([n, s]) => card('script', n, n, `${s.split('\n').length} lines`, icon('code', 34), { drag: 1, open: () => openScript(n), kind: 'scripts', tip: n + ': drag onto an object to attach' })),
      show('mesh') && Object.entries(A.meshes).map(([n, m]) => card('mesh', n, n, `${m.faces.length} faces`, img(n), { drag: 1, open: () => add(n), kind: 'meshes' })),
      show('sound') && Object.entries(A.sounds).map(([n, s]) => card('sound', n, n, `${(s.samples / s.rate).toFixed(1)} s`, icon('sound', 34), { open: () => new Audio(`data:audio/${s.format === 'mp3' ? 'mpeg' : 'wav'};base64,${s.data}`).play(), kind: 'sounds', tip: `play("${n}")` })),
      show('shape') && Object.entries(PRIMITIVES).map(([n, p]) => card('shape', n, p.label, `${p.make().faces.length} faces`, img(n), { drag: 1, open: () => add(n) })),
      (cat === 'mesh' && !Object.keys(A.meshes).length) ? h('div.note', {}, 'Import an .obj file, together with its .mtl for colors.') : cat === 'sound' && !Object.keys(A.sounds).length ? h('div.note', {}, 'Import .wav or .mp3 files, then use play("name") in a script.') : null));
}
function tabs() {
  if (!ed) return;
  ed.tabs.replaceChildren(h('button.tab' + (S.tab === 'viewport' ? '.on' : ''), { onclick: () => setTab('viewport') }, icon('cube', 14), 'Viewport'), ...S.open.map(n => h('div.tab' + (S.tab === n ? '.on' : ''), { onclick: () => setTab(n), onauxclick: () => closeScript(n), role: 'button', tabIndex: 0 }, icon('code', 14), n, problems.some(p => p.unit === n) ? h('span.err', { title: 'Has errors' }) : null, h('button.close', { 'aria-label': 'Close ' + n, onclick: e => { e.stopPropagation(); closeScript(n); } }, icon('x', 12)))));
}
function setTab(n) {
  S.tab = n; const code = n !== 'viewport'; if (code && player) stop();
  ed.codeBox.hidden = !code; ed.viewBox.hidden = code; if (code) { ed.code.open(n, S.scene.assets.scripts[n]); ed.code.diagnose(problems.find(p => p.unit === n)); } tabs();
}
function toolbar() {
  if (!ed) return; const busy = player || starting;
  const tool = (k, i, l, key) => h('button.tb' + (S.tool === k ? '.on' : ''), { title: `${l} (${key})`, 'aria-label': l, onclick: () => setTool(k) }, icon(i));
  ed.toolbar.replaceChildren(h('button.tb', { title: 'Save (Ctrl+S)', 'aria-label': 'Save', onclick: () => saveProject() }, icon('save')), h('span.sep'),
    h('button.tb', { onclick: e => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, addItems()); } }, icon('plus'), 'Add'), h('span.sep'),
    h('div.seg', {}, tool('translate', 'move', 'Move', 'W'), tool('rotate', 'rotate', 'Rotate', 'E'), tool('scale', 'scale', 'Scale', 'R')),
    h('button.tb' + (S.snap ? '.on' : ''), { title: 'Snap to grid', 'aria-label': 'Snap to grid', 'aria-pressed': S.snap, onclick: () => { S.snap = !S.snap; emit('tool'); toolbar(); } }, icon('magnet')), h('span.sep'),
    h('button.tb.play' + (busy ? '.on' : ''), { title: busy ? 'Stop (Esc)' : 'Play (Alt+P)', onclick: play }, icon(busy ? 'stop' : 'play'), busy ? 'Stop' : 'Play'), h('span.grow'),
    h('button.tb', { onclick: () => select(null) }, icon('gear'), 'World Settings'), h('button.btn.primary', { onclick: exportGame }, icon('export'), 'Export to Scratch'));
}
const setTool = k => { S.tool = k; emit('tool'); toolbar(); };
function status() {
  if (!ed) return; const s = ed.stats;
  ed.status.replaceChildren(...(s ? [`${s.faces} faces`, `${s.lodFaces} LOD faces`, `${s.blocks} blocks`, `.sb3 ${kb(ed.size)}`].map(x => h('span', {}, x)) : [h('span.badc', {}, `${problems.length} error${problems.length === 1 ? '' : 's'}`)]), h('span.grow'), s?.promoted.length ? h('span', { title: 'These objects are marked Static but a script moves them, so they are compiled as Movable' }, `Moved by scripts: ${s.promoted.join(', ')}`) : '');
}
function title() { if (!ed) return; ed.pname.textContent = S.scene.name + (S.dirty ? ' •' : ''); document.title = `${S.scene.name}${S.dirty ? ' •' : ''} - Atera`; }

const MENUS = {
  File: () => [{ label: 'New project…', run: goHome }, { label: 'Open project…', key: 'Ctrl+O', run: openFile }, '-', { label: 'Save', key: 'Ctrl+S', run: () => saveProject() }, { label: 'Save as…', run: () => saveProject(true) }, { label: 'Rename project…', run: async () => { const n = await ask('Project name', S.scene.name); if (n) { S.scene.name = n; commit(); } } }, '-', { label: 'Import…', run: importFiles }, { label: 'Export to Scratch…', key: 'Ctrl+E', run: exportGame }],
  Edit: () => [{ label: 'Undo', key: 'Ctrl+Z', run: undo }, { label: 'Redo', key: 'Ctrl+Y', run: redo }, '-', { label: 'Copy', key: 'Ctrl+C', off: !selected(), run: () => { clip = structuredClone(selected()); } }, { label: 'Paste', key: 'Ctrl+V', off: !clip, run: paste }, { label: 'Duplicate', key: 'Ctrl+D', off: !selected(), run: duplicate }, { label: 'Delete', key: 'Del', off: !selected(), run: remove }],
  Add: addItems,
  Help: () => [{ label: 'Viewport controls', run: () => dialog('Viewport controls', h('div', {}, ['Hold right mouse and use W A S D, Q and E to fly. Shift is faster.', 'Middle mouse pans, the wheel moves forward, Alt + left mouse orbits the selection.', 'W, E, R: move, rotate, scale. F: focus the selection.', 'Drag sideways on any number to change it.'].map(x => h('p', {}, x))), ['Close']) }]
};
function build() {
  const e = ed = { bottomTab: 'content' };
  e.pname = h('span.pname'); e.toolbar = h('div.toolbar', { role: 'toolbar' }); e.tabs = h('div.tabs'); e.viewBox = h('div.view'); e.playbox = h('div.playbox', { hidden: true }); const cm = h('div.cm');
  e.codeBox = h('div.code', { hidden: true }, cm, h('div.api', {}, API.map(([g, list]) => h('div', {}, h('h4', {}, g), list.map(a => h('button', { title: 'Copy', onclick: () => { const v = e.code.view, x = (a[1] || a[0]).replace(/\$\{([^{}]*)\}/g, '$1').replace(/\t/g, '  '); v.dispatch(v.state.replaceSelection(x)); v.focus(); } }, h('code', {}, a[0]), a[2] ? h('small', {}, a[2]) : null))))));
  e.outliner = h('div.list', { role: 'listbox', 'aria-label': 'Outliner' }); e.count = h('span.dim'); e.details = h('div.details'); e.bottom = h('div.panel.grow', { style: 'min-height:0' }); e.status = h('div.status');
  e.contentTab = h('button.tab', { onclick: () => { e.bottomTab = 'content'; bottom(); } }, 'Content Browser'); e.logTab = h('button.tab', { onclick: showLog }, 'Output Log');
  const stage = h('div.stage', {}, e.viewBox, e.playbox, e.codeBox);
  const root = h('div.ed', {}, h('div.menubar', { role: 'menubar' }, h('img', { src: '/icon.svg', alt: '' }), Object.entries(MENUS).map(([n, f]) => h('button', { onclick: x => { const r = x.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 2, f()); } }, n)), e.pname), e.toolbar,
    h('div.center', {}, e.tabs, stage),
    h('div.side', {}, h('div.panel', {}, h('div.tabs', {}, h('span.tab.on', {}, 'Outliner')), h('div.search', {}, icon('search', 14), h('input', { placeholder: 'Search', 'aria-label': 'Search objects', oninput: x => { filter = x.target.value; outliner(); } }), e.count), e.outliner), h('div.panel', {}, h('div.tabs', {}, h('span.tab.on', {}, 'Details')), e.details)),
    h('div.panel.bottom', {}, h('div.tabs', {}, e.contentTab, e.logTab), e.bottom), e.status);
  app.replaceChildren(root); splitters(root);
  e.view = shared.view ||= new Viewport(h('div', { style: 'position:absolute;inset:0' })); e.viewBox.append(e.view.host); e.view.host.oncontextmenu = null; e.viewBox.append(h('div.overlay', {}, 'Right mouse + WASD to fly'));
  e.code = new CodeEditor(cm, (n, src) => { S.scene.assets.scripts[n] = src; commit('code' + n, 'code'); });
  const over = x => { if (x.dataTransfer.types.includes('atera')) { x.preventDefault(); stage.classList.add('drop'); } };
  stage.addEventListener('dragover', over); stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
  stage.addEventListener('drop', x => {
    stage.classList.remove('drop'); const raw = x.dataTransfer.getData('atera'); if (!raw || S.tab !== 'viewport') return; x.preventDefault(); const { k, n } = JSON.parse(raw);
    if (k === 'script') { const id = e.view.hit(x)?.id; const o = S.scene.objects.find(y => y.id === id); if (!o) return toast('Drop the script on an object', true); if (!o.scripts?.some(s => s.asset === n)) (o.scripts ||= []).push({ asset: n, props: {} }); S.sel = o.id; commit(); emit('select'); } else add(n, e.view.hit(x)?.point);
  });
  root.addEventListener('dragover', x => { if (x.dataTransfer.types.includes('Files')) x.preventDefault(); });
  root.addEventListener('drop', async x => { if (!x.dataTransfer.files.length) return; x.preventDefault(); importList(await Promise.all([...x.dataTransfer.files].map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))); });
  toolbar();
}
const shared = {};
function splitters(root) {
  const v = h('div.split.v'), z = h('div.split.h'); root.append(v, z); let R = +localStorage['atera.right'] || 330, B = +localStorage['atera.bottom'] || 220;
  const lay = () => { R = Math.max(240, Math.min(innerWidth - 420, R)); B = Math.max(90, Math.min(innerHeight - 280, B)); root.style.setProperty('--right', R + 'px'); root.style.setProperty('--bottom', B + 'px'); v.style.cssText = `right:${R - 2}px;top:75px;bottom:26px`; z.style.cssText = `left:0;right:${R + 4}px;bottom:${B + 25}px`; localStorage['atera.right'] = R; localStorage['atera.bottom'] = B; };
  const drag = (el, f) => el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); el.onpointermove = m => { f(m); lay(); }; el.onpointerup = () => { el.onpointermove = null; }; }); drag(v, m => { R = innerWidth - m.clientX; }); drag(z, m => { B = innerHeight - m.clientY - 26; }); lay();
}

// ---------------------------------------------------------------- wiring
on('open', () => { problems = []; ed.code.reset(); setTab('viewport'); title(); toolbar(); });
on('scene', () => { if (!ed) return; outliner(); if (!ed.details.contains(document.activeElement) || !document.activeElement.matches('input')) details(); later(); });
on('select', () => { if (ed) { outliner(); details(); } });
on('transform', () => { const o = selected(); if (o) for (const [f, k] of live) f.refresh(o[k]); });
on('assets', () => { if (!ed) return; if (S.tab !== 'viewport') { if (S.scene.assets.scripts[S.tab] == null) setTab('viewport'); else ed.code.open(S.tab, S.scene.assets.scripts[S.tab]); } tabs(); bottom(); details(); later(); });
on('code', later); on('dirty', title);
addEventListener('keydown', e => {
  if (!ed || document.querySelector('dialog')) return; const typing = e.target.closest?.('input,textarea,select,.cm-editor'); const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  const go = f => { e.preventDefault(); f(); };
  if (c && k === 's') return go(() => saveProject(e.shiftKey)); if (c && k === 'e') return go(exportGame); if (c && k === 'o') return go(openFile); if (e.altKey && k === 'p') return go(play);
  if (player) { if (k === 'escape') go(stop); return; }
  if (typing) return;
  if (c) { if (k === 'z') return go(e.shiftKey ? redo : undo); if (k === 'y') return go(redo); if (k === 'd') return go(duplicate); if (k === 'c' && selected()) return go(() => { clip = structuredClone(selected()); }); if (k === 'v') return go(paste); return; }
  if (S.tab !== 'viewport' || ed.view.mode === 'fly') return;
  if (k === 'delete') go(remove); else if (k === 'f') ed.view.focus(); else if (k === 'w') setTool('translate'); else if (k === 'e') setTool('rotate'); else if (k === 'r') setTool('scale'); else if (k === 'escape') select(null);
});
if (files.desktop) import('@tauri-apps/api/window').then(({ getCurrentWindow }) => { const w = getCurrentWindow(); w.onCloseRequested(async e => { if (S.dirty && ed) { e.preventDefault(); if (await leave()) w.destroy(); } }); });
else addEventListener('beforeunload', e => { if (S.dirty && ed) e.preventDefault(); });
window.atera = { S, get ed() { return ed; }, get player() { return player; }, get problems() { return problems; } };
home();
