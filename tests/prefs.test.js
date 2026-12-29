// Editor Settings and Ctrl+P: what does not need a window.
import test from 'node:test'; import assert from 'node:assert/strict';
import { clean, DEFAULTS, setPrefs, prefs, onPrefs } from '../src/editor/prefs.js';
import { search } from '../src/editor/palette.js';
test('settings that make no sense go back to normal or to the nearest that does', () => {
  assert.deepEqual(clean(null), DEFAULTS); assert.deepEqual(clean('x'), DEFAULTS);
  const p = clean({ font: 900, flySpeed: 'fast', snapMove: 0, grid: 'no', wrap: true, volume: NaN, other: 1 });
  assert.equal(p.font, 30); assert.equal(p.flySpeed, DEFAULTS.flySpeed); assert.ok(p.snapMove > 0); assert.equal(p.grid, true); assert.equal(p.wrap, true); assert.equal(p.volume, 100); assert.ok(!('other' in p));
});
test('a change is kept and told', () => {
  const kept = globalThis.localStorage; Object.defineProperty(globalThis, 'localStorage', { value: {}, configurable: true, writable: true }); let told;
  onPrefs((p, c) => { told = c; }); setPrefs({ snapTurn: 45 }); assert.equal(prefs.snapTurn, 45); assert.deepEqual(told, { snapTurn: 45 }); assert.equal(JSON.parse(localStorage['atera.prefs']).snapTurn, 45); setPrefs({ ...DEFAULTS }); globalThis.localStorage = kept;
});
test('the search puts first what starts with the words', () => {
  const l = ['Ungroup', 'Barrel group', 'Group', 'Group of trees', 'Play'].map(label => ({ label, kind: 'Object' }));
  assert.deepEqual(search(l, 'group').map(i => i.label), ['Group', 'Group of trees', 'Barrel group', 'Ungroup']);
  assert.equal(search(l, 'object play')[0].label, 'Play'); assert.equal(search(l, 'zzz').length, 0); assert.equal(search(l, '').length, 5);
});
test('MCP: the text for the assistants is right also with Windows paths and spaces', async () => {
  const { claudeCode, configOf, status } = await import('../src/editor/mcp.js'), p = 'C:\\My games\\Atera\\mcp\\server.mjs';
  assert.equal(claudeCode(p), 'claude mcp add --scope user atera -- node "C:/My games/Atera/mcp/server.mjs"');
  assert.deepEqual(JSON.parse(configOf(p)), { mcpServers: { atera: { command: 'node', args: ['C:/My games/Atera/mcp/server.mjs'] } } }); assert.equal((await status(p)).node, null);
});
