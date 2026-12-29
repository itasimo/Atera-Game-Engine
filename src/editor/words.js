// The language of the editor. Everything it shows goes through h() in dom.js, which looks for each text here: the code keeps the English ones.
// The language of the scripts, their documents and the messages of the compiler are in English in every language.
import it from './languages/it.js';

export const LANGUAGES = { en: ['English', null], it: ['Italiano', it] };
let words = null, patterns = [], known = new Map(), own = () => false;
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** l: one of LANGUAGES, or auto for the one of the computer. */
export function setLanguage(l) {
  const k = LANGUAGES[l] ? l : String(globalThis.navigator?.language || 'en').slice(0, 2); words = LANGUAGES[k]?.[1] || null; known = new Map(); patterns = [];
  if (words) for (const [a, b] of Object.entries(words)) {
    // a text that ends with a space is followed by a name
    const from = /[ ]$/.test(a) ? a + '{0}' : a, to = from === a ? b : b + '{0}'; if (!/\{\d\}/.test(from) || from.replace(/\{\d\}/g, '').replace(/[^a-z]/gi, '').length < 2) continue;
    const order = [...from.matchAll(/\{(\d)\}/g)].map(m => m[1]); patterns.push({ short: from.replace(/\{\d\}|[^a-z]/gi, '').length < 12, size: from.length, re: new RegExp('^' + from.split(/\{\d\}/).map(escape).join('([\\s\\S]*?)') + '$'), order, to });
  }
  patterns.sort((a, b) => b.size - a.size); return words ? k : 'en';
}
/** f(text): is this a name that the person gave? Those stay as they are. */
export const setOwn = f => { own = f; };
/** The text in the language of the editor. sure: it is not a name, even if something in the project is called the same. */
export function tr(s, sure = false) {
  if (!words || typeof s !== 'string' || !/[a-z]{2}/i.test(s) || (!sure && own(s))) return s;
  if (Object.hasOwn(words, s)) return words[s]; let r = known.get(s); if (r !== undefined) return r; r = s;
  // in a short one, like "{0} in {1}", what changes is a number or a name: otherwise it would be found in any sentence
  let m; const p = patterns.find(p => (m = p.re.exec(s)) && (!p.short || m.slice(1).every(w => /^[^\s:]*( [^\s:]+){0,2}$/.test(w)))); if (p) { const v = {}; p.order.forEach((n, i) => { v[n] = tr(m[i + 1]); }); r = p.to.replace(/\{(\d)\}/g, (_, n) => v[n] ?? ''); }
  if (known.size > 5000) known.clear(); if (!p || !p.order.length) known.set(s, r); return r;
}
/** Somebody's own words, or code: never translated. */
export const raw = s => document.createTextNode(s);
