// Types: what a variable, a parameter or a property holds, and the mistakes that can be told before the game runs.
// Only what is certain is a mistake. Where the type is not known (null) nothing is said, and `any` turns the check off.
import { parseAteraScript } from './aterascript.js';
import { SIGNATURES, PROPERTIES, paramsOf } from './docs.js';

const NAMES = { number: 'number', num: 'number', int: 'number', integer: 'number', float: 'number', text: 'text', string: 'text', str: 'text', bool: 'bool', boolean: 'bool', color: 'color', colour: 'color', vector: 'vector', vec: 'vector', vec3: 'vector', object: 'object', list: 'list', array: 'list' };
export const TYPE_NAMES = ['number', 'text', 'bool', 'color', 'vector', 'object', 'list', 'any'];
/** A type as it is written, in the code or in a comment; null if it can be anything. */
export const typeNamed = s => { const t = String(s || '').trim().replace(/^\{|\}$/g, '').toLowerCase(); return /\[\]$|^array<|^list</.test(t) ? 'list' : Object.hasOwn(NAMES, t) ? NAMES[t] : null; };
const SAY = { number: 'a number', text: 'a text', bool: 'true or false', color: 'a color', vector: 'a vector', object: 'an object', list: 'a list' };

/** The JSDoc comments right before what they are about: Map of name to { text, params: [{ name, type, text }], returns, type, example }. */
export function docsOf(src) {
  const out = new Map();
  for (const m of String(src).matchAll(/\/\*\*((?:(?!\*\/)[^])*)\*\/\s*(?:fn|var|const|prop|state)\s+(\w+)/g)) {
    const d = { text: '', params: [], returns: null, type: null, example: '' }; let into = d, key = 'text';
    for (const row of m[1].split('\n').map(l => l.replace(/^\s*\*? ?/, '').trimEnd())) {
      const t = /^\s*@(\w+)\s*(?:\{([^}]*)\})?\s*(.*)$/.exec(row); if (!t) { if (row.trim() || key === 'example') into[key] += (into[key] ? '\n' : '') + (key === 'example' ? row : row.trim()); continue; }
      const [, tag, type, rest] = t;
      if (/^(param|arg|argument)$/.test(tag)) { const p = /^\[?(\w+)(?:\s*=\s*([^\]]*))?\]?\s*(?:-\s*)?(.*)$/.exec(rest); if (p) { d.params.push(into = { name: p[1], type: type || '', text: p[3] }); key = 'text'; } }
      else if (/^returns?$/.test(tag)) { d.returns = into = { type: type || '', text: rest.replace(/^-\s*/, '') }; key = 'text'; } else if (tag === 'type') { d.type = type || rest; into = {}; key = 'text'; into.text = ''; } else if (tag === 'example') { into = d; key = 'example'; d.example = rest; } else { into = { text: '' }; key = 'text'; }
    }
    d.text = d.text.trim(); d.example = d.example.trim(); out.set(m[2], d);
  }
  return out;
}

const at = n => ({ line: n.loc?.start.line || 1, column: n.loc?.start.column || 0, start: n.start, end: n.end });
/** Can a value of this type go there? `from`, `to`: { ty, zero, hex }. zero: 0 also stands for "no object". */
function fits(from, to) {
  const a = from.ty, b = to.ty; if (!a || !b || a === b) return true;
  if (b === 'number') return a === 'bool' || (a === 'object' && !!to.zero); if (b === 'bool') return a === 'number'; if (b === 'object') return !!from.zero; if (b === 'color') return a === 'number' || !!from.hex; if (b === 'text') return a === 'color'; return false;
}
const UNKNOWN = { ty: null };

