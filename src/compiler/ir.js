// Block IR: tiny constructors with constant folding, plus the serializer to Scratch 3 project JSON.
//
// Expression := number | string | boolean | { op, i: {INPUT: Expression}, f: {FIELD: value} }
// Statement  := { op, i, f, s: {SUBSTACK: Statement[], SUBSTACK2: Statement[]} }

export const isLit = e => typeof e !== 'object';
const num = e => typeof e === 'number' ? e : typeof e === 'boolean' ? +e : (Number(e) || 0);
const node = (op, i = {}, f = {}) => ({ op, i, f });

export const V = name => ({ op: 'var', name });
export const ARG = name => ({ op: 'arg', name });

const isAddC = e => e.op === 'operator_add' && typeof e.i.NUM2 === 'number';

export function add(a, b) {
  if (isLit(a) && isLit(b)) return num(a) + num(b);
  if (isLit(a)) [a, b] = [b, a];
  if (isLit(b)) {
    b = num(b);
    if (b === 0) return a;
    if (isAddC(a)) return add(a.i.NUM1, a.i.NUM2 + b);
    if (b < 0) return node('operator_subtract', { NUM1: a, NUM2: -b });
    if (a.op === 'operator_subtract' && isLit(a.i.NUM2)) return add(a.i.NUM1, b - num(a.i.NUM2));
  }
  return node('operator_add', { NUM1: a, NUM2: b });
}
export function sub(a, b) {
  if (isLit(a) && isLit(b)) return num(a) - num(b);
  if (isLit(b)) {
    b = num(b);
    if (b === 0) return a;
    if (isAddC(a)) return add(a.i.NUM1, a.i.NUM2 - b);
    if (a.op === 'operator_subtract' && isLit(a.i.NUM2)) return sub(a.i.NUM1, num(a.i.NUM2) + b);
    if (b < 0) return node('operator_add', { NUM1: a, NUM2: -b });
  }
  return node('operator_subtract', { NUM1: a, NUM2: b });
}
export function mul(a, b) {
  if (isLit(a) && isLit(b)) return num(a) * num(b);
  if (isLit(a)) [a, b] = [b, a];
  if (isLit(b)) {
    b = num(b);
    if (b === 1) return a;
    if (b === 0) return 0;
    if (a.op === 'operator_multiply' && isLit(a.i.NUM2)) return mul(a.i.NUM1, num(a.i.NUM2) * b);
  }
  return node('operator_multiply', { NUM1: a, NUM2: b });
}
export function div(a, b) {
  if (isLit(a) && isLit(b) && num(b) !== 0) return num(a) / num(b);
  if (isLit(b) && num(b) === 1) return a;
  return node('operator_divide', { NUM1: a, NUM2: b });
}
export function mod(a, b) {
  if (isLit(a) && isLit(b) && num(b) !== 0) { const r = num(a) % num(b); return r / num(b) < 0 ? r + num(b) : r; }
  return node('operator_mod', { NUM1: a, NUM2: b });
}
export const neg = a => isLit(a) ? -num(a) : a.op === 'operator_subtract' ? sub(a.i.NUM2, a.i.NUM1) : node('operator_subtract', { NUM1: 0, NUM2: a });

