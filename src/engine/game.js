// Scene + AteraScript → Scratch project.
import { parse as parseJs } from 'acorn';
import { Compiler, CompileError } from '../compiler/compile.js';
import * as B from '../compiler/ir.js';
import { buildProject, packSb3, svgAsset } from '../compiler/sb3.js';
import { parseAteraScript } from '../lang/aterascript.js';
import { Baker, realTime } from './bake.js';
import { buildFont } from './font.js';
import { Hud } from './hud.js';
import { withCopies } from './spawn.js';
import runtime from './runtime.js';
import { SectorBaker } from '../sector/bake.js';
import sectorRuntime from '../sector/runtime.js';

export { CompileError };
const pen = (op, i) => B.stack('pen_' + op, i);
const HUGE = B.reporter('operator_divide', { NUM1: 1, NUM2: 0 }, {}); // infinite size: no stage fencing
const LATE = ['ramp', 'sky', 'lStep', 'lGain', 'lMax']; // filled once every color used by scripts is known
const at = (l, i) => B.item(l, i);
const KEYS = { left: 'left arrow', right: 'right arrow', up: 'up arrow', down: 'down arrow', arrowleft: 'left arrow', arrowright: 'right arrow', arrowup: 'up arrow', arrowdown: 'down arrow' };

/** Objects matching a tag: same tag, same name, or numbered copies ("Coin 1", "Coin_2"). */
export const idsOf = (scene, tag) => scene.objects.map((o, i) => [o, i + 1]).filter(([o]) => o.tag === tag || o.name === tag || (o.name.startsWith(tag) && /^[ _-]?\d+$/.test(o.name.slice(tag.length)))).map(([, i]) => i);

