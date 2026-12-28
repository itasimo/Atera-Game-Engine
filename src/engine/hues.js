// Textures of a single color that changes: a list of colors, each one for some frames, at once or blended. On any object, wall, floor and ceiling.
//
// The colors are ready at export, each one in the light of every face that has it. The number of the color of a face is written again only when it
// changes: in between it costs nothing, nothing is added to the drawing, and static objects stay static.
import { plainColor } from '../sector/textures.js';

export const NEW_HUES = { colors: ['#ff5050', '#5080ff'], every: 15, smooth: false, loop: true, start: 'auto' };
const HEX = /^#[0-9a-f]{6}$/i, rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)), hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

/** All the colors of a list, with the ones in between when they flow one into the other: { list, every: frames for each, per: how many for each color written by the user }. */
export function stepsOf(c) {
  const list = (c.list || c.colors || []).filter(h => HEX.test(h)).map(h => h.toLowerCase()), every = Math.max(1, Math.round(c.every || 1)); if (!c.smooth || list.length < 2) return { list, every, per: 1 };
  const loop = c.loop !== false, gaps = loop ? list.length : list.length - 1, n = Math.max(2, Math.min(8, Math.floor(40 / gaps), Math.ceil((c.every || 15) / 2)));
  const all = [...Array.from({ length: gaps * n }, (_, i) => { const a = rgb(list[Math.floor(i / n)]), b = rgb(list[(Math.floor(i / n) + 1) % list.length]); return hex(a.map((v, k) => v + (b[k] - v) * (i % n) / n)); }), ...(loop ? [] : [list.at(-1)])];
  return { list: all, every: Math.max(1, Math.round((c.every || 1) / n)), per: n };
}
const known = new WeakMap();
/** What a texture does if it is a color that changes, else null. An imported animation whose frames are all of one color is one too. */
export function hueOf(assets, name) {
  const own = assets?.textures?.[name]; if (!own) return null; if (known.has(own)) return known.get(own); let r = null;
  if (own.colors) { const s = stepsOf(own); if (s.list.length > 1) r = { ...s, loop: own.loop !== false, auto: own.start !== 'wait' }; }
  else if (own.frames?.length > 1) { const list = own.frames.map(plainColor); if (list.every(Boolean) && new Set(list).size > 1) r = { list, every: Math.max(1, Math.round(30 / (own.fps || 8))), per: 1, loop: true, auto: true }; }
  known.set(own, r); return r;
}
/** At most 8 of these colors, for the pictures of far objects: { list, of: which one stands for each color }. */
export function fewer(list, most = 8) { const n = list.length, m = Math.min(n, most); return { list: Array.from({ length: m }, (_, i) => list[Math.floor(i * n / m)]), of: list.map((_, k) => Math.floor(k * m / n)) }; }
/** Names of the ones that are seen somewhere in the game: their numbers are the same in all the levels. */
export function huesIn(scenes) {
  const names = new Set(); for (const s of scenes) for (const n of [...s.objects.map(o => o.mesh !== 'empty' && o.texture), ...(s.map?.rooms || []).flatMap(r => [r.wall, r.floorTexture, r.ceilingTexture])]) if (n && hueOf(s.assets, n)) names.add(n); return [...names];
}
/** Lists of a level. used: for each thing with such a color, { name, at: number of the face or of the room, what, cols: its colors as numbers }. */
export function hueLists(names, assets, used) {
  const H = names.map(n => hueOf(assets, n)), L = { hueF: [], hueW: [], hueP: [], hueC: [], hue0: [], hueM: [] }, seen = new Map();
  for (const n of names) {
    const mine = used.filter(u => u.name === n); L.hue0.push(L.hueF.length); L.hueM.push(mine.length);
    for (const u of mine) { const k = u.cols.join(); if (!seen.has(k)) { seen.set(k, L.hueC.length + 1); L.hueC.push(...u.cols); } L.hueF.push(u.at); L.hueW.push(u.what); L.hueP.push(seen.get(k)); }
  }
  const zeros = () => names.map(() => 0); Object.assign(L, { hueN: H.map(h => h.list.length), hueE: H.map(h => h.every), hueL: H.map(h => h.loop ? 1 : 0), hueA: H.map(h => h.auto ? 1 : 0), hueOn: zeros(), hueT: zeros(), hueK: zeros() });
  return { lists: L, consts: { HUES: names.length } };
}

/** @param write what puts color c on thing f; w says which kind of thing it is. */
export const hueRuntime = write => String.raw`
let hueAt = -1;
/** Put the current color of texture h where it is seen. */
function hueShow(h) {
  let i = $at(hue0, h); const k = $at(hueK, h);
  $repeat($at(hueM, h), () => { i += 1; const f = $at(hueF, i), w = $at(hueW, i), c = $at(hueC, $at(hueP, i) + k); ${write} });
}
function hueReset() {
  hueAt = -1;
  for (let h = 1; h <= HUES; h++) { $put(hueOn, h, $at(hueA, h)); $put(hueT, h, 0); $put(hueK, h, 0); hueShow(h); }
}
/** Every frame, but not while the game is paused. */
function hues() {
  if (!(time == hueAt)) {
    hueAt = time;
    for (let h = 1; h <= HUES; h++) if ($at(hueOn, h) > 0) {
      $put(hueT, h, $at(hueT, h) + 1);
      if ($at(hueT, h) >= $at(hueE, h)) {
        $put(hueT, h, 0);
        if ($at(hueK, h) + 1 < $at(hueN, h)) { $put(hueK, h, $at(hueK, h) + 1); hueShow(h); }
        else if ($at(hueL, h)) { $put(hueK, h, 0); hueShow(h); }
        else $put(hueOn, h, 0);
      }
    }
  }
}
/** Start or stop. One that had come to its end begins again. */
function hueSet(h, on) {
  if (on > 0) if ($at(hueL, h) == 0) if ($at(hueK, h) + 1 >= $at(hueN, h)) { $put(hueK, h, 0); $put(hueT, h, 0); hueShow(h); }
  $put(hueOn, h, on);
}
/** Stay on one color. */
function hueTo(h, k) { $put(hueOn, h, 0); $put(hueT, h, 0); $put(hueK, h, Math.floor(k) % $at(hueN, h)); hueShow(h); }
`;
