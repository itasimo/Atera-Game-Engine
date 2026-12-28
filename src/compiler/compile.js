// Atera JavaScript → Scratch compiler.
//
// Takes units of (a dialect of) JavaScript and lowers them to Scratch blocks. Highlights:
//  * top-level and local variables become Scratch variables, arrays become Scratch lists
//  * functions become "run without screen refresh" custom blocks, "inline" functions are expanded in place
//  * constants are folded and dead branches removed before a single block is emitted
//  * break / continue / early return / recursion / short-circuit / nested calls keep JavaScript semantics
import { parse } from 'acorn';
import * as B from './ir.js';

export class CompileError extends Error {
  constructor(message, unit, node) {
    super(message);
    this.unit = unit;
    this.line = node?.loc?.start.line ?? 1;
    this.column = node?.loc?.start.column ?? 0;
    this.start = node?.start ?? 0; this.end = node?.end ?? 0;
  }
}

const RAD = 180 / Math.PI;
const merge = (a, b) => !a ? b : !b ? a : a === b ? a : (a === 'str' || b === 'str') ? 'str' : 'num';
const children = n => {
  const out = [];
  for (const k in n) {
    if (k === 'loc' || k[0] === '_') continue;
    const v = n[k];
    if (Array.isArray(v)) { for (const c of v) if (c && c.type) out.push(c); } else if (v && v.type) out.push(v);
  }
  return out;
};
const some = (n, f) => f(n) || children(n).some(c => some(c, f));
const isLoop = n => /^(For|While|DoWhile|ForOf|ForIn)/.test(n.type);
const isFn = n => /Function/.test(n.type);
/** Does `n` contain a break/continue that targets the enclosing loop? */
const jumps = (n, kind) => {
  if (n.type === kind + 'Statement') return true;
  if (isFn(n) || isLoop(n)) return false;
  if (n.type === 'SwitchStatement' && kind === 'Break') return false;
  return children(n).some(c => jumps(c, kind));
};
/** x++ inside: the value before it has to be read first */
const steps = n => some(n, x => x.type === 'UpdateExpression');
const dotted = n => n.type === 'Identifier' ? n.name
  : n.type === 'MemberExpression' && !n.computed ? (dotted(n.object) && dotted(n.object) + '.' + n.property.name) : null;

const MATH = {
  abs: 'abs', floor: 'floor', ceil: 'ceiling', sqrt: 'sqrt', exp: 'e ^', log: 'ln', log10: 'log'
};
const MATH_TRIG = { sin: 'sin', cos: 'cos', tan: 'tan' };
const MATH_ARC = { asin: 'asin', acos: 'acos', atan: 'atan' };

export class Compiler {
  /**
   * @param api { values: {'camera.x': {var|const|get,set,type}}, calls: {'scene.get': {type, fn(cx,args,node)}},
   *              props: {x: {list, type}}, methods: {move: {fn, type}} }
   */
  constructor(api = {}) {
    this.api = { values: {}, calls: {}, props: {}, methods: {}, ...api };
    this.vars = new Map();   // scratch variable name -> initial value
    this.lists = new Map();  // scratch list name -> initial contents
    this.procs = [];
    this.globals = new Map();
    this.used = new Set();
    this.units = [];
    this.warnings = [];
  }
  fail(msg, node) { throw new CompileError(msg, this.unit?.name, node); }
  unique(name) { let n = name, k = 2; while (this.used.has(n)) n = name + ' ' + k++; this.used.add(n); return n; }
  variable(name, init = 0) { this.used.add(name); if (!this.vars.has(name)) this.vars.set(name, init); return name; }
  list(name, init = []) { this.used.add(name); if (!this.lists.has(name)) this.lists.set(name, init); return name; }
  globalList(name, init, type = 'num') { this.list(name, init); this.globals.set(name, { kind: 'list', name, list: name, elem: type, t: 'arr', external: true }); }
  globalVar(name, init = 0, type = 'num') { this.variable(name, init); this.globals.set(name, { kind: 'var', name, v: name, t: type, assigned: true, external: true }); }
  globalConst(name, value) { this.globals.set(name, { kind: 'var', name, constVal: value, t: typeof value === 'string' ? 'str' : 'num', external: true }); }

