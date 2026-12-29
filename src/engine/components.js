// What is set in the Details of an object without writing code: movements, triggers, colors that change, state machines.
//
// At export each one becomes a script of its object, in AteraScript, and from there on it is compiled like the others. So they work
// in both types of project, zones and spawn() treat them as they treat scripts, and a game that does not use them has nothing more.
import { parentsOf } from './attach.js';
import { stepsOf } from './hues.js';
import { attaches } from './attach.js';
import { cameraCode, follows } from './camera.js';

export const NEW_MOTION = { type: 'path', start: 'auto', points: [[0, 0, 4]], speed: 2, mode: 'once', smooth: true, face: true, clip: 'auto' };
export const NEW_TRIGGER = { who: 'Player', once: false, key: '', actions: [], leave: [] };
export { NEW_SOUND } from './sound.js';
import { bodyCode } from './physics.js'; export { NEW_BODY } from './physics.js';
export const NEW_COLORS = { list: ['#ff5050', '#5080ff'], every: 15, smooth: false, start: 'auto', loop: true };
/** Kinds of actions, for triggers, buttons and the end of a movement: name → [label, what it asks]. */
export const ACTIONS = {
  message: ['Send a message', ['name']], motion: ['Start or stop a movement', ['target', 'on']], animate: ['Play an animation', ['target', 'clip']], colors: ['Start or stop colors', ['target', 'on']], show: ['Show or hide an object', ['target', 'on']],
  camera: ['Change camera', ['target', 'seconds']], cameraBack: ['Give the camera back', ['seconds']], cutscene: ['Play or stop a cutscene', ['target', 'on']], sky: ['Change the sky', ['sky', 'seconds']], zone: ['Load or put away a zone', ['zone', 'on']], level: ['Go to a level', ['level']], next: ['Go to the next level', []], restart: ['Begin the level again', []],
  screen: ['Show or hide a screen', ['screen', 'on']], video: ['Play a video', ['video']], sound: ['Play a sound', ['sound', 'from', 'range']], hum: ['Start or stop the sound of an object', ['target', 'on']], emit: ['Start or stop particles', ['target', 'on']], burst: ['Emit particles again', ['target']], texture: ['Start or stop a changing texture', ['texture', 'on']], hue: ['Stop a texture on a color', ['texture', 'number']], wait: ['Wait', ['seconds']], code: ['Run a line of code', ['code']]
};

const D = 180 / Math.PI, N = v => String(Math.round((+v || 0) * 1e4) / 1e4), q = s => JSON.stringify(String(s ?? '')).replace(/[{}]/g, ''), wrong = (o, m) => { throw Object.assign(new Error(`${o.name}: ${m}`), { unit: o.name }); };
/** Objects matching a tag: same tag, same name, or numbered copies ("Coin 1", "Coin_2"). */
export const idsOf = (scene, tag) => scene.objects.map((o, i) => [o, i + 1]).filter(([o]) => o.tag === tag || o.name === tag || (o.name.startsWith(tag) && /^[ _-]?\d+$/.test(o.name.slice(tag.length)))).map(([, i]) => i);

