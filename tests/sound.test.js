import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGame, exportSb3 } from '../src/engine/game.js';
import { blankGame } from '../src/engine/templates.js';
import { blankLevel } from '../src/sector/levels.js';
import { loadVM } from './helpers.js';

const wav = { data: btoa('RIFF    WAVE'), format: 'wav', rate: 22050, samples: 22050 };
const cube = (name, x, z, extra = {}) => ({ id: name, name, tag: '', mesh: 'cube', x, y: 1, z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#ffffff', mobility: 'movable', visible: true, scripts: [], ...extra });
const scene = (objects, scripts = {}) => { const g = blankGame(); g.settings.camera = { x: 0, y: 1, z: 0, yaw: 0, pitch: 0, fov: 75, far: 60 }; g.objects = objects.map(o => scripts[o.name] ? { ...o, scripts: [{ asset: o.name + '.as', props: {} }] } : o); g.assets.scripts = Object.fromEntries(Object.entries(scripts).map(([k, s]) => [k + '.as', s])); g.assets.sounds = { Bell: wav, Hum: { ...wav } }; return g; };
/** Play with speakers that only write down what they are told. A sound lasts `long` steps. `drawn`: one frame of the game in each step, as on a screen;
 *  without it nothing is drawn, and Scratch fits as many frames in a step as the computer can. */
async function listen(g, steps = 20, long = 1e9, drawn = false) {
  const vm = await loadVM(exportSb3(g).data), log = [], playing = new Map(); let step = 0;
  let asked = 0; if (drawn) Object.defineProperty(vm.runtime, 'redrawRequested', { get: () => asked++ > 0, set(v) { asked = v ? 1 : 0; } }); // Scratch asks before each round of a step: yes after the first
  for (const t of vm.runtime.targets) { t.sprite.sounds.forEach((s, i) => { s.soundId = i; }); t.sprite.soundBank = { playSound(q, id) { log.push(['play', q.sprite.name, q.sprite.sounds.find(s => s.soundId === id).name, step]); return new Promise(done => playing.set(q.sprite.name, { end: step + long, done })); }, stop(q) { if (playing.has(q.sprite.name)) log.push(['stop', q.sprite.name, '', step]); playing.delete(q.sprite.name); }, stopAllSounds() { playing.delete(t.sprite.name); }, setEffects() {} }; }
  vm.greenFlag(); const run = async n => { for (let i = 0; i < n; i++) { step++; vm.runtime._step(); for (const [k, p] of playing) if (p.end <= step) { playing.delete(k); p.done(); } await new Promise(r => setImmediate(r)); } };
  const dt = vm.runtime.targets.flatMap(t => Object.values(t.variables)).find(v => v.name === 'dt'); if (drawn) for (let i = 0; i < 20000 && !+dt.value; i++) await run(1); // what comes before the first frame of the game does not count
  await run(steps);
  const voice = n => { const t = vm.runtime.targets.find(t => t.sprite.name === n); return { volume: t.volume, pan: t.getCustomState('Scratch.sound')?.effects.pan ?? 0 }; }; return { vm, log, playing, run, voice };
}
const SRC = { sound: { name: 'Hum', loop: true, range: 10, volume: 100, start: 'auto' } };

test('sound: louder when near, and from its side', async () => {
  const at = async (x, z) => { const r = await listen(scene([cube('A', x, z, SRC)])); assert.equal(r.log.length, 1); return r.voice(r.log[0][1]); };
  const near = await at(0, 2), far = await at(0, 7), right = await at(4, 0), left = await at(-4, 0); assert.ok(near.volume > 55 && near.volume < 70, near.volume); assert.ok(far.volume < 12 && far.volume > 5, far.volume); assert.ok(Math.abs(near.pan) < 1); assert.ok(right.pan > 60); assert.ok(left.pan < -60);
});
test('sound: what is too far does not play, and begins and ends as the object comes and goes', async () => {
  assert.equal((await listen(scene([cube('A', 0, 30, SRC)]))).log.length, 0);
  const r = await listen(scene([cube('A', 0, 20, SRC)], { A: 'on update { self.z -= 0.5 }' }), 100, 1e9, true); assert.deepEqual(r.log.map(l => l[0]), ['play', 'stop']); assert.ok(r.log[1][3] - r.log[0][3] > 20, 'it is heard for as long as it is near');
});
test('sound: a loop plays again when it ends, one that does not loop plays once', async () => {
  assert.ok((await listen(scene([cube('A', 0, 2, SRC)]), 40, 5)).log.filter(l => l[0] === 'play').length > 3);
  assert.equal((await listen(scene([cube('A', 0, 2, { sound: { ...SRC.sound, loop: false } })]), 40, 5)).log.filter(l => l[0] === 'play').length, 1);
});
test('sound: play from a script, with range and volume; each in a voice of its own', async () => {
  const r = await listen(scene([cube('A', 3, 2), cube('B', -3, 2)], { A: 'on start { self.play("Bell") }', B: 'on start { self.play("Hum", 40, 50) }' })), of = n => r.voice(r.log.find(l => l[2] === n)[1]); assert.equal(r.log.length, 2); assert.notEqual(r.log[0][1], r.log[1][1]); assert.ok(of('Bell').pan > 0 && of('Hum').pan < 0); assert.ok(of('Hum').volume < 50 && of('Hum').volume > 30);
});
test('sound: when all the voices are busy the quietest one leaves its place', async () => {
  const many = Array.from({ length: 6 }, (_, i) => cube('S' + i, 0, 3 + i, { sound: { ...SRC.sound, range: 20 } })), r = await listen(scene([...many, cube('A', 0, 1)], { A: 'on start { after 0.5 seconds { self.play("Bell") } }' }), 40);
  const bell = r.log.find(l => l[2] === 'Bell'); assert.ok(bell); assert.equal(r.log.filter(l => l[0] === 'stop').length >= 1, true); assert.equal(r.log.filter(l => l[2] === 'Bell').length, 1); assert.ok(r.voice(bell[1]).volume > 80);
});
test('sound: startSound, stopSound and stopSounds', async () => {
  const wait = { sound: { ...SRC.sound, start: 'wait' } }; assert.equal((await listen(scene([cube('A', 0, 2, wait)]))).log.length, 0);
  const r = await listen(scene([cube('A', 0, 2, wait)], { A: 'on start { self.startSound()\n after 0.6 seconds { self.stopSound() } }' }), 40); assert.deepEqual(r.log.map(l => l[0]), ['play', 'stop']);
  const all = await listen(scene([cube('A', 0, 2, SRC)], { A: 'on start { after 0.6 seconds { stopSounds() } }' }), 60); assert.equal(all.log.filter(l => l[0] === 'play').length, 1); assert.equal(all.playing.size, 0);
});
test('sound: a new start of the level begins the sounds again', async () => {
  const r = await listen(scene([cube('A', 0, 2, SRC)], { A: 'on start { after 0.6 seconds { restartLevel() } }' }), 30); assert.deepEqual(r.log.slice(0, 3).map(l => l[0]), ['play', 'stop', 'play']);
});
test('sound: triggers play from an object, in maps too, and games without sounds have no voices', async () => {
  const t = { trigger: { who: 'P', once: true, key: '', actions: [{ do: 'sound', sound: 'Bell', from: 'S' }], leave: [] } }, r = await listen(scene([cube('P', 3, 0), cube('T', 3, 0, { ...t, sx: 3, sy: 3, sz: 3, visible: false }), cube('S', -3, 3)])); assert.equal(r.log[0]?.[2], 'Bell'); assert.ok(r.voice(r.log[0][1]).pan < 0);
  const names = g => buildGame(g).json.targets.map(t => t.name); assert.ok(!names(scene([cube('A', 0, 2)])).some(n => /Voice/.test(n)));
  const map = blankLevel(); map.assets.sounds = { Hum: wav }; const q = map.objects.find(o => o.name !== 'Player') || map.objects[0], cam = map.settings.camera; Object.assign(q, SRC, { x: cam.x + 2, z: cam.z }); const s = await listen(map); assert.equal(s.log[0]?.[2], 'Hum');
});
test('sound: mistakes are explained', () => {
  assert.throws(() => buildGame(scene([cube('A', 0, 2, { sound: { name: 'Nope' } })])), /does not exist/); assert.throws(() => buildGame(scene([cube('A', 0, 2)], { A: 'on start { self.startSound() }' })), /no sound/); assert.throws(() => buildGame(scene([cube('A', 0, 2)], { A: 'on start { self.play() }' })), /needs a sound/);
});
