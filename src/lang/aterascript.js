// AteraScript (.as): the scene language of Atera.
//
// Parses to an ESTree-compatible tree (so the block compiler does not care where code comes from) plus a list of
// event handlers. Vectors are resolved here: (x, y, z) values are expanded to plain numbers, so they cost nothing.

export const KEYWORDS = ['var', 'const', 'prop', 'fn', 'on', 'state', 'become', 'if', 'else', 'while', 'for', 'in', 'repeat', 'return', 'break', 'continue', 'every', 'after', 'send', 'and', 'or', 'not', 'true', 'false', 'self', 'other'];
/** They have a meaning only where an instruction begins, so they are also good names for variables. */
export const WORDS = ['wait', 'match'];
export const EVENTS = ['export', 'start', 'update', 'gui', 'press', 'key', 'touch', 'message', 'enter', 'leave'];

const TYPES = ['number', 'int', 'float', 'text', 'string', 'bool', 'color', 'vector', 'object', 'list', 'any'];
import { toSteps, hasWait } from './steps.js';

export class SyntaxErr extends Error {
  constructor(message, tok) { super(message); this.line = tok.line; this.column = tok.col; this.start = tok.start; this.end = Math.max(tok.end, tok.start + 1); }
}

const OPS = ['..=', '...', '**', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '..', '+', '-', '*', '/', '%', '<', '>', '=', '!', '(', ')', '[', ']', '{', '}', ',', '.', ':', '?', ';'];
export function tokenize(src) {
  const toks = []; let i = 0, line = 1, ls = 0;
  const err = (m, s = i) => { throw new SyntaxErr(m, { line, col: s - ls, start: s, end: s + 1 }); };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { toks.push({ t: 'nl', v: '\n', line, col: i - ls, start: i, end: i + 1 }); i++; line++; ls = i; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) {
      const e = src.indexOf('*/', i + 2); if (e < 0) err('This comment is never closed with */');
      for (; i < e + 2; i++) if (src[i] === '\n') { line++; ls = i + 1; }
      continue;
    }
    const start = i, col = i - ls, L = line;
    const add = (t, v) => toks.push({ t, v, line: L, col, start, end: i });
    let m;
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) { m = /^(\d+(\.(?!\.)\d+)?|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i, i + 40)); i += m[0].length; add('num', Number(m[0])); continue; }
    if (/[A-Za-z_]/.test(c)) { m = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 200)); i += m[0].length; add(KEYWORDS.includes(m[0]) ? 'kw' : 'id', m[0]); continue; }
    if (c === '#') { m = /^#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(src.slice(i, i + 9)); if (!m) err('Colors look like #ff8800'); i += m[0].length; let h = m[1]; if (h.length === 3) h = [...h].map(x => x + x).join(''); add('color', '#' + h.toLowerCase()); continue; }
    if (c === '$') {
      if (src[i + 1] === '"') { const e = src.indexOf('"', i + 2); if (e < 0) err('Missing closing quote'); const v = src.slice(i + 2, e); i = e + 1; add('ref', v); continue; }
      m = /^\$([A-Za-z_]\w*)/.exec(src.slice(i, i + 200)); if (!m) err('Write $Name to refer to an object of the scene'); i += m[0].length; add('ref', m[1]); continue;
    }
    if (c === '"' || c === "'") {
      let v = ''; i++;
      const parts = [];
      while (src[i] !== c) {
        if (i >= src.length || src[i] === '\n') err('Missing closing quote', start);
        if (src[i] === '\\') { const e = src[i + 1]; v += e === 'n' ? '\n' : e; i += 2; continue; }
        if (src[i] === '{' && c === '"') { // interpolation: "Score {game.score}"
          let d = 1, e = i + 1; while (e < src.length && d) { if (src[e] === '{') d++; else if (src[e] === '}') d--; else if (src[e] === '\n') break; e++; }
          if (d) err('Missing } in the text');
          parts.push(v, { src: src.slice(i + 1, e - 1), start: i + 1, line, col: i + 1 - ls }); v = ''; i = e; continue;
        }
        v += src[i++];
      }
      i++;
      if (parts.length) add('tpl', [...parts, v]); else add('str', v);
      continue;
    }
    const op = OPS.find(o => src.startsWith(o, i));
    if (!op) err(`Unexpected character "${c}"`);
    i += op.length; add('op', op);
  }
  toks.push({ t: 'nl', v: '\n', line, col: i - ls, start: i, end: i }, { t: 'eof', v: 'end of file', line, col: i - ls, start: i, end: i });
  return toks;
}

const AXES = ['x', 'y', 'z'];
const VEC = { pos: ['x', 'y', 'z'], rot: ['rx', 'ry', 'rz'], size: ['sx', 'sy', 'sz'], localPos: ['lx', 'ly', 'lz'], localRot: ['lrx', 'lry', 'lrz'] };
const BIN = { or: 1, '||': 1, and: 2, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7, '**': 9 };
const clone = n => Array.isArray(n) ? n.map(clone) : n && typeof n === 'object' ? Object.fromEntries(Object.entries(n).map(([k, v]) => [k, k === 'loc' ? v : clone(v)])) : n;
const hasCall = n => n && typeof n === 'object' && (n.type === 'CallExpression' || n.type === 'UpdateExpression' || Object.values(n).some(v => typeof v === 'object' && hasCall(v)));
/** Does it do something each time it is worked out? Names of objects and their parts do not. */
const acts = n => n && typeof n === 'object' && (n.type === 'UpdateExpression' || (n.type === 'CallExpression' && !['$ref', 'room', 'portal'].includes(n.callee.name) && n.callee.property?.name !== 'part') || Object.values(n).some(v => typeof v === 'object' && acts(v)));

