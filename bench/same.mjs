// Does a change of the engine draw the same pictures? node bench/same.mjs save <folder> [first seed] [last seed] before it, node bench/same.mjs check <folder> after it.
// Writes down every movement of the pen, every colour and every stamp of ready-made and random games, in the real Scratch VM: what is painted, where and in which order.
// Coordinates may differ by a hundredth of a pixel, which is the rounding of the sums, and nothing else may.
// The clock is made of the number of the frame, and Keep 30 FPS is off, so that only a change of the drawing can change the result. It also counts the blocks.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { fork } from 'node:child_process';
import * as T from '../src/engine/templates.js'; import { campGame } from '../src/engine/camp.js'; import { storyGame } from '../src/engine/story.js';
import { exportSb3 } from '../src/engine/game.js'; import { loadVM } from '../tests/helpers.js'; import { makeScene, random } from './scenes.js';
const GAMES = { arena: T.arenaGame, lava: T.lavaGame, coin: T.coinGame, village: T.villageGame, house: T.houseGame, camp: campGame, story: storyGame };
const DRAW = /^(pen_|motion_gotoxy|motion_sety|motion_setx|looks_switchcostumeto|looks_setsizeto|looks_seteffectto)/;
const code = s => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h; }, value = v => v === Infinity || v === 'Infinity' ? 1e30 : v === -Infinity ? -1e30 : typeof v === 'number' || (v !== '' && !isNaN(v)) ? +v : code(String(v));

