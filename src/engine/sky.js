// Skies: a gradient, a picture around the horizon, and a veil over the whole frame that makes the world darker or changes its tone.
//
// All of it is made of stamps, so a sky costs the same whatever it shows: one for the gradient, one or two for the picture, one for the
// veil. While one sky turns into another there are both, the new one less and less transparent. Fog takes the color of the horizon: the
// shades of the game are made for the first sky, and the difference is added to them, so nothing is worked out again.
import { svgAsset } from '../compiler/sb3.js';

export const NEW_SKY = { top: '#3b7dd8', horizon: '#bfe0f5', picture: '', turns: 4, raise: 0, drift: 0, veil: '#0a1030', dark: 0 };
/** Ready-made skies, to start from. */
export const SKIES = {
  Day: { top: '#3b7dd8', horizon: '#bfe0f5', picture: 'clouds', drift: 0.6 }, Dawn: { top: '#4a5f9c', horizon: '#f5b78a', picture: 'clouds', drift: 0.6, veil: '#5a3050', dark: 0.12 }, Sunset: { top: '#3a3f78', horizon: '#f08a52', picture: 'clouds', drift: 0.6, veil: '#5a2a30', dark: 0.18 },
  Night: { top: '#050a20', horizon: '#1c2850', picture: 'stars', veil: '#060a24', dark: 0.5 }, Storm: { top: '#2c333d', horizon: '#6d7782', picture: 'storm', drift: 4, veil: '#20262e', dark: 0.25 }, Space: { top: '#020208', horizon: '#120a24', picture: 'stars' }, Mountains: { top: '#5a9ad8', horizon: '#dcecf5', picture: 'hills' }
};
export const CYCLE = { on: false, seconds: 120, list: ['Dawn', 'Day', 'Sunset', 'Night'], start: 1 };

const rnd = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const N1 = v => Math.round(v * 10) / 10, W = 480;
/** What goes around the horizon without importing anything. Each one joins with itself. */
export const PAINTED = {
  stars: { label: 'Stars', h: 420, draw() { const r = rnd(5); return Array.from({ length: 90 }, () => `<circle cx="${N1(6 + r() * (W - 12))}" cy="${N1(r() ** 0.8 * 400)}" r="${N1(0.6 + r() ** 4 * 1.8)}" fill="#ffffff" fill-opacity="${N1(0.4 + r() * 0.6)}"/>`).join(''); } },
  clouds: { label: 'Clouds', h: 300, draw: () => puffs(11, 7, '#ffffff', 0.85) }, storm: { label: 'Storm clouds', h: 300, draw: () => puffs(3, 13, '#3d454f', 0.8) },
  hills: { label: 'Mountains', h: 120, draw() { const line = (seed, low, high, n) => { const r = rnd(seed), p = Array.from({ length: n }, (_, i) => [i * W / n, 120 - (i % 2 ? low : high) * (0.7 + r() * 0.5)]); return [...p, [W, p[0][1]], [W, 120], [0, 120]].map(q => q.map(N1).join()).join(' '); }; return `<polygon points="${line(4, 22, 78, 8)}" fill="#8fa6bd"/><polygon points="${line(9, 10, 42, 12)}" fill="#6d8a86"/>`; } }
};
function puffs(seed, n, color, alpha) {
  const r = rnd(seed); let s = '';
  for (let i = 0; i < n; i++) { const w = 40 + r() * 60, x = w + r() * (W - 2 * w), y = 60 + r() * 190; s += `<g fill="${color}" fill-opacity="${alpha}">`; for (let k = -2; k <= 2; k++) s += `<ellipse cx="${N1(x + k * w * 0.32)}" cy="${N1(y - (2 - Math.abs(k)) * 4)}" rx="${N1(w * 0.3)}" ry="${N1(10 + (2 - Math.abs(k)) * 5 * (0.6 + r()))}"/>`; s += '</g>'; } return s;
}
const svg = (name, w, h, body, cx, cy) => svgAsset(name, `<svg version="1.1" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`, cx, cy);
export const paintedSvg = name => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${PAINTED[name].h}" viewBox="0 0 ${W} ${PAINTED[name].h}">${PAINTED[name].draw()}</svg>`;
const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));

/** How many times a picture of this shape goes around, so that it is about 60 degrees high: neither a thin stripe nor only its lower edge. */
export const turnsFor = (w, h) => Math.max(1, Math.min(12, Math.round(6 * h / w)));

