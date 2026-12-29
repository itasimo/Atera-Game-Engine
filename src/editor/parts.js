// Details of what an object does without code: movements, triggers, colors that change, state machines. And the lists of actions.
import { h, icon, menu, num } from './dom.js';
import { S, commit, emit, levels } from './state.js';
import { field, check, choose, pick, typed, text, number, note, button, remove, sec, colorInput } from './fields.js';
import { sortable } from './drag.js';
import { ACTIONS, NEW_BODY, NEW_SOUND, NEW_MOTION, NEW_TRIGGER, NEW_COLORS, newMachine } from '../engine/components.js';
import { SKIES } from '../engine/sky.js';
import { hueNames } from './textures.js';

const sector = () => S.scene.type === 'sector', redraw = () => emit('details'), save = () => { commit(); redraw(); };
export const zoneNames = () => sector() ? [...new Set(S.scene.map.rooms.map(r => r.zone).filter(Boolean))] : S.scene.objects.filter(o => o.zone).map(o => o.name);
export const skyNames = () => [...new Set([...Object.keys(S.scene.assets.skies || {}), ...Object.keys(SKIES)])];
const names = list => [['', 'Choose…'], ...list.map(n => [n, n])];

// ---------------------------------------------------------------- actions
const able = { motion: o => o.motion, colors: o => o.colors, animate: o => o.clips?.length, hum: o => o.sound, emit: o => o.particles, burst: o => o.particles, cutscene: o => o.camera?.view === 'scene' }, need = { cutscene: 'No cutscene in the scene yet: Add > Cutscene', emit: 'No particle emitter in the scene yet', burst: 'No particle emitter in the scene yet', motion: 'No object has a movement yet: add one in its Details', colors: 'Nothing has changing colors yet', animate: 'No object has animations', hum: 'No object has a sound yet: add one in its Details' };
/** `byName`: for what belongs to all the levels, where the objects are others but may have the same name. */
export function actionList(list, { byName = false, done = save, empty = 'Nothing happens yet.' } = {}) {
  const targets = a => { const ok = S.scene.objects.filter(able[a.do] || (() => true)).sort((x, y) => a.do === 'camera' ? !!(y.camera && y.camera.view !== 'scene') - !!(x.camera && x.camera.view !== 'scene') : 0), rooms = a.do === 'colors' && sector() ? S.scene.map.rooms.filter(r => r.colors).map(r => ['room:' + r.id, 'Room ' + r.name]) : []; return [['', ok.length + rooms.length ? 'Choose…' : 'Nothing to choose'], ...ok.map(o => [byName ? o.name : o.id, o.name]), ...rooms]; };
  const words = { motion: ['Start', 'Stop'], colors: ['Start', 'Stop'], hum: ['Start', 'Stop'], emit: ['Start', 'Stop'], show: ['Show', 'Hide'], texture: ['Start', 'Stop'], zone: ['Load', 'Put away'], screen: ['Show', 'Hide'], cutscene: ['Play', 'Stop'] };
  const rows = list.map((a, i) => {
    const put = (k, v) => { a[k] = v; done(); }, of = S.scene.objects.find(o => o.id === a.target || o.name === a.target);
    const part = { target: () => choose('Object', a.target, targets(a), v => put('target', v)), on: () => choose('Do', a.on === false ? '0' : '1', words[a.do].map((l, k) => [k ? '0' : '1', l]), v => put('on', v === '1')), name: () => text('Message', a.name, v => put('name', v), 'e.g. open'), clip: () => choose('Animation', a.clip, names((of?.clips || []).map(c => c.name)), v => put('clip', v)),
      sky: () => choose('Sky', a.sky, [['', "The level's own"], ...skyNames().map(n => [n, n])], v => put('sky', v)), seconds: () => number('Seconds', a.seconds ?? (a.do === 'sky' ? 2 : a.do === 'camera' || a.do === 'cameraBack' ? 0 : 1), v => put('seconds', v), { min: 0 }), zone: () => choose('Zone', a.zone, names(zoneNames()), v => put('zone', v)), level: () => choose('Level', a.level, names(levels().map(l => l.name)), v => put('level', v)),
      screen: () => choose('Screen', a.screen, names((S.scene.screens || []).map(s => s.name)), v => put('screen', v)), video: () => choose('Video', a.video, names(Object.keys(S.scene.assets.videos || {})), v => put('video', v)), sound: () => choose('Sound', a.sound, names(Object.keys(S.scene.assets.sounds)), v => put('sound', v)), from: () => choose('From', a.from, [['', 'Everywhere, always as loud'], ...S.scene.objects.filter(o => !o.zone).map(o => [byName ? o.name : o.id, o.name])], v => put('from', v)), range: () => a.from ? number('Heard up to', a.range ?? 20, v => put('range', v), { min: 1 }) : null, texture: () => choose('Changing texture', a.texture, names(hueNames()), v => put('texture', v)), number: () => number('Color number', a.number ?? 1, v => put('number', Math.round(v)), { step: 1, min: 1 }), code: () => text('Code', a.code, v => put('code', v), 'game.score += 1') };
    const short = able[a.do] && targets(a).length < 2 ? note(need[a.do]) : null;
    const head = h('header', {}, h('span.dim', {}, i + 1), pick('Action', a.do, Object.entries(ACTIONS).map(([k, [l]]) => [k, l]), v => { for (const k in a) delete a[k]; a.do = v; done(); }), i ? h('button.mini', { title: 'Do it before', 'aria-label': 'Do it before', onclick: () => { list.splice(i - 1, 0, ...list.splice(i, 1)); done(); } }, icon('up', 13)) : null, remove('Remove action', () => { list.splice(i, 1); done(); }));
    return sortable(h('div.scr', {}, head, ACTIONS[a.do]?.[1].map(k => part[k]()), short), 'action' + byName, list, i, done, head);
  });
  return [...rows, rows.length ? null : note(empty), note(button('Add action', e => menu(e.clientX, e.clientY, Object.entries(ACTIONS).filter(([k]) => k !== 'animate' || !sector()).map(([k, [l]]) => ({ label: l, run: () => { list.push({ do: k }); done(); } }))), 'plus'))];
}

