import test from 'node:test';
import assert from 'node:assert/strict';
import { runScript, runNative } from './helpers.js';
import { Compiler } from '../src/compiler/compile.js';

const norm = v => typeof v === 'boolean' || v === 'true' || v === 'false' ? String(v) : v === '' || isNaN(v) ? String(v) : +(+v).toFixed(6);
const cases = {
  arithmetic: `let a = 7, b = 2.5; log(a + b * 3 - 1); log((a - b) / 2); log(a % 3); log(-a); log(2 ** 3); log(a ** 2); log(1 + a + 2 + 3); log(a - 1 + 1)`,
  strings: `let n = "Ada"; let s = "Hi " + n + "!"; log(s); log(s.length); log(s[1]); log(\`\${n}-\${1 + 2}\`); log("x" + 1 + 2); log(1 + 2 + "x"); s += 5; log(s); log(s.includes("Ada"))`,
  logic: `let a = 3; log(a > 2 && a < 5); log(a >= 3 || false); log(!(a <= 2)); log(a === 3); log(a !== 3); let v = a > 5 ? "big" : "small"; log(v); let z = 0; log(z || 9); log(a && 4)`,
  shortCircuit: `let n = 0; function f() { n += 1; return true } if (false && f()) log("no"); if (n > 5 && f()) log("no"); if (n < 5 || f()) log("yes"); log(n); if (n == 0 && f()) log("ran"); log(n)`,
  evaluationOrder: `let x = 1; function bump() { x += 10; return x } log(x + bump()); log(bump() - x + bump()); log(bump() * 1000 + bump())`,
  loops: `let s = 0; for (let i = 0; i < 5; i++) s += i; log(s); for (let i = 1; i <= 4; i++) { log(i) } for (let i = 10; i > 0; i -= 3) log(i); let k = 0; while (k < 3) { k++; log(k) } do { k-- } while (k > 0); log(k)`,
  breakContinue: `for (let i = 0; i < 10; i++) { if (i == 2) continue; if (i == 5) break; log(i) } let n = 0; while (true) { n++; if (n > 3) { if (n == 6) break; } log(n) } for (let y = 0; y < 3; y++) { for (let x = 0; x < 3; x++) { if (x == y) break; log(y * 10 + x) } }`,
  loopWithCall: `let q = 0; function next() { q++; return q } while (next() < 4) { log(q) } log(q); for (let i = 0; next() < 9 && i < 100; i++) { if (i == 1) continue; log(i) }`,
  functions: `function area(w, h = 2) { return w * h } const twice = x => x * 2; log(area(3)); log(area(3, 4)); log(twice(area(1, 1)) + area(5)); function abs(v) { if (v < 0) return -v; return v } log(abs(-4) + abs(4)); function mut(v) { v += 1; v *= 2; return v } log(mut(3))`,
  recursion: `function fib(n) { if (n < 2) return n; const a = fib(n - 1); const b = fib(n - 2); return a + b } log(fib(12)); function fact(n) { return n <= 1 ? 1 : n * fact(n - 1) } log(fact(6)); function ev(n) { if (n == 0) return true; return od(n - 1) } function od(n) { if (n == 0) return false; return ev(n - 1) } log(ev(7))`,
  lists: `let a = [5, 3, 8]; a.push(1); log(a.length); log(a[0] + a[3]); a[1] = 7; a[1] += 2; log(a[1]); log(a.pop()); log(a.shift()); log(a.length); log(a.includes(8)); log(a.indexOf(8)); log(a.indexOf(99)); a.unshift(4); log(a[0]); for (const v of a) log(v); a.forEach((v, i) => { log(v * i) }); a.splice(1, 1); log(a.length); a.length = 0; log(a.length); let g = Array(4).fill(6); log(g[3])`,
  bubbleSort: `const a = [9, 4, 7, 1, 8, 2]; for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length - 1 - i; j++) if (a[j] > a[j + 1]) { const t = a[j]; a[j] = a[j + 1]; a[j + 1] = t } for (const v of a) log(v)`,
  math: `log(Math.floor(-2.5)); log(Math.ceil(2.1)); log(Math.abs(-3)); log(Math.sqrt(16)); log(Math.min(3, 1, 2)); log(Math.max(3, 1, 2)); let r = 0.7; log(Math.sin(r)); log(Math.cos(r)); log(Math.atan2(1, -1)); log(Math.atan2(-2, -3)); log(Math.atan2(r, 0)); log(Math.PI); log(Math.hypot(3, 4)); log(Math.sign(-r)); log(Math.trunc(-2.7 * r)); log((3.14159).toFixed(2)); log(Math.round(2.5)); log(7.9 | 0)`,
  switches: `function f(x) { switch (x) { case 1: return "one"; case 2: case 3: return "few"; default: return "many" } } log(f(1)); log(f(3)); log(f(9)); let r = 0; switch (r) { case 0: r = 5; break; case 5: r = 9; break } log(r)`,
  scoping: `let x = 1; { let x = 2; log(x) } log(x); function f() { let x = 3; x++; return x } log(f()); log(x); for (let x = 0; x < 2; x++) log(x); log(x)`,
  ternaryEffects: `let n = 0; function f(v) { n++; return v } let r = f(0) ? f(1) : f(2); log(r); log(n); n > 1 && f(1); log(n)`
};
for (const [name, src] of Object.entries(cases)) test(`compiled "${name}" behaves like JavaScript`, async () => {
  assert.deepEqual((await runScript(src)).map(norm), runNative(src).map(norm));
});
test('errors point at the offending line', () => {
  const c = new Compiler();
  assert.throws(() => c.addUnit({ name: 's', prefix: '', src: 'let a = 1;\nclass Foo {}' }), e => e.line === 2 && /Classes/.test(e.message));
  assert.throws(() => c.addUnit({ name: 's', prefix: '', src: 'let a = ;' }), e => e.line === 1);
});
