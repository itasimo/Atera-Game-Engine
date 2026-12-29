import { EMPTY, samplesFor } from '../engine/samples.js';
import { h, icon, menu, dialog, ask, enter, toast, num, tr, raw, dragging } from './dom.js';
import { setLanguage, setOwn } from './words.js';
import { S, on, emit, commit, undo, redo, openScene, adopt, select, selected, chosen, chosenRoots, selectAll, links, newId, uniqueName, history, eachAction, renamed, levels, levelAt, openLevel, addLevel, levelData, renameLevel, moveLevel, removeLevel, everywhere, keepMade } from './state.js';
import { field, check, pickColor, colorInput, choose, sec, note, button, number, pick, remove as dropButton } from './fields.js';
import { movement, physics, sound, trigger, colors, machine, areaBox, actionList, hueFields } from './parts.js';
import { cameraSection, cameraItems, startsWith, goesWith, letGo } from './cameras.js';
import { follows } from '../engine/camera.js';
import { Busy } from './busy.js';
import { skySection } from './sky.js';
import { particleSection, particleCard } from './emitter.js';
import { PARTICLES, preset } from '../engine/particles.js';
import { lift, land, give } from './drag.js';
import { statesPage, refreshStates } from './states.js';
import { uiPage, refreshUi, uiKey } from './uiedit.js';
import { NEW_TRIGGER, NEW_SOUND, newMachine } from '../engine/components.js';
import { TOUCH } from '../engine/touch.js';
import * as autosave from './autosave.js';
import { assetsPage, refreshAssets, target as assetTarget, materialUrl } from './assets.js';
import { materialOf, putMaterial, renameMaterial, textureRenamed, lookOf, freeName, wear } from './materials.js';
import { VAR_TYPES } from '../engine/components.js';
import { KEYWORDS } from '../lang/aterascript.js';
import { animator, animated, closeAnimator, posed, refresh as redrawPose } from './animator.js';
import { isGroup, topmost } from './links.js';
import { below, copyTree, parentsOf } from '../engine/attach.js';
import { character } from '../engine/character.js';
import { Viewport } from './viewport.js';
import { CodeEditor } from './code.js';
import { API } from '../lang/api.js';
import { Player } from './player.js';
import * as files from './files.js';
import { prefs, setPrefs, onPrefs } from './prefs.js';
import { openSettings, PAGES, STEPS } from './settings.js';
import { palette } from './palette.js';
import { watched, say, meant } from './live.js';
import { Profiler, smooth, advice } from './profile.js';
import { Names, searchText, rowOf } from '../lang/names.js';
import { levelNames } from '../engine/levels.js';
import { thumbnails, meshThumb } from './thumbs.js';
import { PRIMITIVES, parseObj } from '../engine/meshes.js';
import { DEFAULT_SETTINGS, DEFAULT_LIGHT, realTime } from '../engine/bake.js';
import { startTutorial } from './tutorial.js'; import { startScreen, TYPES, blankOf, smallPicture, ago } from './home.js'; import { tooNew } from '../engine/world.js'; import { parseGltf } from '../engine/gltf.js';
import { MOVER } from '../engine/story.js';
import { NEW_ZONE, zonesOf } from '../engine/zones.js';
import { usesOf, COPIES, MOST } from '../engine/spawn.js';
import { scriptProps } from '../lang/aterascript.js';
import { MapView, selectedRoom, pictureUrl, wallLength, uniqueIn } from './mapview.js';
import { NEW_ROOM, SECTOR_SETTINGS } from '../sector/bake.js';
import { PATTERNS, PICTURES, solidColor } from '../sector/textures.js';
import { texUrl, textures, moving, hueNames } from './textures.js';
import { NEW_HUES } from '../engine/hues.js';
import { readImage, readVideo, videoFrom, pixelsOf } from './images.js';

const app = document.getElementById('app');
const sector = () => S.scene?.type === 'sector';
let disk = null, diskAt = 0, looking = null; // the project file as we last read or wrote it, and when it was written: an AI assistant (mcp/) or another program may change it too
let ed = null; // the editor's live pieces: { view, code, els }
let player = null, starting = false, meterTimer = 0;
const logs = []; let problems = [];

// ---------------------------------------------------------------- start screen
function home() {
  stop(); ed = null; document.title = 'Atera';
  startScreen(app, { teach: scene => { open(scene); teach(); }, open, openFile, openPath, load, recover: k => { open(k.scene, k.path); onDisk(null); S.dirty = true; emit('dirty'); } });
}

// ---------------------------------------------------------------- project files
function open(scene, path) {
  if (!TYPES[scene?.type] || !Array.isArray(scene.objects) || (scene.type === 'sector' && !Array.isArray(scene.map?.rooms))) { toast('This is not an Atera project', true); return; }
  const why = tooNew(scene); if (why) { toast(why, true); return; }
  stop(); logs.length = 0; S.scene = scene; S.tool = 'translate'; build(); openScene(scene, path); if (sector()) requestAnimationFrame(() => ed?.view.focus());
}
async function openFile() { if (!await leave()) return; const [f] = await files.pick(['atera'], 'Atera project'); if (f) load(new TextDecoder().decode(f.bytes), f.path); }
async function openPath(p) { try { load(await files.readProject(p), p); } catch (e) { toast('Cannot open ' + p + ': ' + (e.message || e), true); files.forget(p); home(); } }
function load(text, path) { let s; try { s = JSON.parse(text); } catch { return toast('This project file is damaged', true); } open(s, path); onDisk(path ? text : null); if (path) recall(path, s.type); }
/** Put the open project first in the list of the start screen, with a picture of how it looks now (the one it had, when it is only opened). */
function recall(path, opened) {
  const canvas = opened ? null : sector() ? ed.view.canvas : ed.view.renderer.domElement;
  files.remember(path, S.scene.name, { type: S.scene.type, levels: levels().length, size: sector() ? S.scene.map.rooms.length : S.scene.objects.length, ...(canvas?.width > 1 && { pic: smallPicture(canvas) }) });
}
function onDisk(text) { disk = text; diskAt = 0; }
/** Has somebody else changed the project file? Then show it as it is now, or ask if there are changes here too. False: do not write over it. */
async function lookAtDisk(sure) {
  if (looking) { if (!sure) return true; await looking; } const path = S.path; if (!files.desktop || !ed || !path || document.querySelector('dialog[open]')) return true; let done; looking = new Promise(ok => { done = ok; });
  try {
    const at = await files.writtenAt(path); if (!at || (at === diskAt && !sure)) return true; let text, scene; try { text = await files.readProject(path); scene = JSON.parse(text); } catch { return true; } // gone, or half written: next time
    if (S.path !== path || !ed) return true; diskAt = at; if (disk === null || text === disk) { disk = text; return true; } if (scene.type !== S.scene.type || !Array.isArray(scene.objects)) return true;
    if (tooNew(scene)) { toast(tooNew(scene), true); return false; }
    const r = S.dirty ? await dialog('The project changed on the disk', h('p', {}, `Another program, such as an AI assistant, has changed the file of "${S.scene.name}", and there are changes here that are not saved. Undo brings back the ones that you leave.`), ['Keep mine', 'Load the file']) : 'Load the file';
    if (r === null) { diskAt = 0; return false; } disk = text; if (r === 'Keep mine') return true;
    adopt(scene); toast('The project changed on the disk: this is the new one'); return false;
  } finally { looking = null; done(); }
}
async function saveProject(as, quiet) {
  try {
    if (as !== true && S.path && !await lookAtDisk(true)) return false; const text = JSON.stringify(S.scene), p = await files.save(text, S.scene.name, 'atera', 'Atera project', as === true ? null : S.path); if (!p) return false;
    if (files.desktop) { S.path = p; onDisk(text); recall(p); } S.dirty = false; forgetCopy(); emit('dirty'); if (!quiet) toast('Project saved'); return true;
  } catch (e) { toast('Could not save: ' + (e.message || e), true); return false; }
}
/** Go back to one of the versions kept at each save. It is one more step to undo, and the file changes only when it is saved. */
async function earlier() {
  if (!files.desktop || !S.path) return toast(files.desktop ? 'Save the project first: a copy is kept each time' : 'Earlier versions are kept by the desktop app');
  let all; try { all = await files.versions(S.path); } catch (e) { return toast('Cannot read the earlier versions: ' + (e.message || e), true); } if (!all.length) return toast('There are no earlier versions yet: one is kept when the project is saved again');
  const list = h('select.field', { size: Math.min(10, Math.max(3, all.length)), 'aria-label': 'Earlier versions' }, ...all.map((at, i) => h('option', { value: at, selected: i === 0 }, `${new Date(at).toLocaleString()}  (${ago(at)})`)));
  if (await dialog('Earlier versions', h('div', {}, h('p', {}, 'Atera keeps the last 10, at least 2 minutes apart. Undo brings back what is here now, and the file changes only when you save.'), list), ['Cancel', 'Open this one']) !== 'Open this one') return;
  try { const scene = JSON.parse(await files.readVersion(S.path, +list.value)); if (scene.type !== S.scene.type || tooNew(scene)) throw new Error(tooNew(scene) || 'it is another type of project'); adopt(scene); S.dirty = true; emit('dirty'); toast('This is the earlier version. Save to keep it'); } catch (e) { toast('Cannot open it: ' + (e.message || e), true); }
}
async function leave() {
  if (!S.dirty || !ed) return true;
  const r = await dialog('Save changes first?', h('p', {}, `"${S.scene.name}" has changes that are not saved.`), ['Cancel', "Don't save", 'Save']);
  if (r === "Don't save") await forgetCopy(); return r === 'Save' ? saveProject() : r === "Don't save";
}
// a few seconds after a change, and at most every 20 (or what Editor Settings says) if the changes go on
let copyTimer = 0, copyAt = 0;
const forgetCopy = () => { clearTimeout(copyTimer); copyTimer = 0; return autosave.drop().catch(() => {}); };
const keepCopy = () => { if (!S.dirty || !ed) return; clearTimeout(copyTimer); copyTimer = setTimeout(() => { copyTimer = 0; copyAt = Date.now(); if (S.dirty && ed) autosave.keep(S.scene, S.path).catch(e => console.warn('No automatic copy', e)); }, Math.max(0, Math.min(4000, copyAt + prefs.copyEvery * 1000 - Date.now()))); };
const goHome = async () => { if (await leave()) { S.dirty = false; home(); } };
let busyWith = null; // what the bar next to a button is about
const busyDone = b => { if (busyWith === b) { busyWith = null; toolbar(); } };
async function exportGame() {
  if (busyWith || starting) return; const b = busyWith = new Busy('export', S.scene.name); toolbar(); let r; try { r = await compile(false, 1, b); if (r) { b.enter('save'); b.end(); } } finally { busyDone(b); }
  if (!r) { showLog(); return toast('Fix the errors in the Output Log first', true); }
  try { const p = await files.save(r.data, S.scene.name, 'sb3', 'Scratch project'); if (p) { log('info', `Exported ${p}: ${r.stats.blocks} blocks, ${r.stats.faces} faces, ${kb(r.data.length)}`); did('export'); toast('Exported. On scratch.mit.edu: Create, then File > Load from your computer.'); } } catch (e) { toast('Could not export: ' + (e.message || e), true); }
}
const kb = n => n > 1e6 ? (n / 1e6).toFixed(2) + ' MB' : Math.ceil(n / 1000) + ' KB';

// ---------------------------------------------------------------- compile, play, log
const worker = new Worker(new URL('./build.worker.js', import.meta.url), { type: 'module' }); let buildId = 0; const waiting = new Map(), building = new Map();
worker.onmessage = ({ data }) => { if (data.doing) return void building.get(data.id)?.enter(data.doing); building.delete(data.id); waiting.get(data.id)?.(data); waiting.delete(data.id); };
worker.onerror = e => { console.error(e); for (const [id, f] of waiting) f({ id, problems: [{ message: 'The compiler stopped: ' + (e.message || 'unknown error') }], result: null }); waiting.clear(); };
/** Build the game in the background. Returns null when there are errors. */
async function compile(quick, first = 1, b = null) {
  const id = ++buildId, me = ed, d = await new Promise(ok => { waiting.set(id, ok); if (b) building.set(id, b); worker.postMessage({ id, scene: S.scene, quick, first, tell: !!b }); });
  if (id !== buildId || ed !== me) return d.result; // a newer build is on its way: let that one update the screen
  problems = d.problems; const r = d.result; for (const p of problems) if (p.crash) console.error(p.crash);
  ed.code.diagnose(problems); ed.stats = r?.stats; ed.view.setBaked(r?.baked); ed.size = r?.data.length;
  if (r) for (const w of r.stats.warnings) if (!logs.some(l => l.text === w)) logs.push({ kind: 'warn', text: w });
  if (r?.stats.hidden) log('info', `Hidden behind walls: on average ${Math.round(r.stats.hidden * 100)}% of the static objects are skipped`, true);
  if (r) { for (let i = logs.length; i--;) if (logs[i].kind === 'export') logs.splice(i, 1); for (const l of r.made?.said || []) logs.push({ kind: 'export', text: `on export: ${l.text}` }); keepMade(r.made); }
  status(); tabs(); drawLog(); return r;
}
let compileTimer; const later = () => { clearTimeout(compileTimer); compileTimer = setTimeout(() => { if (!ed || player) return; if (waiting.size) later(); else compile(true); }, 450); };
async function play() {
  if (player || starting) return stop();
  if (busyWith) return; const b = busyWith = new Busy('play', S.scene.name), over = b.view(true); did('play');
  // the screen of the game is there at once, with the bar over it until the game has drawn something
  const canvas = h('canvas', { width: 480, height: 360 }), meter = h('div.meter', { hidden: true }), watches = h('div.watches'); ed.playbox.replaceChildren(h('div.screen', {}, canvas, watches, over), meter); ed.playbox.hidden = false; ed.view.paused = true; setTab('viewport');
  starting = true; toolbar(); const r = await compile(false, levelAt() + 1, b); if (busyWith !== b) return; if (!r) { stop(); showLog(); return toast('Fix the errors in the Output Log first', true); }
  const p = new Player(canvas, watches);
  try { await p.load(r.data, id => b.enter(id)); } catch (e) { starting = false; p.stop(); stop(); console.error(e); return toast('The Scratch player could not start: ' + (e.message || e), true); }
  if (busyWith !== b) return p.stop(); // stopped while loading
  p.first = () => { b.end(); over.remove(); meter.hidden = !prefs.meter; busyDone(b); };
  starting = false; player = p; p.parts = r.parts; perf.now = null; perfRows(); document.activeElement?.blur?.(); p.start(); logs.splice(0, logs.length, ...logs.filter(l => l.kind !== 'game')); toolbar();
  let f0 = 0, t0 = performance.now(), seen = 0;
  meterTimer = setInterval(() => {
    const t = performance.now(), fps = (p.frames - f0) / (t - t0) * 1000; f0 = p.frames; t0 = t;
    if (p.paused) { meter.textContent = tr('Paused'); return; } meter.replaceChildren(h('b', { class: p.ms < 28 ? 'good' : p.ms < 40 ? 'warn' : 'badc' }, `${Math.min(30, fps).toFixed(0)} FPS`), tr(` ${p.ms.toFixed(1)} of 33 ms`));
    readLog();
  }, 500);
  function readLog() {
    const c = p.read('console'); if (c && c.length !== seen) { if (c.length < seen) seen = 0; c.slice(seen).slice(-200).forEach(x => log('game', String(x), true)); seen = c.length; drawLog(); }
  }
}
// ---------------------------------------------------------------- the game while it plays
function pause(on = !player?.paused) { if (!player) return; player.pause(on); toolbar(); ed.playbox.classList.toggle('paused', on); liveRows(); }
function nextFrame() { if (!player) return; if (!player.paused) pause(true); player.next(); liveRows(); }
let vals = null, liveFind = '';
/** The tab Variables: what the scripts hold, now. A click on a value changes it. */
function drawLive() {
  vals = null; const find = h('input', { type: 'search', value: liveFind, placeholder: 'Search', 'aria-label': 'Search the variables', oninput: () => { liveFind = find.value; liveRows(); } }), box = h('div.livebox');
  ed.bottom.replaceChildren(h('div.varpane', {}, h('div.search', {}, icon('search', 14), find, h('span.dim', {}, 'Click a value to change it in this game. The project stays as it is.')), box)); vals = { box, rows: null, key: '' }; liveRows();
}
function liveRows() {
  if (!vals?.box.isConnected) { vals = null; return; } const { box } = vals;
  if (!player) { vals.key = ''; vals.rows = null; if (!box.querySelector('.note')) box.replaceChildren(h('div.note', {}, 'Press Play: the variables of the scripts and of the game appear here, with their values.')); return; }
  const vars = player.vars(), at = Math.max(0, (vars.get('level')?.value || 1) - 1), key = at + '/' + vars.size;
  if (vals.key !== key || !vals.rows) {
    const l = levels()[at], title = at ? levelNames(S.scene)[at] + '/' : ''; vals.key = key; vals.rows = [];
    const groups = watched([...vars.keys()], { objects: (at === levelAt() ? S.scene : l?.data)?.objects || [], scripts: S.scene.assets.scripts, title });
    box.replaceChildren(...(groups.length ? groups.map(g => { const el = h('div.livegroup', {}, h('h4', {}, g.group), g.rows.map(r => { const row = { ...r, group: g.group, value: h('button.val', { disabled: !!r.object, title: r.object ? 'Where it is' : 'Change it', onclick: () => change(row) }) }; row.el = h('div.liverow', {}, h('span', {}, raw(r.name)), row.value); vals.rows.push(row); return row.el; })); return el; }) : [h('div.note', {}, 'The scripts of this level have no variables that change.')]));
  }
  const read = r => r.object ? ['oX', 'oY', 'oZ'].map(k => vars.get(k)?.value?.[r.object - 1] ?? 0) : r.keys.length > 1 ? r.keys.map(k => vars.get(k)?.value ?? 0) : vars.get(r.keys[0])?.value, words = liveFind.toLowerCase().split(' ').filter(Boolean);
  for (const r of vals.rows) { const t = say(read(r)); if (!r.editing && r.text !== t) { const ms = Date.now(); if (r.text !== undefined && !(ms - r.when < 1000)) { r.value.classList.remove('new'); void r.value.offsetWidth; r.value.classList.add('new'); } r.when = ms; r.value.textContent = r.text = t; } r.el.hidden = !words.every(w => `${r.group}.${r.name}`.toLowerCase().includes(w)); }
  for (const g of box.querySelectorAll('.livegroup')) g.hidden = ![...g.querySelectorAll('.liverow')].some(r => !r.hidden);
  function change(r) {
    if (r.editing) return; r.editing = true; const was = read(r), i = h('input.field', { value: say(was).replace(/^\(|\)$/g, ''), 'aria-label': r.name }); r.value.replaceWith(i); i.focus(); i.select();
    const end = ok => { if (!r.editing) return; r.editing = false; if (ok && player) { const now = player.vars(), v = r.keys.length > 1 ? i.value.split(',') : [i.value]; if (v.length === r.keys.length) r.keys.forEach((k, n) => { const q = now.get(k); if (q) q.value = meant(v[n], q.value); }); else toast('Write three numbers: 1, 2, 3', true); } i.replaceWith(r.value); liveRows(); };
    i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); }); i.addEventListener('blur', () => end(true));
  }
}
setInterval(() => { if (vals && player && !document.hidden) liveRows(); }, 150);