// ---------------------------------------------------------------- movement
const KINDS = [['', 'None'], ['path', 'Along a path'], ['spin', 'Spins'], ['bob', 'Goes up and down'], ['follow', 'Follows an object']], AXES = [['x', 'X'], ['y', 'Y'], ['z', 'Z']];
export function movement(o, view) {
  const m = o.motion && Object.assign(o.motion, { ...NEW_MOTION, ...o.motion }), put = (k, v) => { m[k] = v; commit(o.id + 'motion' + k); }, now = (k, v) => { m[k] = v; save(); }, clips = (o.clips || []).map(c => [c.name, c.name]);
  const kind = choose('Movement', m?.type || '', KINDS, v => { if (!v) delete o.motion; else { o.motion = { type: v, start: m?.start || 'auto', ...(v === 'path' && { points: m?.points || [[0, 0, 4]] }), ...(v === 'spin' && { axis: 'y', speed: 90 }), ...(v === 'bob' && { axis: 'y', height: 0.5, seconds: 2 }), ...(v === 'follow' && { way: true, distance: 2, speed: 3, target: '' }) }; if (!sector() && v !== 'spin' && v !== 'bob') o.mobility = 'movable'; } save(); });
  if (!m) return sec('Movement', kind);
  const p3 = (p, i) => sortable(field(`Point ${i + 1}`, h('div.pt', {}, h('div.v3', {}, [0, 1, 2].map(k => num(p[k], v => { p[k] = v; commit(o.id + 'point' + i + k); }, { step: 0.25, axis: 'xyz'[k], label: `Point ${i + 1} ${'XYZ'[k]}` }))), m.points.length > 1 ? remove('Remove point ' + (i + 1), () => { m.points.splice(i, 1); if (view) view.point = null; save(); }) : null)), 'points' + o.id, m.points, i, () => { if (view) view.point = null; save(); });
  const more = { path: () => [...m.points.map(p3), note(button('Add point', () => { const l = m.points.at(-1), b = m.points.at(-2) || [0, 0, 0]; m.points.push(l.map((v, k) => +(v + (v - b[k] || (k === 2 && l.every((q, j) => q === b[j]) ? 2 : 0))).toFixed(2))); save(); }, 'plus'), h('p', {}, 'Distances from where the object is. The points can be dragged in the view while the object is selected.')),
      number('Speed', m.speed, v => put('speed', v), { min: 0.05 }), choose('At the end', m.mode, [['once', 'Stops'], ['loop', 'Goes back to the start, round'], ['back', 'Comes back the same way']], v => now('mode', v)), check('Smooth curve', m.smooth !== false, v => put('smooth', v)), check('Looks ahead', m.face !== false, v => put('face', v))],
    spin: () => [sector() ? null : choose('Around', m.axis, AXES, v => put('axis', v)), number('Degrees a second', m.speed, v => put('speed', v), { step: 15 })], bob: () => [choose('Along', m.axis, AXES, v => put('axis', v)), number('How far', m.height, v => put('height', v), { step: 0.1 }), number('Seconds', m.seconds, v => put('seconds', v), { step: 0.25, min: 0.1 })],
    follow: () => [choose('Who', m.target, names([]).concat(S.scene.objects.filter(q => q !== o && !q.zone && !q.parent).map(q => [q.id, q.name])), v => now('target', v)), number('Speed', m.speed, v => put('speed', v), { min: 0.1 }), number('Stops at', m.distance, v => put('distance', v), { min: 0 }), check('Finds its way', !!m.way, v => { if (v) m.way = true; else delete m.way; save(); }), note(m.way ? 'It goes around what is in the way. If there is no way, it stays where it is.' : 'It walks straight towards it with gravity, and solid things stop it.')] }[m.type]();
  return sec('Movement', kind, ...more, choose('Starts', m.start, [['auto', 'With the game'], ['wait', 'When a trigger or a script says so']], v => put('start', v)),
    ['path', 'follow'].includes(m.type) && !sector() && o.clips?.length && !o.machine ? choose('Animation', m.clip ?? 'auto', [['auto', 'Walk or run, by itself'], ['', 'None'], ...clips], v => put('clip', v)) : null, o.machine && ['path', 'follow'].includes(m.type) ? note('Its state machine chooses the animation.') : null,
    ...(m.type === 'path' && m.mode === 'once' ? [note(h('b', {}, 'When it arrives')), ...actionList(m.then ||= [])] : []), note(`In a script: $"${o.name}".startMotion(), .stopMotion()`));
}

