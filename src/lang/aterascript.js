// AteraScript (.as): the scene language of Atera.
//
// Parses to an ESTree-compatible tree (so the block compiler does not care where code comes from) plus a list of
// event handlers. Vectors are resolved here: (x, y, z) values are expanded to plain numbers, so they cost nothing.

export const KEYWORDS = ['var', 'const', 'prop', 'fn', 'on', 'state', 'become', 'if', 'else', 'while', 'for', 'in', 'repeat', 'return', 'break', 'continue', 'every', 'after', 'send', 'and', 'or', 'not', 'true', 'false', 'self', 'other'];
export const EVENTS = ['start', 'update', 'gui', 'press', 'key', 'touch', 'message', 'enter', 'leave'];

export class SyntaxErr extends Error {
  constructor(message, tok) { super(message); this.line = tok.line; this.column = tok.col; this.start = tok.start; this.end = Math.max(tok.end, tok.start + 1); }
}

const OPS = ['..=', '...', '**', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '..', '+', '-', '*', '/', '%', '<', '>', '=', '!', '(', ')', '[', ']', '{', '}', ',', '.', ':', '?', ';'];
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
const hasCall = n => n && typeof n === 'object' && (n.type === 'CallExpression' || Object.values(n).some(v => typeof v === 'object' && hasCall(v)));

