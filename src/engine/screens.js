// Screens: menus, panels, loading screens and films, made in the UI editor.
//
// Each part of a screen is a clone of the sprite "Screens", with a picture prepared at export. A screen that does not move costs nothing
// while it is shown. Parts that move (animations, buttons, films) run a few blocks each in their own clone, never in the engine. What
// changes with the game, like "Score {game.score}", is a text() of the HUD, which already changes only the letters that are different.
// The user can ask for a part to be drawn by the pen instead.
import { cameraRuntime } from './camera.js';
import * as B from '../compiler/ir.js';
import { svgAsset } from '../compiler/sb3.js';
import { actionCode } from './components.js';

export const NEW_SCREEN = { show: 'script', key: '', pause: false, alone: false, items: [] };
export const FONTS = ['Sans Serif', 'Serif', 'Handwriting', 'Marker', 'Curly', 'Pixel'];
/** What a part can be: name → [label, what it has when it is made]. */
export const PARTS = {
  text: ['Text', { w: 240, h: 40, text: 'Text', size: 24, color: '#ffffff', font: 'Sans Serif', align: 'center' }], button: ['Button', { w: 130, h: 36, text: 'Play', size: 18, color: '#ffffff', fill: '#2f7fd8', radius: 8, font: 'Sans Serif', align: 'center', actions: [] }],
  box: ['Box', { w: 200, h: 120, fill: '#12161e', radius: 8, clear: 20 }], image: ['Image', { w: 100, h: 100, image: '' }], bar: ['Bar', { w: 160, h: 14, fill: '#58d078', back: '#1c222c', value: 'game.lives / 3' }], spinner: ['Spinner', { w: 44, h: 44, fill: '#ffffff', loop: 'spin' }], film: ['Film', { w: 240, h: 180, video: '' }]
};
export const ENTER = { none: 'None', fade: 'Fade in', rise: 'Rise', drop: 'Drop', pop: 'Pop' }, LOOPS = { none: 'None', pulse: 'Pulse', float: 'Float', blink: 'Blink', spin: 'Spin' };
const esc = s => String(s).replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`), N = v => Math.round((+v || 0) * 100) / 100, V = B.V, STEPS = 50, SPLIT = /\{([^{}]*)\}/g, Q = s => JSON.stringify(String(s ?? ''));
/** Does its text or its value change with the game? 'load': only with the progress of loading, which has pictures ready. */
export function lives(p) {
  const used = p.type === 'bar' ? [p.value || '0'] : ['text', 'button'].includes(p.type) ? [...String(p.text || '').matchAll(SPLIT)].map(m => m[1]) : []; if (!used.length) return ''; if (p.type === 'bar' && !isNaN(p.value)) return '';
  return used.every(u => u.trim() === 'loading') ? 'load' : 'game';
}
const lines = (p, text) => { const l = String(text).split('\n'), s = p.size || 16, x = p.align === 'left' ? 2 : p.align === 'right' ? p.w - 2 : p.w / 2, y = p.h / 2 - (l.length - 1) * s * 0.6 + s * 0.35; return l.map((t, i) => `<text x="${N(x)}" y="${N(y + i * s * 1.2)}" text-anchor="${{ left: 'start', right: 'end' }[p.align] || 'middle'}" font-family="${p.font || 'Sans Serif'}" font-size="${N(s)}" fill="${p.color || '#ffffff'}">${esc(t)}</text>`).join(''); };
const panel = (p, w = p.w, fill = p.fill) => `<rect x="0" y="0" width="${N(w)}" height="${N(p.h)}" rx="${N(Math.min(p.radius || 0, p.h / 2, w / 2))}" fill="${fill}"/>`;
/** What is inside the picture of a part; `at`: progress from 0 to 1 for what shows it. */
export function drawPart(p, at = 0) {
  if (p.type === 'text') return lines(p, String(p.text || '').replace(SPLIT, () => Math.round(at * 100)));
  if (p.type === 'button') return panel(p) + `<rect x="1" y="1" width="${N(p.w - 2)}" height="${N(p.h - 2)}" rx="${N(Math.min(p.radius || 0, p.h / 2))}" fill="none" stroke="#ffffff" stroke-opacity="0.25" stroke-width="1.5"/>` + (lives(p) === 'game' ? '' : lines(p, p.text));
  if (p.type === 'bar') { const v = Math.max(0, Math.min(1, at)), q = { ...p, radius: p.radius ?? 3 }; return panel(q, p.w, p.back || '#1c222c') + (v > 0.005 ? `<g transform="translate(2 2)">${panel({ ...q, h: p.h - 4 }, (p.w - 4) * v)}</g>` : ''); }
  if (p.type === 'spinner') { const r = Math.min(p.w, p.h) / 2 - 3, c = [p.w / 2, p.h / 2]; return `<circle cx="${N(c[0])}" cy="${N(c[1])}" r="${N(r)}" fill="none" stroke="${p.fill}" stroke-opacity="0.25" stroke-width="5"/><path d="M${N(c[0])} ${N(c[1] - r)}A${N(r)} ${N(r)} 0 0 1 ${N(c[0] + r)} ${N(c[1])}" fill="none" stroke="${p.fill}" stroke-width="5" stroke-linecap="round"/>`; }
  return panel(p);
}
export const partSvg = (p, at) => `<svg version="1.1" width="${N(p.w)}" height="${N(p.h)}" viewBox="0 0 ${N(p.w)} ${N(p.h)}" xmlns="http://www.w3.org/2000/svg">${drawPart(p, at)}</svg>`;
const bytes = d => Uint8Array.from(atob(d), x => x.charCodeAt(0));

export const screensOf = project => (project.screens || []).map(s => ({ ...NEW_SCREEN, ...s, items: (s.items || []).filter(p => PARTS[p.type]) }));
const COLS = ['itC', 'itX', 'itY', 'itS', 'itG', 'itIn', 'itLoop', 'itN', 'itFps', 'itW', 'itH', 'itB', 'itP', 'itO'];
/** All the screens and films of a game: the pictures, the lists and the two sprites. `world`: for the loading screens and the first film. */
export class Screens {
  constructor(project, world, levelSettings = []) {
    const A = project.assets || {}; this.list = screensOf(project); this.names = this.list.map(s => s.name); this.films = Object.entries(A.videos || {}).map(([name, v]) => ({ name, ...v })); this.assets = A;
    const at = n => { const k = this.names.indexOf(n); return k + 1; }, wrong = m => { throw Object.assign(new Error(m), { unit: 'screens' }); };
    this.loading = levelSettings.map(s => { const l = { ...world.loading, ...(s?.loading?.screen && s.loading) }; if (l.screen === '-' || !l.screen) return { k: 0, seconds: 0 }; const k = at(l.screen); if (!k) wrong(`The loading screen "${l.screen}" does not exist`); return { k, seconds: Math.max(0.1, +l.seconds || 0) }; });
    this.intro = world.intro ? this.films.findIndex(f => f.name === world.intro) + 1 : 0; if (world.intro && !this.intro) wrong(`The first film, "${world.intro}", does not exist`);
    this.costumes = [svgAsset('empty', '<svg version="1.1" width="0" height="0" viewBox="0 0 0 0" xmlns="http://www.w3.org/2000/svg"></svg>')]; this.pictures = new Map(); this.L = Object.fromEntries(COLS.map(c => [c, []])); this.from = []; this.count = []; this.ids = new Map();
    for (const [i, s] of this.list.entries()) { this.from.push(this.L.itC.length); for (const p of s.items) if (!p.pen && !p.hidden) this.part(s, p, i + 1); this.count.push(this.L.itC.length - this.from[i]); if (this.count[i] > 150) wrong(`Screen "${s.name}" has more than 150 parts`); }
  }
  picture(key, make) { if (!this.pictures.has(key)) { this.pictures.set(key, this.costumes.length + 1); this.costumes.push(...make()); } return this.pictures.get(key); }
  part(s, p, screen) {
    const L = this.L, id = L.itC.length + 1, kind = lives(p); if (kind === 'game' && p.type !== 'button') return; this.ids.set(s.name + '/' + p.name, id); if (p.id) this.ids.set(p.id, id); let size = 100, n = 1, fps = 0, c;
    const svg = (at, k) => { const m = 1; return svgAsset(`${p.type} ${this.costumes.length + (k || 0)}`, partSvg(p, at), p.w / 2 * m, p.h / 2); }, wrong = m => { throw Object.assign(new Error(m), { unit: 'screens' }); };
    if (p.type === 'image' || p.type === 'film') {
      const a = p.type === 'image' ? this.assets.images?.[p.image] : this.assets.videos?.[p.video]; if (!a) { if (!p.image && !p.video) return; wrong(`Screen "${s.name}": "${p.image || p.video}" does not exist`); }
      const f = a.frames || [a.data]; c = this.picture(p.type + (p.image || p.video), () => f.map((d, i) => ({ name: `${p.image || p.video}${i ? ' ' + (i + 1) : ''}`, data: bytes(d), format: a.format, res: 2, cx: a.w / 2, cy: a.h / 2 }))); n = f.length; fps = a.fps || 8; size = Math.min(p.w / a.w, p.h / a.h) * 200;
    } else if (kind === 'load') { n = STEPS + 1; c = this.picture(JSON.stringify([p.type, partSvg(p, 0), partSvg(p, 1)]), () => Array.from({ length: n }, (_, i) => svg(i / STEPS, i))); fps = -1; }
    else c = this.picture(partSvg(p, +p.value || 0), () => [svg(+p.value || 0)]);
    const row = { itC: c, itX: +p.x || 0, itY: +p.y || 0, itS: size, itG: +p.clear || 0, itIn: Object.keys(ENTER).indexOf(p.enter || 'none'), itLoop: Object.keys(LOOPS).indexOf(p.loop || 'none'), itN: n, itFps: fps, itW: p.w / 2, itH: p.h / 2, itB: p.type === 'button' ? 1 : 0, itP: screen, itO: p.type === 'button' || p.enter && p.enter !== 'none' || p.loop && p.loop !== 'none' || n > 1 ? 1 : 0 };
    for (const k of COLS) L[k].push(row[k]);
  }
  get used() { return this.list.length > 0 || this.intro > 0; }
  /** Lists of the engine. */
  lists() { const S = this.list, n = S.length, shows = { start: 1, level: 2 }; return { scOn: Array(n).fill(0), scSee: Array(n).fill(0), scMade: Array(n).fill(0), scP: S.map(s => s.pause ? 1 : 0), scH: S.map(s => s.alone ? 1 : 0), scW: S.map(s => s.items.some(p => p.pen) ? 1 : 0), scA: S.map(s => shows[s.show] || 0), scFrom: this.from, scN: this.count, ...this.L }; }
  /** The parts that change with the game, and what buttons do, as scripts that every level has. */
  scripts(level) {
    const names = new Set(level.objects.map(o => o.name)), by = new Map(level.objects.map(o => [o.id, o.name])), nameOf = t => by.get(t) ?? (names.has(t) ? t : null), out = {};
    for (const s of this.list) {
      const gui = [], up = [], num = N;
      for (const p of s.items) {
        if (p.hidden) continue; const kind = lives(p), pen = p.pen ? 'pen' : '', call = (n, a) => gui.push(`    ${pen ? pen + n[0].toUpperCase() + n.slice(1) : n}(${a.join(', ')})`), left = p.x - p.w / 2, low = p.y - p.h / 2;
        if (p.pen && (p.type === 'box' || p.type === 'button')) call('rect', [num(left), num(low), num(p.w), num(p.h), p.fill]);
        if (p.type === 'bar' && (kind === 'game' || p.pen)) call('bar', [num(left), num(low), num(p.w), num(p.h), p.value === 'loading' ? '1' : p.value || '0', p.fill, p.back || '#1c222c']);
        if ((p.type === 'text' || p.type === 'button') && (kind === 'game' || p.pen)) String(p.text || '').split('\n').forEach((t, i, all) => {
          const size = (p.size || 16) * 0.62, q = `"${t.replace(/\\/g, '').replace(/"/g, "'").replace(/\{\s*loading\s*\}/g, '100')}"`, y = N(p.y + (all.length - 1) * size * 0.95 - i * size * 1.9 - size / 2), len = t.replace(SPLIT, '').length, holes = [...t.matchAll(SPLIT)].map(m => m[1].trim()).filter(x => x !== 'loading');
          const wide = [len, ...holes.map(x => `"{${x}}".length`)].join(' + '), x = p.align === 'left' ? N(left + 2) : p.align === 'right' ? `${N(p.x + p.w / 2 - 2)} - (${wide}) * ${N(size)}` : `${N(p.x)} - (${wide}) * ${N(size / 2)}`; if (t.trim()) call('text', [q, holes.length ? x : p.align === 'left' ? x : N((p.align === 'right' ? p.x + p.w / 2 - 2 - t.length * size : p.x - t.length * size / 2)), y, N(size), p.color || '#ffffff']);
        });
        if (p.type === 'button') { const id = this.ids.get(p.id) || this.ids.get(s.name + '/' + p.name), does = actionCode(p.actions, nameOf, '      '), key = p.key ? `pressed(${Q(p.key)})` : '', hit = [id && !p.pen ? `clicked(${id})` : '', key].filter(Boolean).join(' or '); if (does && hit) up.push(`    if ${hit} {\n${does}\n    }`); }
      }
      const shown = `if screenShown(${Q(s.name)})`, seen = `if screenSeen(${Q(s.name)})`; let src = '';
      if (gui.length) src += `on gui {\n  ${seen} {\n${gui.join('\n')}\n  }\n}\n`;
      if (up.length || s.key) src += `on update {\n${s.key ? `  if pressed(${Q(s.key)}) {\n    ${shown} { hideScreen(${Q(s.name)}) } else { showScreen(${Q(s.name)}) }\n  }${up.length ? ' else ' : ''}` : '  '}${up.length ? `${seen} {\n${up.join('\n')}\n  }` : ''}\n}\n`;
      if (src) out[`Screen "${s.name}"`] = src;
    }
    return out;
  }
  /** The level with these scripts in it. */
  with(level) {
    const made = this.scripts(level), names = Object.keys(made); if (!names.length) return level; const sector = level.type === 'sector';
    return { ...level, objects: [...level.objects, { id: 'made screens', name: 'Screens', tag: '', ...(sector ? { picture: 'none' } : { mesh: 'empty' }), x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, visible: true, area: 'always', always: true, scripts: names.map(asset => ({ asset, props: {} })) }], assets: { ...level.assets, scripts: { ...level.assets?.scripts, ...made } } };
  }
  /** What buildProject needs: `films`: is any film played? */
  program(films) {
    const id = V('id'), of = l => B.item(l, id), days = B.reporter('sensing_dayssince2000', {}, {}), mx = B.reporter('sensing_mousex', {}, {}), my = B.reporter('sensing_mousey', {}, {}), abs = x => B.mathop('abs', x), sin = x => B.mathop('sin', x), out = { sprites: [], messages: [], shared: new Map() };
    const flag = (body, extra = {}) => ({ op: 'event_whenflagclicked', body, ...extra }), hears = (m, body) => ({ op: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: [m, 'm ' + m] }, body }), proc = code => ({ code, ids: [], params: [] });
    if (this.list.length) {
      const make = proc('make clones'), show = proc('show part'), live = proc('live part'), t = V('t'), k = V('k'), x = V('x'), y = V('y'), size = V('size'), clear = V('clear');
      const kind = (l, n, then) => B.ifElse(B.eq(of(l), n), then), wave = (speed, much) => B.mul(sin(B.mul(t, speed)), much);
      for (const l of [...Object.keys(this.lists()), 'loading', 'screen click']) out.shared.set(l, l); out.messages.push('screens');
      const place = [B.stack('looks_setsizeto', { SIZE: size }), B.stack('motion_gotoxy', { X: x, Y: y }), B.stack('looks_seteffectto', { VALUE: clear }, { EFFECT: 'GHOST' })];
      out.sprites.push({
        name: 'Screens', vars: new Map(['id', 't0', 't', 'k', 'x', 'y', 'size', 'clear', 'held', 'over'].map(n => [n, 0])), costumes: this.costumes,
        scripts: [
          flag([B.stack('looks_hide'), B.set('id', 0), B.set('k', 0), B.repeat(this.list.length, [B.change('k', 1), B.setItem('scMade', k, 0)])]),
          hears('screens', [B.ifElse(B.eq(id, 0), [B.call(make, [])], [B.ifElse(B.eq(B.item('scSee', of('itP')), 0), [B.stack('looks_hide'), B.stack('control_delete_this_clone')])])]),
          { op: 'control_start_as_clone', body: [B.set('t0', days), B.set('held', 0), B.call(show, []), B.ifElse(B.eq(of('itO'), 1), [B.forever([B.call(live, [])])])] }
        ],
        procs: [
          { proc: make, body: [B.set('k', 0), B.repeat(this.list.length, [B.change('k', 1), B.ifElse(B.eq(B.item('scSee', k), 0), [B.setItem('scMade', k, 0)], [B.ifElse(B.eq(B.item('scMade', k), 0), [B.setItem('scMade', k, 1), B.set('id', B.item('scFrom', k)), B.repeat(B.item('scN', k), [B.change('id', 1), B.stack('control_create_clone_of', { CLONE_OPTION: '_myself_' })])])])]), B.set('id', 0)] },
          { proc: show, body: [B.stack('looks_switchcostumeto', { COSTUME: of('itC') }), B.set('x', of('itX')), B.set('y', of('itY')), B.set('size', of('itS')), B.set('clear', of('itG')), ...place, B.ifElse(B.not(B.eq(of('itO'), 1)), [B.stack('looks_show')])] },
          { proc: live, body: [
            B.set('t', B.mul(B.sub(days, V('t0')), 86400)), B.set('x', of('itX')), B.set('y', of('itY')), B.set('size', of('itS')), B.set('clear', of('itG')),
            // one picture after the other: by time, or by how much is loaded
            B.ifElse(B.gt(of('itN'), 1), [B.ifElse(B.lt(of('itFps'), 0), [B.stack('looks_switchcostumeto', { COSTUME: B.add(of('itC'), B.mathop('floor', B.mul(V('loading'), STEPS + 0.01))) })], [B.stack('looks_switchcostumeto', { COSTUME: B.add(of('itC'), B.mod(B.mathop('floor', B.mul(t, of('itFps'))), of('itN'))) })])]),
            B.ifElse(B.gt(of('itLoop'), 0), [kind('itLoop', 1, [B.set('size', B.mul(size, B.add(1, wave(240, 0.05))))]), kind('itLoop', 2, [B.change('y', wave(150, 5))]), kind('itLoop', 3, [B.ifElse(B.gt(B.mod(t, 1), 0.6), [B.set('clear', 100)])]), kind('itLoop', 4, [B.stack('motion_pointindirection', { DIRECTION: B.add(90, B.mul(t, 300)) })])]),
            B.ifElse(B.and(B.gt(of('itIn'), 0), B.lt(t, 0.35)), [B.set('k', B.sub(1, B.div(t, 0.35))), B.set('k', B.mul(k, k)), B.set('clear', B.add(clear, B.mul(B.sub(100, clear), k))), kind('itIn', 2, [B.change('y', B.mul(k, -40))]), kind('itIn', 3, [B.change('y', B.mul(k, 40))]), kind('itIn', 4, [B.set('size', B.mul(size, B.sub(1, B.mul(k, 0.5))))])]),
            B.ifElse(B.eq(of('itB'), 1), [
              B.set('over', B.add(B.and(B.lt(abs(B.sub(mx, of('itX'))), of('itW')), B.lt(abs(B.sub(my, of('itY'))), of('itH'))), 0)), B.stack('looks_seteffectto', { VALUE: B.mul(V('over'), 14) }, { EFFECT: 'BRIGHTNESS' }),
              // it counts when the finger leaves it, and only if it began there. held: 1 on this button, 2 somewhere else
              B.ifElse(B.reporter('sensing_mousedown', {}, {}), [B.ifElse(B.eq(V('held'), 0), [B.set('held', B.sub(2, V('over')))]), B.ifElse(B.and(B.eq(V('held'), 1), B.eq(V('over'), 1)), [B.set('size', B.mul(size, 0.95))])],
                [B.ifElse(B.and(B.eq(V('held'), 1), B.eq(V('over'), 1)), [B.set('screen click', id)]), B.set('held', 0)])]),
            ...place, B.stack('looks_show')] }
        ]
      });
    }
    if (films && this.films.length) {
      const costumes = [this.costumes[0]], from = [], sounds = []; for (const f of this.films) { from.push(costumes.length + 1); f.frames.forEach((d, i) => costumes.push({ name: `${f.name} ${i + 1}`, data: bytes(d), format: f.format, res: 2, cx: f.w / 2, cy: f.h / 2 })); if (f.sound && this.assets.sounds?.[f.sound] && !sounds.includes(f.sound)) sounds.push(f.sound); }
      const F = V('film'), t = V('t'), col = l => B.item(l, F), skip = B.or(B.reporter('sensing_keypressed', { KEY_OPTION: 'space' }, {}), B.reporter('sensing_mousedown', {}, {}));
      Object.assign(out, { filmLists: { fmFrom: from, fmN: this.films.map(f => f.frames.length), fmFps: this.films.map(f => f.fps || 10), fmSize: this.films.map(f => Math.max(480 / f.w, 360 / f.h) * 200), fmSkip: this.films.map(f => f.skip === false ? 0 : 1) } }); for (const l of [...Object.keys(out.filmLists), 'film']) out.shared.set(l, l); out.messages.push('film');
      out.films = {
        name: 'Films', vars: new Map(['t0', 't', 'free'].map(n => [n, 0])), costumes, sounds, procs: [], scripts: [flag([B.stack('looks_hide')]), hears('film', [B.ifElse(B.gt(F, 0), [
          B.stack('looks_hide'), B.stack('looks_switchcostumeto', { COSTUME: 'empty' }), B.stack('looks_setsizeto', { SIZE: col('fmSize') }), B.stack('looks_switchcostumeto', { COSTUME: B.add(col('fmFrom'), 0) }), B.stack('motion_gotoxy', { X: 0, Y: 0 }), B.stack('looks_show'),
          ...this.films.flatMap((f, i) => sounds.includes(f.sound) ? [B.ifElse(B.eq(F, i + 1), [B.stack('sound_play', { SOUND_MENU: f.sound })])] : []), B.set('t0', days), B.set('t', 0), B.set('free', 0),
          B.until(B.or(B.not(B.lt(t, col('fmN'))), B.eq(V('free'), 2)), [
            B.stack('looks_switchcostumeto', { COSTUME: B.add(col('fmFrom'), B.mathop('floor', t)) }), B.stack('control_wait', { DURATION: 0 }),
            // the key or click that made it begin does not end it
            B.ifElse(B.eq(col('fmSkip'), 1), [B.ifElse(skip, [B.ifElse(B.eq(V('free'), 1), [B.set('free', 2)])], [B.set('free', 1)])]), B.set('t', B.mul(B.mul(B.sub(days, V('t0')), 86400), col('fmFps')))]),
          ...(sounds.length ? [B.ifElse(B.eq(V('free'), 2), [B.stack('sound_stopallsounds')])] : []), B.stack('looks_hide'), B.set('film', 0)])])]
      };
    }
    return out;
  }
}