// ---------------------------------------------------------------- physics
export function physics(o) {
  const b = o.body && Object.assign(o.body, { ...NEW_BODY, ...o.body }), put = (k, v) => { b[k] = v; commit(o.id + 'body' + k); };
  const on = check('Falls and can be pushed', !!b, v => { if (v) { o.body = { ...NEW_BODY }; o.solid = true; if (!sector()) o.mobility = 'movable'; } else delete o.body; save(); }); if (!b) return sec('Physics', on);
  return sec('Physics', on, number('Easy to push', b.push, v => put('push', v), { step: 0.1, min: 0, max: 1 }), number('Bounce', b.bounce, v => put('bounce', v), { step: 0.1, min: 0, max: 1 }), number('Grip', b.grip, v => put('grip', v), { step: 0.1, min: 0, max: 1 }), number('Gravity', b.gravity, v => put('gravity', v), { step: 0.1, min: -1, max: 4 }), sector() ? null : check('Rolls', b.rolls, v => put('rolls', v)),
    note('Who walks into it pushes it. Easy to push: 0 is a rock, 1 takes all the speed. Grip: how soon it stops on the ground, 0 is ice.'), note(`In a script: $"${o.name}".push(0, 6, 0) throws it, .speedX, .speedY and .speedZ are its speed.`));
}

