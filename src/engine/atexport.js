// `on export { }`: code of the scripts that runs once, while the game is being made.
//
// It is run here, in the editor, by a small interpreter that walks the same tree the compiler gets. What it leaves behind is written in the
// project: the values of variables and lists, where objects are, new objects, pictures. None of the code is in the game, so it costs nothing
// there, whatever time it takes here. It works on a copy: the project of the user is never changed.
import { CompileError } from '../compiler/compile.js';
import { parseAteraScript } from '../lang/aterascript.js';
import { apply, normal, rotation } from './meshes.js';
import { meshOf, DEFAULT_SETTINGS } from './bake.js';
import { below, copyTree, localOf, worldOf } from './attach.js';
import { idsOf } from './components.js';
import { STROKES } from './font.js';
import { Picture, FINE, pngOf, base64, decodePng, resize } from './raster.js';
import { PICTURES, PATTERNS, TEXELS, pictureOf, textureOf } from '../sector/textures.js';
import { roomAt, inside } from '../sector/map.js';

const WORD = /\bon\s+export\b/, STEPS = 3e7, TIME = 20000, OBJECTS = 2000, SIDE = 480, R = Math.PI / 180;
/** What only exists in on export, for the compiler to explain it. */
export const ONLY_HERE = ['place', 'seed', 'rgb', 'mix', 'heightAt', 'roomAt', 'newImage', 'newTexture', 'drawRect', 'drawCircle', 'drawLine', 'drawText', 'drawImage', 'drawMap', 'pixelAt'];
const FIELD = { x: 'x', y: 'y', z: 'z', rx: 'rx', ry: 'ry', rz: 'rz', pitch: 'rx', yaw: 'ry', roll: 'rz', sx: 'sx', sy: 'sy', sz: 'sz', visible: 'visible', color: 'color', picture: 'picture' }, MOVES = ['x', 'y', 'z', 'rx', 'ry', 'rz'];
const ROOM = ['floor', 'ceiling', 'light', 'floorColor', 'ceilingColor', 'wallColor'], CAMERA = { x: 'x', y: 'y', z: 'z', yaw: 'yaw', ry: 'yaw', pitch: 'pitch', rx: 'pitch', fov: 'fov', far: 'far' };

/** Something of the scene. In the game it is a number, known only when everything is in its place. */
class Ref { constructor(kind, item) { this.kind = kind; this.item = item; } }
const BREAK = { stop: 'break' }, NEXT = { stop: 'continue' };
const num = v => { if (typeof v === 'number') return v; if (typeof v === 'boolean') return +v; const n = Number(v); return Number.isNaN(n) ? 0 : n; }, isNum = v => typeof v !== 'string' || (v.trim() !== '' && !Number.isNaN(Number(v)));
const yes = v => v instanceof Ref || (typeof v === 'string' ? v !== '' && v !== '0' && v.toLowerCase() !== 'false' : !!v), same = (a, b) => a instanceof Ref || b instanceof Ref ? a?.item === b?.item : isNum(a) && isNum(b) ? num(a) === num(b) : String(a).toLowerCase() === String(b).toLowerCase();
const text = v => v instanceof Ref ? v.item.name : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v), parts = c => [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16)), hexOf = c => '#' + c.slice(0, 3).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** One script of one object: its variables as they are while the export runs. */
class Script {
  constructor(run, level, entry, self, ast) {
    Object.assign(this, { run, level, entry, self, ast, vars: new Map(), fns: new Map() });
    for (const n of ast.body) if (n.type === 'FunctionDeclaration') this.fns.set(n.id.name, n);
      else if (n.type === 'VariableDeclaration') for (const d of n.declarations) this.vars.set(d.id.name, { d, fixed: n.kind === 'const', ready: false, value: 0, changed: false });
  }
  /** A variable gets its first value when somebody looks at it: that can need things that only the game has. */
  variable(name) {
    const v = this.vars.get(name); if (!v || v.ready) return v; v.ready = true; const { d } = v, given = d.prop && this.entry.props?.[name];
    v.value = given !== undefined && given !== '' && given !== false ? given : d.list ? [] : d.init ? this.run.within(this, () => this.run.value(d.init, new Scope(null, this))) : 0; return v;
  }
}
class Scope {
  constructor(up, script) { this.up = up; this.script = script; this.vars = new Map(); }
  find(name) { for (let s = this; s; s = s.up) if (s.vars.has(name)) return s.vars.get(name); return this.script.variable(name); }
}

class Run {
  constructor(project, levels) {
    this.project = project; this.levels = levels; this.steps = 0; this.until = Date.now() + TIME; this.game = new Map(); this.said = []; this.pictures = new Map(); this.trees = new Map(); this.placed = 0; this.r = 1; this.pic = null; this.assets = project.assets;
    this.calls = this.library();
  }
  fail(m, n = this.node) { throw new CompileError(m, this.script?.entry.asset, n); }
  within(script, f) { const was = this.script; this.script = script; const r = f(); this.script = was; return r; }
  tree(name) { if (!this.trees.has(name)) this.trees.set(name, parseAteraScript(String(this.assets.scripts[name]))); return this.trees.get(name); }
  scriptsOf(o) { const { level } = this; if (!level.running.has(o)) level.running.set(o, (o.scripts || []).filter(s => this.assets.scripts?.[s.asset] !== undefined).map(s => new Script(this, level, s, new Ref('object', o), this.tree(s.asset)))); return level.running.get(o); }

