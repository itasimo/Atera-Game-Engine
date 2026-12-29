// Cameras in the editor: their Details, where they are drawn, and the shots of a cutscene.
import { h } from './dom.js';
import { S, commit, emit, newId, uniqueName } from './state.js';
import { check, choose, sec, note, button, number, field, remove } from './fields.js';
import { sortable } from './drag.js';
import { num } from './dom.js';
import { actionList } from './parts.js';
import { mainOf, VIEWS, full, follows, newCamera, poseOf, fromView, aim, filmOf, filmAt } from '../engine/camera.js';

const sector = () => S.scene.type === 'sector', R = v => Math.round(v * 100) / 100, save = () => { commit(); emit('details'); };
const fovOf = () => S.scene.settings?.camera?.fov || (sector() ? 80 : 75);
/** The shot of a cutscene that is being changed in a view. */
export const shotOf = (o, view) => view?.point?.shot && view.point.id === o.id && o.camera.shots[view.point.i] ? view.point.i : 0;
/** Where a camera is drawn: { x, y, z, yaw, pitch, fov }. */
export function placeOf(o, view) {
  const p = poseOf(o, S.scene.objects, sector(), fovOf()); if (o.camera.view !== 'scene') return p; const s = o.camera.shots?.[shotOf(o, view)]; return s ? towards(o, { ...p, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, fov: +s.fov || fovOf() }) : p;
}
/** The camera object that a level begins with, if there is one. */
export const startsWith = objects => { const l = objects.filter(o => o.camera && o.camera.view !== 'scene' && (o.camera.main || o.camera.start !== false)); return l.find(o => !o.camera.main) || l[0]; };
/** A camera that goes with somebody is under them in the Outliner, also when it follows them in its own way. */
export const goesWith = o => o.camera && follows(o.camera) ? o.camera.target || null : null;
/** Leave who it follows: it stays where it is now. */
export function letGo(o, view) { const v = placeOf(o, view), { fov, start } = o.camera; Object.assign(o, { x: R(v.x), y: R(v.y), z: R(v.z), rx: R(v.pitch), ry: R(v.yaw) }); o.camera = { ...newCamera('fixed', sector()).camera, target: '', start, ...(fov && { fov }) }; }
const targetOf = o => S.scene.objects.find(q => q.id === o.camera.target), towards = (o, p) => aim(p, full(o.camera, sector()), targetOf(o));
/** Put a camera where v is: { x, y, z, yaw, pitch }. What this changes depends on the kind of camera. */
export function putCamera(o, v, view) {
  const c = o.camera, t = targetOf(o), at = { x: R(v.x), y: R(v.y), z: R(v.z) };
  if (c.view === 'scene') { const s = c.shots[shotOf(o, view)]; if (s) Object.assign(s, at, { yaw: R(v.yaw), pitch: R(v.pitch) }); }
  else if (follows(c) && t) { const r = fromView(full(c, sector()), t, v); Object.assign(c, r.camera); o.rx = r.rx; o.ry = r.ry; } else Object.assign(o, at, { ry: R(v.yaw), rx: R(v.pitch) });
}
/** The cutscene of a camera, to play it in the view: seconds → place. */
export function filmFor(o) { const f = filmOf(full(o.camera, sector()), fovOf()); return f.rows.length > 1 && { seconds: f.seconds, at: t => towards(o, filmAt(f, t)) }; }

