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
import { moveTogether, parentsOf, attaches, below } from './attach.js';
import { doing } from './progress.js';
import { mainOf, placeCamera, movedCamera, lightCamera } from './camera.js';
import runtime from './runtime.js';
import { SectorBaker } from '../sector/bake.js';
import sectorRuntime from '../sector/runtime.js';
import { levelsOf, levelNames, linkConsts, linkLists, listsIn, byLevel } from './levels.js';

export { CompileError };
const pen = (op, i) => B.stack('pen_' + op, i);
const HUGE = B.reporter('operator_divide', { NUM1: 1, NUM2: 0 }, {}); // infinite size: no stage fencing
import { BOARD, SAVE_LISTS, saveApi, saveRuntime } from './save.js';
import { touchControls } from './touch.js';
import { withComponents, idsOf } from './components.js';
import { Screens } from './screens.js';
import { SkySet, SKIES } from './sky.js';
import { worldOf } from './world.js';
import { atExport, without, ONLY_HERE } from './atexport.js';
import { Pictures, isSprite } from './sprites.js';
import { huesIn, hueLists, hueOf } from './hues.js';
import { bodyLists } from './physics.js';
import { walkers, solidGround, roomGround, navOf, navRuntime } from './nav.js';
import { roomAt } from '../sector/map.js';
import { musicTo, musicSprite } from './music.js';
import { NEW_SOUND, voicesOf, voiceLists, soundLists, voiceSprites } from './sound.js';
const LATE = ['ramp', 'sky', 'lStep', 'lGain', 'lMax']; // filled once every color used by scripts is known
const at = (l, i) => B.item(l, i);
const KEYS = { left: 'left arrow', right: 'right arrow', up: 'up arrow', down: 'down arrow', arrowleft: 'left arrow', arrowright: 'right arrow', arrowup: 'up arrow', arrowdown: 'down arrow' };