function cmp(a, b) { // mirrors Cast.compare in scratch-vm
  const n1 = Number(a), n2 = Number(b);
  const blank = v => v === null || (typeof v === 'string' && v.trim().length === 0);
  if (isNaN(n1) || isNaN(n2) || blank(a) || blank(b)) {
    const s1 = String(a).toLowerCase(), s2 = String(b).toLowerCase();
    return s1 < s2 ? -1 : s1 > s2 ? 1 : 0;
  }
  return n1 === n2 ? 0 : n1 - n2;
}
export const lt = (a, b) => isLit(a) && isLit(b) ? cmp(a, b) < 0 : node('operator_lt', { OPERAND1: a, OPERAND2: b });
export const gt = (a, b) => isLit(a) && isLit(b) ? cmp(a, b) > 0 : node('operator_gt', { OPERAND1: a, OPERAND2: b });
export const eq = (a, b) => isLit(a) && isLit(b) ? cmp(a, b) === 0 : node('operator_equals', { OPERAND1: a, OPERAND2: b });
export const litBool = e => typeof e === 'boolean' ? e : typeof e === 'string' ? !(e === '' || e === '0' || e.toLowerCase() === 'false') : Boolean(e);
export const not = a => isLit(a) ? !litBool(a) : a.op === 'operator_not' ? a.i.OPERAND : node('operator_not', { OPERAND: a });
export const and = (a, b) => isLit(a) ? (litBool(a) ? b : false) : isLit(b) ? (litBool(b) ? a : false) : node('operator_and', { OPERAND1: a, OPERAND2: b });
export const or = (a, b) => isLit(a) ? (litBool(a) ? true : b) : isLit(b) ? (litBool(b) ? true : a) : node('operator_or', { OPERAND1: a, OPERAND2: b });
export const join = (a, b) => isLit(a) && isLit(b) ? String(a) + String(b) : a === '' ? b : b === '' ? a : node('operator_join', { STRING1: a, STRING2: b });
export const letter = (s, i) => node('operator_letter_of', { LETTER: i, STRING: s });
export const strlen = s => isLit(s) ? String(s).length : node('operator_length', { STRING: s });
export const contains = (s, t) => node('operator_contains', { STRING1: s, STRING2: t });
export const round = a => isLit(a) ? Math.round(num(a)) : node('operator_round', { NUM: a });
const DEG = Math.PI / 180;
const FOLD = {
  abs: Math.abs, floor: Math.floor, ceiling: Math.ceil, sqrt: Math.sqrt,
  sin: x => +Math.sin(x * DEG).toFixed(10), cos: x => +Math.cos(x * DEG).toFixed(10),
  asin: x => Math.asin(x) / DEG, acos: x => Math.acos(x) / DEG, atan: x => Math.atan(x) / DEG,
  ln: Math.log, log: x => Math.log(x) / Math.LN10, 'e ^': Math.exp, '10 ^': x => 10 ** x
};
export const mathop = (fn, a) => isLit(a) && FOLD[fn] && isFinite(FOLD[fn](num(a))) ? FOLD[fn](num(a)) : node('operator_mathop', { NUM: a }, { OPERATOR: fn });
export const random = (a, b) => node('operator_random', { FROM: a, TO: b });
export const item = (list, i) => node('data_itemoflist', { INDEX: i }, { LIST: list });
export const listLen = list => node('data_lengthoflist', {}, { LIST: list });
export const listIndex = (list, v) => node('data_itemnumoflist', { ITEM: v }, { LIST: list });
export const listHas = (list, v) => node('data_listcontainsitem', { ITEM: v }, { LIST: list });
export const reporter = (op, i, f) => node(op, i, f);

export const set = (name, v) => ({ op: 'data_setvariableto', i: { VALUE: v }, f: { VARIABLE: name } });
export const change = (name, v) => ({ op: 'data_changevariableby', i: { VALUE: v }, f: { VARIABLE: name } });
export const setItem = (list, i, v) => ({ op: 'data_replaceitemoflist', i: { INDEX: i, ITEM: v }, f: { LIST: list } });
export const push = (list, v) => ({ op: 'data_addtolist', i: { ITEM: v }, f: { LIST: list } });
export const delItem = (list, i) => ({ op: 'data_deleteoflist', i: { INDEX: i }, f: { LIST: list } });
export const insItem = (list, i, v) => ({ op: 'data_insertatlist', i: { INDEX: i, ITEM: v }, f: { LIST: list } });
export const clearList = list => ({ op: 'data_deletealloflist', i: {}, f: { LIST: list } });
export const stack = (op, i = {}, f = {}, s) => ({ op, i, f, s });
export const ifElse = (c, a, b) => b && b.length
  ? a.length ? { op: 'control_if_else', i: { CONDITION: c }, f: {}, s: { SUBSTACK: a, SUBSTACK2: b } }
    : { op: 'control_if', i: { CONDITION: not(c) }, f: {}, s: { SUBSTACK: b } }
  : { op: 'control_if', i: { CONDITION: c }, f: {}, s: { SUBSTACK: a } };