const shot = (v, more) => ({ x: R(v.x), y: R(v.y), z: R(v.z), yaw: R(v.yaw), pitch: R(v.pitch), seconds: 2, wait: 0, ...more });
const others = o => S.scene.objects.filter(q => q !== o && !q.zone && !q.camera);
export const cameraItems = view => [{ title: 'Cameras' }, ...Object.entries(VIEWS).filter(([, v]) => !(sector() && v[1])).map(([k, [label]]) => ({ label: `${label === 'Cutscene' ? label : 'Camera: ' + label.toLowerCase()}`, icon: k === 'scene' ? 'film' : 'camera', run: () => addCamera(k, view()) }))];
export function addCamera(kind, view) {
  const { objects } = S.scene, was = objects.find(o => o.id === S.sel), flat = sector(), n = newCamera(kind, flat), v = view.view(), who = others(null), p = [was, who.find(o => o.name === 'Player'), who.find(o => o.tag === 'Player')].find(o => o && who.includes(o));
  const o = { id: newId(), name: uniqueName(kind === 'scene' ? 'Cutscene' : 'Camera'), tag: '', x: R(v.x), y: R(v.y), z: R(v.z), rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, solid: false, visible: true, scripts: [], ...(flat ? { picture: 'none' } : { mesh: 'empty', color: '#4fc3ff', mobility: 'movable', layer: 1 }), ...n };
  if (follows(o.camera)) o.camera.target = p?.id || ''; if (kind === 'fixed') Object.assign(o, { ry: R(v.yaw), rx: R(v.pitch) }); if (kind === 'scene') o.camera.shots = [shot(v)];
  // one that follows somebody takes over from the camera that every level has; next to another one, it waits to be used
  const main = mainOf(objects); if (main && follows(o.camera)) main.camera.start = false; if (kind !== 'scene' && objects.some(q => q.camera && q.camera.view !== 'scene' && q.camera.start !== false)) o.camera.start = false; objects.push(o); S.sel = o.id; commit(); emit('select');
}