class Parser {
  /** know: what is known of each function, which parameters are vectors and if it gives one. soft: only look for that, without complaining about vectors. */
  constructor(src, know = new Map(), soft = false) {
    this.toks = tokenize(src); this.p = 0; this.handlers = []; this.props = []; this.states = []; this.timers = []; this.waits = []; this.extra = []; this.raw = []; this.vecs = [new Map()]; this.n = 0; this.state = null;
    this.know = know; this.soft = soft; this.fns = new Set(this.toks.filter((t, i) => t.t === 'id' && this.toks[i - 1]?.t === 'kw' && this.toks[i - 1].v === 'fn').map(t => t.v));
    this.hoist = []; this.loops = 0; this.inFn = null; this.noWait = null;
  }
  about(fn) { if (!this.know.has(fn)) this.know.set(fn, { params: [], ret: false }); return this.know.get(fn); }
  get tok() { return this.toks[this.p]; }
  fail(m, t = this.tok) { throw new SyntaxErr(m, t); }
  /** Complaints about vectors: they can be wrong until all the functions are known. */
  vfail(m, t) { if (!this.soft) this.fail(m, t); }
  is(v, t) { const k = this.tok; return k.v === v && (t ? k.t === t : k.t === 'op' || k.t === 'kw'); }
  eat(v) { if (this.is(v)) { return this.toks[this.p++]; } return null; }
  need(v, why) { const k = this.eat(v); if (!k) this.fail(`Expected "${v}"${why ? ' ' + why : ''} but found "${String(this.tok.v).replace('\n', 'end of line')}"`); return k; }
  ident(what) { if (this.tok.t !== 'id') this.fail(`Expected ${what}` + (this.tok.t === 'kw' ? `: "${this.tok.v}" is a reserved word` : '')); return this.toks[this.p++]; }
  nl() { while (this.tok.t === 'nl' || this.is(';')) this.p++; }
  end() { if (this.tok.t === 'nl' || this.is(';')) this.nl(); else if (!this.is('}') && this.tok.t !== 'eof') this.fail(`Unexpected "${Array.isArray(this.tok.v) ? 'text' : this.tok.v}": start a new line for a new instruction`); }
  node(type, tok, o) { return { type, start: tok.start, end: this.toks[Math.max(0, this.p - 1)].end, loc: { start: { line: tok.line, column: tok.col } }, ...o }; }
  id(name, tok) { return this.node('Identifier', tok, { name }); }
  lit(value, tok) { return this.node('Literal', tok, { value }); }

  /** A type after a name, if there is one: speed: number. types.js looks if it is respected. */
  type() { if (!this.is(':')) return null; this.p++; const t = this.tok; if (t.t !== 'id' || !TYPES.includes(t.v)) this.fail(`Expected a type: ${TYPES.join(', ')}`, t); this.p++; return t.v; }