  level_(level) {
    this.level = level; level.running = new Map(); const nobody = { name: 'World', scripts: level.scripts || [] };
    for (const o of [nobody, ...level.objects.slice()]) for (const s of this.scriptsOf(o)) for (const h of s.ast.handlers) if (h.type === 'export') this.within(s, () => { this.r = 1; for (const c of o.name + s.entry.asset) this.r = (this.r * 31 + c.charCodeAt(0)) % 2147483646 + 1; this.call(s.fns.get(h.fn), []); });
  }
  /** Now everything is in its place: what variables have is written for the compiler. */
  keep(level) {
    this.level = level; const at = new Map(level.objects.map((o, i) => [o, i + 1])), rooms = new Map((level.map?.rooms || []).map((r, i) => [r, i + 1]));
    this.plain = v => v instanceof Ref ? (v.kind === 'room' ? rooms : at).get(v.item) || 0 : typeof v === 'number' ? Number.isNaN(v) ? 0 : Math.abs(v) < 1e9 ? Math.round(v * 1e6) / 1e6 : Math.max(-1e300, Math.min(1e300, v)) : v;
    for (const list of level.running.values()) for (const s of list) { const made = [...s.vars].filter(([, v]) => v.changed).map(([k, v]) => [k, Array.isArray(v.value) ? v.value.map(this.plain) : this.plain(v.value)]); if (made.length) s.entry.made = Object.fromEntries(made); }
  }

  // ------------------------------------------------------------ instructions
  tick(n) { this.node = n; if (++this.steps % 4096 === 0 && Date.now() > this.until || this.steps > STEPS) this.fail('on export takes too long: is there a loop that never ends?', n); }
  call(f, args) {
    if ((this.deep = (this.deep || 0) + 1) > 400) this.fail(`${f.id.name}() calls itself too many times`, f); const s = new Scope(null, this.script);
    f.params.forEach((p, i) => { const d = p.type === 'AssignmentPattern', id = d ? p.left : p; s.vars.set(id.name, { ready: true, value: i < args.length ? args[i] : d ? this.value(p.right, s) : 0 }); });
    const r = this.block(f.body.body, new Scope(s, this.script)); this.deep--; return r?.stop === 'return' ? r.value : 0;
  }
  block(list, s) { for (const n of list) { const r = this.run_(n, s); if (r) return r; } }
  run_(n, s) {
    this.tick(n);
    switch (n.type) {
      case 'ExpressionStatement': this.value(n.expression, s); return;
      case 'VariableDeclaration': for (const d of n.declarations) { const v = d.init ? this.value(d.init, s) : d.list ? [] : 0; s.vars.set(d.id.name, { ready: true, value: Array.isArray(v) ? v.slice() : v, fixed: n.kind === 'const' }); } return;
      case 'BlockStatement': return this.block(n.body, new Scope(s, s.script));
      case 'IfStatement': return yes(this.value(n.test, s)) ? this.run_(n.consequent, s) : n.alternate ? this.run_(n.alternate, s) : undefined;
      case 'WhileStatement': while (yes(this.value(n.test, s))) { this.tick(n); const r = this.run_(n.body, s); if (r === BREAK) break; if (r && r !== NEXT) return r; } return;
      case 'ForStatement': { const own = new Scope(s, s.script); this.run_(n.init, own); while (yes(this.value(n.test, own))) { this.tick(n); const r = this.run_(n.body, own); if (r === BREAK) break; if (r && r !== NEXT) return r; this.value(n.update, own); } return; }
      case 'ForOfStatement': { const list = this.value(n.right, s); if (!Array.isArray(list)) this.fail('Only lists can be used here: for a in all("Coin") { }', n.right); for (const v of list.slice()) { this.tick(n); const own = new Scope(s, s.script); own.vars.set(n.left.declarations[0].id.name, { ready: true, value: v }); const r = this.run_(n.body, own); if (r === BREAK) break; if (r && r !== NEXT) return r; } return; }
      case 'BreakStatement': return BREAK; case 'ContinueStatement': return NEXT;
      case 'ReturnStatement': return { stop: 'return', value: n.argument ? this.value(n.argument, s) : 0 };
    }
    this.fail('This cannot be used in on export', n);
  }

