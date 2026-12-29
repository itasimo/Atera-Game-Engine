// Projects on disk, for the MCP server: open, change, save. Everything goes through here, so that a project stays one the editor can open.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname, extname, basename } from 'node:path';
import * as T from '../src/engine/templates.js'; import { campGame } from '../src/engine/camp.js'; import { storyGame } from '../src/engine/story.js'; import { vaultGame, blankLevel } from '../src/sector/levels.js';
import { PRIMITIVES, parseObj } from '../src/engine/meshes.js'; import { DEFAULT_SETTINGS, DEFAULT_LIGHT } from '../src/engine/bake.js'; import { SECTOR_SETTINGS, NEW_ROOM } from '../src/sector/bake.js';
import { PARTICLES, NEW_PARTICLES, preset } from '../src/engine/particles.js'; import { PATTERNS, PICTURES, TEXELS } from '../src/sector/textures.js'; import { NEW_MOTION, NEW_TRIGGER, NEW_COLORS } from '../src/engine/components.js';
import { VIEWS, newCamera } from '../src/engine/camera.js'; import { NEW_ZONE } from '../src/engine/zones.js'; import { NEW_HUES } from '../src/engine/hues.js'; import { character } from '../src/engine/character.js'; import { MOVER } from '../src/engine/story.js'; import { NEW_SCREEN, PARTS } from '../src/engine/screens.js'; import { migrate } from '../src/engine/world.js';
import { parseAteraScript } from '../src/lang/aterascript.js'; import { checkTypes } from '../src/lang/types.js'; import { fewColors } from '../src/editor/images.js'; import { Links } from '../src/editor/links.js'; import { decodePng, resize, pngOf } from './raster.mjs';

export const TEMPLATES = { blank: T.blankGame, coin: T.coinGame, story: storyGame, camp: campGame, lava: T.lavaGame, village: T.villageGame, arena: T.arenaGame, house: T.houseGame, 'sector-blank': blankLevel, vault: vaultGame };
export const oops = m => { throw new Error(m); };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v), newId = () => 'o' + Math.random().toString(36).slice(2, 9);
/** Change only what is given; null takes a value away. */
export function merge(into, from) { const out = { ...into }; for (const [k, v] of Object.entries(from || {})) { if (['__proto__', 'constructor', 'prototype'].includes(k)) continue; if (v === null) delete out[k]; else out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v; } return out; }

// ---------------------------------------------------------------- files
const past = new Map(); // path → what the file had before each change, in this session
export function pathOf(p, ext = '.atera') { if (typeof p !== 'string' || !p.trim()) oops('A path is needed'); const f = resolve(p); if (extname(f).toLowerCase() !== ext) oops(`${basename(f)}: the name of the file must end in ${ext}`); return f; }
export function open(p) {
  const f = pathOf(p); if (!existsSync(f)) oops(`${f} does not exist. Use create_project to make it`); let s; try { s = JSON.parse(readFileSync(f, 'utf8')); } catch { oops(`${f} is not a readable project`); }
  if (!['polygon', 'sector'].includes(s?.type) || !Array.isArray(s.objects) || s.type === 'sector' && !Array.isArray(s.map?.rooms)) oops(`${f} is not an Atera project`); return ready(s);
}
function ready(s) { s.assets = { scripts: {}, meshes: {}, sounds: {}, textures: {}, images: {}, prefabs: {}, materials: {}, videos: {}, skies: {}, ...s.assets }; s.screens ||= []; if (s.type === 'sector') { s.map.portals ||= []; for (const r of s.map.rooms) r.id ||= 'r' + newId(); } for (const o of s.objects) o.id ||= newId(); return migrate(s); }
/** Written in a second file first: a project is never left half written. */
export function writeSafe(f, data) { mkdirSync(dirname(f), { recursive: true }); const t = f + '.new'; try { writeFileSync(t, data); renameSync(t, f); } catch (e) { rmSync(t, { force: true }); throw e; } }
export function save(p, project) { const f = pathOf(p), was = existsSync(f) ? readFileSync(f) : null, l = past.get(f) || []; l.push(was); if (l.length > 30) l.shift(); past.set(f, l); writeSafe(f, JSON.stringify(project)); }
export function undo(p) { const f = pathOf(p), l = past.get(f); if (!l?.length) oops('Nothing to undo: only the changes made by this server since it started can be undone'); const was = l.pop(); if (!was) { l.push(was); oops('This file was made by this server: before it there was nothing'); } writeSafe(f, was); return l.length; }
export function create(p, template, name) { const f = pathOf(p), make = Object.hasOwn(TEMPLATES, template) ? TEMPLATES[template] : oops(`There is no template "${template}": ${Object.keys(TEMPLATES).join(', ')}`); if (existsSync(f)) oops(`${f} is already there: choose another name`); const s = ready(make()); s.name = name || basename(f, '.atera'); save(f, s); return s; }