/** Movable boxes that turn, tilt, go into each other, through walls and past the camera: what is hardest to put in the right order. */
function shake(scene, seed) {
  const R = random(seed * 31 + 7); let n = 0; scene.objects = scene.objects.map(o => {
    if (o.mesh !== 'cube' && o.mesh !== 'cylinder' || n > 7 || R() > 0.3) return o; n++; return { ...o, mobility: 'movable' };
  }); return scene;
}
async function run(name, file, check) {
  const seed = +name, made = seed ? makeScene(seed) : null, scene = made ? shake(made.scene, seed) : GAMES[name]();
  const g = { ...scene, settings: { ...scene.settings, render: { ...scene.settings.render, adapt: false } } }, r = exportSb3(g), vm = await loadVM(r.data), rt = vm.runtime, P = rt._primitives;
  let blocks = 0, frame = 0, log = null, h = []; const pics = [];
  for (const k in P) { const f = P[k], d = DRAW.test(k); P[k] = function (a, u) { blocks++; if (d && log) { h.push(code(k)); for (const q in a) if (q !== 'mutation') h.push(value(a[q])); } if (k === 'pen_clear') rt.requestRedraw(); return f.call(this, a, u); }; } // one frame of the game in each step, as with a screen
  Object.defineProperty(rt.sequencer.constructor, 'WARP_TIME', { get: () => 1e9, configurable: true });
  // waits use the clock of the computer: here it goes on by one frame at each step, in which every script runs once
  Date.now = () => 1.7e12 + frame * 1000 / 30; performance.now = () => frame * 1000 / 30; let turns = 0; rt.sequencer.timer.timeElapsed = () => turns++ ? 1e9 : 0;
  P.sensing_dayssince2000 = () => 9000 + frame / 30 / 86400; let rnd = random(5); P.operator_random = a => { const lo = Math.min(+a.FROM, +a.TO), hi = Math.max(+a.FROM, +a.TO); return String(a.FROM).includes('.') || String(a.TO).includes('.') ? lo + rnd() * (hi - lo) : lo + Math.floor(rnd() * (hi - lo + 1)); };
  for (const t of rt.targets) t.blocks.resetCache(); vm.greenFlag();
  const main = rt.targets.findLast(t => !t.isStage && t.isOriginal), V = Object.fromEntries(Object.values(main.variables).map(v => [v.name, v])), L = n => V[n]?.value, R = random((seed || 3) + 1000);
  const step = () => { frame++; turns = 0; rt._step(); }; for (let i = 0; i < 6; i++) step(); blocks = 0; let count = 0;
  const shot = () => { h = []; log = true; step(); log = null; pics.push(h); count++; };
  if (made) { // the camera in each place, and the movable objects somewhere else each time
    const still = k => k % 3 === 2, dyn = L('oDyn') || [], X = L('oX'), Y = L('oY'), Z = L('oZ'), at = dyn.map((d, i) => +d ? i : -1).filter(i => i >= 0), from = at.map(i => [+X[i], +Y[i], +Z[i]]);
    for (const v of made.views) for (let k = 0; k < 6; k++) {
      at.forEach((i, j) => { if (R() < 0.7) { const far = R() < 0.3 ? 6 : 1.2; X[i] = from[j][0] + (R() - 0.5) * far; Y[i] = from[j][1] + (R() - 0.3) * far * 0.5; Z[i] = from[j][2] + (R() - 0.5) * far; if (L('oRY')) L('oRY')[i] = R() < 0.4 ? 0 : R() * 360; if (L('oRX') && R() < 0.3) L('oRX')[i] = R() * 60 - 30; } });
      if (!still(k)) ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].forEach((n, j) => { if (V[n]) V[n].value = v[j] + (j < 3 ? (R() - 0.5) * 0.8 : (R() - 0.5) * (j === 3 ? 70 : 16)); }); shot();
    }
  } else { // the game as it is played, with keys held for a while
    const keys = ['ArrowUp', 'ArrowLeft', 'ArrowRight', ' ', 'ArrowDown', 'w', 'a', 'd']; for (let i = 0; i < 90; i++) { if (i % 9 === 0) for (const key of keys) vm.postIOData('keyboard', { key, isDown: R() < 0.35 }); shot(); }
  }
  const all = new Float64Array([...pics.map(p => p.length)].concat(...pics)), at = `${file}/${name}.bin`; let bad = [];
  if (check) { const b = readFileSync(at), w = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let q = pics.length; for (const [i, p] of pics.entries()) { if (w[i] !== p.length || p.some((v, j) => Math.abs(v - w[q + j]) > 0.01)) { const j = p.findIndex((v, j) => !(Math.abs(v - w[q + j]) <= 0.01)); bad.push([i, p.length - w[i], j, p[j], w[q + j]]); } q += w[i]; } }
  else writeFileSync(at, new Uint8Array(all.buffer));
  return { name, bad, pics: pics.length, blocks: Math.round(blocks / count) };
}
if (process.send) process.on('message', async ([name, file, check]) => { const log = console.log; console.log = () => {}; try { process.send(await run(name, file, check)); } catch (e) { process.send({ name, error: e.stack }); } console.log = log; });
else {
  const [mode, file, a = 501, b = 516] = process.argv.slice(2), was = mode === 'check' ? JSON.parse(readFileSync(file + '/games.json')) : null, names = was ? Object.keys(was) : [...Object.keys(GAMES), ...Array.from({ length: b - a + 1 }, (_, i) => String(+a + i))], out = {}, todo = [...names]; let live = 2; mkdirSync(file, { recursive: true });
  const end = () => {
    let bad = 0, x = 0, y = 0; for (const n of names) { const o = out[n], w = was?.[n]; if (o.error) { if (w || was) bad++; delete out[n]; console.log(n, o.error.split('\n').slice(0, 3).join(' ')); continue; } y += o.blocks; if (!w) { console.log(n, o.pics, 'pictures', o.blocks, 'blocks'); continue; } x += w.blocks; const d = o.bad; bad += d.length; console.log(n.padEnd(8), d.length ? `DIFFERENT: ${d.length} of ${o.pics} ${JSON.stringify(d.slice(0, 3))}` : `same ${o.pics}`, `blocks ${w.blocks} -> ${o.blocks} (${((o.blocks / w.blocks - 1) * 100).toFixed(1)}%)`); }
    if (was) console.log(bad ? `${bad} pictures are different` : 'all the pictures are the same', `, blocks ${((y / x - 1) * 100).toFixed(1)}%`); else writeFileSync(file + '/games.json', JSON.stringify(out)); process.exitCode = bad ? 1 : 0;
  };
  for (let i = 0; i < 2; i++) { const c = fork(process.argv[1], [], { silent: true }), next = () => todo.length ? c.send([todo.shift(), file, !!was]) : (c.kill(), --live || end()); c.on('message', m => { out[m.name] = m; next(); }); next(); }
}