  // ------------------------------------------------------------ values
  value(n, s) {
    switch (n.type) {
      case 'Literal': return n.value;
      case 'TemplateLiteral': return n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? text(this.value(n.expressions[i], s)) : '')).join('');
      case 'Identifier': {
        const v = s.find(n.name); if (v) return v.value; if (n.name === 'self') return s.script.self.item.id ? s.script.self : this.fail('A script of the world has no object: "self" cannot be used here', n);
        const c = { PI: Math.PI, dt: 0, time: 0, level: this.levels.indexOf(this.level) + 1, levels: this.levels.length }[n.name]; if (c !== undefined) return c; return this.fail(`"${n.name}" does not exist, or only in the game`, n);
      }
      case 'ArrayExpression': return n.elements.map(e => this.value(e, s));
      case 'SequenceExpression': { let v; for (const e of n.expressions) v = this.value(e, s); return v; }
      case 'ConditionalExpression': return this.value(yes(this.value(n.test, s)) ? n.consequent : n.alternate, s);
      case 'LogicalExpression': { const a = this.value(n.left, s); return n.operator === '&&' ? yes(a) && yes(this.value(n.right, s)) : yes(a) || yes(this.value(n.right, s)); }
      case 'UnaryExpression': { const v = this.value(n.argument, s); return n.operator === '!' ? !yes(v) : -num(v); }
      case 'BinaryExpression': return this.sum(n.operator, this.value(n.left, s), this.value(n.right, s), n);
      case 'AssignmentExpression': { const p = this.place(n.left, s), v = this.value(n.right, s); return p.set(n.operator === '=' ? v : this.sum(n.operator.slice(0, -1), p.get(), v, n)); }
      case 'UpdateExpression': { const p = this.place(n.argument, s), v = num(p.get()), w = v + (n.operator === '++' ? 1 : -1); p.set(w); return n.prefix ? w : v; }
      case 'MemberExpression': return this.place(n, s).get();
      case 'CallExpression': return this.callee(n, s);
    }
    this.fail('This cannot be used in on export', n);
  }
  sum(o, a, b, n) {
    switch (o) {
      case '==': return same(a, b); case '!=': return !same(a, b); case '+': if (typeof a === 'string' || typeof b === 'string') return text(a) + text(b);
    }
    if (a instanceof Ref || b instanceof Ref || Array.isArray(a) || Array.isArray(b)) this.fail(`"${o}" needs two numbers`, n); a = num(a); b = num(b);
    switch (o) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a - b * Math.floor(a / b); case '**': return a ** b; case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b; }
    this.fail(`"${o}" cannot be used in on export`, n);
  }
  /** Something that can be read and written. */
  place(n, s) {
    if (n.type === 'Identifier') {
      if (/^after\d+\$t$/.test(n.name)) this.fail('Nothing can happen later in on export: no time passes there', n);
      const v = s.find(n.name); if (!v) return { get: () => this.value(n, s), set: () => this.fail(`"${n.name}" cannot be changed here`, n) };
      return { get: () => v.value, set: x => { if (v.fixed) this.fail(`"${n.name}" is a constant and cannot be changed`, n); if (Array.isArray(v.value) || Array.isArray(x)) this.fail(`"${n.name}": a whole list cannot be replaced. Use ${n.name}.length = 0 and push()`, n); v.changed = true; return v.value = x; } };
    }
    const { object: o, property: p } = n;
    if (o.type === 'Identifier' && !s.find(o.name)) {
      if (o.name === 'game') return { get: () => this.game.get(p.name) ?? 0, set: x => { if (Array.isArray(x)) this.fail(`game.${p.name} cannot be a list: declare it in a script, and read it with $Name.list`, n); this.game.set(p.name, x); return x; } };
      if (o.name === 'camera' && CAMERA[p.name]) { const c = this.level.settings.camera ||= {}, k = CAMERA[p.name]; return { get: () => c[k] ?? DEFAULT_SETTINGS.camera[k], set: x => c[k] = num(x) }; }
      if (!['self', 'other'].includes(o.name)) this.fail(`"${o.name}.${p.name || ''}" exists only while the game is running, not in on export`, n);
    }
    // a list belongs to its variable: what changes in it has to reach the game
    const owner = this.owner(o, s), v = owner ? owner.value : this.value(o, s);
    if (Array.isArray(v)) {
      if (!n.computed) { if (p.name === 'length') return { get: () => v.length, set: x => { if (num(x) !== 0) this.fail('Only list.length = 0 is supported', n); v.length = 0; if (owner) owner.changed = true; return 0; } }; this.fail(`Lists do not have ".${p.name}"`, n); }
      const i = Math.floor(num(this.value(p, s)));
      return { get: () => v[i] ?? '', set: x => { if (i < 0 || i >= v.length) this.fail(`There is no place ${i} in this list: it has ${v.length} item${v.length === 1 ? '' : 's'}, from 0`, n); if (Array.isArray(x)) this.fail('A list cannot be inside another one', n); if (owner) owner.changed = true; return v[i] = x; } };
    }
    if (typeof v === 'string') { if (n.computed) { const i = Math.floor(num(this.value(p, s))); return { get: () => v[i] ?? '', set: () => this.fail('A letter of a text cannot be changed', n) }; } if (p.name === 'length') return { get: () => v.length, set: () => this.fail('This cannot be changed', n) }; }
    if (!(v instanceof Ref)) this.fail(`This is not an object, so it has no ".${p.name || '['}"`, n);
    return v.kind === 'room' ? this.roomPart(v.item, p.name, n) : this.part(v.item, p.name, n);
  }
  /** The variable that has this list, if there is one. */
  owner(n, s) {
    if (n.type === 'Identifier') { const v = s.find(n.name); return v && Array.isArray(v.value) ? v : null; }
    if (n.type !== 'MemberExpression' || n.computed || (n.object.type === 'Identifier' && ['game', 'camera', 'mouse', 'sky', 'cloud', 'stats'].includes(n.object.name) && !s.find(n.object.name))) return null;
    const o = this.value(n.object, s); if (!(o instanceof Ref) || o.kind !== 'object') return null; const v = this.shared(o.item, n.property.name); return v && Array.isArray(v.value) ? v : null;
  }
  shared(o, name) { for (const s of this.scriptsOf(o)) { const v = s.variable(name); if (v) return v; } return null; }
  roomPart(r, k, n) { if (!ROOM.includes(k)) this.fail(`Rooms do not have ".${k}" in on export: ${ROOM.join(', ')}`, n); return { get: () => r[k], set: x => { this.level.seen = null; return r[k] = /Color$/.test(k) ? this.color(x, n) : num(x); } }; }
  part(o, k, n) {
    const f = FIELD[k];
    if (f) return { get: () => f === 'visible' ? o.visible !== false : o[f] ?? (/^s[xyz]$/.test(f) ? 1 : f === 'color' ? '#c8c8c8' : f === 'picture' ? '' : 0), set: x => { if (MOVES.includes(f)) this.move(o, { [f]: num(x) }); else { o[f] = f === 'visible' ? yes(x) : f === 'color' ? this.color(x, n) : f === 'picture' ? this.pictureName(x, n) : num(x); if (f === 'color' && o.texture && o.texture !== 'plain') delete o.texture; } return x; } };
    if (k === 'scale') return { get: () => o.sx ?? 1, set: x => { o.sx = o.sy = o.sz = num(x); return x; } };
    if (k === 'intensity' && o.light) return { get: () => o.light.intensity ?? 1, set: x => { o.light.intensity = num(x); return x; } };
    const own = o.vars?.find(v => v.name === k); if (own) return { get: () => own.value, set: x => own.value = typeof own.value === 'number' ? num(x) : x };
    const v = this.shared(o, k); if (v) return { get: () => v.value, set: x => { if (v.fixed) this.fail(`"${k}" is a constant and cannot be changed`, n); v.changed = true; return v.value = x; } };
    return this.fail(`"${o.name}" has no ".${k}" in on export`, n);
  }
  color(x, n) { if (typeof x !== 'string' || !/^#[0-9a-f]{6}$/i.test(x)) this.fail('This needs a color, like #ff8800 or rgb(255, 128, 0)', n); return x.toLowerCase(); }
  pictureName(x, n) { if (x !== 'none' && x !== '' && !PICTURES[x] && !this.assets.images[x] && !this.pictures.has(x)) this.fail(`There is no picture called "${x}"`, n); return x; }
  /** An object goes somewhere, with what is attached to it. */
  move(o, to) { const kids = below(this.level.objects, o.id), l = kids.map(k => localOf(o, k)); Object.assign(o, to); kids.forEach((k, i) => Object.assign(k, worldOf(o, l[i]))); }

  // ------------------------------------------------------------ functions
  callee(n, s) {
    const c = n.callee, args = () => n.arguments.map(a => this.value(a, s));
    if (c.type === 'Identifier') {
      const f = s.script.fns.get(c.name); if (f) { const a = args(), v = this.call(f, a); this.node = n; return v; }
      const lib = Object.hasOwn(this.calls, c.name) && this.calls[c.name]; if (!lib) this.fail(`${{ $send: 'send', $become: 'become' }[c.name] || c.name + '()'} works only while the game is running, not in on export`, n); const a = args(); this.node = n; return lib(...a) ?? 0;
    }
    const o = c.object, m = c.property.name; if (o.type === 'Identifier' && !s.find(o.name) && !['self', 'other'].includes(o.name)) this.fail(`${o.name}.${m}() works only while the game is running, not in on export`, n);
    if (o.type === 'CallExpression' && o.callee.name === 'Array' && m === 'fill') { const [k, v] = [num(this.value(o.arguments[0], s)), this.value(n.arguments[0], s)]; if (!(k >= 0 && k <= 200000)) this.fail('A list in Scratch can have at most 200000 items', n); return Array(Math.floor(k)).fill(v); }
    const owner = this.owner(o, s), v = owner ? owner.value : this.value(o, s), a = args(); this.node = n;
    if (Array.isArray(v)) {
      const changed = () => { if (owner) owner.changed = true; if (a.some(Array.isArray)) this.fail('A list cannot be inside another one', n); if (v.length + a.length > 200000) this.fail('A list in Scratch can have at most 200000 items', n); };
      switch (m) {
        case 'push': changed(); return v.push(...a); case 'unshift': changed(); return v.unshift(...a); case 'pop': changed(); return v.pop() ?? ''; case 'shift': changed(); return v.shift() ?? ''; case 'includes': return v.some(x => same(x, a[0])); case 'indexOf': return v.findIndex(x => same(x, a[0]));
        case 'join': return v.map(text).join(a[0] ?? ''); case 'fill': changed(); v.fill(a[0]); return 0; case 'splice': changed(); v.splice(num(a[0]), a.length > 1 ? num(a[1]) : 1, ...a.slice(2)); return 0;
      }
      this.fail(`Lists do not have ".${m}()"`, n);
    }
    if (!(v instanceof Ref) || v.kind !== 'object') this.fail(`".${m}()" needs an object`, n); const q = v.item;
    switch (m) {
      case 'hide': q.visible = false; return 0; case 'show': q.visible = true; return 0;
      case 'destroy': { const gone = new Set([q, ...below(this.level.objects, q.id)]); this.level.objects = this.level.objects.filter(x => !gone.has(x)); return 0; }
      case 'distanceTo': { const t = a.length === 3 ? { x: a[0], y: a[1], z: a[2] } : a[0]?.item; if (!t) this.fail('distanceTo() needs an object', n); return Math.hypot(q.x - t.x, q.y - t.y, q.z - t.z); }
      case 'lookAt': { if (a.length !== 3) this.fail('lookAt() needs a point, like $Player.pos', n); const [x, y, z] = [a[0] - q.x, a[1] - q.y, a[2] - q.z]; this.move(q, { ry: Math.atan2(x, z) / R, rx: this.level.type === 'sector' ? 0 : Math.atan2(y, Math.hypot(x, z)) / R }); return 0; }
      case 'forward': case 'right': { const y = (q.ry || 0) * R, d = num(a[0]); this.move(q, m === 'forward' ? { x: q.x + Math.sin(y) * d, z: q.z + Math.cos(y) * d } : { x: q.x + Math.cos(y) * d, z: q.z - Math.sin(y) * d }); return 0; }
      case 'part': { const k = below(this.level.objects, q.id).find(x => x.name === a[0]); return k ? new Ref('object', k) : this.fail(`Nothing called "${a[0]}" is attached to "${q.name}"`, n); }
    }
    this.fail(`.${m}() works only while the game is running, not in on export`, n);
  }
  library() {
    const need = (name, n, what) => (...a) => { if (a.length < n) this.fail(`${name}() needs ${what}`); }, one = f => v => f(num(v)), many = f => (...a) => f(...a.map(num)), next = () => (this.r = this.r * 48271 % 2147483647) / 2147483647;
    const ref = o => new Ref('object', o), canvas = () => this.pic?.c || this.fail('Start with newImage("Name", width, height) or newTexture("Name")'), col = c => parts(this.color(c ?? '#ffffff')), tagged = tag => idsOf(this.level, tag).map(i => ref(this.level.objects[i - 1]));
    const start = (name, w, h, back, kind) => {
      if (typeof name !== 'string' || !name.trim()) this.fail('The picture needs a name in quotes'); if (PICTURES[name] || PATTERNS[name] || ['none', 'button'].includes(name) || this.assets.images[name] || this.assets.textures[name]) this.fail(`The project already has something called "${name}": choose another name`);
      [w, h] = [Math.round(num(w)), Math.round(num(h))]; if (!(w >= 1 && h >= 1 && w <= SIDE && h <= SIDE)) this.fail(`The sides of a picture go from 1 to ${SIDE} pixels`); const c = new Picture(w, h); if (back !== undefined) c.poly([[0, 0], [w, 0], [w, h], [0, h]], col(back)); this.pic = { name, kind, c }; this.pictures.set(name, this.pic); return 0;
    };
    const flat = f => { const a = this.level.type === 'sector'; if (!a) this.fail(`${f}() is for Sector 3D`); return this.level.map.rooms; };
    return {
      sin: one(v => Math.sin(v * R)), cos: one(v => Math.cos(v * R)), tan: one(v => Math.tan(v * R)), asin: one(v => Math.asin(v) / R), acos: one(v => Math.acos(v) / R), atan: one(v => Math.atan(v) / R), atan2: many((y, x) => Math.atan2(y, x) / R),
      abs: one(Math.abs), floor: one(Math.floor), ceil: one(Math.ceil), round: one(Math.round), sqrt: one(Math.sqrt), sign: one(Math.sign), exp: one(Math.exp), min: many(Math.min), max: many(Math.max), pow: many(Math.pow), clamp: many((v, a, b) => Math.min(b, Math.max(a, v))), lerp: many((a, b, t) => a + (b - a) * t),
      random: (a = 0, b = 1) => num(a) + next() * (num(b) - num(a)), randomInt: (a, b) => Math.floor(num(a) + next() * (num(b) - num(a) + 1)), seed: v => { this.r = Math.abs(Math.floor(num(v) * 7919 + 1)) % 2147483646 + 1; for (let i = 0; i < 3; i++) next(); return 0; },
      log: v => { if (this.said.length < 200) this.said.push({ unit: this.script.entry.asset, text: Array.isArray(v) ? v.map(text).join(', ') : text(v) }); return 0; },
      $ref: name => { const o = this.level.objects.find(o => o.name === name); return o ? ref(o) : this.fail(`There is no object called "${name}" in the scene`); }, all: tag => tagged(tag), count: tag => tagged(tag).filter(r => r.item.visible !== false).length,
      place: (what, ...a) => {
        const o = what instanceof Ref ? what.item : this.level.objects.find(o => o.name === what); if (!o) this.fail(`There is no object called "${what}" in the scene`); if (a.length !== 3 && a.length !== 4) this.fail('place() needs a name, a position and, if you want, a direction: place("Tree", (3, 0, 5), 90)');
        const all = this.level.objects, tree = [o, ...below(all, o.id)]; this.placed += tree.length; if (this.placed > OBJECTS) this.fail(`on export can add at most ${OBJECTS} objects`);
        const k = this.placed, made = copyTree(tree, q => `${q.id}~e${k}`), base = o.name.replace(/[ _-]?\d+$/, '') || o.name, names = this.level.names ||= new Map(), taken = new Set(all.map(q => q.name)); let i = names.get(base) || 2; while (taken.has(`${base} ${i}`)) i++; names.set(base, i + 1);
        const [root] = made; root.name = `${base} ${i}`; root.madeBy = 'export'; for (const q of made) { q.visible = true; for (const s of q.scripts || []) delete s.made; } delete root.parent; all.push(...made); this.move(root, { x: num(a[0]), y: num(a[1]), z: num(a[2]), ...(a.length > 3 && { ry: num(a[3]) }) }); return ref(root);
      },
      heightAt: (x, z) => {
        x = num(x); z = num(z); if (this.level.type === 'sector') { const r = this.level.map.rooms, i = roomAt(r, x, z); return i < 0 ? 0 : r[i].floor; }
        let best = null; for (const o of this.level.objects) if (o.solid && o.mobility !== 'movable' && o.visible !== false) for (const t of this.shape(o)) { const y = over(t, x, z); if (y !== null && (best === null || y > best)) best = y; } return best ?? 0;
      },
      room: name => { const r = flat('room').find(r => r.name === name); return r ? new Ref('room', r) : this.fail(`There is no room called "${name}" in the map`); }, roomAt: (x, z) => { const l = flat('roomAt'), i = roomAt(l, num(x), num(z)); return i < 0 ? 0 : new Ref('room', l[i]); },
      rgb: (r, g, b) => hexOf([num(r), num(g), num(b)]), mix: (a, b, t) => { const [p, q] = [col(a), col(b)]; return hexOf(p.map((v, k) => v + (q[k] - v) * num(t))); },
      newImage: (name, w, h, back) => start(name, w, h ?? w, back, 'image'), newTexture: (name, back) => start(name, TEXELS, TEXELS, back ?? '#808080', 'texture'),
      drawRect: (x, y, w, h, c) => { const C = canvas(); [x, y, w, h] = [x, y, w, h].map(num); C.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], col(c)); }, drawCircle: (x, y, r, c) => { canvas().disc(num(x), num(y), num(r), col(c)); },
      drawLine: (x0, y0, x1, y1, w = 1, c) => { canvas().stroke(num(x0), num(y0), num(x1), num(y1), num(w), col(c)); },
      drawText: (t, x, y, size = 12, c) => { const C = canvas(), k = num(size) / 6, color = col(c); [...text(t).toUpperCase()].forEach((ch, i) => { for (const p of (STROKES[ch] || '').split(' ')) for (let j = 0; j + 1 < p.length; j += 2) { const at = q => [num(x) + (i * 6 + +p[q]) * k, num(y) + +p[q + 1] * k], b = at(j), a = j ? at(j - 2) : b; if (j || p.length === 2) C.stroke(...a, ...b, k * 0.9, color); } }); },
      drawImage: (name, x, y, w, h) => {
        const C = canvas(), own = this.assets.images[name], made = this.pictures.get(name), P = PICTURES[name], T = !own && !P && !made && textureOf(this.assets, name); let c, w0, h0; if (made?.c === C) this.fail('A picture cannot be drawn on itself');
        if (made) { [w0, h0] = [made.c.w, made.c.h]; c = { format: 'png', data: pngOf(made.c.small()) }; } else if (own) { [w0, h0] = [own.w, own.h]; c = { format: own.format, data: Uint8Array.from(atob(own.data), v => v.charCodeAt(0)) }; } else if (P) { [w0, h0] = [100, P.h]; c = pictureOf(name); }
        else if (T) { [w0, h0] = [TEXELS, TEXELS]; const px = new Uint8Array(TEXELS * TEXELS * 4), base = [168, 152, 136]; for (let i = 0; i < TEXELS * TEXELS; i++) { const v = T.frames[0](i % TEXELS, Math.floor(i / TEXELS)); px.set([...(typeof v === 'string' ? parts(v) : base.map(b => Math.min(255, b * v))), 255], i * 4); } c = { format: 'png', data: pngOf({ w: TEXELS, h: TEXELS, px }) }; }
        else this.fail(`There is no picture or texture called "${name}"`); w = w === undefined ? w0 : num(w); h = h === undefined ? w * h0 / w0 : num(h); try { C.put(c, num(x), num(y), w, h, w0, h0); } catch (e) { this.fail(`"${name}": ${e.message}`); }
      },
      drawMap: (x, z, size, top) => { if (size === undefined) this.fail('drawMap() needs the middle of what is seen and how wide it is: drawMap(0, 0, 60)'); this.map(canvas(), num(x), num(z), num(size), top === undefined ? Infinity : num(top)); },
      pixelAt: (x, y) => { const C = canvas(), X = Math.floor(num(x)), Y = C.h - 1 - Math.floor(num(y)); if (X < 0 || Y < 0 || X >= C.w || Y >= C.h) return ''; const i = (Y * FINE * C.W + X * FINE) * 4; return C.px[i + 3] < 128 ? '' : hexOf([...C.px.subarray(i, i + 3)]); }
    };
  }

  // ------------------------------------------------------------ the scene from above
  /** Triangles of an object in the world: [[a, b, c], color] */
  shape(o) {
    const key = [o.mesh, o.x, o.y, o.z, o.rx, o.ry, o.rz, o.sx, o.sy, o.sz, o.color, o.texture].join(), known = (this.shapes ||= new WeakMap()).get(o); if (known?.key === key) return known.out;
    const m = meshOf(this.level, o.mesh), r = rotation(o.rx || 0, o.ry || 0, o.rz || 0), v = m.verts.map(p => { const q = apply(r, [p[0] * (o.sx ?? 1), p[1] * (o.sy ?? 1), p[2] * (o.sz ?? 1)]); return [q[0] + (o.x || 0), q[1] + (o.y || 0), q[2] + (o.z || 0)]; }), out = [], base = parts(o.color || '#c8c8c8'), T = o.texture && o.texture !== 'plain' && textureOf(this.assets, o.texture, true); let mean = null;
    if (T) { const s = [0, 0, 0]; for (let i = 0; i < 256; i++) { const c = T.frames[0](i % 16 * 2, (i >> 4) * 2), q = typeof c === 'string' ? parts(c) : base.map(b => b * c); q.forEach((x, k) => { s[k] += x / 256; }); } mean = s; }
    for (const f of m.faces) { const n = normal(v, f.v), flip = (o.sx ?? 1) * (o.sy ?? 1) * (o.sz ?? 1) < 0 ? -1 : 1, up = n[1] * flip; if (up < 0.02) continue; const c = (mean || (f.color && !o.overrideColor ? parts(f.color) : base)).map(x => o.glow ? x : x * (0.55 + 0.45 * up)); for (let i = 1; i + 1 < f.v.length; i++) out.push([v[f.v[0]], v[f.v[i]], v[f.v[i + 1]], c]); }
    this.shapes.set(o, { key, out }); return out;
  }
  map(C, x, z, size, top) {
    if (!(size > 0)) this.fail('The third number of drawMap() is how wide the map is, in units of the world'); const k = size / C.w, X = u => x + (u - C.w / 2) * k, Z = v => z + (v - C.h / 2) * k;
    if (this.level.type === 'sector') {
      const { rooms } = this.level.map, shut = r => r.ceiling - r.floor < 0.1, at = (u, v) => roomAt(rooms, X(u), Z(v)), d = 0.75;
      C.each((u, v) => { const i = at(u, v); if (i < 0) return null; const r = rooms[i], near = [at(u - d, v), at(u + d, v), at(u, v - d), at(u, v + d)]; if (shut(r) || near.some(j => j < 0)) return parts(r.wallColor || '#a08470').map(c => Math.min(255, c * 1.25)); const step = near.some(j => rooms[j].floor < r.floor - 0.05); return parts(r.floorColor || '#6b5f50').map(c => Math.min(255, c * (0.55 + 0.45 * (r.light ?? 1)) * (step ? 1.5 : 1))); }); return;
    }
    // each point shows the highest thing that is there
    const { W, H } = C, deep = new Float64Array(W * H).fill(-Infinity), U = p => ((p[0] - x) / k + C.w / 2) * FINE, V = p => (C.h / 2 - (p[2] - z) / k) * FINE;
    for (const o of this.level.objects) if (o.mesh !== 'sprite' && !o.light && !o.particles && !o.zone && o.mobility !== 'movable' && o.visible !== false && !o.scripts?.length) for (const [a, b, c, color] of this.shape(o)) {
      if (Math.min(a[1], b[1], c[1]) > top) continue; const [ax, ay, bx, by, cx, cy] = [U(a), V(a), U(b), V(b), U(c), V(c)], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-9) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); j < Math.min(H, Math.max(ay, by, cy) + 0.5); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); i < Math.min(W, Math.max(ax, bx, cx) + 0.5); i++) {
        const px = i + 0.5, py = j + 0.5, s = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, t = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, r = 1 - s - t; if (s < 0 || t < 0 || r < 0) continue; const y = a[1] * s + b[1] * t + c[1] * r, q = j * W + i; if (y > top || y <= deep[q]) continue; deep[q] = y; C.px.set([color[0], color[1], color[2], 255], q * 4);
      }
    }
  }
}
/** How high the triangle is above a point of the ground, or null. */
function over([a, b, c], x, z) { const d = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]); if (Math.abs(d) < 1e-12) return null; const s = ((b[0] - x) * (c[2] - z) - (b[2] - z) * (c[0] - x)) / d, t = ((c[0] - x) * (a[2] - z) - (c[2] - z) * (a[0] - x)) / d, r = 1 - s - t; return s < -1e-9 || t < -1e-9 || r < -1e-9 ? null : a[1] * s + b[1] * t + c[1] * r; }
/** A picture as importing one gives it. */
function assetOf({ kind, c, by }) {
  const p = c.small(); if (kind === 'image') return { data: base64(pngOf(p)), format: 'png', w: p.w, h: p.h, made: by };
  const px = Array.from({ length: p.w * p.h }, (_, i) => [...p.px.subarray(i * 4, i * 4 + 3)]); return { size: 2, pixels: px.map(hexOf), made: by };
}