export function cameraSection(o, view) {
  const flat = sector(), c = Object.assign(o.camera, full(o.camera, flat)), scene = c.view === 'scene', fol = follows(c), put = (k, v) => { c[k] = v; commit(o.id + 'camera' + k); }, now = (k, v) => { c[k] = v; save(); }, ang = (k, l) => number(l, o[k] || 0, v => { o[k] = v; commit(o.id + k); }, { step: 5 }), seen = !flat;
  const list = Object.entries(VIEWS).filter(([k, v]) => !(flat && v[1]) || k === c.view).map(([k, v]) => [k, v[0]]);
  const kind = choose('Kind', c.view, list, v => { const n = newCamera(v, flat), { target, fov } = c; Object.assign(o, n); o.camera = { ...n.camera, target: target || '', ...(fov && { fov }), start: v !== 'scene' && !scene ? c.start : n.camera.start }; if (v !== 'fixed') delete o.parent; if (v === 'scene') o.camera.shots = [shot(view.view())]; if (follows(o.camera) && !target) o.camera.target = others(o).find(q => q.name === 'Player')?.id || ''; view.point = null; save(); });
  const who = choose(fol ? 'Follows' : 'Looks at', c.target || '', [['', fol ? 'Choose…' : scene ? 'Where each shot looks' : 'Straight ahead'], ...others(o).map(q => [q.id, q.name])], v => now('target', v)), fov = number('Field of view', c.fov || fovOf(), v => { if (c.main) { delete c.fov; S.scene.settings.camera.fov = v; commit(o.id + 'fov'); } else put('fov', v); }, { step: 5, min: 20, max: 120 }), use = `camera.from($"${o.name}", 1)`;
  if (!scene) return [sec('Camera', kind, who, c.target || fol ? null : note('Turn it with the rotation above.'), c.main ? note(flat ? 'The camera of the level. Scripts move it with camera.x and the like. To keep it on the player without scripts, choose First person or Third person.' : 'The camera of the level. Scripts move it with camera.x, camera.follow() and the like, or as an object: attach it to the player, detach it for a scene, and attach it again.') : null, check('At the start of the level', c.start !== false, v => { if (v) for (const q of S.scene.objects) if (q !== o && q.camera && q.camera.view !== 'scene') q.camera.start = false; now('start', v); }), fov, !fol && c.target ? number('Aims above', c.aim || 0, v => put('aim', v), { step: 0.25 }) : null,
    seen ? note(button('Look from this view', () => { putCamera(o, view.view(), view); save(); }, 'camera', fol && !c.target)) : null, note(`Another camera takes over with the action "Change camera" of a trigger, or in a script: ${use}. The number is the seconds it takes to glide there.`)),
  fol && sec('Where it is', c.view === 'first' ? null : number('Distance', c.distance, v => put('distance', v), { min: 0 }), number('Height', c.height, v => put('height', v), { step: 0.1 }), number('To the side', c.side, v => put('side', v), { step: 0.1 }), ang('rx', 'Up and down'), ang('ry', 'Around'), check('Turns with who it follows', c.turn, v => now('turn', v)), number('Follows softly', c.smooth, v => put('smooth', v), { step: 1, min: 0, max: 60 }), note('0: always exactly there. From 1, slow, to 20, almost at once.'), c.view === 'first' ? null : check('Walls stop it', c.walls, v => put('walls', v))),
  fol && sec('The player turns it', choose('With', c.control || '', [['', 'Nothing'], ['arrows', 'The arrow keys'], ['mouse', 'The mouse, near the borders'], ['drag', 'The mouse, dragging']], v => now('control', v)), ...(c.control ? [number('Speed', c.speed ?? 120, v => put('speed', v), { step: 10, min: 1 }), check('Who it follows turns too', !!c.face, v => put('face', v))] : []))];
  const at = shotOf(o, view), go = i => { view.point = { id: o.id, shot: true, i }; view.sync?.(); view.draw?.(); emit('details'); }, film = c.shots.length > 1 ? filmFor(o) : null;
  const card = (s, i) => { const set = (k, v) => { s[k] = v; commit(o.id + 'shot' + i + k); }, head = h('header', {}, button(`Shot ${i + 1}`, () => go(i), 'camera'), h('span.grow'), remove('Remove shot ' + (i + 1), () => { c.shots.splice(i, 1); view.point = null; save(); }));
    return sortable(h('div.scr' + (i === at ? '.on' : ''), {}, head, i === at ? [field('Location', h('div.v3', {}, ['x', 'y', 'z'].map(k => num(s[k], v => set(k, v), { step: 0.25, axis: k, label: `Shot ${i + 1} ${k.toUpperCase()}` })))), c.target ? null : number('Direction', s.yaw, v => set('yaw', v), { step: 5 }), c.target ? null : number('Up and down', s.pitch, v => set('pitch', v), { step: 5 }), number('Field of view', s.fov || c.fov || fovOf(), v => set('fov', v), { step: 5, min: 20, max: 120 })] : null,
      i ? check('Cut (jumps there)', !!s.cut, v => { set('cut', v); emit('details'); }) : null, i && !s.cut ? number('Gets there in', s.seconds, v => set('seconds', v), { step: 0.25, min: 0.1 }) : null, number('Stays there', s.wait || 0, v => set('wait', v), { step: 0.25, min: 0 }), seen && i === at ? note(button('Set from this view', () => { putCamera(o, view.view(), view); save(); }, 'camera')) : null), 'shots' + o.id, c.shots, i, () => { view.point = null; save(); }, head); };
  return [sec('Cutscene', kind, who, c.target ? number('Aims above', c.aim || 0, v => put('aim', v), { step: 0.25 }) : null, check('Begins with the level', !!c.start, v => put('start', v)), check('The game waits', c.pause, v => put('pause', v)), check('Black bars', c.bars, v => put('bars', v)), check('Smooth movement', c.smooth !== false, v => put('smooth', v)), choose('Skipped with', c.skip || '', [['', 'Nothing'], ['space', 'Space'], ['enter', 'Enter'], ['e', 'E']], v => put('skip', v)), number('Glides in', c.blend, v => put('blend', v), { step: 0.25, min: 0 }), number('Glides back', c.back, v => put('back', v), { step: 0.25, min: 0 })),
    sec('Shots', ...c.shots.map(card), note(button(seen ? 'Add shot from this view' : 'Add shot', () => { const l = c.shots.at(-1), v = view.view(); c.shots.push(shot(seen || !l ? v : { ...l, x: l.x + 2 })); view.point = { id: o.id, shot: true, i: c.shots.length - 1 }; save(); }, 'plus'), ' ', seen && film ? button(view.playing ? 'Stop' : `Play (${film.seconds.toFixed(1)} s)`, () => { view.playFilm(view.playing ? null : o); emit('details'); }, view.playing ? 'stop' : 'play') : null),
      note(seen ? 'Fly to where the camera has to be, then add a shot. The points can be dragged and turned in the view.' : 'The points can be dragged on the map: the height and the direction are here. Press Play to see it.')),
    sec('When it ends', ...actionList(c.then ||= [], { empty: 'The camera goes back to the one before.' }), note(`A trigger starts it with the action "Play or stop a cutscene". In a script: $"${o.name}".startCutscene(), .stopCutscene().`))];
}