// ---------------------------------------------------------------- sound
export function sound(o) {
  const s = o.sound && Object.assign(o.sound, { ...NEW_SOUND, ...o.sound }), put = (k, v) => { s[k] = v; commit(o.id + 'sound' + k); }, all = Object.keys(S.scene.assets.sounds);
  const which = choose('Sound', s?.name || '', [['', all.length ? 'None' : 'Import a sound first'], ...all.map(n => [n, n])], v => { if (v) o.sound = { ...NEW_SOUND, ...o.sound, name: v }; else delete o.sound; save(); }); if (!s) return sec('Sound', which);
  return sec('Sound', which, number('Heard up to', s.range, v => put('range', v), { min: 1 }), number('Volume', s.volume, v => put('volume', v), { step: 5, min: 0, max: 100 }), check('Again and again', s.loop, v => put('loop', v)), choose('Starts', s.start, [['auto', 'With the game'], ['wait', 'When a trigger or a script says so']], v => put('start', v)),
    note(`It is louder when the camera is near, and comes from its side. In a script: $"${o.name}".startSound(), .stopSound(), .play("name")`));
}

// ---------------------------------------------------------------- triggers
export function trigger(o) {
  const t = o.trigger && Object.assign(o.trigger, { ...NEW_TRIGGER, ...o.trigger, actions: o.trigger.actions || [], leave: o.trigger.leave || [] }), put = (k, v) => { t[k] = v; commit(o.id + 'trigger' + k); };
  if (!t) return sec('Trigger', note(button('Make it a trigger', () => { o.trigger = { ...NEW_TRIGGER, actions: [], leave: [] }; save(); }, 'plus'), h('p', {}, 'Something happens when somebody comes inside its box.')));
  const who = [...new Set(S.scene.objects.flatMap(q => q === o || q.zone || q.parent ? [] : [q.tag, q.name]).filter(Boolean))], id = 'who-' + o.id, size = (k, l) => num(o[k] ?? 1, v => { o[k] = v; commit(o.id + k); }, { step: 0.25, min: 0.1, label: 'Box ' + l });
  return sec('Trigger', h('datalist', { id }, who.map(w => h('option', { value: w }))), text('Who', t.who, v => put('who', v || 'Player'), 'name or tag', id), sector() ? field('Box', h('div.v3', {}, size('sx', 'width'), size('sy', 'height'), size('sz', 'depth'))) : note('The box is as big as the object: scale it.'),
    choose('When', t.key ? 'key' : t.key === '' ? 'in' : 'in', [['in', 'Somebody comes in'], ['key', 'A key is pressed inside']], v => { t.key = v === 'key' ? 'e' : ''; save(); }), t.key ? text('Keyboard key', t.key, v => put('key', v || 'e')) : null, check('Only once', t.once, v => put('once', v)),
    note(h('b', {}, 'What happens')), ...actionList(t.actions), note(h('b', {}, 'When they leave')), ...actionList(t.leave, { empty: 'Nothing.' }), note(button('Remove the trigger', () => { delete o.trigger; save(); })));
}

