// `wait` in the middle of an event.
//
// Scratch runs all the scripts of a game one after the other in each frame, so an event cannot stop and let the others go on.
// An event with a wait in it is cut into steps instead: each one is a function, `pc` is the number of the one to go on from, and
// variables that are needed after a wait belong to the script. When nothing is waiting it costs one test in each frame.

/** The same code with some variables renamed. Names declared again further inside are other variables. */
function rename(n, map) {
  if (!n || typeof n !== 'object') return n;
  if (Array.isArray(n)) return n.map(x => rename(x, map));
  switch (n.type) {
    case 'Identifier': return map.has(n.name) ? { ...n, name: map.get(n.name) } : n;
    case 'MemberExpression': return { ...n, object: rename(n.object, map), property: n.computed ? rename(n.property, map) : n.property };
    case 'BlockStatement': { const m = new Map(map); return { ...n, body: n.body.map(x => rename(x, m)) }; }
    case 'VariableDeclaration': return { ...n, declarations: n.declarations.map(d => { const init = rename(d.init, map); map.delete(d.id.name); return { ...d, init }; }) };
    case 'ForStatement': { const m = new Map(map), init = rename(n.init, m); return { ...n, init, test: rename(n.test, m), update: rename(n.update, m), body: rename(n.body, m) }; }
    case 'ForOfStatement': { const right = rename(n.right, map), m = new Map(map); m.delete(n.left.declarations[0].id.name); return { ...n, right, body: rename(n.body, m) }; }
  }
  return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, k === 'loc' ? v : rename(v, map)]));
}

/**
 * @param P the parser: node(), id(), put(), and `extra`, where what belongs to the script goes
 * @param once an event that would begin again by itself, like on update: not while it is waiting. The others begin again from the start.
 * @returns the functions; the parser gets an entry in `waits`, that the engine looks at in every frame
 */