function makeApi(scene, baker, S) {
  const rooms = scene.type === 'sector' ? scene.map?.rooms || [] : null;
  const str = (cx, n, what) => { if (n?.type !== 'Literal' || typeof n.value !== 'string') cx.fail(`${what} must be written directly in quotes`, n); return n.value; };
  const color = (cx, e) => typeof e === 'string' && /^#[0-9a-f]{6}$/i.test(e) ? e : e;
  const move = (cx, o) => { if (typeof o === 'number') { if (!realTime(scene.objects[o - 1] || {}) && !S.promoted.has(o)) S.request.add(o); } else S.anyMoved = true; };
  /** Call an engine function with user arguments. */
  const rt = (name, type, opt = {}) => ({
    type,
    fn(cx, args, n, want) {
      const f = cx.globals.get(name);
      const need = f.params.length, have = args.length;
      if (have > need || have < need - (opt.defaults?.length || 0)) cx.fail(`${opt.label || name}() needs ${need} values${opt.hint ? ': ' + opt.hint : ''}`, n);
      const es = cx.many(args);
      for (let k = have; k < need; k++) es.push(opt.defaults[k - (need - opt.defaults.length)]);
      if (opt.color) for (const k of opt.color) es[k] = color(cx, es[k]);
      f.used = true;
      cx.emit(B.call(cx.procOf(f), es));
      return want && f.ret ? cx.spill(B.V(cx.retSlot(f))) : '';
    }
  });
  const { hud } = S, ir = e => ({ type: '_', ir: e });
  const texts = rt('hudText', null, { label: 'text', hint: 'text(value, x, y, size, color)', defaults: [14, '#ffffff'], color: [4] }), rects = rt('hudRect', null, { label: 'rect', hint: 'rect(x, y, width, height, color)', color: [4] });
  const bars = rt('hudBar', null, { label: 'bar', hint: 'bar(x, y, width, height, value 0..1, color, background)', defaults: ['#222222'], color: [5, 6] }), steps = rt('hudBarStep'), same = rt('hudSame'), moving = rt('hudMoving');
  const copies = rt('spawnCopy', 'num', { label: 'spawn' });
  const hexOf = n => n?.type === 'Literal' && /^#[0-9a-f]{6}$/i.test(n.value) ? n.value.toLowerCase() : null;
  const numOf = n => n?.type === 'Literal' && typeof n.value === 'number' ? n.value : n?.type === 'UnaryExpression' && n.operator === '-' ? -numOf(n.argument) : NaN;
  const put = (cx, k, text, x, y, size) => ([x, y, size].every(B.isLit) ? same : moving).fn(cx, [k, text, x, y, size].map(ir), null, false);
  const method = (name, type, opt = {}) => {
    const r = rt(name, type, opt);
    return { type, fn(cx, obj, args, n, want) { if (opt.moves) move(cx, cx.expr(obj)); return r.fn(cx, [obj, ...args], n, want); } };
  };
  const prop = (list, opt = {}) => ({ list, type: opt.type || 'num', readonly: opt.readonly, set: opt.moves ? (cx, o, v) => { move(cx, o); cx.emit(B.setItem(list, o, v)); } : undefined });
  const op1 = (f, type) => ({ type, fn: (cx, a, n) => { if (a.length !== 1) cx.fail('One value expected', n); return f(cx.expr(a[0])); } });
  const mathFn = name => ({ fn: (cx, a, n) => cx.math(name, a, n) });
  const trig = name => op1(e => B.mathop(name, e));
  const keyOf = (cx, a) => { const k = cx.expr(a[0]); return typeof k === 'string' ? KEYS[k.toLowerCase()] || k.toLowerCase() : k; };
  const soundOf = (cx, a) => { const s = str(cx, a[0], 'The sound name'); if (!scene.assets?.sounds?.[s]) cx.fail(`Sound "${s}" does not exist: import it in the Content Browser`, a[0]); return s; };
  const ref = (cx, a, n) => { const name = str(cx, a[0], 'The object name'); const i = scene.objects.findIndex(o => o.name === name); if (i < 0) cx.fail(`There is no object called "${name}" in the scene`, n); return i + 1; };
  const setColor = (cx, o, n) => {
    if (rooms) cx.fail('Things in a map are pictures: change object.picture instead of the color', n);
    if (n.type === 'ConditionalExpression') {
      const c = cx.test(n.test);
      const [, x] = cx.capture(() => setColor(cx, o, n.consequent)), [, y] = cx.capture(() => setColor(cx, o, n.alternate));
      return cx.emit(B.ifElse(c, x, y));
    }
    const v = cx.expr(n);
    if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) cx.fail('Colors must be written directly, like #ff8800 (or come from a prop): the engine prepares their shades in advance', n);
    move(cx, o);
    if (typeof o === 'number' && scene.objects[o - 1]?.light) return cx.emit(B.setItem('oLC', o, baker.lampColor(v)));
    cx.emit(B.setItem('oMat', o, baker.material(v) + baker.mid));
  };
  const intrinsics = {
    $at: { fn: (cx, a) => { const L = cx.listOf(a[0]); if (!L) cx.fail('Not a list: ' + a[0].name, a[0]); return at(L.list, cx.expr(a[1])); } },
    $put: { fn: (cx, a) => { const L = cx.listOf(a[0]); const [i, v] = cx.many([a[1], a[2]]); cx.emit(B.setItem(L.list, i, v)); } },
    $sin: trig('sin'), $cos: trig('cos'), $tan: trig('tan'),
    $atan2: { fn: (cx, a) => cx.atan2(a) },
    $goto: { fn: (cx, a) => { const [x, y] = cx.many(a); cx.emit(B.stack('motion_gotoxy', { X: x, Y: y })); } },
    $down: { fn: cx => { cx.emit(pen('penDown')); } }, $up: { fn: cx => { cx.emit(pen('penUp')); } }, $clear: { fn: cx => { cx.emit(pen('clear')); } },
    $size: { fn: (cx, a) => { cx.emit(pen('setPenSizeTo', { SIZE: cx.expr(a[0]) })); } },
    // the "set pen color to" block fed with a reporter: takes a decimal RGB number
    $color: { fn: (cx, a) => { cx.emit(pen('setPenColorToColor', { COLOR: cx.expr(a[0]) })); } },
    $costume: { fn: (cx, a) => { cx.emit(B.stack('looks_switchcostumeto', { COSTUME: cx.expr(a[0]) })); } },
    $scale: { fn: (cx, a) => { cx.emit(B.stack('looks_setsizeto', { SIZE: a[0].type === 'BinaryExpression' && a[0].right.value === 0 ? HUGE : cx.expr(a[0]) })); } },
    $bright: { fn: (cx, a) => { cx.emit(B.stack('looks_seteffectto', { VALUE: cx.expr(a[0]) }, { EFFECT: 'BRIGHTNESS' })); } },
    $ghost: { fn: (cx, a) => { cx.emit(B.stack('looks_seteffectto', { VALUE: cx.expr(a[0]) }, { EFFECT: 'GHOST' })); } },
    $stamp: { fn: cx => { cx.emit(pen('stamp')); } },
    $hudChanged: { fn: cx => { cx.emit(B.stack('event_broadcast', { BROADCAST_INPUT: 'hud' })); } },
    $ms: { fn: () => B.mul(B.sub(B.reporter('sensing_dayssince2000', {}, {}), B.V('clock')), 86400000) }, // since the start of the frame
    $len: { fn: (cx, a) => B.strlen(cx.expr(a[0])) },
    $letter: { type: 'str', fn: (cx, a) => { const [s, i] = cx.many(a); return B.letter(s, i); } },
    $indexOf: { fn: (cx, a) => B.listIndex(cx.listOf(a[0]).list, cx.expr(a[1])) }
  };
  const setPicture = (cx, o, n) => {
    if (n.type === 'ConditionalExpression') { const c = cx.test(n.test), [, x] = cx.capture(() => setPicture(cx, o, n.consequent)), [, y] = cx.capture(() => setPicture(cx, o, n.alternate)); return cx.emit(B.ifElse(c, x, y)); }
    const p = baker.picture(str(cx, n, 'The name of the picture')); if (p < 0) cx.fail(`There is no picture called "${n.value}"`, n); cx.emit(B.setItem('oPic', o, p));
  };
  // height and light of a room can change; the export has to know which rooms move, for the collisions
  const roomProp = list => ({ list, type: 'num', set(cx, o, v) { if (list !== 'sL') { if (typeof o === 'number') S.movingRooms.add(o - 1); else rooms.forEach((_, i) => S.movingRooms.add(i)); } cx.emit(B.setItem(list, o, v)); } });
  const V = (v, type = 'num', extra = {}) => ({ var: v, type, ...extra });
  const mouse = (op, type = 'num') => ({ type, get: () => B.reporter(op, {}, {}) });
  const objRef = { type: 'num', fn: ref };
  return {
    runtime: { calls: intrinsics },
    user: {
      values: {
        dt: V('dt', 'num', { readonly: true }), time: V('time', 'num', { readonly: true }), fps: V('fps', 'num', { readonly: true }),
        'camera.x': V('camX'), 'camera.y': V('camY'), 'camera.z': V('camZ'), 'camera.yaw': V('camYaw'), 'camera.pitch': V('camPitch'), 'camera.fov': V('camFov'), 'camera.far': V('camFar'),
        'camera.rx': V('camPitch'), 'camera.ry': V('camYaw'),
        'mouse.x': mouse('sensing_mousex'), 'mouse.y': mouse('sensing_mousey'), 'mouse.down': mouse('sensing_mousedown', 'bool'),
        PI: { const: Math.PI }, 'stats.faces': V('drawn', 'num', { readonly: true })
      },
      calls: {
        $ref: objRef, $touches: rt('touches', 'bool'),
        $send: {
          fn(cx, a, n) {
            const m = str(cx, a[0], 'The message name'); const hs = S.messages.get(m);
            if (!hs) cx.fail(`Nobody listens to "${m}": add on message "${m}" { ... } to a script`, n);
            for (const h of hs) { const f = h.unit.scope.get(h.fn); f.used = true; const c = [B.call(cx.procOf(f), [])], live = S.mortal.has(h.unit.self) ? B.eq(at('oLive', h.unit.self), 1) : null; if (live) cx.emit(B.ifElse(h.state ? B.and(live, B.eq(B.V(cx.slot(h.unit.scope.get('$state'))), h.state)) : live, c)); else if (h.state) cx.emit(B.ifElse(B.eq(B.V(cx.slot(h.unit.scope.get('$state'))), h.state), c)); else cx.emit(c[0]); }
          }
        },
        all: { type: 'arr', fn: (cx, a, n) => { const tag = str(cx, a[0], 'The tag'); const ids = idsOf(scene, tag); if (!ids.length) cx.fail(`No object has the tag or name "${tag}"`, n); ids.forEach(i => S.listed.add(i)); if (ids.some(i => S.mortal.has(i))) ids.only = o => B.eq(at('oLive', o), 1); return ids; } },
        count: { type: 'num', fn: (cx, a, n) => {
          const tag = str(cx, a[0], 'The tag'), ids = idsOf(scene, tag); if (!ids.length) cx.fail(`No object has the tag or name "${tag}"`, n);
          const t = cx.temp(), k = cx.temp(), l = cx.list(cx.unique('ids.' + tag), ids); cx.emit(B.set(t, 0)); cx.emit(B.forEach(k, ids.length, [B.change(t, at('oVis', at(l, B.V(k))))])); return B.V(t);
        } },
        spawn: { type: 'num', fn(cx, a, n, want) {
          const from = a[0]?.type === 'CallExpression' && a[0].callee.name === '$ref' ? a[0].arguments[0] : a[0], name = str(cx, from, 'What to spawn'), o = scene.objects.find(o => o.name === name);
          if (!o) cx.fail(`There is no object called "${name}" in the scene`, n); if (o.light) cx.fail('Lamps cannot be spawned', n);
          if (![1, 4, 5].includes(a.length)) cx.fail('spawn() needs a name and, if you want, a position and a direction: spawn("Bullet", self.pos, self.yaw)', n);
          const { first, ids } = S.pools.get(name), i = ids[0];
          return copies.fn(cx, [ir(first), ir(ids.length), ...(a.length > 1 ? a.slice(1, 4) : ['iX', 'iY', 'iZ'].map(l => ir(at(l, i)))), a[4] || ir(at('iRY', i))], n, want);
        } },
        key: { type: 'bool', fn: (cx, a) => B.reporter('sensing_keypressed', { KEY_OPTION: keyOf(cx, a) }, {}) },
        pressed: {
          type: 'bool', fn: (cx, a) => {
            const k = keyOf(cx, a); if (typeof k !== 'string') cx.fail('The key must be written directly in quotes', a[0]);
            S.keys.add(k); cx.variable('key ' + k); cx.variable('key was ' + k); return B.gt(B.V('key ' + k), B.V('key was ' + k));
          }
        },
        random: { fn: (cx, a) => { if (!a.length) return B.random('0.0', '1.0'); const [x, y] = cx.many(a); return B.add(x, B.mul(B.random('0.0', '1.0'), B.sub(y, x))); } },
        randomInt: { fn: (cx, a) => { const [x, y] = cx.many(a); return B.random(x, y); } },
        sin: trig('sin'), cos: trig('cos'), tan: trig('tan'), asin: trig('asin'), acos: trig('acos'), atan: trig('atan'), atan2: { fn: (cx, a) => cx.atan2(a) },
        ...Object.fromEntries(['abs', 'floor', 'ceil', 'round', 'sqrt', 'min', 'max', 'pow', 'exp', 'log', 'sign'].map(k => [k, mathFn(k)])),
        clamp: { fn: (cx, a) => { const v = cx.math('max', [a[0], a[1]]); return cx.math('min', [{ type: '_', ir: v }, a[2]]); } },
        lerp: { fn: (cx, a) => { let [x, y, t] = cx.many(a); if (!B.isLit(x) && x.op !== 'var') x = cx.spill(x); return B.add(x, B.mul(B.sub(y, x), t)); } },
        // shown by the HUD sprite when the color is known now; with the pen otherwise
        text: { type: null, fn(cx, args, n, want) {
          const hex = args.length < 5 ? '#ffffff' : hexOf(args[4]); if (args.length < 3 || args.length > 5 || !hex) return texts.fn(cx, args, n, want);
          let [text, ax, ay, as = { type: 'Literal', value: 14 }] = args, [x, y, size] = cx.many([ax, ay, as]);
          const head = text.type === 'Literal' ? String(text.value) : text.type === 'TemplateLiteral' ? text.quasis[0].value.cooked : '', only = text.type === 'Literal' || (text.type === 'TemplateLiteral' && !text.expressions.length);
          if (only || (head.trim().length > 1 && B.isLit(x) && B.isLit(size))) { // the part that never changes is one picture
            const c = head.trim() ? hud.label(head, hex) : 0; if (c) put(cx, hud.site(-c, head.length, 1.2), 0, x, y, size);
            if (only && (c || !head.trim())) return '';
            if (c || !head.trim()) { x = B.add(x, head.length * size); text = { ...text, quasis: [{ ...text.quasis[0], value: { raw: '', cooked: '' } }, ...text.quasis.slice(1)] }; }
          }
          const first = hud.letters(hex); if (!first) return texts.fn(cx, [text, ir(x), ir(y), ir(size), ir(hex)], n, want);
          put(cx, hud.site(first - 1, 1, 1.2), B.join('_', cx.expr(text)), x, y, size); return '';
        } },
        rect: { type: null, fn(cx, args, n, want) {
          const [, , w, h, c] = args, hex = args.length === 5 && hexOf(c), W = numOf(w), H = numOf(h), k = hex && W > 0 && H > 0 ? hud.rect(W, H, hex) : 0; if (!k) return rects.fn(cx, args, n, want);
          put(cx, hud.site(-k, W / 60, H / 60), 0, ...cx.many(args.slice(0, 2)), 60); return '';
        } },
        bar: { type: null, fn(cx, args, n, want) {
          const [x, y, w, h, v, c, b] = args, hex = hexOf(c), back = b ? hexOf(b) : '#222222', W = numOf(w), H = numOf(h), k = hex && back && args.length < 8 && W > 4 && H > 4 ? hud.bar(W, H, hex, back) : 0; if (!k) return bars.fn(cx, args, n, want);
          return steps.fn(cx, [ir(hud.site(-k, W / 60, H / 60)), x, y, v], n, false);
        } },
        watch: { type: null, fn(cx, args, n) {
          const name = str(cx, args[0], 'The name'), [x, y] = [numOf(args[2]), numOf(args[3])];
          if (args.length !== 2 && (args.length !== 4 || isNaN(x) || isNaN(y))) cx.fail('watch() needs a name, a value and, if you want, a position written as plain numbers: watch("FPS", round(fps), 150, 170)', n);
          const v = hud.watch(name, ...(args.length === 4 ? [x, y] : [])); cx.variable(v); cx.emit(B.set(v, cx.expr(args[1]))); return '';
        } },
        'camera.lookAt': rt('cameraLookAt', null, { label: 'camera.lookAt' }),
        'camera.follow': rt('cameraFollow', null, { label: 'camera.follow', hint: 'camera.follow(object, distance, height, smoothness)', defaults: [7, 3, 0] }),
        play: { fn: (cx, a) => { cx.emit(B.stack('sound_play', { SOUND_MENU: soundOf(cx, a) })); } },
        stopSounds: { fn: cx => { cx.emit(B.stack('sound_stopallsounds')); } },
        log: { fn: (cx, a) => { cx.list('console'); cx.emit(B.push('console', cx.expr(a[0]))); } },
        restart: { fn: cx => { cx.emit(B.set('restart', 1)); } },
        ...(rooms && { room: { type: 'num', fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the room'), i = rooms.findIndex(r => r.name === name); if (i < 0) cx.fail(`There is no room called "${name}" in the map`, n); return i + 1; } },
          portal: { type: 'num', fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the portal'), i = (scene.map.portals || []).findIndex(p => p.name === name); if (i < 0) cx.fail(`There is no portal called "${name}" in the map`, n); return i + 1; } } })
      },
      props: {
        x: prop('oX', { moves: 1 }), y: prop('oY', { moves: 1 }), z: prop('oZ', { moves: 1 }),
        rx: prop('oRX', { moves: 1 }), ry: prop('oRY', { moves: 1 }), rz: prop('oRZ', { moves: 1 }), yaw: prop('oRY', { moves: 1 }), pitch: prop('oRX', { moves: 1 }), roll: prop('oRZ', { moves: 1 }),
        sx: prop('oSX', { moves: 1 }), sy: prop('oSY', { moves: 1 }), sz: prop('oSZ', { moves: 1 }),
        scale: { type: 'num', list: 'oSX', set(cx, o, v) { move(cx, o); if (!B.isLit(v) && v.op !== 'var') v = cx.spill(v); for (const l of ['oSX', 'oSY', 'oSZ']) cx.emit(B.setItem(l, o, v)); } },
        intensity: prop('oPow', { moves: 1 }),
        visible: prop('oVis', { type: 'bool', moves: 1 }), grounded: prop('oGround', { type: 'bool', readonly: true }),
        color: { type: 'str', list: 'oMat', setNode: (cx, o, n) => setColor(cx, o, n) },
        ...(rooms && { floor: roomProp('sF'), ceiling: roomProp('sC'), light: roomProp('sL'), picture: { type: 'str', list: 'oPic', setNode: setPicture },
          on: { list: 'oOn', type: 'bool', set(cx, o, v) { cx.emit(B.setItem('oOn', o, v)); } }, pressed: { list: 'oPressed', type: 'bool', readonly: true },
          open: { list: 'pOpen', type: 'bool', set(cx, o, v) { cx.emit(B.setItem('pOpen', o, v)); } }, to: { list: 'pTo', type: 'num', set(cx, o, v) { cx.emit(B.setItem('pTo', o, v)); } } })
      },
      methods: {
        forward: method('moveForward', null, { moves: 1, label: 'forward' }), right: method('moveRight', null, { moves: 1, label: 'right' }),
        slide: method('moveAndSlide', 'bool', { moves: 1, label: 'slide', hint: 'object.slide(dx, dy, dz)' }),
        lookAt: method('lookAt', null, { moves: 1, label: 'lookAt' }), distanceTo: method('distanceTo', 'num'), touches: method('touches', 'bool'), ...(rooms && { sees: method('sees', 'bool'), use: method('use', 'bool') }),
        destroy: { fn: (cx, o) => { let i = cx.expr(o); move(cx, i); if (!B.isLit(i) && i.op !== 'var') i = cx.spill(i); cx.emit(B.setItem('oVis', i, 0)); cx.emit(B.setItem('oLive', i, 0)); } },
        hide: { fn: (cx, o) => { move(cx, cx.expr(o)); cx.emit(B.setItem('oVis', cx.expr(o), 0)); } }, show: { fn: (cx, o) => { move(cx, cx.expr(o)); cx.emit(B.setItem('oVis', cx.expr(o), 1)); } }
      }
    }
  };
}

const walk = (n, f) => { if (!n || typeof n !== 'object') return; if (n.type) f(n); for (const k in n) if (k !== 'loc' && k[0] !== '_' && typeof n[k] === 'object') { if (Array.isArray(n[k])) n[k].forEach(c => walk(c, f)); else walk(n[k], f); } };

/** Turn the event handlers of a script into $start / $tick / $gui functions appended to its tree. */
function expandEvents(unit, scene, self, S) {
  const { ast } = unit; const { handlers, states, timers } = ast;
  const exprs = {}; let src = '', start = '', tick = '', gui = '';
  const guard = (h, code) => h.state ? `if ($state == ${states.indexOf(h.state) + 1}) { ${code} }\n` : code + '\n';
  if (states.length) {
    const on = (type, v) => handlers.filter(h => h.type === type).map(h => `if (${v} == ${states.indexOf(h.state) + 1}) ${h.fn}();`).join(' ');
    src += `let $state = 1;\nfunction $go(s) { ${on('leave', '$state')} $state = s; ${on('enter', 's')} }\n`;
    start += '$go(1);\n';
  }
  for (const t of timers) tick += `if (${t.v} > 0) { ${t.v} -= dt; if (${t.v} <= 0) ${t.fn}(); }\n`;
  handlers.forEach((h, k) => {
    if (h.type === 'start') start += guard(h, `${h.fn}();`);
    if (h.type === 'gui') gui += guard(h, `${h.fn}();`);
    if (h.type === 'update') tick += guard(h, `${h.fn}();`);
    if (h.type === 'press') { if (scene.type !== 'sector' || scene.objects[self - 1].picture !== 'button') throw Object.assign(new CompileError('on press works in the script of a button', unit.name), { line: h.line || 1, column: 0 }); tick += guard(h, `if (self.pressed) ${h.fn}();`); }
    if (h.type === 'key') tick += guard(h, `if (pressed(${JSON.stringify(h.arg.value)})) ${h.fn}();`);
    if (h.type === 'every') { src += `let $e${k} = 0;\n`; exprs['$x' + k] = h.time; tick += guard(h, `$e${k} += dt; if ($e${k} >= $x${k}) { $e${k} = 0; ${h.fn}(); }`); }
    if (h.type === 'touch') {
      const { value, ref, tok } = h.arg;
      const ids = (ref ? [scene.objects.findIndex(o => o.name === value) + 1].filter(Boolean) : idsOf(scene, value)).filter(i => i !== self);
      if (!ids.length) throw Object.assign(new CompileError(`Nothing in the scene is called or tagged "${value}"`, unit.name), { line: tok.line, column: tok.col, start: tok.start, end: tok.end });
      ids.forEach(i => S.listed.add(i));
      src += `const $i${k} = ${JSON.stringify(ids)};\nlet $t${k} = Array(${ids.length}).fill(0);\n`;
      tick += guard(h, `for (let i = 0; i < ${ids.length}; i++) { if ($touches(self, $i${k}[i])) { if ($t${k}[i] == 0) { $t${k}[i] = 1; ${h.fn}($i${k}[i]); } } else $t${k}[i] = 0; }`);
    }
    if (h.type === 'message') { if (!S.messages.has(h.arg.value)) S.messages.set(h.arg.value, []); S.messages.get(h.arg.value).push({ unit, fn: h.fn, state: h.state ? states.indexOf(h.state) + 1 : 0 }); }
  });
  src += `function $start() { ${start} }\nfunction $tick() { ${tick} }\nfunction $gui() { ${gui} }`;
  unit.has = { start: !!start, tick: !!tick, gui: !!gui };
  const extra = parseJs(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  walk(extra, n => { if (n.type === 'Identifier' && exprs[n.name]) { const e = exprs[n.name]; delete n.name; Object.assign(n, e); } });
  walk(ast, n => {
    if (n.type === 'CallExpression' && n.callee.name === '$become') {
      const s = states.indexOf(n.arguments[0].value) + 1;
      if (!s) throw Object.assign(new CompileError(`There is no state called "${n.arguments[0].value}"`, unit.name), { line: n.loc.start.line, column: n.loc.start.column, start: n.start, end: n.end });
      n.callee.name = '$go'; n.arguments = [{ type: 'Literal', value: s }];
    }
  });
  ast.body.push(...extra.body);
}

function compileOnce(scene, promoted, hide, { pools, mortal }) {
  const S = { mortal, pools: new Map(), pool: [], promoted, request: new Set(), listed: new Set(), movingRooms: new Set(), keys: new Set(), messages: new Map(), anyMoved: false, hud: new Hud() };
  for (const [name, ids] of pools) { S.pools.set(name, { first: S.pool.length, ids }); S.pool.push(...ids); }
  const sector = scene.type === 'sector', baker = sector ? new SectorBaker(scene).bake() : new Baker(scene, { hide }).bake(promoted);
  const api = makeApi(scene, baker, S);
  const cx = new Compiler();
  // engine
  cx.api = { values: {}, calls: api.runtime.calls, props: {}, methods: {} };
  for (const k in baker.consts) cx.globalConst(k, baker.consts[k]);
  for (const k in baker.lists) cx.globalList(k, baker.lists[k]);
  for (const k of LATE) cx.globalList(k, []);
  cx.globalList('pool', S.pool);
  const { hud } = S, hudLists = hud.lists(); for (const [k, v] of Object.entries(hud.consts())) cx.globalConst(k, v);
  for (const k in hudLists) cx.globalList(k, hudLists[k], k === 'hudT' ? 'str' : 'num');
  const font = buildFont();
  cx.globalList('glyphs', font.glyphs, 'str'); cx.globalList('glyphAt', font.at); cx.globalList('strokeX', font.x); cx.globalList('strokeY', font.y);
  const cam = baker.set.camera;
  const camera = { camX: cam.x, camY: cam.y, camZ: cam.z, camYaw: cam.yaw, camPitch: cam.pitch, camFov: cam.fov, camFar: cam.far };
  for (const k in camera) cx.globalVar(k, camera[k]);
  for (const k of ['dt', 'time', 'fps', 'restart']) cx.globalVar(k, 0); cx.globalVar('detail', 1); cx.globalVar('grain', 1); cx.globalVar('load', 0); cx.globalVar('took', 0); cx.globalVar('before', 0); cx.globalVar('found', 0); cx.globalVar('hurry', 1); cx.globalVar('yawWas', 0);
  ['sunX', 'sunY', 'sunZ'].forEach((k, i) => cx.globalConst(k, baker.sunHalf[i]));
  const engine = cx.addUnit({ name: 'engine', prefix: '', src: sector ? sectorRuntime : runtime, runtime: true });

  // scripts: one specialised copy per object, so `self` is a compile-time constant
  const units = [];
  cx.api = { ...cx.api, ...api.user };
  scene.objects.forEach((o, i) => (o.scripts || []).forEach(s => {
    const src = scene.assets?.scripts?.[s.asset];
    if (src === undefined) throw new CompileError(`Script "${s.asset}" does not exist`, o.name);
    const self = i + 1;
    units.push(cx.addUnit({
      name: s.asset, object: o.name, self, prefix: `${o.name}.`, consts: { self: { value: self, type: 'num' } }, src,
      parse: text => {
        const ast = parseAteraScript(text);
        for (const d of ast.body) if (d.type === 'VariableDeclaration' && d.declarations[0].prop) {
          const v = s.props?.[d.declarations[0].id.name]; if (v !== undefined && v !== '') d.declarations[0].init.value = v;
        }
        return ast;
      },
      expand: u => expandEvents(u, scene, self, S)
    }));
  }));
  cx.api = { values: { ...api.user.values }, calls: { ...api.runtime.calls, ...api.user.calls }, props: api.user.props, methods: api.user.methods };
  cx.inferTypes();

  const engineInit = cx.lowerInit(engine);
  // copies made by spawn() set their variables and run "on start" when they appear, the others when the game begins
  const copies = new Set([...pools.values()].flat()), born = [];
  const inits = units.filter(u => !copies.has(u.self)).flatMap(u => cx.lowerInit(u));
  for (const i of copies) {
    const own = units.filter(u => u.self === i); if (!own.length) { born.push([i, []]); continue; }
    const body = [...own.flatMap(u => cx.lowerInit(u)), ...own.filter(u => u.has.start).flatMap(u => cx.invoke(u, '$start'))];
    const proc = { code: cx.unique(`ƒ ${scene.objects[i - 1].name}.born`), params: [], ids: [] }; cx.procs.push({ proc, body }); born.push([i, [B.call(proc, [])]]);
  }
  // scripts of an object that is not in the game do not run
  const invoke = (name, list = units) => {
    const out = [], by = new Map(); for (const u of list) if (u.has[name.slice(1)]) { if (!by.has(u.self)) by.set(u.self, []); by.get(u.self).push(...cx.invoke(u, name)); }
    for (const [i, calls] of by) if (mortal.has(i)) out.push(B.ifElse(B.eq(at('oLive', i), 1), calls)); else out.push(...calls); return out;
  };
  const starts = [...invoke('$start', units.filter(u => !copies.has(u.self))), ...born.filter(([i, c]) => c.length && !scene.objects[i - 1].unborn).flatMap(([, c]) => c)], ticks = invoke('$tick'), guis = invoke('$gui');
  const bornNow = born.length ? [B.ifElse(B.eq(B.V(cx.slot(cx.globals.get('born'))), 1), [B.set(cx.slot(cx.globals.get('born')), 0), ...born.map(([i, c]) => B.ifElse(B.eq(at('oLive', i), 2), [B.setItem('oLive', i, 1), ...c]))])] : [];
  const reset = cx.invoke(engine, 'reset'), render = cx.invoke(engine, 'render');
  cx.lowerFunctions();
  // only now it is known if something is shown on screen
  const shown = hud.F.length > 0, hudEnd = shown ? cx.invoke(engine, 'hudEnd') : [], hudReset = shown ? cx.invoke(engine, 'hudReset') : [];
  cx.lowerFunctions();

  const days = B.reporter('sensing_dayssince2000', {}, {});
  const shared = [...cx.globals.values()].filter(b => b.name.startsWith('game.') && b.v).map(b => B.set(b.v, b.t === 'str' ? '' : 0));
  const keyNow = [...S.keys].flatMap(k => [B.set('key was ' + k, B.V('key ' + k)), B.set('key ' + k, B.add(B.reporter('sensing_keypressed', { KEY_OPTION: k }, {}), 0))]);
  cx.variable('clock');
  // load: ms of the faster of the last two frames, so that one hiccup of the browser changes nothing. Late: at once to about what is needed,
  // in proportion. Early: back a little at a time, faster if there is a lot of room. Textures are the first thing to become simpler, down to none at all (8), and the last to come back
  const V = B.V, most = baker.consts.NSEC ? 3 : 2.4, tex = baker.consts.TEX, up = (v, max) => [B.set(v, B.mul(V(v), B.div(V('load'), 26))), B.ifElse(B.gt(V(v), max), [B.set(v, max)])], down = (v, by) => [B.set(v, B.mul(V(v), B.sub(1, B.mul(B.sub(26, V('load')), by)))), B.ifElse(B.lt(V(v), 1), [B.set(v, 1)])];
  const simpler = up('detail', most), richer = down('detail', 0.004);
  const slower = tex ? [B.ifElse(B.lt(V('grain'), 8), up('grain', 8), simpler)] : simpler, faster = tex ? [B.ifElse(B.gt(V('detail'), 1), richer, down('grain', 0.005))] : richer;
  const frame = [
    B.set('dt', B.mul(B.sub(days, B.V('clock')), 86400)), B.set('clock', days),
    B.ifElse(B.gt(B.V('dt'), 0.1), [B.set('dt', 0.1)]),
    B.change('time', B.V('dt')),
    B.set('fps', B.add(B.mul(B.V('fps'), 0.9), B.div(0.1, B.add(B.V('dt'), 0.0001)))),
    ...keyNow, ...ticks, ...bornNow, ...render, ...guis, ...hudEnd,
    // how long this frame took, in ms: Scratch allows 33
    ...(baker.consts.ADAPT ? [B.set('took', B.mul(B.sub(days, B.V('clock')), 86400000)), B.set('load', B.V('took')), B.ifElse(B.lt(B.V('before'), B.V('took')), [B.set('load', B.V('before'))]),
      
      // while the camera turns fast the next frame can be very different, and details are seen less: keep some time aside
      B.set('hurry', 1), B.ifElse(B.gt(B.reporter('operator_mathop', { NUM: B.sub(B.V('camYaw'), B.V('yawWas')) }, { OPERATOR: 'abs' }), 1.5), [B.set('hurry', 1.1), B.set('load', B.mul(B.V('load'), 1.1))]), B.set('yawWas', B.V('camYaw')),
      B.ifElse(B.gt(B.V('load'), 28), slower, [B.ifElse(B.lt(B.V('load'), 25), faster)]), B.set('before', B.V('took'))] : [])
  ];
  const main = [
    B.stack('looks_show'),
    B.stack('looks_switchcostumeto', { COSTUME: 'blank' }),
    B.stack('looks_setsizeto', { SIZE: B.reporter('operator_divide', { NUM1: 1, NUM2: 0 }, {}) }), // infinite size: no stage fencing
    B.stack('pen_penUp'),
    B.set('fps', 30), ...(shown ? [B.set('hudMade', 0)] : []),
    B.forever([
      ...Object.entries(camera).map(([k, v]) => B.set(k, v)), B.set('time', 0), B.set('restart', 0), B.set('clock', days),
      ...[...S.keys].map(k => B.set('key ' + k, 1)),
      ...(cx.lists.has('console') ? [B.clearList('console')] : []),
      ...engineInit, ...hudReset, ...reset, ...shared, ...inits, ...starts,
      B.until(B.eq(B.V('restart'), 1), frame)
    ])
  ];
  Object.assign(baker.finish());
  for (const k of LATE) cx.lists.set(k, baker.lists[k]);
  return { cx, baker, main, S };
}

/** Compile a scene. Returns { json, files, blockCount, stats }. `quick` skips the search for hidden objects. */
export function buildGame(scene, { quick = false } = {}) {
  if (!scene.objects.length) scene = { ...scene, objects: [{ name: 'Empty', mesh: 'empty' }] };
  if (scene.type === 'sector') { scene = { ...scene, objects: scene.objects.map(o => ({ ...o, mobility: 'movable' })) }; quick = true; }
  const real = scene.objects.length, all = withCopies(scene); scene = all.scene;
  // Static objects that scripts turn out to move, hide or recolor are promoted to movable, then everything is compiled again.
  const promoted = new Set(); let r;
  for (let i = 0; i < 4; i++) {
    r = compileOnce(scene, promoted, false, all);
    const more = new Set([...r.S.request, ...(r.S.anyMoved ? r.S.listed : [])].filter(o => !promoted.has(o) && !realTime(scene.objects[o - 1])));
    if (!more.size) break;
    more.forEach(o => promoted.add(o));
  }
  if (r.S.movingRooms.size) r = compileOnce({ ...scene, movingRooms: [...r.S.movingRooms] }, promoted, false, all);
  if (!quick) r = compileOnce(scene, promoted, true, all);
  const { cx, baker, main } = r;
  const sky = baker.set.sky;
  const backdrop = svgAsset('sky', `<svg version="1.1" width="480" height="360" viewBox="0 0 480 360" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="360" fill="${sky.horizon}"/></svg>`, 240, 180);
  const blank = svgAsset('blank', '<svg version="1.1" width="0" height="0" viewBox="0 0 0 0" xmlns="http://www.w3.org/2000/svg"></svg>');
  const sounds = Object.entries(scene.assets?.sounds || {}).map(([name, s]) => ({ name, data: Uint8Array.from(atob(s.data), c => c.charCodeAt(0)), format: s.format, rate: s.rate, samples: s.samples }));
  const p = buildProject({ vars: cx.vars, lists: cx.lists, procs: cx.procs, scripts: [{ op: 'event_whenflagclicked', body: main }], ...r.S.hud.program() }, { costumes: [blank, ...baker.costumes], sounds, backdrop },
    { spriteName: 'Game', comment: `${scene.name || 'Game'}\n\nMade with Atera Game Engine.\nThe blocks are generated: edit the game in Atera and export it again.\n\nThe engine is in the sprite "Game". It has thousands of blocks: when you select it, Scratch stops answering for up to a minute.` });
  p.stats = { blocks: p.blockCount, faces: baker.nearFaces, lodFaces: baker.consts.NF - baker.nearFaces, vertices: baker.consts.NV, objects: real, copies: scene.objects.length - real, materials: baker.mats.size, promoted: [...promoted].map(i => scene.objects[i - 1].name), hidden: baker.pvs ? 1 - baker.pvs.drawn : 0 };
  p.pvs = baker.pvs; p.records = baker.records;
  p.baked = baker.view;
  p.stats.warnings = [...(baker.warnings || [])]; p.stats.stamps = baker.pictures; p.stats.lamps = baker.lamps.map(i => scene.objects[i].name);
  return p;
}
export const exportSb3 = (scene, opt) => { const p = buildGame(scene, opt); return { data: packSb3(p), stats: p.stats, baked: p.baked }; };