/** Instructions for a list of actions. What comes after a Wait goes inside an `after`. `nameOf(target)`: the object, or null when it is not in this level. */
export function actionCode(list, nameOf, pad = '  ') {
  const out = []; list = (list || []).filter(a => ACTIONS[a.do]);
  for (let i = 0; i < list.length; i++) {
    const a = list[i], on = a.on !== false, o = ACTIONS[a.do][1].includes('target') ? nameOf(a.target) : null, to = o && `$"${o}"`;
    if (ACTIONS[a.do][1].includes('target') && !o) continue;
    if (a.do === 'wait' || a.do === 'video') {
      if (a.do === 'video' && a.video) out.push(`playVideo(${q(a.video)})`); const rest = actionCode(list.slice(i + 1), nameOf, pad + '  '); if (rest) out.push(`after ${a.do === 'wait' ? N(a.seconds ?? 1) : 0.01} seconds {\n${rest}\n${pad}}`); break; // the game waits for the video
    }
    const line = {
      message: () => a.name && `send ${q(a.name)}`, motion: () => `${to}.${on ? 'startMotion' : 'stopMotion'}()`, animate: () => a.clip && `${to}.animate(${q(a.clip)})`, colors: () => `${to}.${on ? 'startColors' : 'stopColors'}()`, show: () => `${to}.${on ? 'show' : 'hide'}()`,
      camera: () => `camera.from(${to}${a.seconds > 0 ? ', ' + N(a.seconds) : ''})`, cameraBack: () => `camera.back(${a.seconds > 0 ? N(a.seconds) : ''})`, cutscene: () => `${to}.${on ? 'startCutscene' : 'stopCutscene'}()`, sky: () => `setSky(${q(a.sky)}, ${N(a.seconds ?? 2)})`, zone: () => a.zone && `${on ? 'loadZone' : 'unloadZone'}(${q(a.zone)})`, level: () => a.level && `loadLevel(${q(a.level)})`, next: () => 'nextLevel()', restart: () => 'restartLevel()',
      screen: () => a.screen && `${on ? 'showScreen' : 'hideScreen'}(${q(a.screen)})`, sound: () => { const from = a.sound && a.from && nameOf(a.from); return a.sound && (from ? `$"${from}".play(${q(a.sound)}, ${N(a.range ?? 20)})` : `play(${q(a.sound)})`); }, emit: () => `${to}.emitting = ${on}`, burst: () => `${to}.emit()`, hum: () => `${to}.${on ? 'startSound' : 'stopSound'}()`, texture: () => a.texture && `${on ? 'startTexture' : 'stopTexture'}(${q(a.texture)})`, hue: () => a.texture && `setTexture(${q(a.texture)}, ${N((a.number || 1) - 1)})`, code: () => String(a.code || '').trim()
    }[a.do](); if (line) out.push(line);
  }
  return out.map(l => pad + l).join('\n');
}