/** The tab Performance: where the time of a frame goes, and what can be done. It measures only while it is open. */
const perf = { box: null, now: null, at: 0 };
function drawPerf() { const box = h('div.perf'); ed.bottom.replaceChildren(box); perf.box = box; perf.now = null; perfRows(); }
function perfRows() {
  const box = perf.box; if (!box?.isConnected || ed.bottomTab !== 'perf') { perf.box = null; player?.measure(null); return; }
  if (!player) { if (!perf.now) box.replaceChildren(h('div.note', {}, 'Press Play: here is where the time of each frame goes, by part of the game and by object. At 30 FPS a frame has 33 ms.')); return; }
  if (!player.profiler && player.parts) player.measure(new Profiler(player.vm, player.parts)); if (player.paused) return;
  const got = player.profiler?.take(); if (!got) { if (!perf.now) box.replaceChildren(h('div.note', {}, 'Measuring…')); return; } const r = perf.now = smooth(perf.now, got), vars = player.vars(), v = k => +vars.get(k)?.value || 0;
  const L = player.parts.levels[Math.max(0, (v('level') || 1) - 1)], at = Math.max(0, (v('level') || 1) - 1), objects = (at === levelAt() ? S.scene : levels()[at]?.data)?.objects || [], count = n => L.faces ? L.faces.filter(o => L.objects[o - 1] === n).length : 0;
  const top = Math.max(33, r.ms), row = (name, ms, tip, run) => h(run ? 'button.prow' : 'div.prow', { title: tip, onclick: run }, h('span.nm', {}, name), h('span.track', {}, h('span.fill', { style: `width:${Math.max(1, ms / top * 100)}%` })), h('span.v', {}, ms.toFixed(1)));
  const show = i => { const o = (i.room ? S.scene.map?.rooms : S.scene.objects)?.find(q => q.name === i.name); return at === levelAt() && o ? () => { stop(); setTab('viewport'); select(o.id); ed.view.focus(); } : null; }, WHAT = { script: 'scripts', gui: 'texts', find: 'finding it', face: 'faces', texture: 'texture', floor: 'floor and ceiling', wall: 'walls', thing: 'drawing' };
  const keep = [...box.querySelectorAll('.pcol')].map(c => c.scrollTop);
  box.replaceChildren(h('div.pcol', {}, h('h4', {}, 'By part', h('span.dim', {}, `ms of a frame, ${r.ms.toFixed(1)} in all`)), r.parts.map(p => row(p.name, p.ms, p.tip))),
    h('div.pcol', {}, h('h4', {}, sector() ? 'By room and object' : 'By object', h('span.dim', {}, 'ms, a click shows it in the scene')), r.items.slice(0, 40).map(i => row(i.name, i.ms, Object.entries(i.of).filter(([, x]) => x >= 0.05).map(([k, x]) => `${WHAT[k] || k} ${x.toFixed(1)} ms`).join(', '), show(i)))),
    h('div.pcol.tips', {}, h('h4', {}, 'What this says'), advice(r, objects, { detail: v('detail'), grain: v('grain'), strain: v('strain') }, count).map(([k, t]) => h('div.tip.' + k, {}, icon({ good: 'check', bad: 'x', warn: 'down', tip: 'right' }[k], 13), h('span', {}, t)))));
  box.querySelectorAll('.pcol').forEach((c, i) => { c.scrollTop = keep[i] || 0; });
}
setInterval(() => { if (perf.box && player && !document.hidden) perfRows(); }, 1000);

// ---------------------------------------------------------------- names in the scripts
const names = () => new Names(S.scene.assets.scripts, n => { const l = S.scene.objects.filter(o => o.name === n); return l.length ? l.flatMap(o => (o.scripts || []).map(s => s.asset)) : null; });
const jump = (unit, from, to) => { if (S.tab !== unit) openScript(unit); ed.code.mark(from, to); };
function goTo(unit, pos, quiet) {
  const N = names(), m = N.find(unit, pos); if (!m) { if (!quiet) toast('Put the cursor on a variable or a function of yours'); return false; }
  if (m.at) jump(m.unit, m.at.from, m.at.to); else { const u = N.uses(m).find(u => /^\s*(=(?!=)|:)/.test(S.scene.assets.scripts[u.unit].slice(u.to))) || N.uses(m)[0]; jump(u.unit, u.from, u.to); } return true;
}
const places = l => l.map(u => { const { line, row } = u.row === undefined ? rowOf(S.scene.assets.scripts[u.unit], u.from) : u; return { label: row, kind: `${u.unit}:${line}`, icon: 'code', run: () => jump(u.unit, u.from, u.to) }; });
function showUses(unit, pos) {
  const N = names(), m = N.find(unit, pos); if (!m) return toast('Put the cursor on a variable or a function of yours'); const l = places(N.uses(m));
  palette([], { hint: `${m.name} is in ${l.length} place${l.length === 1 ? '' : 's'}: write to narrow the list`, from: t => l.filter(i => `${i.label} ${i.kind}`.toLowerCase().includes(t.toLowerCase())) });
}
function searchScripts() {
  if (!ed) return; const v = ed.code.view, s = S.scene.assets.scripts[S.tab] != null && v ? v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to) : '';
  palette([], { hint: 'Search in all the scripts', none: 'Write what to look for', start: /\n/.test(s) ? '' : s, from: t => places(searchText(S.scene.assets.scripts, t)) });
}
async function renameName(unit, pos) {
  const N = names(), m = N.find(unit, pos); if (!m) return toast('Put the cursor on a variable or a function of yours');
  const shared = m.kind === 'game' || m.kind === 'cloud', to = (await ask(`Rename ${shared ? m.kind + '.' : ''}${m.name}`, m.name))?.trim(); if (!to || to === m.name) return; const no = N.refuse(m, to); if (no) return toast(no, true);
  const all = N.uses(m), sure = all.filter(u => u.sure), left = all.length - sure.length, A = S.scene.assets.scripts, units = [...new Set(sure.map(u => u.unit))], open = S.tab;
  for (const u of units) { let s = A[u]; for (const x of sure.filter(x => x.unit === u).reverse()) s = s.slice(0, x.from) + to + s.slice(x.to); A[u] = s; }
  let more = 0; if (m.kind === 'script') for (const o of everywhere().objects) for (const s of o.scripts || []) if (s.asset === m.unit && s.props && Object.hasOwn(s.props, m.name)) { s.props[to] = s.props[m.name]; delete s.props[m.name]; }
  if (shared) { everywhere(); const re = new RegExp(`\\b${m.kind}\\.${m.name}\\b`, 'g'), walk = o => { for (const k in o) if (typeof o[k] === 'string') { const s = o[k].replace(re, `${m.kind}.${to}`); if (s !== o[k]) { o[k] = s; more++; } } else if (o[k] && typeof o[k] === 'object') walk(o[k]); }; walk([S.scene.screens, S.scene.objects, S.scene.settings, S.scene.world, (S.scene.levels || []).map(l => l.data)]); }
  commit(); if (A[open] != null) { const at = ed.code.view.state.selection.main.head; ed.code.open(open, A[open]); ed.code.mark(Math.min(at, A[open].length), Math.min(at, A[open].length)); }
  toast(`${sure.length} place${sure.length === 1 ? '' : 's'} in ${units.length} script${units.length === 1 ? '' : 's'}${more ? `, and ${more} on the screens and in the levels` : ''}` + (left ? `. ${left} left as they were: other scripts have the same name, and the object is not known` : ''), left > 0);
}
function stop() {
  starting = false; if (busyWith?.kind === 'play') busyWith = null; clearInterval(meterTimer); player?.stop(); player = null;
  if (ed) { ed.playbox.hidden = true; ed.playbox.replaceChildren(); ed.playbox.classList.remove('paused'); ed.view.paused = false; toolbar(); liveRows(); }
}
function log(kind, text, quiet) { logs.push({ kind, text }); if (logs.length > 500) logs.shift(); if (!quiet) drawLog(); }
function drawLog() {
  if (!ed) return; const n = problems.length; ed.logTab.textContent = tr('Output Log' + (n ? ` (${n})` : '')); ed.logTab.style.color = n ? 'var(--red)' : '';
  if (ed.bottomTab !== 'log') return;
  ed.bottom.replaceChildren(h('div.log', {}, problems.map(p => h('div', {}, h('button.error', { onclick: () => { if (S.scene.assets.scripts[p.unit] != null) { openScript(p.unit); ed.code.goto(p.line, p.column); } } }, `${p.unit && p.line ? `${p.unit}:${p.line}: ` : ''}${p.message}`))), logs.map(l => h('div', { class: l.kind }, l.kind === 'game' ? raw(l.text) : l.text)), !problems.length && !logs.length ? h('div.dim', {}, 'No errors. Messages from log(...) appear here while playing.') : null));
  ed.bottom.firstChild.scrollTop = 1e9;
}
const openBottom = k => { ed.bottomTab = k; ed.unfold(); if (!prefs.bottom) setPrefs({ bottom: true }); bottom(); };
const showLog = () => openBottom('log');