export const until = (c, body) => ({ op: 'control_repeat_until', i: { CONDITION: c }, f: {}, s: { SUBSTACK: body } });
export const repeat = (n, body) => ({ op: 'control_repeat', i: { TIMES: n }, f: {}, s: { SUBSTACK: body } });
export const forEach = (name, n, body) => ({ op: 'control_for_each', i: { VALUE: n }, f: { VARIABLE: name }, s: { SUBSTACK: body } });
export const forever = body => ({ op: 'control_forever', i: {}, f: {}, s: { SUBSTACK: body } });
export const call = (proc, args) => ({ op: 'call', proc, args });
export const stopThis = () => ({ op: 'control_stop', i: {}, f: { STOP_OPTION: 'this script' }, mut: { tagName: 'mutation', children: [], hasnext: 'false' } });

// ---------------------------------------------------------------- serializer

const BOOL_INPUTS = new Set(['CONDITION', 'OPERAND']);
const BOOL_OPS = new Set(['operator_and', 'operator_or', 'operator_not']);
const STR_INPUTS = new Set(['VALUE', 'ITEM', 'STRING', 'STRING1', 'STRING2', 'OPERAND1', 'OPERAND2', 'MESSAGE', 'TO', 'QUESTION']);
const MENUS = {
  KEY_OPTION: ['sensing_keyoptions', 'KEY_OPTION'],
  SOUND_MENU: ['sound_sounds_menu', 'SOUND_MENU'],
  COSTUME: ['looks_costume', 'COSTUME'],
  BACKDROP: ['looks_backdrops', 'BACKDROP'],
  CLONE_OPTION: ['control_create_clone_of_menu', 'CLONE_OPTION'],
  COLOR_PARAM: ['pen_menu_colorParam', 'colorParam']
};
const fmt = v => {
  if (typeof v === 'number') {
    if (!isFinite(v)) return String(v);
    const r = Number(v.toPrecision(12));
    return String(Object.is(r, -0) ? 0 : r);
  }
  return String(v);
};

export class BlockWriter {
  constructor(varId, listId, { prefix = 'a', label = v => v } = {}) { this.blocks = {}; this.n = 0; this.varId = varId; this.listId = listId; this.y = 0; this.prefix = prefix; this.label = label; this.marks = {}; }
  id() { return this.prefix + (this.n++).toString(36); }

