// Names in the scripts: where one is declared, where it is used, and which function is being called at the cursor.
// It reads words and brackets, not the finished program, so it also works while a script has mistakes.
import { PROPERTIES, docOf } from './docs.js';
import { KEYWORDS, WORDS } from './aterascript.js';

const NOTHING = new Set(['camera', 'mouse', 'sky']), SHARED = new Set(['game', 'cloud']);
/** The words and the brackets: { v, from, to, id, text }. Also the words inside "text with {values}"; `text` is true for those. */
export function wordsOf(src) {
  const out = [], read = (s, base, text) => {
    for (const m of s.matchAll(/\/\/[^\n]*|\/\*[^]*?(?:\*\/|$)|\$"[^"\n]*"?|\$\w+|"(?:\\.|\{[^{}\n]*\}|[^"\\\n])*"?|'(?:[^'\\\n]|\\.)*'?|#[0-9a-fA-F]+\b|\d[\w]*(?:\.(?!\.)\w+)?|[A-Za-z_]\w*|\.\.|[^\s]/g)) {
      const v = m[0], from = base + m.index;
      if (v[0] === '/' && /^\/[/*]/.test(v)) continue;
      if (v[0] === '"' && !text) { out.push({ v, from, to: from + v.length, str: true }); for (const q of v.matchAll(/\\.|\{([^{}]*)\}/g)) if (q[1]) { out.push({ v: '(', from: from + q.index, to: from + q.index + 1, text: true }); read(q[1], from + q.index + 1, true); out.push({ v: ')', from: from + q.index + q[0].length - 1, to: from + q.index + q[0].length, text: true }); } continue; }
      out.push({ v, from, to: from + v.length, id: /^[A-Za-z_]/.test(v), ref: v[0] === '$', ...(text && { text }) });
    }
  };
  read(src, 0, false); return out;
}
/** A script with its blocks: every word knows the block it is in, and every block what it declares. */
function read(src) {
  const T = wordsOf(src), root = { up: null, names: new Map() }; let b = root, next = [];
  const declare = (block, t, kind) => { if (t?.id && !block.names.has(t.v)) block.names.set(t.v, { kind, from: t.from, to: t.to }); };
  for (let i = 0; i < T.length; i++) {
    const t = T[i], p = T[i - 1], q = T[i + 1]; t.i = i; t.block = b; if (t.str) continue;
    if (t.v === '{') { b = { up: b, names: new Map() }; for (const n of next) { declare(b, n, 'value'); n.block = b; } next = []; continue; }
    if (t.v === '}') { b = b.up || b; continue; } if (!t.id || p?.v === '.') continue;
    if (t.v === 'var' || t.v === 'const') declare(b, q, t.v); else if (t.v === 'prop' || t.v === 'fn' || t.v === 'state') declare(b === root ? b : root, q, t.v);
    if (t.v === 'for') for (let k = i + 1; T[k] && T[k].v !== 'in' && T[k].v !== '{'; k++) if (T[k].id) next.push(T[k]);
    if (t.v === 'fn' || (t.v === 'on' && q?.v === 'message')) { let k = i + 1; while (T[k] && T[k].v !== '(' && T[k].v !== '{') k++; if (T[k]?.v === '(') for (let deep = 1, first = true, j = k + 1; T[j] && deep; j++) { const w = T[j]; if (w.v === '(') deep++; else if (w.v === ')') deep--; else if (w.v === ',' && deep === 1) first = true; else { if (first && w.id) next.push(w); first = false; } } }
  }
  return { T, root };
}
/** Everything the project calls by name. `on(name)`: the scripts of the object with that name, if it is known. */
export class Names {
  constructor(sources, on = () => null) { this.sources = sources; this.on = on; this.files = new Map(Object.keys(sources).map(k => [k, read(String(sources[k]))])); }
  /** What a word stands for: { kind, name, unit, block, sure, at } or null for the words of the engine. `at`: where it is declared. */
  meaning(unit, t) {
    const { T, root } = this.files.get(unit); if (!t?.id) return null; const p = T[t.i - 1], o = T[t.i - 2], name = t.v;
    if (p?.v === '.') {
      if (o && SHARED.has(o.v) && T[t.i - 3]?.v !== '.') return { kind: o.v, name, sure: true }; if (o && NOTHING.has(o.v)) return null;
      if (o?.v === 'self') return root.names.has(name) && !['fn', 'state'].includes(root.names.get(name).kind) ? { kind: 'script', unit, name, sure: true, at: root.names.get(name) } : null;
      if (Object.hasOwn(PROPERTIES, name)) return null; let l = [...this.files].filter(([, f]) => /^(var|prop|const)$/.test(f.root.names.get(name)?.kind)).map(([k]) => k);
      const known = o?.ref && this.on(o.v.slice(1).replace(/^"|"$/g, '')); if (known) l = l.filter(k => known.includes(k));
      return l.length ? { kind: 'script', unit: l[0], name, units: l, sure: l.length === 1, at: this.files.get(l[0]).root.names.get(name) } : null;
    }
    if (KEYWORDS.includes(name) || WORDS.includes(name)) return null;
    for (let b = t.block; b; b = b.up) if (b.names.has(name)) return b === root ? { kind: 'script', unit, name, sure: true, at: b.names.get(name) } : { kind: 'local', unit, name, block: b, sure: true, at: b.names.get(name) };
    return null;
  }
  word(unit, pos) { return this.files.get(unit)?.T.find(t => t.id && t.from <= pos && t.to >= pos); }
  /** What is at this place of a script, or null. */
  find(unit, pos) { const m = this.meaning(unit, this.word(unit, pos)); return m && { ...m, unit: m.unit || unit }; }
  /** Every place where it is: [{ unit, from, to, sure }]. Not sure: the object is not known, and other scripts have the same name. */
  uses(m) {
    const out = [];
    for (const [unit, { T }] of this.files) for (const t of T) {
      if (!t.id || t.v !== m.name) continue; const q = this.meaning(unit, t); if (!q || q.kind !== m.kind) continue;
      if (m.kind === 'local' ? q.block === m.block : SHARED.has(m.kind) || (q.units || [q.unit]).includes(m.unit)) out.push({ unit, from: t.from, to: t.to, sure: q.sure });
    }
    return out;
  }
  /** Why it cannot be called like that, or ''. */
  refuse(m, to) {
    if (!/^[A-Za-z_]\w*$/.test(to)) return 'A name has letters, digits and _, and does not begin with a digit'; if (to === m.name) return 'That is the name it already has';
    if (SHARED.has(m.kind)) return [...this.files].some(([u, f]) => f.T.some(t => t.v === to && this.meaning(u, t)?.kind === m.kind)) ? `${m.kind}.${to} is already used` : '';
    if (KEYWORDS.includes(to) || WORDS.includes(to) || Object.hasOwn(PROPERTIES, to) || docOf(to)) return `"${to}" is a word of the engine`;
    for (const [u, f] of this.files) if (u === m.unit && f.T.some(t => t.id && t.v === to && !SHARED.has(f.T[t.i - 2]?.v))) return `"${to}" is already used in ${u}`; return '';
  }
}
/** Where the text is, in all the scripts: [{ unit, from, to, line, row }]. */
export function searchText(sources, text, most = 300) {
  const out = [], t = text.toLowerCase(); if (!t.trim()) return out;
  for (const [unit, src] of Object.entries(sources)) for (let low = src.toLowerCase(), i = low.indexOf(t); i >= 0 && out.length < most; i = low.indexOf(t, i + t.length)) out.push({ unit, from: i, to: i + t.length }); return out.map(u => ({ ...u, ...rowOf(sources[u.unit], u.from) }));
}
export function rowOf(src, at) { const l = src.lastIndexOf('\n', at - 1) + 1, e = src.indexOf('\n', at); return { line: src.slice(0, at).split('\n').length, row: src.slice(l, e < 0 ? undefined : e).trim() }; }
/** The call that the cursor is in: { from: where its name begins, name, index: which argument }, or null. */
export function callAt(src, pos) {
  const stack = []; let p, o;
  for (const t of wordsOf(src)) {
    if (t.from >= pos) break;
    if (t.v === '(') stack.push({ name: p?.id && !KEYWORDS.includes(p.v) && o?.v !== 'fn' ? p.v : null, from: p?.from, index: 0 }); else if (t.v === '[') stack.push({ list: true }); else if (t.v === '{') stack.push({ block: true });
    else if (t.v === ')' || t.v === ']' || t.v === '}') stack.pop(); else if (t.v === ',' && stack.length) stack.at(-1).index++; o = p; p = t;
  }
  for (let i = stack.length; i--;) { if (stack[i].block) return null; if (stack[i].name) return { name: stack[i].name, from: stack[i].from, index: stack[i].index }; } return null;
}