// ---------------------------------------------------------------- levels
export const levelNames = s => s.levels?.map(l => l.name) || ['Level 1'];
/** The part of the project where the objects of a level are: the open one is the project itself. */
export function level(s, which) {
  if (which === undefined || which === null || which === '') return s; const names = levelNames(s), i = typeof which === 'number' ? which - 1 : names.indexOf(which); if (!names[i]) oops(`There is no level "${which}": ${names.map((n, k) => `${k + 1} ${n}`).join(', ')}`);
  return !s.levels || i === (s.level ?? 0) ? s : s.levels[i].data;
}
/** Names, ids, "tag:Coin", or with a * for any letters. */
export function find(list, match, what) {
  const out = new Set(); for (const m of [match].flat()) {
    const tag = /^tag:(.*)$/.exec(m), re = String(m).includes('*') ? new RegExp('^' + String(m).split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$') : null, hit = list.filter(o => tag ? o.tag === tag[1] : re ? re.test(o.name) : o.name === m || o.id === m); if (!hit.length) oops(`There is no ${what} "${m}"`); hit.forEach(o => out.add(o));
  } return [...out];
}

// ---------------------------------------------------------------- objects
const BOTH = ['id', 'name', 'tag', 'x', 'y', 'z', 'ry', 'sx', 'sy', 'solid', 'visible', 'scripts', 'vars', 'picture', 'glow', 'castShadow', 'atStart', 'copies', 'rx', 'light', 'particles', 'sound', 'motion', 'trigger', 'colors', 'machine', 'area', 'hiddenInEditor', 'camera'];
const KNOWN = { polygon: new Set([...BOTH, 'mesh', 'rz', 'sz', 'color', 'texture', 'textureSize', 'overrideColor', 'doubleSided', 'mobility', 'layer', 'bake', 'maxFace', 'material', 'parent', 'clips', 'zone', 'prefab', 'part']), sector: new Set([...BOTH, 'sz']) };
const LOOK = ['color', 'texture', 'textureSize', 'glow', 'doubleSided'];
const learn = s => { const k = KNOWN[s.type]; for (const d of [s, ...(s.levels || []).map(l => l.data).filter(Boolean)]) for (const o of d.objects) for (const n in o) k.add(n); return k; };
const HEX = /^#[0-9a-f]{6}$/i, hexOk = (v, k) => HEX.test(v) || oops(`${k} must be a color like #ff8800, not ${JSON.stringify(v)}`);
/** Short ways of writing: pos, rot and size as lists, the name of a kind of particles, scripts by name. */
function widen(o, s, all) {
  const { pos, rot, size, ...q } = o, three = (l, ks, n) => { if (!Array.isArray(l) || l.length !== ks.length || !l.every(Number.isFinite)) oops(`${n} needs ${ks.length} numbers`); ks.forEach((k, i) => { q[k] = l[i]; }); }, flat = s.type === 'sector';
  if (pos) three(pos, ['x', 'y', 'z'], 'pos'); if (rot !== undefined) { if (flat) q.ry = typeof rot === 'number' ? rot : rot.at(-1); else three(rot, ['rx', 'ry', 'rz'], 'rot'); } if (size) three(size, flat ? ['sx', 'sy'] : ['sx', 'sy', 'sz'], 'size');
  if (typeof q.particles === 'string') q.particles = { preset: q.particles }; if (q.particles) { const { preset: k, ...rest } = q.particles; if (k && !PARTICLES[k]) oops(`There are no particles called "${k}": ${Object.keys(PARTICLES).join(', ')}`); q.particles = { ...(k ? preset(k) : {}), ...rest }; }
  if (q.scripts) q.scripts = q.scripts.map(x => { const r = typeof x === 'string' ? { asset: x, props: {} } : { props: {}, ...x }; if (!s.assets.scripts[r.asset]) oops(`There is no script "${r.asset}": write it first with write_script`); return r; });
  if (q.material) { const m = s.assets.materials[q.material] || oops(`There is no material "${q.material}": ${Object.keys(s.assets.materials).join(', ') || 'none yet'}`); for (const k of LOOK) q[k] = m[k] || null; q.color ||= '#c8ccd2'; if (!m.texture) q.overrideColor = true; }
  if (q.parent) q.parent = find(all, q.parent, 'object')[0].id;
  for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz']) if (q[k] !== undefined && !Number.isFinite(q[k])) oops(`${k} must be a number`);
  if (q.color) hexOk(q.color, 'color'); if (q.mesh && !['empty', 'sprite'].includes(q.mesh) && !PRIMITIVES[q.mesh] && !s.assets.meshes[q.mesh]) oops(`There is no mesh "${q.mesh}": ${[...Object.keys(PRIMITIVES), 'sprite', 'empty', ...Object.keys(s.assets.meshes)].join(', ')}`);
  if (q.mobility && !['static', 'movable'].includes(q.mobility)) oops('mobility is "static" or "movable"'); if (q.texture && !PATTERNS[q.texture] && !s.assets.textures[q.texture]) oops(`There is no texture "${q.texture}": ${[...Object.keys(PATTERNS), ...Object.keys(s.assets.textures)].join(', ')}`);
  if (q.picture && !['none', 'button'].includes(q.picture) && !PICTURES[q.picture] && !s.assets.images[q.picture]) oops(`There is no picture "${q.picture}": ${[...Object.keys(PICTURES), ...Object.keys(s.assets.images)].join(', ')}`); if (q.sound?.name && !s.assets.sounds[q.sound.name]) oops(`There is no sound "${q.sound.name}"`);
  if (q.motion?.target) q.motion = { ...q.motion, target: find(all, q.motion.target, 'object')[0].id };
  if (q.camera) { const v = q.camera.view; if (v && !VIEWS[v]) oops(`camera.view can be: ${Object.keys(VIEWS).join(', ')}`); if (q.camera.target) q.camera = { ...q.camera, target: find(all, q.camera.target, 'object')[0].id }; }
  const k = learn(s), odd = Object.keys(q).filter(n => !k.has(n)); if (odd.length) oops(`An object has no "${odd.join('", "')}". It can have: ${[...k].sort().join(', ')}. Values of your own go in vars: [{ name, type: "number", value }]`); return q;
}
const DEFAULTS = { light: DEFAULT_LIGHT, particles: NEW_PARTICLES, motion: NEW_MOTION, trigger: NEW_TRIGGER, colors: NEW_COLORS, zone: NEW_ZONE, sound: { loop: true, range: 16, volume: 100, start: 'auto' } };
const parts = (q, was = {}, flat = false) => { if (isObj(q.camera) && !was.camera) { const n = newCamera(q.camera.view || 'third', flat); if (n.rx && q.rx === undefined) q.rx = n.rx; q.camera = { ...n.camera, ...q.camera }; } for (const k in DEFAULTS) if (isObj(q[k]) && !was[k]) q[k] = { ...structuredClone(DEFAULTS[k]), ...q[k] }; return q; };
const unique = (list, name) => { const names = new Set(list.map(o => o.name)); if (!names.has(name)) return name; const b = name.replace(/ \d+$/, ''); let i = 2; while (names.has(`${b} ${i}`)) i++; return `${b} ${i}`; };
const rect = r => { const { rect: a, ...q } = r; if (a) { if (!Array.isArray(a) || a.length !== 4 || !a.every(Number.isFinite) || a[2] <= 0 || a[3] <= 0) oops('rect is [x, z, width, depth]'); const [x, z, w, d] = a; q.points = [[x, z], [x + w, z], [x + w, z + d], [x, z + d]]; } if (q.points && (!Array.isArray(q.points) || q.points.length < 3 || !q.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))) oops('points is a list of at least three corners [x, z]'); return q; };
function roomOk(q, s) { for (const k of ['floorColor', 'ceilingColor', 'wallColor']) if (q[k]) hexOk(q[k], k); if (q.wall && !PATTERNS[q.wall] && !s.assets.textures[q.wall]) oops(`There is no texture "${q.wall}": ${[...Object.keys(PATTERNS), ...Object.keys(s.assets.textures)].join(', ')}`); const odd = Object.keys(q).filter(k => !['id', 'name', 'points', ...Object.keys(NEW_ROOM), 'floorTexture', 'ceilingTexture', 'zone'].includes(k)); if (odd.length) oops(`A room has no "${odd.join('", "')}"`); return q; }