// ---------------------------------------------------------------- rooms and things
function addThing(picture, at) {
  const [x, y, z] = at || ed.view.dropPoint(), P = PICTURES[picture], own = S.scene.assets.images[picture], [w, t] = picture === 'button' ? [0.5, 0.5] : P ? P.size : own ? [own.w / own.h * 1.5, 1.5] : [0.8, 1.7];
  const o = { id: newId(), name: uniqueName(picture === 'none' ? 'Empty' : P?.label || picture[0].toUpperCase() + picture.slice(1)), tag: '', picture, x, y: y + (picture === 'button' ? 1.1 : 0), z, ry: 0, sx: +w.toFixed(2), sy: t, solid: false, visible: true, scripts: [] };
  if (picture === 'button') ed.view.stick(o, [x, z]);
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
const thingItems = () => [{ title: 'Map' }, { label: 'Room (drag a rectangle)', icon: 'cube', run: () => setTool('room') }, { label: 'Room (click corners)', icon: 'cube', run: () => setTool('poly') }, { label: 'Portal (click two walls)', icon: 'portal', run: () => setTool('portal') }, '-', { title: 'Things' }, { label: 'Button', icon: 'plus', run: () => addThing('button') }, { label: 'Trigger (box)', icon: 'trigger', run: addTrigger }, ...Object.entries(PICTURES).map(([k, p]) => ({ label: p.label, icon: 'cube', run: () => addThing(k) })), ...Object.keys(S.scene.assets.images).map(k => ({ label: k, icon: 'cube', run: () => addThing(k) })), { label: 'Empty (only scripts)', icon: 'empty', run: () => addThing('none') }];
/** A new texture that is a color that changes; returns its name. */
function newHue(first) { const A = S.scene.assets.textures; let n = 'Colors', k = 2; while (A[n] || PATTERNS[n]) n = `Colors ${k++}`; A[n] = { ...NEW_HUES, colors: /^#[0-9a-f]{6}$/i.test(first) ? [first, first.toLowerCase() === '#5080ff' ? '#ff5050' : '#5080ff'] : NEW_HUES.colors.slice() }; return n; }
function addHue() {
  const q = sector() ? selectedRoom() : chosen().find(paintable), n = newHue(q && (sector() ? q.wallColor : q.color)); if (q) q[sector() ? 'wall' : 'texture'] = n; cat = 'texture'; commit(); emit('select'); bottom();
  toast(q ? `${n} is on ${q.name}: its colors are in the Details` : `${n} was added: drag it onto ${sector() ? 'a room' : 'an object'} to use it and change its colors`);
}
/** Choose a texture, with a preview. For imported ones that move, also how fast. */
function textureFields(label, name, hex, set, none) {
  const own = S.scene.assets.textures[name], s = h('select', { 'aria-label': label, onchange: () => { set(s.value === '+' ? newHue(hex) : s.value); details(); bottom(); } }, none ? h('option', { value: '' }, 'None (single color)') : null, textures().filter(([k]) => !none || k !== 'plain').map(([k, l]) => h('option', { value: k }, l)), h('option', { value: '+' }, 'New: colors that change…')); s.value = name || '';
  const edit = (k, v) => { S.scene.assets.textures[name] = { ...own, [k]: v }; commit('texture' + k); }, go = name && name !== 'plain' ? h('button.mini', { title: 'Open in Assets', 'aria-label': 'Open this texture in Assets', onclick: () => openAsset('texture', name) }, icon('pencil', 14)) : null;
  if (own?.colors) return [field(label, h('div.row', {}, h('img.tex', { src: texUrl(name, hex), alt: '' }), s, go)), ...hueFields(own, c => { S.scene.assets.textures[name] = { ...S.scene.assets.textures[name], ...c }; commit('texture' + name + Object.keys(c)); })];
  return [field(label, h('div.row', {}, name ? h('img.tex', { src: texUrl(name, hex), alt: '' }) : null, s, go)), own ? field('Tile size', num(own.size, v => edit('size', v), { step: 0.5, min: 0.25, label: 'Tile size' })) : null, own?.frames ? field('Frames per second', num(own.fps, v => edit('fps', v), { step: 1, min: 0.5, max: 30, label: 'Frames per second' })) : null];
}
function renameRoom(r, v) { v = v.trim(); if (!v || v === r.name) return; r.name = uniqueIn(S.scene.map.rooms, v); commit(); }
/** The floor or the ceiling of a room: a color, or a texture. */
function flatFields(r, k, color) {
  const K = k === 'floor' ? 'Floor' : 'Ceiling', key = k + 'Texture', n = r[key], put = v => { if (v) r[key] = v; else delete r[key]; commit(); details(); bottom(); };
  const twice = n && (n === r.wall || (k === 'ceiling' && n === r.floorTexture)), f = textureFields(K + ' texture', n || '', r[k + 'Color'] || NEW_ROOM[k + 'Color'], put, true);
  return [n && S.scene.assets.textures[n] ? null : color(k + 'Color', K + ' color'), ...(twice ? f.slice(0, 1) : f)];
}
function roomDetails(r) {
  const M = S.scene.map, put = (k, v) => { r[k] = v; commit(r.id + k); }, n = (k, label, opt) => field(label, num(r[k] ?? NEW_ROOM[k], v => put(k, v), { step: 0.25, label, ...opt })), c = (k, label) => pickColor(label, r[k] ?? NEW_ROOM[k], v => put(k, v)), w = ed.view.wall, i = M.rooms.indexOf(r);
  const own = S.scene.assets.textures[r.wall], portals = M.portals.filter(p => p.room === r.id), at = w >= 0 && r.points[w] ? w : -1;
  ed.details.replaceChildren(...[
    h('div.dhead', {}, icon('cube'), h('input', { value: r.name, 'aria-label': 'Name', onchange: e => renameRoom(r, e.target.value) })),
    sec('Heights', n('floor', 'Floor'), n('ceiling', 'Ceiling'), check('Open sky', !!r.sky, v => { put('sky', v); details(); }), h('div.note', {}, `Scripts can move them: room("${r.name}").ceiling = 0 closes it like a door, room("${r.name}").floor moves it like a lift. Steps up to 0.5 are climbed.`)),
    sec('Look', ...textureFields('Wall', r.wall || NEW_ROOM.wall, r.wallColor || NEW_ROOM.wallColor, v => put('wall', v)), own ? null : c('wallColor', 'Wall color'), ...flatFields(r, 'floor', c), ...(r.sky ? [] : flatFields(r, 'ceiling', c)), n('light', 'Light', { step: 0.05, min: 0, max: 1 })),
    colors(r, { room: true }),
    sec('Portals', portals.map(p => { const to = M.portals.find(q => q.name === p.to), room = to && M.rooms.find(x => x.id === to.room); return h('div.scr', {}, h('header', {}, icon('portal', 14), h('input', { value: p.name, 'aria-label': 'Portal name', onchange: e => { const v = uniqueIn(M.portals.filter(q => q !== p), e.target.value.trim() || p.name); for (const q of M.portals) if (q.to === p.name) q.to = v; p.name = v; commit(); } }), h('button.mini', { title: 'Remove portal', 'aria-label': 'Remove portal ' + p.name, onclick: () => { M.portals = M.portals.filter(q => q !== p && !(q.name === p.to && q.to === p.name)); commit(); details(); } }, icon('x', 13))),
      (() => { const opts = [['', 'Nowhere (a script decides)'], ...M.portals.filter(q => q !== p && Math.abs(wallLength(M.rooms.find(x => x.id === q.room), q.wall) - wallLength(r, p.wall)) < 0.01).map(q => [q.name, `${q.name} (${M.rooms.find(x => x.id === q.room)?.name})`])]; return choose('Leads to', p.to || '', opts, v => { p.to = v || undefined; commit(); }); })(), check('Open', p.open !== false, v => { p.open = v; commit(); }), room ? h('div.note', {}, h('button.btn', { onclick: () => { select(room.id); ed.view.focus(); } }, `Go to ${room.name}`)) : null); }),
      h('div.note', {}, h('button.btn', { onclick: () => { setTool('portal'); if (at >= 0) { ed.view.link = { r, i: at }; ed.view.draw(); } } }, icon('portal', 14), at >= 0 ? `Portal from this wall (${wallLength(r, at).toFixed(2)} long)` : 'Make a portal'), h('p', {}, 'A portal joins two walls of the same length, wherever they are: what is beyond is seen and walked into without a jump.'))),
    sec('Zone', field('Zone', h('input', { value: r.zone || '', placeholder: 'e.g. Cave', 'aria-label': 'Zone', list: null, onchange: e => { const v = e.target.value.trim(); if (v) r.zone = v; else delete r.zone; commit(); details(); } })), ...(r.zone ? zoneFields(r.zone, (M.zones ||= {})[r.zone] ||= { ...NEW_ZONE }, S.scene.settings.light?.distance ?? SECTOR_SETTINGS.light.distance, null, () => { const q = M.rooms.filter(x => x.zone === r.zone).flatMap(x => x.points), X = q.map(p => p[0]), Z = q.map(p => p[1]), m = (a, k) => ({ [k]: (Math.min(...a) + Math.max(...a)) / 2, ['s' + k]: Math.max(...a) - Math.min(...a) + 8 }); return { ...m(X, 'x'), ...m(Z, 'z') }; }) : [h('div.note', {}, 'Rooms with the same zone name are loaded and put away together, with the things in them. While it is away a room looks like a closed door.')])),
    sec('Order', h('div.note', {}, h('div.row', {}, h('button.btn', { disabled: i === M.rooms.length - 1, onclick: () => { M.rooms.splice(i, 1); M.rooms.push(r); commit(); details(); } }, 'Bring to front'), h('button.btn', { disabled: i === 0, onclick: () => { M.rooms.splice(i, 1); M.rooms.unshift(r); commit(); details(); } }, 'Send to back')), h('p', {}, 'Where rooms overlap, the one in front counts: draw a small room over a big one for a platform, a pit or a pillar (floor as high as the ceiling).')))
  ].filter(Boolean));
}
function thingDetails(o) {
  const all = chosen(), put = (k, v) => { const was = o[k] || 0; for (const q of all) q[k] = q !== o && 'xyz'.includes(k) ? +(q[k] + v - was).toFixed(4) : v; commit(o.id + k); }, n3 = (label, ks, step, min) => field(label, h('div.v3', {}, ks.map((k, i) => { const f = num(o[k] || 0, v => put(k, v), { step, axis: 'xyz'[i], label: `${label} ${k}`, min }); live.push([f, k]); return f; })));
  const button = o.picture === 'button', pics = [['none', 'None (only scripts)'], ['button', 'Button (on a wall)'], ...Object.entries(PICTURES).map(([k, p]) => [k, tr(p.label, true)]), ...Object.keys(S.scene.assets.images).map(k => [k, k])]; const dir = num(o.ry || 0, v => put('ry', v), { step: 5, label: 'Direction' }); live.push([dir, 'ry']);
  ed.details.replaceChildren(...[
    h('div.dhead', {}, icon(o.camera ? (o.camera.view === 'scene' ? 'film' : 'camera') : o.particles ? 'particles' : 'cube'), h('input', { value: o.name, 'aria-label': 'Name', onchange: e => { const v = e.target.value.trim(); if (!v) return void (e.target.value = o.name); o.name = v === o.name ? v : uniqueName(v); commit(); } })),
    o.camera && o.camera.view !== 'fixed' ? null : sec('Transform', n3('Location', ['x', 'y', 'z'], 0.25), field('Direction', dir), o.camera ? null : o.particles ? field('Scale', num(o.sy, v => { put('sx', v); put('sy', v); }, { step: 0.25, min: 0.05, label: 'Scale' })) : n3('Width, height', ['sx', 'sy'], 0.1, 0.05), h('div.note', {}, h('button.btn', { onclick: () => { put('y', ed.view.floorAt(o.x, o.z) + (button ? 1.1 : 0)); details(); } }, 'Put on the floor'))),
    prefabNote(o),
    ...(o.camera ? cameraSection(o, ed.view) : o.particles ? particleSection(o, all, put) : [sec('Look', choose('Picture', o.picture || 'none', pics, v => { o.picture = v; if (v === 'button') ed.view.stick(o, [o.x, o.z]); commit(); details(); }), button ? check('On at the start', !!o.on, v => put('on', v)) : check('Glow (not darkened)', !!o.glow, v => put('glow', v)), check('Visible', o.visible !== false, v => put('visible', v)), button ? h('div.note', {}, 'The player presses it with self.use() when it is in front. In the script of the button: on press { ... }, self.on, self.pressed.') : null)]),
    o.camera ? null : sec('Gameplay', S.scene.map.rooms.some(r => r.zone) ? check('Always loaded', o.area === 'always', v => { if (v) o.area = 'always'; else delete o.area; commit(); }) : null, button || o.particles ? null : check('Solid', !!o.solid, v => put('solid', v)), field('Tag', h('input', { value: o.tag || '', placeholder: 'e.g. Enemy', 'aria-label': 'Tag', onchange: e => put('tag', e.target.value.trim()) })),
      ...(!spawned(o.name) ? [] : [field('Copies', num(o.copies ?? COPIES, v => put('copies', Math.round(v)), { step: 1, min: 1, max: MOST, label: 'Copies' })), check('There at the start', !!o.atStart, v => put('atStart', v))])),
    ...(button || o.camera ? [] : [movement(o, ed.view), physics(o), machine(o, () => setTab('#states'))]), ...(o.camera ? [] : [sound(o), trigger(o)]), varSection(o, all), scriptSection(o)].filter(Boolean));
}
const cameraLink = () => { const o = startsWith(S.scene.objects); return note(button('Select the camera', () => select(o.id), 'camera'), ' It is an object of the level: it is in the Outliner.'); };
function mapSettings() {
  const st = S.scene.settings; for (const k in SECTOR_SETTINGS) if (k !== 'render') st[k] = { ...SECTOR_SETTINGS[k], ...st[k] };
  const n = (g, k, label, o = {}) => field(label, num(st[g][k], v => { st[g][k] = v; commit(g + k); }, { step: 0.5, label, ...o })), c = (g, k, label) => pickColor(label, st[g][k], v => { st[g][k] = v; commit(g + k); });
  ed.details.replaceChildren(h('div.dhead', {}, icon('gear'), h('b', {}, 'Level Settings')), levelNote(),
    skySection(true), note('The sky is seen in the rooms with Open sky.'),
    sec('Darkness', c('light', 'color', 'Color'), n('light', 'distance', 'Distance', { step: 2, min: 4, max: 300 }), h('div.note', {}, 'Rooms fade into this color with distance. Use a pale color for fog.')),
    startsWith(S.scene.objects) ? sec('Start camera', n('camera', 'fov', 'Field of view', { step: 5, min: 30, max: 120 }), cameraLink()) : sec('Start camera', field('Location', h('div.v3', {}, ['x', 'y', 'z'].map(k => num(st.camera[k], v => { st.camera[k] = v; commit('cam' + k); }, { step: 0.5, axis: k, label: 'Camera ' + k })))), n('camera', 'yaw', 'Yaw', { step: 5 }), n('camera', 'fov', 'Field of view', { step: 5, min: 30, max: 120 }), h('div.note', {}, 'The blue dot on the map. A player script usually moves the camera by itself.')),
    levelMusic(), levelLoading());
}

// ---------------------------------------------------------------- object actions
function addLight(type) {
  const [x, , z] = ed.view.dropPoint(); const o = { id: newId(), name: uniqueName(type === 'spot' ? 'Spotlight' : 'Lamp'), tag: '', mesh: 'empty', x, y: 3, z, rx: type === 'spot' ? -90 : 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#ffffff', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [], light: { ...DEFAULT_LIGHT, type, ...(type === 'spot' ? { range: 12, intensity: 1.3 } : {}) } };
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
/** Particles that come out of a point: fire, smoke, rain. */
function addParticles(k, at, up) {
  const [x, y, z] = at || ed.view.dropPoint(), p = preset(k), high = p.speed < 0 ? 8 : 0; const o = { id: newId(), name: uniqueName(PARTICLES[k].label), tag: '', x, y: y + high, z, ry: 0, sx: 1, sy: 1, solid: false, visible: true, scripts: [], ...(sector() ? { picture: 'none' } : { mesh: 'empty', rx: 0, rz: 0, sz: 1, color: '#c8ccd2', mobility: 'static', layer: 1 }), particles: p };
  if (up) o.parent = up; S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
const particleItems = () => [{ title: 'Particles' }, ...Object.entries(PARTICLES).map(([k, p]) => ({ label: p.label, icon: 'particles', run: () => addParticles(k) })), '-'];
function addZone() {
  const [x, y, z] = ed.view.dropPoint(), o = { id: newId(), name: uniqueName('Zone'), tag: '', mesh: 'empty', x, y: y + 5, z, rx: 0, ry: 0, rz: 0, sx: 20, sy: 10, sz: 20, color: '#46d9ff', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [], zone: { ...NEW_ZONE } };
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
/** How a zone is loaded: the same for a box in Polygon 3D and for a group of rooms. */
const zoneFields = (name, z, far, edit, around) => { const put = (k, v) => { z[k] = v; commit('zone' + name + k); }; return [choose('Loading', z.loading || 'near', [['near', 'When the camera is near'], ['area', 'When the camera is in an area'], ['script', 'By scripts']], v => { z.loading = v; if (v === 'area') z.box ||= around(); commit(); details(); }),
  ...(z.loading === 'area' ? areaBox(z, around(), 'area' + name, edit) : [z.loading === 'script' ? check('Loaded at the start', z.on !== false, v => put('on', v)) : field('Closer than', num(z.near ?? far, v => put('near', v), { step: 1, min: 0, label: 'Closer than' })),
  h('div.note', {}, z.loading === 'script' ? `loadZone("${name}") and unloadZone("${name}") in a script.` : 'Distance of the camera from its border. Not below what can be seen, or things will appear out of nowhere.')]), h('div.note', {}, 'What is not loaded is not drawn, stops nobody, and its scripts wait. When it comes back it is as it was.')]; };
function addTrigger() {
  const [x, y, z] = ed.view.dropPoint(), o = { id: newId(), name: uniqueName('Trigger'), tag: '', x, y: sector() ? y : y + 1.5, z, ry: 0, sx: 3, sy: 3, sz: 3, solid: false, visible: true, scripts: [], ...(sector() ? { picture: 'none' } : { mesh: 'empty', rx: 0, rz: 0, color: '#7dff6a', mobility: 'static', layer: 1 }), trigger: { ...NEW_TRIGGER, actions: [], leave: [] } };
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
const automatic = o => { const k = S.scene.objects.indexOf(o), Z = zonesOf({ ...S.scene, objects: S.scene.objects.map(x => x === o ? { ...x, area: undefined } : x) }, 50); return Z.list[Z.of[k] - 1]?.name ?? 'always loaded'; };
function add(mesh, at, up) {
  const [x, y, z] = at || ed.view.dropPoint(); const label = PRIMITIVES[mesh]?.label.replace(/ \(.*/, '') || (mesh === 'empty' ? 'Empty' : mesh.replace(/\W+/g, ' ').trim());
  const o = { id: newId(), name: uniqueName(label), tag: '', mesh, x, y: y + (mesh === 'plane' || mesh === 'empty' ? 0 : 0.5), z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c8ccd2', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [] };
  if (S.scene.assets.meshes[mesh]) { o.sx = o.sy = o.sz = 2; o.y = y + 1; }
  if (mesh === 'plane') o.sx = o.sz = 4; if (up) o.parent = up;
  S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
/** The selected objects with what is attached to them. */
const wholes = () => topmost(S.scene.objects, chosen()).flatMap(o => [o, ...below(S.scene.objects, o.id)]);
/** Put copies in the scene, a little aside, and select them. */
function insert(list, by = 1) {
  const names = list.map(o => o.name), inside = new Set(list.map(o => o.id)), tops = list.filter(o => !inside.has(o.parent)), made = copyTree(list, newId), at = S.scene.objects.findIndex(o => o.id === list.at(-1).id);
  made.forEach((c, i) => { if (tops.includes(list[i])) { c.x += by; if (!S.scene.objects.some(o => o.id === c.parent)) delete c.parent; } }); const place = at < 0 ? S.scene.objects.length : at + 1; const later = S.scene.objects.splice(place);
  made.forEach((c, i) => { if (tops.includes(list[i])) c.name = uniqueName(names[i]); S.scene.objects.push(c); }); S.scene.objects.push(...later); const ids = made.filter((c, i) => tops.includes(list[i])).map(c => c.id); commit(); selectAll(ids);
}
function group() {
  const list = chosenRoots(); if (list.length < 2) return toast('Select more objects first: Ctrl + click', true); const mid = k => Math.round(list.reduce((s, o) => s + o[k], 0) / list.length * 2) / 2, up = list.every(o => o.parent === list[0].parent) ? list[0].parent : undefined;
  const g = { id: newId(), name: uniqueName('Group'), tag: '', mesh: 'empty', x: mid('x'), y: Math.min(...list.map(o => o.y)), z: mid('z'), rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#c8ccd2', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [], ...(up && { parent: up }) };
  S.scene.objects.splice(S.scene.objects.indexOf(list[0]), 0, g); for (const o of list) o.parent = g.id; commit(); select(g.id);
}
const canUngroup = () => { const o = selected(); return !!o && isGroup(o) && S.scene.objects.some(q => q.parent === o.id); };
function ungroup() { const o = selected(), kids = S.scene.objects.filter(q => q.parent === o.id); for (const q of kids) { if (o.parent) q.parent = o.parent; else delete q.parent; } if (!o.scripts?.length) S.scene.objects = S.scene.objects.filter(q => q !== o); commit(); selectAll(kids.map(q => q.id)); }
/** Attach objects to another one, or let them go. */
function attachTo(list, id) {
  list = topmost(S.scene.objects, list).filter(o => o.id !== id && !below(S.scene.objects, o.id).some(q => q.id === id)); if (!list.length) return; for (const o of list) if (o.camera && o.camera.view === 'scene') continue; else if (goesWith(o) !== null || (o.camera && sector())) { if (!id) letGo(o, ed.view); else if (follows(o.camera)) o.camera.target = id; } else if (id) o.parent = id; else delete o.parent; if (id) unfolded.add(id); commit(); outliner(); details();
}
async function makePrefab() {
  const o = selected(); const n = (await ask('Name of the prefab', o.name.replace(/ \d+$/, '')))?.trim(); if (!n) return; if (S.scene.assets.prefabs[n]) return toast('That name is already used', true);
  links.make(S.scene, o, n); Object.assign(S.scene.assets.prefabs[n], { size: Object.fromEntries(['sx', 'sy', 'sz'].filter(k => o[k] !== undefined).map(k => [k, o[k]])), height: sector() ? 0 : +(o.y - Math.min(...wholes().filter(q => q.mesh !== 'empty').map(q => q.y - q.sy * (q.mesh === 'limb' ? 1 : 0.5)), o.y)).toFixed(3) }); commit(null, 'assets'); emit('scene'); toast(`${n} is a prefab: change one copy and the others change too`);
}
const unlink = o => { delete o.prefab; commit(); details(); };
function addPrefab(n, at, on) { const p = at || ed.view.dropPoint(), up = S.scene.assets.prefabs[n].height ?? 0; const id = links.place(S.scene, n, [p[0], p[1] + up, p[2]], uniqueName(n)); if (on) S.scene.objects.find(o => o.id === id).parent = on; commit(); select(id); }
function addCharacter(at) {
  const [x, y, z] = at || ed.view.dropPoint(), A = S.scene.assets.scripts; A['Character.as'] ??= MOVER; const list = character(newId, { name: uniqueName('Character'), pos: [x, y + 0.9, z] }); if (!/\.animate\s*\(/.test(A['Character.as'])) list[0].machine = newMachine(list[0]); S.scene.objects.push(...list); commit(null, 'assets'); emit('scene'); select(list[0].id);
}
const objectMenuItems = () => [{ label: 'Focus', key: 'F', run: () => ed.view.focus() }, ...(sector() || !selected() ? [] : [{ label: 'Group', key: 'Ctrl+G', off: chosenRoots().length < 2, run: group }, { label: 'Ungroup', key: 'Ctrl+Shift+G', off: !canUngroup(), run: ungroup }, { label: 'Detach', off: !chosen().some(o => o.parent || goesWith(o)), run: () => attachTo(chosen(), null) }]), ...(selected() ? [selected().prefab ? { label: 'Unlink from the prefab', run: () => unlink(selected()) } : { label: 'Make a prefab…', off: chosen().length > 1, run: makePrefab }] : []), '-', { label: 'Duplicate', key: 'Ctrl+D', run: duplicate }, { label: 'Delete', key: 'Del', run: remove }];
function duplicate() { const q = sector() && selectedRoom(); if (q) { const c = { ...structuredClone(q), id: 'r' + newId(), name: uniqueIn(S.scene.map.rooms, q.name) }, w = Math.max(...c.points.map(p => p[0])) - Math.min(...c.points.map(p => p[0])); c.points = c.points.map(p => [p[0] + w + 1, p[1]]); S.scene.map.rooms.push(c); S.sel = c.id; commit(); emit('select'); return; } if (selected()) insert(wholes()); }
function remove() { const q = sector() && selectedRoom(); if (q) { const M = S.scene.map, gone = new Set(M.portals.filter(p => p.room === q.id).map(p => p.name)); M.rooms = M.rooms.filter(x => x !== q); M.portals = M.portals.filter(p => !gone.has(p.name)); for (const p of M.portals) if (gone.has(p.to)) delete p.to; S.sel = null; commit(); emit('select'); return; } if (!selected()) return; const gone = new Set(wholes()); S.scene.objects = S.scene.objects.filter(x => !gone.has(x)); S.sel = null; S.more = []; commit(); emit('select'); }
let clip = null;
const copy = () => { clip = structuredClone(wholes()); }, paste = () => { if (!clip) return; for (const o of clip) if (o.prefab && !S.scene.assets.prefabs[o.prefab]) delete o.prefab; insert(clip); };
const objectMenu = e => { e.preventDefault(); menu(e.clientX, e.clientY, objectMenuItems()); };
const prefabItems = () => Object.keys(S.scene.assets.prefabs).length ? ['-', { title: 'Prefabs' }, ...Object.keys(S.scene.assets.prefabs).map(k => ({ label: k, icon: 'prefab', run: () => addPrefab(k) }))] : [];
const addItems = () => sector() ? [...thingItems(), '-', ...cameraItems(() => ed.view), '-', ...particleItems().slice(0, -1), ...prefabItems()] : [{ title: 'Shapes' }, ...Object.entries(PRIMITIVES).map(([k, p]) => ({ label: tr(p.label, true), icon: 'cube', run: () => add(k) })), '-', { title: 'Sprites' }, ...spriteItems().map(([k, l]) => ({ label: l, icon: 'image', run: () => addSprite(k) })), '-', ...particleItems(), { title: 'Lights' }, { label: 'Point light', icon: 'bulb', run: () => addLight('point') }, { label: 'Spotlight', icon: 'spot', run: () => addLight('spot') }, '-', ...cameraItems(() => ed.view), '-', { label: 'Character (with animations)', icon: 'person', run: () => addCharacter() }, { label: 'Empty (for scripts)', icon: 'empty', run: () => add('empty') }, { label: 'Trigger (box)', icon: 'trigger', run: addTrigger }, { label: 'Zone (loaded when needed)', icon: 'zone', run: addZone }, ...(Object.keys(S.scene.assets.meshes).length ? ['-', { title: 'Imported meshes' }, ...Object.keys(S.scene.assets.meshes).map(k => ({ label: k, icon: 'cube', run: () => add(k) }))] : []), ...prefabItems()];

// ---------------------------------------------------------------- assets
async function importFiles() {
  const list = await (sector() ? files.pick(['png', 'jpg', 'jpeg', 'gif', 'mp4', 'webm', 'wav', 'mp3', 'as'], 'Pictures, videos, sounds and scripts', true) : files.pick(['glb', 'gltf', 'bin', 'obj', 'mtl', 'png', 'jpg', 'jpeg', 'gif', 'mp4', 'webm', 'wav', 'mp3', 'as'], 'Meshes, pictures, videos, sounds and scripts', true)); if (list.length) importList(list);
}
/** `as`: what pictures are for, when it is known. Gives what was made: [{ k, n }]. */
const usedBy = (all, f) => all.some(g => /\.gltf$/i.test(g.name) && g !== f && [...new TextDecoder().decode(g.bytes).matchAll(/"uri"\s*:\s*"([^"]+)"/g)].some(m => !m[1].startsWith('data:') && decodeURIComponent(m[1]).split('/').pop().toLowerCase() === f.name.toLowerCase()));
async function importList(list, as) {
  const A = S.scene.assets, text = f => new TextDecoder().decode(f.bytes), made = [], got = (k, n) => made.push({ k, n }), gotMesh = (mesh, base) => {
    const n = PRIMITIVES[base] || ['empty', 'sprite'].includes(base) ? base + ' mesh' : base; A.meshes[n] = mesh; got('mesh', n); ed.view.geo.delete(n); log('info', `Imported ${n}: ${mesh.faces.length} faces after merging`);
    if (mesh.faces.length > 900) toast(`${n} has ${mesh.faces.length} faces. Scratch draws about 700 visible faces at 30 FPS: use a lower-poly mesh.`, true);
  };
  const all = list; if (list.some(f => /\.gltf$/i.test(f.name))) list = list.filter(f => !usedBy(all, f)); list = await series(list, got);
  for (const f of list) {
    const [, base, ext] = /^(.*)\.(\w+)$/.exec(f.name) || [, f.name, '']; const k = ext.toLowerCase();
    try {
      if (['png', 'jpg', 'jpeg', 'gif'].includes(k)) {
        const a = as || await dialog(`Use ${f.name} as`, h('p', {}, `A texture becomes 32 x 32 pixels with 12 colors.${sector() ? ' A picture of a thing is for enemies, objects, trees.' : ' A sprite is a flat picture inside the scene, for trees, enemies, flames.'} A picture for the screen is bigger: for menus, logos and skies. Animated GIFs keep moving, and so does a texture made of square pictures in a row.`), ['Cancel', ...(k === 'gif' ? ['Video'] : []), 'Picture for the screen', sector() ? 'Picture of a thing' : 'Sprite', 'Texture']); if (!a || a === 'Cancel') continue;
        if (a === 'Video') { A.videos[base] = await videoFrom([f.bytes]); got('video', base); continue; }
        if (a === 'Texture') {
          const n = PATTERNS[base] ? base + ' texture' : base; A.textures[n] = await readImage(f.bytes, 'texture'); got('texture', n); const one = solidColor(A, n);
          if (one) { const t = `${n} is all one color (${one}): it is drawn as a single color, which costs nothing.`; toast(t); log('info', t); }
        } else { const n = PICTURES[base] || ['none', 'button'].includes(base) ? base + ' picture' : base; A.images[n] = await readImage(f.bytes, a === 'Sky' ? 'sky' : a === 'Picture for the screen' ? 'screen' : 'picture'); got(a === 'Sky' || a === 'Picture for the screen' ? 'picture2' : 'picture', n); }
      } else if (k === 'obj' && !sector()) {
        const m = list.find(x => x.name.toLowerCase() === base.toLowerCase() + '.mtl') || list.find(x => /\.mtl$/i.test(x.name));
        gotMesh(parseObj(text(f), m ? text(m) : ''), base);
      } else if ((k === 'glb' || k === 'gltf') && !sector()) {
        const { mesh, notes } = await parseGltf(f.bytes, { file: n => all.find(x => x.name.toLowerCase() === n.toLowerCase())?.bytes, picture: pixelsOf }); gotMesh(mesh, base); for (const n of notes) log('info', `${f.name}: ${n}`);
      } else if (k === 'mp4' || k === 'webm') {
        toast(`Reading ${f.name}…`); const v = await readVideo(f.bytes, 'video/' + k), n = base; if (v.cut) toast(`${f.name}: only the first ${Math.round(v.cut)} seconds are used, so that the project is not too big for Scratch`, true); delete v.cut; const s = await soundOf(f.bytes); if (s) { A.sounds[n] = s; v.sound = n; } A.videos[n] = v; got('video', n); log('info', `Imported ${n}: ${v.frames.length} frames at ${v.fps} a second, ${kb(v.frames.reduce((t, d) => t + d.length * 0.75, 0))}${s ? ', with its sound' : ''}`);
      } else if (k === 'as') { A.scripts[base + '.as'] = text(f); got('script', base + '.as'); }
      else if (k === 'wav' || k === 'mp3') {
        const cx = new AudioContext(); const b = await cx.decodeAudioData(f.bytes.slice().buffer); cx.close();
        let s = ''; for (let i = 0; i < f.bytes.length; i += 0x8000) s += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
        const rate = k === 'wav' ? new DataView(f.bytes.buffer, f.bytes.byteOffset).getUint32(24, true) : b.sampleRate; // Scratch wants the file's own rate
        A.sounds[base] = { data: btoa(s), format: k, rate, samples: Math.round(b.duration * rate) }; got('sound', base);
      } else if (k !== 'mtl') toast(`${f.name}: this file type is not supported`, true);
    } catch (e) { toast(`${f.name}: ${e.message}`, true); }
  }
  commit(null, 'assets'); emit('scene'); return made;
}
/** Numbered pictures of the same name are asked about once: they may be the frames of a video. */
async function series(list, got) {
  const sets = new Map(); for (const f of list) { const m = /^(.*?)[ _-]?\(?(\d+)\)?\.(png|jpe?g)$/i.exec(f.name); if (m) { if (!sets.has(m[1])) sets.set(m[1], []); sets.get(m[1]).push([+m[2], f]); } }
  for (const [n, l] of sets) if (l.length > 3) { const r = await dialog(`${l.length} numbered pictures`, h('p', {}, `Are "${n || 'they'}" the frames of a video?`), ['Cancel', 'No, separate pictures', 'Yes, a video']); if (r === 'No, separate pictures') continue; const mine = l.map(q => q[1]); list = list.filter(f => !mine.includes(f)); if (r === 'Yes, a video') { l.sort((a, b) => a[0] - b[0]); S.scene.assets.videos[n || 'Video'] = await videoFrom(l.map(q => q[1].bytes)); got('video', n || 'Video'); } }
  return list;
}
/** The sound of a video as a WAV that Scratch can play, or null. */
async function soundOf(bytes) {
  const cx = new OfflineAudioContext(1, 1, 22050); let b; try { b = await cx.decodeAudioData(bytes.slice().buffer); } catch { return null; } const n = Math.min(b.length, 22050 * 40), out = new Uint8Array(44 + n * 2), d = new DataView(out.buffer), ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)); let loud = 0;
  'RIFF'.split('').forEach((c, i) => { out[i] = c.charCodeAt(); }); d.setUint32(4, 36 + n * 2, true); 'WAVEfmt '.split('').forEach((c, i) => { out[8 + i] = c.charCodeAt(); }); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 22050, true); d.setUint32(28, 44100, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); 'data'.split('').forEach((c, i) => { out[36 + i] = c.charCodeAt(); }); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { let v = 0; for (const c of ch) v += c[i]; v /= ch.length; loud = Math.max(loud, Math.abs(v)); d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true); } if (loud < 0.002) return null;
  let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000)); return { data: btoa(s), format: 'wav', rate: 22050, samples: n };
}
/** How a video plays, with a look at it. */
async function videoDialog(n) {
  const v = S.scene.assets.videos[n], img = h('img', { alt: n, style: 'width:100%;border-radius:6px;display:block' }); let i = 0, stopAt = 0; const show = () => { img.src = `data:image/jpeg;base64,${v.frames[i++ % v.frames.length]}`; stopAt = setTimeout(show, 1000 / q.fps); }, q = { fps: v.fps || 10, sound: v.sound || '', skip: v.skip !== false }; show();
  const r = await dialog(n, h('div', {}, img, number('Frames a second', q.fps, x => { q.fps = x; }, { step: 1, min: 1, max: 30 }), choose('Sound', q.sound, [['', 'None'], ...Object.keys(S.scene.assets.sounds).map(k => [k, k])], x => { q.sound = x; }), check('Can be skipped', q.skip, x => { q.skip = x; }), note(`${v.frames.length} frames, ${v.w} x ${v.h}. playVideo("${n}") in a script, or an action of a trigger. The game waits until it ends; space or a click skips it.`)), ['Cancel', 'Save']); clearTimeout(stopAt);
  if (r === 'Save') { S.scene.assets.videos[n] = { ...v, ...q }; commit(null, 'assets'); emit('scene'); }
}
/** The name of a new script, and what to start from: nothing, or one of the samples. */
async function newScript(attach) {
  const has = S.scene.assets.scripts, free = n => { let k = n, i = 2; while (has[k + '.as'] != null) k = n + i++; return k; }, first = attach?.name ? attach.name.replace(/\W/g, '') : free('NewScript');
  let from = null, typed = false; const field = enter(h('input.field', { value: first, 'aria-label': 'Name of the script', spellcheck: false, oninput: () => { typed = true; } }), 'Create'), need = h('p.dim', { hidden: true }, 'It looks for an object with "Player" as its name or tag, and there is none in this level yet.');
  const pick = (s, b) => { from = s; for (const x of list.querySelectorAll('.sample')) x.setAttribute('aria-pressed', x === b); if (!typed) field.value = s ? free(s.name) : first; need.hidden = !s?.code.includes('"Player"') || S.scene.objects.some(o => o.name === 'Player' || o.tag === 'Player'); };
  const row = (s, label, about) => h('button.sample', { type: 'button', 'aria-pressed': !s, onclick: e => pick(s, e.currentTarget), ondblclick: e => e.currentTarget.closest('dialog').close('Create') }, h('b', {}, label), h('small', {}, about)), all = samplesFor(S.scene.type);
  const list = h('div.samples', {}, row(null, 'Empty', 'Only the beginning: it turns the object'), [...new Set(all.map(s => s.group))].map(g => [h('h4', {}, g), all.filter(s => s.group === g).map(s => row(s, s.label, s.about))]).flat(2));
  const p = dialog('New script', h('div', {}, field, h('p.dim', { style: 'margin:12px 0 6px' }, 'Start from'), list, need), ['Cancel', 'Create']); field.select(); if (await p !== 'Create') return;
  let n = field.value.trim(); if (!n) return; n = n.replace(/\.as$/, '') + '.as'; if (has[n] != null && from) toast(`${n} was already there: it stays as it is`, true);
  if (has[n] == null) has[n] = from?.code ?? EMPTY; if (attach && !attach.scripts.some(s => s.asset === n)) attach.scripts.push({ asset: n, props: {} });
  commit(null, 'assets'); emit('scene'); openScript(n);
}
function openScript(n) { if (!S.open.includes(n)) S.open.push(n); setTab(n); }
function closeScript(n) { S.open = S.open.filter(x => x !== n); if (S.tab === n) setTab('viewport'); else tabs(); }
async function deleteAsset(kind, n) {
  const { objects, rooms } = everywhere(), used = objects.filter(o => kind === 'prefabs' ? o.prefab === n : kind === 'meshes' ? o.mesh === n : kind === 'scripts' && (o.scripts || []).some(s => s.asset === n));
  if (used.length && await dialog(`Delete ${n}?`, h('p', {}, `It is used by ${used.length} object${used.length > 1 ? 's' : ''}. ${kind === 'prefabs' ? 'They stay, but one no longer changes the others.' : kind === 'meshes' ? 'They will become cubes.' : 'It will be removed from them.'}`), ['Cancel', 'Delete']) !== 'Delete') return;
  if (kind === 'materials') renameMaterial(n, null); if (kind === 'textures') textureRenamed(n, ''); for (const o of used) if (kind === 'prefabs') delete o.prefab; else if (kind === 'meshes') o.mesh = 'cube'; else o.scripts = o.scripts.filter(s => s.asset !== n);
  if (kind === 'textures') { for (const q of rooms) { if (q.wall === n) q.wall = NEW_ROOM.wall; for (const k of ['floorTexture', 'ceilingTexture']) if (q[k] === n) delete q[k]; } for (const o of objects) if (o.texture === n) delete o.texture; }
  if (kind === 'images') for (const o of objects) if (o.picture === n) o.picture = 'none';
  if (kind === 'scripts') S.scene.world.scripts = (S.scene.world.scripts || []).filter(s => s.asset !== n); if (['videos', 'images', 'sounds', 'textures'].includes(kind)) renamed(kind.slice(0, -1), n, '');
  delete S.scene.assets[kind][n]; S.open = S.open.filter(x => x !== n); if (S.tab === n) setTab('viewport'); commit(null, 'assets'); emit('scene');
}
async function renameAsset(kind, n) {
  let v = await ask('Rename', n.replace(/\.as$/, '')); if (!v) return; if (kind === 'scripts') v = v.replace(/\.as$/, '') + '.as'; const A = S.scene.assets[kind];
  if (v === n) return; if (v in A || PRIMITIVES[v] || v === 'empty' || PATTERNS[v] || ((sector() || kind === 'images') && (PICTURES[v] || v === 'button'))) return toast('That name is already used', true);
  if (kind === 'materials') renameMaterial(n, v); if (kind === 'textures') textureRenamed(n, v); const { objects, rooms } = everywhere(); A[v] = A[n]; delete A[n]; if (kind === 'textures') { for (const q of rooms) { if (q.wall === n) q.wall = v; for (const k of ['floorTexture', 'ceilingTexture']) if (q[k] === n) q[k] = v; } for (const o of objects) if (o.texture === n) o.texture = v; } if (kind === 'images') for (const o of objects) if (o.picture === n) o.picture = v; for (const o of objects) { if (kind === 'prefabs' && o.prefab === n) o.prefab = v; if (kind === 'meshes' && o.mesh === n) o.mesh = v; if (kind === 'scripts') (o.scripts || []).forEach(s => { if (s.asset === n) s.asset = v; }); }
  if (kind === 'scripts') for (const s of S.scene.world.scripts || []) if (s.asset === n) s.asset = v; if (['videos', 'images', 'sounds', 'textures'].includes(kind)) renamed(kind.slice(0, -1), n, v); if (kind === 'sounds') for (const q of Object.keys(S.scene.assets.videos)) if (S.scene.assets.videos[q].sound === n) S.scene.assets.videos[q] = { ...S.scene.assets.videos[q], sound: v };
  S.open = S.open.map(x => x === n ? v : x); if (S.tab === n) setTab(v); commit(null, 'assets'); emit('scene');
}

// ---------------------------------------------------------------- drag and drop
const bytesOf = list => Promise.all(list.map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
/** Files from outside: a project is opened, the rest is imported, and put where it was dropped if that makes sense. */
async function takeFiles(list, put) {
  const p = list.find(f => /\.atera$/i.test(f.name)); if (p) { const t = await p.text(); if (await leave()) load(t); return; }
  if (!ed) return toast('Open or create a project first', true); const made = await importList(await bytesOf(list)); if (put) made.forEach(put);
}
/** A flat picture that always faces the camera, in Polygon projects. */
function addSprite(picture, at, up) {
  const [x, y, z] = at || ed.view.dropPoint(), P = PICTURES[picture], own = S.scene.assets.images[picture], [w, t] = P ? P.size : [own.w / own.h * 1.5, 1.5], s = +w.toFixed(2);
  const o = { id: newId(), name: uniqueName(P?.label || picture[0].toUpperCase() + picture.slice(1)), tag: '', mesh: 'sprite', picture, x, y: +(y + t / 2).toFixed(3), z, rx: 0, ry: 0, rz: 0, sx: s, sy: t, sz: s, color: '#c8ccd2', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [] };
  if (up) o.parent = up; S.scene.objects.push(o); S.sel = o.id; commit(); emit('select');
}
const spriteItems = () => [...Object.entries(PICTURES).map(([k, p]) => [k, tr(p.label, true)]), ...Object.keys(S.scene.assets.images).map(k => [k, k])];
land(document.body, d => d.k === 'files' ? { say: ed ? 'Import' : 'Open the project', run: list => takeFiles(list) } : null);
const attachScript = (list, n) => { for (const o of list) if (!o.scripts?.some(s => s.asset === n)) (o.scripts ||= []).push({ asset: n, props: {} }); commit(); emit('select'); };
const paintable = o => o && !o.zone && !o.light && o.mesh !== 'empty' && o.mesh !== 'sprite', onRoom = (q, n) => { q.wall = n; S.sel = q.id; commit(); emit('select'); };
const paintObject = (o, n) => { delete o.material; o.texture = n; S.sel = o.id; commit(); emit('select'); };
/** Scripts, sounds and textures given to one object; null for the rest. */
const onObject = (o, d) => d.k === 'sound' ? o.zone ? null : { say: `${d.n} is heard from ${o.name}`, run: () => { o.sound = { ...NEW_SOUND, ...o.sound, name: d.n }; S.sel = o.id; commit(); emit('select'); } } : d.k === 'script' ? { say: `${d.n} on ${o.name}`, run: () => { S.sel = o.id; attachScript([o], d.n); } } : d.k === 'texture' && !sector() ? paintable(o) ? { say: `${d.label || d.n} on ${o.name}`, run: () => paintObject(o, d.n) } : { no: `${o.name} has no surface` } : d.k === 'material' ? paintable(o) ? { say: `${d.n} on ${o.name}`, run: () => { S.sel = o.id; S.more = []; putMaterial([o], d.n); } } : { no: `${o.name} has no surface` } : null;
function onStage(d, e) {
  if (player) return null; const hit = ed.view.hit(e), o = hit?.id && S.scene.objects.find(q => q.id === hit.id), at = hit?.point, q = hit?.room, clear = () => ed.view.aim(null), aim = r => { ed.view.aim(r.run ? hit : null, r.on); return { ...r, clear }; };
  if (d.k === 'script' || d.k === 'sound') return aim(o && !(o.zone && d.k === 'sound') ? { ...onObject(o, d), on: o.id } : { no: `Drop the ${d.k} on an object` });
  if (d.k === 'texture') return aim(sector() ? q ? { say: `${d.label} on the walls of ${q.name}`, on: q.id, run: () => onRoom(q, d.n) } : { no: 'Drop the texture on a room' } : o ? { ...onObject(o, d), on: o.id } : { no: 'Drop the texture on an object' });
  if (d.k === 'material') return aim(o ? { ...onObject(o, d), on: o.id } : { no: 'Drop the material on an object' });
  if (d.k === 'files') return aim({ say: 'Import and put here', on: o?.id, run: list => takeFiles(list, m => { const now = o && S.scene.objects.find(x => x.id === o.id), t = m.k === 'mesh' ? { run: () => add(m.n, at) } : m.k === 'picture' ? { run: () => (sector() ? addThing : addSprite)(m.n, at) } : m.k === 'texture' && sector() ? q && { run: () => onRoom(S.scene.map.rooms.find(x => x.id === q.id), m.n) } : now && onObject(now, m); t?.run?.(); }) });
  const make = { particles: addParticles, shape: add, mesh: add, prefab: addPrefab, picture: sector() ? addThing : addSprite, picture2: sector() ? null : addSprite }[d.k]; if (make) return aim({ say: `Add ${d.label || d.n} here`, run: () => make(d.n, at) });
  return { no: { video: 'A video goes in an action, on a screen of the UI page, or in World Settings', picture2: 'A picture goes on a screen of the UI page, or on the sky in Level Settings' }[d.k] || 'Nothing to do here' };
}
/** The panel on the right: its fields take what they can use, the rest of it stands for what is selected. */
function onDetails(d) {
  const list = chosen(), q = sector() && selectedRoom(), name = list.length > 1 ? `${list.length} objects` : list[0]?.name;
  if (d.k === 'script') return list.length ? { say: `${d.n} on ${name}`, run: () => attachScript(list, d.n) } : S.world && !q ? { say: `${d.n} runs in every level`, run: () => attachScript([S.scene.world], d.n) } : { no: 'Select an object first, or open World Settings' };
  if (d.k === 'sound') return list.length === 1 && !q ? onObject(list[0], d) : null;
  if (d.k === 'material') { const l = list.filter(paintable); return l.length ? { say: `${d.n} on ${name}`, run: () => putMaterial(l, d.n) } : { no: 'Select an object first' }; }
  if (d.k !== 'texture') return null; if (q) return { say: `${d.label} on the walls`, run: () => onRoom(q, d.n) }; const ok = sector() ? [] : list.filter(paintable); return ok.length ? { say: `${d.label} on ${name}`, run: () => { for (const o of ok) { delete o.material; o.texture = d.n; } commit(); emit('select'); } } : null;
}
const known = d => S.scene.objects.filter(o => d.ids.includes(o.id)), make3 = d => !sector() && { particles: addParticles, shape: add, mesh: add, prefab: addPrefab, picture: addSprite, picture2: addSprite }[d.k];
function onRow(o, d, e) {
  if (make3(d)) return o.zone || o.light ? null : { say: `Add ${d.label} to ${o.name}`, run: () => { unfolded.add(o.id); make3(d)(d.n, [o.x, o.y + (o.mesh === 'empty' || d.k === 'particles' ? 0 : o.sy / 2), o.z], o.id); } };
  if (d.k !== 'objects') return onObject(o, d); const all = S.scene.objects, list = topmost(all, known(d)); if (list.some(q => q.id === o.id || below(all, q.id).some(x => x.id === o.id))) return { quiet: true };
  const r = e.currentRow.getBoundingClientRect(), y = (e.clientY - r.top) / r.height, side = filter ? null : y < (sector() ? 0.5 : 0.25) ? 'before' : y > (sector() ? 0.5 : 0.75) ? 'after' : null;
  if (side) return { say: 'Move here', side, run: () => { S.scene.objects = all.filter(q => !list.includes(q)); S.scene.objects.splice(S.scene.objects.indexOf(o) + (side === 'after' ? 1 : 0), 0, ...list); if (!sector()) for (const q of list) if (goesWith(q)) { if (goesWith(q) !== o.parent && q.camera.target !== goesWith(o)) letGo(q, ed.view); } else if (o.parent) q.parent = o.parent; else delete q.parent; commit(); emit('select'); } };
  if (sector()) return null; if (o.zone) return { say: `${d.label} in the zone ${o.name}`, run: () => { for (const q of list) if (!q.zone) q.area = o.name; commit(); details(); } };
  return { say: `Attach ${d.label} to ${o.name}`, run: () => attachTo(list, o.id) };
}
const onOutliner = d => d.k === 'objects' && !sector() ? { say: known(d).some(o => o.parent || goesWith(o)) ? 'Detach' : 'Leave here', run: () => attachTo(known(d), null) } : make3(d) ? { say: `Add ${d.label}`, run: () => make3(d)(d.n) } : null;
const onContent = d => d.k === 'objects' ? d.ids.length > 1 ? { no: 'Group them first, to make one prefab' } : { say: `Make a prefab of ${d.label}`, run: () => { select(d.ids[0]); if (selected().prefab) return toast('It is already a copy of a prefab', true); makePrefab(); } } : null;
/** On the code: the words that use it. */
function onCode(d, e) {
  const q = JSON.stringify(d.n), t = { sound: () => `play(${q})`, video: () => `playVideo(${q})`, screen: () => `showScreen(${q})`, picture: () => `self.picture = ${q}`, objects: () => d.ids.length === 1 ? /^[A-Za-z_]\w*$/.test(d.n) ? '$' + d.n : '$' + q : null }[d.k]?.(); if (!t) return null;
  const x = e.clientX, y = e.clientY; return { say: `Write ${t}`, run: () => { const v = ed.code.view, at = v.posAtCoords({ x, y }) ?? v.state.doc.length; v.dispatch({ changes: { from: at, insert: t }, selection: { anchor: at + t.length } }); v.focus(); } };
}

// ---------------------------------------------------------------- panels

let live = [];
const zones = () => S.scene.objects.filter(o => o.zone);
function details() {
  if (!ed) return; if (dragging.on) { dragging.after = details; return; } live = []; const o = selected(); if (S.world && !o && !(sector() && selectedRoom())) return worldSettings(); if (sector()) { const q = selectedRoom(); return q ? roomDetails(q) : o ? thingDetails(o) : mapSettings(); } if (!o) return levelSettings();
  const all = chosen(), others = all.slice(1), put = (k, v, key = k) => { for (const q of all) q[k] = v; commit(o.id + key); };
  const move = (k, v) => { const was = o[k]; o[k] = v; for (const q of chosenRoots()) if (q !== o) q[k] = +(k[0] === 's' ? q[k] * (was ? v / was : 1) : q[k] + v - was).toFixed(4); commit(o.id + k); };
  const n3 = (label, ks, step, min) => field(label, h('div.v3', {}, ks.map((k, i) => { const f = num(o[k], v => move(k, v), { step, axis: 'xyz'[i], label: label + ' ' + 'XYZ'[i], min }); live.push([f, k]); return f; })));
  const meshes = [...Object.entries(PRIMITIVES).map(([k, p]) => [k, tr(p.label, true)]), ['empty', 'None (empty)'], ...Object.keys(S.scene.assets.meshes).map(k => [k, k])];
  const imported = S.scene.assets.meshes[o.mesh]?.faces.some(f => f.color);
  const flat = o.mesh === 'sprite', high = flat && num(o.sy, v => move('sy', v), { step: 0.25, min: 0.05, label: 'Height' }); if (flat) live.push([high, 'sy']);
  const big = o.particles && num(o.sy, v => { for (const k of ['sx', 'sz', 'sy']) move(k, v); }, { step: 0.25, min: 0.05, label: 'Scale' }); if (big) live.push([big, 'sy']);
  const cam = o.camera, still = !cam || cam.view === 'fixed';
  ed.details.replaceChildren(...[
    h('div.dhead', {}, icon(o.camera ? (o.camera.view === 'scene' ? 'film' : 'camera') : o.zone ? 'zone' : o.light ? (o.light.type === 'spot' ? 'spot' : 'bulb') : o.particles ? 'particles' : o.mesh === 'empty' ? 'empty' : 'cube'), h('input', { value: o.name, 'aria-label': 'Name', onchange: e => { const v = e.target.value.trim(); if (!v) return void (e.target.value = o.name); const was = o.name; o.name = v === was ? v : uniqueName(v); if (o.zone) for (const x of S.scene.objects) if (x.area === was) x.area = o.name; commit(); } })),
    !still ? null : sec('Transform', n3('Location', ['x', 'y', 'z'], 0.25), ...(flat ? [field('Height', high)] : [n3('Rotation', ['rx', 'ry', 'rz'], 5), cam ? null : o.particles ? field('Scale', big) : n3('Scale', ['sx', 'sy', 'sz'], 0.25, 0)]), o.zone ? null : choose('Attached to', o.parent && S.scene.objects.some(q => q.id === o.parent) ? o.parent : '', [['', 'Nothing'], ...(() => { const no = new Set(all.flatMap(q => [q, ...below(S.scene.objects, q.id)])); return S.scene.objects.filter(q => !no.has(q) && !q.zone).map(q => [q.id, q.name]); })()], v => attachTo(all, v || null)), others.length ? h('div.note', {}, `${others.length + 1} objects are selected: what you change here changes in all of them.`) : null),
    prefabNote(o),
    !o.clips?.length && !S.scene.objects.some(q => q.parent === o.id) && !animated(o)?.clips ? null : isGroup(o) && !o.clips?.length && !o.scripts?.length ? null : sec('Animations', h('div.note', {}, (animated(o)?.clips || []).map(c => c.name).join(', ') || 'None yet. The parts attached to this object can move from pose to pose.'), h('div.note', {}, h('button.btn', { onclick: () => { const a = animated(o) || o; if (a.clips?.length) openAsset('clip', a.id); else openBottom('anim'); } }, icon('person', 14), 'Edit animations'))),
    o.zone ? sec('Zone', ...zoneFields(o.name, o.zone, S.scene.settings.camera?.far ?? DEFAULT_SETTINGS.camera.far, () => ed.view.editArea(o.id), () => ({ x: o.x, y: o.y, z: o.z, sx: o.sx + 20, sy: null, sz: o.sz + 20 })), h('div.note', {}, 'It has the objects whose centre is in the box. The player, and any object with a script that moves the camera, is never put away.')) : null,
    ...(cam ? cameraSection(o, ed.view) : []),
    ...(o.particles ? particleSection(o, all, put) : []),
    o.light ? lightSection(o) : null,
    flat ? sec('Sprite', choose('Picture', o.picture, spriteItems(), v => put('picture', v)), check('Glow (no shading)', !!o.glow, v => put('glow', v)), check('Round shadow', o.castShadow !== false, v => put('castShadow', v)), check('Visible', o.visible !== false, v => put('visible', v)), n3('Body', ['sx', 'sz'], 0.1, 0.05),
      note('A flat picture that always faces the camera. It costs as much as one stamp. The body is how wide and deep it is for collisions. In a script: self.picture = "name"')) : null,
    flat || o.light || o.zone || o.particles || cam ? null : sec('Mesh', choose('Mesh', o.mesh, meshes, v => put('mesh', v)),
      ...(o.mesh === 'empty' ? [] : materialRow(o, all)), ...(o.mesh === 'empty' || materialOf(o) ? [] : textureFields('Texture', o.texture, o.color || '#c8c8c8', v => { for (const q of all) if (v) q.texture = v; else delete q.texture; commit(); }, true)), o.texture && !materialOf(o) && !S.scene.assets.textures[o.texture]?.colors ? field('Texture scale', num(o.textureSize ?? 1, v => put('textureSize', v), { step: 0.25, min: 0.1, label: 'Texture scale' })) : null,
      imported && !o.texture && !materialOf(o) ? check('Single color', !!o.overrideColor, v => put('overrideColor', v)) : null,
      materialOf(o) || S.scene.assets.textures[o.texture] ? null : !imported || o.overrideColor || o.texture ? pickColor('Color', o.color, v => put('color', v)) : null,
      ...(materialOf(o) ? [] : [check('Glow (no shading)', !!o.glow, v => put('glow', v)), check('Double-sided', !!o.doubleSided, v => put('doubleSided', v))]), !realTime(o) || o.mobility === 'movable' ? check(realTime(o) ? 'Round shadow' : 'Casts shadows', o.castShadow !== false, v => put('castShadow', v)) : null, check('Visible', o.visible !== false, v => put('visible', v))),
    flat || o.light || o.zone || o.particles || cam ? null : sec('Lighting', check('Bake light', !realTime(o), v => { put('bake', v); details(); }, o.mobility === 'movable'), h('div.note', {}, o.mobility === 'movable' ? 'Movable objects are always lit in real time.' : realTime(o) ? 'Lit in real time by where it is and by the lamps near it. It costs more, and casts no baked shadow.' : 'Light and shadows are computed at export and cost nothing in the game. Turn it off to light this object in real time.')),
    o.zone || cam ? null : o.light ? null : sec('Gameplay', choose('Mobility', o.mobility, [['static', 'Static (fastest)'], ['movable', 'Movable']], v => { put('mobility', v); details(); }), o.particles ? null : check('Solid', !!o.solid, v => put('solid', v)),
      field('Tag', h('input', { value: o.tag || '', placeholder: 'e.g. Coin', 'aria-label': 'Tag', onchange: e => put('tag', e.target.value.trim()) })),
      ...(!spawned(o.name) ? [] : [field('Copies', num(o.copies ?? COPIES, v => put('copies', Math.round(v)), { step: 1, min: 1, max: MOST, label: 'Copies' })), check('There at the start', !!o.atStart, v => put('atStart', v)),
        h('div.note', {}, 'A script makes this object with spawn(). Copies: how many can be in the game together. Each one makes the project bigger, but costs almost nothing while it is not in the game.')]),
      zones().length ? choose('Zone', o.area ?? '', [['', `Automatic (${automatic(o)})`], ['always', 'Always loaded'], ...zones().map(z => [z.name, z.name])], v => { for (const q of all) if (v) q.area = v; else delete q.area; commit(); }) : null,
      choose('Draw order', String(o.layer ?? 1), [['0', 'Background (floors)'], ['1', 'Normal'], ['2', 'Foreground']], v => put('layer', +v))),
    ...(o.zone ? [] : [...(flat || o.light || o.mesh === 'empty' ? [] : [colors(o)]), still ? movement(o, ed.view) : null, ...(still && !o.light && !o.particles && !cam && o.mesh !== 'empty' ? [physics(o)] : []), ...(flat || o.clips?.length || o.machine ? [machine(o, () => setTab('#states'))] : []), ...(cam ? [] : [sound(o), trigger(o)]), varSection(o, all), scriptSection(o)])].filter(Boolean));
}
/** The field for a value: a number, a text, yes or no, a color. */
const valueField = (name, type, v, set, step = 1) => type === 'number' ? num(v, set, { step, label: name }) : type === 'boolean' || type === 'yes' ? h('input', { type: 'checkbox', checked: !!v, 'aria-label': name, onchange: e => set(e.target.checked) }) : type === 'color' ? colorInput(name, v, set) : h('input', { value: v, 'aria-label': name, onchange: e => set(e.target.value) });
/** Properties that this object has of its own: any script can use them. */
function varSection(o, all) {
  const same = (q, v) => q.vars?.find(x => x.name === v.name && x.type === v.type), set = (v, x) => { for (const q of all) { const w = same(q, v); if (w) w.value = x; } commit(o.id + 'var' + v.name); };
  return sec('Properties', ...(o.vars || []).map(v => field(v.name, h('div.row', {}, valueField(v.name, v.type, v.value, x => set(v, x)), h('span.grow'), h('button.mini', { title: 'Remove this property', 'aria-label': 'Remove ' + v.name, onclick: () => { for (const q of all) if (q.vars) { q.vars = q.vars.filter(x => x.name !== v.name); if (!q.vars.length) delete q.vars; } commit(); details(); } }, icon('x', 13))))),
    note(o.vars?.length ? `In its scripts: self.${o.vars[0].name}. In the others: ${/^[A-Za-z_]\w*$/.test(o.name) ? '$' + o.name : `$"${o.name}"`}.${o.vars[0].name}, or other.${o.vars[0].name} when they touch.` : 'Values of this object that every script can read and change: its health, its price, the color of its team…'), note(button('Add property', () => addVar(o, all), 'plus')));
}
async function addVar(o, all) {
  const q = { name: '', type: 'number' }, i = enter(h('input.field', { placeholder: 'hp', 'aria-label': 'Name of the property', oninput: () => { q.name = i.value.trim(); } }), 'Add');
  const p = dialog('New property', h('div', {}, i, h('div', { style: 'height:8px' }), choose('Type', q.type, Object.entries(VAR_TYPES).map(([k, t]) => [k, t[0]]), v => { q.type = v; })), ['Cancel', 'Add']); i.focus(); if (await p !== 'Add' || !q.name) return;
  const used = s => (scriptProps(S.scene.assets.scripts[s.asset] ?? '') || []).some(x => x.name === q.name), engine = new Set(['x', 'y', 'z', 'lx', 'ly', 'lz', 'lrx', 'lry', 'lrz', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz', 'yaw', 'pitch', 'roll', 'scale', 'moving', 'coloring', 'picture', 'length', 'pressed', 'on', ...API[1][1].map(a => a[0].split('.')[0].split('(')[0])]);
  const no = !/^[A-Za-z_]\w*$/.test(q.name) ? 'A name has letters, numbers and _, and does not begin with a number' : KEYWORDS.includes(q.name) || engine.has(q.name) ? `"${q.name}" already means something in AteraScript` : all.some(x => x.vars?.some(v => v.name === q.name)) ? 'That name is already used' : all.some(x => (x.scripts || []).some(used)) ? `One of its scripts already has "${q.name}": change it there, under Scripts` : null; if (no) return toast(no, true);
  for (const x of all) (x.vars ||= []).push({ name: q.name, type: q.type, value: VAR_TYPES[q.type][1] }); commit(); details();
}
function materialRow(o, all) {
  const M = S.scene.assets.materials, has = materialOf(o), solid = all.filter(paintable);
  return [field('Material', h('div.row', {}, has ? h('img.tex', { src: materialUrl(has), alt: '' }) : null, pick('Material', has ? o.material : '', [['', 'None (its own look)'], ...Object.keys(M).map(k => [k, k]), ['+', 'New, from this object…']], async v => { if (v !== '+') { putMaterial(solid, v); return details(); } const n = (await ask('New material', freeName(M, o.name)))?.trim(); if (!n || n in M) { if (n) toast('That name is already used', true); return details(); } M[n] = lookOf(o); putMaterial(solid, n); emit('assets'); }), has ? h('button.mini', { title: 'Open in Assets', 'aria-label': 'Open this material in Assets', onclick: () => openAsset('material', o.material) }, icon('pencil', 14)) : null)), has ? note('Its color, texture and finish are those of the material: change them in Assets, for all the objects that have it.') : null];
}
/** The Assets page, on this one. */
function openAsset(kind, n) { assetTarget(kind, n); setTab('#assets'); }
const assetTools = () => ({
  view: ed.view, addCharacter: () => addCharacter(), show: () => setTab('#assets'), toScene: () => setTab('viewport'), stage: placeView, importFiles, newHue: () => newHue(), rename: renameAsset, remove: deleteAsset, solid: paintable,
  addPicture: n => { (sector() ? addThing : addSprite)(n); setTab('viewport'); }, canPaint: () => sector() ? !!selectedRoom() : chosen().some(paintable),
  paint: n => { if (sector()) return onRoom(selectedRoom(), n); for (const o of chosen().filter(paintable)) { delete o.material; o.texture = n; } commit(); emit('select'); }
});
/** The 3D view goes in a page and comes back: there is only one. */
function placeView(el) { const v = ed.view.host; if (!el) ed.view.solo?.(null); if (el) { if (ed.bottomTab === 'anim') { ed.bottomTab = 'content'; bottom(); } el.append(v); } else if (v.parentElement !== ed.viewBox) { ed.viewBox.prepend(v); if (ed.bottomTab !== 'anim') closeAnimator(); } ed.view.resize?.(); }
const scriptSection = o => sec('Scripts', (o.scripts || []).map((s, i) => {
      const src = S.scene.assets.scripts[s.asset], ps = src != null ? scriptProps(src) : [];
      return h('div.scr', {}, h('header', {}, icon('code', 14), h('button.nm', { title: 'Edit', onclick: () => openScript(s.asset) }, s.asset), h('button.mini', { title: 'Remove from object', 'aria-label': 'Remove ' + s.asset, onclick: () => { o.scripts.splice(i, 1); commit(); } }, icon('x', 13))),
        ps === null ? h('div.note', {}, 'Fix the script to see its props.') : ps.map(p => {
          const v = s.props?.[p.name] ?? p.value, set = x => { (s.props ||= {})[p.name] = x; commit(o.id + s.asset + p.name); };
          return p.type === 'number' ? field(p.name, num(v, set, { step: Math.abs(p.value) >= 20 ? 5 : Math.abs(p.value) >= 2 ? 0.5 : 0.1, label: p.name })) : p.type === 'boolean' ? check(p.name, v, set) : p.type === 'color' ? pickColor(p.name, v, set) : field(p.name, h('input', { value: v, 'aria-label': p.name, onchange: e => set(e.target.value) }));
        }));
    }), h('div.note', {}, h('button.btn', { onclick: e => menu(e.clientX, e.clientY, [...Object.keys(S.scene.assets.scripts).filter(k => !o.scripts?.some(s => s.asset === k)).map(k => ({ label: k, icon: 'code', run: () => { (o.scripts ||= []).push({ asset: k, props: {} }); commit(); } })), '-', { label: 'New script…', icon: 'plus', run: () => newScript(o) }]) }, icon('plus', 14), 'Add script')));
function lightSection(o) {
  const l = o.light = { ...DEFAULT_LIGHT, ...o.light }, put = (k, v) => { l[k] = v; commit(o.id + 'light' + k); }, n = (k, label, opt) => field(label, num(l[k], v => put(k, v), { label, ...opt }));
  return sec('Light', choose('Mobility', o.mobility, [['static', 'Static (baked, free)'], ['movable', 'Movable (real time)']], v => { o.mobility = v; commit(); details(); }), choose('Type', l.type, [['point', 'Point (all around)'], ['spot', 'Spotlight (cone)']], v => { put('type', v); details(); }), pickColor('Light color', l.color, v => put('color', v)), n('intensity', 'Intensity', { step: 0.1, min: 0, max: 10 }), n('range', 'Range', { step: 0.5, min: 0.5, max: 200 }), l.type === 'spot' ? n('angle', 'Cone angle', { step: 5, min: 5, max: 170 }) : null,
    check('Shadows', l.shadows, v => put('shadows', v)), check('On', o.visible !== false, v => { o.visible = v; commit(); }), h('div.note', {}, o.mobility === 'movable' ? 'Can move, blink and change color in scripts: self.pos, self.intensity, self.color, self.visible. Costs some frame time where it shines. Walls stop it on static objects, not on movable ones.' : 'Baked into static objects, so it costs nothing in Scratch. It becomes movable by itself if a script moves or changes it. Movable objects get brighter or darker as they pass, but do not take the light\'s color.'));
}
/** Controls for phones and tablets, the same in all the levels. */
function touchSection() {
  const t = { ...TOUCH, ...S.scene.touch }, put = (k, v) => { S.scene.touch = { ...t, [k]: v }; commit('touch' + k); details(); }, but = (i, k, v) => put('buttons', t.buttons.map((b, j) => j === i ? { ...b, [k]: v } : b)), text = (v, label, f) => h('input', { value: v || '', 'aria-label': label, placeholder: label, style: 'min-width:0', onchange: e => f(e.target.value.trim()) });
  return sec('Phone and tablet', check('Controls on the screen', t.on, v => put('on', v)), ...(!t.on ? [] : [check('Shown from the start', t.shown, v => put('shown', v)), check('Pad keeps its direction', t.hold, v => put('hold', v)), h('div.note', {}, 'Scratch only follows one finger. With this on, walking goes on when the finger moves to a button; touch the middle of the pad to stop.'),
    ...t.buttons.map((b, i) => field('Button ' + (i + 1), h('div.row', {}, text(b.key, 'Keyboard key', v => but(i, 'key', v)), text(b.label, 'Label', v => but(i, 'label', v)), h('button.btn', { 'aria-label': 'Remove button', onclick: () => put('buttons', t.buttons.filter((_, j) => j !== i)) }, icon('x', 13))))),
    t.buttons.length < 4 ? h('div.note', {}, h('button.btn', { onclick: () => put('buttons', [...t.buttons, { key: 'e', label: 'E' }]) }, icon('plus', 13), 'Add button')) : null, h('div.note', {}, 'The pad counts as WASD and as the arrows. The small icon at the bottom of the game shows and hides the controls.')]));
}
const levelNote = () => note(`Only for ${levels()[levelAt()].name}. What counts for the whole game is in World Settings.`);
const screenNames = () => (S.scene.screens || []).map(s => [s.name, s.name]);
/** The loading screen before this level, when it is not the one of the game. */
function levelLoading() {
  const l = S.scene.settings.loading, w = S.scene.world.loading?.screen; return sec('Loading screen', choose('Before this level', l?.screen || '', [['', w ? `As in the world (${w})` : 'As in the world (none)'], ['-', 'None'], ...screenNames()], v => { if (v) S.scene.settings.loading = { seconds: 1, ...l, screen: v }; else delete S.scene.settings.loading; commit(); details(); }), l?.screen && l.screen !== '-' ? number('At least … seconds', l.seconds ?? 1, v => { l.seconds = v; commit('levelload'); }, { min: 0 }) : null);
}
/** What counts for all the levels. */
function worldSettings() {
  const w = S.scene.world, D = (sector() ? SECTOR_SETTINGS : DEFAULT_SETTINGS).render, r = w.render = { ...D, ...w.render }, l = w.loading = { screen: '', seconds: 1, ...w.loading }, n = (k, label, o) => number(label, r[k], v => { r[k] = v; commit('render' + k); }, o), b = (k, label) => check(label, r[k], v => { r[k] = v; commit(); }), films = Object.keys(S.scene.assets.videos).map(k => [k, k]);
  ed.details.replaceChildren(h('div.dhead', {}, icon('world'), h('b', {}, 'World Settings')), note('For the whole game, in every level.'),
    sec('Beginning', choose('First video', w.intro || '', [['', films.length ? 'None' : 'None (import a video first)'], ...films], v => { w.intro = v; commit(); })),
    sec('Loading screen', choose('Screen', l.screen || '', [['', 'None'], ...screenNames()], v => { l.screen = v; commit(); details(); }), l.screen ? number('At least … seconds', l.seconds, v => { l.seconds = v; commit('load'); }, { min: 0 }) : null, note(button('Edit the screens', () => setTab('#ui'), 'ui'), h('p', {}, 'Shown when the game begins and before each level, while the level is being loaded. A level can have its own in Level Settings.'))),
    sec('Scripts of the world', ...[...scriptSection(w.scripts ? w : (w.scripts = [], w)).children].slice(1), note('They run in every level: for the score, the music, the rules.')),
    touchSection(),
    sec('Rendering', ...(sector() ? [n('column', 'Wall column', { step: 1, min: 2, max: 12 }), note('Walls are drawn in vertical stripes this wide, in pixels. Wider is faster.'), b('adapt', 'Keep 30 FPS'), note('When a computer is too slow, the stripes get wider and far textures simpler, and go back when there is time. With particles, it also times the computer at the start: a slow one gets fewer of them.')]
      : [n('lod', 'LOD distance', { step: 0.25, min: 0, max: 10 }), b('stamps', 'Stamp far objects'), b('round', 'Round shadows'), b('adapt', 'Keep 30 FPS'), note('When a computer is too slow, the game switches to simpler objects and pictures sooner, and goes back when there is time. With particles, it also times the computer at the start, and draws fewer of them if the scene leaves no time.'), note('Far static objects become a single picture, chosen from 48 directions. This is worked out when you press Play or export.'), note('Objects that look small use simpler meshes, made automatically. Higher keeps detail for longer; 0 turns it off.'), n('maxFace', 'Split faces over', { step: 1, min: 1, max: 100 }), note('Big faces are cut into pieces of this size so they sort correctly. Smaller is more accurate and slower.')])));
}
/** What plays in the background of this level. */
function levelMusic() {
  const st = S.scene.settings, m = st.music, all = Object.keys(S.scene.assets.sounds);
  return sec('Music', choose('Plays', m?.name || '', [['', all.length ? 'What was playing goes on' : 'No sounds yet'], ...all.map(n => [n, n])], v => { if (v) st.music = { volume: 60, ...m, name: v }; else delete st.music; commit(); details(); }), m?.name ? number('Volume', m.volume ?? 100, v => { st.music.volume = v; commit('music'); }, { step: 5, min: 0, max: 100 }) : null, note(button('Make some music', () => openAsset('sound', S.scene.assets.sounds[m?.name] ? m.name : null), 'music')));
}
function levelSettings() {
  const st = S.scene.settings; for (const k in DEFAULT_SETTINGS) if (k !== 'render') st[k] = { ...DEFAULT_SETTINGS[k], ...st[k] };
  const n = (g, k, label, o = {}) => field(label, num(st[g][k], v => { st[g][k] = v; commit(g + k); }, { step: 0.5, label, ...o })); const c = (g, k, label) => pickColor(label, st[g][k], v => { st[g][k] = v; commit(g + k); }); const b = (g, k, label) => check(label, st[g][k], v => { st[g][k] = v; commit(); });
  ed.details.replaceChildren(h('div.dhead', {}, icon('gear'), h('b', {}, 'Level Settings')), levelNote(),
    skySection(), sec('Fog', b('fog', 'enabled', 'Fog'), n('fog', 'start', 'Fog start', { step: 0.05, min: 0, max: 0.95 }), note('It has the color of the horizon, and follows the sky when it changes.')),
    sec('Sun', n('sun', 'yaw', 'Direction', { step: 5 }), n('sun', 'pitch', 'Height', { step: 5, min: -90, max: 90 }), c('sun', 'color', 'Light color'), n('sun', 'ambient', 'Ambient', { step: 0.05, min: 0, max: 1 })),
    sec('Baked light', b('bake', 'occlusion', 'Skip hidden objects'), note('Static objects behind walls are not drawn.'), b('bake', 'shadows', 'Shadows'), n('bake', 'indoor', 'Light in closed rooms', { step: 0.05, min: 0, max: 1 }), n('bake', 'faces', 'Detail (extra faces)', { step: 50, min: 0, max: 3000 }), h('div.note', {}, 'Faces of static objects are split where light changes, up to this many times. More detail costs frame time.'), n('bake', 'moving', 'Moving light detail', { step: 0.5, min: 1, max: 50 }), h('div.note', {}, 'Near a movable light, faces are cut into pieces of this size. Smaller is smoother and slower.')),
    startsWith(S.scene.objects) ? sec('Start camera', n('camera', 'fov', 'Field of view', { step: 5, min: 30, max: 120 }), n('camera', 'far', 'Draw distance', { step: 5, min: 10, max: 400 }), cameraLink()) : sec('Start camera', field('Location', h('div.v3', {}, ['x', 'y', 'z'].map(k => num(st.camera[k], v => { st.camera[k] = v; commit('cam' + k); }, { step: 0.5, axis: k, label: 'Camera ' + k })))), n('camera', 'yaw', 'Yaw', { step: 5 }), n('camera', 'pitch', 'Pitch', { step: 5, min: -90, max: 90 }), n('camera', 'fov', 'Field of view', { step: 5, min: 30, max: 120 }), n('camera', 'far', 'Draw distance', { step: 5, min: 5, max: 500 }),
      h('div.note', {}, h('button.btn', { onclick: () => { Object.assign(st.camera, ed.view.view()); commit(); } }, icon('camera', 14), 'Set from this view'))),
    levelMusic(), levelLoading());
}
const prefabNote = o => { const by = new Map(S.scene.objects.map(q => [q.id, q])); let r = o; while (r && !r.prefab && r.part) r = by.get(r.parent); if (!r?.prefab) return null; return sec('Prefab', h('div.note', {}, r === o ? `A copy of "${r.prefab}". Place, size and name are its own; anything else changes in all the copies, in every level.` : `Part of a copy of "${r.prefab}": a change here changes all the copies.`), h('div.note', {}, h('button.btn', { onclick: () => unlink(r) }, 'Unlink this copy'))); };
const spawned = name => S.scene.objects.some(o => (o.scripts || []).some(s => usesOf(String(S.scene.assets.scripts[s.asset] ?? '')).names.includes(name)));
let filter = '';
const unfolded = new Set(); let anchor = null;
function outliner() {
  if (!ed) return; const f = filter.toLowerCase();
  const rooms = !sector() ? [] : S.scene.map.rooms.filter(r => !f || r.name.toLowerCase().includes(f)).map(r => land(h('div.item' + (r.id === S.sel ? '.on' : ''), { role: 'option', tabIndex: -1, 'aria-selected': r.id === S.sel, onclick: () => { ed.view.wall = -1; select(r.id); }, ondblclick: () => { select(r.id); ed.view.focus(); }, oncontextmenu: e => { select(r.id); objectMenu(e); }, ...lift('room', r.name, { id: r.id }) }, h('span.gap'), h('img.sw', { src: texUrl(r.wall || NEW_ROOM.wall, r.wallColor || NEW_ROOM.wallColor), alt: '' }), h('span.nm', {}, raw(r.name)), h('span.ty', {}, S.scene.map.portals.some(p => p.room === r.id) ? 'portal' : 'room')), d => d.k === 'texture' ? { say: `${d.label} on the walls of ${r.name}`, run: () => onRoom(r, d.n) } : null));
  // what is attached to something is under it
  const all = S.scene.objects, p = parentsOf(all); all.forEach((o, i) => { const id = goesWith(o); if (id) p[i] = all.findIndex(q => q.id === id); }); const kids = all.map(() => []), rows = [], on = new Set(chosen().map(o => o.id)); p.forEach((k, i) => { if (k >= 0) kids[k].push(i); }); for (const id of on) for (let k = p[all.findIndex(o => o.id === id)]; k >= 0; k = p[k]) unfolded.add(all[k].id);
  const go = (i, deep) => { rows.push([all[i], deep, kids[i].length]); if (unfolded.has(all[i].id)) kids[i].forEach(k => go(k, deep + 1)); }; if (f) all.forEach(o => { if ((o.name + ' ' + o.tag + ' ' + (o.mesh || o.picture)).toLowerCase().includes(f)) rows.push([o, 0, 0]); }); else p.forEach((k, i) => { if (k < 0) go(i, 0); });
  const pick = (o, e) => { if (e.shiftKey && anchor) { const a = rows.findIndex(r => r[0].id === anchor), b = rows.findIndex(r => r[0] === o); if (a >= 0) { const ids = rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(r => r[0].id).filter(id => id !== o.id); return selectAll([...ids, o.id]); } } if (!e.shiftKey) anchor = o.id; select(o.id, e.ctrlKey || e.metaKey ? 'toggle' : undefined); };
  const drag = o => lift('objects', o.name, () => { const ids = on.has(o.id) ? [...on] : [o.id]; return { ids, label: ids.length > 1 ? `${ids.length} objects` : o.name }; });
  ed.outliner.replaceChildren(...rooms, ...rows.map(([o, deep, many]) => land(h('div.item' + (o.id === S.sel ? '.on' : on.has(o.id) ? '.also' : ''), { role: 'option', tabIndex: -1, 'aria-selected': on.has(o.id), onclick: e => pick(o, e), ondblclick: () => { select(o.id); ed.view.focus(); }, oncontextmenu: e => { if (!on.has(o.id)) select(o.id); objectMenu(e); }, ...drag(o) },
    p.some(k => k >= 0) && !f ? h('button.fold', { style: `margin-left:${deep * 14}px;visibility:${many ? 'visible' : 'hidden'}`, 'aria-label': unfolded.has(o.id) ? 'Fold' : 'Unfold', onclick: e => { e.stopPropagation(); if (!unfolded.delete(o.id)) unfolded.add(o.id); outliner(); } }, icon(unfolded.has(o.id) ? 'down' : 'right', 10)) : null,
    h('button', { title: 'Hide in editor', 'aria-label': 'Hide in editor', onclick: e => { e.stopPropagation(); o.hiddenInEditor = !o.hiddenInEditor; commit(); } }, icon(o.hiddenInEditor ? 'eyeoff' : 'eye', 14)), o.camera ? h('span.swi', {}, icon(o.camera.view === 'scene' ? 'film' : 'camera', 12)) : h('span.sw', { style: `background:${o.light ? o.light.color : o.particles ? o.particles.color : o.mesh === 'empty' ? 'transparent' : o.color || '#6db3ff'}` }), h('span.nm', {}, raw(o.name)), h('span.ty', {}, o.prefab ? 'prefab' : o.tag || (o.scripts?.length ? o.scripts[0].asset : ''))), (d, e) => onRow(o, d, e))));
  ed.count.textContent = tr(sector() ? `${rooms.length} rooms, ${S.scene.objects.length} things` : `${S.scene.objects.length} objects`); ed.outliner.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
let cat = 'all', assetFilter = ''; const folded = new Set();
function bottom() {
  if (!ed) return; ed.contentTab.classList.toggle('on', ed.bottomTab === 'content'); ed.logTab.classList.toggle('on', ed.bottomTab === 'log'); ed.animTab.classList.toggle('on', ed.bottomTab === 'anim'); ed.liveTab.classList.toggle('on', ed.bottomTab === 'live'); ed.perfTab.classList.toggle('on', ed.bottomTab === 'perf'); if (ed.bottomTab !== 'perf') { perf.box = null; player?.measure(null); } else { if (S.tab !== '#assets') closeAnimator(); if (!perf.box?.isConnected) drawPerf(); return; } if (ed.bottomTab === 'live') { if (S.tab !== '#assets') closeAnimator(); if (!vals?.box.isConnected) drawLive(); return; } if (ed.bottomTab === 'anim') { const box = h('div.anim'); ed.bottom.replaceChildren(box); return animator(box, ed.view); } if (S.tab !== '#assets') closeAnimator(); if (ed.bottomTab === 'log') return drawLog();
  const A = S.scene.assets, show = k => cat === 'all' || cat === k;
  const card = (k, n, label, ty, th, opts = {}) => h('button.asset', { 'data-k': k, title: opts.tip || label, ...lift(k, n, { label }), ondblclick: opts.open, onkeydown: e => { if (e.key === 'Enter') opts.open?.(); }, oncontextmenu: e => { e.preventDefault(); const see = { texture: 'texture', material: 'material', picture: 'picture', picture2: 'picture', video: 'video' }[k]; if (opts.kind || see && n !== 'button' && n !== 'plain') menu(e.clientX, e.clientY, [...(see ? [{ label: 'Open in Assets', icon: 'pencil', run: () => openAsset(see, n) }] : []), ...(!opts.kind ? [] : [{ label: 'Rename…', run: () => renameAsset(opts.kind, n) }, { label: 'Delete', run: () => deleteAsset(opts.kind, n) }])]); } }, h('span.th', {}, th), h('span.nm', {}, label), h('span.ty', {}, ty));
  const img = (k) => h('img', { src: k in PRIMITIVES ? thumbnails()[k] : meshThumb(S.scene, k), alt: '', draggable: false });
  const picture = (n, p) => card('picture', n, p?.label || n, p ? sector() ? 'thing' : 'sprite' : 'imported', n === 'button' ? h('span.btnpic') : h('img.fit', { src: pictureUrl(S.scene, n), alt: '', draggable: false }), { open: () => (sector() ? addThing : addSprite)(n), kind: p ? null : 'images' });
  const texture = ([n, l]) => card('texture', n, l.replace(' (animated)', ''), moving(n) ? 'animated' : A.textures[n]?.colors ? 'one color' : A.textures[n] ? 'imported' : 'any color', h('img.pix', { src: texUrl(n, (sector() ? selectedRoom()?.wallColor : selected()?.color) || '#a08470'), alt: '', draggable: false }), { open: () => { const q = sector() ? selectedRoom() : selected(); if (!q || q.mesh === 'empty') return toast(sector() ? 'Select a room first' : 'Select an object first', true); if (!sector()) delete q.material; q[sector() ? 'wall' : 'texture'] = n; commit(); details(); }, kind: A.textures[n] ? 'textures' : null });
  const box = h('div.assets'), find = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search content', value: assetFilter, oninput: () => { assetFilter = find.value; fill(); }, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); find.value = assetFilter = ''; fill(); } } });
  ed.bottom.replaceChildren(h('div.bar', {}, h('button.btn.primary', { onclick: importFiles }, 'Import…'), h('button.btn', { onclick: () => newScript() }, icon('plus', 14), 'Script'), h('button.btn', { onclick: addHue, title: 'A changing texture: a color that changes' }, icon('plus', 14), 'Changing color'), h('span.sep'), (sector() ? [['all', 'All'], ['picture', 'Things'], ['particles', 'Particles'], ['texture', 'Textures'], ['prefab', 'Prefabs'], ['script', 'Scripts'], ['picture2', 'Pictures'], ['video', 'Videos'], ['sound', 'Sounds']] : [['all', 'All'], ['shape', 'Shapes'], ['mesh', 'Meshes'], ['picture', 'Sprites'], ['particles', 'Particles'], ['texture', 'Textures'], ['material', 'Materials'], ['prefab', 'Prefabs'], ['script', 'Scripts'], ['picture2', 'Pictures'], ['video', 'Videos'], ['sound', 'Sounds']]).map(([k, l]) => h('button.cat' + (cat === k ? '.on' : ''), { onclick: () => { cat = k; bottom(); } }, l)), h('span.grow'), h('div.search', {}, icon('search', 14), find)), box);
  const mine = [
      show('script') && Object.entries(A.scripts).map(([n, s]) => card('script', n, n, `${s.split('\n').length} lines`, icon('code', 34), { open: () => openScript(n), kind: 'scripts', tip: n + ': drag onto an object to attach' })),
      !sector() && show('mesh') && Object.entries(A.meshes).map(([n, m]) => card('mesh', n, n, `${m.faces.length} faces`, img(n), { open: () => add(n), kind: 'meshes' })),
      !sector() && show('material') && Object.entries(A.materials).map(([n, m]) => card('material', n, n, 'material', h('img', { src: materialUrl(m), alt: '', draggable: false }), { open: () => openAsset('material', n), kind: 'materials', tip: n + ': drag onto an object; double-click to change it' })),
      show('prefab') && Object.entries(A.prefabs).map(([n, p]) => card('prefab', n, n, `prefab, ${p.form.length} part${p.form.length > 1 ? 's' : ''}`, icon('prefab', 34), { open: () => addPrefab(n), kind: 'prefabs' })),
      show('sound') && Object.entries(A.sounds).map(([n, s]) => card('sound', n, n, `${(s.samples / s.rate).toFixed(1)} s`, icon(s.tune ? 'music' : 'sound', 34), { open: () => s.tune ? openAsset('sound', n) : new Audio(`data:audio/${s.format === 'mp3' ? 'mpeg' : 'wav'};base64,${s.data}`).play(), kind: 'sounds', tip: `play("${n}")` })),
      cat === 'picture2' && Object.entries(A.images).map(([n, a]) => card('picture2', n, n, `${a.w} x ${a.h}${a.frames ? ', moves' : ''}`, h('img.fit', { src: `data:image/${a.format};base64,${a.data}`, alt: '', draggable: false }), { kind: 'images', tip: n + ': drag onto a screen of the UI page, or onto the sky' })),
      show('video') && Object.entries(A.videos).map(([n, v]) => card('video', n, n, `${(v.frames.length / v.fps).toFixed(1)} s`, h('img.fit', { src: `data:image/${v.format === 'jpg' ? 'jpeg' : v.format};base64,${v.frames[v.frames.length >> 2]}`, alt: '', draggable: false }), { open: () => videoDialog(n), kind: 'videos', tip: n + ': double-click to see it, drag onto a screen or a field' })),
      show('picture') && Object.keys(A.images).map(n => picture(n)), show('texture') && textures().filter(([n]) => A.textures[n]).map(texture)].flat().filter(Boolean);
  const engine = [
      show('picture') && [...(sector() ? [['button', { label: 'Button' }]] : []), ...Object.entries(PICTURES)].map(([n, p]) => picture(n, p)), show('particles') && Object.entries(PARTICLES).map(([n, p]) => card('particles', n, p.label, 'particles', particleCard(n), { open: () => addParticles(n), tip: p.label + ': drag it onto the scene' })), show('texture') && textures().filter(([n]) => !A.textures[n]).map(texture),
      !sector() && show('shape') && Object.entries(PRIMITIVES).map(([n, p]) => card('shape', n, tr(p.label, true), `${p.make().faces.length} faces`, img(n), { open: () => add(n) })),
    ].flat().filter(Boolean);
  const empty = (cat === 'video' && !Object.keys(A.videos).length) ? h('div.note', {}, 'Import an MP4 or WebM video, an animated GIF, or many numbered pictures: Scratch plays it as the costumes of a sprite, 10 a second.') : (cat === 'picture2' && !Object.keys(A.images).length) ? h('div.note', {}, 'Import a PNG or JPG for the screens and the sky.') : (cat === 'material' && !Object.keys(A.materials).length) ? h('div.note', {}, 'A color, a texture and a finish that many objects share. Make one in the Assets tab, or from Material in the details of an object.') : (cat === 'mesh' && !Object.keys(A.meshes).length) ? h('div.note', {}, 'Import an .obj file, together with its .mtl for colors.') : cat === 'prefab' && !Object.keys(A.prefabs).length ? h('div.note', {}, 'Right-click an object and choose Make a prefab. Change one copy, and all the others change.') : cat === 'sound' && !Object.keys(A.sounds).length ? h('div.note', {}, 'Import .wav or .mp3 files, then drag them onto the object that makes them, or use play("name") in a script.') : cat === 'all' && !mine.length ? h('div.note', {}, 'Nothing yet. Import files, make a script, or drop files here.') : null;
  const hint = sector() ? 'Drag things onto the map, textures onto a room, anything onto the field that uses it' : 'Drag onto the scene, onto an object, or onto the field that uses it';
  function fill() {
    const words = assetFilter.toLowerCase().split(' ').filter(Boolean), hit = c => words.every(w => c.textContent.toLowerCase().includes(w));
    const group = (id, label, cards, note) => {
      const l = cards.filter(hit), open = words.length > 0 || !folded.has(id); if (!l.length && !note) return null;
      return [h('div.ghead', {}, h('button', { 'aria-expanded': open, onclick: () => { if (!folded.delete(id)) folded.add(id); fill(); } }, icon(open ? 'down' : 'right', 10), label, h('span.dim', {}, String(l.length)))), open ? l : null, open ? note : null];
    };
    const list = [group('mine', 'In this project', mine, words.length ? null : empty), group('engine', 'Included with Atera', engine)].flat(2).filter(Boolean);
    box.replaceChildren(...(list.length ? list : [h('div.note', {}, `Nothing found for "${assetFilter}"${cat === 'all' ? '' : ' in this category'}.`)])); box.querySelector('.ghead')?.append(h('span.dim', {}, hint));
  }
  fill();
}
function tabs() {
  if (!ed) return;
  ed.tabs.replaceChildren(h('button.tab' + (S.tab === 'viewport' ? '.on' : ''), { onclick: () => setTab('viewport') }, icon('cube', 14), sector() ? 'Map' : 'Viewport'), ...[['#assets', 'image', 'Assets'], ['#ui', 'ui', 'UI'], ['#states', 'states', 'States']].map(([t, i, l]) => h('button.tab' + (S.tab === t ? '.on' : ''), { onclick: () => setTab(t) }, icon(i, 14), l)), ...S.open.map(n => h('div.tab' + (S.tab === n ? '.on' : ''), { ...lift('script', n), title: n + ': drag it onto an object to attach it', onclick: () => setTab(n), onauxclick: () => closeScript(n), role: 'button', tabIndex: 0 }, icon('code', 14), n, problems.some(p => p.unit === n) ? h('span.err', { title: 'Has errors' }) : null, h('button.close', { 'aria-label': 'Close ' + n, onclick: e => { e.stopPropagation(); closeScript(n); } }, icon('x', 12)))));
}
function setTab(n) {
  S.tab = n; const page = n[0] === '#', code = n !== 'viewport' && !page; if (n !== 'viewport' && player) stop(); placeView(null); ed.page.hidden = !page; ed.inspGrip.hidden = !page; if (page) { ed.codeBox.hidden = ed.viewBox.hidden = true; ed.page.replaceChildren(); n === '#assets' ? assetsPage(ed.page, assetTools()) : (n === '#ui' ? uiPage : statesPage)(ed.page); return tabs(); }
  ed.codeBox.hidden = !code; ed.viewBox.hidden = code; if (code) { did('script'); ed.code.open(n, S.scene.assets.scripts[n]); ed.code.diagnose(problems); } tabs();
}
function toolbar() {
  if (!ed) return; const busy = player || starting;
  const tool = (k, i, l, key) => h('button.tb' + (S.tool === k ? '.on' : ''), { title: `${l} (${key})`, 'aria-label': l, onclick: () => setTool(k) }, icon(i));
  ed.toolbar.replaceChildren(h('button.tb', { title: 'Save (Ctrl+S)', 'aria-label': 'Save', onclick: () => saveProject() }, icon('save')), ed.undo = h('button.tb', { title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: undo }, icon('undo')), ed.redo = h('button.tb', { title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', onclick: redo }, icon('redo')), h('span.sep'),
    h('button.tb.add', { title: 'Add an object', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, addItems()); } }, icon('plus'), 'Add'), h('button.tb', { title: 'Levels of the game', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, levelItems()); } }, icon('levels'), h('span.lvl', {}, levels()[levelAt()].name), icon('down', 12)), h('span.sep'),
    sector() ? h('div.seg', {}, tool('translate', 'move', 'Select and move', 'W'), tool('room', 'rect', 'Draw a room', 'R'), tool('poly', 'poly', 'Draw a room corner by corner', 'C'), tool('portal', 'portal', 'Join two walls with a portal', 'P')) : h('div.seg', {}, tool('translate', 'move', 'Move', 'W'), tool('rotate', 'rotate', 'Rotate', 'E'), tool('scale', 'scale', 'Scale', 'R')),
    h('button.tb' + (S.snap ? '.on' : ''), { title: 'Snap to grid', 'aria-label': 'Snap to grid', 'aria-pressed': S.snap, onclick: () => { S.snap = !S.snap; emit('tool'); toolbar(); } }, icon('magnet')), snapStep(), h('span.sep'),
    h('button.tb.play' + (busy ? '.on' : ''), { title: busy ? 'Stop (Esc)' : 'Play (Alt+P)', onclick: play }, icon(busy ? 'stop' : 'play'), busy ? 'Stop' : 'Play'), ...(busyWith?.kind === 'play' ? [busyWith.view()] : []), ...(player ? [h('button.tb' + (player.paused ? '.on' : ''), { title: player.paused ? 'Go on (F6)' : 'Pause (F6)', 'aria-label': player.paused ? 'Go on' : 'Pause', 'aria-pressed': !!player.paused, onclick: () => pause() }, icon(player.paused ? 'play' : 'pause')), h('button.tb', { title: 'One frame (F7)', 'aria-label': 'One frame', onclick: nextFrame }, icon('next'))] : []), h('span.grow'),
    h('button.tb', { title: 'Sky, light and camera of this level', onclick: () => { S.world = false; select(null); details(); } }, icon('gear'), h('span.wide', {}, 'Level Settings')), h('button.tb', { title: 'What counts for the whole game', onclick: () => { select(null); S.world = true; details(); } }, icon('world'), h('span.wide', {}, 'World Settings')), ...(busyWith?.kind === 'export' ? [busyWith.view()] : []), h('button.btn.primary', { title: 'Export to Scratch (Ctrl+E)', disabled: !!busyWith, onclick: exportGame }, icon('export'), 'Export to Scratch')); undoState();
}
/** The step of the magnet, for the tool in use. */
const snapOf = () => sector() ? ['snapMap', ''] : { rotate: ['snapTurn', '°'], scale: ['snapSize', ''] }[S.tool] || ['snapMove', ''];
function snapStep() {
  const [k, unit] = snapOf();
  return h('button.tb.step', { title: 'How big the steps of the magnet are', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [{ title: 'Snap to steps of' }, ...STEPS[k].map(v => ({ label: v + unit, icon: v === prefs[k] ? 'check' : null, run: () => { S.snap = true; setPrefs({ [k]: v }); } })), '-', { label: 'Other…', run: () => openSettings('Viewport', sector()) }]); } }, prefs[k] + unit, icon('down', 10));
}
function undoState() { if (!ed?.undo) return; const [a, b] = history(); ed.undo.disabled = !a; ed.redo.disabled = !b; }
/** What Ctrl+P finds. */
function findAll() {
  if (!ed) return; const go = f => () => { if (player) stop(); f(); }, l = [];
  for (const [m, f] of Object.entries(MENUS)) for (const i of f()) if (i.run && !i.off) l.push({ ...i, icon: i.icon || (m === 'Add' ? 'plus' : 'right'), kind: m, run: go(i.run) });
  l.push({ label: player ? 'Stop' : 'Play', kind: 'Game', key: 'Alt+P', icon: player ? 'stop' : 'play', run: play }, { label: 'Search in all the scripts', kind: 'Code', key: 'Ctrl+Shift+F', icon: 'search', run: () => setTimeout(searchScripts) }, { label: 'Variables while playing', kind: 'Game', icon: 'play', run: () => openBottom('live') }, { label: 'Performance: where the time of a frame goes', kind: 'Game', icon: 'play', run: () => openBottom('perf') }, { label: 'Level Settings', kind: 'Settings', icon: 'gear', run: go(() => { S.world = false; select(null); details(); }) }, { label: 'World Settings', kind: 'Settings', icon: 'world', run: go(() => { select(null); S.world = true; details(); }) });
  for (const p of PAGES) l.push({ label: 'Editor Settings: ' + p, kind: 'Settings', icon: 'tune', run: () => openSettings(p, sector()) });
  for (const [t, n, i] of [['viewport', sector() ? 'Map' : 'Viewport', 'cube'], ['#assets', 'Assets (textures, materials, animations)', 'image'], ['#ui', 'UI', 'ui'], ['#states', 'States', 'states']]) l.push({ label: 'Go to ' + n, kind: 'Page', icon: i, run: go(() => setTab(t)) });
  for (const n of Object.keys(S.scene.assets.scripts)) l.push({ label: n, kind: 'Script', icon: 'code', run: go(() => openScript(n)) });
  levels().forEach((v, i) => l.push({ label: v.name, kind: 'Level', icon: 'levels', run: go(() => openLevel(i)) }));
  for (const o of [...(sector() ? S.scene.map.rooms.map(r => ({ id: r.id, name: r.name, room: true })) : []), ...S.scene.objects]) l.push({ label: o.name, kind: o.room ? 'Room' : 'Object', icon: 'cube', run: go(() => { setTab('viewport'); select(o.id); ed.view.focus(); }) });
  palette(l);
}
// ---------------------------------------------------------------- first steps
const DONE = 'atera.done', doneSteps = new Set((localStorage[DONE] || '').split(',').filter(Boolean));
let exported = 0;
/** The guided tutorial, on the project that is open. */
function teach() {
  exported = 0; setPrefs({ steps: false }); setTab('viewport');
  startTutorial(ed.root, { view: () => ed.view, player: () => player, exported: () => exported > 0, code: text => {
    const o = S.scene.objects.find(o => o.id === S.sel && o.scripts?.length) || S.scene.objects.findLast(o => o.scripts?.length), n = o?.scripts.at(-1).asset; if (!n) return; if (player) stop(); openScript(n); ed.code.write(text);
  } }, S.scene.type);
}
function did(k) { if (k === 'export') exported++; if (doneSteps.has(k)) return; doneSteps.add(k); localStorage[DONE] = [...doneSteps].join(); firstSteps(); }
function firstSteps() {
  if (!ed) return; const box = ed.steps; box.hidden = !prefs.steps; if (box.hidden) return;
  const l = [['add', 'Add something to the scene', () => { const r = ed.toolbar.querySelector('.add').getBoundingClientRect(); menu(r.left, r.bottom + 4, addItems()); }], ['script', 'Open or write a script', () => { const n = Object.keys(S.scene.assets.scripts)[0]; n ? openScript(n) : newScript(); }], ['play', 'Press Play to try the game', play], ['export', 'Export it for scratch.mit.edu', exportGame]], all = l.every(([k]) => doneSteps.has(k));
  box.replaceChildren(h('header', {}, h('b', {}, all ? 'You know the basics' : 'First steps'), h('button.mini', { title: 'Close. It comes back from the Help menu.', 'aria-label': 'Close first steps', onclick: () => setPrefs({ steps: false }) }, icon('x', 13))),
    ...l.map(([k, t, f]) => h('button' + (doneSteps.has(k) ? '.done' : ''), { onclick: f }, icon(doneSteps.has(k) ? 'check' : 'right', 13), t)), h('div.dim', {}, 'Ctrl+P finds any command.'));
}
/** After a change in Editor Settings, and when a project opens. */
function applyPrefs(p, change) {
  document.documentElement.style.setProperty('--code', prefs.font + 'px');
  if (files.desktop && (!change || 'zoom' in change)) import('@tauri-apps/api/webview').then(m => m.getCurrentWebview().setZoom(prefs.zoom / 100)).catch(e => console.warn('Size of the interface', e));
  if (change && 'language' in change) { setLanguage(prefs.language); if (!ed) home(); else { stop(); const t = S.tab; build(); toolbar(); emit('scene'); emit('assets'); emit('select'); emit('dirty'); title(); setTab(t); } return; }
  if (!ed) return; ed.root.classList.toggle('noside', !prefs.side); ed.root.classList.toggle('nobottom', !prefs.bottom); ed.lay(); ed.reference.hidden = !prefs.reference; ed.refTab.hidden = prefs.reference; ed.refGrip.hidden = !prefs.reference;
  if (ed.view.grid) ed.view.grid.visible = prefs.grid; ed.code.settings(); player?.volume(); const m = ed.playbox.querySelector('.meter'); if (m) m.hidden = !prefs.meter; emit('tool'); toolbar(); firstSteps();
}
onPrefs(applyPrefs);
let savedAt = Date.now(); setInterval(() => { if (!document.hidden && !starting && !player) lookAtDisk(); }, 2000);
setInterval(() => { if (!prefs.saveEvery || !files.desktop || !ed || !S.dirty || !S.path || Date.now() - savedAt < prefs.saveEvery * 60000) return; savedAt = Date.now(); saveProject(false, true); }, 5000);
function levelItems() {
  const all = levels(), at = levelAt(), free = n => { let i = all.length + 1; while (all.some(l => l.name === n)) n = 'Level ' + i++; return n; };
  const name = async (title, v) => { const n = (await ask(title, v))?.trim(); if (!n) return null; if (all.some((l, i) => l.name === n && !(title === 'Rename level' && i === at))) { toast('That name is already used', true); return null; } return n; };
  const blank = () => { const g = blankOf(S.scene.type); return { objects: g.objects, settings: g.settings, ...(g.map && { map: g.map }) }; };
  // the scripts and pictures of the blank level are needed too
  const fresh = () => { const g = blankOf(S.scene.type); for (const k in g.assets) for (const n in g.assets[k]) S.scene.assets[k][n] ??= g.assets[k][n]; return blank(); };
  return [{ title: 'Levels' }, ...all.map((l, i) => ({ label: `${i + 1}. ${l.name}`, icon: i === at ? 'check' : null, run: () => openLevel(i) })), '-',
    { label: 'New level…', icon: 'plus', run: async () => { const n = await name('New level', free('Level ' + (all.length + 1))); if (n) addLevel(n, fresh()); } },
    { label: 'Duplicate this level…', run: async () => { const n = await name('New level', free(all[at].name + ' copy')); if (n) addLevel(n, levelData()); } },
    { label: 'Rename this level…', run: async () => { const n = await name('Rename level', all[at].name); if (n) renameLevel(n); } },
    { label: 'Move earlier', off: at === 0, run: () => moveLevel(-1) }, { label: 'Move later', off: at === all.length - 1, run: () => moveLevel(1) }, '-',
    { label: 'Delete this level', off: all.length < 2, run: async () => { if (await dialog(`Delete ${all[at].name}?`, h('p', {}, 'Its objects are removed. You can undo this.'), ['Cancel', 'Delete']) === 'Delete') removeLevel(); } }];
}
const setTool = k => { S.tool = k; if (sector()) ed.view.cancel(); emit('tool'); toolbar(); };
function status() {
  if (!ed) return; const s = ed.stats;
  ed.status.replaceChildren(...(s ? [...(sector() ? [`${S.scene.map.rooms.length} rooms`, `${s.faces} walls`] : [`${s.faces} faces`, `${s.lodFaces} LOD faces`]), `${s.blocks} blocks`, `.sb3 ${kb(ed.size)}`].map(x => h('span', {}, x)) : [h('button.badc', { title: 'Show them', onclick: showLog }, `${problems.length} error${problems.length === 1 ? '' : 's'}`)]), h('span.grow'), !sector() && s?.promoted.length ? h('span', { title: 'These objects are marked Static but a script moves them, so they are compiled as Movable' }, `Moved by scripts: ${s.promoted.join(', ')}`) : '', h('span', {}, S.dirty ? 'Not saved' : S.path ? 'Saved' : ''));
}
function title() { if (!ed) return; ed.pname.textContent = S.scene.name + (S.dirty ? ' •' : ''); document.title = `${S.scene.name}${S.dirty ? ' •' : ''} - Atera`; }

const MENUS = {
  File: () => [{ label: 'New project…', run: goHome }, { label: 'Open project…', key: 'Ctrl+O', run: openFile }, '-', { label: 'Save', key: 'Ctrl+S', run: () => saveProject() }, { label: 'Save as…', run: () => saveProject(true) }, { label: 'Earlier versions…', run: earlier }, { label: 'Rename project…', run: async () => { const n = await ask('Project name', S.scene.name); if (n) { S.scene.name = n; commit(); } } }, '-', { label: 'Import…', run: importFiles }, { label: 'Export to Scratch…', key: 'Ctrl+E', run: exportGame }],
  Edit: () => [{ label: 'Search in all the scripts…', key: 'Ctrl+Shift+F', run: searchScripts }, '-', { label: 'Undo', key: 'Ctrl+Z', run: undo }, { label: 'Redo', key: 'Ctrl+Y', run: redo }, '-', { label: 'Copy', key: 'Ctrl+C', off: !selected(), run: copy }, { label: 'Paste', key: 'Ctrl+V', off: !clip, run: paste }, { label: 'Duplicate', key: 'Ctrl+D', off: !selected(), run: duplicate }, { label: 'Delete', key: 'Del', off: !selected(), run: remove }, { label: 'Select all', key: 'Ctrl+A', run: () => selectAll(S.scene.objects.filter(o => !o.parent).map(o => o.id)) }, ...(sector() ? [] : ['-', { label: 'Group', key: 'Ctrl+G', off: chosen().length < 2, run: group }, { label: 'Ungroup', key: 'Ctrl+Shift+G', off: !canUngroup(), run: ungroup }]), '-', { label: 'Editor Settings…', key: 'Ctrl+,', icon: 'tune', run: () => openSettings('General', sector()) }],
  View: () => [['bottom', 'Panel below', 'Ctrl+B'], ['side', 'Panel on the right', 'Ctrl+Shift+B'], ['reference', 'Language beside the code'], ['grid', 'Grid']].map(([k, label, key]) => ({ label, key, icon: prefs[k] ? 'check' : null, run: () => setPrefs({ [k]: !prefs[k] }) })).concat('-', { label: 'Find a command or an object…', key: 'Ctrl+P', icon: 'search', run: findAll }, { label: 'Panels back to normal', run: () => { ed.lay(330, 220, true); setPrefs({ side: true, bottom: true, reference: true }); } }),
  Add: addItems,
  Help: () => [{ label: 'Keyboard shortcuts', key: 'F1', run: () => openSettings('Shortcuts', sector()) }, { label: 'Guided tutorial', icon: 'play', run: async () => { const l = S.scene.type; if (S.scene.objects.length > 3) { if (!await leave()) return; const s = blankOf(l); s.name = 'Tutorial'; open(s); } teach(); } }, { label: 'First steps', run: () => { setPrefs({ steps: true }); setTab('viewport'); } }, '-', ...(sector() ? [{ label: 'Map controls', run: () => dialog('Map controls', h('div', {}, ['Drag a room to move it, with the things in it. Drag its orange corners, or a wall of the selected room.', 'Double-click a wall of the selected room to add a corner; right-click a corner to remove it.', 'R: draw a room. C: draw it corner by corner. P: portal, click two walls. W: back to select. F: show the selection, or everything.', 'Right or middle mouse button pans, the wheel zooms.', 'A room drawn over another takes its place there: use it for platforms, pits and pillars.'].map(x => h('p', {}, x))), ['Close']) }] : [{ label: 'Viewport controls', run: () => dialog('Viewport controls', h('div', {}, ['Hold right mouse and use W A S D, Q and E to fly. Shift is faster.', 'Middle mouse pans, the wheel moves forward, Alt + left mouse orbits the selection.', 'W, E, R: move, rotate, scale. F: focus the selection.', 'Drag sideways on any number to change it.'].map(x => h('p', {}, x))), ['Close']) }])]
};
/** The list of what the language has, beside the code: a search, and a click writes it in the script. It can be closed, and its groups folded. */
function reference(e) {
  const FOLDED = 'atera.folded', shut = new Set((() => { try { return JSON.parse(localStorage[FOLDED] || '[]'); } catch { return []; } })());
  const groups = API.filter(([g]) => sector() || !g.startsWith('Rooms')).map(([g, words_]) => h('div', { 'data-g': g }, h('h4', {}, h('button', { onclick: () => { if (!shut.delete(g)) shut.add(g); localStorage[FOLDED] = JSON.stringify([...shut]); const top = groups.find(x => x.dataset.g === g).offsetTop, at = list.scrollTop; look(); list.scrollTop = Math.min(at, top); } }, icon('down', 10), g)), words_.map(a => h('button.word', { title: 'Write it in the script', onclick: () => { const v = e.code.view, x = (a[1] || a[0]).replace(/\$\{([^{}]*)\}/g, '$1').replace(/\t/g, '  '); v.dispatch(v.state.replaceSelection(x)); v.focus(); } }, h('code', {}, a[0]), a[2] ? h('small', {}, raw(a[2])) : null))));
  const none = h('div.note', { hidden: true }, 'Nothing found'), list = h('div.alist', {}, groups, none);
  const find = h('input', { type: 'search', placeholder: 'Search the language', 'aria-label': 'Search the language', oninput: () => look(), onkeydown: k => { if (k.key === 'Escape') { k.stopPropagation(); find.value = ''; look(); } } });
  const look = () => {
    const words = find.value.toLowerCase().split(' ').filter(Boolean), has = s => words.every(w => s.toLowerCase().includes(w));
    for (const g of groups) { const title = g.firstChild.textContent, all = words.length > 0 && has(title); const open = words.length > 0 || !shut.has(g.dataset.g); let n = 0; for (const b of g.querySelectorAll('.word')) { const yes = all || has(title + ' ' + b.textContent); b.hidden = !yes || !open; if (yes) n++; } g.hidden = !n; g.classList.toggle('shut', !open); g.querySelector('h4 button').setAttribute('aria-expanded', open); }
    none.hidden = groups.some(g => !g.hidden); list.scrollTop = 0;
  };
  look();
  return h('div.api', {}, h('div.search', {}, icon('search', 14), find, h('button.mini', { title: 'Close this list', 'aria-label': 'Close this list', onclick: () => { setPrefs({ reference: false }); e.code.view?.focus(); } }, icon('x', 13))), list);
}
// what the person gave a name to is never translated: "Door" stays Door if it is one of their rooms
let given = new Set(), givenAt = 0;
setOwn(s => {
  const now = Date.now(); if (now - givenAt > 400) {
    givenAt = now; given = new Set(); const v = S.scene, add = l => { for (const x of l || []) if (x) for (const n of typeof x === 'string' ? [x] : [x.name, x.tag, x.prefab, x.zone && x.zone.name]) if (n) given.add(n); };
    if (v) { add([v.name]); add(v.objects); add(v.map?.rooms); add(v.map?.portals); add(v.screens); add(v.levels); for (const k in v.assets) add(Object.keys(v.assets[k] || {})); for (const o of v.objects) add(Object.keys(o.props || {})); for (const c of Object.values(v.assets.scripts || {})) for (const m of c.matchAll(/\b(?:prop|var)\s+(\w+)/g)) given.add(m[1]); }
  } return given.has(s);
});
for (const e of ['open', 'level', 'scene', 'assets', 'select', 'details']) on(e, () => { givenAt = 0; }); // before the panels are drawn: these come first
setLanguage(prefs.language);
function build() {
  const e = ed = { bottomTab: 'content' };
  e.pname = h('span.pname'); e.toolbar = h('div.toolbar', { role: 'toolbar' }); e.tabs = h('div.tabs'); e.viewBox = h('div.view'); e.playbox = h('div.playbox', { hidden: true }); const cm = h('div.cm');
  e.codeBox = h('div.code', { hidden: true }, cm, e.reference = reference(e), e.refTab = h('button.apitab', { hidden: true, title: 'Show the language beside the code', onclick: () => setPrefs({ reference: true }) }, icon('left', 12), h('span', {}, 'AteraScript')));
  e.outliner = h('div.list', { role: 'listbox', 'aria-label': 'Outliner' }); e.count = h('span.dim'); e.details = h('div.details'); e.bottom = h('div.panel.grow', { style: 'min-height:0' }); e.status = h('div.status');
  e.contentTab = h('button.tab', { onclick: () => openBottom('content') }, 'Content Browser'); e.logTab = h('button.tab', { onclick: showLog }, 'Output Log'); e.liveTab = h('button.tab', { title: 'What the scripts hold while the game plays', onclick: () => openBottom('live') }, 'Variables'); e.perfTab = h('button.tab', { title: 'Where the time of each frame goes', onclick: () => openBottom('perf') }, 'Performance'); e.animTab = h('button.tab', { hidden: sector(), onclick: () => { if (S.tab === '#assets') setTab('viewport'); openBottom('anim'); } }, 'Animation');
  e.page = h('div.page', { hidden: true }); const stage = h('div.stage', {}, e.viewBox, e.playbox, e.codeBox, e.page);
  const root = h('div.ed', {}, h('div.menubar', { role: 'menubar' }, h('img', { src: '/icon.svg', alt: '' }), Object.entries(MENUS).map(([n, f]) => { const show = x => { const r = x.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 2, f()).classList.add('frombar'); }; return h('button', { onclick: show, onpointerenter: x => { if (document.querySelector('.menu.frombar')) show(x); } }, n); }), e.pname, h('span.grow'), h('button.findbox', { onclick: findAll }, icon('search', 13), h('span', {}, 'Find a command or an object'), h('kbd', {}, 'Ctrl+P')), h('span.grow'), h('button', { title: 'Editor Settings (Ctrl+,)', 'aria-label': 'Editor Settings', onclick: () => openSettings('General', sector()) }, icon('tune', 16))), e.toolbar,
    h('div.center', {}, e.tabs, stage),
    h('div.side', {}, h('div.panel', {}, h('div.tabs', {}, h('span.tab.on', {}, 'Outliner')), h('div.search', {}, icon('search', 14), h('input', { placeholder: 'Search', 'aria-label': 'Search objects', oninput: x => { filter = x.target.value; outliner(); } }), e.count), e.outliner), h('div.panel', {}, h('div.tabs', {}, h('span.tab.on', {}, 'Details')), e.details)),
    h('div.panel.bottom', {}, h('div.tabs', {}, e.contentTab, e.logTab, e.liveTab, e.perfTab, e.animTab), e.bottom), e.status);
  e.root = root; app.replaceChildren(root); splitters(root); let objects = 0; e.count0 = () => objects = S.scene.objects.length; e.grown = () => { if (S.scene.objects.length > objects) did('add'); objects = S.scene.objects.length; };
  if (sector()) { e.view = shared.map ||= new MapView(); e.view.actions = objectMenuItems; e.view.wall = -1; e.view.cancel(); e.viewBox.append(e.view.host, e.view.hint = h('div.overlay')); }
  else { e.view = shared.view ||= new Viewport(h('div', { style: 'position:absolute;inset:0' })); e.viewBox.append(e.view.host); e.view.onPose = posed; e.view.host.oncontextmenu = null; e.viewBox.append(h('div.overlay', {}, 'Right mouse + WASD to fly')); }
  e.code = new CodeEditor(cm, (n, src) => { S.scene.assets.scripts[n] = src; commit('code' + n, 'code'); }, { go: (n, at) => goTo(n, at), rename: renameName, uses: showUses });
  land(e.viewBox, onStage); land(e.details, onDetails); land(e.outliner, onOutliner); land(e.bottom, onContent); land(e.codeBox, onCode); give.import = async (list, as) => importList(await bytesOf(list), as); give.pick = async (label, as) => { const l = await files.pick(['png', 'jpg', 'jpeg', 'gif'], label); return l.length ? importList(l, as) : []; };
  e.viewBox.append(e.steps = h('div.steps')); applyPrefs();
}
const shared = {};
function splitters(root) {
  const v = h('div.split.v'), z = h('div.split.h'); root.append(v, z); const size = (k, d) => +localStorage['atera.' + k] || d, NORMAL = { R: 330, B: 220, O: 38, C: 250, I: 300 }; let R = size('right', NORMAL.R), B = size('bottom', NORMAL.B), O = size('outliner', NORMAL.O), C = size('reference', NORMAL.C), I = size('inspect', NORMAL.I); const o = h('div.split.h.in'), c = ed.refGrip = h('div.split.v.in'), i = ed.inspGrip = h('div.split.v.in', { hidden: true }), side = root.querySelector('.side'); side.append(o); ed.codeBox.append(c); ed.page.parentElement.append(i);
  const lay = () => { const wide = innerWidth - (prefs.side ? R : 0); R = Math.max(150, Math.min(innerWidth - 300, R)); B = Math.max(29, Math.min(innerHeight - 200, B)); O = Math.max(6, Math.min(92, O)); C = Math.max(110, Math.min(wide - 160, C)); I = Math.max(130, Math.min(wide - 200, I)); for (const [k, v, u] of [['outliner', O, '%'], ['reference', C, 'px'], ['inspect', I, 'px']]) { root.style.setProperty('--' + k, v + u); localStorage['atera.' + k] = v; } root.classList.toggle('lowbottom', B < 60); root.style.setProperty('--right', R + 'px'); root.style.setProperty('--bottom', B + 'px'); v.style.cssText = `right:${R - 2}px;top:75px;bottom:26px`; z.style.cssText = `left:0;right:${R + 4}px;bottom:${B + 25}px`; localStorage['atera.right'] = R; localStorage['atera.bottom'] = B; v.hidden = !prefs.side; z.hidden = !prefs.bottom; if (!prefs.side) z.style.right = '0'; if (!prefs.bottom) v.style.bottom = '26px'; };
  ed.lay = (r, b, all) => { R = r ?? R; B = b ?? B; if (all) { O = NORMAL.O; C = NORMAL.C; I = NORMAL.I; } lay(); }; ed.unfold = () => { if (B < 60) ed.lay(undefined, NORMAL.B); };
  for (const [el, back] of [[v, () => { R = NORMAL.R; }], [z, () => { B = B < 60 || B !== NORMAL.B ? NORMAL.B : 29; }], [o, () => { O = NORMAL.O; }], [c, () => { C = NORMAL.C; }], [i, () => { I = NORMAL.I; }]]) { el.title = 'Drag to resize, double-click for the normal size'; el.setAttribute('role', 'separator'); el.ondblclick = () => { back(); lay(); }; }
  const drag = (el, f) => el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); el.onpointermove = m => { f(m); lay(); }; el.onpointerup = () => { el.onpointermove = null; }; }); drag(v, m => { R = innerWidth - m.clientX; }); drag(z, m => { B = innerHeight - m.clientY - 26; }); drag(o, m => { const r = side.getBoundingClientRect(); O = (m.clientY - r.top) / r.height * 100; }); drag(c, m => { C = ed.codeBox.getBoundingClientRect().right - m.clientX; }); drag(i, m => { I = ed.page.getBoundingClientRect().right - m.clientX; }); lay();
}

// ---------------------------------------------------------------- wiring
on('open', () => { ed.count0(); problems = []; ed.code.reset(); setTab('viewport'); title(); toolbar(); });
on('details', () => details());
const pages = () => { if (S.tab === '#ui') refreshUi(); else if (S.tab === '#states') refreshStates(); else if (S.tab === '#assets') refreshAssets(); };
on('level', () => ed?.count0()); on('scene', () => { if (!ed) return; ed.grown(); pages(); if (ed.bottomTab === 'anim' || S.tab === '#assets') redrawPose(); outliner(); if (!ed.details.contains(document.activeElement) || !document.activeElement.matches('input')) details(); later(); });
on('select', () => { if (ed) { if (S.sel) S.world = false; if (S.tab === '#states') refreshStates(); if (S.tab === '#assets') refreshAssets(); if (ed.bottomTab === 'anim' || S.tab === '#assets') redrawPose(); outliner(); details(); if (sector() && ed.bottomTab === 'content') bottom(); } });
on('transform', () => { const o = selected(); if (o) for (const [f, k] of live) f.refresh(o[k]); });
on('assets', () => { if (!ed) return; if (S.tab[0] === '#') pages(); else if (S.tab !== 'viewport') { if (S.scene.assets.scripts[S.tab] == null) setTab('viewport'); else ed.code.open(S.tab, S.scene.assets.scripts[S.tab]); } tabs(); bottom(); details(); later(); });
on('code', later); on('dirty', () => { title(); keepCopy(); undoState(); status(); });
on('level', () => { if (!ed) return; stop(); toolbar(); if (sector()) { ed.view.cancel(); ed.view.wall = -1; } requestAnimationFrame(() => ed?.view.opened?.()); });
addEventListener('keydown', e => {
  if (!ed || document.querySelector('dialog')) return; const typing = e.target.closest?.('input,textarea,select,.cm-editor'); const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  const go = f => { e.preventDefault(); f(); };
  if (c && k === 'p') return go(findAll); if (c && k === ',') return go(() => openSettings('General', sector())); if (k === 'f1') return go(() => openSettings('Shortcuts', sector())); if (c && k === 'b') return go(() => { const p = e.shiftKey ? 'side' : 'bottom'; setPrefs({ [p]: !prefs[p] }); });
  if (c && k === 's') return go(() => saveProject(e.shiftKey)); if (c && k === 'e') return go(exportGame); if (c && k === 'o') return go(openFile); if (e.altKey && k === 'p') return go(play);
  if (c && e.shiftKey && k === 'f') return go(searchScripts);
  if (player) { if (k === 'escape') go(stop); else if (k === 'f6') go(() => pause()); else if (k === 'f7') go(nextFrame); return; }
  if (typing) return; if (S.tab === '#ui' && uiKey(e)) return e.preventDefault();
  if (c) { if (k === 'z') return go(e.shiftKey ? redo : undo); if (k === 'y') return go(redo); if (k === 'd') return go(duplicate); if (k === 'c' && selected()) return go(copy); if (k === 'g' && !sector()) return go(e.shiftKey ? () => { if (canUngroup()) ungroup(); } : group); if (k === 'a') return go(() => selectAll(S.scene.objects.filter(o => !o.parent).map(o => o.id))); if (k === 'v') return go(paste); return; }
  const posing = S.tab === '#assets' && ed.view.host.parentElement !== ed.viewBox; if ((S.tab !== 'viewport' && !posing) || ed.view.mode === 'fly' || (posing && !'werf'.includes(k))) return;
  if (sector()) { const t = { w: 'translate', r: 'room', c: 'poly', p: 'portal' }[k]; if (t) return setTool(t); if (k === 'escape') { if (!ed.view.cancel()) { if (S.tool !== 'translate') setTool('translate'); else select(null); } return; } if (k === 'enter' && S.tool === 'poly') return ed.view.closePoly(); if (k !== 'delete' && k !== 'f') return; }
  if (k === 'delete') go(remove); else if (k === 'f') ed.view.focus(); else if (k === 'w') setTool('translate'); else if (k === 'e') setTool('rotate'); else if (k === 'r') setTool('scale'); else if (k === 'escape') select(null);
});
if (files.desktop) import('@tauri-apps/api/window').then(({ getCurrentWindow }) => { const w = getCurrentWindow(); w.onCloseRequested(async e => { if (S.dirty && ed) { e.preventDefault(); if (await leave()) w.destroy(); } }); });
else addEventListener('beforeunload', e => { if (S.dirty && ed) e.preventDefault(); });
window.atera = { S, commit, get ed() { return ed; }, get player() { return player; }, get problems() { return problems; } };
home(); applyPrefs();
if (files.desktop && prefs.reopen) autosave.kept().then(k => { const r = files.recents()[0]; if (!k && r && !ed) openPath(r.path); });
