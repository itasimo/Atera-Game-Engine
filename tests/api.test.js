// Every snippet the editor suggests has to compile.
import test from 'node:test';
import assert from 'node:assert';
import { API } from '../src/lang/api.js';
import { blankGame } from '../src/engine/templates.js';
import { buildGame } from '../src/engine/game.js';

const FILL = { dx: 1, dy: 0, dz: 1, distance: 1, x: 1, y: 1, w: 1, h: 1, v: 1, a: 1, b: 2, t: 0.5, value: 1, sound: 'ding', message: 'hi', State: 'Idle', name: 'hi', Tag: 'Coin', Bullet: 'Player', Enemy: 'Coin' };
const fill = s => s.replace(/\$\{([^{}]*)\}/g, (_, k) => k in FILL ? FILL[k] : k);
for (const [group, list] of API) for (const [name, snippet] of list) test(`${group}: ${name}`, () => {
  const code = fill(snippet || name); let src;
  if (group === 'Events') src = name === 'after' ? `on start {\n${code.replace('{  }', '{ self.x = 1 }')}\n}` : code;
  else if (name === 'send') src = `on message "hi" { self.x = 1 }\non start { ${code} }`;
  else if (name === 'become') src = `state Idle { on update { self.x += 1 } }\non start { ${code} }`;
  else if (name === 'all') src = `on start { for c in ${code} { c.x = 1 } }`;
  else if (name === 'game') src = 'on start { game.lives = 3 }';
  else {
    const e = group === 'Object' ? 'self.' + code : code;
    src = `on update {\n  ${snippet && !/^(key|pressed|touches|distanceTo|random|clamp|lerp|sin|cos|tan|atan2|abs|floor|ceil|round|sqrt|min|max|sign)/.test(name) ? e : /\.pos$|\.rot$|\.size$/.test(e) ? `var p = ${e}` : `log(${e.replace('()', '(1)')})`}\n}`;
  }
  src = src.replace(/(atan2|min|max)\((1?)\)/, '$1(1, 2)').replace(/(sin|cos|tan|abs|floor|ceil|round|sqrt|sign)\(\)/, '$1(1)');
  const s = blankGame(); s.objects[1].scripts = [{ asset: 'T.as', props: {} }]; s.objects[1].mobility = 'movable';
  s.objects.push({ ...s.objects[1], id: 'p', name: 'Player', tag: 'Coin', scripts: [] });
  s.assets.sounds.ding = { data: '', format: 'wav', rate: 22050, samples: 1 }; s.assets.scripts['T.as'] = src;
  try { assert.ok(buildGame(s).stats.blocks > 100); } catch (e) { e.message += '\n' + src; throw e; }
});
