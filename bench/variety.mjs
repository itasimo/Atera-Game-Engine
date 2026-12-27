// How long frames take in many random games: node bench/variety.mjs <first seed> <last seed> [adapt] [sector] [out=folder for the .sb3]
// Counts the blocks and pen movements of the real Scratch VM instead of taking the time, so the result does not depend on what else the PC is doing.
// The price of each comes from bench/index.html on one PC (see README). With "adapt" the game sees a clock made of the same numbers, so Keep 30 FPS works as in a real game.
import { writeFileSync } from 'node:fs'; import { fork } from 'node:child_process';
import { exportSb3 } from '../src/engine/game.js'; import { loadVM } from '../tests/helpers.js'; import { makeScene, makeMap, plain } from './scenes.js';
export const COST = { block: 0.000145, move: 0.0045, base: 1 };
const [first, last] = process.argv.slice(2).map(Number), flag = k => process.argv.slice(4).find(a => a === k || a.startsWith(k + '=')), adapt = !!flag('adapt'), out = flag('out')?.slice(4), log = console.log;

async function run(scene, views, on, save) {
  const g = { ...scene, settings: { ...scene.settings, render: { ...scene.settings.render, adapt: on } } }, { data, stats } = exportSb3(g); if (save) writeFileSync(save, data);
  const vm = await loadVM(data), rt = vm.runtime, P = rt._primitives; let blocks = 0, moves = 0, down = false, now = 0, frames = 0; const cost = () => blocks * COST.block + moves * COST.move;
  for (const k in P) { const f = P[k]; P[k] = function (a, u) { blocks++; if (k === 'motion_gotoxy') moves += down; else if (k === 'pen_penDown') { down = true; moves++; } else if (k === 'pen_penUp') down = false; else if (k === 'pen_stamp') moves += 4; else if (k === 'pen_clear') { frames++; rt.requestRedraw(); } return f.call(this, a, u); }; }
  let start = 0; P.sensing_dayssince2000 = () => 9000 + (now + cost() - start) / 864e5; for (const t of rt.targets) t.blocks.resetCache(); vm.greenFlag();
  const T = rt.targets.findLast(t => !t.isStage && t.isOriginal), V = Object.fromEntries(Object.values(T.variables).map(v => [v.name, v])), step = () => { start = cost(); rt._step(); now += Math.max(33.3, cost() - start + COST.base); };
  const res = []; for (const [i, v] of views.entries()) {
    const look = () => ['camX', 'camY', 'camZ', 'camYaw', 'camPitch'].forEach((k, j) => { if (V[k]) V[k].value = v[j]; }); for (let j = 0; j < (on ? i ? 50 : 100 : 4); j++) { look(); step(); }
    const b = blocks, m = moves, f = frames; for (let j = 0; j < 3; j++) { look(); step(); } const n = frames - f || 1; res.push({ ms: (blocks - b) / n * COST.block + (moves - m) / n * COST.move + COST.base, blocks: (blocks - b) / n, moves: (moves - m) / n, grain: +V.grain?.value, detail: +V.detail?.value });
  }
  return { res, faces: stats.faces };
}
if (process.send) process.on('message', async seed => {
  try { console.log = () => {}; const { scene, views, kind } = (flag('sector') ? makeMap : makeScene)(seed), t = await run(scene, views, adapt, out && `${out}/${seed}.sb3`), p = await run(plain(scene), views, adapt, out && `${out}/${seed}p.sb3`); process.send({ seed, kind, t, p }); } catch (e) { process.send({ seed, error: e.stack }); }
});
else {
  const todo = Array.from({ length: last - first + 1 }, (_, i) => first + i), rows = []; let live = 0;
  for (let w = 0; w < 2; w++) { const c = fork(process.argv[1], process.argv.slice(2), { silent: true }); live++; const next = () => todo.length ? c.send(todo.shift()) : (c.kill(), --live || end()); c.on('message', m => { rows.push(m); next(); }); next(); }
  const end = () => {
    rows.sort((a, b) => a.seed - b.seed); const f = v => v.toFixed(0).padStart(4), all = { t: [], p: [] };
    for (const { seed, kind, t, p, error } of rows) { if (error) { log(seed, error.split('\n').slice(0, 3).join(' ')); continue; } all.t.push(...t.res.map(r => r.ms)); all.p.push(...p.res.map(r => r.ms)); log(String(seed).padStart(4), kind.padEnd(10), 'faces', f(t.faces || 0), '| plain', p.res.map(r => f(r.ms)).join(''), '| textures', t.res.map(r => f(r.ms)).join(''), '| kblocks', t.res.map(r => f(r.blocks / 1000)).join(''), 'moves', t.res.map(r => f(r.moves)).join(' '), adapt ? '| grain ' + t.res.map(r => (r.grain || 1).toFixed(1)).join(' ') + ' detail ' + t.res.map(r => (r.detail || 1).toFixed(1)).join(' ') : ''); }
    for (const k of ['p', 't']) { const l = all[k].sort((a, b) => a - b), q = v => l[Math.floor((l.length - 1) * v)].toFixed(1); log({ p: 'plain   ', t: 'textures' }[k], 'median', q(0.5), 'p75', q(0.75), 'p90', q(0.9), 'worst', q(1), '| over 33 ms:', Math.round(l.filter(v => v > 33).length / l.length * 100) + '%'); }
  };
}