export { idsOf };
/** Is the key held, or its button on the screen? */
const held = (touch, k) => { const key = B.reporter('sensing_keypressed', { KEY_OPTION: k }, {}), v = touch?.keys.get(k); return v ? B.or(key, B.eq(B.V(v), 1)) : key; };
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
  // an attached object goes where the other one goes: scripts move it from there, not in the world
  const par = rooms ? [] : parentsOf(scene.objects), loose = !rooms && attaches(scene), tied = loose || par.some(p => p >= 0), nameOf = o => scene.objects[o - 1]?.name;
  const place = (cx, o, n) => { if (typeof o === 'number' && par[o - 1] >= 0 && !loose) cx.fail(`"${nameOf(o)}" is attached to "${nameOf(par[o - 1] + 1)}" and goes with it. Use localPos and localRot to move it from there`, n); move(cx, o); };
  const hasBody = (cx, o, n) => { if (typeof o === 'number' ? !scene.objects[o - 1]?.body : !scene.objects.some(q => q.body)) cx.fail(typeof o === 'number' ? `"${nameOf(o)}" has no Physics: turn it on in its Details` : 'No object has Physics: turn it on in the Details of one', n); };
  const local = list => ({ list, type: 'num', set(cx, o, v, n) { if (typeof o === 'number' && !(par[o - 1] >= 0) && !loose) cx.fail(`"${nameOf(o)}" is not attached to anything: use pos and rot`, n); move(cx, o); cx.emit(B.setItem(list, o, v)); } });
  const clipOf = (cx, o, a, n) => { // the number of an animation of this object
    const name = str(cx, a, 'The name of the animation'), has = i => scene.objects[i - 1]?.clips?.some(c => c.name === name), number = i => baker.attach.clips.get(i - 1)?.[name] || 0, all = scene.objects.map((q, i) => i + 1).filter(has);
    if (typeof o === 'number' ? !has(o) : !all.length) { const own = (scene.objects[o - 1]?.clips || []).map(c => c.name); cx.fail(`${typeof o === 'number' ? `"${nameOf(o)}"` : 'Nothing in the scene'} has no animation called "${name}"${own.length ? ': ' + own.join(', ') : ''}`, n); }
    for (const i of typeof o === 'number' ? [o] : all) for (const q of below(scene.objects, scene.objects[i - 1].id)) move(cx, scene.objects.indexOf(q) + 1);
    return typeof o === 'number' ? number(o) : at(cx.list(cx.unique('clip.' + name), scene.objects.map((q, i) => number(i + 1))), o);
  };
  const call = (cx, name, es) => { const f = cx.globals.get(name); f.used = true; cx.emit(B.call(cx.procOf(f), es)); }, one = (cx, n) => { const v = cx.expr(n); return B.isLit(v) || v.op === 'var' ? v : cx.spill(v); };
  const { hud } = S, ir = e => ({ type: '_', ir: e });
  const texts = rt('hudText', null, { label: 'text', hint: 'text(value, x, y, size, color)', defaults: [14, '#ffffff'], color: [4] }), rects = rt('hudRect', null, { label: 'rect', hint: 'rect(x, y, width, height, color)', color: [4] });
  const bars = rt('hudBar', null, { label: 'bar', hint: 'bar(x, y, width, height, value 0..1, color, background)', defaults: ['#222222'], color: [5, 6] }), steps = rt('hudBarStep'), same = rt('hudSame'), moving = rt('hudMoving');
  const copies = rt('spawnCopy', 'num', { label: 'spawn' });
  const hexOf = n => n?.type === 'Literal' && /^#[0-9a-f]{6}$/i.test(n.value) ? n.value.toLowerCase() : null;
  const numOf = n => n?.type === 'Literal' && typeof n.value === 'number' ? n.value : n?.type === 'UnaryExpression' && n.operator === '-' ? -numOf(n.argument) : NaN;
  const put = (cx, k, text, x, y, size) => ([x, y, size].every(B.isLit) ? same : moving).fn(cx, [k, text, x, y, size].map(ir), null, false);
  const method = (name, type, opt = {}) => {
    const r = rt(name, type, opt);
    return { type, fn(cx, obj, args, n, want) { if (opt.moves) place(cx, cx.expr(obj), n); return r.fn(cx, [obj, ...args], n, want); } };
  };
  const prop = (list, opt = {}) => ({ list, type: opt.type || 'num', readonly: opt.readonly, set: opt.moves ? (cx, o, v, n) => { (opt.moves === 2 ? place : move)(cx, o, n); cx.emit(B.setItem(list, o, v)); } : undefined });
  // an object of a zone can be away: then what scripts want is kept for when it comes back
  const Z = baker.zones, zoned = Z.list.length > 0, setVis = (cx, o, v) => {
    if (tied && !(typeof o === 'number' && !loose && par[o - 1] < 0)) return call(cx, 'setShown', [o, v]);
    if (!zoned || (typeof o === 'number' && !Z.of[o - 1])) return cx.emit(B.setItem('oVis', o, v));
    const f = cx.globals.get('setVisible'); f.used = true; cx.emit(B.call(cx.procOf(f), [o, v]));
  };
  const loaded = o => B.or(B.eq(at('zOf', o), 0), B.eq(at('zOn', at('zOf', o)), 1));
  const zone = (cx, a, n, change) => { const name = str(cx, a[0], 'The name of the zone'), i = Z.list.findIndex(z => z.name === name); if (i < 0) cx.fail(`There is no zone called "${name}"`, n); if (change && Z.list[i].auto) cx.fail(`Zone "${name}" is loaded by distance: set its Loading to "By scripts" to use this`, n); return i + 1; };
  const zoneTo = on => ({ type: null, fn: (cx, a, n) => { const i = zone(cx, a, n, true), f = cx.globals.get('zoneSet'); f.used = true; cx.emit(B.call(cx.procOf(f), [i, on])); return ''; } });
  // screens, films, skies, movements
  const { ui, skies } = S, engine = (cx, name) => B.V(cx.slot(cx.globals.get(name))), screen = (cx, a, n) => { const name = str(cx, a[0], 'The name of the screen'), i = ui.names.indexOf(name) + 1; if (!i) cx.fail(`There is no screen called "${name}"${ui.names.length ? ': ' + ui.names.join(', ') : ''}`, n); return i; };
  const screenTo = on => ({ fn: (cx, a, n) => { call(cx, 'screenSet', [screen(cx, a, n), on]); } }), haltTo = v => ({ fn: cx => { S.uses.halt = true; call(cx, 'setHalt', [v]); } });
  const oneOf = (cx, list, key, what) => { const has = o => !!scene.objects[o - 1]?.[key]; return (on, prop) => ({ fn: (cx, o, a, n) => { const i = cx.expr(o); if (typeof i === 'number' ? !has(i) : !scene.objects.some(q => q[key])) cx.fail(`${typeof i === 'number' ? `"${nameOf(i)}"` : 'Nothing in the scene'} has no ${what}: add it in its Details`, n); cx.emit(B.setItem(list, i, on)); } }); };
  // a texture that nothing has can be started, and nothing happens
  const hueTo = run => ({ fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the texture'), h = hueOf(scene.assets, name); if (!h) cx.fail(`There is no texture called "${name}" with colors that change`, n); const i = S.uses.hues.indexOf(name) + 1; if (i) run(cx, i, h, a, n); } }), hueOn = on => hueTo((cx, i) => call(cx, 'hueSet', [i, on]));
  const scenes_ = oneOf(null, 'oMove', 'cutscene', 'cutscene: choose it in the Details of a camera'), motions = oneOf(null, 'oMove', 'motion', 'movement'), colorings = oneOf(null, 'oTint', 'colors', 'colors that change'), singers = oneOf(null, 'oSing', 'sound', 'sound');
  // one of these colors, by number from 0
  const shades = (cx, a, n, base) => { if (a.length < 3) cx.fail('It needs a number and at least two colors: self.tint(k, #ff0000, #0000ff)', n); const cs = a.slice(1).map(hexOf); if (cs.some(c => !c)) cx.fail('Colors must be written directly, like #ff8800: the engine prepares their shades in advance', n); const l = cx.list(cx.unique('shades'), cs.map(base)); return at(l, B.add(cx.expr(a[0]), 1)); };
  const tintRoom = (list, base, tex) => ({ fn: (cx, o, a, n) => { const [i] = [cx.expr(o)]; if (tex && baker.consts.FLOORS) cx.emit(B.setItem(tex, i, 0)); cx.emit(B.setItem(list, i, shades(cx, a, n, base(i)))); } }), roomColor = (list, base, tex) => ({ type: 'str', list, setNode: (cx, o, n) => { const c = hexOf(n); if (!c) cx.fail('Colors must be written directly, like #ff8800', n); cx.emit(B.setItem(list, o, base(o)(c))); if (tex && baker.consts.FLOORS) cx.emit(B.setItem(tex, o, 0)); } });
  const wallOf = i => c => baker.wall(typeof i === 'number' && rooms[i - 1]?.wall || 'brick', c), flatOf = () => c => baker.color(c);
  const op1 = (f, type) => ({ type, fn: (cx, a, n) => { if (a.length !== 1) cx.fail('One value expected', n); return f(cx.expr(a[0])); } });
  const mathFn = name => ({ fn: (cx, a, n) => cx.math(name, a, n) });
  const trig = name => op1(e => B.mathop(name, e));
  const keyOf = (cx, a) => { const k = cx.expr(a[0]); return typeof k === 'string' ? KEYS[k.toLowerCase()] || k.toLowerCase() : k; };
  const soundOf = (cx, a) => { const s = str(cx, a[0], 'The sound name'); if (!scene.assets?.sounds?.[s]) cx.fail(`Sound "${s}" does not exist: import it in the Content Browser`, a[0]); return s; };
  const ref = (cx, a, n) => { const name = str(cx, a[0], 'The object name'); const i = scene.objects.findIndex(o => o.name === name); if (i < 0) cx.fail(`There is no object called "${name}" in the scene`, n); return i + 1; };
  const emitters = scene.objects.map(o => !!o.particles), isPart = o => typeof o === 'number' ? emitters[o - 1] : emitters.some(Boolean), needPart = (cx, o, n) => { if (!isPart(o)) cx.fail(`${typeof o === 'number' ? `"${nameOf(o)}" is not` : 'Nothing in the scene is'} a particle emitter`, n); };
  const setColor = (cx, o, n) => {
    if (isPart(o) && n.type !== 'ConditionalExpression') { // all its particles, from the first moment to the last
      const h = hexOf(n) || (v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null)(cx.expr(n)); if (!h) cx.fail('Colors must be written directly, like #ff8800', n);
      if (typeof o === 'number' && !['dot', 'streak'].includes(scene.objects[o - 1].particles.shape || 'dot')) cx.fail(`The particles of "${nameOf(o)}" are pictures: only dots and streaks change color during the game`, n);
      cx.emit(B.setItem('oPtC', o, parseInt(h.slice(1), 16))); if (rooms || typeof o === 'number') return;
    }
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
    $sin: trig('sin'), $cos: trig('cos'), $tan: trig('tan'), $asin: trig('asin'),
    $atan2: { fn: (cx, a) => cx.atan2(a) },
    $goto: { fn: (cx, a) => { const [x, y] = cx.many(a); cx.emit(B.stack('motion_gotoxy', { X: x, Y: y })); } },
    $sety: { fn: (cx, a) => { cx.emit(B.stack('motion_sety', { Y: cx.expr(a[0]) })); } },
    $down: { fn: cx => { cx.emit(pen('penDown')); } }, $up: { fn: cx => { cx.emit(pen('penUp')); } }, $clear: { fn: cx => { cx.emit(pen('clear')); } },
    // $phase('walls', s): from here on the time is of the walls, of the thing whose number is in the variable s. No block is made: see src/editor/profile.js
    $phase: { fn: (cx, a) => { const v = a[1] && cx.expr(a[1]); cx.emit({ op: 'phase', name: a[0].value, v: v?.op === 'var' ? v.name : '' }); } },
    $size: { fn: (cx, a) => { cx.emit(pen('setPenSizeTo', { SIZE: cx.expr(a[0]) })); } },
    // the "set pen color to" block fed with a reporter: takes a decimal RGB number
    $color: { fn: (cx, a) => { cx.emit(pen('setPenColorToColor', { COLOR: cx.expr(a[0]) })); } },
    $costume: { fn: (cx, a) => { cx.emit(B.stack('looks_switchcostumeto', { COSTUME: cx.expr(a[0]) })); } },
    $scale: { fn: (cx, a) => { cx.emit(B.stack('looks_setsizeto', { SIZE: a[0].type === 'BinaryExpression' && a[0].right.value === 0 ? HUGE : cx.expr(a[0]) })); } },
    $bright: { fn: (cx, a) => { cx.emit(B.stack('looks_seteffectto', { VALUE: cx.expr(a[0]) }, { EFFECT: 'BRIGHTNESS' })); } },
    $ghost: { fn: (cx, a) => { cx.emit(B.stack('looks_seteffectto', { VALUE: cx.expr(a[0]) }, { EFFECT: 'GHOST' })); } },
    $stamp: { fn: cx => { cx.emit(pen('stamp')); } },
    $screens: { fn: cx => { if (S.ui.list.length) cx.emit(B.stack('event_broadcast', { BROADCAST_INPUT: 'screens' })); } },
    $voice: { fn: (cx, a) => { const v = cx.expr(a[0]); cx.emit(Array.from({ length: S.voices }, (_, i) => i + 1).reduceRight((rest, i) => B.ifElse(B.eq(v, i), [B.stack('event_broadcast', { BROADCAST_INPUT: 'voice ' + i })], rest && [rest]), null)); } },
    $voices: { fn: cx => { cx.emit(B.stack('event_broadcast', { BROADCAST_INPUT: 'voices' })); } },
    $hudChanged: { fn: cx => { cx.emit(B.stack('event_broadcast', { BROADCAST_INPUT: 'hud' })); } },
    $ms: { fn: () => B.mul(B.sub(B.reporter('sensing_dayssince2000', {}, {}), B.V('clock')), 86400000) }, // since the start of the frame
    $len: { fn: (cx, a) => B.strlen(cx.expr(a[0])) },
    $letter: { type: 'str', fn: (cx, a) => { const [s, i] = cx.many(a); return B.letter(s, i); } },
    $indexOf: { fn: (cx, a) => B.listIndex(cx.listOf(a[0]).list, cx.expr(a[1])) }
  };
  const setPicture = (cx, o, n) => {
    if (n.type === 'ConditionalExpression') { const c = cx.test(n.test), [, x] = cx.capture(() => setPicture(cx, o, n.consequent)), [, y] = cx.capture(() => setPicture(cx, o, n.alternate)); return cx.emit(B.ifElse(c, x, y)); }
    if (!rooms && !(typeof o === 'number' ? isSprite(scene.objects[o - 1]) : scene.objects.some(isSprite))) cx.fail(`${typeof o === 'number' ? `"${nameOf(o)}" is` : 'Nothing in the scene is'} a sprite: only those have a picture`, n);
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
        dt: V('dt', 'num', { readonly: true }), $now: V('time'), time: V('time', 'num', { readonly: true }), fps: V('fps', 'num', { readonly: true }), level: V('level', 'num', { readonly: true }), levels: { const: S.titles.length },
        'camera.x': V('camX'), 'camera.y': V('camY'), 'camera.z': V('camZ'), 'camera.yaw': V('camYaw'), 'camera.pitch': V('camPitch'), 'camera.fov': V('camFov'), 'camera.far': V('camFar'),
        'camera.rx': V('camPitch'), 'camera.ry': V('camYaw'),
        'mouse.x': mouse('sensing_mousex'), 'mouse.y': mouse('sensing_mousey'), 'mouse.down': { type: 'bool', get: () => { const d = B.reporter('sensing_mousedown', {}, {}); return S.touch ? B.and(d, B.eq(B.V('touch hit'), 0)) : d; } }, username: mouse('sensing_username', 'str'),
        PI: { const: Math.PI }, 'sky.time': V('dayT'), 'camera.object': { get: cx => { S.uses.camera = true; return engine(cx, 'camBy'); } }, 'camera.cutscene': { ...V('camScene', 'bool') }, paused: { type: 'bool', get: cx => { S.uses.halt = true; return B.gt(engine(cx, 'paused'), 0); } }, 'stats.faces': V('drawn', 'num', { readonly: true })
      },
      calls: {
        $ref: objRef, $touches: rt('touches', 'bool'),
        $send: {
          fn(cx, a, n) {
            const m = str(cx, a[0], 'The message name'); const hs = S.messages.get(m);
            if (!hs) cx.fail(`Nobody listens to "${m}": add on message "${m}" { ... } to a script`, n);
            const vals = a.slice(1, 1 + Math.max(...hs.map(h => h.unit.scope.get(h.fn).params.length))).map(x => ir(cx.spill(cx.expr(x))));
            for (const h of hs) { const f = h.unit.scope.get(h.fn), args = f.params.map((_, k) => vals[k] || ir(0)), [, c] = cx.capture(() => cx.callFn(f, args, false, n)), away = Z.of[h.unit.self - 1], dies = S.mortal.has(h.unit.self) ? B.eq(at('oLive', h.unit.self), 1) : null, here = away ? B.eq(at('zOn', away), 1) : null, live = dies && here ? B.and(dies, here) : dies || here; if (live) cx.emit(B.ifElse(h.state ? B.and(live, B.eq(B.V(cx.slot(h.unit.scope.get('$state'))), h.state)) : live, c)); else if (h.state) cx.emit(B.ifElse(B.eq(B.V(cx.slot(h.unit.scope.get('$state'))), h.state), c)); else for (const s of c) cx.emit(s); }
          }
        },
        all: { type: 'arr', fn: (cx, a, n) => { const tag = str(cx, a[0], 'The tag'); const ids = idsOf(scene, tag); if (!ids.length) cx.fail(`No object has the tag or name "${tag}"`, n); ids.forEach(i => S.listed.add(i)); const dies = ids.some(i => S.mortal.has(i)), leaves = ids.some(i => Z.of[i - 1]); if (dies || leaves) ids.only = o => { const a = B.eq(at('oLive', o), 1); return dies && leaves ? B.and(a, loaded(o)) : dies ? a : loaded(o); }; return ids; } },
        // is it in the game now?
        $here: { type: 'bool', fn: (cx, a) => { const o = one(cx, a[0]), live = S.mortal.size ? B.eq(at('oLive', o), 1) : true; return zoned ? B.and(live, loaded(o)) : live; } },
        count: { type: 'num', fn: (cx, a, n) => {
          const tag = str(cx, a[0], 'The tag'), ids = idsOf(scene, tag); if (!ids.length) cx.fail(`No object has the tag or name "${tag}"`, n);
          const t = cx.temp(), k = cx.temp(), l = cx.list(cx.unique('ids.' + tag), ids); cx.emit(B.set(t, 0)); cx.emit(B.forEach(k, ids.length, [B.change(t, at('oVis', at(l, B.V(k))))])); return B.V(t);
        } },
        spawn: { type: 'num', fn(cx, a, n, want) {
          const from = a[0]?.type === 'CallExpression' && a[0].callee.name === '$ref' ? a[0].arguments[0] : a[0], name = str(cx, from, 'What to spawn'), o = scene.objects.find(o => o.name === name);
          if (!o) cx.fail(`There is no object called "${name}" in the scene`, n); if (o.light) cx.fail('Lamps cannot be spawned', n);
          if (![1, 4, 5].includes(a.length)) cx.fail('spawn() needs a name and, if you want, a position and a direction: spawn("Bullet", self.pos, self.yaw)', n);
          const { first, ids } = S.pools.get(name), i = ids[0];
          const made = copies.fn(cx, [ir(first), ir(ids.length), ...(a.length > 1 ? a.slice(1, 4) : ['iX', 'iY', 'iZ'].map(l => ir(at(l, i)))), a[4] || ir(at('iRY', i))], n, want || S.early.has(name)), early = S.early.get(name); if (!early) return made;
          const id = cx.spillAlways(made); cx.emit(B.call(early, [id])); return id;
        } },
        key: { type: 'bool', fn: (cx, a) => { const k = keyOf(cx, a); return held(S.touch, k); } },
        ...saveApi(rt, ir),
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
        // a picture of the project, or one made in on export: a clone that costs nothing while it stays where it is
        image: { type: null, fn(cx, args, n) {
          const name = str(cx, args[0], 'The name of the picture'); if (args.length !== 3 && args.length !== 4) cx.fail('image() needs a name, a position and, if you want, a width: image("Map", 120, 60, 100)', n);
          const p = hud.image(scene.assets, name); if (!p) cx.fail(`There is no picture called "${name}"`, args[0]); const [x, y, w = p.w] = cx.many(args.slice(1));
          put(cx, hud.site(-p.k, p.w / 60, p.h / 60), 0, x, y, B.mul(w, 60 / p.w)); return '';
        } },
        ...Object.fromEntries(ONLY_HERE.filter(k => rooms ? k !== 'roomAt' : true).map(k => [k, { fn: (cx, a, n) => cx.fail(`${k}() is for on export { }, which runs once while the game is being made`, n) }])),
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
        startTexture: hueOn(1), stopTexture: hueOn(0), setTexture: hueTo((cx, i, h, a, n) => { if (a.length !== 2) cx.fail('setTexture() needs the name of the texture and the number of the color, from 0: setTexture("Neon", 1)', n); call(cx, 'hueTo', [i, B.mul(cx.expr(a[1]), h.per)]); }),
        music: { fn: (cx, a) => { const s = soundOf(cx, a); for (const b of musicTo(song(S.uses, s), a[1] ? cx.expr(a[1]) : 100)) cx.emit(b); } },
        stopMusic: { fn: cx => { for (const b of musicTo(0)) cx.emit(b); } },
        stopSounds: { fn: cx => { if (S.voices) call(cx, 'soundsOff', []); if (S.uses.songs) for (const b of musicTo(0)) cx.emit(b); cx.emit(B.stack('sound_stopallsounds')); } },
        log: { fn: (cx, a) => { cx.list('console'); cx.emit(B.push('console', cx.expr(a[0]))); } },
        showScreen: screenTo(1), hideScreen: screenTo(0), screenShown: { type: 'bool', fn: (cx, a, n) => B.eq(at('scOn', screen(cx, a, n)), 1) }, screenSeen: { type: 'bool', fn: (cx, a, n) => B.eq(at('scSee', screen(cx, a, n)), 1) }, clicked: { type: 'bool', fn: (cx, a, n) => { const v = a[0]?.type === 'Literal' && a[0].value, id = typeof v === 'number' ? v : ui.ids.get(v); if (!id) cx.fail(`There is no button "${v}": write clicked("Screen/Button")`, n); return B.eq(B.V('screen click'), id); } },
        pauseGame: haltTo(1), resumeGame: haltTo(0),
        playVideo: { fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the video'), i = ui.films.findIndex(f => f.name === name) + 1; if (!i) cx.fail(`There is no video called "${name}": import it in the Content Browser`, n); S.uses.film = true; cx.emit(B.set('film', i)); cx.emit(B.stack('event_broadcast', { BROADCAST_INPUT: 'film' })); } },
        setSky: { fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the sky'), i = name ? skies.known.get(name) : 0; if (i === undefined) cx.fail(`There is no sky called "${name}". Skies: ${[...new Set([...Object.keys(scene.assets?.skies || {}), ...Object.keys(SKIES)])].join(', ')}`, n); call(cx, 'skyTo', [i, a[1] ? cx.expr(a[1]) : 2]); } },
        penText: { type: null, fn: (cx, a, n, w) => texts.fn(cx, a, n, w) }, penRect: { type: null, fn: (cx, a, n, w) => rects.fn(cx, a, n, w) }, penBar: { type: null, fn: (cx, a, n, w) => bars.fn(cx, a, n, w) },
        'camera.from': { fn: (cx, a) => { S.uses.camera = true; if (a.length !== 1 && a.length !== 2) cx.fail('camera.from() needs the object to look from and, if you want, in how many seconds to get there: camera.from($Eye, 1)', a[0]); call(cx, 'setCamera', a.length > 1 ? cx.many(a) : [cx.expr(a[0]), 0]); } }, 'camera.back': { fn: (cx, a) => { S.uses.camera = true; call(cx, 'setCamera', [0, a.length ? cx.expr(a[0]) : 0]); } }, cameraReach: rt('cameraReach', 'num'), ...(!rooms && { cameraGoes: rt('carry') }),
        restart: { fn: cx => { cx.emit(B.set('restart', 1)); } },
        loadZone: zoneTo(1), unloadZone: zoneTo(0), zoneLoaded: { type: 'bool', fn: (cx, a, n) => B.eq(at('zOn', zone(cx, a, n)), 1) },
        // the level changes at the end of the frame
        loadLevel: { fn: (cx, a, n) => {
          if (a.length !== 1) cx.fail('loadLevel() needs the name of the level, or its number', n); let v = cx.expr(a[0]);
          if (typeof v === 'string' && isNaN(v)) { const i = S.titles.indexOf(v); if (i < 0) cx.fail(`There is no level called "${v}". Levels: ${S.titles.join(', ')}`, n); v = i + 1; }
          else if (B.isLit(v) && !(+v >= 1 && +v <= S.titles.length)) cx.fail(`There is no level ${v}: this game has ${S.titles.length}`, n);
          cx.emit(B.set('go', v));
        } },
        nextLevel: { fn: cx => { cx.emit(S.titles.length > 1 ? B.set('go', B.add(B.mod(B.V('level'), S.titles.length), 1)) : B.set('go', 1)); } },
        restartLevel: { fn: cx => { cx.emit(B.set('go', B.V('level'))); } },
        ...(rooms && { room: { type: 'num', fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the room'), i = rooms.findIndex(r => r.name === name); if (i < 0) cx.fail(`There is no room called "${name}" in the map`, n); return i + 1; } },
          portal: { type: 'num', fn: (cx, a, n) => { const name = str(cx, a[0], 'The name of the portal'), i = (scene.map.portals || []).findIndex(p => p.name === name); if (i < 0) cx.fail(`There is no portal called "${name}" in the map`, n); return i + 1; } } })
      },
      props: {
        x: prop('oX', { moves: 2 }), y: prop('oY', { moves: 2 }), z: prop('oZ', { moves: 2 }), ...(!rooms && { lx: local('lX'), ly: local('lY'), lz: local('lZ'), lrx: local('lRX'), lry: local('lRY'), lrz: local('lRZ') }),
        rx: prop('oRX', { moves: 2 }), ry: prop('oRY', { moves: 2 }), rz: prop('oRZ', { moves: 2 }), yaw: prop('oRY', { moves: 2 }), pitch: prop('oRX', { moves: 2 }), roll: prop('oRZ', { moves: 2 }),
        sx: prop('oSX', { moves: 1 }), sy: prop('oSY', { moves: 1 }), sz: prop('oSZ', { moves: 1 }),
        scale: { type: 'num', list: 'oSX', set(cx, o, v) { move(cx, o); if (!B.isLit(v) && v.op !== 'var') v = cx.spill(v); for (const l of ['oSX', 'oSY', 'oSZ']) cx.emit(B.setItem(l, o, v)); } },
        ...Object.fromEntries(['X', 'Y', 'Z'].map(k => ['speed' + k, { list: 'oV' + k, type: 'num', get: (cx, o, n) => { hasBody(cx, o, n); return at('oV' + k, o); }, set: (cx, o, v, n) => { hasBody(cx, o, n); cx.emit(B.setItem('oV' + k, o, v)); } }])),
        intensity: prop('oPow', { moves: 1 }), moving: prop('oMove', {}), coloring: prop('oTint', {}),
        visible: { list: 'oVis', type: 'bool', set(cx, o, v) { move(cx, o); setVis(cx, o, v); } }, grounded: prop('oGround', { type: 'bool', readonly: true }),
        ...(!rooms && { ground: prop('oBase', { readonly: true }), parent: { list: 'oPar', type: 'num', readonly: true, get: (cx, o) => tied ? at('oPar', o) : 0 } }),
        emitting: { type: 'bool', list: 'oPtB', get: (cx, o, n) => { needPart(cx, o, n); return B.eq(at('oPtB', o), 1e9); }, set(cx, o, v, n) { needPart(cx, o, n); call(cx, 'emitTo', [o, v]); } },
        color: { type: 'str', list: 'oMat', setNode: (cx, o, n) => setColor(cx, o, n) },
        picture: { type: 'str', list: 'oPic', setNode: setPicture },
        ...(rooms && { floorColor: roomColor('sFM', flatOf, 'sFT'), ceilingColor: roomColor('sCM', flatOf, 'sCT'), wallColor: roomColor('sWM', wallOf), floor: roomProp('sF'), ceiling: zoned ? { ...roomProp('sC'), set(cx, o, v) { S.movingRooms.add(typeof o === 'number' ? o - 1 : 0); if (typeof o !== 'number') rooms.forEach((_, i) => S.movingRooms.add(i)); const f = cx.globals.get('setCeiling'); f.used = true; cx.emit(B.call(cx.procOf(f), [o, v])); } } : roomProp('sC'), light: roomProp('sL'), 
          on: { list: 'oOn', type: 'bool', set(cx, o, v) { cx.emit(B.setItem('oOn', o, v)); } }, pressed: { list: 'oPressed', type: 'bool', readonly: true },
          open: { list: 'pOpen', type: 'bool', set(cx, o, v) { cx.emit(B.setItem('pOpen', o, v)); } }, to: { list: 'pTo', type: 'num', set(cx, o, v) { cx.emit(B.setItem('pTo', o, v)); } } })
      },
      methods: {
        forward: method('moveForward', null, { moves: 1, label: 'forward' }), right: method('moveRight', null, { moves: 1, label: 'right' }),
        physicsStep: { fn: (cx, o, a, n) => { place(cx, one(cx, o), n); call(cx, 'physicsStep', [cx.expr(o), ...cx.many(a)]); } },
        push: { fn: (cx, o, a, n) => { const i = one(cx, o), v = cx.many(a); if (v.length !== 3) cx.fail('push() needs the speed to give along x, y and z: $Ball.push(0, 6, 0)', n); hasBody(cx, i, n); call(cx, 'push', [i, ...v]); } },
        slide: method('moveAndSlide', 'bool', { moves: 1, label: 'slide', hint: 'object.slide(dx, dy, dz)' }),
        walkTo: { type: 'bool', fn: (cx, o, a, n, want) => {
          if (a.length < 2 || a.length > 5 || (a.length < 4 && typeof a[0].value === 'number' && a[0].type === 'Literal')) cx.fail('walkTo() needs where to go, the speed and, if you want, how near to stop: self.walkTo($Player, 3, 1.2)', n);
          const f = cx.globals.get('walkTo'), i = one(cx, o); place(cx, i, n); let v = cx.many(a);
          if (a.length < 4) { const p = B.isLit(v[0]) ? v[0] : cx.spill(v[0]); v = [at('oX', p), rooms ? at('oY', p) : B.add(at('oY', p), B.mul(B.sub(at('cY', p), at('hY', p)), at('oSY', p))), at('oZ', p), ...v.slice(1)]; }
          if (v.length < 5) v.push(1); f.used = true; cx.emit(B.call(cx.procOf(f), [i, ...v])); return want ? cx.spill(B.V(cx.retSlot(f))) : '';
        } },
        lookAt: method('lookAt', null, { moves: 1, label: 'lookAt' }), distanceTo: method('distanceTo', 'num'), touches: method('touches', 'bool'), ...(rooms && { sees: method('sees', 'bool'), use: method('use', 'bool') }),
        play: { fn: (cx, o, a, n) => {
          if (!a.length || a.length > 3) cx.fail('play() needs a sound and, if you want, from how far it is heard and how loud: self.play("Bell", 20, 100)', n);
          const s = S.uses.voice(soundOf(cx, a)), v = [1, 2].map(k => a[k] ? cx.expr(a[k]) : [NEW_SOUND.range, NEW_SOUND.volume][k - 1]); call(cx, 'soundFrom', [one(cx, o), s, ...v, 0]);
        } },
        emit: { fn: (cx, o, a, n) => { const i = one(cx, o); needPart(cx, i, n); if (a.length) cx.fail('emit() has no values: how many particles is in the Details of the emitter', n); call(cx, 'emitNow', [i]); } },
        startSound: singers(1), stopSound: singers(0),
        startMotion: motions(1), stopMotion: motions(0), startCutscene: scenes_(1), stopCutscene: scenes_(0), startColors: colorings(1), stopColors: colorings(0),
        ...(rooms ? { tintFloor: tintRoom('sFM', flatOf, 'sFT'), tintCeiling: tintRoom('sCM', flatOf, 'sCT'), tintWall: tintRoom('sWM', wallOf) } : { tint: { fn: (cx, o, a, n) => { const i = cx.expr(o); move(cx, i); const glow = typeof i === 'number' && !!scene.objects[i - 1].glow; cx.emit(B.setItem('oMat', i, shades(cx, a, n, c => baker.material(c, glow) + baker.mid))); } } }),
        ...(!rooms && {
          attach: { fn: (cx, o, a, n) => { if (a.length !== 1 && a.length !== 2) cx.fail('attach() needs the object to attach it to: $Sword.attach($Hand). For a camera, also in how many seconds to get there: $Camera.attach($Player, 1)', n); const i = one(cx, o); move(cx, i); call(cx, 'attachTo', [i, cx.expr(a[0])]); if (a[1]) { S.uses.camera = true; call(cx, 'cameraGlide', [i, cx.expr(a[1])]); } } },
          detach: { fn: (cx, o) => { const i = cx.expr(o); move(cx, i); call(cx, 'detach', [i]); } },
          part: { type: 'num', fn: (cx, o, a, n) => {
            const name = str(cx, a[0], 'The name of the part'), i = cx.expr(o), find = q => scene.objects.indexOf(below(scene.objects, q.id).find(c => c.name === name)) + 1;
            if (typeof i === 'number') return find(scene.objects[i - 1]) || cx.fail(`Nothing called "${name}" is attached to "${nameOf(i)}"`, n);
            const all = scene.objects.map(find); if (!all.some(Boolean)) cx.fail(`Nothing called "${name}" is attached to an object`, n); all.filter(Boolean).forEach(k => S.listed.add(k)); return at(cx.list(cx.unique('part.' + name), all), i);
          } },
          animate: { fn: (cx, o, a, n) => { if (a.length !== 1 && a.length !== 2) cx.fail('animate() needs the name of the animation and, if you want, its speed: self.animate("Walk", 1.5)', n); const i = one(cx, o); call(cx, 'playClip', [i, clipOf(cx, i, a[0], n), a[1] ? cx.expr(a[1]) : 1]); } },
          stopAnimation: { fn: (cx, o) => { cx.emit(B.setItem('aClip', cx.expr(o), 0)); } },
          animating: { type: 'bool', fn: (cx, o, a, n) => { const i = one(cx, o); return a.length ? B.eq(at('aClip', i), clipOf(cx, i, a[0], n)) : B.gt(at('aClip', i), 0); } }
        }),
        destroy: { fn: (cx, o) => { let i = cx.expr(o); move(cx, i); if (!B.isLit(i) && i.op !== 'var') i = cx.spill(i); setVis(cx, i, 0); cx.emit(B.setItem('oLive', i, 0)); } },
        hide: { fn: (cx, o) => { move(cx, cx.expr(o)); setVis(cx, cx.expr(o), 0); } }, show: { fn: (cx, o) => { move(cx, cx.expr(o)); setVis(cx, cx.expr(o), 1); } }
      }
    }
  };
}

const walk = (n, f) => { if (!n || typeof n !== 'object') return; if (n.type) f(n); for (const k in n) if (k !== 'loc' && k[0] !== '_' && typeof n[k] === 'object') { if (Array.isArray(n[k])) n[k].forEach(c => walk(c, f)); else walk(n[k], f); } };

let preset = {}; // what on export gave to game.*, for the game that is being built
/** Do the other scripts of the scene speak of a variable of this one? */
const elsewhere = (scene, asset) => name => { const re = new RegExp(`\\.\\s*${name}\\b`); return Object.values(scene.assets?.scripts || {}).some(src => re.test(src)); };
/** Turn the event handlers of a script into $start / $tick / $gui functions appended to its tree. */
function expandEvents(unit, scene, self, S) {
  const { ast } = unit; const { handlers, states, timers, waits } = ast;
  const exprs = {}; let src = '', start = '', tick = '', gui = '';
  const guard = (h, code) => h.state ? `if ($state == ${states.indexOf(h.state) + 1}) { ${code} }\n` : code + '\n';
  if (states.length) {
    const on = (type, v) => handlers.filter(h => h.type === type).map(h => `if (${v} == ${states.indexOf(h.state) + 1}) ${h.fn}();`).join(' ');
    // what was waiting when the state was left does not go on when it comes back
    const forget = waits.filter(w => w.state).map(w => `if (s == ${states.indexOf(w.state) + 1}) ${w.pc} = 0;`).join(' ');
    src += `let $state = 1;\nfunction $go(s) { ${on('leave', '$state')} $state = s; ${forget} ${on('enter', 's')} }\n`;
    start += '$go(1);\n';
  }
  for (const w of waits) tick += guard(w, `if (${w.pc} > 0) { ${w.time} -= dt; if (${w.time} <= 0) ${w.fn}(); }`);
  for (const t of timers) tick += t.again ? `if (${t.v}.length > 0) { let i = 0; while (i < ${t.v}.length) { if (${t.v}[i] <= $now) { ${t.v}.splice(i, 1); ${t.fn}(); } else i++; } }\n` : `if (${t.v} > 0) { ${t.v} -= dt; if (${t.v} <= 0) ${t.fn}(); }\n`;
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

/** The lists for walkTo(), if a script uses it. */
function findWays(scene, baker, sector) {
  const L = baker.lists, C = baker.consts, sources = scene.assets?.scripts || {}, small = (i, k) => Math.abs(L['i' + k][i] || 1);
  const w = walkers(scene, sources, (o, i) => sector ? { r: small(i, 'SX') / 2, tall: small(i, 'SY') } : { r: Math.max(L.hX[i] * small(i, 'SX'), L.hZ[i] * small(i, 'SZ')), tall: 2 * L.hY[i] * small(i, 'SY') }); if (!w) return null;
  let ground, doors = [];
  if (sector) {
    const rooms = scene.map.rooms.map((q, i) => ({ name: q.name, floor: L.sF[i], ceiling: L.sC[i], points: q.points.map(p => [+p[0], +p[1]]) })), text = Object.values(sources).join('\n'), moving = new Set((scene.movingRooms || []).map(i => rooms[i]?.name));
    for (const m of text.matchAll(/room\(\s*"([^"]+)"\s*\)\.ceiling\s*[-+*/]?=[^=]/g)) moving.add(m[1]);
    ground = roomGround(rooms, L.eX.map((x, i) => [[x, L.eZ[i]], [L.eEX[i], L.eEZ[i]]]), (x, z) => roomAt(rooms, x, z), moving, w);
    // through a portal: from in front of it to a step beyond, which is in front of the other one
    L.pX.forEach((x, i) => { const q = L.pTo[i] - 1; if (q < 0 || !L.pOpen[i] || L.pHalf[i] < w.r) return; const k = w.r + 0.35, s = L.sF; doors.push({ x: x - L.pNX[i] * k, z: L.pZ[i] - L.pNZ[i] * k, y: s[L.pSec[i] - 1], ax: x + L.pNX[i] * 0.4, az: L.pZ[i] + L.pNZ[i] * 0.4, tx: L.pX[q] - L.pNX[q] * k, tz: L.pZ[q] - L.pNZ[q] * k, ty: s[L.pSec[q] - 1] }); });
  } else ground = solidGround(L, C.NFIXED, w);
  if (!ground) ground = { lo: [0, 0], hi: [1, 1], step: 0.3, tall: 1, index() {}, spans: () => [] };
  // who a walker goes around: solid things that can move, and the other walkers
  const walks = o => (o.scripts || []).some(s => /\bwalkTo\s*\(/.test(sources[s.asset] || s.code || '')), crowd = scene.objects.flatMap((o, i) => walks(o) || (o.solid && (sector || L.oDyn[i])) ? [i + 1] : []); L.avO = crowd.length > 1 ? crowd : []; L.oAv = scene.objects.map(() => 0); C.CROWD = L.avO.length;
  const nav = navOf(ground, w.r, doors); Object.assign(L, nav.lists); L.oNav = scene.objects.map(() => 0); Object.assign(C, nav.consts); return nav;
}

/**
 * Bake and compile levels together: one engine, and the scripts and data of each.
 * @param list [{ scene, promoted: objects that scripts turned out to move, pools, mortal }]
 */
function compileOnce(list, hide, { titles, first = 1, controls, ui, skies, voices = 0, at: only = 0 }) {
  doing('scene'); const touch = controls?.on ? touchControls(controls, k => KEYS[k.toLowerCase()] || k.toLowerCase()) : null;
  const hud = new Hud(), keys = new Set(), sector = list[0].scene.type === 'sector', uses = {}; let shared, before = skies.costumes.length; const cx = new Compiler(), pictures = new Pictures(), heard = []; if (list.some(({ scene: s }) => s.settings?.music?.name || Object.values(s.assets?.scripts || {}).some(t => /\bmusic\s*\(/.test(String(t))))) { uses.songs = []; cx.variable('music'); cx.variable('music volume'); } uses.voice = name => { let i = heard.indexOf(name); if (i < 0) i = heard.push(name) - 1; return i + 1; };
  const hues = uses.hues = huesIn(list.map(l => l.scene));
  const levels = list.map(({ scene, promoted, pools, mortal, trees }, i) => {
    const S = { mortal, early: new Map(), pools: new Map(), pool: [], promoted, request: new Set(), listed: new Set(), movingRooms: new Set(), keys, messages: new Map(), anyMoved: false, hud, titles, touch, ui, skies, uses, voices }, at = list.length > 1 ? i : only;
    for (const [name, ids] of pools) { S.pools.set(name, { first: S.pool.length, ids }); S.pool.push(...ids); }
    const baker = sector ? new SectorBaker(scene, { skies, at, shared, inPool: new Set(S.pool) }).bake() : new Baker(scene, { skies, at, hide, before, pictures, inPool: new Set([...S.pool, ...[...trees.values()].flat()]) }).bake(promoted); baker.consts.LIVES = mortal.size ? 1 : 0; if ((baker.walks = findWays(scene, baker, sector))) uses.walk = true;
    baker.consts.NSCREEN = ui.list.length; for (const [k, l] of [['motion', 'oMove'], ['colors', 'oTint']]) baker.lists[l] = scene.objects.some(o => o[k] || (k === 'motion' && o.cutscene)) ? scene.objects.map(() => 0) : [];
    const sing = soundLists(scene, voices, (name, o) => { if (!scene.assets?.sounds?.[name]) throw Object.assign(new Error(`"${o.name}" uses the sound "${name}", which does not exist`), { unit: o.name }); return uses.voice(name); }); Object.assign(baker.lists, sing.lists); Object.assign(baker.consts, sing.consts);
    const body = bodyLists(scene); Object.assign(baker.lists, body.lists); Object.assign(baker.consts, body.consts);
    const hue = hueLists(hues, scene.assets, baker.hues); Object.assign(baker.lists, hue.lists); Object.assign(baker.consts, hue.consts);
    if (sector) shared = baker.shared; else before += baker.costumes.length;
    const main = scene.objects.indexOf(mainOf(scene.objects)) + 1, look = main && scene.objects[main - 1].camera; Object.assign(baker.consts, { MAIN: main, MAINW: main && look.view === 'fixed' && !look.target ? 1 : 0 });
    const cam = baker.set.camera; baker.lists.pool = S.pool;
    ['sunX', 'sunY', 'sunZ'].forEach((k, i) => { baker.consts[k] = baker.sunHalf[i]; });
    Object.assign(baker.consts, { 'first camX': cam.x, 'first camY': cam.y, 'first camZ': cam.z, 'first camYaw': cam.yaw, 'first camPitch': cam.pitch, 'first camFov': cam.fov, 'first camFar': cam.far });
    return { scene, S, baker, pools, mortal, trees };
  });
  doing(hide ? 'blocks' : 'scripts'); const { fixed, vary } = linkConsts(levels.map(l => l.baker.consts)), many = levels.length > 1, level = B.V('level'), S = levels[0].S;
  // engine
  for (const l of levels) l.api = makeApi(l.scene, l.baker, l.S);
  cx.variable('level', first); cx.variable('go', 0);
  for (const k in fixed) cx.globalConst(k, fixed[k]);
  for (const k in vary) cx.globalVar(k, vary[k][first - 1]);
  for (const l of levels) for (const k in l.baker.lists) if (!cx.lists.has(k)) cx.globalList(k, []);
  const talk = voiceLists(voices); for (const k in talk) cx.globalList(k, talk[k]);
  const uiLists = ui.lists(); for (const k in uiLists) cx.globalList(k, uiLists[k]); for (const v of ['loading', 'screen click', 'film']) cx.variable(v);
  for (const k of LATE) if (!cx.lists.has(k)) cx.globalList(k, []);
  const hudLists = hud.lists(); for (const [k, v] of Object.entries(hud.consts())) cx.globalConst(k, v);
  for (const k in hudLists) cx.globalList(k, hudLists[k], k === 'hudT' ? 'str' : 'num');
  for (const k in SAVE_LISTS) cx.globalList(k, SAVE_LISTS[k], k === 'topS' ? 'num' : 'str');
  cx.globals.set('board', { kind: 'var', name: 'board', base: BOARD, t: 'str', assigned: true, external: true }); if (touch) for (const n of touch.names) cx.variable(n);
  const font = buildFont();
  cx.globalList('glyphs', font.glyphs, 'str'); cx.globalList('glyphAt', font.at); cx.globalList('strokeX', font.x); cx.globalList('strokeY', font.y);
  const camera = {}; for (const k of ['camX', 'camY', 'camZ', 'camYaw', 'camPitch', 'camFov', 'camFar']) { camera[k] = 'first ' + k in fixed ? fixed['first ' + k] : B.V('first ' + k); cx.globalVar(k, levels[first - 1].baker.consts['first ' + k]); }
  for (const k of ['dt', 'time', 'fps', 'restart']) cx.globalVar(k, 0); cx.globalVar('detail', 1); cx.globalVar('grain', 1); cx.globalVar('strain', 0); cx.globalVar('rest', 26); cx.globalVar('pace', 1); cx.globalVar('load', 0); cx.globalVar('took', 0); cx.globalVar('before', 0); cx.globalVar('found', 0); cx.globalVar('hurry', 1); cx.globalVar('yawWas', 0); cx.globalVar('onTop', 0);
  const engine = cx.addUnit({ name: 'engine', prefix: '', src: (sector ? sectorRuntime : runtime) + saveRuntime + (uses.walk ? navRuntime(sector, levels.some(l => l.baker.consts.CROWD)) : ''), runtime: true, api: { values: {}, calls: levels[0].api.runtime.calls, props: {}, methods: {} } });
  if (cx.globals.has('camScene')) cx.globals.get('camScene').assigned = true; // only scripts write it: without this it would count as always 0

  // scripts: one specialised copy per object, so `self` is a compile-time constant
  for (const [at, l] of levels.entries()) {
  const { scene, S, api } = l, units = l.units = [];
  scene.objects.forEach((o, i) => (o.scripts || []).forEach(s => {
    const src = scene.assets?.scripts?.[s.asset];
    if (src === undefined) throw new CompileError(`Script "${s.asset}" does not exist`, o.name);
    const self = i + 1;
    units.push(cx.addUnit({
      name: s.asset, object: o.name, self, always: !!o.always, late: !!s.late, prefix: `${at ? titles[at] + '/' : ''}${o.name}.`, api: { values: api.user.values, calls: { ...api.runtime.calls, ...api.user.calls }, props: api.user.props, methods: api.user.methods }, consts: { self: { value: self, type: 'num' } }, src,
      parse: text => {
        const ast = parseAteraScript(text);
        for (const d of ast.body) if (d.type === 'VariableDeclaration' && d.declarations[0].prop) {
          const v = s.props?.[d.declarations[0].id.name]; if (v !== undefined && v !== '') d.declarations[0].init.value = v;
        }
        return without(ast, s.made, elsewhere(scene, s.asset));
      },
      expand: u => expandEvents(u, scene, self, S)
    }));
  }));
  }
  // what scripts know of each other: variables of other objects and values sent with a message
  for (const l of levels) {
    const { scene, units, S, pools, trees } = l, nameOf = i => scene.objects[i - 1].name;
    cx.link(units, { size: scene.objects.length, nameOf, idOf: (n, u) => n.type === 'Identifier' && n.name === 'self' ? u.self : n.type === 'CallExpression' && n.callee.name === '$ref' ? scene.objects.findIndex(o => o.name === n.arguments[0].value) + 1 || cx.fail(`There is no object called "${n.arguments[0].value}" in the scene`, n) : 0 });
    for (const u of units) for (const [n, fn] of u.sends || []) for (const h of S.messages.get(n.arguments[0].value) || []) { const f = h.unit.scope.get(h.fn); fn?.callees.add(f); u.calls.push([f, { arguments: n.arguments.slice(1) }]); }
    // copies whose variables can be set by who spawns them get their first values at once, and not at the end of the frame
    for (const [name, ids] of pools) if (units.some(u => (ids.includes(u.self) || ids.some(i => trees.get(i)?.includes(u.self))) && [...u.scope.values()].some(b => b.outer))) S.early.set(name, { code: cx.unique(`ƒ ${name}.first values`) + ' %s', params: ['id'], ids: ['p0'] });
  }
  cx.inferTypes();

  const engineInit = cx.lowerInit(engine);
  for (const l of levels) {
  const { scene, units, pools, mortal, trees } = l;
  // copies made by spawn() set their variables and run "on start" when they appear, the others when the game begins
  const roots = [...pools.values()].flat(), copies = new Set([...roots, ...roots.flatMap(i => trees.get(i) || [])]), born = [], firsts = new Map();
  const inits = units.filter(u => !copies.has(u.self)).flatMap(u => cx.lowerInit(u));
  for (const i of roots) {
    const own = units.filter(u => u.self === i || trees.get(i)?.includes(u.self)); if (!own.length) { born.push([i, []]); continue; }
    const early = l.S.early.get([...pools].find(([, ids]) => ids.includes(i))[0]), first = own.flatMap(u => cx.lowerInit(u));
    if (early) { if (!firsts.has(early)) firsts.set(early, []); firsts.get(early).push(B.ifElse(B.eq(B.ARG('id'), i), first)); }
    const body = [...(early ? [] : first), ...own.filter(u => u.has.start).flatMap(u => cx.invoke(u, '$start'))];
    const proc = { code: cx.unique(`ƒ ${scene.objects[i - 1].name}.born`), params: [], ids: [] }; cx.procs.push({ proc, body }); born.push([i, [B.call(proc, [])], early ? [B.call(early, [i])] : []]);
  }
  for (const [proc, body] of firsts) cx.procs.push({ proc, body });
  // scripts of an object that is not in the game do not run
  const invoke = (name, list = units) => {
    const out = [], by = new Map(); for (const u of list) if (u.has[name.slice(1)]) { if (!by.has(u.self)) by.set(u.self, []); by.get(u.self).push(...cx.invoke(u, name)); }
    // the scripts of a zone are together, behind one test
    const groups = new Map(), to = i => { const z = name === '$start' ? 0 : l.baker.zones.of[i - 1]; if (!z) return out; if (!groups.has(z)) { const g = []; groups.set(z, g); out.push({ z, g }); } return groups.get(z); };
    for (const [i, calls] of by) if (mortal.has(i)) to(i).push(B.ifElse(B.eq(at('oLive', i), 1), calls)); else to(i).push(...calls);
    return out.map(s => s.g ? B.ifElse(B.eq(at('zOn', s.z), 1), s.g) : s);
  };
  const own = units.filter(u => !u.always), over = units.filter(u => u.always), starts = [...invoke('$start', units.filter(u => !copies.has(u.self) && !u.late)), ...invoke('$start', units.filter(u => !copies.has(u.self) && u.late)), ...born.filter(([i, c]) => c.length && !scene.objects[i - 1].unborn).flatMap(([, c, v]) => [...v, ...c])], ticks = [...invoke('$tick', own.filter(u => !u.late)), ...invoke('$tick', own.filter(u => u.late))], guis = invoke('$gui', own); l.uiTicks = invoke('$tick', over); l.uiGuis = invoke('$gui', over);
  const tune = scene.settings?.music; if (tune?.name) { if (!scene.assets?.sounds?.[tune.name]) throw new Error(`The music of the level, "${tune.name}", does not exist: choose another in Level Settings`); starts.unshift(...musicTo(song(uses, tune.name), Math.max(0, Math.min(100, +(tune.volume ?? 100))))); }
  l.starts = starts; l.ticks = ticks; l.guis = guis; l.inits = inits;
  l.bornNow = born.length ? [B.ifElse(B.eq(B.V(cx.slot(cx.globals.get('born'))), 1), [B.set(cx.slot(cx.globals.get('born')), 0), ...born.map(([i, c]) => B.ifElse(B.eq(at('oLive', i), 2), [B.setItem('oLive', i, 1), ...c]))])] : [];
  }
  // with particles: at the start the game sees how fast this computer is
  const tests = levels.some(l => l.baker.consts.PARTS && l.baker.consts.ADAPT) ? cx.invoke(engine, 'speedTest') : [], reset = cx.invoke(engine, 'reset'), render = cx.invoke(engine, 'render');
  cx.lowerFunctions();
  const film = uses.film || ui.intro > 0, stops = ui.list.length > 0 || film || uses.halt, E = n => B.V(cx.slot(cx.globals.get(n))), first_ = stops ? cx.invoke(engine, 'screensAt', [1]) : [], begins = stops ? cx.invoke(engine, 'screensAt', [2]) : [], lookBefore = uses.camera ? cx.invoke(engine, 'cameraBefore') : [], looks = [...(uses.camera ? cx.invoke(engine, 'cameraFrom') : []), ...(voices ? cx.invoke(engine, 'hear') : []), ...(hues.length ? cx.invoke(engine, 'hues') : [])];
  const loads = ui.loading.some(l => l.k), screenTo = k => cx.invoke(engine, 'screenTop', [k]), loadK = B.V('load screen'), showLoad = loads ? screenTo(loadK) : [], hideLoad = loads ? screenTo(0) : [];
  // only now it is known if something is shown on screen
  const shown = hud.F.length > 0, hudEnd = shown ? cx.invoke(engine, 'hudEnd') : [], hudReset = shown ? cx.invoke(engine, 'hudReset') : [];
  cx.lowerFunctions();

  const days = B.reporter('sensing_dayssince2000', {}, {});
  const S_ = levels[0], loader = { code: 'load level', params: [], ids: [] };
  const shared_ = [...cx.globals.values()].filter(b => b.name.startsWith('game.') && b.v).map(b => B.set(b.v, preset[b.name.slice(5)] ?? (b.t === 'str' ? '' : 0)));
  const keyNow = [...keys].flatMap(k => [B.set('key was ' + k, B.V('key ' + k)), B.set('key ' + k, B.add(held(touch, k), 0))]);
  cx.variable('clock');
  // load: ms of the faster of the last two frames, so that one hiccup of the browser changes nothing. Late: at once to about what is needed,
  // in proportion. Early: back a little at a time, faster if there is a lot of room. Textures are the first thing to become simpler, down to none at all (8), and the last to come back
  const V = B.V, most = sector ? 3 : 2.4, tex = 'TEX' in vary ? B.eq(V('TEX'), 1) : fixed.TEX, up = (v, max) => [B.set(v, B.mul(V(v), B.div(V('load'), 26))), B.ifElse(B.gt(V(v), max), [B.set(v, max)])], down = (v, by) => [B.set(v, B.mul(V(v), B.sub(1, B.mul(B.sub(26, V('load')), by)))), B.ifElse(B.lt(V(v), 1), [B.set(v, 1)])];
  const simpler = up('detail', most), richer = down('detail', 0.004);
  const when = (a, b) => typeof tex === 'object' ? [B.ifElse(tex, a, b)] : tex ? a : b;
  const slower = when([B.ifElse(B.lt(V('grain'), 8), up('grain', 8), simpler)], simpler), faster = when([B.ifElse(B.gt(V('detail'), 1), richer, down('grain', 0.005))], richer);
  // strain: late for ten frames with everything already reduced. Then shadows are left out of the floors. They come back when all the rest has and a frame takes less than rest, that is less each time they had to go again: no coming and going
  const tired = sector ? [] : [B.ifElse(B.and(B.gt(V('load'), 28), B.gt(V('detail'), most - 0.01)), [B.change('strain', 1), B.ifElse(B.gt(V('strain'), 9), [B.ifElse(B.and(B.lt(V('strain'), 11), B.gt(V('rest'), 12)), [B.change('rest', -4)]), B.set('strain', 40)])], [B.ifElse(B.lt(V('strain'), 10), [B.set('strain', 0)], [B.ifElse(B.and(B.lt(V('load'), V('rest')), B.lt(V('detail'), 1.01)), [B.change('strain', -0.2)])])])];
  const each = f => byLevel(level, levels.map(f)), adapt = levels.some(l => l.baker.consts.ADAPT);
  const running = B.eq(B.add(E('paused'), film ? B.V('film') : 0), 0), only_ = (test, body) => stops && body.length ? [B.ifElse(test, body)] : body;
  const frame = [
    B.set('dt', B.mul(B.sub(days, B.V('clock')), 86400)), B.set('clock', days),
    B.ifElse(B.gt(B.V('dt'), 0.1), [B.set('dt', 0.1)]),
    ...only_(running, [B.change('time', B.V('dt'))]),
    B.ifElse(B.gt(B.V('dt'), 0.005), [B.set('fps', B.add(B.mul(B.V('fps'), 0.9), B.div(0.1, B.V('dt'))))]), // not in the first frames, that have no time before them
    ...(touch?.frame || []), ...keyNow, ...lookBefore, ...only_(running, each(l => [...l.ticks, ...l.bornNow])), ...each(l => l.uiTicks), ...(stops ? [B.set('screen click', 0)] : []), ...looks,
    // while the game waits the picture stays where it is, and costs nothing
    ...(stops ? [B.ifElse(B.or(running, B.gt(B.add(E('redraw'), E('penned')), 0)), [B.set(cx.slot(cx.globals.get('redraw')), 0), ...render], [B.stack('control_wait', { DURATION: 0 })])] : render), ...only_(B.eq(E('hudOff'), 0), each(l => l.guis)), ...each(l => l.uiGuis), ...hudEnd,
    // how long this frame took, in ms: Scratch allows 33
    ...only_(uses.camera && cx.globals.has('camScene') ? B.or(running, B.gt(E('camScene'), 0)) : running, adapt ? [B.set('took', B.mul(B.sub(days, B.V('clock')), 86400000)), B.set('load', B.V('took')), B.ifElse(B.lt(B.V('before'), B.V('took')), [B.set('load', B.V('before'))]),
      
      // while the camera turns fast the next frame can be very different, and details are seen less: keep some time aside
      B.set('hurry', 1), B.ifElse(B.gt(B.reporter('operator_mathop', { NUM: B.sub(B.V('camYaw'), B.V('yawWas')) }, { OPERATOR: 'abs' }), 1.5), [B.set('hurry', 1.1), B.set('load', B.mul(B.V('load'), 1.1))]), B.set('yawWas', B.V('camYaw')),
      B.ifElse(B.gt(B.V('load'), 28), slower, [B.ifElse(sector ? B.lt(B.V('load'), 25) : B.and(B.lt(B.V('load'), 25), B.or(B.lt(B.V('held'), 1), B.gt(B.V('held'), 90))), faster)]), ...tired, B.set('before', B.V('took'))] : [])
  ];
  // loading: in parts, so that what is on the screen keeps moving, and at least for the time chosen by the user
  const nap = B.stack('control_wait', { DURATION: 0 }), left = B.mul(B.sub(B.V('load end'), days), 86400), part = i => ({ code: 'load level ' + (i + 1), params: [], ids: [] });
  const loadNow = many ? [B.stack('looks_switchbackdropto', { BACKDROP: level }), B.call(loader, [])] : [], parts = Array.from({ length: loads && many ? 6 : 0 }, (_, i) => part(i));
  const loadSeen = [B.set('load screen', B.item('load screens', level)), B.set('loading', 0), B.ifElse(B.gt(loadK, 0), [B.set('load end', B.add(days, B.div(B.item('load times', level), 86400))), ...showLoad, nap, nap, ...(many ? [B.stack('looks_switchbackdropto', { BACKDROP: level }), ...parts.flatMap((p, i) => [B.call(p, []), B.set('loading', (i + 1) / 12), nap])] : [])], loadNow)];
  const loadLast = loads ? [B.ifElse(B.and(B.gt(loadK, 0), B.eq(B.V('load new'), 1)), [B.until(B.lt(left, 0), [B.set('loading', B.sub(1, B.mul(B.div(left, B.item('load times', level)), many ? 0.5 : 1))), nap]), B.set('loading', 1), nap, ...hideLoad, B.set('clock', days)])] : [];
  const watchFilm = k => film ? [B.set('film', k), B.stack('event_broadcast', { BROADCAST_INPUT: 'film' }), B.until(B.eq(B.V('film'), 0), [nap])] : [];
  const main = [
    B.stack('looks_show'),
    B.stack('looks_switchcostumeto', { COSTUME: 'blank' }),
    B.stack('looks_setsizeto', { SIZE: B.reporter('operator_divide', { NUM1: 1, NUM2: 0 }, {}) }), // infinite size: no stage fencing
    B.stack('pen_penUp'),
    B.set('fps', 30), ...(uses.songs ? [B.set('music', 0), B.set('music volume', 100)] : []), ...(tests.length ? [B.set('pace', 99), B.set('clock', days), ...Array.from({ length: 5 }, () => [...tests, B.stack('control_wait', { DURATION: 0 })]).flat()] : []), ...(touch?.before || []), ...(shown ? [B.set('hudMade', 0)] : []), ...(many || loads ? [B.set('loaded', 0)] : []), ...(film ? [B.set('film', 0)] : []), ...(stops ? [B.set('screen click', 0)] : []), ...(ui.intro ? watchFilm(ui.intro) : []),
    B.forever([
      B.set('time', 0), B.set('restart', 0), ...(cx.lists.has('console') ? [B.clearList('console')] : []), ...shared_, B.set('level', first), ...(stops ? [B.set('begins', 1)] : []),
      B.until(B.eq(B.V('restart'), 1), [
        ...(loads ? [B.set('load new', 0)] : []), ...(many || loads ? [B.ifElse(B.not(B.eq(B.V('loaded'), level)), [B.set('loaded', level), ...(loads ? [B.set('load new', 1), ...loadSeen] : loadNow)])] : []),
        B.set('go', 0), ...Object.entries(camera).map(([k, v]) => B.set(k, v)), B.set('clock', days), ...[...keys].map(k => B.set('key ' + k, 1)),
        ...engineInit, ...hudReset, ...reset, ...(uses.camera ? ['camBy', 'camLeft', 'camScene'].map(k => B.set(cx.slot(cx.globals.get(k)), 0)) : []), ...(stops ? [B.ifElse(B.eq(B.V('begins'), 1), [B.set('begins', 0), ...first_], begins)] : []), ...each(l => [...l.inits, ...l.starts]), ...loadLast,
        B.until(B.not(B.eq(B.add(B.V('restart'), B.V('go')), 0)), frame),
        B.ifElse(B.not(B.eq(B.V('go'), 0)), [B.set('level', B.V('go'))])
      ])
    ])
  ];
  for (const l of levels) l.baker.finish(); pictures.place(before + 1); // 1: the blank one
  for (const v of ['loaded', 'begins', 'load screen', 'load end', 'load new']) cx.variable(v); if (loads) { cx.lists.set('load screens', ui.loading.map(l => l.k)); cx.lists.set('load times', ui.loading.map(l => l.seconds)); }
  if (many) {
    for (const v of ['load row', 'load from', 'load i']) cx.variable(v);
    const { lists, load } = linkLists(levels.map(l => l.baker.lists), listsIn([main, ...cx.procs.map(p => p.body)]), level);
    for (const k in lists) cx.lists.set(k, lists[k]);
    const body = [...Object.entries(vary).map(([k, v]) => B.set(k, B.item('load consts ' + k, level))), ...load]; if (!parts.length || ui.loading.some(l => !l.k)) cx.procs.push({ proc: loader, body });
    // the last part also has what is left over; a part begins where a list does
    const cuts = parts.map((_, i) => { let k = Math.round(body.length * i / parts.length); while (i && k < body.length && body[k].op !== 'data_deletealloflist') k++; return k; }); parts.forEach((p, i) => cx.procs.push({ proc: p, body: body.slice(cuts[i], cuts[i + 1] ?? body.length) }));
    for (const k in vary) cx.lists.set('load consts ' + k, vary[k]);
  } else for (const k in S_.baker.lists) cx.lists.set(k, S_.baker.lists[k]);
  return { cx, levels, main, hud, touch, film, stops, pictures, heard, songs: uses.songs };
}

/** The songs of a game, by number: they are known when they are met. */
const song = (uses, n) => { if (!uses.songs.includes(n)) uses.songs.push(n); return uses.songs.indexOf(n) + 1; };
/** Objects that scripts turn out to move, hide or recolor are promoted to movable, then the level is compiled again. */
function settle(scene, at, opt) {
  if (!scene.objects.length) scene = { ...scene, objects: [{ name: 'Empty', mesh: 'empty' }] };
  if (scene.type === 'sector') scene = { ...scene, objects: scene.objects.map(o => ({ ...o, mobility: 'movable' })) };
  else scene = moveTogether(scene);
  const real = scene.objects.length, all = withCopies(scene), promoted = new Set(); let r; scene = all.scene;
  for (let i = 0; i < 4; i++) {
    r = compileOnce([{ ...all, promoted }], false, { ...opt, at }); const { S } = r.levels[0];
    const more = [...S.request, ...(S.anyMoved ? S.listed : [])].filter(o => !promoted.has(o) && !realTime(scene.objects[o - 1]));
    for (const o of more) for (const q of below(scene.objects, scene.objects[o - 1].id)) { const k = scene.objects.indexOf(q) + 1; if (!promoted.has(k) && !more.includes(k) && q.mobility !== 'movable') more.push(k); }
    if (!more.length) break;
    more.forEach(o => promoted.add(o));
  }
  const { movingRooms } = r.levels[0].S, moves = movingRooms.size > 0; if (moves) scene = { ...scene, movingRooms: [...movingRooms] };
  return { ...all, scene, promoted, real, r: moves ? null : r };
}
/**
 * Compile a project, with all its levels. Returns { json, files, blockCount, stats }. `quick` skips the search for hidden objects,
 * `first` is the number of the level where the game begins.
 */
/** Strokes of the textures. Lamps and shadows cut a big textured surface, such as a sea, in pieces that are all different, and each has its own. */
const STROKES = ['hP', 'hU', 'hV', 'rP', 'rN', 'rW', 'rC', 'rM', 'kA', 'kB', 'kQ'];
/** When the strokes are too many for a list of Scratch, the biggest textured surface gets the same light everywhere, and is not cut. */
export function buildGame(project, opt) {
  const even = []; for (;;) try { const p = buildOnce(project, opt); for (const n of even) p.stats.warnings.push(`The light is the same all over "${n}": lamps and shadows cut its texture in too many pieces. A bigger Texture size leaves room for them`); return p; } catch (e) {
    if (!STROKES.includes(e.list) || even.length > 3) throw e; const all = [project, ...(project.levels || []).map(l => l.data).filter(Boolean)], size = o => { const [a, b] = [o.sx, o.sy, o.sz].map(Math.abs).sort((x, y) => y - x); return a * b / (o.textureSize || 1) ** 2; };
    const big = all.flatMap(l => l.objects || []).filter(o => o.texture && o.mobility !== 'movable' && o.bake !== false).sort((a, b) => size(b) - size(a))[0]; if (!big) throw e; even.push(big.name);
    const flat = l => ({ ...l, objects: l.objects.map(o => o === big ? { ...o, bake: false } : o) }); project = { ...flat(project), ...(project.levels && { levels: project.levels.map(l => l.data ? { ...l, data: flat(l.data) } : l) }) };
  }
}
function buildOnce(project, { quick = false, first = 1, parts = !quick } = {}) {
  doing('export'); const given = levelsOf(project).map(placeCamera), was = given.map(l => structuredClone(l.settings)), early = atExport(project, given); project = early.project; preset = early.game;
  early.levels = early.levels.map((l, i) => { movedCamera(l, was[i]); return lightCamera(l, project, l !== given[i]); });
  const titles = levelNames(project), raw = early.levels, ui = new Screens(project, worldOf(project), raw.map(s => s.settings)), scenes = raw.map(s => withComponents(ui.with(s))), sector = project.type === 'sector';
  const controls = project.touch, skies = new SkySet(scenes, sector ? 260 : 360), opt = { titles, controls, ui, skies, voices: voicesOf(scenes, project.assets?.sounds) }, list = scenes.map((s, i) => { try { return settle(s, i, opt); } catch (e) { if (scenes.length > 1) e.level = i; throw e; } });
  const r = list.length === 1 && list[0].r && (quick || sector) ? list[0].r : compileOnce(list, !quick && !sector, { ...opt, first }), { cx, levels, main, hud, touch } = r;
  const bakers = levels.map(l => l.baker), sum = f => bakers.reduce((n, b) => n + f(b), 0);
  const backdrop = bakers.map(({ set: { sky } }, i) => svgAsset(i ? 'sky ' + (i + 1) : 'sky', `<svg version="1.1" width="480" height="360" viewBox="0 0 480 360" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="360" fill="${sky.horizon}"/></svg>`, 240, 180));
  const blank = svgAsset('blank', '<svg version="1.1" width="0" height="0" viewBox="0 0 0 0" xmlns="http://www.w3.org/2000/svg"></svg>');
  const sounds = Object.entries(project.assets?.sounds || {}).map(([name, s]) => ({ name, data: Uint8Array.from(atob(s.data), c => c.charCodeAt(0)), format: s.format, rate: s.rate, samples: s.samples }));
  const costumes = sector ? bakers[0].costumes : [...skies.costumes, ...bakers.flatMap((b, i) => i ? b.costumes.map(c => ({ ...c, name: `${titles[i]}/${c.name}` })) : b.costumes), ...r.pictures.costumes]; // Scratch refuses two that are identical
  const more = hud.program(), clouds = [...cx.vars.keys()].filter(v => v.startsWith('cloud.')); more.shared = new Map([...(more.shared || []), ...clouds.map(v => [v, '☁ ' + v.slice(6)]), ...(touch?.shared || [])]);
  if (clouds.length > 10) throw new Error(`Scratch allows 10 cloud variables in a project, and this game has ${clouds.length}`);
  const shows = r.stops && ui.program(r.film); if (shows) { for (const [k, v] of shows.shared) more.shared.set(k, v); for (const k in shows.filmLists) cx.lists.set(k, shows.filmLists[k]); more.sprites = [...shows.sprites, ...(more.sprites || [])]; more.messages = [...(more.messages || []), ...shows.messages]; }
  if (touch) { more.sprites = [...(more.sprites || []), touch.sprite]; more.messages = [...(more.messages || []), ...touch.messages]; }
  if (shows?.films) more.sprites = [...(more.sprites || []), { ...shows.films, sounds: sounds.filter(s => shows.films.sounds.includes(s.name)) }];
  if (opt.voices) { const v = voiceSprites(opt.voices, r.heard.map(n => sounds.find(s => s.name === n)), blank); for (const l of v.shared) more.shared.set(l, l); more.sprites = [...(more.sprites || []), ...v.sprites]; more.messages = [...(more.messages || []), ...v.messages]; }
  if (r.songs?.length) { const m = musicSprite(r.songs.map(n => sounds.find(s => s.name === n)), blank); for (const v of m.shared) more.shared.set(v, v); more.sprites = [...(more.sprites || []), m.sprite]; more.messages = [...(more.messages || []), ...m.messages]; }
  doing('blocks'); const p = buildProject({ vars: cx.vars, lists: cx.lists, procs: cx.procs, scripts: [{ op: 'event_whenflagclicked', body: main }], ...more }, { costumes: [blank, ...costumes], sounds, backdrop },
    { spriteName: 'Game', comment: `${project.name || 'Game'}\n\nMade with Atera Game Engine, by itasimo:\nhttps://github.com/itasimo/Atera-Game-Engine\n\nThe blocks are generated: edit the game in Atera and export it again.\n\nThe engine is in the sprite "Game". It has thousands of blocks: when you select it, Scratch stops answering for up to a minute.` });
  const at = Math.min(project.level ?? 0, bakers.length - 1), baker = bakers[at];
  p.walks = levels.map(l => l.baker.walks); p.stats = { blocks: p.blockCount, faces: sum(b => b.nearFaces), lodFaces: sum(b => b.consts.NF - b.nearFaces), vertices: sum(b => b.consts.NV), objects: list.reduce((n, l) => n + l.real, 0), copies: list.reduce((n, l) => n + l.scene.objects.length - l.real, 0), materials: sum(b => b.mats.size), promoted: list.flatMap(l => [...l.promoted].map(i => l.scene.objects[i - 1].name)), hidden: baker.pvs ? 1 - baker.pvs.drawn : 0, levels: levels.length };
  if (parts) p.parts = { marks: p.marks, levels: levels.map((l, i) => ({ title: i ? titles[i] + '/' : '', objects: l.scene.objects.map(o => o.name), rooms: sector ? l.scene.map.rooms.map(r => r.name) : null, faces: l.baker.owners || null })) };
  p.pvs = baker.pvs; p.records = baker.records;
  p.made = { said: early.said, images: early.images, textures: early.textures }; p.stats.placed = early.placed;
  p.baked = baker.view; // of the level that is open in the editor
  p.stats.warnings = bakers.flatMap((b, i) => (b.warnings || []).map(w => levels.length > 1 ? `${titles[i]}: ${w}` : w)); p.stats.stamps = sector ? bakers[0].pictures : sum(b => b.pictures); p.stats.lamps = levels.flatMap(l => l.baker.lamps.map(i => l.scene.objects[i].name));
  return p;
}
export const exportSb3 = (scene, opt) => { const p = buildGame(scene, opt); doing('sb3'); return { data: packSb3(p), stats: p.stats, baked: p.baked, made: p.made, parts: p.parts }; };