/** The part of it in the engine: which screens are shown, and what stops because of them. */
export const uiRuntime = cameraRuntime + String.raw`
let paused = 0, halt = 0, hudOff = 0, penned = 0, redraw = 1;
function uiCount() {
  let p = halt, h = 0, w = 0;
  for (let i = 1; i <= NSCREEN; i++) if ($at(scOn, i)) { p += $at(scP, i); h += $at(scH, i); }
  // one that covers the others leaves only the ones like it, and a loading screen nothing else
  for (let i = 1; i <= NSCREEN; i++) {
    let see = $at(scOn, i);
    if (h > 0 && $at(scH, i) == 0) see = 0;
    if (onTop > 0) see = onTop == i ? 1 : 0;
    $put(scSee, i, see); if (see) w += $at(scW, i);
  }
  paused = p; hudOff = h; penned = w; redraw = 1;
}
function screenSet(k, on) {
  if (!($at(scOn, k) == on)) { $put(scOn, k, on); uiCount(); $screens(); }
}
function screenTop(k) { onTop = k; uiCount(); $screens(); }
/** 1: the game begins, 2: a level begins. Nothing stays paused from before, or there would be no way out of a "Try again". */
function screensAt(when) {
  halt = 0;
  if (when == 1) { for (let i = 1; i <= NSCREEN; i++) $put(scOn, i, 0); }
  for (let i = 1; i <= NSCREEN; i++) {
    if ($at(scP, i)) if (when == 2) $put(scOn, i, 0);
    if ($at(scA, i) == 2 || $at(scA, i) == when) $put(scOn, i, 1);
  }
  uiCount(); $screens();
}
function setHalt(v) { halt = v; uiCount(); }
`;
