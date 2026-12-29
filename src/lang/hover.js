// What is under the mouse in the code: a function of the engine, one of the user with its comment, a variable with its type.
import { docOf, signatureOf } from './docs.js';
import { docsOf, typesOf } from './types.js';
import { EVENTS } from './aterascript.js';

/** Variables and functions as they are written, also while the script has mistakes. */
function written(src) {
  const out = new Map(); for (const m of src.matchAll(/\b(var|const|prop)\s+(\w+)(?:\s*:\s*(\w+))?(?:\s*=\s*([^\n]*))?/g)) if (!out.has(m[2])) out.set(m[2], { kind: m[1], type: m[3], value: m[4]?.replace(/\/\/.*$/, '').trim() });
  for (const m of src.matchAll(/\bfn\s+(\w+)\s*\(([^)]*)\)(?:\s*:\s*(\w+))?/g)) out.set(m[1], { kind: 'fn', params: m[2].split(',').map(s => /^\s*(\w+)(?:\s*:\s*(\w+))?(?:\s*=\s*(.*))?/.exec(s)).filter(Boolean).map(q => ({ name: q[1], type: q[2] || '', text: q[3] ? 'if left out: ' + q[3].trim() : '', optional: !!q[3] })), gives: m[3] }); return out;
}
function own(name, unit, sources) {
  const src = String(sources[unit] ?? ''), w = written(src).get(name); if (!w) return null; const d = docsOf(src).get(name);
  let s; try { s = typesOf(sources).find(q => q.name === unit); } catch { /* the types come back when the script is right again */ }
  if (w.kind === 'fn') { const f = s?.fns.get(name), P = f && s.params(f), params = w.params.map(p => { const c = d?.params.find(q => q.name === p.name), t = P?.filter(q => q.name === p.name); return { ...p, type: p.type || c?.type || (t?.length === 3 ? 'vector' : t?.[0]?.ty) || '', text: [c?.text, p.text].filter(Boolean).join('; ') }; }); return { title: 'fn ' + signatureOf(name, params, w.gives || d?.returns?.type || (f && s.returns(f).ty)), text: d?.text || '', params, returns: d?.returns?.text, example: d?.example || '' }; }
  const vec = s && s.ast.body.some(b => b.type === 'VariableDeclaration' && b.declarations[0].id.name === name + '$x'), type = w.type || d?.type || (vec ? 'vector' : s?.global(name)?.ty) || (/^\(.*,.*,/.test(w.value || '') ? 'vector' : ''), value = w.value && w.value.length < 60 ? ' = ' + w.value : ''; return { title: `${w.kind} ${name}${type ? ': ' + type : ''}${value}`, text: d?.text || (w.kind === 'prop' ? 'Each object sets it in its Details' : ''), params: [], example: d?.example || '' };
}
/** @returns { from, to, title, text, params, returns, example, set, unit } or null. `sources`: the scripts by name; `unit`: the one that is open. */
export function hoverAt(src, pos, unit = '', sources = {}) {
  const l = src.lastIndexOf('\n', pos - 1) + 1, e = src.indexOf('\n', pos), line = src.slice(l, e < 0 ? undefined : e), k = pos - l; let m; const all = { ...sources, [unit]: src };
  for (const q of line.matchAll(/\$"[^"]*"|"(?:[^"\\]|\\.)*"|\/\/.*|\b[A-Za-z_]\w*/g)) if (k >= q.index && k < q.index + q[0].length) m = q; if (!m || !/^[A-Za-z_]/.test(m[0])) return null;
  const name = m[0], before = line.slice(0, m.index), after = line.slice(m.index + name.length), call = /^\s*\(/.test(after), dot = /([\w"]+|\))\s*\.\s*$/.exec(before), at = { from: l + m.index, to: l + m.index + name.length };
  if (/\bon\s+$/.test(before) && EVENTS.includes(name)) { const d = docOf('on ' + name) || { enter: { title: 'on enter', text: 'Once, when this state begins', params: [], example: 'on enter { … }' }, leave: { title: 'on leave', text: 'Once, when this state ends', params: [], example: 'on leave { … }' } }[name]; return d && { ...at, ...d }; }
  if (dot) {
    const o = dot[1], d = docOf(`${o}.${name}`, call); if (d) return { ...at, ...d }; if (o === 'game' || o === 'cloud') { let t; if (o === 'game') try { t = typesOf(all)[0]?.all.game.get(name); } catch { /* as above */ } return { ...at, title: `${o}.${name}${t?.ty ? ': ' + t.ty : ''}`, text: docOf(o).text, params: [], example: `${o}.${name}`, set: `${o}.${name} = 1` }; }
    if (o === 'self') { const v = own(name, unit, all); if (v) return { ...at, ...v }; } if (o !== 'self') for (const u of Object.keys(all)) { const v = !/^fn/.test(own(name, u, all)?.title || 'fn') && own(name, u, all); if (v) return { ...at, ...v, unit: u }; } const b = docOf(name, call); return b && { ...at, ...b };
  }
  const v = own(name, unit, all) || (['pos', 'rot', 'size', 'x', 'y', 'z', 'color'].includes(name) ? null : docOf(name, call)); return v && { ...at, ...v };
}
