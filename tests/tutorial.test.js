// The guided tutorial: every step can be shown, and what it writes works in the project it starts from.
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildGame } from '../src/engine/game.js';
globalThis.window ??= {}; const { lessonsOf } = await import('../src/editor/tutorial.js'), { blankOf } = await import('../src/editor/home.js');
test('the scripts of the tutorial work in the blank projects', () => {
  for (const type of ['polygon', 'sector']) {
    const l = lessonsOf(type); assert.ok(l.length > 8); for (const s of l) assert.ok(s.title && s.text && s.done, s.title);
    for (const s of l.filter(s => s.code)) { const g = blankOf(type); let o = g.objects.at(-1); if (type === 'sector') g.objects.push(o = { ...o, id: 'd', name: 'Demon', picture: 'demon', scripts: [] }); g.assets.scripts['T.as'] = s.code; o.scripts = [{ asset: 'T.as', props: {} }]; assert.ok(buildGame(g), s.title); }
  }
});