/** What can be added, changed and removed: how to find the list, make one and check a change. */
const lists = {
  object: { of: d => d.objects, make(q, s, d) {
    if (q.character) { const { pos, name, shirt, trousers, skin } = { ...q.character, ...q }; s.assets.scripts['Character.as'] ??= MOVER; const l = character(newId, { ...(name && { name: unique(d.objects, name) }), ...(pos && { pos }), ...(shirt && { shirt }), ...(trousers && { trousers }), ...(skin && { skin }), script: 'Character.as' }); d.objects.push(...l); return l[0]; }
    if (q.prefab) { if (!s.assets.prefabs[q.prefab]) oops(`There is no prefab "${q.prefab}": ${Object.keys(s.assets.prefabs).join(', ') || 'none yet'}`); const v = { assets: s.assets, objects: d.objects }, id = new Links(newId).place(v, q.prefab, q.pos || [q.x || 0, q.y || 0, q.z || 0], unique(d.objects, q.name || q.prefab)); d.objects = v.objects; return d.objects.find(o => o.id === id); }
    const w = merge({}, parts(widen(q, s, d.objects), {}, s.type === 'sector')), flat = s.type === 'sector', P = PICTURES[w.picture], plain = w.light || w.particles || w.trigger || w.zone || w.camera, base = flat ? { picture: 'none', x: 0, y: 0, z: 0, ry: 0, sx: P?.size[0] ?? (plain ? 1 : 0.8), sy: P?.size[1] ?? (plain ? 1 : 1.7), solid: false, visible: true, scripts: [] }
      : { mesh: w.picture ? 'sprite' : plain ? 'empty' : 'cube', x: 0, y: 0, z: 0, rx: w.light?.type === 'spot' ? -90 : 0, ry: 0, rz: 0, sx: P?.size[0] ?? 1, sy: P?.size[1] ?? 1, sz: P?.size[0] ?? 1, color: '#c8ccd2', mobility: 'static', solid: false, visible: true, layer: 1, scripts: [] };
    const o = { id: newId(), name: '', tag: '', ...base, ...w }; o.name = unique(d.objects, w.name || (w.picture && P?.label) || (w.particles && 'Emitter') || (w.light && 'Lamp') || (w.camera && (w.camera.view === 'scene' ? 'Cutscene' : 'Camera')) || (w.trigger && 'Trigger') || PRIMITIVES[o.mesh]?.label || 'Object'); d.objects.push(o); return o;
  }, change: (q, o, s, d) => parts(widen(q, s, d.objects.filter(x => x !== o)), o, s.type === 'sector'), drop(d, l) { const gone = new Set(l.map(o => o.id)); for (let n = -1; n !== gone.size;) { n = gone.size; for (const o of d.objects) if (gone.has(o.parent)) gone.add(o.id); } d.objects = d.objects.filter(o => !gone.has(o.id)); return gone.size; } },
  room: { of: d => d.map?.rooms || oops('Rooms are only in Sector 3D projects'), make(q, s, d) { const l = lists.room.of(d), r = { id: 'r' + newId(), ...NEW_ROOM, ...roomOk(rect(q), s) }; if (!r.points) oops('A room needs rect: [x, z, width, depth] or points'); r.name = unique(l, q.name || 'Room'); l.push(r); return r; }, change: (q, r, s) => roomOk(rect(q), s), drop(d, l) { d.map.rooms = d.map.rooms.filter(r => !l.includes(r)); d.map.portals = d.map.portals.filter(p => !l.some(r => r.id === p.room)); return l.length; } },
  portal: { of: d => d.map?.portals || oops('Portals are only in Sector 3D projects'), make(q, s, d) { const l = lists.portal.of(d), r = find(d.map.rooms, q.room, 'room')[0], p = { open: true, ...q, room: r.id, name: unique(l, q.name || 'Portal') }; if (!Number.isInteger(p.wall) || !r.points[p.wall]) oops(`wall is the number of a wall of ${r.name}, from 0 to ${r.points.length - 1}: wall 0 goes from the first corner to the second`); l.push(p); return p; }, change: (q, p, s, d) => q.room ? { ...q, room: find(d.map.rooms, q.room, 'room')[0].id } : q, drop(d, l) { d.map.portals = d.map.portals.filter(p => !l.includes(p)); return l.length; } },
  screen: { all: true, of: s => s.screens, make(q, s) { const r = { id: newId(), ...structuredClone(NEW_SCREEN), ...q, name: unique(s.screens, q.name || 'Screen') }; r.items = items(r.items); s.screens.push(r); return r; }, change: q => q.items ? { ...q, items: items(q.items) } : q, drop(s, l) { s.screens = s.screens.filter(x => !l.includes(x)); return l.length; } }
};
const items = l => l.map((p, i) => { if (!PARTS[p.type]) oops(`A part of a screen can be: ${Object.keys(PARTS).join(', ')}`); return { id: newId(), name: `${PARTS[p.type][0]} ${i + 1}`, x: 0, y: 0, ...structuredClone(PARTS[p.type][1]), ...p }; });
// what is kept by name in the assets
const byName = { script: 'scripts', texture: 'textures', mesh: 'meshes', sound: 'sounds', image: 'images', video: 'videos', material: 'materials', sky: 'skies' };
export const KINDS = [...Object.keys(lists), 'level', ...Object.keys(byName)];