// ---------------------------------------------------------------- movements
/** Points at the same distance one from the other along a path: { x, y, z, r: lists, step }. The path begins where the object is. */
export function samples(motion) {
  const loop = motion.mode === 'loop', pts = [[0, 0, 0], ...(motion.points || [])], n = pts.length, at = i => loop ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))], fine = [];
  for (let i = 0; i < (loop ? n : n - 1); i++) for (let k = 0; k < 24; k++) {
    const t = k / 24, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    fine.push([0, 1, 2].map(j => motion.smooth === false ? b[j] + (c[j] - b[j]) * t : 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  fine.push(at(loop ? 0 : n - 1)); const len = [0]; for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(...fine[i].map((v, j) => v - fine[i - 1][j]))); const all = len.at(-1); if (all < 1e-3) return null;
  const count = Math.max(2, Math.min(300, Math.ceil(all / 0.4))), step = all / count, out = []; let k = 0;
  for (let i = 0; i <= count; i++) { const d = i * step; while (k < fine.length - 2 && len[k + 1] < d) k++; const f = len[k + 1] > len[k] ? Math.min(1, (d - len[k]) / (len[k + 1] - len[k])) : 0; out.push(fine[k].map((v, j) => v + (fine[k + 1][j] - v) * f)); }
  let last = null; const r = out.map((p, i) => { const a = out[i ? i - 1 : loop ? count - 1 : 0], b = out[i < count ? i + 1 : loop ? 1 : count], dx = b[0] - a[0], dz = b[2] - a[2]; let y = Math.hypot(dx, dz) < 1e-4 ? last ?? 0 : Math.atan2(dx, dz) * D; if (last !== null) y += Math.round((last - y) / 360) * 360; return last = y; });
  return { x: out.map(p => p[0]), y: out.map(p => p[1]), z: out.map(p => p[2]), r, step, count, length: all };
}
const clipLike = (o, ...ways) => { for (const w of ways) { const c = (o.clips || []).find(c => w.test(c.name)); if (c) return c.name; } return null; };
function motionCode(o, m, tied, nameOf) {
  const auto = `self.moving = ${m.start === 'wait' ? 0 : 1}`, P = tied ? ['lx', 'ly', 'lz', 'lry'] : ['x', 'y', 'z', 'yaw'];
  const go = o.machine ? null : m.clip === 'auto' || m.clip === undefined ? (m.speed > 5 && clipLike(o, /run/i)) || clipLike(o, /walk/i, /run/i, /move/i) : m.clip || null, rest = go && clipLike(o, /idle/i, /stand/i), play = c => c ? `self.animate(${q(c)})` : '';
  if (m.type === 'spin') { const p = { x: ['rx', 'lrx'], y: ['ry', 'lry'], z: ['rz', 'lrz'] }[m.axis || 'y'][tied ? 1 : 0]; return `on start { ${auto} }\non update {\n  if self.moving > 0 { self.${p} += ${N(m.speed ?? 90)} * dt }\n}`; }
  if (m.type === 'bob') { const p = P['xyz'.indexOf(m.axis || 'y')]; return `var t = 0\nvar o = 0\non start {\n  o = self.${p}\n  ${auto}\n}\non update {\n  if self.moving > 0 {\n    t += dt * ${N(360 / Math.max(0.05, m.seconds || 2))}\n    self.${p} = o + sin(t) * ${N(m.height ?? 0.5)}\n  }\n}`; }
  if (m.type === 'follow') {
    const who = nameOf(m.target); if (!who) wrong(o, 'choose who to follow in Movement'); if (tied) wrong(o, 'it is attached to something, so it cannot follow'); const w = `$"${who}"`;
    if (m.way) return `var goes = 0\non start { ${auto} }\non update {\n  if self.moving > 0 {\n    if self.walkTo(${w}, ${N(m.speed ?? 3)}, ${N(Math.max(0.3, m.distance ?? 2))}) { ${play(rest)} } else { ${play(go)} }\n  }\n}`;
    return `var fall = 0\nvar goes = 0\non start { ${auto} }\non update {\n  if self.moving > 0 {\n    var walk = 0\n    if self.distanceTo(${w}) > ${N(m.distance ?? 2)} {\n      self.lookAt((${w}.x, self.y, ${w}.z))\n      walk = ${N(m.speed ?? 3)} * dt\n    }\n    if self.grounded { fall = -1 } else { fall -= 26 * dt }\n    self.slide(sin(self.yaw) * walk, fall * dt, cos(self.yaw) * walk)\n${go ? `    if walk > 0 { ${play(go)} } else { ${play(rest)} }\n` : ''}  }\n}`.replace(/ else \{  \}/, '');
  }
  const s = samples(m); if (!s) wrong(o, 'the path of its movement has no length'); const moves = ['x', 'y', 'z'].filter(k => s[k].some(v => Math.abs(v) > 1e-3)), list = (k, v) => `const p${k} = [${v.map(N).join(', ')}]`, back = m.mode === 'back', then = actionCode(m.then, nameOf, '        ');
  return `${moves.map(k => list(k, s[k])).join('\n')}
${m.face !== false ? list('r', s.r) : ''}
${moves.map(k => `var o${k} = 0`).join('\n')}
var d = 0
var goes = 0
${back ? 'var way = 1' : ''}
on start {
${moves.map(k => `  o${k} = self.${P['xyz'.indexOf(k)]}`).join('\n')}
  ${auto}
}
on update {
  if self.moving > 0 {
    ${go ? `if goes == 0 { ${play(go)} }` : ''}
    goes = 1
    d += ${back ? 'way * ' : ''}${N(Math.max(0.01, m.speed ?? 2) / s.step)} * dt
    if d >= ${s.count} {
      ${m.mode === 'loop' ? `d = d % ${s.count}` : back ? `d = ${2 * s.count} - d\n      way = -1` : `d = ${s.count}\n      self.moving = 0`}
    }
    ${back ? 'if d < 0 {\n      d = -d\n      way = 1\n    }' : ''}
    var k = floor(d)
    var f = d - k
${moves.map(k => `    self.${P['xyz'.indexOf(k)]} = o${k} + p${k}[k] + (p${k}[min(k + 1, ${s.count})] - p${k}[k]) * f`).join('\n')}
${m.face !== false ? `    self.${P[3]} = pr[k] + (pr[min(k + 1, ${s.count})] - pr[k]) * f${back ? ' + (1 - way) * 90' : ''}` : ''}
    ${!back && m.mode !== 'loop' ? `if self.moving == 0 {\n      d = 0\n      goes = 0\n${rest ? `      ${play(rest)}\n` : ''}${then}\n    }` : ''}
  }${go ? ` else if goes == 1 {\n    goes = 0\n    ${play(rest) || 'self.stopAnimation()'}\n  }` : ''}
}`;
}

// ---------------------------------------------------------------- triggers
/** The box is compared as numbers written in the blocks, one side at a time: something far away costs one comparison. */
function triggerCode(o, t, scene, nameOf) {
  const sector = scene.type === 'sector', ids = idsOf(scene, t.who || 'Player').filter(i => scene.objects[i - 1] !== o); if (!ids.length) wrong(o, `nothing is called or tagged "${t.who || 'Player'}": choose who sets off this trigger`);
  const moves = !sector && o.mobility === 'movable' || o.motion, c = (k, v) => moves ? `self.${k}` : N(v), h = [o.sx, sector ? (o.sz ?? o.sx) : o.sz, o.sy].map(v => N(Math.abs(v || 1) / 2)), y = sector ? N((o.y || 0) + (o.sy || 1) / 2) : c('y', o.y);
  const test = w => `if abs(${w}.x - ${c('x', o.x)}) < ${h[0]} {\n    if abs(${w}.z - ${c('z', o.z)}) < ${h[1]} {\n      if abs(${w}.y - ${y}) < ${sector ? N((o.sy || 1) / 2 + 0.05) : h[2]} { now = 1 }\n    }\n  }`, only = ids.length === 1 ? `$"${scene.objects[ids[0] - 1].name}"` : null;
  const run = actionCode(t.actions, nameOf, '      '), leave = actionCode(t.leave, nameOf, '      ');
  return `var was = 0
${t.once ? 'var done = 0' : ''}
on update {
  var now = 0
  ${only ? test(only) : `for w in all(${q(t.who)}) {\n  ${test('w')}\n  }`}
  ${t.key ? `if now == 1 and pressed(${q(t.key)}) {\n${t.once ? '    if done == 0 {\n      done = 1\n' : ''}${run}\n${t.once ? '    }\n' : ''}  }` : ''}
  if now != was {
    was = now
    if now == 1 {
${t.key ? '' : `${t.once ? '      if done == 0 {\n      done = 1\n' : ''}${run}\n${t.once ? '      }' : ''}`}
    }${leave ? ` else {\n${leave}\n    }` : ''}
  }
}`;
}

// ---------------------------------------------------------------- colors
/** All the colors, with the ones in between when they flow one into the other. */
export const shadesOf = c => stepsOf(c).list;
function colorCode(o, c, call = 'self.tint') {
  const { list: all, every } = stepsOf(c); if (all.length < 2) wrong(o, 'changing colors need at least two of them'); const set = `${call}(k, ${all.join(', ')})`;
  return `var n = 0\nvar k = 0\non start {\n  self.coloring = ${c.start === 'wait' ? 0 : 1}\n${call === 'self.tint' ? '' : `  ${call}(0, ${all.join(', ')})\n`}}\non update {\n  if self.coloring > 0 {\n    n += 1\n    if n >= ${every} {\n      n = 0\n      k += 1\n      if k >= ${all.length} { ${c.loop === false ? 'self.coloring = 0\n        k = 0 } else {' : 'k = 0 }'}\n      ${set}\n${c.loop === false ? '      }\n' : ''}    }\n  }\n}`;
}

// ---------------------------------------------------------------- state machines
/** What a link of a machine can wait for: name → [label, unit of its number or null]. */
export const CONDITIONS = { fast: ['Moves faster than', 'units/s'], slow: ['Moves slower than', 'units/s'], ground: ['Is on the ground', null], air: ['Is in the air', null], up: ['Goes up faster than', 'units/s'], down: ['Falls faster than', 'units/s'], time: ['After', 'seconds'], end: ['The animation is over', null], message: ['Gets the message', 'text'], code: ['This is true', 'text'] };
/** For a character that walks, runs, jumps and falls, with the animations it has. */
export function newMachine(o) {
  const has = (...w) => clipLike(o, ...w), idle = has(/idle/i, /stand/i) || o.clips?.[0]?.name || '', walk = has(/walk/i, /move/i), run = has(/run/i), jump = has(/jump/i), fall = has(/fall/i) || jump, states = [{ name: 'Idle', clip: idle, x: 40, y: 150 }], links = [], link = (from, to, ...when) => links.push({ from, to, when });
  if (walk) { states.push({ name: 'Walk', clip: walk, pace: 4, x: 310, y: 150 }); link('Idle', 'Walk', { is: 'fast', v: 0.3 }); link('Walk', 'Idle', { is: 'slow', v: 0.3 }); }
  if (run && walk) { states.push({ name: 'Run', clip: run, x: 580, y: 150 }); link('Walk', 'Run', { is: 'fast', v: 5.5 }); link('Run', 'Walk', { is: 'slow', v: 5.5 }); }
  if (jump) { states.push({ name: 'Jump', clip: jump, x: 310, y: 20 }, { name: 'Fall', clip: fall, x: 580, y: 20 }); link('*', 'Jump', { is: 'air' }, { is: 'up', v: 1 }); link('*', 'Fall', { is: 'air' }, { is: 'down', v: 3 }); link('Jump', 'Fall', { is: 'down', v: 0.5 }); link('Jump', 'Idle', { is: 'ground' }); link('Fall', 'Walk', { is: 'ground' }, { is: 'fast', v: 0.3 }); link('Fall', 'Idle', { is: 'ground' }); if (!walk) links.splice(links.findIndex(l => l.to === 'Walk'), 1); }
  return { states, links };
}
function machineCode(o, m, sector) {
  const S = m.states || [], at = n => S.findIndex(s => s.name === n) + 1, used = new Set(m.links.flatMap(l => l.when.map(w => w.is))), speed = used.has('fast') || used.has('slow') || S.some(s => s.pace > 0), rise = used.has('up') || used.has('down'), heard = [...new Set(m.links.flatMap(l => l.when).filter(w => w.is === 'message' && w.v).map(w => w.v))]; if (!S.length) wrong(o, 'its state machine has no states');
  for (const s of S) if (s.clip && !sector && o.mesh !== 'sprite' && !o.clips?.some(c => c.name === s.clip)) wrong(o, `state "${s.name}" plays "${s.clip}", which is not one of its animations`);
  const test = w => ({ fast: () => `speed > ${N(w.v)}`, slow: () => `speed < ${N(w.v)}`, ground: () => 'self.grounded', air: () => 'not self.grounded', up: () => `rise > ${N(w.v)}`, down: () => `rise < ${N(-w.v)}`, time: () => `t > ${N(w.v)}`, end: () => 'not self.animating()', message: () => `heard${heard.indexOf(w.v)} == 1`, code: () => `(${w.v || 'false'})` })[w.is]();
  const links = i => m.links.filter(l => at(l.to) && at(l.to) !== i && (l.from === '*' ? true : at(l.from) === i)).sort((a, b) => (a.from === '*') - (b.from === '*')), go = i => links(i).map((l, k) => `${k ? ' else ' : '    '}if ${l.when.length ? l.when.map(test).join(' and ') : 'true'} { enter(${at(l.to)}) }`).join('');
  const chain = (f, skip) => S.map((s, i) => [f(s, i + 1), i + 1]).filter(([c]) => c.trim() || !skip).map(([c, i], k) => `${k ? ' else ' : '  '}if st == ${i} {\n${c}\n  }`).join('');
  const flat = sector || o.mesh === 'sprite', look = (s, sp) => !s.clip ? '' : flat ? `self.picture = ${q(s.clip)}` : `self.animate(${q(s.clip)}, ${sp})`, pace = S.some(s => s.pace > 0 && !flat);
  return `var st = 0
var t = 0
${speed ? 'var speed = 0\nvar wx = 0\nvar wz = 0' : ''}
${rise ? 'var rise = 0\nvar wy = 0' : ''}
${heard.map((_, i) => `var heard${i} = 0`).join('\n')}
fn enter(s) {
  st = s
  t = 0
${chain(s => `    ${look(s, N(s.speed ?? 1))}${s.send ? `\n    send ${q(s.send)}` : ''}`, true)}
}
on start {
${speed ? '  wx = self.x\n  wz = self.z' : ''}
${rise ? '  wy = self.y' : ''}
  enter(${at(m.start) || 1})
}
${heard.map((h, i) => `on message ${q(h)} { heard${i} = 1 }`).join('\n')}
on update {
  t += dt
${speed ? '  speed += (sqrt((self.x - wx) ** 2 + (self.z - wz) ** 2) / max(dt, 0.001) - speed) * 0.5\n  wx = self.x\n  wz = self.z' : ''}
${rise ? '  rise = (self.y - wy) / max(dt, 0.001)\n  wy = self.y' : ''}
${chain((s, i) => go(i), true)}
${pace ? chain(s => s.pace > 0 && s.clip ? `    ${look(s, `max(0.3, speed / ${N(s.pace)})`)}` : '', true) : ''}
${heard.map((_, i) => `  heard${i} = 0`).join('\n')}
}`;
}

// ----------------------------------------------------------------
const tidy = s => s.split('\n').filter(l => l.trim()).join('\n') + '\n';
/** Properties given to one object in Details: the values go in beside the script, so that a text can have anything in it. */
export const VAR_TYPES = { number: ['Number', 0, '0'], text: ['Text', '', '""'], yes: ['Yes or no', false, 'false'], color: ['Color', '#ffffff', '#ffffff'] };
function varsCode(o) {
  const seen = new Set(); return o.vars.map(v => { if (!/^[A-Za-z_]\w*$/.test(v.name)) throw new Error(`${o.name}: "${v.name}" cannot be the name of a property`); if (seen.has(v.name)) throw new Error(`${o.name} has two properties called "${v.name}"`); seen.add(v.name); return `prop ${v.name} = ${(VAR_TYPES[v.type] || VAR_TYPES.number)[2]}`; }).join('\n');
}
/** The scene with one more script for each of these things. What moves goes first, and the machine last: it looks at how the object has moved. */
export function withComponents(scene) {
  const R = scene.type === 'sector' ? scene.map?.rooms || [] : [], some = scene.objects.some(o => o.motion || o.trigger || o.colors || o.machine || o.camera || o.body || o.vars?.length) || R.some(r => r.colors) || scene.scripts?.length; if (!some) return scene;
  const scripts = { ...scene.assets?.scripts }, sector = scene.type === 'sector', parents = sector ? scene.objects.map(() => -1) : parentsOf(scene.objects), by = new Map(scene.objects.map(o => [o.id, o])), nameOf = id => by.get(id)?.name ?? (String(id).startsWith('room:') ? R.find(r => 'room:' + r.id === id)?.colors && 'Colors of ' + R.find(r => 'room:' + r.id === id).name : null);
  const add = (o, what, src) => { const n = `${what} of ${o.name}`; scripts[n] = tidy(src); return { asset: n, props: {} }; };
  // one that was added takes over from the camera that every level has
  const begins = scene.objects.filter(o => o.camera && o.camera.view !== 'scene' && o.camera.start !== false), cam0 = begins.find(o => !o.camera.main) || begins[0], seen = new Set(scene.objects.filter(o => follows(o.camera)).map(o => o.camera.target));
  const objects = scene.objects.map((o, i) => {
    if (seen.has(o.id) && o.area === undefined) o = { ...o, area: 'always' }; // who the camera follows is never put away with its zone
    if (!(o.motion || o.trigger || o.colors || o.machine || o.camera || o.body || o.vars?.length)) return o; const first = [], last = [], film = o.camera?.view === 'scene';
    if (o.vars?.length) first.push({ ...add(o, 'Properties', varsCode(o)), props: Object.fromEntries(o.vars.map(v => [v.name, v.value])) });
    if (o.motion && !film) first.push(add(o, 'Movement', motionCode(o, { ...NEW_MOTION, ...o.motion }, parents[i] >= 0, nameOf))); if (o.trigger) last.push(add(o, 'Trigger', triggerCode(o, { ...NEW_TRIGGER, ...o.trigger }, scene, nameOf)));
    if (o.body) { if (parents[i] >= 0) wrong(o, 'it is attached to something, so it cannot have Physics'); last.push(add(o, 'Physics', bodyCode(o.body))); }
    if (o.colors && !sector) last.push(add(o, 'Colors', colorCode(o, o.colors))); if (o.machine) last.push(add(o, 'States', machineCode(o, o.machine, sector)));
    if (o.camera) last.push({ ...add(o, 'Camera', cameraCode(o, scene, nameOf, film ? actionCode(o.camera.then, nameOf) : '', o === cam0, !sector && attaches(scene))), late: true });
    return { ...o, ...(o.camera && !sector && { mobility: 'movable' }), ...(o.body && { solid: true, ...(!sector && { mobility: 'movable' }) }), ...(film && { cutscene: true, area: 'always', always: o.camera.pause !== false }), scripts: [...first, ...(o.scripts || []), ...last] };
  });
  // rooms have no scripts: an object without a look does it for them
  const thing = (name, extra) => ({ id: 'made ' + name, name, tag: '', ...(sector ? { picture: 'none' } : { mesh: 'empty' }), x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, visible: true, scripts: [], ...extra });
  for (const r of R) if (r.colors) { const o = thing('Colors of ' + r.name, { area: r.zone || 'always' }), what = { floor: 'tintFloor', ceiling: 'tintCeiling', wall: 'tintWall' }[r.colors.what || 'floor']; o.scripts = [add(o, 'Colors', colorCode(o, r.colors, `room(${q(r.name)}).${what}`))]; o.colors = r.colors; objects.push(o); }
  if (scene.scripts?.length) objects.push(thing('World', { area: 'always', scripts: scene.scripts }));
  return { ...scene, objects, assets: { ...scene.assets, scripts } };
}