  // ------------------------------------------------------------ declarations
  program() {
    const body = [];
    for (this.nl(); this.tok.t !== 'eof'; this.nl()) {
      const t = this.tok;
      if (this.eat('fn')) body.push(this.fn(t));
      else if (this.eat('prop')) body.push(...this.prop(t));
      else if (this.is('var') || this.is('const')) body.push(...this.decl());
      else if (this.is('on') || this.is('every')) this.handler(body);
      else if (this.eat('state')) this.stateDecl(t, body);
      else this.fail(t.t === 'id' || t.t === 'kw' || t.t === 'ref'
        ? `"${t.t === 'ref' ? '$' + t.v : t.v}" cannot be used here: put instructions inside an event, e.g. on update { ... }`
        : `Unexpected "${t.v}"`);
    }
    for (const [f, k] of this.know) if (k.ret) AXES.forEach(a => this.hoist.push(`${f}$out$${a}`));
    return { type: 'Program', body: [...this.bare(this.hoist), ...body, ...this.extra], handlers: this.handlers, props: this.props, states: this.states, timers: this.timers, waits: this.waits, raw: this.raw, start: 0, end: 0, loc: { start: { line: 1, column: 0 } } };
  }
  fnNode(name, params, body, tok) { return this.node('FunctionDeclaration', tok, { id: this.id(name, tok), params, body }); }
  /** Variables without a value yet: declaring them costs nothing. */
  bare(names, list = false, tok = this.toks[0]) { return names.length ? [this.node('VariableDeclaration', tok, { kind: 'let', declarations: names.map(n => this.node('VariableDeclarator', tok, { id: this.id(n, tok), init: null, bare: true, list })) })] : []; }
  /** The body of a function or of an event, with the variables that the parser needs in it. */
  body(names, { fn = null, noWait = null } = {}) {
    const save = [this.hoist, this.loops, this.inFn, this.noWait]; this.hoist = []; this.loops = 0; this.inFn = fn; this.noWait = noWait;
    this.vecs.push(names); const b = this.block(); this.vecs.pop();
    b.body.unshift(...this.bare(this.hoist, false, { start: b.start, end: b.start, line: b.loc.start.line, col: b.loc.start.column }));
    [this.hoist, this.loops, this.inFn, this.noWait] = save; return b;
  }
  fn(tok) {
    const name = this.ident('a function name').v, k = this.about(name), params = [], names = new Map(); let i = 0;
    this.need('(');
    while (!this.is(')')) {
      const p = this.ident('a parameter name'), ty = this.type(); let def = null; if (ty === 'vector') k.params[i] = true;
      if (this.eat('=')) { def = this.expr(true); if (this.vec(def)) k.params[i] = true; else if (k.params[i]) this.vfail(`"${p.v}" is a vector: its default has to be one, like (0, 0, 0)`, p); }
      const one = (n, d) => d ? this.node('AssignmentPattern', p, { left: { ...this.id(n, p), ty }, right: d }) : { ...this.id(n, p), ty };
      names.set(p.v, !!k.params[i]);
      if (k.params[i]) AXES.forEach((a, j) => params.push(one(`${p.v}$${a}`, def && this.comp(def, j)))); else params.push(one(p.v, def));
      i++; if (!this.eat(',')) break;
    }
    this.need(')'); k.count = i; const gives = this.type(); if (gives === 'vector') k.ret = true;
    const b = this.body(names, { fn: { name, names, order: [...names.keys()] }, noWait: 'wait cannot be used in a function: put it in the event that calls it' }); this.raw.push({ name, params, body: b, ty: gives });
    return this.fnNode(name, params, b, tok);
  }
  /** A parameter that is used as a vector is one. */
  wantVec(n) {
    if (!this.soft || !this.inFn || n?.type !== 'Identifier') return;
    for (let i = this.vecs.length - 1; i >= 0; i--) if (this.vecs[i].has(n.name)) { if (this.vecs[i] === this.inFn.names) this.about(this.inFn.name).params[this.inFn.order.indexOf(n.name)] = true; return; }
  }
  prop(tok) {
    const id = this.ident('a property name'), ty = this.type(); if (ty === 'vector') this.fail('A prop cannot be a vector: use three numbers', id);
    this.need('=', 'with the default value');
    const neg = !!this.eat('-'); const v = this.tok;
    if (!['num', 'str', 'color'].includes(v.t) && !this.is('true') && !this.is('false')) this.fail('The default of a prop must be a plain number, text, color or true/false');
    this.p++;
    let value = v.t === 'kw' ? v.v === 'true' : v.v; if (neg) value = -value;
    this.props.push({ name: id.v, value, type: v.t === 'color' ? 'color' : typeof value, line: tok.line });
    this.end();
    return [this.node('VariableDeclaration', tok, { kind: 'let', declarations: [this.node('VariableDeclarator', id, { id: this.id(id.v, id), init: v.t === 'color' ? { ...this.lit(value, v), ty: 'color' } : this.lit(value, v), prop: true, ty })] })];
  }
  handler(body) {
    const tok = this.tok;
    const name = `on${++this.n}`;
    if (this.eat('every')) {
      const init = this.expr(); if (this.tok.v === 'seconds' || this.tok.v === 's') this.p++;
      this.handlers.push({ type: 'every', time: init, fn: name, state: this.state, line: tok.line });
      this.event(body, name, [], tok, true); return;
    }
    this.need('on');
    const e = this.toks[this.p++];
    if (!EVENTS.includes(e.v)) this.fail(`Unknown event "${e.v}". Events: ${EVENTS.join(', ')}`, e);
    if ((e.v === 'enter' || e.v === 'leave') && !this.state) this.fail(`"on ${e.v}" only makes sense inside a state`, e);
    if (e.v === 'export' && this.state) this.fail('on export runs before the game exists: put it outside the states', e);
    let arg = null;
    if (['key', 'message', 'touch'].includes(e.v)) {
      const a = this.tok;
      if (a.t !== 'str' && !(e.v === 'touch' && a.t === 'ref')) this.fail(e.v === 'touch' ? 'Say what is touched: on touch "Tag" { ... } or on touch $Object { ... }' : `Expected a name in quotes: on ${e.v} "..." { ... }`);
      arg = { value: a.v, ref: a.t === 'ref', tok: a }; this.p++;
    }
    const params = e.v === 'touch' ? [this.id('other', tok)] : [];
    if (e.v === 'message' && this.eat('(')) { while (!this.is(')')) { const p = this.ident('a name for the value'), ty = this.type(); if (ty === 'vector') this.fail('Send the three numbers of a vector one by one', p); params.push({ ...this.id(p.v, p), ty }); if (!this.eat(',')) break; } this.need(')'); }
    this.handlers.push({ type: e.v, arg, fn: name, state: this.state, line: tok.line });
    this.event(body, name, params, tok, e.v === 'update', e.v === 'gui' ? 'wait cannot be used in on gui, which draws every frame' : e.v === 'export' ? 'wait cannot be used in on export: no time passes there' : e.v === 'leave' ? 'wait cannot be used in on leave: the state is already over' : null);
  }
  /** The function of an event. With a wait in it, it becomes several, see steps.js. */
  event(out, name, params, tok, once, noWait = null, state = this.state) {
    const b = this.body(new Map(params.map(p => [p.name, false])), { noWait }); this.raw.push({ name: null, params, body: b });
    if (hasWait(b)) out.push(...toSteps(this, name, params, b, tok, once, state)); else out.push(this.fnNode(name, params, b, tok));
  }
  stateDecl(tok, body) {
    if (this.state) this.fail('States cannot be nested', tok);
    const name = this.ident('a state name').v;
    if (this.states.includes(name)) this.fail(`State "${name}" already exists`, tok);
    this.states.push(name); this.state = name;
    this.need('{');
    for (this.nl(); !this.is('}'); this.nl()) { if (!this.is('on') && !this.is('every')) this.fail('A state can only contain events: on update { ... }'); this.handler(body); }
    this.need('}'); this.state = null;
  }

