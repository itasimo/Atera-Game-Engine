// The start screen, the list of recent projects, a project changed by somebody else, and the pages of docs/.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { FORMAT, migrate, tooNew } from '../src/engine/world.js';
globalThis.window ??= globalThis; const store = {}; globalThis.localStorage = store;
const { ago, TYPES, blankOf } = await import('../src/editor/home.js'), { remember, recents, forget } = await import('../src/editor/files.js'), { S, openScene, adopt, undo, commit } = await import('../src/editor/state.js'); const { exportSb3 } = await import('../src/engine/game.js');

test('every card of the start screen makes a game that works, and has its picture', () => {
  for (const [type, T] of Object.entries(TYPES)) { for (const [key, name, , , make] of T.start) { assert.ok(existsSync(`public/start/${key}.webp`), key); const s = make(); assert.equal(s.type, type, name); assert.ok(exportSb3(s, { quick: true }).data.length > 1000, name); } assert.equal(blankOf(type).type, type); }
});
test('how long ago', () => { const now = new Date(2026, 5, 15, 12).getTime(), h = 36e5; const said = [0, 5 * 6e4, 3 * h, 26 * h, 24 * 5 * h, 24 * 60 * h].map(d => ago(now - d, now)); assert.equal(new Set(said).size, said.length, said.join()); for (const s of said) assert.ok(s && !/NaN|undefined/.test(s), s); });
test('recent projects: the last one first, 12 at most, with what was known of them', () => {
  for (let i = 0; i < 15; i++) remember(`p${i}.atera`, `Game ${i}`, { type: 'polygon', pic: 'data:x' }); assert.equal(recents().length, 12); assert.equal(recents()[0].name, 'Game 14');
  remember('p5.atera', 'Game 5', { type: 'polygon' }); assert.equal(recents()[0].path, 'p5.atera'); assert.equal(recents()[0].pic, 'data:x'); assert.equal(recents().length, 12); forget('p5.atera'); assert.ok(!recents().some(r => r.path === 'p5.atera'));
});
test('a project changed on the disk takes the place of the open one, and undo goes back', () => {
  openScene(blankOf('polygon'), 'a.atera'); S.scene.objects[0].name = 'Mine'; commit(); const mine = JSON.stringify(S.scene.objects), other = blankOf('polygon'); other.name = 'Theirs'; other.objects.push({ mesh: 'cube', name: 'New', x: 1, y: 2, z: 3, sx: 1, sy: 1, sz: 1, scripts: [] });
  adopt(structuredClone(other)); assert.equal(S.dirty, false); assert.equal(S.path, 'a.atera'); assert.equal(S.scene.name, 'Theirs'); assert.ok(S.scene.objects.at(-1).id); undo(); assert.equal(JSON.stringify(S.scene.objects), mine); assert.equal(S.dirty, true);
  const two = { ...structuredClone(other), levels: [{ id: 'l1', name: 'A', data: null }, { id: 'l2', name: 'B', data: { objects: [], settings: {} } }], level: 0 }; adopt(two); assert.equal(S.scene.levels.length, 2); undo(); assert.equal(S.scene.levels, undefined);
});
test('a project says its format, and one from a newer Atera is not spoiled', () => {
  const old = blankOf('polygon'); delete old.format; delete old.world; old.settings.render = { far: 50 }; openScene(old); assert.equal(S.scene.format, FORMAT); assert.equal(S.scene.world.render.far, 50); assert.equal(JSON.parse(JSON.stringify(S.scene)).format, FORMAT);
  const next = { ...blankOf('polygon'), format: FORMAT + 1 }; assert.match(tooNew(next), /newer Atera/); assert.throws(() => migrate(next), /newer Atera/); assert.equal(tooNew(old), '');
});
test('links between the pages of docs/ lead somewhere', () => {
  const slug = h => h.toLowerCase().replace(/`/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-'), heads = f => [...readFileSync(f, 'utf8').matchAll(/^#+\s+(.*)$/gm)].map(m => slug(m[1]));
  for (const [f, dir] of [['README.md', ''], ...readdirSync('docs').filter(f => f.endsWith('.md')).map(f => ['docs/' + f, 'docs/'])]) for (const [, to] of readFileSync(f, 'utf8').matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) { const [p, h] = to.split('#'), file = p ? dir + p : f; assert.ok(existsSync(file), `${f}: ${to}`); if (h) assert.ok(heads(file).includes(h), `${f}: ${to}`); }
});
