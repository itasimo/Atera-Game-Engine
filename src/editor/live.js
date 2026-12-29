// The variables of the scripts while the game plays: which variables of the Scratch project they are, and how to show them.
const PARTS = ['x', 'y', 'z'];
const declared = src => new Set([...String(src || '').matchAll(/\b(?:var|prop)\s+(\w+)/g)].map(m => m[1]));

/** vars: the names in the project. scene: its objects and scripts; others: the names of its other levels.
 *  @returns [{ group, rows: [{ name, keys, object }] }]. Three keys: a vector. `object`: the number of an object whose place is shown. */
export function watched(vars, { objects, scripts, title = '' }) {
  const has = new Set(vars), shared = [], out = [];
  for (const v of vars) if (/^game\.\w+$/.test(v)) shared.push({ name: v.slice(5), keys: [v] }); if (shared.length) out.push({ group: 'game', rows: shared.sort((a, b) => a.name < b.name ? -1 : 1) });
  const seen = new Set();
  objects.forEach((o, i) => {
    if (seen.has(o.name)) return; seen.add(o.name); const rows = [], at = title + o.name + '.', names = new Set((o.scripts || []).flatMap(s => [...declared(scripts[s.asset])]));
    for (const n of names) if (has.has(at + n)) rows.push({ name: n, keys: [at + n] }); else { const k = PARTS.map(p => `${at}${n}$${p}`); if (k.some(q => has.has(q))) rows.push({ name: n, keys: k }); }
    if (rows.length || (o.scripts || []).length) out.push({ group: o.name, id: o.id, rows: [{ name: 'pos', object: i + 1, keys: [] }, ...rows] });
  });
  return out;
}
export const say = v => { if (typeof v === 'number') return String(+v.toFixed(3)); if (Array.isArray(v)) return `(${v.map(say).join(', ')})`; const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(n) && String(v).length > 6 && !/^0\d/.test(v) ? String(+n.toFixed(3)) : String(v ?? ''); };
/** What was typed, as the game keeps it. */
export const meant = (text, was) => { const t = text.trim(); if (/^(true|false)$/i.test(t) && (typeof was === 'boolean' || /^(true|false)$/i.test(was))) return t.toLowerCase() === 'true'; return t !== '' && Number.isFinite(+t) ? +t : text; };