/** One script: the types of its variables and functions, and a function that looks for mistakes. */
class Script {
  constructor(name, src, all) {
    this.name = name; this.all = all; this.ast = parseAteraScript(src); this.docs = docsOf(src); this.top = new Map(); this.fns = new Map(); this.busy = new Set(); this.problems = []; this.said = new Set();
    for (const f of this.ast.raw) if (f.name) this.fns.set(f.name, f);
    for (const d of this.ast.body) if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (!v.bare && !/[$]/.test(v.id.name)) this.top.set(v.id.name, { node: v });
  }
  /** A variable, from how it is declared. */
  variable(v, scope) { const name = v.id.name, doc = this.docs.get(name)?.type, i = v.init ? this.of(v.init, scope) : UNKNOWN; if (v.ty) return { ty: typeNamed(v.ty), line: at(v.id).line, said: true }; if (doc && !scope) return { ty: typeNamed(doc), line: at(v.id).line, said: true }; return { ty: i.ty, zero: i.zero, line: at(v.id).line }; }
  global(name) { const t = this.top.get(name); if (!t) return null; if (!t.is) { if (t.busy) return UNKNOWN; t.busy = true; t.is = this.variable(t.node, null); } return t.is; }
  look(name, scope) { for (let s = scope; s; s = s.up) if (s.map.has(name)) return s.map.get(name); return this.global(name); }
  params(f) {
    return f.is ||= f.params.map((p, i) => { const id = p.type === 'AssignmentPattern' ? p.left : p, base = id.name.split('$')[0], doc = this.docs.get(f.name)?.params.find(q => q.name === base); if (id.name.includes('$')) return { ty: 'number', name: base, part: true };
      const said = id.ty || (doc?.type && f.name ? doc.type : ''); if (said) { const ty = typeNamed(said); return { ty: ty === 'vector' ? null : ty, name: base, said: true }; } const d = p.right ? this.of(p.right, null) : UNKNOWN; return { ty: d.ty, zero: d.zero, name: base }; });
  }
  returns(f) {
    if (f.gives) return f.gives; if (this.busy.has(f)) return UNKNOWN; const said = f.ty || (f.name && this.docs.get(f.name)?.returns?.type); if (said) return f.gives = { ty: typeNamed(said), said: true };
    this.busy.add(f); const found = []; this.walk(f, null, (n, s) => { if (n.type === 'ReturnStatement' && n.argument) found.push(this.of(n.argument, s)); }); this.busy.delete(f); return f.gives = found.length && found.every(q => q.ty === found[0].ty) ? { ty: found[0].ty } : UNKNOWN;
  }
  member(n, scope) {
    const o = n.object, k = n.property.name; if (n.computed) return UNKNOWN; if (k === 'length') return { ty: 'number' };
    if (o.type === 'Identifier' && !this.look(o.name, scope)) { if (o.name === 'game') return this.all.game.get(k) || UNKNOWN; if (o.name === 'self' && this.top.has(k)) return this.global(k); if (['camera', 'mouse', 'sky', 'cloud'].includes(o.name)) { const p = PROPERTIES[o.name + '.' + k]; return p ? { ty: p[0] } : UNKNOWN; } }
    const on = o.type === 'Identifier' && ['self', 'other'].includes(o.name) || this.of(o, scope).ty === 'object'; if (this.all.members.has(k)) return on ? this.all.members.get(k) : UNKNOWN; const p = on && PROPERTIES[k]; return p && p[0] !== 'vector' ? { ty: typeNamed(p[0]) } : UNKNOWN;
  }
  of(n, scope) {
    switch (n?.type) {
      case 'Literal': return n.ty ? { ty: n.ty } : typeof n.value === 'number' ? { ty: 'number', zero: n.value === 0 } : typeof n.value === 'boolean' ? { ty: 'bool', zero: !n.value } : { ty: 'text', hex: /^#[0-9a-f]{6}$/i.test(n.value) };
      case 'TemplateLiteral': return { ty: 'text' }; case 'ArrayExpression': return { ty: 'list' }; case 'Vec': case 'VCall': return { ty: 'vector' }; case 'LogicalExpression': return { ty: 'bool' }; case 'UpdateExpression': return { ty: 'number' };
      case 'Identifier': return n.name === 'self' || n.name === 'other' ? { ty: 'object' } : this.look(n.name, scope) || (n.name.includes('$') ? { ty: 'number' } : PROPERTIES[n.name] ? { ty: typeNamed(PROPERTIES[n.name][0]) } : UNKNOWN);
      case 'MemberExpression': return this.member(n, scope); case 'SequenceExpression': return this.of(n.expressions.at(-1), scope); case 'Once': return this.of(n.expr, scope);
      case 'UnaryExpression': return { ty: n.operator === '!' ? 'bool' : 'number' };
      case 'BinaryExpression': { if (/^[<>=!]/.test(n.operator)) return { ty: 'bool' }; if (n.operator !== '+') return { ty: 'number' }; const a = this.of(n.left, scope).ty, b = this.of(n.right, scope).ty; return a === 'text' || b === 'text' ? { ty: 'text' } : a && b ? { ty: 'number' } : UNKNOWN; }
      case 'ConditionalExpression': { const a = this.of(n.consequent, scope), b = this.of(n.alternate, scope); return a.ty === b.ty ? { ty: a.ty } : UNKNOWN; }
      case 'CallExpression': { const f = n.callee.name; if (f === '$ref') return { ty: 'object' }; if (f && this.fns.has(f)) return this.returns(this.fns.get(f)); const s = this.signature(n, scope); return s ? { ty: typeNamed(s.gives) } : UNKNOWN; }
    }
    return UNKNOWN;
  }
  /** What the engine says of a function. A method of a list, or of something not known, is not one of its. */
  signature(n, scope) {
    const c = n.callee; let k = c.name; if (c.type === 'MemberExpression') { if (c.computed) return null; k = c.property.name; if (c.object.name === 'camera') k = 'camera.' + k; else if (k === 'play') k = 'self.play'; else if (this.of(c.object, scope).ty !== 'object') return null; }
    return Object.hasOwn(SIGNATURES, k) ? { name: k, ...paramsOf(k) } : null;
  }
  say(n, message) { const k = n.start + message; if (!this.said.has(k)) { this.said.add(k); this.problems.push({ unit: this.name, message, ...at(n) }); } }
  /** Goes through a function; f(node, scope) for each node, after the variables before it are known. */
  walk(fn, _, f) {
    const map = new Map(), P = this.params(fn); fn.params.forEach((p, i) => map.set((p.left || p).name, P[i]));
    const go = (n, s) => {
      if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { for (const x of n) go(x, s); return; } if (!n.type) return; f(n, s);
      if (n.type === 'BlockStatement') s = { map: new Map(), up: s }; else if (n.type === 'ForStatement' || n.type === 'ForOfStatement') s = { map: new Map(), up: s };
      if (n.type === 'VariableDeclaration') { for (const d of n.declarations) { go(d.init, s); s.map.set(d.id.name, d.bare ? { ty: d.id.name.includes('$') ? 'number' : null } : this.variable(d, s)); } return; }
      if (n.type === 'ForOfStatement') { go(n.right, s); const d = n.left.declarations[0].id.name; s.map.set(d, n.right.callee?.name === 'all' ? { ty: 'object' } : UNKNOWN); return go(n.body, s); }
      for (const [k, v] of Object.entries(n)) if (k !== 'loc' && v && typeof v === 'object') go(v, s);
    }; go(fn.body, { map, up: null });
  }
  declared(v, scope) { if (!v.init) return; const is = this.variable(v, scope), i = this.of(v.init, scope); if (is.said && !fits(i, is)) this.say(v.init, `"${v.id.name}" is declared as ${SAY[is.ty]}, but this is ${SAY[i.ty]}`); }
  check() {
    for (const [, t] of this.top) this.declared(t.node, null);
    for (const f of this.ast.raw) this.walk(f, null, (n, s) => {
      if (n.type === 'VariableDeclaration') for (const d of n.declarations) { if (!d.bare) this.declared(d, s); }
      else if (n.type === 'ReturnStatement' && n.argument && f.name) { const g = this.returns(f), v = this.of(n.argument, s); if (g.said && !fits(v, g)) this.say(n.argument, `${f.name}() gives ${SAY[g.ty]}, but this is ${SAY[v.ty]}`); }
      else if (n.type === 'AssignmentExpression') this.assign(n, s);
      else if (n.type === 'UpdateExpression') this.number(n.argument, s, n.operator);
      else if (n.type === 'UnaryExpression' && n.operator === '-') this.number(n.argument, s, '-');
      else if (n.type === 'BinaryExpression' && ['-', '*', '/', '%', '**'].includes(n.operator)) { this.number(n.left, s, n.operator); this.number(n.right, s, n.operator); }
      else if (n.type === 'BinaryExpression' && /^[<>]/.test(n.operator)) { const a = this.of(n.left, s).ty, b = this.of(n.right, s).ty; if ((a === 'text' && b === 'number') || (a === 'number' && b === 'text')) this.say(n, `"${n.operator}" compares a number with a text`); }
      else if (n.type === 'CallExpression') this.call(n, s);
    });
    return this.problems;
  }
  number(n, s, op) { const t = this.of(n, s); if (['text', 'object', 'list'].includes(t.ty)) this.say(n, `"${op}" needs a number, but this is ${SAY[t.ty]}`); }
  assign(n, s) {
    const l = n.left, to = this.of(l, s), from = this.of(n.right, s), what = l.type === 'Identifier' ? l.name : (l.object.name ? l.object.name + '.' : '') + (l.property?.name || ''); if (what.includes('$')) return this.of(n.right, s).ty === 'text' && this.say(n.right, 'A vector is made of numbers, but this is a text');
    if (n.operator !== '=') { if (n.operator === '+=' && to.ty === 'text') return; if (n.operator !== '+=') this.number(l, s, n.operator); if (n.operator !== '+=' || to.ty !== 'number') return n.operator === '+=' ? undefined : this.number(n.right, s, n.operator); }
    if (l.computed || fits(from, to)) return; const where = to.unit && to.unit !== this.name ? ` (${to.unit}, line ${to.line})` : to.line ? ` (line ${to.line})` : '';
    this.say(n.right, `"${what}" is ${SAY[to.ty]}${where}, so it cannot become ${SAY[from.ty]}` + (to.ty === 'text' && from.ty === 'number' ? ': write "{value}" to make a text of it' : ''));
  }
  call(n, s) {
    const f = n.callee.name; let P, name = f;
    if (f && this.fns.has(f)) P = this.params(this.fns.get(f)); else { const g = this.signature(n, s); if (!g) return; name = g.name; P = g.params.flatMap(p => p.type === 'vector' ? [1, 2, 3].map(() => ({ ty: 'number', name: p.name, part: true })) : [{ ty: typeNamed(p.type), name: p.name, rest: p.rest, loose: true, open: p.type.includes('|') }]); }
    for (let i = 0, k = 0; i < n.arguments.length; i++) {
      const p = P[k]; if (!p || p.open) return; if (!p.rest) k++; const a = this.of(n.arguments[i], s); if (p.loose && p.ty === 'text' && ['number', 'bool'].includes(a.ty)) continue; if (p.part && a.ty === 'object') return this.say(n.arguments[i], `${name}() needs a position here, but this is an object: add .pos`);
      if (!fits(a, p)) this.say(n.arguments[i], `${name}(): "${p.name}" is ${SAY[p.ty]}, but this is ${SAY[a.ty]}`);
    }
  }
}
/** All the scripts of a project, since they read each other's variables. Scripts that cannot be read are left out. */
export function typesOf(sources) {
  const all = { members: new Map(), game: new Map() }, list = [];
  for (const [name, src] of Object.entries(sources || {})) try { list.push(new Script(name, String(src), all)); } catch (e) { if (!e.line) throw e; }
  // a variable that two scripts have with different types can be either
  for (const s of list) for (const k of s.top.keys()) { const t = s.global(k), was = all.members.get(k); all.members.set(k, was && was.ty !== t.ty ? UNKNOWN : was ? { ...was, zero: was.zero || t.zero } : { ...t, unit: s.name }); }
  for (const s of list) for (const f of s.ast.raw) s.walk(f, null, (n, sc) => { if (n.type === 'AssignmentExpression' && n.operator === '=' && n.left.type === 'MemberExpression' && !n.left.computed && n.left.object.name === 'game' && !s.look('game', sc) && !all.game.has(n.left.property.name)) { const t = s.of(n.right, sc); if (t.ty) all.game.set(n.left.property.name, { ty: t.ty, zero: t.zero, unit: s.name, line: at(n).line }); } });
  return list;
}
/** [{ unit, message, line, column, start, end }] */
export const checkTypes = sources => typesOf(sources).flatMap(s => s.check());