  // ------------------------------------------------------------ statements
  isVec(name) { for (let i = this.vecs.length - 1; i >= 0; i--) if (this.vecs[i].has(name)) return this.vecs[i].get(name); return false; }
  decl() {
    const tok = this.toks[this.p++]; const kind = tok.v === 'const' ? 'const' : 'let';
    const id = this.ident('a variable name'), ty = this.type();
    let init = null;
    if (this.eat('=')) init = this.tok.v === '[' && this.tok.t === 'op' ? this.array() : this.expr(true);
    this.end();
    const one = (n, i) => this.node('VariableDeclarator', id, { id: this.id(n, id), init: i, ty: isVec ? null : ty });
    let ds;
    const isVec = !!init && this.vec(init), before = []; if (ty && ty !== 'any' && (ty === 'vector') !== isVec && (init || ty === 'vector')) this.vfail(ty === 'vector' ? `"${id.v}" is declared as a vector: give it one, like (0, 0, 0)` : `"${id.v}" is declared as ${ty}, but this is a vector`, id); this.vecs.at(-1).set(id.v, isVec);
    if (isVec) { const v = this.once(init, before); ds = AXES.map((a, k) => one(`${id.v}$${a}`, this.comp(v, k))); } else ds = [one(id.v, init)];
    return [...before, this.node('VariableDeclaration', tok, { kind, declarations: ds })];
  }
  array() {
    const tok = this.need('['); const elements = [];
    for (this.nl(); !this.is(']'); this.nl()) { elements.push(this.expr()); this.nl(); if (!this.eat(',')) break; }
    this.nl(); this.need(']');
    return this.node('ArrayExpression', tok, { elements });
  }
  block() {
    this.nl();
    const tok = this.need('{'); const body = [];
    this.vecs.push(new Map());
    for (this.nl(); !this.is('}'); this.nl()) { if (this.tok.t === 'eof') this.fail('This { is never closed', tok); body.push(...this.stmt()); }
    this.vecs.pop();
    this.need('}');
    return this.node('BlockStatement', tok, { body });
  }
  stmt() {
    const t = this.tok;
    if (this.is('var') || this.is('const')) return this.decl();
    if (this.eat('if')) return [this.ifStmt(t)];
    if (this.eat('while')) { const test = this.expr(); return [this.node('WhileStatement', t, { test, body: this.loop() })]; }
    if (this.eat('repeat')) { // repeat N { }
      const n = this.expr(), i = `$r${++this.n}`;
      return [this.node('ForStatement', t, { init: this.let(i, this.lit(0, t), t), test: this.node('BinaryExpression', t, { operator: '<', left: this.id(i, t), right: n }), update: this.node('UpdateExpression', t, { operator: '++', prefix: false, argument: this.id(i, t) }), body: this.loop() })];
    }
    if (this.eat('for')) return [this.forStmt(t)];
    if (this.eat('return')) { const argument = this.tok.t === 'nl' || this.is('}') || this.is(';') ? null : this.expr(true); this.end(); return this.giveBack(argument, t); }
    if (this.eat('break')) { this.end(); return [this.node('BreakStatement', t, {})]; }
    if (this.eat('continue')) { this.end(); return [this.node('ContinueStatement', t, {})]; }
    if (this.eat('become')) { const s = this.ident('a state name'); this.end(); return [this.exprS(this.call('$become', [this.lit(s.v, s)], t), t)]; }
    if (this.eat('send')) { if (this.tok.t !== 'str') this.fail('Expected the message name in quotes: send "open"'); const s = this.toks[this.p++], args = [this.lit(s.v, s)]; while (this.eat(',')) { this.nl(); this.arg(args); } this.end(); return [this.exprS(this.call('$send', args, t), t)]; }
    if (this.word('wait')) {
      this.p++; if (this.noWait) this.fail(this.noWait, t);
      const time = this.expr(); if (this.tok.v === 'seconds' || this.tok.v === 's') this.p++; this.end();
      return [this.node('WaitStatement', t, { time })];
    }
    if (this.word('match')) { this.p++; return this.matchStmt(t); }
    if (this.eat('after')) {
      const time = this.expr(); if (this.tok.v === 'seconds' || this.tok.v === 's') this.p++;
      const fn = `after${++this.n}`, v = `${fn}$t`, again = this.loops > 0;
      this.extra.push(again ? this.node('VariableDeclaration', t, { kind: 'let', declarations: [this.node('VariableDeclarator', t, { id: this.id(v, t), init: this.node('ArrayExpression', t, { elements: [] }) })] }) : this.let(v, this.lit(0, t), t));
      this.event(this.extra, fn, [], t, false, null, null);
      this.timers.push({ fn, v, again });
      // in a loop each time counts, so there is a list of when they end
      if (again) return [this.exprS(this.node('CallExpression', t, { callee: this.node('MemberExpression', t, { object: this.id(v, t), computed: false, property: this.id('push', t) }), arguments: [this.node('BinaryExpression', t, { operator: '+', left: this.id('$now', t), right: time })] }), t)];
      return [this.exprS(this.node('AssignmentExpression', t, { operator: '=', left: this.id(v, t), right: time }), t)];
    }
    if (this.is('fn') || this.is('on') || this.is('state') || this.is('prop') || this.is('every')) this.fail(`"${t.v}" can only be used at the top level of the script`);
    if (this.is('else')) this.fail('"else" without an "if" before it');
    return this.simple(t);
  }
  let(name, init, tok) { return this.node('VariableDeclaration', tok, { kind: 'let', declarations: [this.node('VariableDeclarator', tok, { id: this.id(name, tok), init })] }); }
  exprS(expression, tok) { return this.node('ExpressionStatement', tok, { expression }); }
  call(name, args, tok) { return this.node('CallExpression', tok, { callee: this.id(name, tok), arguments: args }); }
  /** Is this name used as an instruction here? */
  word(w) { const n = this.toks[this.p + 1]; return this.tok.t === 'id' && this.tok.v === w && !this.fns.has(w) && n.t !== 'nl' && !(n.t === 'op' && /^([-+*/%]?=|\+\+|--|\.|\[)$/.test(n.v)); }
  loop() { this.loops++; const b = this.block(); this.loops--; return b; }
  /** return: a vector goes back in three variables, that whoever called reads at once. */
  giveBack(v, t) {
    const end = this.node('ReturnStatement', t, { argument: null }); if (!v) return [end];
    const f = this.inFn, k = f && this.about(f.name), isVec = this.vec(v); if (isVec && !f) this.vfail('A vector can only be returned by a function', t);
    if (k && isVec) k.ret = true; if (!k?.ret) return [{ ...end, argument: v }];
    if (!isVec) this.vfail(`${f.name}() returns a vector in another place: this has to be one too, like (0, 0, 0)`, t);
    const before = [], w = this.once(v, before);
    return [...before, ...AXES.map((a, i) => this.put(`${f.name}$out$${a}`, this.comp(w, i), t)), end];
  }
  /** match value { 1 { } 2, 3 { } 4..9 { } else { } }: only the first that fits */
  matchStmt(t) {
    let v = this.expr(); const out = [], arms = [], bin = (operator, left, right) => this.node('BinaryExpression', t, { operator, left, right }); let last = null;
    if (v.type !== 'Identifier') { const n = `$m${++this.n}`; out.push(this.let(n, v, t)); v = this.id(n, t); }
    this.nl(); const open = this.need('{', 'after the value of match');
    for (this.nl(); !this.is('}'); this.nl()) {
      if (this.tok.t === 'eof') this.fail('This { is never closed', open); if (last) this.fail('"else" has to be the last case', this.tok);
      if (this.eat('else')) { last = this.block(); continue; }
      let test = null; const at = this.tok;
      do {
        this.nl(); const a = this.expr(); let one;
        if (this.is('..') || this.is('..=')) { const o = this.toks[this.p++].v, b = this.expr(); one = this.node('LogicalExpression', at, { operator: '&&', left: bin('>=', clone(v), a), right: bin(o === '..' ? '<' : '<=', clone(v), b) }); } else one = bin('==', clone(v), a);
        test = test ? this.node('LogicalExpression', at, { operator: '||', left: test, right: one }) : one;
      } while (this.eat(','));
      arms.push([at, test, this.block()]);
    }
    this.need('}'); if (!arms.length) this.fail('match needs at least one case: match level { 1 { ... } else { ... } }', t);
    out.push(arms.reduceRight((alternate, [at, test, consequent]) => this.node('IfStatement', at, { test, consequent, alternate }), last)); return out;
  }
  ifStmt(t) {
    const test = this.expr(), consequent = this.block(); let alternate = null;
    const save = this.p; this.nl();
    if (this.is('else')) { const e = this.tok; this.p++; alternate = this.is('if') ? (this.p++, this.ifStmt(e)) : this.block(); } else this.p = save;
    return this.node('IfStatement', t, { test, consequent, alternate });
  }
  loopOf(name) { this.vecs.push(new Map([[name, false]])); const b = this.loop(); this.vecs.pop(); return b; }
  forStmt(t) {
    const id = this.ident('a variable name'); this.need('in', 'after the loop variable');
    const a = this.expr();
    if (this.is('..') || this.is('..=')) { // for i in 0..10 (excludes 10), 1..=10 (includes 10)
      const op = this.toks[this.p++].v === '..' ? '<' : '<='; const b = this.expr();
      return this.node('ForStatement', t, { init: this.let(id.v, a, id), test: this.node('BinaryExpression', t, { operator: op, left: this.id(id.v, id), right: b }), update: this.node('UpdateExpression', t, { operator: '++', prefix: false, argument: this.id(id.v, id) }), body: this.loopOf(id.v) });
    }
    return this.node('ForOfStatement', t, { left: this.let(id.v, null, id), right: a, body: this.loopOf(id.v) });
  }
  put(name, right, tok) { return this.exprS(this.node('AssignmentExpression', tok, { operator: '=', left: this.id(name, tok), right }), tok); }
  simple(t) {
    let left = this.expr(true);
    const o = this.tok;
    if (o.t === 'op' && /^[-+*/%]?=$/.test(o.v)) {
      this.p++;
      let right = this.expr(true); this.end();
      if (!['Identifier', 'MemberExpression'].includes(left.type)) this.fail('Only variables and properties can be assigned', t);
      if (this.vec(left)) {
        const isV = this.vec(right), before = [];
        if (!isV && (o.v === '=' || o.v === '+=' || o.v === '-=')) { this.wantVec(right); this.vfail('Expected a vector (x, y, z) on the right', o); }
        if (left.type === 'MemberExpression' && acts(left.object)) left = { ...left, object: this.save(left.object) };
        const direct = o.v === '=' && right.type === 'VCall'; right = isV ? this.once(right, before) : this.fixScalars(right);
        // read every component before writing any, so self.pos = (self.z, 0, self.x) works
        const tmp = []; let parts = AXES.map((_, k) => isV ? this.comp(right, k) : this.scalar(right, k));
        if (o.v === '=' && !direct && (right.type !== 'Vec' || JSON.stringify(parts).includes('"MemberExpression"'))) parts = parts.map(p => { if (p.type === 'Literal') return p; const n = `$v${++this.n}`; tmp.push(this.let(n, p, t)); return this.id(n, t); });
        return [...before, ...tmp, ...AXES.map((_, k) => this.exprS(this.node('AssignmentExpression', t, { operator: o.v, left: this.comp(left, k), right: parts[k] }), t))];
      }
      if (this.vec(right)) { this.wantVec(left); this.vfail(`This is a single number, but the right side is a vector`, o); }
      return [this.exprS(this.node('AssignmentExpression', t, { operator: o.v, left, right }), t)];
    }
    this.end();
    if (left.type === 'VCall') left = left.call;
    if (left.type !== 'CallExpression' && left.type !== 'UpdateExpression') this.fail(left.type === 'BinaryExpression' && left.operator === '==' ? 'This compares two values: use a single = to assign' : 'This instruction does nothing: did you forget to call it or assign it?', t);
    return [this.exprS(left, t)];
  }

  // ------------------------------------------------------------ vectors
  vec(n) {
    switch (n?.type) {
      case 'Vec': case 'VCall': return true;
      case 'Identifier': return this.isVec(n.name);
      case 'MemberExpression': return !n.computed && !!VEC[n.property.name] && !(n.object.type === 'Identifier' && this.isVec(n.object.name));
      case 'BinaryExpression': return ['+', '-', '*', '/'].includes(n.operator) && (this.vec(n.left) || this.vec(n.right));
      case 'UnaryExpression': return n.operator === '-' && this.vec(n.argument);
      default: return false;
    }
  }
  /** One component of a vector. x comes first: what has to be done only once is done there. `solo`: the others are not needed. */
  comp(n, k, solo = false) {
    const loc = { start: n.start, end: n.end, loc: n.loc };
    switch (n.type) {
      case 'Vec': return clone(n.parts[k]);
      case 'VCall': {
        const at = { start: n.start, end: n.end, line: n.loc.start.line, col: n.loc.start.column }, out = `${n.call.callee.name}$out$`;
        if (solo) return this.node('SequenceExpression', at, { expressions: [n.call, this.id(out + AXES[k], at)] });
        if (k) return this.id(`${n.name}$${AXES[k]}`, at);
        AXES.forEach(a => this.hoist.push(`${n.name}$${a}`));
        return this.node('SequenceExpression', at, { expressions: [n.call, ...AXES.map(a => this.put(`${n.name}$${a}`, this.id(out + a, at), at).expression), this.id(`${n.name}$x`, at)] });
      }
      case 'Identifier': return { ...n, name: `${n.name}$${AXES[k]}` };
      case 'MemberExpression': return { ...n, object: this.scalar(n.object, k, solo), property: { type: 'Identifier', name: VEC[n.property.name][k], ...loc } };
      case 'UnaryExpression': return { ...n, argument: this.comp(n.argument, k, solo) };
      case 'BinaryExpression': {
        const a = this.vec(n.left), b = this.vec(n.right);
        if ((n.operator === '+' || n.operator === '-') && a !== b) this.wantVec(a ? n.right : n.left);
        if (!this.soft && (n.operator === '+' || n.operator === '-') && a !== b) throw new SyntaxErr('Cannot add a number to a vector: use (x, y, z)', { line: n.loc.start.line, col: n.loc.start.column, start: n.start, end: n.end });
        if (!this.soft && n.operator === '/' && b) throw new SyntaxErr('Cannot divide by a vector', { line: n.loc.start.line, col: n.loc.start.column, start: n.start, end: n.end });
        return { ...n, left: a ? this.comp(n.left, k, solo) : this.scalar(n.left, k, solo), right: b ? this.comp(n.right, k, solo) : this.scalar(n.right, k, solo) };
      }
    }
  }
  /** Something worked out once and then used for the three components. */
  save(n) { const name = `$s${++this.n}`; this.hoist.push(name); return { type: 'Once', name, expr: n, start: n.start, end: n.end, loc: n.loc }; }
  scalar(n, k, solo = false) {
    if (n.type !== 'Once') return clone(n); if (solo) return n.expr;
    const at = { start: n.start, end: n.end, line: n.loc.start.line, col: n.loc.start.column };
    return k ? this.id(n.name, at) : this.node('SequenceExpression', at, { expressions: [this.put(n.name, n.expr, at).expression, this.id(n.name, at)] });
  }
  /** Scalars with calls inside vector maths must run once, not once per axis. */
  fixScalars(n) {
    if (n.type === 'Once') return n;
    if (!this.vec(n)) return hasCall(n) ? this.save(n) : n;
    if (n.type === 'BinaryExpression') return { ...n, left: this.fixScalars(n.left), right: this.fixScalars(n.right) };
    if (n.type === 'UnaryExpression') return { ...n, argument: this.fixScalars(n.argument) };
    if (n.type === 'MemberExpression' && acts(n.object)) return { ...n, object: this.save(n.object) };
    return n;
  }
  /** A vector for an instruction of its own. When it is only a call, its result can be read from where the function leaves it. */
  once(n, before) {
    if (n.type !== 'VCall') return this.fixScalars(n);
    const at = { start: n.start, end: n.end, line: n.loc.start.line, col: n.loc.start.column };
    before.push(this.exprS(n.call, at)); return this.node('Vec', at, { parts: AXES.map(a => this.id(`${n.call.callee.name}$out$${a}`, at)) });
  }

  // ------------------------------------------------------------ expressions
  expr(allowVec = false) {
    const t = this.tok; const e = this.ternary();
    if (!allowVec && this.vec(e)) this.vfail('A vector (x, y, z) cannot be used here: pick one component, e.g. .x', t);
    return e;
  }
  ternary() {
    const t = this.tok; const test = this.bin(0);
    if (!this.eat('?')) return test;
    this.nl(); const consequent = this.expr(); this.nl(); this.need(':', 'in the ? : choice'); this.nl(); const alternate = this.expr();
    return this.node('ConditionalExpression', t, { test, consequent, alternate });
  }
  bin(min) {
    const t = this.tok; let left = this.unary();
    for (;;) {
      const o = this.tok, pr = (o.t === 'op' || o.t === 'kw') && BIN[o.v];
      if (!pr || pr <= min) return left;
      this.p++; this.nl();
      const right = this.bin(o.v === '**' ? pr - 1 : pr);
      const op = { and: '&&', or: '||' }[o.v] || o.v;
      left = this.node(op === '&&' || op === '||' ? 'LogicalExpression' : 'BinaryExpression', t, { operator: op, left, right });
    }
  }
  unary() {
    const t = this.tok;
    if (this.eat('-')) return this.node('UnaryExpression', t, { operator: '-', prefix: true, argument: this.unary8() });
    if (this.eat('not')) return this.node('UnaryExpression', t, { operator: '!', prefix: true, argument: this.bin(2) });
    if (this.is('++') || this.is('--')) { const o = this.toks[this.p++]; if (this.tok.t === 'num') this.fail(`"${o.v}" adds or takes 1 from a variable: write "${o.v[0]} ${o.v[0]}" with a space for two signs`, o); return this.step(o, this.postfix(true), true); }
    if (this.eat('!')) return this.node('UnaryExpression', t, { operator: '!', prefix: true, argument: this.unary() });
    return this.postfix();
  }
  /** ++x gives the new value, x++ the one before. */
  step(o, e, prefix) {
    if (this.vec(e)) this.vfail(`"${o.v}" needs a single number: pick one component, e.g. .x`, o);
    if (e.type !== 'Identifier' && e.type !== 'MemberExpression') this.fail(`"${o.v}" needs a variable or a property`, o);
    return this.node('UpdateExpression', o, { operator: o.v, prefix, argument: e });
  }
  unary8() { const t = this.tok; const b = this.unary(); return this.is('**') ? (this.p++, this.node('BinaryExpression', t, { operator: '**', left: b, right: this.unary() })) : b; }
  /** One value after another: a vector counts as three numbers, as in self.lookAt($Player.pos) */
  arg(out) { const e = this.expr(true); if (this.vec(e)) { const v = this.fixScalars(e); AXES.forEach((_, k) => out.push(this.comp(v, k))); } else out.push(e); }
  /** `fn`: the function of the script that gets them, which knows what is a vector. */
  args(fn = null) {
    const out = [], k = fn && this.about(fn); let i = 0; this.need('(');
    for (this.nl(); !this.is(')'); this.nl()) {
      const t = this.tok, n = out.length; this.arg(out);
      if (k) {
        if (k.count !== undefined && i >= k.count) this.vfail(`${fn}() takes ${k.count} argument(s)`, t);
        const isVec = out.length - n === 3; if (isVec) k.params[i] = true; else if (k.params[i]) this.vfail(`${fn}() needs a vector (x, y, z) here`, t);
      }
      i++; this.nl(); if (!this.eat(',')) break;
    }
    this.nl(); this.need(')'); return out;
  }
  postfix(plain = false) {
    const t = this.tok; let e = this.primary();
    for (;;) {
      if (this.is('.')) {
        this.p++; const id = this.toks[this.p++]; if (id.t !== 'id' && id.t !== 'kw') this.fail('Expected a name after "."', id);
        if (e.type === 'Identifier' && this.isVec(e.name)) { if (!AXES.includes(id.v)) this.fail('Vectors only have .x .y .z', id); e = this.id(`${e.name}$${id.v}`, t); continue; }
        if (e.type !== 'Identifier' && this.vec(e) && AXES.includes(id.v)) { e = this.comp(e, AXES.indexOf(id.v), true); continue; }
        if (e.type === 'VCall') this.fail('Vectors only have .x .y .z', id);
        e = this.node('MemberExpression', t, { object: e, computed: false, property: this.id(id.v, id) });
      } else if (this.is('[')) { this.p++; const property = this.expr(); this.need(']'); e = this.node('MemberExpression', t, { object: e, computed: true, property });
      } else if (this.is('(') && (e.type === 'Identifier' || e.type === 'MemberExpression')) {
        const f = e.type === 'Identifier' && this.fns.has(e.name) ? e.name : null; e = this.node('CallExpression', t, { callee: e, arguments: this.args(f) });
        if (f && this.about(f).ret) e = this.node('VCall', t, { name: `$c${++this.n}`, call: e });
      } else if (!plain && (this.is('++') || this.is('--'))) return this.step(this.toks[this.p++], e, false);
      else return e;
    }
  }
  primary() {
    const t = this.toks[this.p++];
    switch (t.t) {
      case 'num': case 'str': return this.lit(t.v, t);
      case 'color': return { ...this.lit(t.v, t), ty: 'color' };
      case 'ref': return this.call('$ref', [this.lit(t.v, t)], t);
      case 'id': return this.id(t.v, t);
      case 'tpl': {
        const quasis = [], expressions = [];
        t.v.forEach(p => {
          if (typeof p === 'string') quasis.push({ type: 'TemplateElement', value: { cooked: p } });
          else {
            const s = Object.create(this); s.toks = tokenize(p.src); s.p = 0;
            s.toks.forEach(k => { k.col += p.col; k.line = p.line; k.start += p.start; k.end += p.start; });
            const e = s.expr(); s.nl(); if (s.tok.t !== 'eof') s.fail('Unexpected text inside { }'); this.n = s.n; expressions.push(e);
          }
        });
        return this.node('TemplateLiteral', t, { quasis, expressions });
      }
      case 'kw':
        if (t.v === 'true' || t.v === 'false') return this.lit(t.v === 'true', t);
        if (t.v === 'self' || t.v === 'other') return this.id(t.v, t);
        break;
      case 'op':
        if (t.v === '(') {
          this.nl(); const e = this.expr(true); this.nl();
          if (this.eat(',')) {
            this.nl(); const y = this.expr(); this.nl(); this.need(',', 'in the vector (x, y, z)'); this.nl(); const z = this.expr(); this.nl(); this.need(')');
            return this.node('Vec', t, { parts: [e, y, z] });
          }
          this.need(')'); return e;
        }
        if (t.v === '[') this.fail('A list can only be created when declaring a variable: var a = [1, 2, 3]', t);
    }
    this.p--;
    this.fail(t.t === 'nl' || t.t === 'eof' ? 'The line is not finished: a value is missing' : `Unexpected "${t.v}"`, t);
  }
}

export function parseAteraScript(src) {
  const know = new Map(), first = new Parser(src, know, true);
  // which parameters are vectors depends on who calls, and that on what other functions give: look until nothing new comes out
  if (first.fns.size) for (let p = first, before; ; p = new Parser(src, know, true)) { p.program(); const now = JSON.stringify([...know]); if (now === before) break; before = now; }
  return new Parser(src, know).program();
}
/** Variables that scripts can read from each other, with the scripts that have them: [[name, 'Enemy.as']]. Works while the scripts have errors. */
export function scriptVars(scripts) {
  const out = new Map();
  for (const [file, src] of scripts) for (const m of String(src).matchAll(/^(?:var|const|prop)\s+(\w+)/gm)) if (!out.has(m[1])) out.set(m[1], file); else if (!out.get(m[1]).includes(file)) out.set(m[1], out.get(m[1]) + ', ' + file);
  return [...out];
}
/** Tolerant scan used by the editor to list `prop` declarations even while the script has errors. */
export function scriptProps(src) { try { return parseAteraScript(src).props; } catch { return null; } }