export function add(s, kind, list, which) {
  if (!Array.isArray(list) || !list.length) oops('items is a list with at least one thing'); const L = lists[kind];
  if (L) { const d = L.all ? s : level(s, which); return list.map(q => L.make(isObj(q) ? q : oops('Each item is an object'), s, d)); }
  if (kind === 'level') return list.map(q => {
    s.levels ||= [{ id: 'l1', name: 'Level 1', data: null }]; s.level ??= 0; const g = ready((s.type === 'sector' ? blankLevel : T.blankGame)()); for (const [n, src] of Object.entries(g.assets.scripts)) s.assets.scripts[n] ??= src;
    const l = { id: 'l' + newId(), name: unique(s.levels, q.name || `Level ${s.levels.length + 1}`), data: { objects: g.objects, settings: g.settings, ...(g.map && { map: g.map }) } }; s.levels.push(l); return l;
  });
  if (kind === 'texture') return list.map(q => {
    const { name, ...t } = q; if (!name) oops('A texture needs a name'); if (PATTERNS[name]) oops(`"${name}" is already the name of a ready-made texture`); if (t.colors) { t.colors.forEach(c => hexOk(c, 'colors')); s.assets.textures[name] = { ...NEW_HUES, ...t }; return { name }; }
    const { palette, rows, size = 2, fps } = t, read = l => { if (!Array.isArray(l) || !l.length || !l.every(r => typeof r === 'string' && r.length === l[0].length)) oops('rows is a list of lines of the same length, one letter for each pixel'); return Array.from({ length: TEXELS ** 2 }, (_, i) => { const c = l[Math.floor(Math.floor(i / TEXELS) * l.length / TEXELS)][Math.floor(i % TEXELS * l[0].length / TEXELS)]; return palette?.[c] ? (hexOk(palette[c], c), palette[c].toLowerCase()) : oops(`The letter "${c}" is not in the palette`); }); };
    if (!rows) oops('A texture needs colors (one that changes color), or palette and rows (pixels)'); const frames = (Array.isArray(rows[0]) ? rows : [rows]).map(read); s.assets.textures[name] = { size, pixels: frames[0], ...(frames.length > 1 && { frames, fps: fps || 8 }) }; return { name };
  });
  if (kind === 'sky' || kind === 'material') return list.map(({ name, ...q }) => { if (!name) oops(`A ${kind} needs a name`); s.assets[byName[kind]][name] = q; return { name }; });
  return oops(`${kind} cannot be added this way: use ${kind === 'script' ? 'write_script' : 'import_file'}`);
}
export function update(s, kind, match, set, which) {
  if (!isObj(set)) oops('set says what to change'); const L = lists[kind]; if (L) { const d = L.all ? s : level(s, which), l = L.of(d), hit = find(l, match, kind), links = kind === 'object' && s.type === 'polygon' ? new Links(newId) : null, view = d === s ? s : { assets: s.assets, objects: d.objects }; links?.reset(view); if (set.name && hit.length > 1) oops('Only one at a time can be renamed'); if (set.id) oops('The id cannot change'); for (const o of hit) { const r = merge(o, L.change(structuredClone(set), o, s, d)); if (set.name && set.name !== o.name) r.name = unique(l.filter(x => x !== o), set.name); for (const k in o) delete o[k]; Object.assign(o, r); }
    // as in the editor: what is attached follows, and the copies of a prefab stay the same
    if (links) { links.follow(view); links.sync(view, () => [s, ...(s.levels || []).map(l => l.data).filter(Boolean)]); } return hit; }
  if (kind === 'level') { const l = find(s.levels || oops('This project has one level'), match, 'level'); if (Object.keys(set).join() !== 'name' || l.length > 1) oops('Only the name of a level can change here'); l[0].name = set.name; return l; }
  if (kind === 'script') oops('Use write_script'); const A = s.assets[byName[kind]] || oops(`Unknown kind "${kind}"`); return [match].flat().map(n => { if (!A[n]) oops(`There is no ${kind} "${n}"`); A[n] = merge(A[n], set); return { name: n }; });
}
export function remove(s, kind, match, which) {
  const L = lists[kind]; if (L) { const d = L.all ? s : level(s, which); return L.drop(d, find(L.of(d), match, kind)); }
  if (kind === 'level') { const hit = find(s.levels || oops('This project has one level'), match, 'level'), open = s.levels[s.level ?? 0]; if (hit.includes(open)) oops(`"${open.name}" is the level that is open in the editor: it cannot be removed from here`); s.levels = s.levels.filter(l => !hit.includes(l)); s.level = s.levels.indexOf(open); return hit.length; }
  const A = s.assets[byName[kind]] || oops(`Unknown kind "${kind}"`), names = [match].flat(); for (const n of names) { if (!A[n]) oops(`There is no ${kind} "${n}"`); if (kind === 'script') { const by = all(s).filter(o => o.scripts?.some(x => x.asset === n)).map(o => o.name); if (by.length) oops(`${n} is still used by ${by.slice(0, 5).join(', ')}`); } delete A[n]; } return names.length;
}
export const all = s => [s, ...(s.levels || []).map(l => l.data).filter(Boolean)].flatMap(d => d.objects);

