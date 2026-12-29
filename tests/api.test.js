// Every snippet the editor suggests has to compile.
import test from 'node:test';
import assert from 'node:assert';
import { API } from '../src/lang/api.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { buildGame } from '../src/engine/game.js';

const FILL = { dx: 1, dy: 0, dz: 1, distance: 1, x: 1, y: 1, w: 1, h: 1, v: 1, a: 1, b: 2, t: 0.5, value: 1, sound: 'ding', message: 'hi', State: 'Idle', name: 'hi', Tag: 'Coin', Bullet: 'Player', Enemy: 'Coin' };
const fill = s => s.replace(/\$\{([^{}]*)\}/g, (_, k) => k in FILL ? FILL[k] : k);
for (const [group, list] of API) for (const [name, snippet] of list) test(`${group}: ${name}`, () => {
  const code = fill(snippet || name); let src;
  if (group === 'Rooms (Sector 3D)') {
    const s = blankLevel(), room = s.map.rooms[0], base = { ...s.objects[0], scripts: [] }; room.name = 'Door'; s.map.portals = [{ name: 'Room', room: room.id, wall: 1, to: 'Other', open: true }, { name: 'Other', room: room.id, wall: 3, to: 'Room', open: true }];
    s.objects.push({ ...base, id: 'b', name: 'Button', picture: 'button', x: 0, y: 1.1, z: 4.98, ry: 180, scripts: [{ asset: 'T.as', props: {} }] }); const e = name === 'room' || name === 'portal' ? code : 'self.' + code;
    s.assets.scripts['T.as'] = name === 'on press' ? code.replace('{', '{ self.y += 0').replace('+= 0', '+= 0.1') : `on update {\n  ${name === 'room' ? e + '.ceiling = 2\n  ' + e + '.light = 0.5' : name === 'portal' ? `${e}.open = false\n  ${e}.to = portal("Other")` : name === 'picture' ? 'self.picture = "demon"' : `log(${e})`}\n}`;
    try { assert.ok(buildGame(s).stats.blocks > 100); } catch (x) { x.message += '\n' + s.assets.scripts['T.as']; throw x; }
    return;
  }
  if (group === 'Only in on export') src = `on export {\n  var x = 1\n  var y = 1\n  var z = 1\n  var w = 1\n  var h = 1\n  newImage("Pic", 20, 20)\n  ${code.replace('"Tree"', '"Player"')}\n}`;
  else if (name === 'image') src = 'on gui { image("key", 0, 0, 32) }';
  else if (name === 'a variable') src = 'var hp = 3\non start { for c in all("Cube") { c.hp -= 1 } log(self.hp) }';
  else if (name === 'wait' || name === 'match' || name === '++ and --') src = `on start {\n${code}\n}`;
  else if (group === 'Events') src = name === 'after' ? `on start {\n${code.replace('{  }', '{ self.x = 1 }')}\n}` : code;
  else if (name === 'send') src = `on message "hi" { self.x = 1 }\non start { ${code} }`;
  else if (name === 'become') src = `state Idle { on update { self.x += 1 } }\non start { ${code} }`;
  else if (name === 'all') src = `on start { for c in ${code} { c.x = 1 } }`;
  else if (name === 'cloud') src = 'on start { cloud.best = 3 }';
  else if (name === 'readCode' || name === 'validCode') src = `on start {\n  var code = "123"\n  log(${code})\n}`;
  else if (name === 'game') src = 'on start { game.lives = 3 }';
  else {
    const e = group === 'Object' || /Motion|Colors|tint|Cutscene|tSound$|pSound$/.test(name) ? 'self.' + code : code;
    src = `on update {\n  ${snippet && !/^(key|pressed|touches|distanceTo|random|clamp|lerp|sin|cos|tan|atan2|abs|floor|ceil|round|sqrt|zoneLoaded|screenShown|clicked|min|max|sign)/.test(name) ? e : /\.pos$|\.rot$|\.size$/.test(e) ? `var p = ${e}` : `log(${e.replace('()', '(1)')})`}\n}`;
  }
  src = src.replace(/(atan2|min|max)\((1?)\)/, '$1(1, 2)').replace(/(sin|cos|tan|abs|floor|ceil|round|sqrt|sign)\(\)/, '$1(1)');
  const s = blankGame(); s.assets.textures = { Colors: { colors: ['#ff0000', '#0000ff'], every: 5 } }; s.objects[1].scripts = [{ asset: 'T.as', props: {} }]; s.objects[1].mobility = 'movable';
  s.objects.push({ ...s.objects[1], id: 'p', name: 'Player', tag: 'Coin', scripts: [] });
  if (group === 'Screens and videos') { s.screens = [{ name: 'Menu', items: [{ id: 'b', type: 'button', name: 'Play', x: 0, y: 0, w: 60, h: 20, text: 'Play', size: 12, fill: '#ff0000' }] }]; s.assets.videos = { Intro: { frames: ['', ''], format: 'jpg', w: 4, h: 3, fps: 10 } }; }
  s.objects.push({ ...s.objects[1], id: 'lens', name: 'Lens', tag: '', mesh: 'empty', scripts: [] }); if (/Cutscene/.test(name)) s.objects[1].camera = { view: 'scene', shots: [{ x: 0, y: 1, z: 0, yaw: 0, pitch: 0 }, { x: 5, y: 1, z: 0, yaw: 0, pitch: 0 }] };
  if (/push|speedX/.test(name)) for (const o of s.objects) o.body = {};
  if (/Sound$/.test(name)) s.objects[1].sound = { name: 'ding' };
  if (/Motion|Colors/.test(name)) Object.assign(s.objects[1], { motion: { type: 'spin', speed: 10 }, colors: { list: ['#ff0000', '#00ff00'], every: 5 } });
  if (/^emit/.test(name)) Object.assign(s.objects[1], { mesh: 'empty', particles: {} });
  if (/zone/i.test(name)) s.objects.push({ ...s.objects[1], id: 'z', name: 'Cave', mesh: 'empty', zone: { loading: 'script' }, scripts: [] });
  if (/^(animate|animating|stopAnimation|localPos|localRot|part|attach|detach)$/.test(name)) { const me = s.objects[1]; s.objects.push({ ...me, id: 'arm', name: 'Arm', scripts: [], parent: me.id }); me.clips = [{ name: 'Walk', length: 1, keys: [{ t: 0, pose: {} }, { t: 0.5, pose: { arm: [30, 0, 0, 0, 0, 0] } }] }]; if (name.startsWith('local')) me.parent = 'p'; }
  s.assets.sounds.ding = { data: '', format: 'wav', rate: 22050, samples: 1 }; s.assets.scripts['T.as'] = src;
  try { assert.ok(buildGame(s).stats.blocks > 100); } catch (e) { e.message += '\n' + src; throw e; }
});
