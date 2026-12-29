import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** A page with nothing in it but keys. */
const page = new EventTarget(); globalThis.addEventListener = page.addEventListener.bind(page); globalThis.removeEventListener = page.removeEventListener.bind(page);
const { enter } = await import('../src/editor/dom.js');
const press = (on, type, key, repeat = false) => { const e = Object.assign(new Event(type, { cancelable: true }), { key, repeat, isComposing: false }); on.dispatchEvent(e); return e.defaultPrevented; };
const field = () => { const f = new EventTarget(), closed = []; f.closest = () => ({ close: b => closed.push(b) }); return { f: enter(f, 'OK'), closed }; };

test('dialog: Enter closes it once, and does not press the button that has the focus after it', () => {
  const { f, closed } = field(); assert.equal(press(f, 'keydown', 'a'), false); assert.deepEqual(closed, []);
  assert.equal(press(f, 'keydown', 'Enter'), true, 'the key ends here'); assert.deepEqual(closed, ['OK']);
  assert.equal(press(page, 'keydown', 'Enter', true), true, 'a key that is still down does nothing'); press(page, 'keyup', 'Enter');
  assert.equal(press(page, 'keydown', 'Enter', true), false, 'and then keys are as before');
});
test('dialog: an Enter that was already down when it opened does not close it', () => {
  const { f, closed } = field(); press(f, 'keydown', 'Enter', true); assert.deepEqual(closed, []);
});
test('code editor: the line of the cursor lets the selection behind it be seen', () => {
  const color = /'\.cm-activeLine': \{ background: '#([0-9a-f]+)' \}/.exec(readFileSync(new URL('../src/editor/code.js', import.meta.url), 'utf8'))?.[1]; assert.equal(color?.length, 8, 'a color with its opacity'); assert.ok(parseInt(color.slice(6), 16) < 40);
});