// ---------------------------------------------------------------- colors
/** The colors of a texture. `set(changes)` keeps them. */
export function hueFields(t, set) {
  const list = t.colors, change = (i, v) => set({ colors: list.map((c, k) => k === i ? v : c) });
  return [...list.map((v, i) => field('Color ' + (i + 1), h('div.row', {}, colorInput('Color ' + (i + 1), v, x => change(i, x)), list.length > 2 ? remove('Remove color ' + (i + 1), () => { set({ colors: list.filter((c, k) => k !== i) }); redraw(); }) : null))),
    note(button('Add color', () => { set({ colors: [...list, '#ffffff'] }); redraw(); }, 'plus', list.length > 11)), number('Every … frames', t.every, v => set({ every: Math.round(v) }), { step: 1, min: 1, max: 900 }), check('Blend', t.smooth, v => set({ smooth: v })), check('Again and again', t.loop !== false, v => set({ loop: v })), choose('Starts', t.start, [['auto', 'With the game'], ['wait', 'When an action or a script says so']], v => set({ start: v })),
    note('Everything with this texture changes together. 30 frames are one second. Triggers, buttons and any other list of actions can start it, stop it or choose a color.')];
}
export function colors(o, { room = false } = {}) {
  const c = o.colors && Object.assign(o.colors, { ...NEW_COLORS, ...o.colors }), put = (k, v) => { c[k] = v; commit(o.id + 'colors' + k); };
  if (!c) return sec('Changing colors', note(button('Make the color change', () => { o.colors = { ...NEW_COLORS, list: [/^#[0-9a-f]{6}$/i.test(o.color || o.floorColor) ? o.color || o.floorColor : '#ff5050', '#5080ff'], ...(room && { what: 'floor' }) }; save(); }, 'plus')));
  return sec('Changing colors', room ? choose('What', c.what || 'floor', [['floor', 'Floor'], ['ceiling', 'Ceiling'], ['wall', 'Walls']], v => put('what', v)) : null, ...c.list.map((v, i) => field('Color ' + (i + 1), h('div.row', {}, colorInput('Color ' + (i + 1), v, x => { c.list[i] = x; commit(o.id + 'shade' + i); }), c.list.length > 2 ? remove('Remove color ' + (i + 1), () => { c.list.splice(i, 1); save(); }) : null))),
    note(button('Add color', () => { c.list.push('#ffffff'); save(); }, 'plus', c.list.length > 11)), number('Every … frames', c.every, v => put('every', Math.round(v)), { step: 1, min: 1, max: 900 }), check('Blend', c.smooth, v => put('smooth', v)), check('Again and again', c.loop !== false, v => put('loop', v)), choose('Starts', c.start, [['auto', 'With the game'], ['wait', 'When a trigger or a script says so']], v => put('start', v)),
    S.scene.assets.textures[o.texture || (c.what === 'wall' && o.wall)] ? note('The imported texture has its own colors: use a single color or a ready-made texture to see the change.') : null, note('The game has 30 frames a second: 30 is one second.'), note(button('Remove', () => { delete o.colors; save(); })));
}
export const machine = (o, show) => sec('State machine', o.machine ? note(`${o.machine.states.length} states: ${o.machine.states.map(s => s.name).join(', ')}`) : note('Chooses the ' + (sector() || o.mesh === 'sprite' ? 'picture' : 'animation') + ' by how the object moves: still, walking, jumping, falling…'),
  note(button(o.machine ? 'Open' : 'Make one', () => { if (!o.machine) { o.machine = newMachine(o); if (sector() || o.mesh === 'sprite') o.machine.states[0].clip = o.picture; save(); } show(); }, 'states'), o.machine ? button('Remove', () => { delete o.machine; save(); }) : null));
/** An area drawn by the user, in which a zone is loaded. */
export function areaBox(z, start, key, edit) {
  const b = z.box ||= { ...start }, axis = (k, l) => { const on = b['s' + k] != null, side = num; return [check(`Limit ${l}`, on, v => { b['s' + k] = v ? start['s' + k] ?? 10 : null; save(); }), on ? field(`${l}: middle, size`, h('div.v3.two', {}, side(b[k] ?? 0, v => { b[k] = v; commit(key + k); }, { step: 0.5, axis: k, label: l + ' middle' }), side(b['s' + k], v => { b['s' + k] = v; commit(key + 's' + k); }, { step: 0.5, min: 0.5, axis: k, label: l + ' size' }))) : null]; };
  return [...axis('x', 'X'), ...(sector() ? [] : axis('y', 'Y')), ...axis('z', 'Z'), edit ? note(button('Move it in the view', edit, 'move')) : null, note('The zone is loaded while the camera is inside this box. It is not checked every frame: only when the camera has gone far enough to cross a side.')];
}