export function toSteps(P, name, params, body, tok, once, state) {
  const k = ++P.n, pc = `$pc${k}`, time = `$wt${k}`, run = `$run${k}`, again = `$ag${k}`, segs = [], num = v => P.lit(v, tok), id = n => P.id(n, tok);
  const block = list => P.node('BlockStatement', tok, { body: list }), set = (n, v) => P.put(n, typeof v === 'number' ? num(v) : v, tok), stop = () => P.node('ReturnStatement', tok, { argument: null });
  const bin = (operator, left, right) => P.node('BinaryExpression', tok, { operator, left, right }), when = (test, yes, no = null) => P.node('IfStatement', tok, { test, consequent: block(yes), alternate: no && block(no) }), not = argument => P.node('UnaryExpression', tok, { operator: '!', prefix: true, argument });
  const call = (f, args = []) => P.exprS(P.call(f, args, tok), tok), own = (n, v = 0) => P.extra.push(P.let(n, num(v), tok));
  // places in the code, known by number only when they are reached
  const label = () => ({ uses: [], at: 0 }), emit = (...s) => segs.at(-1).push(...s), to = l => { const n = num(l.at); l.uses.push(n); return [P.put(pc, n, tok)]; }, go = l => [...to(l), stop()];
  const place = l => { segs.push([]); l.at = segs.length; for (const u of l.uses) u.value = l.at; };
  const fresh = (n, map, list = false) => { const v = `${n}$w${++P.n}`; map.set(n, v); P.extra.push(...P.bare([v], list, tok)); return v; };
  // in code that stays whole, leaving a loop that has been cut, or the event, is going to another step
  const leave = (n, L, inner = false) => {
    if (!n || typeof n !== 'object') return n; if (Array.isArray(n)) return n.map(x => leave(x, L, inner));
    if (n.type === 'ReturnStatement') return block([set(pc, 0), set(run, 0), stop()]);
    if (!inner && n.type === 'BreakStatement') return L ? block(go(L.end)) : n; if (!inner && n.type === 'ContinueStatement') return L ? block(go(L.next)) : n;
    if (!/Statement$/.test(n.type || '') || n.type === 'ExpressionStatement') return n;
    const loop = inner || /^(For|While)/.test(n.type); return Object.fromEntries(Object.entries(n).map(([key, v]) => [key, ['body', 'consequent', 'alternate'].includes(key) ? leave(v, L, loop) : v]));
  };
  const inside = (list, map, L) => {
    for (const n of list) {
      if (n.type === 'VariableDeclaration') for (const d of n.declarations) {
        if (d.bare) { P.extra.push(...P.bare([d.id.name], d.list, tok)); continue; }
        const init = rename(d.init, map), list = init?.type === 'ArrayExpression' || init?.callee?.name === 'all'; const v = fresh(d.id.name, map, list);
        emit({ ...n, declarations: [{ ...d, id: { ...d.id, name: v }, init, kept: true }] });
      } else if (n.type === 'WaitStatement') { const l = label(); emit(set(time, rename(n.time, map)), ...to(l), set(run, 0)); place(l); }
      else if (!hasWait(n)) emit(leave(rename(n, map), L));
      else if (n.type === 'BlockStatement') inside(n.body, new Map(map), L);
      else if (n.type === 'IfStatement') {
        const yes = label(), no = label(), end = label(); emit(when(rename(n.test, map), go(yes)), ...go(n.alternate ? no : end));
        place(yes); inside([n.consequent], map, L); emit(...go(end)); if (n.alternate) { place(no); inside([n.alternate], map, L); emit(...go(end)); } place(end);
      } else if (n.type === 'WhileStatement') {
        const next = label(), end = label(); emit(...go(next)); place(next); emit(when(not(rename(n.test, map)), go(end))); inside([n.body], map, { next, end }); emit(...go(next)); place(end);
      } else if (n.type === 'ForStatement') {
        const m = new Map(map), top = label(), next = label(), end = label(); inside([n.init], m, L); emit(...go(top)); place(top); emit(when(not(rename(n.test, m)), go(end)));
        inside([n.body], m, { next, end }); emit(...go(next)); place(next); emit(P.exprS(rename(n.update, m), tok), ...go(top)); place(end);
      } else if (n.type === 'ForOfStatement') {
        const m = new Map(map), next = label(), end = label(), i = `$i${++P.n}`, all = n.right.callee?.name === 'all'; let list = rename(n.right, map);
        if (all) { const l = `$l${P.n}`; P.extra.push(P.node('VariableDeclaration', tok, { kind: 'const', declarations: [P.node('VariableDeclarator', tok, { id: id(l), init: list })] })); list = id(l); }
        P.extra.push(...P.bare([i], false, tok)); emit(set(i, 0), ...go(next)); place(next);
        emit(when(not(bin('<', id(i), P.node('MemberExpression', tok, { object: list, computed: false, property: id('length') }))), go(end)));
        const item = fresh(n.left.declarations[0].id.name, m); emit(P.put(item, P.node('MemberExpression', tok, { object: list, computed: true, property: id(i) }), tok), set(i, bin('+', id(i), num(1))));
        if (all) emit(when(not(P.call('$here', [id(item)], tok)), go(next)));
        inside([n.body], m, { next, end }); emit(...go(next)); place(end);
      } else P.fail('wait cannot be used here', tok);
    }
  };
  for (const v of [pc, time, run, again]) own(v);
  const map = new Map(), kept = params.map(p => P.put(fresh(p.name, map), id(p.name), tok));
  place(label()); inside(body.body, map, null); emit(set(pc, 0), set(run, 0));
  const co = `${name}$co`, step = i => `${name}$s${i + 1}`, isRunning = () => bin('==', id(run), num(1));
  // the first test finds the step in the middle of a long event too: they are few, so one after the other is enough
  const choose = segs.reduceRight((rest, _, i) => when(bin('==', id(pc), num(i + 1)), [call(step(i))], rest && [rest]), null);
  const begin = [set(pc, 1), call(co)];
  P.waits.push({ fn: co, pc, time, state });
  return [
    P.fnNode(name, params, block([...kept, once ? when(bin('==', id(pc), num(0)), begin) : when(isRunning(), [set(again, 1)], begin)]), tok),
    // asked to begin again by something that it does: in the next frame, so that it never goes round without an end
    P.fnNode(co, [], block([set(run, 1), P.node('WhileStatement', tok, { test: isRunning(), body: block([choose]) }), ...(once ? [] : [when(bin('==', id(again), num(1)), [set(again, 0), set(pc, 1), set(time, 0)])])]), tok),
    ...segs.map((s, i) => P.fnNode(step(i), [], block(s), tok))
  ];
}
export const hasWait = n => !!n && typeof n === 'object' && (n.type === 'WaitStatement' || Object.values(n).some(v => typeof v === 'object' && hasWait(v)));
