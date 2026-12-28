// The order of lists after a row is dragged: the rest of drag and drop needs a browser.
import test from 'node:test'; import assert from 'node:assert/strict';
globalThis.addEventListener ||= () => {}; const { moved } = await import('../src/editor/drag.js');
const go = (from, to, after) => { const l = [...'abcd'], f = moved({ list: l, i: from }, l, to, after); f?.(); return f && l.join(''); };
test('a row is moved before or after another one', () => {
  assert.equal(go(0, 2, false), 'bacd'); assert.equal(go(0, 2, true), 'bcad'); assert.equal(go(3, 0, false), 'dabc'); assert.equal(go(1, 3, true), 'acdb');
});
test('nothing happens where it already is', () => { assert.equal(go(1, 1, false), null); assert.equal(go(1, 1, true), null); assert.equal(go(1, 0, true), null); assert.equal(go(1, 2, false), null); });
test('a row goes from one list to another', () => { const a = [1, 2, 3], b = [7, 8]; moved({ list: a, i: 1 }, b, 0, true)(); assert.deepEqual([a, b], [[1, 3], [7, 2, 8]]); });