  field(k, v) {
    if (k === 'VARIABLE') return [this.label(v), this.varId(v)];
    if (k === 'LIST') return [v, this.listId(v)];
    return [v, null];
  }
  input(k, e, parent, op) {
    if (k === 'BROADCAST_INPUT') return [1, [11, e, 'm ' + e]];
    const bool = BOOL_INPUTS.has(k) || BOOL_OPS.has(op);
    if (isLit(e)) {
      if (bool) { // constant condition: needs an actual boolean block
        const v = litBool(e);
        return [2, this.expr({ op: 'operator_equals', i: { OPERAND1: 1, OPERAND2: v ? 1 : 0 }, f: {} }, parent)];
      }
      if (MENUS[k]) return [1, this.menu(k, e, parent)];
      if (k === 'COLOR') return [1, [9, String(e)]];
      const v = typeof e === 'boolean' ? String(e) : fmt(e);
      return [1, [STR_INPUTS.has(k) || (v !== '' && isNaN(v)) ? 10 : 4, v]];
    }
    const prim = e.op === 'var' ? [12, this.label(e.name), this.varId(e.name)] : this.expr(e, parent);
    if (bool) return [2, prim];
    if (MENUS[k]) return [3, prim, this.menu(k, '', parent)];
    return [3, prim, k === 'COLOR' ? [9, '#000000'] : STR_INPUTS.has(k) ? [10, ''] : [4, '']];
  }
  menu(k, v, parent) {
    const id = this.id(), [op, field] = MENUS[k];
    this.blocks[id] = { opcode: op, next: null, parent, inputs: {}, fields: { [field]: [String(v), null] }, shadow: true, topLevel: false };
    return id;
  }
  expr(e, parent) {
    const id = this.id();
    const b = this.blocks[id] = { opcode: e.op, next: null, parent, inputs: {}, fields: {}, shadow: false, topLevel: false };
    if (e.op === 'arg') { b.opcode = 'argument_reporter_string_number'; b.fields.VALUE = [e.name, null]; return id; }
    if (e.op === 'var') { // only reachable for a bare variable used as a statement-level reporter
      b.opcode = 'data_variable'; b.fields.VARIABLE = this.field('VARIABLE', e.name); return id;
    }
    for (const k in e.i) b.inputs[k] = this.input(k, e.i[k], id, e.op);
    for (const k in e.f) b.fields[k] = this.field(k, e.f[k]);
    return id;
  }
  seq(list, parent) {
    let first = null, prev = null, mark = null;
    for (const s of list) {
      if (s.op === 'phase') { mark = s; continue; } // not a block: it only says what the next one is, for who measures the game
      const id = this.id(); if (mark) { this.marks[id] = mark.v ? [mark.name, this.label(mark.v)] : [mark.name]; mark = null; }
      const b = this.blocks[id] = { opcode: s.op, next: null, parent: prev || parent, inputs: {}, fields: {}, shadow: false, topLevel: false };
      if (s.op === 'call') {
        b.opcode = 'procedures_call';
        b.mutation = { tagName: 'mutation', children: [], proccode: s.proc.code, argumentids: JSON.stringify(s.proc.ids), warp: 'true' };
        s.args.forEach((a, k) => { b.inputs[s.proc.ids[k]] = this.input('VALUE', a, id, 'call'); });
      } else {
        for (const k in s.i) b.inputs[k] = this.input(k, s.i[k], id, s.op);
        for (const k in s.f) b.fields[k] = this.field(k, s.f[k]);
        if (s.mut) b.mutation = s.mut;
        for (const k in s.s || {}) if (s.s[k].some(q => q.op !== 'phase')) b.inputs[k] = [2, this.seq(s.s[k], id)];
      }
      if (prev) this.blocks[prev].next = id; else first = id;
      prev = id;
    }
    return first;
  }
  top(b, x) { b.topLevel = true; b.x = x; b.y = this.y; this.y += 600; }
  hat(op, fields, body) {
    const id = this.id();
    const b = this.blocks[id] = { opcode: op, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true };
    for (const k in fields) b.fields[k] = fields[k];
    this.top(b, 0);
    b.next = this.seq(body, id);
  }
  define(proc, body) {
    const id = this.id(), pid = this.id();
    const b = this.blocks[id] = { opcode: 'procedures_definition', next: null, parent: null, inputs: { custom_block: [1, pid] }, fields: {}, shadow: false, topLevel: true };
    this.top(b, 900);
    const p = this.blocks[pid] = {
      opcode: 'procedures_prototype', next: null, parent: id, inputs: {}, fields: {}, shadow: true, topLevel: false,
      mutation: { tagName: 'mutation', children: [], proccode: proc.code, argumentids: JSON.stringify(proc.ids), argumentnames: JSON.stringify(proc.params), argumentdefaults: JSON.stringify(proc.params.map(() => '')), warp: 'true' }
    };
    proc.params.forEach((n, k) => {
      const a = this.id();
      this.blocks[a] = { opcode: 'argument_reporter_string_number', next: null, parent: pid, inputs: {}, fields: { VALUE: [n, null] }, shadow: true, topLevel: false };
      p.inputs[proc.ids[k]] = [1, a];
    });
    b.next = this.seq(body, id);
  }
}
