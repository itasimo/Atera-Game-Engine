// Tunes made of notes: their sound, and how the game plays them.
import test from 'node:test'; import assert from 'node:assert/strict';
import { newTune, exampleTune, render, tuneSound, readTune, secondsOf, noteOf, noteName, RATE } from '../src/engine/music.js';
import { exportSb3, buildGame } from '../src/engine/game.js'; import { blankGame } from '../src/engine/templates.js'; import { blankLevel } from '../src/sector/levels.js'; import { loadVM } from './helpers.js';

test('a tune lasts as long as its bars, and each note has its pitch', () => {
  const t = { tempo: 120, bars: 1, tracks: [{ voice: 'sine', volume: 100, notes: [[0, 69, 8]] }] }, s = render(t); assert.equal(s.length, RATE * 2); assert.equal(secondsOf(t), 2);
  let up = 0; for (let i = 1; i < RATE / 2; i++) if (s[i - 1] < 0 && s[i] >= 0) up++; assert.ok(Math.abs(up - 220) <= 1, `${up} waves in half a second of A4`); assert.ok(s.slice(RATE * 1.2, RATE * 1.9).every(v => v === 0), 'silent after the note');
  assert.equal(noteOf('A4'), 69); assert.equal(noteName(69), 'A4'); assert.equal(noteOf('H4'), null); assert.equal(noteOf('C9'), null);
});
test('the end rings into the beginning, silent tracks are not heard, and nothing is too loud', () => {
  const one = (at, more) => render({ tempo: 120, bars: 1, tracks: [{ voice: 'pluck', volume: 100, notes: [[at, 60, 1]], ...more }] }); assert.ok(one(15).slice(0, 2000).some(v => Math.abs(v) > 0.01)); assert.ok(one(0, { mute: true }).every(v => v === 0));
  const loud = render({ tempo: 120, bars: 1, tracks: Array.from({ length: 8 }, () => ({ voice: 'square', volume: 100, notes: [[0, 60, 16]] })) }); assert.ok(loud.every(v => Math.abs(v) <= 0.981)); const s = tuneSound(exampleTune()), b = Buffer.from(s.data, 'base64'); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.readUInt32LE(40), s.samples * 2); assert.equal(b.length, 44 + s.samples * 2);
});
test('a tune written by hand is made right, or refused with the reason', () => {
  const no = m => { throw new Error(m); }, t = readTune({ tracks: [{ notes: [[0, 'C4', 2]] }, { voice: 'drums', notes: [[4, 'snare']] }] }, no); assert.deepEqual(t.tracks.map(q => q.notes), [[[0, 60, 2]], [[4, 38, 1]]]); assert.equal(t.tempo, newTune().tempo);
  for (const [bad, why] of [[{ tracks: [{ notes: [[0, 'X']] }] }, /not a note/], [{ tracks: [{ voice: 'drums', notes: [[0, 'C4']] }] }, /not a drum/], [{ tracks: [{ voice: 'harp', notes: [] }] }, /voice can be/], [{ bars: 1, tracks: [{ notes: [[16, 'C4']] }] }, /step/], [{ tempo: 9, tracks: [] }, /tempo/], [{ tracks: [] }, /tracks/]]) assert.throws(() => readTune(bad, no), why);
});
const songs = { Theme: tuneSound({ tempo: 240, bars: 1, tracks: [{ voice: 'sine', volume: 50, notes: [[0, 60, 1]] }] }), Boss: tuneSound({ tempo: 200, bars: 1, tracks: [{ voice: 'sine', volume: 50, notes: [[0, 62, 1]] }] }) };
async function listen(g, long = 1e9) {
  const vm = await loadVM(exportSb3(g).data), log = [], playing = []; let step = 0;
  for (const t of vm.runtime.targets) { t.sprite.sounds.forEach((s, i) => { s.soundId = i; }); t.sprite.soundBank = { playSound(q, id) { log.push(`${q.sprite.name}: ${q.sprite.sounds.find(s => s.soundId === id).name}`); return new Promise(done => playing.push({ q, id, end: step + long, done })); }, stop(q, id) { log.push('stop'); for (const p of playing.splice(0)) p.done(); }, stopAllSounds() { for (const p of playing.splice(0)) p.done(); }, setEffects() {} }; }
  vm.greenFlag(); const run = async n => { for (let i = 0; i < n; i++) { step++; vm.runtime._step(); for (const p of [...playing]) if (p.end <= step) { playing.splice(playing.indexOf(p), 1); p.done(); } await new Promise(r => setImmediate(r)); } }; return { vm, log, run, sprite: () => vm.runtime.targets.find(t => t.sprite.name === 'Music') };
}
for (const [type, make] of [['polygon', blankGame], ['sector', blankLevel]]) test(`${type}: the music of a level repeats, a script changes it, and one that plays is not started again`, async () => {
  const g = make(); g.assets.sounds = songs; g.settings.music = { name: 'Theme', volume: 40 }; g.assets.scripts['M.as'] = 'on update {\n  if key("x") { game.go = 9 }\n  if game.go == 1 { music("Boss", 70) }\n  if game.go == 2 { stopMusic() }\n  if game.go == 3 { music("Theme") }\n  if game.go == 4 { stopSounds() }\n}'; g.objects[0].scripts = [...(g.objects[0].scripts || []), { asset: 'M.as', props: {} }];
  const r = await listen(g, 10), put = v => { for (const t of r.vm.runtime.targets) for (const q of Object.values(t.variables)) if (q.name === 'game.go') q.value = v; }; await r.run(35); const n = r.log.filter(l => l === 'Music: Theme').length; assert.ok(n >= 2 && n <= 4, r.log.join()); assert.equal(r.sprite().volume, 40);
  put(1); r.log.length = 0; await r.run(8); assert.deepEqual(r.log.filter(l => l !== 'stop'), ['Music: Boss']); assert.equal(r.sprite().volume, 70); put(2); await r.run(5); r.log.length = 0; await r.run(30); assert.deepEqual(r.log.filter(l => l !== 'stop'), []);
  put(3); await r.run(5); assert.ok(r.log.includes('Music: Theme')); put(4); await r.run(5); r.log.length = 0; await r.run(30); assert.deepEqual(r.log.filter(l => l !== 'stop'), []);
});
test('a game without music has no blocks about it', () => { assert.ok(!JSON.stringify(buildGame(blankGame()).json).includes('music volume')); });