export function writeScript(s, name, source, attach, which, props = {}) {
  if (!/\.as$/.test(name)) name += '.as'; let wrong = null; try { parseAteraScript(source); } catch (e) { wrong = `${name}:${e.line || 1}:${e.column || 0}: ${e.message}`; }
  const fresh = !s.assets.scripts[name]; s.assets.scripts[name] = source; if (!wrong) { const p = checkTypes(s.assets.scripts).find(q => q.unit === name); if (p) wrong = `${name}:${p.line}:${p.column}: ${p.message}`; } let on = []; if (attach?.length) { on = find(level(s, which).objects, attach, 'object'); for (const o of on) { o.scripts ||= []; const has = o.scripts.find(x => x.asset === name); if (has) has.props = { ...has.props, ...props }; else o.scripts.push({ asset: name, props }); } }
  return { name, fresh, wrong, on };
}
const SETS = { polygon: DEFAULT_SETTINGS, sector: SECTOR_SETTINGS };
export function settings(s, { settings: set, world, touch, name }, which) {
  const D = SETS[s.type]; if (set) { const { render, ...rest } = set, odd = Object.keys(rest).filter(k => !D[k] && k !== 'loading'); if (odd.length) oops(`There are no settings called "${odd.join('", "')}": ${Object.keys(D).join(', ')}`); const d = level(s, which); d.settings = merge(d.settings, rest); if (render) s.world = merge(s.world, { render }); }
  if (world) { const odd = Object.keys(world).filter(k => !['render', 'loading', 'intro', 'scripts'].includes(k)); if (odd.length) oops(`The world has no "${odd.join('", "')}"`); s.world = merge(s.world, world); } if (touch) s.touch = merge(s.touch || {}, touch); if (name) s.name = String(name);
}
export const defaultsOf = type => SETS[type];

