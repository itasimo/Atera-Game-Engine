// Text, rectangles and bars on screen: clones of a second sprite, in front of the picture made by the pen.
// A clone that does not change costs no blocks. The game only compares what it wants to show with what is there (see hudSame
// in runtime.js) and sends a message when something is different.
import * as B from '../compiler/ir.js';
import { svgAsset } from '../compiler/sb3.js';
import { textCostume, LETTERS } from './font.js';
import { PICTURES, pictureOf } from '../sector/textures.js';

const SLOTS = 100, PIECES = 280; // Scratch allows 300 clones
export const BAR = 50; // pictures of a bar, besides the empty one
const LISTS = { hudNew: 1, hudC: 0, hudPX: 0, hudPY: 0, hudPS: 0 }; // one item for each piece on screen: a letter, or something that never changes
const SLOT_LISTS = ['hudK', 'hudT', 'hudX', 'hudY', 'hudS', 'hudP', 'hudL']; // one item for each text(), rect() or bar() of this frame
const svg = (name, w, h, body) => svgAsset(name, `<svg version="1.1" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`, 0, h);
const box = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;

export class Hud {
  constructor() { this.costumes = [svgAsset('blank', '<svg version="1.1" width="0" height="0" viewBox="0 0 0 0" xmlns="http://www.w3.org/2000/svg"></svg>')]; this.known = new Map(); this.fonts = 0; this.bars = 0; this.F = []; this.W = []; this.H = []; this.watches = []; }
  consts() { return { HUD_SLOTS: SLOTS, HUD_PIECES: PIECES, HUD_BAR: BAR }; }
  lists() { return { ...Object.fromEntries(SLOT_LISTS.map(k => [k, Array(SLOTS).fill(k === 'hudT' ? '' : 0)])), ...Object.fromEntries(Object.entries(LISTS).map(([k, v]) => [k, Array(PIECES).fill(v)])), hudF: this.F, hudW: this.W, hudH: this.H }; }
  /** Pictures made once for each key; returns the number of the first, or 0 when there are too many. */
  get(key, ok, make) { if (!this.known.has(key)) { if (!ok) return 0; this.known.set(key, this.costumes.length + 1); this.costumes.push(...make()); } return this.known.get(key); }
  letters(hex) { return this.get('font ' + hex, this.fonts < 4, () => { this.fonts++; return LETTERS.map(ch => textCostume(ch, hex)); }); }
  label(text, hex) { return this.get(`text ${hex} ${text}`, this.known.size < 250 && text.length <= 80, () => [{ ...textCostume(text, hex), name: `"${text}" ${hex}` }] /* Scratch refuses two identical costumes */); }
  /** A picture of the project, from its bottom left corner: { k: its number, w, h } or null. */
  image(assets, name) {
    const own = assets?.images?.[name], P = PICTURES[name]; if (!own && !P) return null; const w = own ? own.w : 100, h = own ? own.h : P.h, label = `image ${name}`;
    return { w, h, k: this.get(label, true, () => [own ? { name: label, data: Uint8Array.from(atob(own.data), c => c.charCodeAt(0)), format: own.format, res: 1, cx: 0, cy: h } : { ...pictureOf(name), name: label, cx: 0, cy: h }]) };
  }
  rect(w, h, c) { return this.get(`rect ${w} ${h} ${c}`, this.known.size < 250, () => [svg(`rect ${w}x${h} ${c}`, w, h, box(0, 0, w, h, c))]); }
  bar(w, h, c, back) { return this.get(`bar ${w} ${h} ${c} ${back}`, this.bars < 6, () => { this.bars++; return Array.from({ length: BAR + 1 }, (_, i) => svg(`bar ${w}x${h} ${c} ${i}`, w, h, box(0, 0, w, h, back) + (i ? box(2, 2, (w - 4) * i / BAR, h - 4, c) : ''))); }); }
  /** One place in a script that shows something. first: number before the letter A when positive, or minus the number of a single picture. w, h: in units of the text size. */
  site(first, w, h) { this.F.push(first); this.W.push(w); this.H.push(h); return this.F.length; }
  watch(label, x, y) {
    let m = this.watches.find(m => m.label === label);
    if (!m) this.watches.push(m = { label, name: 'watch ' + label, x: x ?? -235, y: y ?? 175 - 27 * this.watches.length });
    return m.name;
  }
  /** What buildProject needs. */
  program() {
    const shared = new Map(this.watches.map(m => [m.name, m.label])); if (!this.F.length) return { shared, watches: this.watches };
    for (const k of [...Object.keys(LISTS), 'hudNeed', 'hudMade']) shared.set(k, k);
    const id = B.V('id'), of = l => B.item(l, id), make = { code: 'make clones', ids: [], params: [] }, show = { code: 'show piece', ids: [], params: [] };
    return {
      shared, watches: this.watches, messages: ['hud'],
      sprites: [{
        name: 'HUD', vars: new Map([['id', 0]]), costumes: this.costumes,
        scripts: [
          { op: 'event_whenflagclicked', body: [B.stack('looks_hide'), B.set('id', 0)] },
          { op: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: ['hud', 'm hud'] }, body: [B.ifElse(B.eq(of('hudNew'), 1), [B.call(show, [])]), B.ifElse(B.eq(id, 0), [B.call(make, [])])] },
          { op: 'control_start_as_clone', body: [B.call(show, [])] }
        ],
        procs: [
          { proc: make, body: [B.until(B.not(B.lt(B.V('hudMade'), B.V('hudNeed'))), [B.change('hudMade', 1), B.set('id', B.V('hudMade')), B.stack('control_create_clone_of', { CLONE_OPTION: '_myself_' })]), B.set('id', 0)] },
          { proc: show, body: [B.setItem('hudNew', id, 0), B.ifElse(B.gt(of('hudC'), 0), [
            // the picture and its size first: where a sprite may go depends on them
            B.stack('looks_switchcostumeto', { COSTUME: of('hudC') }), B.stack('looks_setsizeto', { SIZE: of('hudPS') }), B.stack('motion_gotoxy', { X: of('hudPX'), Y: of('hudPY') }), B.stack('looks_show')], [B.stack('looks_hide')])] }
        ]
      }]
    };
  }
}
