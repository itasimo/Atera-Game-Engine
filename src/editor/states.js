// The States page: which animation (or picture, in Sector 3D) an object shows, and when it goes from one to another.
import { h, raw, icon, menu } from './dom.js';
import { S, commit, emit, selected, select } from './state.js';
import { check, choose, text, number, note, button, remove, pick, field, typed } from './fields.js';
import { CONDITIONS, newMachine } from '../engine/components.js';
import { PICTURES } from '../sector/textures.js';

const E = { id: null, state: null, link: null }; let host = null; const W = 130, H = 46, sector = () => S.scene.type === 'sector', NS = 'http://www.w3.org/2000/svg';
const having = () => S.scene.objects.filter(o => o.machine), owner = () => S.scene.objects.find(o => o.id === E.id && o.machine) || null;
export function statesPage(el) { host = el; const o = selected(); if (o?.machine && o.id !== E.id) Object.assign(E, { id: o.id, state: null, link: null }); if (!owner()) Object.assign(E, { id: having()[0]?.id ?? null, state: null, link: null }); draw(); }
export const refreshStates = () => { if (host?.isConnected && host.offsetParent) { if (host.querySelector('.inspect')?.contains(document.activeElement) && document.activeElement.matches('input')) return; statesPage(host); } };
const save = () => { commit(); draw(); };
const free = (m, base) => { let n = base, i = 2; while (n === '*' || m.states.some(s => s.name === n)) n = `${base} ${i++}`; return n; };
const says = l => l.when.map(w => { const [t, u] = CONDITIONS[w.is]; return { fast: `speed > ${w.v}`, slow: `speed < ${w.v}`, up: `rises > ${w.v}`, down: `falls > ${w.v}`, ground: 'on the ground', air: 'in the air', time: `after ${w.v} s`, end: 'when over', message: `"${w.v}"` }[w.is] || (u === 'text' ? w.v : t); }).join(' and ') || 'at once';
const place = (m, n) => n === '*' ? { x: m.anyX ?? 40, y: m.anyY ?? 20 } : m.states.find(s => s.name === n);
/** Where a line from the middle of one box to another leaves it. */
const edge = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.min(dx ? (W / 2 + 4) / Math.abs(dx) : 9, dy ? (H / 2 + 4) / Math.abs(dy) : 9); return [a[0] + dx * k, a[1] + dy * k]; };
function wires(m, svg, drag) {
  const mid = p => [p.x + W / 2, p.y + H / 2], el = (t, a, s) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (s) e.textContent = s; return e; }, out = [el('defs', {})];
  out[0].innerHTML = '<marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1L9 5L0 9z" fill="context-stroke"/></marker>';
  m.links.forEach((l, i) => {
    const a = place(m, l.from), b = place(m, l.to); if (!a || !b || a === b) return; const p = mid(a), q = mid(b), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, two = m.links.some(k => k.from === l.to && k.to === l.from), n = m.links.slice(0, i).filter(k => k.from === l.from && k.to === l.to).length, off = (two ? 15 : 0) + n * 26, nx = -(q[1] - p[1]) / L * off, ny = (q[0] - p[0]) / L * off, P = [p[0] + nx, p[1] + ny], Q = [q[0] + nx, q[1] + ny], s = edge(P, Q), e = edge(Q, P), on = E.link === l, g = el('g', { class: 'wire' + (on ? ' on' : '') }), d = `M${s}L${e}`;
    g.append(el('path', { d, class: 'fat' }), el('path', { d, class: 'thin', 'marker-end': 'url(#tip)' }), el('text', { x: s[0] + (e[0] - s[0]) * 0.45, y: s[1] + (e[1] - s[1]) * 0.45 - (Math.abs(e[1] - s[1]) < 20 ? (two && ny > 0 ? -17 : 7) : 0) }, says(l))); g.addEventListener('pointerdown', x => { x.stopPropagation(); E.link = l; E.state = null; draw(); }); out.push(g);
  });
  if (drag) out.push(el('path', { d: `M${mid(place(m, drag.from))}L${drag.to}`, class: 'thin new', 'marker-end': 'url(#tip)' })); svg.replaceChildren(...out);
}
/** Its look is a picture, not a mesh with animations. */
const flat = o => sector() || o?.mesh === 'sprite';
function draw() {
  if (!host) return; const o = owner(), some = having();
  if (!o) { const q = selected(); return host.replaceChildren(h('div.blank', {}, icon('states', 34), h('h3', {}, 'State machines'), h('p', {}, `They choose the ${flat(q) ? 'picture' : 'animation'} of an object by what it is doing: standing, walking, jumping, falling, attacking. No code needed, and it works for the player and for the others.`), q && !q.zone ? button(`Make one for ${q.name}`, () => { q.machine = newMachine(q); if (flat(q)) q.machine.states[0].clip = q.picture; E.id = q.id; save(); }, 'plus') : h('p', {}, 'Select an object in the Outliner first.'))); }
  const m = o.machine, svg = document.createElementNS(NS, 'svg'), wide = Math.max(900, ...m.states.map(s => s.x + W + 80)), high = Math.max(420, ...m.states.map(s => s.y + H + 80)); svg.setAttribute('width', wide); svg.setAttribute('height', high);
  const board = h('div.board', { style: `width:${wide}px;height:${high}px`, onpointerdown: e => { if (e.target === board || e.target === svg) { E.state = E.link = null; draw(); } } }, svg), where = e => { const r = board.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, names = ['*', ...m.states.map(s => s.name)];
  for (const n of names) {
    const s = place(m, n), first = n !== '*' && (m.start || m.states[0]?.name) === n, box = h('div.node' + (E.state === n ? '.on' : '') + (n === '*' ? '.any' : ''), { style: `left:${s.x}px;top:${s.y}px`, tabIndex: 0, role: 'button' }, h('b', {}, n === '*' ? 'Any state' : n), h('span', {}, n === '*' ? 'from wherever it is' : s.clip || 'nothing'), first ? h('i.first', { title: 'It begins here' }, icon('play', 11)) : null, h('i.pull', { title: 'Drag to another state to make a link' }));
    box.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); const from = where(e), was = [s.x, s.y], pull = e.target.classList.contains('pull'); let moved = false; box.setPointerCapture(e.pointerId);
      box.onpointermove = x => { const p = where(x); if (!moved && Math.hypot(p[0] - from[0], p[1] - from[1]) < 4) return; moved = true; if (pull) return wires(m, svg, { from: n, to: p }); const v = [0, 1].map(k => Math.max(0, Math.round((was[k] + p[k] - from[k]) / 10) * 10)); if (n === '*') [m.anyX, m.anyY] = v; else [s.x, s.y] = v; box.style.left = v[0] + 'px'; box.style.top = v[1] + 'px'; wires(m, svg); };
      box.onpointerup = x => { box.onpointermove = box.onpointerup = null; if (pull && moved) { const p = where(x), to = m.states.find(t => p[0] > t.x && p[0] < t.x + W && p[1] > t.y && p[1] < t.y + H); if (to && to.name !== n) { E.link = { from: n, to: to.name, when: [{ is: 'time', v: 1 }] }; E.state = null; m.links.push(E.link); return save(); } return draw(); } if (moved) return save(); E.state = n; E.link = null; draw(); };
    }); board.append(box);
  }
  wires(m, svg);
  const add = () => { const s = { name: free(m, 'State'), clip: '', x: 60 + m.states.length * 40 % 500, y: 260 }; m.states.push(s); E.state = s.name; E.link = null; save(); };
  const keep = host.querySelector('.room')?.scrollLeft || 0;
  host.replaceChildren(h('div.pagebar', {}, pick('Object', o.id, some.map(q => [q.id, q.name]), v => { Object.assign(E, { id: v, state: null, link: null }); select(v); draw(); }), button('State', add, 'plus'), h('span.dim', {}, 'Drag the dot on the right of a state onto another one to link them')), h('div.pagebody', {}, h('div.room', {}, board), h('div.inspect', {}, inspector(o, m)))); host.querySelector('.room').scrollLeft = keep;
}
function inspector(o, m) {
  const s = m.states.find(q => q.name === E.state), l = E.link && m.links.includes(E.link) ? E.link : null;
  if (s) {
    const clips = flat(o) ? [['', 'Nothing changes'], ...Object.entries(PICTURES).map(([k, p]) => [k, p.label]), ...Object.keys(S.scene.assets.images).map(k => [k, k])] : [['', 'Nothing changes'], ...(o.clips || []).map(c => [c.name, c.name])];
    return [h('h4', {}, 'State'), text('Name', s.name, v => { if (!v || v === s.name) return; const n = free(m, v); for (const k of m.links) { if (k.from === s.name) k.from = n; if (k.to === s.name) k.to = n; } if (m.start === s.name) m.start = n; s.name = E.state = n; save(); }), choose(flat(o) ? 'Picture' : 'Animation', s.clip, clips, v => { s.clip = v; save(); }),
      ...(flat(o) || !s.clip ? [] : [check('Follows its speed', s.pace > 0, v => { if (v) s.pace = 4; else delete s.pace; save(); }), s.pace > 0 ? number('Right at', s.pace, v => { s.pace = v; commit('pace'); }, { min: 0.1 }) : number('Speed', s.speed ?? 1, v => { s.speed = v; commit('statespeed'); }, { step: 0.1, min: 0.1 }), s.pace > 0 ? note('The animation runs as it was made when the object goes this fast, and quicker or slower with it.') : null]),
      text('Sends a message', s.send, v => { if (v) s.send = v; else delete s.send; commit(); }, 'when it begins'), (m.start || m.states[0].name) === s.name ? note('It begins here.') : note(button('Begin here', () => { m.start = s.name; save(); }, 'play')), note(button('Delete state', () => { m.states = m.states.filter(q => q !== s); m.links = m.links.filter(k => k.from !== s.name && k.to !== s.name); if (m.start === s.name) delete m.start; E.state = null; save(); }, 'x', m.states.length < 2))];
  }
  if (l) {
    const same = m.links.filter(k => k.from === l.from), i = same.indexOf(l);
    return [h('h4', {}, `${l.from === '*' ? 'Any state' : l.from} to ${l.to}`), note('When all of this is true:'), ...l.when.map((w, k) => { const [, u] = CONDITIONS[w.is], put = v => { w.v = v; save(); }; return h('div.scr', {}, h('header', {}, pick('Condition', w.is, Object.entries(CONDITIONS).filter(([c]) => c !== 'end' || !flat(o)).map(([c, [t]]) => [c, t]), v => { w.is = v; const n = CONDITIONS[v][1]; if (!n) delete w.v; else if (n === 'text') w.v = ''; else w.v = +w.v || 1; save(); }), remove('Remove condition', () => { l.when.splice(k, 1); save(); })), !u ? null : u === 'text' ? field(w.is === 'code' ? 'Code' : 'Message', typed('Value', w.v, put, w.is === 'code' ? 'game.lives < 2' : 'hit')) : number(u, w.v, v => { w.v = v; commit('cond' + k); }, { step: u === 'seconds' ? 0.1 : 0.25 })); }),
      note(button('Add condition', () => { l.when.push({ is: 'time', v: 1 }); save(); }, 'plus')), i > 0 ? note(button('Look at it before the others', () => { const a = m.links; a.splice(a.indexOf(l), 1); a.splice(a.indexOf(same[0]), 0, l); save(); }, 'up')) : null, note(button('Delete link', () => { m.links = m.links.filter(k => k !== l); E.link = null; save(); }, 'x'))];
  }
  if (E.state === '*') return [h('h4', {}, 'Any state'), note('A link from here is followed from every state, after their own links. Good for jumping, falling and being hit.')];
  const acts = (o.scripts || []).filter(q => (flat(o) ? /self\.picture\s*=/ : /self\.animate\s*\(/).test(String(S.scene.assets.scripts[q.asset]))).map(q => q.asset);
  return [h('h4', {}, raw(o.name)), acts.length ? note(h('b', { class: 'warn' }, `${acts.join(', ')} also chooses ${flat(o) ? 'pictures' : 'animations'}: take that out of the script, or the two will fight.`)) : null, note(`${m.states.length} states, ${m.links.length} links. Click one to change it.`), note('Speed is how fast it moves on the ground, in units a second. It is measured from where the object is, so it works whoever moves it: a script, a path, or the player.'), note(button('Ready-made again', e => menu(e.clientX, e.clientY, [{ label: 'Replace all the states', run: () => { o.machine = newMachine(o); save(); } }]))), note(button('Remove the state machine', () => { delete o.machine; E.id = null; save(); emit('details'); }, 'x'))];
}
