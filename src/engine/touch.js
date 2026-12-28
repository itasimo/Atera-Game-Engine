// Controls on the screen for phones and tablets: a pad and buttons that count as keys.
// They are one picture on a sprite of their own, so showing them costs nothing. Scratch only tells where one finger is.
import * as B from '../compiler/ir.js';
import { svgAsset } from '../compiler/sb3.js';

export const TOUCH = { on: false, shown: false, hold: false, buttons: [{ key: 'space', label: 'Jump' }] };
const PAD = [-176, -112], R = 58, DEAD = 16, BR = 27, SPOTS = [[196, -138], [136, -138], [196, -78], [136, -78]], ICON = [0, -166];
const DIRS = { up: ['w', 'up arrow'], down: ['s', 'down arrow'], left: ['a', 'left arrow'], right: ['d', 'right arrow'] };
const esc = s => String(s).replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`), sx = x => 240 + x, sy = y => 180 - y, V = B.V;

/** @returns { keys: key → variable, before: blocks to run once, frame: blocks for each frame, sprite, vars } */
export function touchControls(set, keyName) {
  const t = { ...TOUCH, ...set }, buttons = (t.buttons || []).slice(0, SPOTS.length).filter(b => b.key), keys = new Map();
  for (const d in DIRS) for (const k of DIRS[d]) keys.set(k, 'touch ' + d);
  buttons.forEach((b, i) => keys.set(keyName(b.key), 'touch button ' + (i + 1)));
  const mx = B.reporter('sensing_mousex', {}, {}), my = B.reporter('sensing_mousey', {}, {}), abs = x => B.mathop('abs', x), num = b => B.add(b, 0), dirs = Object.keys(DIRS), free = dirs.map(d => B.set('touch ' + d, 0));
  const near = ([x, y], r) => B.and(B.lt(abs(B.sub(mx, x)), r), B.lt(abs(B.sub(my, y)), r));
  const frame = [B.ifElse(B.reporter('sensing_mousedown', {}, {}), [
    B.set('touch hit', 0),
    B.ifElse(B.eq(V('touch was'), 0), [B.set('touch was', 1), B.ifElse(near(ICON, 16), [B.set('touch on', B.sub(1, V('touch on'))), ...free, B.stack('event_broadcast', { BROADCAST_INPUT: 'touch' })])]),
    B.ifElse(near(ICON, 16), [B.set('touch hit', 1)]),
    B.ifElse(B.eq(V('touch on'), 1), [
      B.ifElse(near(PAD, R), [B.set('touch hit', 1), B.set('touch up', num(B.gt(my, PAD[1] + DEAD))), B.set('touch down', num(B.lt(my, PAD[1] - DEAD))), B.set('touch right', num(B.gt(mx, PAD[0] + DEAD))), B.set('touch left', num(B.lt(mx, PAD[0] - DEAD)))], t.hold ? [] : free),
      ...buttons.flatMap((b, i) => [B.set('touch button ' + (i + 1), num(near(SPOTS[i], BR))), B.change('touch hit', V('touch button ' + (i + 1)))])
    ])
  ], [B.ifElse(B.eq(V('touch was'), 1), [B.set('touch was', 0), B.set('touch hit', 0), ...(t.hold ? [] : free), ...buttons.map((b, i) => B.set('touch button ' + (i + 1), 0))])])];
  const icon = `<g transform="translate(${sx(ICON[0])} ${sy(ICON[1])})"><rect x="-15" y="-9" width="30" height="18" rx="9" fill="#101418" stroke="#ffffff" stroke-width="1.5"/><path d="M-10 0h8M-6 -4v8" stroke="#ffffff" stroke-width="2"/><circle cx="5" cy="2" r="2" fill="#ffffff"/><circle cx="9" cy="-2" r="2" fill="#ffffff"/></g>`;
  const arrow = a => `<path d="M0 -46l11 15h-22z" fill="#ffffff" transform="translate(${sx(PAD[0])} ${sy(PAD[1])}) rotate(${a})"/>`, size = s => Math.min(16, 78 / Math.max(1, s.length));
  const pad = `<circle cx="${sx(PAD[0])}" cy="${sy(PAD[1])}" r="${R}" fill="#101418" stroke="#ffffff" stroke-width="2"/>${[0, 90, 180, 270].map(arrow).join('')}<circle cx="${sx(PAD[0])}" cy="${sy(PAD[1])}" r="${DEAD}" fill="#ffffff" fill-opacity="0.35"/>`;
  const round = buttons.map((b, i) => { const label = b.label || b.key; return `<circle cx="${sx(SPOTS[i][0])}" cy="${sy(SPOTS[i][1])}" r="${BR}" fill="#101418" stroke="#ffffff" stroke-width="2"/><text x="${sx(SPOTS[i][0])}" y="${sy(SPOTS[i][1]) + size(label) * 0.35}" text-anchor="middle" font-family="Sans Serif" font-size="${size(label)}" fill="#ffffff">${esc(label)}</text>`; }).join('');
  const svg = (name, body) => svgAsset(name, `<svg version="1.1" width="480" height="360" viewBox="0 0 480 360" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="360" fill="#ffffff" fill-opacity="0"/>${body}</svg>`, 240, 180);
  const names = ['touch hit', 'touch was', 'touch on', ...new Set(keys.values())];
  return {
    keys, names, frame, before: [...names.map(n => B.set(n, n === 'touch on' && t.shown ? 1 : 0)), B.stack('event_broadcast', { BROADCAST_INPUT: 'touch' })],
    shared: new Map([['touch on', 'touch on']]), messages: ['touch'],
    sprite: { name: 'Buttons', vars: new Map(), procs: [], costumes: [svg('hidden', icon), svg('shown', pad + round + icon)], scripts: [
      { op: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: ['touch', 'm touch'] }, body: [B.stack('looks_switchcostumeto', { COSTUME: B.add(V('touch on'), 1) }), B.stack('looks_setsizeto', { SIZE: 100 }), B.stack('motion_gotoxy', { X: 0, Y: 0 }), B.stack('looks_seteffectto', { VALUE: 45 }, { EFFECT: 'GHOST' }), B.stack('looks_show')] }] }
  };
}
