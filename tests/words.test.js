// The languages of the editor.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { setLanguage, setOwn, tr } from '../src/editor/words.js'; import it from '../src/editor/languages/it.js';
test('texts, numbers and names inside them, and the words of the person', () => {
  assert.equal(setLanguage('en'), 'en'); assert.equal(tr('Save'), 'Save'); assert.equal(setLanguage('it'), 'it'); assert.equal(tr('Save'), 'Salva');
  assert.equal(tr('12 rooms, 3 things'), '12 stanze, 3 cose'); assert.equal(tr('Atera kept a copy, 5 minutes ago.'), 'Atera ne ha tenuto una copia, 5 minuti fa.'); assert.equal(tr('Remove Bolt.as'), 'Togli Bolt.as');
  // sentences that are not here are not touched by the short ones, such as "{0} of {1}"
  for (const s of ['Turns the first of the list, in the middle of the game', 'Something: a lot of blocks', 'self.x += 1', '42']) assert.equal(tr(s), s);
  assert.equal(tr('Door'), 'Porta'); setOwn(s => s === 'Door'); assert.equal(tr('Door'), 'Door'); assert.equal(tr('Door', true), 'Porta'); setOwn(() => false); setLanguage('en');
});
test('every translation has the same pieces, and its English text is still in the editor', () => {
  const code = [...readdirSync('src/editor').filter(f => f.endsWith('.js')).map(f => 'src/editor/' + f), ...readdirSync('src/engine').map(f => 'src/engine/' + f), 'src/sector/textures.js'].map(f => readFileSync(f, 'utf8')).join('\n').replace(/\\(['"`])/g, '$1');
  const lost = []; for (const [a, b] of Object.entries(it)) {
    const n = s => [...new Set([...s.matchAll(/\{(\d)\}/g)].map(m => m[1]))]; assert.ok(n(b).every(k => n(a).includes(k)), a); assert.equal(/ $/.test(a), / $/.test(b), a);
    if (!a.split(/\{\d\}/).every(p => code.includes(p.trim()))) lost.push(a);
  }
  assert.ok(lost.length < 45, lost.length + ' are not used any more: ' + lost.slice(0, 60).join(' | '));
});