/** A file from the disk becomes an asset. */
export function importFile(s, file, { as, name, mtl } = {}) {
  const f = resolve(file), ext = extname(f).toLowerCase().slice(1), n = name || basename(f, extname(f)); if (!existsSync(f)) oops(`${f} does not exist`); const b = readFileSync(f);
  if (ext === 'obj') { if (s.type === 'sector') oops('Sector 3D has no meshes'); if (PRIMITIVES[n] || n === 'empty' || n === 'sprite') oops(`"${n}" is the name of a ready-made mesh`); const m = parseObj(b.toString('utf8'), mtl ? readFileSync(pathOf(mtl, '.mtl'), 'utf8') : ''); s.assets.meshes[n] = m; return { kind: 'mesh', name: n, note: `${m.faces.length} faces after merging${m.faces.length > 900 ? '. Scratch draws about 700 visible faces at 30 FPS: use a simpler one' : ''}` }; }
  if (ext === 'as') { const r = writeScript(s, n, b.toString('utf8')); return { kind: 'script', name: r.name, note: r.wrong || '' }; }
  if (ext === 'wav') { if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF') oops('This is not a WAV file'); const rate = b.readUInt32LE(24), per = b.readUInt32LE(28); let data = b.length - 44; for (let o = 12; o + 8 < b.length; o += 8 + b.readUInt32LE(o + 4) + (b.readUInt32LE(o + 4) & 1)) if (b.toString('latin1', o, o + 4) === 'data') { data = Math.min(b.readUInt32LE(o + 4), b.length - o - 8); break; } s.assets.sounds[n] = { data: b.toString('base64'), format: 'wav', rate, samples: Math.round(data / (per || 1) * rate) }; return { kind: 'sound', name: n, note: `${(data / (per || 1)).toFixed(1)} seconds` }; }
  if (ext === 'png') {
    if (!['texture', 'picture', 'screen'].includes(as)) oops('For a PNG say what it is for: as "texture" (32 x 32 pixels on surfaces), "picture" (sprites and things) or "screen" (menus and skies)'); const p = decodePng(b);
    if (as === 'texture') { if (PATTERNS[n]) oops(`"${n}" is the name of a ready-made texture`); const q = resize(p, TEXELS, TEXELS), px = Array.from({ length: TEXELS ** 2 }, (_, i) => [0, 1, 2].map(k => q.px[i * 4 + k] * q.px[i * 4 + 3] / 255)); s.assets.textures[n] = { size: 2, pixels: fewColors(px) }; return { kind: 'texture', name: n, note: '32 x 32 pixels, 12 colors' }; }
    if (PICTURES[n] || n === 'none' || n === 'button') oops(`"${n}" is the name of a ready-made picture`); const k = Math.min(1, (as === 'screen' ? 480 : 160) / Math.max(p.w, p.h)), q = resize(p, Math.max(1, Math.round(p.w * k)), Math.max(1, Math.round(p.h * k))); s.assets.images[n] = { data: pngOf(q).toString('base64'), format: 'png', w: q.w, h: q.h }; return { kind: 'image', name: n, note: `${q.w} x ${q.h}` };
  }
  return oops('This server imports .obj, .png, .wav and .as files. For JPG, GIF, MP3 and videos use the editor');
}