/** The sky at the beginning of a level, with the name of a ready-made or saved one solved: { ...sky, cycle: [skies] or null }. */
export function skyOf(settings, assets, sector) {
  const own = { enabled: true, ...NEW_SKY, ...(sector && { top: '#27324f', horizon: '#c0705a' }), ...settings?.sky }, find = n => { const s = assets?.skies?.[n] || SKIES[n]; return s && { ...NEW_SKY, ...s, name: n }; }, c = { ...CYCLE, ...own.cycle }, days = c.on ? c.list.map(find).filter(Boolean) : [];
  if (days.length > 1) { const k = Math.min(days.length - 1, Math.max(0, c.start | 0)); return { ...days[k], enabled: own.enabled !== false, cycle: days, seconds: Math.max(4, c.seconds), start: k }; }
  return { ...own, ...(own.use && find(own.use)), enabled: own.enabled !== false, cycle: null };
}
/** All the skies of a game: pictures shared by all levels, and the lists that say what each one has. */
export class SkySet {
  constructor(scenes, span) {
    this.costumes = []; this.lists = { skC: [], skP: [], skN: [], skFps: [], skW: [], skT: [], skDrift: [], skUp: [], skV: [], skA: [], skR: [], skG: [], skB: [] }; this.known = new Map(); this.span = span; this.sector = scenes[0].type === 'sector';
    this.changes = scenes.some(s => Object.values(s.assets?.scripts || {}).some(x => /\b(setSky\s*\(|sky\s*\.)/.test(String(x)))); this.assets = scenes[0].assets;
    this.levels = scenes.map(s => { const sky = skyOf(s.settings, s.assets, this.sector), at = this.add(sky, s), day = sky.cycle?.map(d => this.add(d, s)) || []; return { sky, at, day }; });
    if (this.changes) for (const n of [...Object.keys(this.assets?.skies || {}), ...Object.keys(SKIES)]) if (scenes.some(s => Object.values(s.assets?.scripts || {}).some(x => String(x).includes(`"${n}"`) || String(x).includes(`'${n}'`)))) this.add({ ...NEW_SKY, ...(this.assets?.skies?.[n] || SKIES[n]), name: n }, scenes[0]);
  }
  names() { return [...this.known.keys()].filter(k => k[0] !== '{'); }
  costume(c) { return 2 + this.costumes.push(c) - 1; }
  add(s, scene) {
    const key = s.name || JSON.stringify([s.top, s.horizon, s.picture, s.turns, s.raise, s.drift, s.veil, s.dark]); if (this.known.has(key)) return this.known.get(key);
    const L = this.lists, id = L.skC.length + 1, k = this.span, below = this.sector ? 0 : 360; this.known.set(key, id);
    L.skC.push(this.costume(svg('sky ' + id, 500, 900 + below, `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="${900 - k}" x2="0" y2="900"><stop offset="0" stop-color="${s.top}"/><stop offset="1" stop-color="${s.horizon}"/></linearGradient></defs><rect width="500" height="900" fill="url(#g)"/>${below ? `<rect y="899" width="500" height="${below + 1}" fill="${s.horizon}"/>` : ''}`, 250, 900)));
    const own = scene.assets?.images?.[s.picture], P = PAINTED[s.picture], turns = Math.max(1, Math.min(12, Math.round(s.turns || 1)));
    // resolution 2: used by Scratch as it is, while 1 is made twice as big and packed again when the project opens
    if (own) { const f = own.frames || [own.data], first = this.costumes.length + 2; f.forEach((d, i) => this.costumes.push({ name: `sky ${id} picture ${i + 1}`, data: Uint8Array.from(atob(d), x => x.charCodeAt(0)), format: own.format, res: 2, cx: own.w / 2, cy: own.h })); L.skP.push(first); L.skN.push(f.length); L.skFps.push(own.fps || 0); L.skW.push(own.w / 2); }
    else if (P) { L.skP.push(this.costume(svg(`sky ${id} ${s.picture}`, W, P.h, P.draw(), W / 2, P.h))); L.skN.push(1); L.skFps.push(0); L.skW.push(W); } else { L.skP.push(0); L.skN.push(1); L.skFps.push(0); L.skW.push(1); }
    L.skT.push(360 / turns); L.skDrift.push(+s.drift || 0); L.skUp.push(+s.raise || 0); const dark = Math.max(0, Math.min(0.95, +s.dark || 0)); L.skA.push(dark * 100); L.skV.push(dark ? this.costume(svg('veil ' + id, 484, 364, `<rect width="484" height="364" fill="${s.veil}"/>`, 242, 182)) : 0);
    const c = rgb(s.horizon); L.skR.push(c[0]); L.skG.push(c[1]); L.skB.push(c[2]); return id;
  }
  /** Constants of a level; its lists are added to L. */
  consts(i, L) { const { at, day, sky } = this.levels[i], n = at - 1, on = sky.enabled ? 1 : 0, S = this.lists, all = this.changes || day.length; Object.assign(L, S); L.day = day;
    return { SKY: on, SKY0: at, SKIES: on && all ? 1 : 0, SKYPIC: on && (all ? S.skP.some(Boolean) : S.skP[n]) ? 1 : 0, VEIL: on && (all ? S.skA.some(Boolean) : S.skA[n]) ? 1 : 0, DAYN: on ? day.length : 0, DAYR: day.length ? 1 / sky.seconds : 0, DAY0: day.length ? sky.start / day.length : 0, HZR: S.skR[n], HZG: S.skG[n], HZB: S.skB[n] }; }
}

/** `FOG`: shades that go towards the color of the horizon (Polygon 3D only). */
export const skyRuntime = String.raw`
let skyNow = 1, skyOld = 1, skyMix = 1, skyRate = 0, skyAuto = 0, dayT = 0;
function skyReset() {
  skyNow = SKY0; skyOld = SKY0; skyMix = 1; skyAuto = 0; dayT = DAY0;
  if (DAYN) skyAuto = 1;
  if (SKIES && FOG) skyFog();
}
function skyFog() {
  const a = skyNow, c = skyOld, r = $at(skR, c) + ($at(skR, a) - $at(skR, c)) * skyMix - HZR, g = $at(skG, c) + ($at(skG, a) - $at(skG, c)) * skyMix - HZG, u = $at(skB, c) + ($at(skB, a) - $at(skB, c)) * skyMix - HZB;
  let f = LEVELS;
  $until(f > FOGK, () => { const k = f / FOGK; $put(skyD, f + 1, Math.round(r * k) * 65536 + Math.round(g * k) * 256 + Math.round(u * k)); f += LEVELS; });
}
/** Another sky, in some seconds. 0: the one of the level again. */
function skyTo(k, seconds) {
  if (DAYN && k == 0) skyAuto = 1;
  else {
    let n = k;
    if (n == 0) n = SKY0;
    skyAuto = 0;
    if (!(n == skyNow && skyMix > 0)) {
      if (skyMix > 0.5) skyOld = skyNow;
      skyNow = n; skyMix = 0; skyRate = 1000;
      if (seconds > 0) skyRate = 1 / seconds;
    }
  }
}
function skyStep() {
  if (DAYN && skyAuto) {
    dayT += dt * DAYR;
    if (dayT >= 1) dayT -= 1;
    const p = dayT * DAYN, k = Math.floor(p);
    let f = (p - k - 0.55) / 0.45;
    if (f < 0) f = 0;
    if (!(f == skyMix && $at(day, k + 1) == skyOld)) { skyOld = $at(day, k + 1); skyNow = $at(day, (k + 1) % DAYN + 1); skyMix = f; if (FOG) skyFog(); }
  } else if (skyMix < 1) {
    skyMix += dt * skyRate;
    if (skyMix > 1) skyMix = 1;
    if (FOG) skyFog();
  }
}
function skyOne(k, y, clear) {
  // moved first, while the costume is empty: a sprite of infinite size is never stopped at the border
  $goto(0, y); $scale(100); $costume($at(skC, k)); $ghost(clear); $stamp(); $costume(none); $scale(1 / 0);
  if (SKYPIC) if ($at(skP, k)) {
    const deg = F * 0.0174533, wide = $at(skT, k) * deg, up = y + $at(skUp, k), size = wide / $at(skW, k) * 100.4;
    let x = (time * $at(skDrift, k) - camYaw) % $at(skT, k) * deg, c = $at(skP, k);
    if ($at(skN, k) > 1) c += Math.floor(time * $at(skFps, k)) % $at(skN, k);
    $until(x - wide / 2 <= -240, () => { x -= wide; });
    $until(x - wide / 2 >= 240, () => { $goto(x, up); $scale(size); $costume(c); $stamp(); $costume(none); $scale(1 / 0); x += wide; });
  }
}
/** y: where the horizon is on the screen. */
function drawSky(y) {
  "inline";
  if (BRIGHTS) $bright(0); // the last stamp of the frame before can have been lit
  if (SKIES) {
    skyStep();
    let h = y;
    if (h > 180) h = 180; else if (h < -700) h = -700;
    if (skyMix < 1) { skyOne(skyOld, h, 0); if (skyMix > 0) skyOne(skyNow, h, (1 - skyMix) * 100); } else skyOne(skyNow, h, 0);
  } else if (y < 180) { let h = y; if (h < -700) h = -700; skyOne(SKY0 + 0, h, 0); } // above there is only the color of the top
}
function veil(k, much) {
  if (much > 1) { $goto(0, 0); $scale(100); $costume($at(skV, k)); $ghost(100 - much); $stamp(); $costume(none); $scale(1 / 0); }
}
/** Over everything the pen has drawn. What is on other sprites, like the texts, stays as it is. */
function drawVeil() {
  "inline";
  if (BRIGHTS) $bright(0);
  if (SKIES) { if (skyMix < 1) veil(skyOld, $at(skA, skyOld) * (1 - skyMix)); veil(skyNow, $at(skA, skyNow) * skyMix); }
  else veil(SKY0 + 0, $at(skA, SKY0) + 0);
  $ghost(0);
}
`;