class Parser {
  constructor(src) { this.toks = tokenize(src); this.p = 0; this.handlers = []; this.props = []; this.states = []; this.timers = []; this.extra = []; this.vecs = [new Set()]; this.n = 0; this.state = null; this.pre = null; }
  get tok() { return this.toks[this.p]; }
  fail(m, t = this.tok) { throw new SyntaxErr(m, t); }
  is(v, t) { const k = this.tok; return k.v === v && (t ? k.t === t : k.t === 'op' || k.t === 'kw'); }
  eat(v) { if (this.is(v)) { return this.toks[this.p++]; } return null; }
  need(v, why) { const k = this.eat(v); if (!k) this.fail(`Expected "${v}"${why ? ' ' + why : ''} but found "${String(this.tok.v).replace('\n', 'end of line')}"`); return k; }
  ident(what) { if (this.tok.t !== 'id') this.fail(`Expected ${what}` + (this.tok.t === 'kw' ? `: "${this.tok.v}" is a reserved word` : '')); return this.toks[this.p++]; }
  nl() { while (this.tok.t === 'nl' || this.is(';')) this.p++; }
  end() { if (this.tok.t === 'nl' || this.is(';')) this.nl(); else if (!this.is('}') && this.tok.t !== 'eof') this.fail(`Unexpected "${Array.isArray(this.tok.v) ? 'text' : this.tok.v}": start a new line for a new instruction`); }
  node(type, tok, o) { return { type, start: tok.start, end: this.toks[Math.max(0, this.p - 1)].end, loc: { start: { line: tok.line, column: tok.col } }, ...o }; }
  id(name, tok) { return this.node('Identifier', tok, { name }); }
  lit(value, tok) { return this.node('Literal', tok, { value }); }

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
    return { type: 'Program', body: [...body, ...this.extra], handlers: this.handlers, props: this.props, states: this.states, timers: this.timers, start: 0, end: 0, loc: { start: { line: 1, column: 0 } } };
  }
  fnNode(name, params, body, tok) { return this.node('FunctionDeclaration', tok, { id: this.id(name, tok), params, body }); }
  fn(tok) {
    const name = this.ident('a function name').v;
    const params = [];
    this.vecs.push(new Set());
    this.need('(');
    while (!this.is(')')) {
      const p = this.ident('a parameter name'); let n = this.id(p.v, p);
      if (this.eat('=')) n = this.node('AssignmentPattern', p, { left: n, right: this.expr() });
      params.push(n); if (!this.eat(',')) break;
    }
    this.need(')');
    const body = this.block();
    this.vecs.pop();
    return this.fnNode(name, params, body, tok);
  }
  prop(tok) {
    const id = this.ident('a property name');
    this.need('=', 'with the default value');
    const neg = !!this.eat('-'); const v = this.tok;
    if (!['num', 'str', 'color'].includes(v.t) && !this.is('true') && !this.is('false')) this.fail('The default of a prop must be a plain number, text, color or true/false');
    this.p++;
    let value = v.t === 'kw' ? v.v === 'true' : v.v; if (neg) value = -value;
    this.props.push({ name: id.v, value, type: v.t === 'color' ? 'color' : typeof value, line: tok.line });
    this.end();
    return [this.node('VariableDeclaration', tok, { kind: 'let', declarations: [this.node('VariableDeclarator', id, { id: this.id(id.v, id), init: this.lit(value, v), prop: true })] })];
  }
  handler(body) {
    const tok = this.tok;
    const name = `on${++this.n}`;
    if (this.eat('every')) {
      const init = this.expr(); if (this.tok.v === 'seconds' || this.tok.v === 's') this.p++;
      this.handlers.push({ type: 'every', time: init, fn: name, state: this.state, line: tok.line });
      body.push(this.fnNode(name, [], this.block(), tok)); return;
    }
    this.need('on');
    const e = this.toks[this.p++];
    if (!EVENTS.includes(e.v)) this.fail(`Unknown event "${e.v}". Events: ${EVENTS.join(', ')}`, e);
    if ((e.v === 'enter' || e.v === 'leave') && !this.state) this.fail(`"on ${e.v}" only makes sense inside a state`, e);
    let arg = null;
    if (['key', 'message', 'touch'].includes(e.v)) {
      const a = this.tok;
      if (a.t !== 'str' && !(e.v === 'touch' && a.t === 'ref')) this.fail(e.v === 'touch' ? 'Say what is touched: on touch "Tag" { ... } or on touch $Object { ... }' : `Expected a name in quotes: on ${e.v} "..." { ... }`);
      arg = { value: a.v, ref: a.t === 'ref', tok: a }; this.p++;
    }
    this.handlers.push({ type: e.v, arg, fn: name, state: this.state, line: tok.line });
    body.push(this.fnNode(name, e.v === 'touch' ? [this.id('other', tok)] : [], this.block(), tok));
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
  isVec(name) { for (let i = this.vecs.length - 1; i >= 0; i--) if (this.vecs[i].has(name)) return true; return false; }
  decl() {
    const tok = this.toks[this.p++]; const kind = tok.v === 'const' ? 'const' : 'let';
    const id = this.ident('a variable name');
    let init = null;
    if (this.eat('=')) init = this.tok.v === '[' && this.tok.t === 'op' ? this.array() : this.expr(true);
    this.end();
    const one = (n, i) => this.node('VariableDeclarator', id, { id: this.id(n, id), init: i });
    let ds;
    if (init && this.vec(init)) { this.vecs.at(-1).add(id.v); const v = this.fixScalars(init); ds = AXES.map((a, k) => one(`${id.v}$${a}`, this.comp(v, k))); } else ds = [one(id.v, init)];
    return this.flush([this.node('VariableDeclaration', tok, { kind, declarations: ds })]);
  }
  flush(list) { const p = this.pre || []; this.pre = null; return [...p, ...list]; }
  array() {
    const tok = this.need('['); const elements = [];
    for (this.nl(); !this.is(']'); this.nl()) { elements.push(this.expr()); this.nl(); if (!this.eat(',')) break; }
    this.nl(); this.need(']');
    return this.node('ArrayExpression', tok, { elements });
  }
  block() {
    this.nl();
    const tok = this.need('{'); const body = [];
    this.vecs.push(new Set());
    for (this.nl(); !this.is('}'); this.nl()) { if (this.tok.t === 'eof') this.fail('This { is never closed', tok); body.push(...this.stmt()); }
    this.vecs.pop();
    this.need('}');
    return this.node('BlockStatement', tok, { body });
  }
  stmt() {
    const t = this.tok;
    if (this.is('var') || this.is('const')) return this.decl();
    if (this.eat('if')) return [this.ifStmt(t)];
    if (this.eat('while')) { const test = this.expr(); return [this.node('WhileStatement', t, { test, body: this.block() })]; }
    if (this.eat('repeat')) { // repeat N { }
      const n = this.expr(), i = `$r${++this.n}`;
      return [this.node('ForStatement', t, { init: this.let(i, this.lit(0, t), t), test: this.node('BinaryExpression', t, { operator: '<', left: this.id(i, t), right: n }), update: this.node('UpdateExpression', t, { operator: '++', prefix: false, argument: this.id(i, t) }), body: this.block() })];
    }
    if (this.eat('for')) return [this.forStmt(t)];
    if (this.eat('return')) { const argument = this.tok.t === 'nl' || this.is('}') ? null : this.expr(); this.end(); return [this.node('ReturnStatement', t, { argument })]; }
    if (this.eat('break')) { this.end(); return [this.node('BreakStatement', t, {})]; }
    if (this.eat('continue')) { this.end(); return [this.node('ContinueStatement', t, {})]; }
    if (this.eat('become')) { const s = this.ident('a state name'); this.end(); return [this.exprS(this.call('$become', [this.lit(s.v, s)], t), t)]; }
    if (this.eat('send')) { if (this.tok.t !== 'str') this.fail('Expected the message name in quotes: send "open"'); const s = this.toks[this.p++]; this.end(); return [this.exprS(this.call('$send', [this.lit(s.v, s)], t), t)]; }
    if (this.eat('after')) {
      const time = this.expr(); if (this.tok.v === 'seconds' || this.tok.v === 's') this.p++;
      const fn = `after${++this.n}`, v = `${fn}$t`;
      this.extra.push(this.let(v, this.lit(0, t), t), this.fnNode(fn, [], this.block(), t));
      this.timers.push({ fn, v });
      return [this.exprS(this.node('AssignmentExpression', t, { operator: '=', left: this.id(v, t), right: time }), t)];
    }
    if (this.is('fn') || this.is('on') || this.is('state') || this.is('prop') || this.is('every')) this.fail(`"${t.v}" can only be used at the top level of the script`);
    if (this.is('else')) this.fail('"else" without an "if" before it');
    return this.simple(t);
  }
  let(name, init, tok) { return this.node('VariableDeclaration', tok, { kind: 'let', declarations: [this.node('VariableDeclarator', tok, { id: this.id(name, tok), init })] }); }
  exprS(expression, tok) { return this.node('ExpressionStatement', tok, { expression }); }
  call(name, args, tok) { return this.node('CallExpression', tok, { callee: this.id(name, tok), arguments: args }); }
  ifStmt(t) {
    const test = this.expr(), consequent = this.block(); let alternate = null;
    const save = this.p; this.nl();
    if (this.is('else')) { const e = this.tok; this.p++; alternate = this.is('if') ? (this.p++, this.ifStmt(e)) : this.block(); } else this.p = save;
    return this.node('IfStatement', t, { test, consequent, alternate });
  }
  forStmt(t) {
    const id = this.ident('a variable name'); this.need('in', 'after the loop variable');
    const a = this.expr();
    if (this.is('..') || this.is('..=')) { // for i in 0..10 (excludes 10), 1..=10 (includes 10)
      const op = this.toks[this.p++].v === '..' ? '<' : '<='; const b = this.expr();
      return this.node('ForStatement', t, { init: this.let(id.v, a, id), test: this.node('BinaryExpression', t, { operator: op, left: this.id(id.v, id), right: b }), update: this.node('UpdateExpression', t, { operator: '++', prefix: false, argument: this.id(id.v, id) }), body: this.block() });
    }
    return this.node('ForOfStatement', t, { left: this.let(id.v, null, id), right: a, body: this.block() });
  }
  simple(t) {
    const left = this.expr(true);
    const o = this.tok;
    if (o.t === 'op' && /^[-+*/%]?=$/.test(o.v)) {
      this.p++;
      let right = this.expr(true); this.end();
      if (!['Identifier', 'MemberExpression'].includes(left.type) && !this.vec(left)) this.fail('Only variables and properties can be assigned', t);
      if (this.vec(left)) {
        const isV = this.vec(right);
        if (!isV && (o.v === '=' || o.v === '+=' || o.v === '-=')) this.fail('Expected a vector (x, y, z) on the right', o);
        right = this.fixScalars(right);
        // read every component before writing any, so self.pos = (self.z, 0, self.x) works
        const tmp = []; let parts = AXES.map((_, k) => isV ? this.comp(right, k) : clone(right));
        if (o.v === '=' && right.type !== 'Vec' || JSON.stringify(parts).includes('"MemberExpression"') && o.v === '=') parts = parts.map(p => { if (p.type === 'Literal') return p; const n = `$v${++this.n}`; tmp.push(this.let(n, p, t)); return this.id(n, t); });
        return this.flush([...tmp, ...AXES.map((_, k) => this.exprS(this.node('AssignmentExpression', t, { operator: o.v, left: this.comp(left, k), right: parts[k] }), t))]);
      }
      if (this.vec(right)) this.fail(`This is a single number, but the right side is a vector`, o);
      return this.flush([this.exprS(this.node('AssignmentExpression', t, { operator: o.v, left, right }), t)]);
    }
    this.end();
    if (left.type !== 'CallExpression') this.fail(left.type === 'BinaryExpression' && left.operator === '==' ? 'This compares two values: use a single = to assign' : 'This instruction does nothing: did you forget to call it or assign it?', t);
    return this.flush([this.exprS(left, t)]);
  }

  // ------------------------------------------------------------ vectors
  vec(n) {
    switch (n?.type) {
      case 'Vec': return true;
      case 'Identifier': return this.isVec(n.name);
      case 'MemberExpression': return !n.computed && !!VEC[n.property.name] && !(n.object.type === 'Identifier' && this.isVec(n.object.name));
      case 'BinaryExpression': return ['+', '-', '*', '/'].includes(n.operator) && (this.vec(n.left) || this.vec(n.right));
      case 'UnaryExpression': return n.operator === '-' && this.vec(n.argument);
      default: return false;
    }
  }
  comp(n, k) {
    const loc = { start: n.start, end: n.end, loc: n.loc };
    switch (n.type) {
      case 'Vec': return clone(n.parts[k]);
      case 'Identifier': return { ...n, name: `${n.name}$${AXES[k]}` };
      case 'MemberExpression': return { ...clone(n), property: { type: 'Identifier', name: VEC[n.property.name][k], ...loc } };
      case 'UnaryExpression': return { ...n, argument: this.comp(n.argument, k) };
      case 'BinaryExpression': {
        const a = this.vec(n.left), b = this.vec(n.right);
        if ((n.operator === '+' || n.operator === '-') && a !== b) throw new SyntaxErr('Cannot add a number to a vector: use (x, y, z)', { line: n.loc.start.line, col: n.loc.start.column, start: n.start, end: n.end });
        if (n.operator === '/' && b) throw new SyntaxErr('Cannot divide by a vector', { line: n.loc.start.line, col: n.loc.start.column, start: n.start, end: n.end });
        return { ...n, left: a ? this.comp(n.left, k) : clone(n.left), right: b ? this.comp(n.right, k) : clone(n.right) };
      }
    }
  }
  /** Scalars with calls inside vector maths must run once, not once per axis. */
  fixScalars(n) {
    if (!this.vec(n)) {
      if (!hasCall(n)) return n;
      const tok = { start: n.start, end: n.end, line: n.loc.start.line, col: n.loc.start.column }; const name = `$s${++this.n}`;
      (this.pre ||= []).push(this.let(name, n, tok)); return this.id(name, tok);
    }
    if (n.type === 'BinaryExpression') return { ...n, left: this.fixScalars(n.left), right: this.fixScalars(n.right) };
    if (n.type === 'UnaryExpression') return { ...n, argument: this.fixScalars(n.argument) };
    return n;
  }

  // ------------------------------------------------------------ expressions
  expr(allowVec = false) {
    const t = this.tok; const e = this.ternary();
    if (!allowVec && this.vec(e)) this.fail('A vector (x, y, z) cannot be used here: pick one component, e.g. .x', t);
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
    if (this.eat('!')) return this.node('UnaryExpression', t, { operator: '!', prefix: true, argument: this.unary() });
    return this.postfix();
  }
  unary8() { const t = this.tok; const b = this.unary(); return this.is('**') ? (this.p++, this.node('BinaryExpression', t, { operator: '**', left: b, right: this.unary() })) : b; }
  args() {
    const out = []; this.need('(');
    for (this.nl(); !this.is(')'); this.nl()) {
      const e = this.expr(true);
      // vectors are passed as three numbers: self.look_at($Player.pos)
      if (this.vec(e)) { const v = this.fixScalars(e); AXES.forEach((_, k) => out.push(this.comp(v, k))); } else out.push(e);
      this.nl(); if (!this.eat(',')) break;
    }
    this.nl(); this.need(')'); return out;
  }
  postfix() {
    const t = this.tok; let e = this.primary();
    for (;;) {
      if (this.is('.')) {
        this.p++; const id = this.toks[this.p++]; if (id.t !== 'id' && id.t !== 'kw') this.fail('Expected a name after "."', id);
        if (e.type === 'Identifier' && this.isVec(e.name)) { if (!AXES.includes(id.v)) this.fail('Vectors only have .x .y .z', id); e = this.id(`${e.name}$${id.v}`, t); continue; }
        if (e.type === 'MemberExpression' && this.vec(e) && AXES.includes(id.v)) { e = this.comp(e, AXES.indexOf(id.v)); continue; }
        e = this.node('MemberExpression', t, { object: e, computed: false, property: this.id(id.v, id) });
      } else if (this.is('[')) { this.p++; const property = this.expr(); this.need(']'); e = this.node('MemberExpression', t, { object: e, computed: true, property });
      } else if (this.is('(') && (e.type === 'Identifier' || e.type === 'MemberExpression')) e = this.node('CallExpression', t, { callee: e, arguments: this.args() });
      else return e;
    }
  }
  primary() {
    const t = this.toks[this.p++];
    switch (t.t) {
      case 'num': case 'str': case 'color': return this.lit(t.v, t);
      case 'ref': return this.call('$ref', [this.lit(t.v, t)], t);
      case 'id': return this.id(t.v, t);
      case 'tpl': {
        const quasis = [], expressions = [];
        t.v.forEach(p => {
          if (typeof p === 'string') quasis.push({ type: 'TemplateElement', value: { cooked: p } });
          else {
            const s = new Parser(p.src); s.vecs = this.vecs;
            s.toks.forEach(k => { k.col += p.col; k.line = p.line; k.start += p.start; k.end += p.start; });
            const e = s.expr(); s.nl(); if (s.tok.t !== 'eof') s.fail('Unexpected text inside { }'); expressions.push(e);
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

export function parseAteraScript(src) { return new Parser(src).program(); }
/** Tolerant scan used by the editor to list `prop` declarations even while the script has errors. */
export function scriptProps(src) { try { return parseAteraScript(src).props; } catch { return null; } }