  // ---------------------------------------------------------------- analysis
  /** unit: {name, src, prefix, runtime, consts, self} */
  addUnit(unit) {
    this.unit = unit; if (unit.api) this.api = unit.api;
    try {
      unit.ast = unit.parse ? unit.parse(unit.src) : parse(unit.src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
    } catch (e) {
      if (e.line) throw Object.assign(new CompileError(e.message, unit.name), { line: e.line, column: e.column, start: e.start, end: e.end });
      throw Object.assign(new CompileError(e.message.replace(/ \(\d+:\d+\)$/, ''), unit.name), { line: e.loc?.line ?? 1, column: e.loc?.column ?? 0, start: e.pos ?? 0, end: (e.pos ?? 0) + 1 });
    }
    unit.scope = unit.runtime ? this.globals : new Map();
    unit.fns = [];
    unit.assigns = [];
    unit.calls = [];
    for (const k in unit.consts || {}) unit.scope.set(k, { kind: 'var', name: k, constVal: unit.consts[k].value ?? unit.consts[k], t: unit.consts[k].type || (typeof unit.consts[k] === 'string' ? 'str' : 'num'), external: true });
    unit.expand?.(unit);
    this.declareBody(unit.ast.body, [unit.scope], unit, null);
    this.units.push(unit);
    return unit;
  }
  declareVar(id, scope, unit, fn, init, isConst, list = false) {
    if (id.type !== 'Identifier') this.fail('Destructuring is not supported: declare one variable at a time', id);
    if (scope.has(id.name) && !scope.get(id.name).external) this.fail(`"${id.name}" is already declared in this block`, id);
    if (unit.runtime && !fn && scope.get(id.name)?.kind === 'list') this.fail(`"${id.name}" is already a list of the engine`, id);
    const base = unit.prefix + (fn ? fn.name + '.' : '') + id.name;
    const b = { kind: 'var', name: id.name, base, isConst, t: null, init, fn };
    const isArr = list || init && (init.type === 'ArrayExpression' || this.arrayInit(init));
    if (isArr) { b.kind = 'list'; b.t = 'arr'; b.elem = null; }
    scope.set(id.name, b);
    id._b = b;
    if (!isArr && init) unit.assigns.push([b, init]);
    if (init?.type === 'ArrayExpression') for (const e of init.elements) if (e) unit.assigns.push([b, e, true]);
    return b;
  }
  arrayInit(init) {
    if (init.type === 'NewExpression' && init.callee.name === 'Array') return { n: init.arguments[0], fill: null };
    if (init.type === 'CallExpression') {
      const c = init.callee;
      if (c.name === 'Array') return { n: init.arguments[0], fill: null };
      if (c.type === 'MemberExpression' && c.property.name === 'fill') { const a = this.arrayInit(c.object); return a && { n: a.n, fill: init.arguments[0] }; }
      if (this.api.calls[dotted(c)]?.type === 'arr') return { api: init };
    }
    return null;
  }
  declareFn(node, name, scope, unit) {
    if (node.async || node.generator) this.fail('async functions and generators are not supported', node);
    const inline = node.body.type === 'BlockStatement' && node.body.body[0]?.directive === 'inline';
    const f = { kind: 'fn', name, node, inline, params: [], ret: null, unit, base: unit.prefix + name, callees: new Set(), used: false };
    scope.set(name, f);
    unit.fns.push(f);
    return f;
  }
  declareBody(body, chain, unit, fn) {
    const scope = chain[chain.length - 1];
    for (const n of body) if (n.type === 'FunctionDeclaration') {
      if (fn) this.fail('Functions can only be declared at the top level of the script', n);
      this.declareFn(n, n.id.name, scope, unit);
    }
    for (const n of body) this.scan(n, chain, unit, fn);
    if (!fn && scope === unit.scope) for (const f of unit.fns) this.scanFn(f, chain, unit);
  }
  scanFn(f, chain, unit) {
    const scope = new Map();
    const inner = [...chain, scope];
    for (const p of f.node.params) {
      let id = p, def = null;
      if (p.type === 'AssignmentPattern') { id = p.left; def = p.right; }
      if (id.type !== 'Identifier') this.fail('Only plain parameters are supported', p);
      const b = { kind: 'param', name: id.name, base: f.base + '.' + id.name, t: null, fn: f, def };
      if (def) { unit.assigns.push([b, def]); this.scan(def, chain, unit, f); }
      scope.set(id.name, b); id._b = b; f.params.push(b);
    }
    if (f.node.body.type === 'BlockStatement') this.scan(f.node.body, inner, unit, f);
    else { this.scan(f.node.body, inner, unit, f); unit.assigns.push([f, f.node.body, false, true]); }
  }
  /** A variable of an event that goes on after a wait: it is declared in the script, and this gives it its value. */
  keep(d, chain, unit) {
    const b = d.id._b = this.lookup(d.id.name, chain); b.assigned = true;
    if (b.kind !== 'list') { if (d.init) unit.assigns.push([b, d.init]); return; }
    b.mutated = true; if (d.init.type === 'ArrayExpression') for (const e of d.init.elements) unit.assigns.push([b, e, true]);
  }
  lookup(name, chain) { for (let k = chain.length - 1; k >= 0; k--) if (chain[k].has(name)) return chain[k].get(name); return null; }

  scan(n, chain, unit, fn) {
    const go = (c, ch = chain) => c && this.scan(c, ch, unit, fn);
    const scope = chain[chain.length - 1];
    switch (n.type) {
      case 'FunctionDeclaration': return;
      case 'BlockStatement': { const s = [...chain, new Map()]; for (const c of n.body) go(c, s); return; }
      case 'SwitchStatement': { go(n.discriminant); const s = [...chain, new Map()]; for (const c of n.cases) { go(c.test, s); for (const x of c.consequent) go(x, s); } return; }
      case 'VariableDeclaration':
        for (const d of n.declarations) {
          if (d.init && isFn(d.init)) {
            if (fn || scope !== unit.scope) this.fail('Functions can only be declared at the top level of the script', d);
            this.declareFn(d.init, d.id.name, scope, unit); continue;
          }
          if (d.bare) { this.declareVar(d.id, scope, unit, fn, null, n.kind === 'const', d.list); continue; }
          go(d.init);
          if (d.kept) { this.keep(d, chain, unit); continue; }
          this.declareVar(d.id, scope, unit, fn, d.init, n.kind === 'const');
        }
        return;
      case 'ForStatement': { const s = [...chain, new Map()]; go(n.init, s); go(n.test, s); go(n.update, s); go(n.body, s); return; }
      case 'ForOfStatement': {
        go(n.right);
        const s = [...chain, new Map()];
        if (n.left.type !== 'VariableDeclaration') this.fail('Use: for (const item of list)', n);
        const b = this.declareVar(n.left.declarations[0].id, s[s.length - 1], unit, fn, null, false);
        n._item = b; unit.assigns.push([b, n.right, false, false, true]);
        go(n.body, s); return;
      }
      case 'Identifier': {
        const b = this.lookup(n.name, chain);
        if (b) { n._b = b; b.uses = (b.uses || 0) + 1; }
        return;
      }
      case 'MemberExpression': {
        const o = n.object; if (unit.self && !n.computed && o.type === 'MemberExpression' && !o.computed && 'xyz'.includes(n.property.name)) o._axis = n;
        go(o); if (n.computed) go(n.property);
        // not something of the engine: a variable in the script of an object, found when all the scripts are known
        if (unit.self && !n.computed && !n._called && !this.api.props[n.property.name] && n.property.name !== 'length' && !(o.type === 'Identifier' && !o._b) && o._b?.kind !== 'list') (unit.far ||= []).push(n);
        return;
      }
      case 'Property': go(n.value); return;
      case 'CallExpression': {
        const c = n.callee;
        if (unit.runtime && (c.name === '$repeat' || c.name === '$until')) { go(n.arguments[0]); go(n.arguments[1].body); return; }
        if (c.type === 'MemberExpression' && c.property.name === 'forEach') {
          const cb = n.arguments[0];
          if (!cb || !isFn(cb)) this.fail('forEach needs an inline function: list.forEach(item => { ... })', n);
          go(c.object);
          const s = [...chain, new Map()];
          n._item = this.declareVar(cb.params[0] || { type: 'Identifier', name: '_' }, s[s.length - 1], unit, fn, null, false);
          if (cb.params[1]) { n._idx = this.declareVar(cb.params[1], s[s.length - 1], unit, fn, null, false); n._idx.t = 'num'; }
          unit.assigns.push([n._item, c.object, false, false, true]);
          go(cb.body, s);
          return;
        }
        if (c.type === 'MemberExpression') c._called = true;
        if (c.name === '$send') (unit.sends ||= []).push([n, fn]);
        go(c); n.arguments.forEach(a => go(a));
        if (c.type === 'Identifier' && c._b?.kind === 'fn') { unit.calls.push([c._b, n]); fn?.callees.add(c._b); if (!fn) (unit.initCalls ||= new Set()).add(c._b); }
        this.note(n, unit);
        const direct = this.api.calls[dotted(c)];
        if (direct?.uses) for (const u of direct.uses) fn?.callees.add(this.globals.get(u));
        return;
      }
      case 'AssignmentExpression': {
        go(n.left); go(n.right);
        this.note(n, unit); return;
      }
      case 'UpdateExpression': {
        go(n.argument); this.note(n, unit); return;
      }
      case 'ReturnStatement':
        if (n.argument) { go(n.argument); if (fn) unit.assigns.push([fn, n.argument, false, true]); }
        return;
      case 'ArrowFunctionExpression': case 'FunctionExpression':
        this.fail('Functions can only be declared at the top level, or used inside list.forEach(...)', n); break;
      case 'ClassDeclaration': case 'ClassExpression': this.fail('Classes are not supported: attach a script to an object instead', n); break;
      case 'TryStatement': case 'ThrowStatement': this.fail('try / throw is not supported in Scratch', n); break;
      case 'ImportDeclaration': this.fail('import is not supported: scripts already see the whole engine API', n); break;
      case 'AwaitExpression': this.fail('await is not supported', n); break;
      case 'ExportNamedDeclaration': return go(n.declaration);
      default: for (const c of children(n)) go(c);
    }
  }
  /** What an instruction changes. */
  note(n, unit) {
    const call = n.type === 'CallExpression', l = call ? n.callee : n.type === 'UpdateExpression' ? n.argument : n.left;
    if (l.type === 'MemberExpression' && !l._field) (unit.marks ||= []).push(n);
    const L = l.type === 'MemberExpression' && l.object._b?.kind === 'list' ? l.object._b : null;
    if (call) {
      if (!L) return; const m = l.property.name;
      L.mutated ||= !['includes', 'indexOf', 'join'].includes(m);
      if (m === 'push' || m === 'unshift') for (const a of n.arguments) unit.assigns.push([L, a, true]);
      if (m === 'fill') unit.assigns.push([L, n.arguments[0], true]);
      return;
    }
    for (const b of l._field ? l._field.all : l.type === 'Identifier' && l._b ? [l._b] : []) {
      if (b.isConst) this.fail(`"${b.name}" is a constant and cannot be changed`, n);
      b.assigned = true; unit.assigns.push([b, n.type === 'AssignmentExpression' && n.operator === '=' ? n.right : n]);
    }
    if (L) { L.mutated = true; if (l.computed && n.right) unit.assigns.push([L, n.right, true]); }
  }
  /**
   * Variables of other objects: `$Player.speed`, `other.hp`. When the object is known they are read where they are. When only the
   * game knows it, that variable goes in a list with a place for each object.
   * @param units the scripts of a level  @param idOf the number of the object that an expression always is, or 0
   */
  link(units, { size, idOf, nameOf }) {
    const names = new Map(), fields = new Map(), scope = u => u.scope;
    const find = name => { if (!names.has(name)) { const m = new Map(); for (const u of units) { const b = scope(u).get(name); if (b && !b.external && b.kind !== 'fn') m.set(u.self, [...(m.get(u.self) || []), b]); } names.set(name, m); } return names.get(name); };
    const single = (list, id, n) => { if (list.length > 1) this.fail(`Two scripts of "${nameOf(id)}" have a variable called "${n.property.name}": change one of the names`, n); return list[0]; };
    for (const u of units) {
      this.unit = u; if (u.api) this.api = u.api;
      for (let n of u.far || []) {
        let name = n.property.name; const axis = n._axis && `${name}$${n._axis.property.name}`;
        if (axis && find(axis).size) { const o = n._axis; o.object = n.object; o.property = { ...n.property, name: axis }; n = o; name = axis; }
        const m = find(name), id = idOf(n.object, u);
        if (!m.size) this.fail(find(name + '$x').size ? `"${name}" is a vector: read it one component at a time, .${name}.x` : `Unknown property ".${name}", and no script has a variable with this name`, n);
        if (id) {
          const mine = id === u.self && scope(u).get(name), list = m.get(id); if (!list) this.fail(`Unknown property ".${name}": the scripts of "${nameOf(id)}" have no variable with this name`, n);
          const b = mine && !mine.external ? mine : single(list, id, n); if (b !== mine) b.outer = true; b.uses = (b.uses || 0) + 1;
          delete n.object; delete n.property; n.type = 'Identifier'; n.name = name; n._b = b;
        } else {
          if (!fields.has(name)) {
            const all = [...m].map(([i, l]) => single(l, i, n)); if (all.some(b => b.kind === 'list')) this.fail(`"${name}" is a list: it can only be used from an object that is written directly, like $Player.${name}`, n);
            const list = this.list(this.unique(name + ' of each object'), Array(size).fill(0)); [...m.keys()].forEach((i, k) => { all[k].cell = { list, id: i }; all[k].outer = true; }); fields.set(name, { list, all });
          }
          n._field = fields.get(name);
        }
      }
      for (const n of u.marks?.splice(0) || []) this.note(n, u);
    }
  }
  inferTypes() {
    for (let pass = 0, changed = true; changed && pass < 20; pass++) {
      changed = false;
      for (const u of this.units) {
        if (u.api) this.api = u.api;
        for (const [b, e, elem, ret, ofList] of u.assigns) {
          const key = elem ? 'elem' : ret ? 'ret' : 't';
          if (b.kind === 'list' && key === 't') continue;
          let t = ofList ? (e._b?.elem || this.typeOf(e, true)) : this.typeOf(e);
          if (t === 'arr') t = ofList ? 'obj' : t;
          const m = merge(b[key], t);
          if (m !== b[key]) { b[key] = m; changed = true; }
        }
        for (const [f, n] of u.calls) f.params.forEach((p, k) => {
          if (!n.arguments[k]) return;
          const t = merge(p.t, this.typeOf(n.arguments[k]));
          if (t !== p.t) { p.t = t; changed = true; }
        });
      }
    }
  }
  typeOf(n) {
    switch (n.type) {
      case 'Literal': return typeof n.value === 'string' ? 'str' : typeof n.value === 'boolean' ? 'bool' : 'num';
      case 'TemplateLiteral': return 'str';
      case 'Identifier': return n._b ? (n._b.kind === 'list' ? 'arr' : n._b.t) : 'num';
      case 'BinaryExpression':
        if (n.operator === '+') { const a = this.typeOf(n.left), b = this.typeOf(n.right); return a === 'str' || b === 'str' ? 'str' : 'num'; }
        return /^[<>=!]/.test(n.operator) && !/<<|>>/.test(n.operator) ? 'bool' : 'num';
      case 'LogicalExpression': return merge(this.typeOf(n.left), this.typeOf(n.right));
      case 'ConditionalExpression': return merge(this.typeOf(n.consequent), this.typeOf(n.alternate));
      case 'UnaryExpression': return n.operator === '!' ? 'bool' : 'num';
      case 'AssignmentExpression':
        if (n.operator === '=') return this.typeOf(n.right);
        if (n.operator === '+=') { const a = this.typeOf(n.left), b = this.typeOf(n.right); return a === 'str' || b === 'str' ? 'str' : 'num'; }
        return 'num';
      case 'SequenceExpression': return this.typeOf(n.expressions.at(-1));
      case 'MemberExpression': {
        if (n._field) return n._field.all.reduce((t, b) => merge(t, b.t), null);
        const v = this.api.values[dotted(n)];
        if (v && !n.object._b) return v.type || 'num';
        if (n.computed) return n.object._b?.kind === 'list' ? n.object._b.elem : this.typeOf(n.object) === 'str' ? 'str' : 'num';
        if (dotted(n)?.startsWith('game.') && !n.object._b) return this.shared(n.property.name).t;
        if (dotted(n)?.startsWith('cloud.') && !n.object._b) return 'num';
        return this.api.props[n.property.name]?.type || 'num';
      }
      case 'CallExpression': {
        const c = n.callee;
        if (c.type === 'Identifier') {
          if (c._b?.kind === 'fn') return c._b.ret;
          if (c.name === 'String') return 'str';
          if (c.name === 'Boolean') return 'bool';
        }
        const a = this.api.calls[dotted(c)];
        if (a) return a.type || 'num';
        if (c.type === 'MemberExpression') {
          const m = c.property.name;
          if (c.object._b?.kind === 'list') return m === 'includes' ? 'bool' : m === 'indexOf' ? 'num' : m === 'join' ? 'str' : c.object._b.elem;
          if (m === 'includes') return 'bool';
          if (m === 'charAt' || m === 'toString') return 'str';
          return this.api.methods[m]?.type || 'num';
        }
        return 'num';
      }
      default: return 'num';
    }
  }
  /** `game.<name>`: variables shared by every script. */
  shared(name) {
    const key = 'game.' + name;
    if (!this.globals.has(key)) this.globals.set(key, { kind: 'var', name: key, base: key, t: null, assigned: true });
    return this.globals.get(key);
  }

  /** `cloud.<name>`: a number that Scratch keeps for everybody. */
  cloud(name) { const key = 'cloud.' + name; if (!this.globals.has(key)) this.globals.set(key, { kind: 'var', name: key, base: key, t: 'num', assigned: true }); return this.slot(this.globals.get(key)); }

  // ---------------------------------------------------------------- lowering
  emit(s) { this.out.push(s); }
  /** Run f with a fresh statement buffer, return [result, statements]. */
  capture(f) { const o = this.out; const mine = this.out = []; const r = f(); this.out = o; return [r, mine]; }
  temp() {
    const f = this.fn;
    const free = f.freeTemps.pop();
    if (free) return free;
    const n = this.variable(this.unique(`${f.base}·${++f.ntemps}`));
    f.locals.add(n);
    return n;
  }
  slot(b) { // the Scratch variable backing a binding
    if (!b.v) { b.v = this.variable(this.unique(b.base)); }
    if (this.fn && b.fn) this.fn.locals.add(b.v);
    return b.v;
  }
  spill(e) { if (B.isLit(e)) return e; const t = this.temp(); this.emit(B.set(t, e)); return B.V(t); }
  /** Lower several operands left-to-right, spilling earlier ones if later ones need statements. */
  many(nodes, how) {
    const parts = nodes.map((n, k) => this.capture(() => (how?.[k] || (x => this.expr(x)))(n)));
    let last = -1;
    parts.forEach(([, p], k) => { if (p.length) last = k; });
    return parts.map(([e, p], k) => { this.out.push(...p); return k < last ? this.spill(e) : e; });
  }
  listOf(n) {
    let b = n.type === 'Identifier' ? n._b : null;
    while (b?.alias) b = b.alias;
    if (b?.kind === 'list') { if (!b.list) b.list = this.list(this.unique(b.base)); return b; }
    return null;
  }
  isStr(n) { return this.typeOf(n) === 'str'; }

  cond(n) { // expression for a boolean slot
    return this.expr(n);
  }
  expr(n) {
    switch (n.type) {
      case 'Literal':
        if (n.regex) this.fail('Regular expressions are not supported', n);
        return n.value === null ? '' : n.value;
      case 'TemplateLiteral': {
        const es = this.many(n.expressions);
        let r = n.quasis[0].value.cooked;
        es.forEach((e, k) => { r = B.join(B.join(r, e), n.quasis[k + 1].value.cooked); });
        return r;
      }
      case 'Identifier': return this.readVar(n);
      case '_': return n.ir;
      case 'ParenthesizedExpression': return this.expr(n.expression);
      case 'SequenceExpression': { n.expressions.slice(0, -1).forEach(e => this.exprStmt(e)); return this.expr(n.expressions.at(-1)); }
      case 'UnaryExpression': {
        if (n.operator === 'typeof' || n.operator === 'delete' || n.operator === '~') this.fail(`"${n.operator}" is not supported`, n);
        const a = this.expr(n.argument);
        return n.operator === '!' ? B.not(a) : n.operator === '-' ? B.neg(a) : n.operator === '+' ? B.add(a, 0) : '';
      }
      case 'BinaryExpression': return this.binary(n.operator, n.left, n.right, n);
      case 'LogicalExpression': return this.logical(n);
      case 'ConditionalExpression': {
        const c = this.cond(n.test);
        if (B.isLit(c)) return this.expr(B.litBool(c) ? n.consequent : n.alternate);
        const t = this.temp();
        const [, a] = this.capture(() => this.emit(B.set(t, this.expr(n.consequent))));
        const [, b] = this.capture(() => this.emit(B.set(t, this.expr(n.alternate))));
        this.emit(B.ifElse(c, a, b));
        return B.V(t);
      }
      case 'AssignmentExpression': { this.assign(n); return this.expr(n.left); }
      case 'UpdateExpression': {
        n = { ...n, argument: this.stable(n.argument) };
        if (n.prefix) { this.update(n); return this.expr(n.argument); }
        const old = this.spillAlways(this.expr(n.argument)); this.update(n); return old;
      }
      case 'MemberExpression': return this.member(n);
      case 'CallExpression': return this.callExpr(n, true);
      case 'ArrayExpression': case 'NewExpression': this.fail('A list can only be created when declaring a variable: let a = [1, 2, 3]', n); break;
      case 'ObjectExpression': this.fail('Object literals are not supported: use separate variables, lists or game.<name>', n); break;
      default: this.fail(`${n.type} is not supported`, n);
    }
  }
  /** The same place, without doing twice what is in it: a[i++]++ */
  stable(n) {
    if (n.type !== 'MemberExpression') return n;
    return { ...n, object: this.listOf(n.object) ? n.object : this.fixed(n.object), property: n.computed ? this.fixed(n.property) : n.property };
  }
  fixed(n) {
    const acts = x => x.type === 'UpdateExpression' || x.type === 'AssignmentExpression' || (x.type === 'CallExpression' && !['$ref', 'room', 'portal'].includes(x.callee.name) && x.callee.property?.name !== 'part');
    return n && !this.unit.runtime && some(n, acts) ? { type: '_', ir: this.spill(this.expr(n)) } : n;
  }
  spillAlways(e) { const t = this.temp(); this.emit(B.set(t, e)); return B.V(t); }
  readVar(n) {
    let b = n._b;
    if (!b) {
      if (n.name === 'undefined') return '';
      if (n.name === 'Infinity') return 'Infinity';
      const v = this.api.values[n.name];
      if (v) return this.apiRead(v);
      this.fail(`"${n.name}" is not defined`, n);
    }
    if (b.kind === 'fn') this.fail(`"${b.name}" is a function: call it with ${b.name}()`, n);
    if (b.kind === 'list') this.fail(`"${b.name}" is a list: use ${b.name}[i], ${b.name}.length or a list method`, n);
    if (b.sub !== undefined) return b.sub;
    if (b.constVal !== undefined) return b.constVal;
    if (b.outer && !b.assigned && b.init?.type === 'Literal') return b.init.value;
    if (b.cell) return B.item(b.cell.list, b.cell.id);
    if (b.kind === 'param' && !b.v) return B.ARG(b.name);
    return B.V(this.slot(b));
  }
  binary(op, l, r, n) {
    if (op === '|' && r.type === 'Literal' && r.value === 0) return B.mathop('floor', this.expr(l));
    if (op === '**') return this.pow(l, r);
    const [a, b] = this.many([l, r]);
    switch (op) {
      case '+': return this.isStr(l) || this.isStr(r) ? B.join(a, b) : B.add(a, b);
      case '-': return B.sub(a, b);
      case '*': return B.mul(a, b);
      case '/': return B.div(a, b);
      case '%': return B.mod(a, b);
      case '<': return B.lt(a, b);
      case '>': return B.gt(a, b);
      case '<=': return B.not(B.gt(a, b));
      case '>=': return B.not(B.lt(a, b));
      case '==': case '===': return B.eq(a, b);
      case '!=': case '!==': return B.not(B.eq(a, b));
    }
    this.fail(`Operator "${op}" is not supported`, n);
  }
  pow(l, r) {
    const [a0, b] = this.many([l, r]);
    if (B.isLit(b) && Number.isInteger(b) && b >= 1 && b <= 4) {
      if (b === 1) return a0;
      const a = B.isLit(a0) || a0.op === 'var' || a0.op === 'arg' ? a0 : this.spill(a0);
      const s = B.mul(a, a);
      return b === 2 ? s : b === 3 ? B.mul(s, a) : B.mul(s, B.mul(a, a));
    }
    if (b === 0.5) return B.mathop('sqrt', a0);
    return B.mathop('e ^', B.mul(B.mathop('ln', a0), b));
  }
  logical(n) {
    const isBool = this.typeOf(n.left) === 'bool' && this.typeOf(n.right) === 'bool';
    const a = this.expr(n.left);
    const [b, pre] = this.capture(() => this.expr(n.right));
    if (n.operator === '??') return B.isLit(a) && a === '' ? (this.out.push(...pre), b) : a;
    if (B.isLit(a)) {
      const takeRight = n.operator === '&&' ? B.litBool(a) : !B.litBool(a);
      if (!takeRight) return a;
      this.out.push(...pre); return b;
    }
    if (!pre.length && (isBool || n._cond)) return n.operator === '&&' ? B.and(a, b) : B.or(a, b);
    // the right side has side effects (or yields a value): only evaluate it when needed
    const t = this.temp();
    this.emit(B.set(t, a));
    const body = [...pre, B.set(t, b)];
    this.emit(B.ifElse(n.operator === '&&' ? B.V(t) : B.not(B.V(t)), body));
    return B.V(t);
  }
  /** Mark && / || in condition position so they can always use Scratch's and/or blocks. */
  test(n) {
    const mark = x => {
      if (x.type === 'LogicalExpression' && x.operator !== '??') { x._cond = true; mark(x.left); mark(x.right); }
      if (x.type === 'UnaryExpression' && x.operator === '!') mark(x.argument);
      if (x.type === 'ParenthesizedExpression') mark(x.expression);
    };
    mark(n);
    return this.cond(n);
  }
  apiRead(v) { return v.const !== undefined ? v.const : v.get ? v.get(this) : B.V(v.var); }

  member(n) {
    const path = !n.computed && dotted(n);
    const root = path && !this.rootBinding(n);
    if (root) {
      if (path === 'Math.PI') return Math.PI;
      if (path === 'Math.E') return Math.E;
      const v = this.api.values[path];
      if (v) return this.apiRead(v);
      if (path.startsWith('game.') && path.split('.').length === 2) return B.V(this.slot(this.shared(n.property.name)));
      if (path.startsWith('cloud.') && path.split('.').length === 2) return B.V(this.cloud(n.property.name));
      const owner = path.split('.')[0];
      if (Object.keys(this.api.values).concat(Object.keys(this.api.calls)).some(k => k.startsWith(owner + '.')) && n.object.type === 'Identifier') this.fail(`"${path}" does not exist`, n);
    }
    const L = this.listOf(n.object);
    if (L) {
      if (n.computed) return B.item(L.list, B.add(this.expr(n.property), 1));
      if (n.property.name === 'length') return B.listLen(L.list);
      this.fail(`Lists do not have ".${n.property.name}"`, n);
    }
    if (n.computed) { const [s, i] = this.many([n.object, n.property]); return B.letter(s, B.add(i, 1)); }
    if (n.property.name === 'length') return B.strlen(this.expr(n.object));
    const p = n._field || this.api.props[n.property.name];
    if (!p) this.fail(`Unknown property ".${n.property.name}"`, n);
    return p.get ? p.get(this, this.expr(n.object), n) : B.item(p.list, this.expr(n.object));
  }
  rootBinding(n) { while (n.type === 'MemberExpression') n = n.object; return n._b; }

  assign(n) {
    const l = n.left;
    const op = n.operator.slice(0, -1);
    const value = () => op === '' ? this.expr(n.right)
      : op === '&&' || op === '||' || op === '??' ? this.expr({ type: 'LogicalExpression', operator: op, left: l, right: n.right })
      : this.binary(op, l, n.right, n);
    if (l.type === 'Identifier') {
      let b = l._b;
      if (!b) this.fail(`"${l.name}" is not defined: declare it with let`, l);
      if (b.kind === 'list') this.fail(`Cannot replace the whole list "${b.name}": use ${b.name}.length = 0 and push()`, n);
      if (b.kind === 'fn' || b.constVal !== undefined || b.sub !== undefined) this.fail(`"${b.name}" cannot be changed`, n);
      if (b.cell) { const { list, id } = b.cell; return this.emit(B.setItem(list, id, ['+', '-', '*', '/', '%'].includes(op) ? this.arith(op, B.item(list, id), l, n.right, n) : value())); }
      const name = this.slot(b);
      if ((op === '+' || op === '-') && !this.isStr(l) && !this.isStr(n.right) && !steps(n.right)) { const v = this.expr(n.right); return this.emit(B.change(name, op === '-' ? B.neg(v) : v)); }
      return this.emit(B.set(name, value()));
    }
    if (l.type !== 'MemberExpression') this.fail('Cannot assign to this', l);
    const path = !l.computed && dotted(l);
    if (path && !this.rootBinding(l)) {
      const v = this.api.values[path];
      if (v) {
        if (v.setNode) return v.setNode(this, n.right, n);
        if (v.set) return v.set(this, value(), n);
        if (!v.var || v.readonly) this.fail(`"${path}" is read-only`, n);
        if (op === '+') return this.emit(B.change(v.var, this.expr(n.right)));
        return this.emit(B.set(v.var, value()));
      }
      if (path.startsWith('cloud.')) { // each change is sent to Scratch, which accepts ten in a second: only when it is different
        if (this.isStr(n.right)) this.fail('Cloud variables only keep numbers', n);
        const name = this.cloud(l.property.name); let v = value(); if (!B.isLit(v) && v.op !== 'var') v = this.spill(v);
        return this.emit(B.ifElse(B.not(B.eq(B.V(name), v)), [B.set(name, v)]));
      }
      if (path.startsWith('game.')) {
        const b = this.shared(l.property.name), name = this.slot(b);
        if (op === '+' && !this.isStr(l) && !this.isStr(n.right) && !steps(n.right)) return this.emit(B.change(name, this.expr(n.right)));
        return this.emit(B.set(name, value()));
      }
    }
    const L = this.listOf(l.object);
    if (L) {
      if (!l.computed) {
        if (l.property.name === 'length' && n.right.value === 0) return this.emit(B.clearList(L.list));
        this.fail('Only list.length = 0 is supported', n);
      }
      if (op === '') { const [i, v] = this.many([l.property, n.right]); return this.emit(B.setItem(L.list, B.add(i, 1), v)); }
      let i = B.add(this.expr(l.property), 1);
      if (!B.isLit(i) && i.op !== 'var') i = this.spill(i);
      const old = { type: '_ir', ir: B.item(L.list, i) };
      return this.emit(B.setItem(L.list, i, this.arith(op, old.ir, l, n.right, n)));
    }
    if (l.computed) this.fail('Cannot assign to a single character of a string', n);
    const p = l._field || this.api.props[l.property.name];
    if (!p) this.fail(`Unknown property ".${l.property.name}"`, l);
    if (p.readonly) this.fail(`".${l.property.name}" is read-only`, n);
    if (p.setNode) { if (op) this.fail(`".${l.property.name}" can only be set with =`, n); return p.setNode(this, this.expr(l.object), n.right, n); }
    let o = this.expr(l.object);
    if (op === '') {
      const [v, pre] = this.capture(() => this.expr(n.right));
      if (pre.length) { o = this.spill(o); this.out.push(...pre); }
      return p.set ? p.set(this, o, v, n) : this.emit(B.setItem(p.list, o, v));
    }
    if (!B.isLit(o) && o.op !== 'var') o = this.spill(o);
    const v = this.arith(op, p.get ? p.get(this, o) : B.item(p.list, o), l, n.right, n);
    return p.set ? p.set(this, o, v, n) : this.emit(B.setItem(p.list, o, v));
  }
  arith(op, old, l, r, n) {
    const [v, pre] = this.capture(() => this.expr(r));
    if (pre.length) { old = this.spill(old); this.out.push(...pre); }
    switch (op) {
      case '+': return this.isStr(l) || this.isStr(r) ? B.join(old, v) : B.add(old, v);
      case '-': return B.sub(old, v);
      case '*': return B.mul(old, v);
      case '/': return B.div(old, v);
      case '%': return B.mod(old, v);
    }
    this.fail(`Operator "${op}=" is not supported here`, n);
  }
  update(n) {
    if (this.isStr(n.argument)) this.fail(`"${n.operator}" needs a number, and this is a text`, n);
    if (n.argument.type === 'MemberExpression') n = { ...n, argument: this.stable(n.argument) };
    this.assign({ type: 'AssignmentExpression', operator: n.operator === '++' ? '+=' : '-=', left: n.argument, right: { type: 'Literal', value: 1 }, loc: n.loc });
  }

  // calls ------------------------------------------------------------
  callExpr(n, wantValue) {
    const c = n.callee;
    if (c.type === 'Identifier') {
      if (c._b?.kind === 'fn') return this.callFn(c._b, n.arguments, wantValue, n);
      switch (c.name) {
        case 'String': return B.join(this.expr(n.arguments[0]), '');
        case 'Number': case 'parseFloat': return B.add(this.expr(n.arguments[0]), 0);
        case 'parseInt': return B.mathop('floor', this.expr(n.arguments[0]));
        case 'Boolean': return B.not(B.not(this.test(n.arguments[0])));
      }
    }
    const path = dotted(c);
    if (this.unit.runtime && c.name === '$repeat') {
      const k = this.expr(n.arguments[0]);
      const [, body] = this.capture(() => this.loopBody(n.arguments[1].body, null));
      this.emit(B.repeat(k, body)); return '';
    }
    if (this.unit.runtime && c.name === '$until') {
      const k = this.test(n.arguments[0]);
      const [, body] = this.capture(() => this.loopBody(n.arguments[1].body, null));
      this.emit(B.until(k, body)); return '';
    }
    if (path && !this.rootBinding(c)) {
      const a = this.api.calls[path];
      if (a) return a.fn(this, n.arguments, n, wantValue) ?? '';
      if (path.startsWith('Math.')) return this.math(c.property.name, n.arguments, n);
      if (path === 'console.log') return '';
      if (this.unit.runtime && path[0] === '$') this.fail('Unknown intrinsic ' + path, n);
      if (c.type === 'Identifier') this.fail(`Function "${path}" is not defined`, n);
    }
    if (c.type === 'MemberExpression') {
      const m = c.property.name;
      const L = this.listOf(c.object);
      if (L) return this.listMethod(L, m, n.arguments, n, wantValue);
      if (m === 'forEach') { this.forEachApi(n); return ''; }
      const meth = this.api.methods[m];
      if (meth) return meth.fn(this, this.fixed(c.object), n.arguments, n, wantValue) ?? '';
      if (m === 'toFixed') {
        const [v, d] = this.many([c.object, n.arguments[0] || { type: 'Literal', value: 0 }]);
        const k = B.isLit(d) ? 10 ** d : B.mathop('10 ^', d);
        return B.div(B.round(B.mul(v, k)), k);
      }
      if (m === 'toString') return B.join(this.expr(c.object), '');
      if (m === 'includes') { const [s, t] = this.many([c.object, n.arguments[0]]); return B.contains(s, t); }
      if (m === 'charAt') { const [s, i] = this.many([c.object, n.arguments[0]]); return B.letter(s, B.add(i, 1)); }
      this.fail(`Unknown function ".${m}()"`, n);
    }
    this.fail('This call is not supported', n);
  }
  math(name, args, n) {
    if (name === 'random') return B.random('0.0', '1.0');
    if (name === 'min' || name === 'max') {
      const es = this.many(args);
      if (es.every(B.isLit)) return Math[name](...es);
      const t = this.temp();
      this.emit(B.set(t, es[0]));
      for (let e of es.slice(1)) {
        if (!B.isLit(e) && e.op !== 'var' && e.op !== 'arg') e = this.spill(e);
        this.emit(B.ifElse(name === 'min' ? B.lt(e, B.V(t)) : B.gt(e, B.V(t)), [B.set(t, e)]));
      }
      return B.V(t);
    }
    if (name === 'pow') return this.pow(args[0], args[1]);
    if (name === 'round') return B.round(this.expr(args[0]));
    if (name === 'trunc') { const a = this.spill(this.expr(args[0])); return B.isLit(a) ? Math.trunc(a) : this.sel(B.lt(a, 0), B.mathop('ceiling', a), B.mathop('floor', a)); }
    if (name === 'sign') { const a = this.expr(args[0]); const v = B.isLit(a) || a.op === 'var' || a.op === 'arg' ? a : this.spill(a); return B.sub(B.gt(v, 0), B.lt(v, 0)); }
    if (name === 'hypot') { const es = this.many(args).map(e => B.isLit(e) || e.op === 'var' || e.op === 'arg' ? e : this.spill(e)); return B.mathop('sqrt', es.map(e => B.mul(e, e)).reduce(B.add)); }
    if (MATH[name]) return B.mathop(MATH[name], this.expr(args[0]));
    if (MATH_TRIG[name]) return B.mathop(MATH_TRIG[name], B.mul(this.expr(args[0]), RAD));
    if (MATH_ARC[name]) return B.mul(B.mathop(MATH_ARC[name], this.expr(args[0])), 1 / RAD);
    if (name === 'atan2') return B.mul(this.atan2(args), 1 / RAD);
    this.fail(`Math.${name} is not supported`, n);
  }
  sel(c, a, b) { const t = this.temp(); this.emit(B.ifElse(c, [B.set(t, a)], [B.set(t, b)])); return B.V(t); }
  /** atan2 in degrees: Scratch divides by zero happily (Infinity), so only x < 0 needs care. */
  atan2(args) {
    const [y, x] = this.many(args).map(e => B.isLit(e) || e.op === 'var' || e.op === 'arg' ? e : this.spill(e));
    const t = this.temp();
    this.emit(B.ifElse(B.and(B.eq(x, 0), B.eq(y, 0)), [B.set(t, 0)], [B.set(t, B.mathop('atan', B.div(y, x)))]));
    this.emit(B.ifElse(B.lt(x, 0), [B.ifElse(B.lt(y, 0), [B.change(t, -180)], [B.change(t, 180)])]));
    return B.V(t);
  }
  listMethod(L, m, args, n, wantValue) {
    const l = L.list;
    switch (m) {
      case 'push': for (const a of args) this.emit(B.push(l, this.expr(a))); return B.listLen(l);
      case 'unshift': this.emit(B.insItem(l, 1, this.expr(args[0]))); return B.listLen(l);
      case 'pop': { const r = wantValue ? this.spill(B.item(l, B.listLen(l))) : ''; this.emit(B.delItem(l, B.listLen(l))); return r; }
      case 'shift': { const r = wantValue ? this.spill(B.item(l, 1)) : ''; this.emit(B.delItem(l, 1)); return r; }
      case 'includes': return B.listHas(l, this.expr(args[0]));
      case 'indexOf': return B.sub(B.listIndex(l, this.expr(args[0])), 1);
      case 'splice': {
        const [i, k] = this.many([args[0], args[1] || { type: 'Literal', value: 1 }]);
        const at = this.spill(B.add(i, 1));
        this.emit(k === 1 ? B.delItem(l, at) : B.repeat(k, [B.delItem(l, at)]));
        if (args.length > 3) this.fail('splice can insert at most one item', n);
        if (args[2]) this.emit(B.insItem(l, at, this.expr(args[2])));
        return '';
      }
      case 'fill': {
        const v = this.spill(this.expr(args[0])); const t = this.temp();
        this.emit(B.forEach(t, B.listLen(l), [B.setItem(l, B.V(t), v)])); return '';
      }
      case 'forEach': {
        const idx = n._idx ? this.slot(n._idx) : this.temp();
        this.emit(B.set(idx, 0));
        const [, body] = this.capture(() => { this.emit(B.set(this.slot(n._item), B.item(l, B.add(B.V(idx), 1)))); this.loopBody(n.arguments[0].body, null); this.emit(B.change(idx, 1)); });
        this.emit(B.until(B.not(B.lt(B.V(idx), B.listLen(l))), body));
        return '';
      }
    }
    this.fail(`Lists do not have ".${m}()"`, n);
  }
  forEachApi(n) { this.unroll(n.callee.object, n._item, n.arguments[0].body, n); }
  /** Iterate a compile-time list of ids (e.g. scene.all("Coin")). */
  unroll(src, item, body, n) {
    const a = src.type === 'CallExpression' && this.api.calls[dotted(src.callee)];
    if (!a || a.type !== 'arr') this.fail('Only lists can be iterated', src);
    const ids = a.fn(this, src.arguments, src);
    const name = this.list(this.unique('ids.' + ids.join(',').slice(0, 20)), ids);
    const t = this.temp();
    const [, b] = this.capture(() => { this.emit(B.set(this.slot(item), B.item(name, B.V(t)))); this.loopBody(body, null); });
    this.emit(B.forEach(t, ids.length, ids.only ? [b[0], B.ifElse(ids.only(B.V(this.slot(item))), b.slice(1))] : b));
  }
  callFn(f, args, wantValue, n) {
    if (args.length > f.params.length) this.fail(`${f.name}() takes ${f.params.length} argument(s)`, n);
    if (f.inline) return this.inlineCall(f, args, n);
    f.used = true;
    const nodes = f.params.map((p, k) => args[k] || p.def || { type: 'Literal', value: '' });
    const es = this.many(nodes);
    const recursive = this.fn && this.reaches(f, this.fn.def);
    if (recursive) this.emit({ marker: 'save' });
    this.emit(B.call(this.procOf(f), es));
    if (recursive) this.emit({ marker: 'load' });
    return f.ret ? B.V(this.retSlot(f)) : '';
  }
  reaches(from, to, seen = new Set()) {
    if (!to) return false;
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return [...from.callees].some(c => c && this.reaches(c, to, seen));
  }
  retSlot(f) { return f.retV ||= this.variable(this.unique(f.base + ' result')); }
  procOf(f) {
    if (!f.proc) {
      const params = f.params.map(p => p.name);
      f.proc = { code: [this.unique('ƒ ' + f.base), ...params.map(() => '%s')].join(' '), params, ids: params.map((_, k) => 'p' + k) };
    }
    return f.proc;
  }
  inlineCall(f, args, n) {
    if (f.expanding) this.fail('Inline functions cannot be recursive', n);
    f.expanding = true;
    const saved = f.params.map(p => [p.sub, p.alias, p.kind, p.v]);
    const isArr = args.map(a => this.listOf(a));
    const rest = args.filter((_, k) => !isArr[k]);
    const es = this.many(rest); let r = 0;
    const subs = f.params.map((p, k) => {
      if (isArr[k]) return { alias: isArr[k] };
      let e = k < args.length ? es[r++] : p.def ? this.expr(p.def) : '';
      if (p.assigned) return { v: e };
      // literals and variables that are not written inside the body can be substituted directly
      // (engine code guarantees it never writes a variable it passes to an inline function)
      const direct = f.unit.runtime && (e.op === 'var' || p.uses <= 1);
      if (!B.isLit(e) && e.op !== 'arg' && !direct) e = this.copyParam(p, e);
      return { sub: e };
    });
    subs.forEach((s, k) => {
      const p = f.params[k];
      if (s.alias) { p.kind = 'list'; p.alias = s.alias; } else if ('sub' in s) p.sub = s.sub; else { p.sub = undefined; this.emit(B.set(this.slot(p), s.v)); }
    });
    const body = f.node.body;
    let result = '';
    if (body.type !== 'BlockStatement') result = this.expr(body);
    else {
      const stmts = body.body.slice(1);
      const last = stmts.at(-1)?.type === 'ReturnStatement' ? stmts.pop() : null;
      if (stmts.some(s => some(s, x => x.type === 'ReturnStatement'))) this.fail('Inline functions can only return at the end', f.node);
      this.stmts(stmts);
      if (last?.argument) result = this.expr(last.argument);
    }
    f.params.forEach((p, k) => { [p.sub, p.alias, p.kind] = saved[k]; });
    f.expanding = false;
    return result;
  }
  copyParam(p, e) { const name = this.slot({ base: p.base, get v() { return p.iv; }, set v(x) { p.iv = x; }, fn: p.fn }); this.emit(B.set(name, e)); return B.V(name); }

  // statements --------------------------------------------------------
  exprStmt(n) {
    if (n.type === 'AssignmentExpression') return this.assign(n);
    if (n.type === 'UpdateExpression') return this.update(n);
    if (n.type === 'CallExpression') { this.callExpr(n, false); return; }
    if (n.type === 'LogicalExpression' && n.operator !== '??') {
      const c = this.test(n.left);
      const [, b] = this.capture(() => this.exprStmt(n.right));
      return this.emit(B.ifElse(n.operator === '&&' ? c : B.not(c), b));
    }
    if (n.type === 'ConditionalExpression') return this.stmt({ type: 'IfStatement', test: n.test, consequent: { type: 'ExpressionStatement', expression: n.consequent }, alternate: { type: 'ExpressionStatement', expression: n.alternate } });
    if (n.type === 'SequenceExpression') return n.expressions.forEach(e => this.exprStmt(e));
    this.expr(n);
  }
  stmts(list) {
    for (let k = 0; k < list.length; k++) {
      const n = list[k];
      if (n.type === 'ReturnStatement' || n.type === 'BreakStatement' || n.type === 'ContinueStatement') { this.stmt(n); return; }
      this.stmt(n);
      const L = this.loop;
      if (L && k < list.length - 1 && (jumps(n, 'Break') || jumps(n, 'Continue')) && !isLoop(n)) {
        const [, rest] = this.capture(() => this.stmts(list.slice(k + 1)));
        if (rest.length) this.emit(B.ifElse(B.eq(B.V(L.flag), 0), rest));
        return;
      }
    }
  }
  block(n) { return n.type === 'BlockStatement' ? this.stmts(n.body) : this.stmts([n]); }
  stmt(n) {
    switch (n.type) {
      case 'EmptyStatement': case 'FunctionDeclaration': return;
      case 'ExportNamedDeclaration': return this.stmt(n.declaration);
      case 'BlockStatement': return this.stmts(n.body);
      case 'ExpressionStatement': if (!n.directive) this.exprStmt(n.expression); return;
      case 'VariableDeclaration': for (const d of n.declarations) if (!(d.init && isFn(d.init))) this.declare(d); return;
      case 'IfStatement': {
        const c = this.test(n.test);
        if (B.isLit(c)) { const t = B.litBool(c) ? n.consequent : n.alternate; if (t) this.block(t); return; }
        const [, a] = this.capture(() => this.block(n.consequent));
        const [, b] = this.capture(() => n.alternate && this.block(n.alternate));
        if (a.length || b.length) this.emit(B.ifElse(c, a, b));
        return;
      }
      case 'WhileStatement': return this.whileLoop(n.test, n.body, null);
      case 'DoWhileStatement': {
        const go = this.temp();
        this.emit(B.set(go, 1));
        const [, body] = this.capture(() => { const f = this.loopBody(n.body, null); const [, t] = this.capture(() => this.emit(B.set(go, this.test(n.test)))); if (f) this.emit(B.ifElse(B.eq(B.V(f), 1), [B.set(go, 0)], t)); else this.out.push(...t); });
        this.emit(B.until(B.not(B.V(go)), body));
        return;
      }
      case 'ForStatement': return this.forLoop(n);
      case 'ForOfStatement': {
        const L = this.listOf(n.right);
        if (!L) return this.unroll(n.right, n._item, n.body, n);
        const idx = this.temp();
        this.emit(B.set(idx, 1));
        let flag;
        const [, body] = this.capture(() => { this.emit(B.set(this.slot(n._item), B.item(L.list, B.V(idx)))); flag = this.loopBody(n.body, null); this.emit(B.change(idx, 1)); });
        const end = B.gt(B.V(idx), B.listLen(L.list));
        this.emit(B.until(flag ? B.or(end, B.eq(B.V(flag), 1)) : end, body));
        return;
      }
      case 'ReturnStatement': {
        if (!this.fn.def) this.fail('return can only be used inside a function', n);
        if (n.argument) { const e = this.expr(n.argument); this.fn.def.ret ||= 'num'; this.emit(B.set(this.retSlot(this.fn.def), e)); }
        this.emit(B.stopThis());
        return;
      }
      case 'BreakStatement': if (n.label) this.fail('Labels are not supported', n); if (!this.loop) this.fail('break outside of a loop', n); this.emit(B.set(this.loop.flag, 1)); return;
      case 'ContinueStatement': if (n.label) this.fail('Labels are not supported', n); if (!this.loop) this.fail('continue outside of a loop', n); this.emit(B.set(this.loop.flag, 2)); return;
      case 'SwitchStatement': return this.switchStmt(n);
      default: this.fail(`${n.type} is not supported`, n);
    }
  }
  switchStmt(n) { // supports cases ending with break/return, and grouped labels
    const v = this.spill(this.expr(n.discriminant));
    let chain = []; const arms = []; let def = null;
    for (const c of n.cases) {
      if (c.test) chain.push(c.test); else chain.push(null);
      if (!c.consequent.length) continue;
      const body = c.consequent.slice();
      const last = body.at(-1);
      if (last.type === 'BreakStatement') body.pop();
      else if (last.type !== 'ReturnStatement' && c !== n.cases.at(-1)) this.fail('Each case must end with break (fall-through is not supported)', c);
      if (body.some(s => jumps(s, 'Break'))) this.fail('break is only supported at the end of a case', c);
      if (chain.includes(null)) def = body; else arms.push([chain, body]);
      chain = [];
    }
    const build = k => {
      if (k === arms.length) { if (def) this.stmts(def); return; }
      const [tests, body] = arms[k];
      const c = tests.map(t => B.eq(v, this.expr(t))).reduce(B.or);
      const [, a] = this.capture(() => this.stmts(body));
      const [, b] = this.capture(() => build(k + 1));
      this.emit(B.ifElse(c, a, b));
    };
    build(0);
  }
  /** Lower a loop body; returns the jump flag variable if break/continue is used. */
  loopBody(body, update) {
    const uses = jumps(body, 'Break') || jumps(body, 'Continue');
    const saved = this.loop;
    this.loop = uses ? { flag: this.temp() } : { flag: null };
    const flag = this.loop.flag;
    if (uses) this.emit(B.set(flag, 0));
    if (body.type === 'BlockStatement') this.stmts(body.body); else if (/Statement|Declaration/.test(body.type)) this.stmts([body]); else this.exprStmt(body);
    this.loop = saved;
    if (update) {
      const [, u] = this.capture(update);
      if (uses && jumps(body, 'Break')) this.emit(B.ifElse(B.not(B.eq(B.V(flag), 1)), u)); else this.out.push(...u);
    }
    return uses && jumps(body, 'Break') ? (this.preset = flag) : null;
  }
  whileLoop(test, body, update) {
    const [c, pre] = this.capture(() => test ? this.test(test) : true);
    if (B.isLit(c) && !B.litBool(c) && !pre.length) return;
    this.out.push(...pre);
    let flag;
    const [, b] = this.capture(() => { flag = this.loopBody(body, update); if (pre.length) { const [c2, p2] = this.capture(() => this.test(test)); if (flag) this.emit(B.ifElse(B.not(B.eq(B.V(flag), 1)), p2)); else this.out.push(...p2); this._c2 = c2; } });
    let end = B.not(c);
    if (pre.length && JSON.stringify(this._c2) !== JSON.stringify(c)) { // the condition lives in temps: normalise into one variable
      const t = this.temp();
      this.emit(B.set(t, c)); b.push(B.set(t, this._c2)); end = B.not(B.V(t));
    }
    if (flag) { this.emit(B.set(flag, 0)); end = B.isLit(end) ? B.eq(B.V(flag), 1) : B.or(B.eq(B.V(flag), 1), end); }
    this.emit(B.until(end, b));
  }
  forLoop(n) {
    const d = n.init?.type === 'VariableDeclaration' && n.init.declarations.length === 1 ? n.init.declarations[0] : null;
    const i = d?.id._b;
    const t = n.test;
    const u = n.update;
    // for (let i = a; i < N; i++) with i untouched and N loop-invariant → repeat / for each
    const byOne = u && ((u.type === 'UpdateExpression' && u.operator === '++') || (u.type === 'AssignmentExpression' && u.operator === '+=' && u.right.value === 1)) && (u.argument || u.left)._b === i;
    if (i && i.kind === 'var' && byOne && t?.type === 'BinaryExpression' && (t.operator === '<' || t.operator === '<=') && t.left._b === i
      && !some(n.body, x => (x.type === 'AssignmentExpression' && x.left._b === i) || (x.type === 'UpdateExpression' && x.argument._b === i))
      && !jumps(n.body, 'Break') && this.invariant(t.right, n.body)) {
      const a = this.expr(d.init), N = this.expr(t.right);
      const name = this.slot(i);
      const count = B.sub(t.operator === '<' ? N : B.add(N, 1), a);
      if (B.isLit(count) && count <= 0) return;
      if (a === 1) { // Scratch's hidden "for each" block counts from 1 for free
        const [, body] = this.capture(() => this.loopBody(n.body, null));
        const simple = B.isLit(count) || count.op === 'var' || count.op === 'arg' ? count : this.spill(count);
        this.emit(B.forEach(name, simple, body));
      } else {
        this.emit(B.set(name, a));
        const [, body] = this.capture(() => this.loopBody(n.body, () => this.emit(B.change(name, 1))));
        this.emit(B.repeat(count, body));
      }
      return;
    }
    if (n.init) { if (n.init.type === 'VariableDeclaration') this.stmt(n.init); else this.exprStmt(n.init); }
    this.whileLoop(n.test, n.body, n.update ? () => this.exprStmt(n.update) : null);
  }
  invariant(e, body) {
    if (e.type === 'Literal') return true;
    const calls = some(body, x => x.type === 'CallExpression' && x.callee._b?.kind === 'fn' && !x.callee._b.inline);
    if (e.type === 'Identifier') { const b = e._b; return !!b && (b.constVal !== undefined || b.isConst || (!some(body, x => (x.type === 'AssignmentExpression' && x.left._b === b) || (x.type === 'UpdateExpression' && x.argument._b === b)) && (!!b.fn || !calls))); }
    if (e.type === 'BinaryExpression') return this.invariant(e.left, body) && this.invariant(e.right, body);
    if (e.type === 'MemberExpression' && e.property.name === 'length' && e.object._b?.kind === 'list') {
      const b = e.object._b;
      return !b.mutated || (!calls && !some(body, x => (x.type === 'CallExpression' && x.callee.object?._b === b) || (x.type === 'AssignmentExpression' && x.left.object?._b === b && !x.left.computed)));
    }
    return false;
  }
  declare(d) {
    const b = d.id._b;
    if (d.bare) return;
    if (b.kind === 'list') return this.declareList(b, d.init);
    b.constVal = undefined;
    const v = d.init ? this.expr(d.init) : '';
    if (B.isLit(v) && !b.assigned && d.init) { b.constVal = v; if (!b.cell && !b.outer) return; }
    if (b.cell) return this.emit(B.setItem(b.cell.list, b.cell.id, v));
    this.emit(B.set(this.slot(b), v));
  }
  declareList(b, init) {
    const l = b.list ||= this.list(this.unique(b.base));
    const sized = this.arrayInit(init);
    if (sized?.api) {
      const ids = this.api.calls[dotted(sized.api.callee)].fn(this, sized.api.arguments, sized.api);
      b.elem ||= 'obj';
      return this.fillList(b, l, ids);
    }
    if (sized) {
      const n = this.expr(sized.n || { type: 'Literal', value: 0 });
      const v = this.spill(sized.fill ? this.expr(sized.fill) : 0);
      this.emit(B.clearList(l)); this.emit(B.repeat(n, [B.push(l, v)]));
      return;
    }
    const es = init.elements.map(e => { if (!e || e.type === 'SpreadElement') this.fail('Spread is not supported', init); if (e.type === 'ArrayExpression') this.fail('Nested lists are not supported: use one flat list, e.g. grid[y * width + x]', e); return this.expr(e); });
    this.fillList(b, l, es);
  }
  fillList(b, l, es) {
    if (!b.mutated && !b.fn && es.every(B.isLit)) { this.lists.set(l, es); return; } // baked straight into the project file
    this.emit(B.clearList(l));
    es.forEach(e => this.emit(B.push(l, e)));
  }

  // ---------------------------------------------------------------- driver
  context(def, base) { return { def, base, ntemps: 0, freeTemps: [], locals: new Set() }; }
  /** Compile the top-level statements of a unit; returns statements to run at startup. */
  lowerInit(unit) {
    this.unit = unit; if (unit.api) this.api = unit.api;
    this.fn = this.context(null, unit.prefix + 'init');
    this.loop = null;
    const [, out] = this.capture(() => this.stmts(unit.ast.body.filter(n => n.type !== 'FunctionDeclaration')));
    return out;
  }
  lowerFn(f) {
    f.done = true;
    this.unit = f.unit; if (f.unit.api) this.api = f.unit.api;
    this.fn = this.context(f, f.base);
    this.loop = null;
    const [, out] = this.capture(() => {
      for (const p of f.params) if (p.assigned) { const a = B.ARG(p.name); p.v = this.variable(this.unique(p.base)); this.fn.locals.add(p.v); this.emit(B.set(p.v, a)); }
      if (f.node.body.type === 'BlockStatement') this.stmts(f.node.body.body);
      else if (f.ret && f.node.body.type !== 'AssignmentExpression') this.emit(B.set(this.retSlot(f), this.expr(f.node.body)));
      else this.exprStmt(f.node.body);
    });
    if (out.at(-1)?.op === 'control_stop') out.pop();
    this.procs.push({ proc: this.procOf(f), body: this.expandMarkers(out, [...this.fn.locals]) });
  }
  expandMarkers(list, locals) { // save / restore locals around recursive calls
    const S = '_stack';
    const out = [];
    for (const s of list) {
      if (s.marker) {
        this.list(S);
        if (s.marker === 'save') for (const v of locals) out.push(B.push(S, B.V(v)));
        else for (const v of locals.slice().reverse()) { out.push(B.set(v, B.item(S, B.listLen(S)))); out.push(B.delItem(S, B.listLen(S))); }
        continue;
      }
      if (s.s) for (const k in s.s) s.s[k] = this.expandMarkers(s.s[k], locals);
      out.push(s);
    }
    return out;
  }
  /** Call a zero/one-argument function of a unit from the main script, if it exists. */
  invoke(unit, name, args = []) {
    const f = unit.scope.get(name);
    if (f?.kind !== 'fn') return [];
    f.used = true;
    return [B.call(this.procOf(f), f.params.map((_, k) => args[k] ?? ''))];
  }
  lowerFunctions() {
    for (let again = true; again;) {
      again = false;
      for (const u of this.units) for (const f of u.fns) if (f.used && !f.inline && !f.done) { this.lowerFn(f); again = true; }
    }
  }
}
