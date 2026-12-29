// AteraScript editor: highlighting, completion that knows the scene, and live compile errors.
import { basicSetup, EditorView } from 'codemirror';
import { EditorState, Compartment, Prec } from '@codemirror/state';
import { keymap, hoverTooltip } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentUnit, indentService } from '@codemirror/language';
import { autocompletion, acceptCompletion, completionStatus, snippetCompletion as snip } from '@codemirror/autocomplete';
import { setDiagnostics } from '@codemirror/lint';
import { tags as T } from '@lezer/highlight';
import { KEYWORDS as ALL, WORDS, EVENTS, scriptVars } from '../lang/aterascript.js';
import { API } from '../lang/api.js';
import { hoverAt } from '../lang/hover.js';
import { h } from './dom.js';
import { S } from './state.js';
import { prefs } from './prefs.js';

const KEYWORDS = [...ALL, ...WORDS], ROOMS = API.find(g => g[0].startsWith('Rooms'))[1], TOP = new Set(['room', 'portal', 'on press']);
const FN = new Set(API.flatMap(g => g[1].map(a => a[0].split('.')[0])));
const lang = StreamLanguage.define({
  name: 'aterascript', startState: () => ({ c: false }),
  token(s, st) {
    if (st.c) { if (s.match(/.*?\*\//)) st.c = false; else s.skipToEnd(); return 'comment'; }
    if (s.eatSpace()) return null;
    if (s.match('//')) { s.skipToEnd(); return 'comment'; }
    if (s.match('/*')) { st.c = true; return 'comment'; }
    if (s.match(/^"([^"\\]|\\.)*"?/) || s.match(/^'([^'\\]|\\.)*'?/)) return 'string';
    if (s.match(/^#([0-9a-f]{6}|[0-9a-f]{3})\b/i)) return 'atom';
    if (s.match(/^\$("[^"]*"|\w+)/)) return 'variableName.special';
    if (s.match(/^\d+(\.(?!\.)\d+)?|^\.\d+/)) return 'number';
    if (s.match(/^\.(?=[A-Za-z])/)) { st.dot = true; return null; }
    const w = s.match(/^[A-Za-z_]\w*/);
    if (w) { const d = st.dot; st.dot = false; if (d) return 'propertyName'; const x = w[0]; if (x === 'self' || x === 'other' || x === 'true' || x === 'false') return 'atom'; if (KEYWORDS.includes(x)) { st.on = x === 'on'; return 'keyword'; } if (st.on && EVENTS.includes(x)) { st.on = false; return 'typeName'; } return FN.has(x) ? 'variableName.standard' : 'variableName'; }
    s.next(); return 'operator';
  },
  languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } }, closeBrackets: { brackets: ['(', '[', '{', '"'] } }
});
const style = HighlightStyle.define([{ tag: T.keyword, color: '#ff8f6b' }, { tag: T.typeName, color: '#ffc66d' }, { tag: T.string, color: '#9ecb7a' }, { tag: T.number, color: '#7cc4f5' }, { tag: T.atom, color: '#d9a0f0' }, { tag: T.comment, color: '#6f767f', fontStyle: 'italic' }, { tag: T.propertyName, color: '#a8d1e8' }, { tag: T.special(T.variableName), color: '#ffd84d' }, { tag: T.standard(T.variableName), color: '#82aaff' }, { tag: T.variableName, color: '#e4e6e9' }, { tag: T.operator, color: '#a9afb6' }]);
const theme = EditorView.theme({
  '&': { height: '100%', background: '#141416', color: '#e4e6e9', fontSize: 'var(--code, 13.5px)' }, '.cm-scroller': { fontFamily: '"Cascadia Code", Consolas, ui-monospace, monospace', lineHeight: '1.6' }, '.cm-gutters': { background: '#141416', color: '#5b6068', border: 'none' }, '.cm-activeLine, .cm-activeLineGutter': { background: '#1d1e22' },
  '.cm-cursor': { borderLeftColor: '#ff8a3d' }, '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { background: '#37424f !important' }, '.cm-tooltip': { background: '#26272b', border: '1px solid #3c3e44', color: '#e4e6e9' }, '.cm-tooltip-autocomplete ul li[aria-selected]': { background: '#0b63c4', color: '#fff' }, '.cm-lintRange-error': { backgroundImage: 'none', borderBottom: '2px solid #ff5d5d' }, '.cm-diagnostic-error': { borderLeft: '3px solid #ff5d5d' }
}, { dark: true });

function complete(cx) {
  const ref = cx.matchBefore(/\$\w*/);
  if (ref) return { from: ref.from, options: (S.scene?.objects || []).map(o => ({ label: /^[A-Za-z_]\w*$/.test(o.name) ? '$' + o.name : `$"${o.name}"`, type: 'variable', detail: o.mesh })), validFor: /^\$"?[\w ]*"?$/ };
  const str = cx.matchBefore(/(touch |all\()"\w*/);
  if (str) { const from = str.from + str.text.indexOf('"') + 1; return { from, options: [...new Set(S.scene.objects.flatMap(o => [o.tag, o.name]).filter(Boolean))].map(label => ({ label, type: 'constant' })) }; }
  const cam = cx.matchBefore(/\b(camera|mouse)\.\w*/), dot = cx.matchBefore(/\.\w*/), w = cx.matchBefore(/\w+/);
  // each field gets its place in the order: "${0}" alone would mean the field number 0, and the 0 would be lost
  const fields = t => { let i = 0; return t.replace(/\$\{([^{}]*)\}/g, (_, x) => `\${${++i}:${x}}`); };
  const mk = (l, t, info, label = l) => t ? snip(fields(t), { label, detail: info, type: 'function' }) : { label, detail: info, type: 'property' };
  if (cam) { const p = cam.text.split('.')[0] + '.'; return { from: cam.from, options: API.flatMap(g => g[1]).filter(a => a[0].startsWith(p)).map(a => mk(a[0], a[1], a[2])) }; }
  if (dot) return { from: dot.from + 1, options: [...scriptVars(Object.entries(S.scene?.assets?.scripts || {}).filter(([k]) => S.scene.objects.some(o => o.scripts?.some(s => s.asset === k)))).map(([label, detail]) => ({ label, detail, type: 'variable' })), ...API[1][1], ...ROOMS.filter(a => !TOP.has(a[0]))].map(a => mk(a[0], a[1], a[2])).concat( ...['x', 'y', 'z', 'rx', 'ry', 'rz', 'yaw', 'pitch', 'scale'].map(label => ({ label, type: 'property' }))) };
  if (!w && !cx.explicit) return null;
  const doc = cx.state.doc.toString(); const own = [...new Set([...doc.matchAll(/\b(?:var|const|prop|fn|state)\s+(\w+)/g)].map(m => m[1]))].map(label => ({ label, type: 'variable', boost: 2 }));
  return { from: w ? w.from : cx.pos, options: [...own, ...API.filter((g, i) => i !== 1 && g[1] !== ROOMS).flatMap(g => g[1]).concat(ROOMS.filter(a => TOP.has(a[0]))).map(a => mk(a[0], a[1], a[2])), ...KEYWORDS.map(label => ({ label, type: 'keyword' }))] };
}

/** Tab takes what the list suggests, also when the list is about to appear. Without a list it moves the line. */
function tab(view) {
  const s = completionStatus(view.state); if (!s) return false; if (s === 'active') return acceptCompletion(view) || true;
  let n = 0; const doc = view.state.doc, wait = () => { if (view.state.doc !== doc || n++ > 60) return; if (completionStatus(view.state) === 'active') acceptCompletion(view); else if (completionStatus(view.state)) setTimeout(wait, 5); }; wait(); return true;
}
/** What is under the mouse: what it does, its arguments with their types, an example and how to change it. */
export function hoverCard(d) {
  const part = (t, s) => s ? h('div', {}, h('div.dt', {}, t), h('pre', {}, s)) : null;
  return h('div.docs', {}, h('code.sig', {}, d.title), d.unit ? h('div.dt', {}, 'In ' + d.unit) : null, d.text ? h('p', {}, d.text) : null, d.params.some(p => p.text || p.type) ? h('div.args', {}, d.params.map(p => [h('code', {}, p.name), h('span', {}, [p.type, p.optional ? 'can be left out' : '', p.text].filter(Boolean).join(', '))]).flat()) : null, d.returns ? h('p', {}, 'Gives ' + d.returns) : null, part(d.set ? 'Read' : 'Example', d.example), part('Set', d.set));
}
const hover = editor => hoverTooltip((view, pos) => { const d = hoverAt(view.state.doc.toString(), pos, editor.name || '', S.scene?.assets?.scripts || {}); return d && { pos: d.from, end: d.to, above: true, create: () => ({ dom: hoverCard(d) }) }; }, { hoverTime: 250 });
const wrap = new Compartment(), wrapping = () => prefs.wrap ? EditorView.lineWrapping : [];
export class CodeEditor {
  constructor(host, onChange) { this.host = host; this.onChange = onChange; this.states = new Map(); this.view = null; this.name = null; }
  make(doc) {
    return EditorState.create({ doc, extensions: [Prec.highest(keymap.of([{ key: 'Tab', run: tab }])), hover(this), basicSetup, wrap.of(wrapping()), keymap.of([indentWithTab]), indentUnit.of('  '), lang, indentService.of((cx, pos) => { const l = cx.state.doc.lineAt(pos); let p = l.number > 1 ? cx.state.doc.line(l.number - 1) : null; if (!p) return 0; const ind = /^ */.exec(p.text)[0].length; return Math.max(0, ind + (/\{\s*(\/\/.*)?$/.test(p.text) ? 2 : 0) - (/^\s*\}/.test(l.text) ? 2 : 0)); }), syntaxHighlighting(style), theme, autocompletion({ override: [complete], interactionDelay: 0, activateOnTypingDelay: 0 }), EditorView.updateListener.of(u => { if (u.docChanged && !this.quiet) this.onChange(this.name, u.state.doc.toString()); })] });
  }
  open(name, src) {
    if (this.view && this.name) this.states.set(this.name, this.view.state);
    let st = this.states.get(name); if (!st || st.doc.toString() !== src) st = this.make(src);
    this.name = name; if (!this.view) this.view = new EditorView({ state: st, parent: this.host }); else { this.view.setState(st); this.settings(); }
  }
  /** After a change in Editor Settings. */
  settings() { this.view?.dispatch({ effects: wrap.reconfigure(wrapping()) }); this.view?.requestMeasure(); }
  reset() { this.states.clear(); this.name = null; }
  /** The mistakes of all the scripts: the ones of this are underlined. */
  diagnose(list) {
    if (!this.view) return; const len = this.view.state.doc.length;
    const d = (list || []).filter(e => e.unit === this.name).map(e => ({ from: Math.min(e.start ?? 0, len), to: Math.min(Math.max(e.end ?? 0, (e.start ?? 0) + 1), len), severity: 'error', message: e.message })).sort((a, b) => a.from - b.from);
    this.view.dispatch(setDiagnostics(this.view.state, d));
  }
  goto(line, col = 0) { const l = this.view.state.doc.line(Math.min(line, this.view.state.doc.lines)); const pos = Math.min(l.from + col, l.to); this.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) }); this.view.focus(); }
}
