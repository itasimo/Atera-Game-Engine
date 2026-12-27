import { createRequire } from 'node:module';
import { Compiler } from '../src/compiler/compile.js';
import { buildProject, packSb3, svgAsset } from '../src/compiler/sb3.js';
import * as B from '../src/compiler/ir.js';
const require = createRequire(import.meta.url);
const quiet = console.log;
const VM = require('scratch-vm');
const ScratchStorage = require('scratch-storage');
require('minilog').disable();

const blank = svgAsset('blank', '<svg version="1.1" width="0" height="0" viewBox="0 0 0 0" xmlns="http://www.w3.org/2000/svg"></svg>');
export const assets = { costumes: [blank], backdrop: { ...blank, name: 'backdrop1' } };

export async function loadVM(sb3) {
  const vm = new VM();
  vm.attachStorage(new ScratchStorage());
  await vm.loadProject(sb3);
  vm.runtime.currentStepTime = 1000 / 30;
  return vm;
}
/** Compile a snippet, run it in the real Scratch VM and return the contents of the "out" list. */
export async function runScript(src) {
  const c = new Compiler({ calls: { log: { fn: (cx, a) => { cx.emit(B.push('out', cx.expr(a[0]))); } } } });
  c.list('out');
  const u = c.addUnit({ name: 'test', prefix: 't.', src });
  c.inferTypes();
  const init = c.lowerInit(u);
  c.lowerFunctions();
  const p = buildProject({ vars: c.vars, lists: c.lists, procs: c.procs, scripts: [{ op: 'event_whenflagclicked', body: init }] }, assets);
  const vm = await loadVM(packSb3(p));
  vm.greenFlag();
  for (let i = 0; i < 40 && vm.runtime.threads.length; i++) vm.runtime._step();
  const stage = vm.runtime.targets.findLast(t => !t.isStage && t.isOriginal);
  return Object.values(stage.variables).find(v => v.name === 'out').value;
}
/** Same snippet, evaluated by the host JavaScript engine. */
export function runNative(src) {
  const out = [];
  new Function('log', src)(v => out.push(v));
  return out;
}
void quiet;