let last = [];
/** Pictures that a script made the last time, and that are in the project only to be chosen in the editor. */
const mine = l => Object.fromEntries(Object.entries(l || {}).filter(([, a]) => !a.made));
/**
 * Runs what scripts want to do at export.
 * @param levels the levels as separate scenes  @returns { project, levels, game: values of game.*, said: what log() wrote, images, textures, placed }
 */
export function atExport(project, levels) {
  const A = project.assets || {}, used = Object.values(A.scripts || {}).some(s => WORD.test(s)), old = [A.images, A.textures].some(l => Object.values(l || {}).some(a => a.made)); if (!used && !old) return { project, levels, game: {}, said: [], images: {}, textures: {}, placed: 0 };
  const assets = { ...A, images: mine(A.images), textures: mine(A.textures) }, key = JSON.stringify([levels.map(l => [l.objects, l.map, l.settings, l.scripts]), assets.scripts, assets.meshes, assets.images, assets.textures]), known = last.find(e => e.key === key); if (known) return finish(known.r);
  const own = levels.map(l => ({ ...l, assets, objects: structuredClone(l.objects), settings: structuredClone(l.settings || {}), ...(l.map && { map: structuredClone(l.map) }), scripts: structuredClone(l.scripts || []) })), run = new Run({ ...project, assets }, own);
  const images = {}, textures = {};
  own.forEach((l, i) => { try { run.level_(l); } catch (e) { if (own.length > 1) e.level = i; throw e; } }); own.forEach(l => run.keep(l));
  const said = run.said, game = Object.fromEntries([...run.game].map(([k, v]) => [k, v instanceof Ref ? 0 : run.plain(v)]));
  for (const [name, p] of run.pictures) (p.kind === 'image' ? images : textures)[name] = assetOf({ ...p, by: true });
  const r = { own: own.map(({ running, names, seen, ...l }) => l), game, said, images, textures, placed: run.placed }; last = [{ key, r }, ...last].slice(0, 3); return finish(r);

  function finish(r) { const all = { ...A, images: { ...mine(A.images), ...r.images }, textures: { ...mine(A.textures), ...r.textures } }; return { ...r, project: { ...project, assets: all }, levels: r.own.map((l, i) => ({ ...levels[i], ...l, assets: all })) }; }
}
/** The code of a script without what ran at export, with the values that it left. used: is this name in some other script? */
export function without(ast, made, used) {
  const first = ast.handlers.filter(h => h.type === 'export').map(h => h.fn);
  if (first.length) { // the functions that only on export needed go away with it
    ast.handlers = ast.handlers.filter(h => h.type !== 'export'); const fns = new Map(ast.body.filter(n => n.type === 'FunctionDeclaration').map(n => [n.id.name, n]));
    const reach = (seen, n) => { if (!n || typeof n !== 'object') return seen; if (Array.isArray(n)) { n.forEach(x => reach(seen, x)); return seen; } if (n.type === 'CallExpression' && fns.has(n.callee.name) && !seen.has(n.callee.name)) { seen.add(n.callee.name); reach(seen, fns.get(n.callee.name).body); } for (const k in n) if (k !== 'loc') reach(seen, n[k]); return seen; };
    const gone = new Set(first); for (const f of first) reach(gone, fns.get(f).body); const stay = new Set([...ast.handlers, ...ast.timers, ...ast.waits].map(h => h.fn)); for (const f of [...stay]) reach(stay, fns.get(f)?.body); for (const f of fns.keys()) if (!gone.has(f)) { stay.add(f); reach(stay, fns.get(f).body); }
    ast.body = ast.body.filter(n => !(n.type === 'FunctionDeclaration' && gone.has(n.id.name) && !stay.has(n.id.name)));
  }
  if (!made) return ast; const names = new Set(), look = (n, top) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(x => look(x, top)); if (n.type === 'Identifier') names.add(n.name); for (const k in n) if (k !== 'loc' && !(top && n.type === 'VariableDeclarator' && k === 'id')) look(n[k], top && n.type === 'VariableDeclaration'); };
  for (const n of ast.body) look(n, true); look(ast.handlers); const lit = (v, d) => ({ type: 'Literal', value: v, start: d.start, end: d.end, loc: d.loc });
  for (const n of ast.body) if (n.type === 'VariableDeclaration') n.declarations = n.declarations.filter(d => { const k = d.id.name; if (!Object.hasOwn(made, k)) return true; if (!names.has(k) && !used(k.split('$')[0])) return false; const v = made[k]; d.init = Array.isArray(v) ? { type: 'ArrayExpression', elements: v.map(x => lit(x, d)), start: d.start, end: d.end, loc: d.loc } : lit(v, d); return true; });
  ast.body = ast.body.filter(n => n.type !== 'VariableDeclaration' || n.declarations.length); return ast;
}
