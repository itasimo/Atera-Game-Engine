// Particles: fire, smoke, sparks, rain. Nothing is simulated during the game. The export follows some particles from birth to death and writes
// where they are at every thirtieth of a second; the game only looks up the place that goes with the age. Particles are born at a steady pace,
// so they are already in order of age: the ones of about the same age are a band, and color, size and transparency are set once for each band.
import { rotation, apply } from './meshes.js';

export const isEmitter = o => !!o.particles;
export const NEW_PARTICLES = {
  shape: 'dot', picture: '', mode: 'steady', rate: 30, count: 30, every: 0, life: 1, start: true, warm: true, vanish: false,
  color: '#ffd34a', colorEnd: '#e0401c', opacity: 100, opacityEnd: 0, size: 0.3, sizeEnd: 0.05,
  from: 'point', area: 0.5, speed: 2, vary: 30, spread: 15, gravity: 0, drag: 0, wander: 0, swirl: 0, trail: true, streak: 3
};
/** Ready-made ones, to start from. */
export const PARTICLES = {
  fire: { label: 'Fire', shape: 'dot', rate: 32, life: 0.9, color: '#ffe27a', colorEnd: '#e2391b', opacity: 90, size: 0.42, sizeEnd: 0.06, from: 'disc', area: 0.28, speed: 1.9, spread: 10, wander: 0.5 },
  smoke: { label: 'Smoke', shape: 'soft', rate: 9, life: 2.6, color: '#8a8a90', colorEnd: '#4a4a52', opacity: 60, size: 0.5, sizeEnd: 1.8, from: 'disc', area: 0.2, speed: 1.1, spread: 12, wander: 0.5 },
  sparks: { label: 'Sparks', shape: 'streak', rate: 40, life: 0.8, color: '#fff3b0', colorEnd: '#ff7a1a', opacity: 100, size: 0.05, sizeEnd: 0.03, speed: 5, vary: 50, spread: 40, gravity: 9, streak: 2 },
  explosion: { label: 'Explosion', shape: 'dot', mode: 'burst', count: 45, life: 0.8, color: '#fff0a0', colorEnd: '#c02a10', opacity: 100, size: 0.6, sizeEnd: 0.1, from: 'ball', area: 0.2, speed: 6, vary: 60, spread: 180, gravity: 2, drag: 2.5 },
  fountain: { label: 'Fountain', shape: 'dot', rate: 60, life: 1.4, color: '#d8f2ff', colorEnd: '#4aa8e8', opacity: 90, opacityEnd: 40, size: 0.12, sizeEnd: 0.16, speed: 6.5, vary: 10, spread: 9, gravity: 9.8 },
  rain: { label: 'Rain', shape: 'streak', rate: 110, life: 0.8, color: '#a8c4e0', colorEnd: '#a8c4e0', opacity: 60, opacityEnd: 60, size: 0.03, sizeEnd: 0.03, from: 'box', area: 8, speed: -14, vary: 8, spread: 0, trail: false, streak: 1 },
  snow: { label: 'Snow', shape: 'dot', rate: 22, life: 5, color: '#ffffff', colorEnd: '#ffffff', opacity: 95, opacityEnd: 80, size: 0.1, sizeEnd: 0.1, from: 'box', area: 8, speed: -1.5, vary: 25, spread: 0, wander: 0.6, trail: false },
  magic: { label: 'Magic', shape: 'star', rate: 16, life: 1.5, color: '#fff27a', colorEnd: '#c86bff', opacity: 100, size: 0.32, sizeEnd: 0.05, from: 'ring', area: 0.9, speed: 1, spread: 0, swirl: 160 },
  dust: { label: 'Dust', shape: 'soft', rate: 10, life: 1.2, color: '#c8b48c', colorEnd: '#a89470', opacity: 45, size: 0.3, sizeEnd: 0.9, from: 'disc', area: 0.3, speed: 0.6, spread: 60, drag: 1 }
};
export const preset = k => { const { label, ...p } = PARTICLES[k]; return { ...NEW_PARTICLES, ...p }; };

const FPS = 30, CAP = 8000, MOSTN = 300, HIST = 20, R3 = v => Math.round(v * 1000) / 1000, lim = (v, a, b, d) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : d));
const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)), pack = c => c.reduce((a, v) => a * 256 + Math.round(v), 0), hexOf = c => '#' + pack(c).toString(16).padStart(6, '0');
const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const known = new Map();
/** Everything the game needs to know of one emitter. tilt: the turn of the object that goes in the numbers, [rx, rz]; the rest is done while drawing. */
export function plan(given, tilt = [0, 0]) {
  const key = JSON.stringify([given, tilt]); if (known.has(key)) return known.get(key);
  const p = { ...NEW_PARTICLES, ...given }, burst = p.mode === 'burst', L = Math.round(lim(p.life, 0.1, 10, 1) * FPS), N = Math.round(Math.max(1, Math.min(MOSTN, burst ? lim(p.count, 1, MOSTN, 30) : lim(p.rate, 0.2, 600, 30) * L / FPS)));
  const G = p.shape === 'streak' ? Math.round(lim(p.streak, 1, 10, 3)) : 0, W = L + G + 1, B = Math.min(16, L), per = N < 8 ? 1 : Math.max(2, Math.ceil(N / 10)), extra = burst ? N : per * 4;
  const M = burst ? Math.max(N, Math.min(N * 2, Math.floor(CAP / W) - N)) : Math.max(24, Math.min(Math.max(64, N * 2), Math.floor(CAP / W) - extra)), roll = dice(7), r = (a, b) => a + (b - a) * roll(), X = [], Y = [], Z = [], turn = rotation(tilt[0], 0, tilt[1]), dt = 1 / FPS;
  const area = Math.abs(lim(p.area, 0, 100, 0.5)), cone = lim(p.spread, 0, 180, 15) * Math.PI / 180, rows = []; let far = 0, wide = 0, lo = 0, hi = 0;
  for (let j = 0; j < M; j++) {
    // from where, and which way
    const a = r(0, 2 * Math.PI), q = Math.sqrt(roll()); let at = [0, 0, 0];
    if (p.from === 'disc') at = [Math.cos(a) * q * area, 0, Math.sin(a) * q * area]; else if (p.from === 'ring') at = [Math.cos(a) * area, 0, Math.sin(a) * area];
    else if (p.from === 'box') at = [r(-area, area), 0, r(-area, area)]; else if (p.from === 'ball') { const h = r(-1, 1), s = Math.sqrt(1 - h * h), k = Math.cbrt(roll()) * area; at = [Math.cos(a) * s * k, h * k, Math.sin(a) * s * k]; }
    const c = Math.cos(cone), h = r(c, 1), s = Math.sqrt(Math.max(0, 1 - h * h)), b = r(0, 2 * Math.PI), v0 = lim(p.speed, -100, 100, 2) * (1 + r(-1, 1) * lim(p.vary, 0, 100, 0) / 100); let v = apply(turn, [Math.cos(b) * s * v0, h * v0, Math.sin(b) * s * v0]); at = apply(turn, at);
    const w = lim(p.wander, 0, 20, 0), f = [0, 1, 2, 3].map(() => r(1.5, 4)), g = [0, 1, 2, 3].map(() => r(0, 6.28)), row = [], slow = Math.exp(-lim(p.drag, 0, 20, 0) * dt), sw = lim(p.swirl, -1440, 1440, 0) * Math.PI / 180 * dt;
    for (let i = 0; i < W; i++) {
      const t = i * dt, e = w * Math.min(1, t * 2), o = [at[0] + e * 0.5 * (Math.sin(f[0] * t + g[0]) - Math.sin(g[0]) * Math.exp(-3 * t)), at[1], at[2] + e * 0.5 * (Math.sin(f[1] * t + g[1]) - Math.sin(g[1]) * Math.exp(-3 * t))]; row.push(o);
      if (i <= L) { far = Math.max(far, Math.hypot(...o)); wide = Math.max(wide, Math.hypot(o[0], o[2])); lo = Math.min(lo, o[1]); hi = Math.max(hi, o[1]); }
      v = v.map(x => x * slow); v[1] -= lim(p.gravity, -100, 100, 0) * dt; at = at.map((x, k) => x + v[k] * dt);
      if (sw) at = [at[0] * Math.cos(sw) - at[2] * Math.sin(sw), at[1], at[0] * Math.sin(sw) + at[2] * Math.cos(sw)];
    }
    rows.push(row);
  }
  for (let j = 0; j < M + extra; j++) for (const o of rows[j % M]) { X.push(R3(o[0])); Y.push(R3(o[1])); Z.push(R3(o[2])); }
  // one more band than there are: with a trail they are not in step with the age
  const ramp = Array.from({ length: B + 2 }, (_, b) => { const t = Math.min(1, (b + 0.5) / B), m = (a, z) => +a + (+z - +a) * t; return { color: rgb(p.color).map((v, k) => m(v, rgb(p.colorEnd)[k])), alpha: Math.max(0, Math.min(1, m(p.opacity, p.opacityEnd) / 100)) * Math.min(1, burst ? 1 : (b + 1) / Math.max(1, B * 0.12)), size: Math.max(0.005, m(p.size, p.sizeEnd)), t }; });
  const big = Math.max(+p.size, +p.sizeEnd) / 2, out = { p, burst, L, N, G, W, B, per, M, X, Y, Z, ramp, R: far + big, across: wide, lo: lo - big, hi: hi + big, stamp: !['dot', 'streak'].includes(p.shape) };
  known.set(key, out); if (known.size > 60) known.delete(known.keys().next().value); return out;
}
/** Which turns go in the numbers: all but the one around the vertical, unless it turns during the game and nothing pulls it down. */
const free = o => !(+o.particles.gravity) && !(+o.particles.wander);
export const planOf = (o, dyn) => plan(o.particles, dyn && free(o) ? [0, 0] : [o.rx || 0, o.rz || 0]);
/** For the tree that gives the drawing order it is a thin post; to know if a wall hides it, the box of all it can reach. */
export function emitterBox(o, dyn) {
  const q = planOf(o, dyn), s = Math.abs(o.sy ?? 1), at = [o.x || 0, o.y || 0, o.z || 0], sides = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2]];
  const block = (w, a, b) => ({ verts: [[-w, a, -w], [-w, b, -w], [w, b, -w], [w, a, -w], [-w, a, w], [-w, b, w], [w, b, w], [w, a, w]].map(v => v.map((c, k) => c + at[k])), faces: sides.map((v, i) => ({ v, i })) });
  return { ...block(Math.min(0.1, q.R * s), q.lo * s, q.hi * s), units: block(q.R * s, q.lo * s, q.hi * s), wide: q.R * s };
}

const STAR = Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5, r = i % 2 ? 13 : 32; return `${(32 + r * Math.sin(a)).toFixed(1)},${(32 - r * Math.cos(a)).toFixed(1)}`; }).join(' ');
const SHAPES = {
  soft: c => `<defs><radialGradient id="g"><stop offset="0" stop-color="${c}"/><stop offset="0.45" stop-color="${c}" stop-opacity="0.75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs><circle cx="32" cy="32" r="32" fill="url(#g)"/>`,
  square: c => `<rect x="4" y="4" width="56" height="56" fill="${c}"/>`, star: c => `<polygon points="${STAR}" fill="${c}"/>`, ring: c => `<circle cx="32" cy="32" r="26" fill="none" stroke="${c}" stroke-width="7"/>`
};
export const PARTICLE_SHAPES = [['dot', 'Dot (fastest)'], ['streak', 'Streak'], ['soft', 'Soft puff'], ['star', 'Star'], ['square', 'Square'], ['ring', 'Ring'], ['picture', 'A picture']];
export const shapeSvg = (shape, hex) => `<svg version="1.1" width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${(SHAPES[shape] || SHAPES.soft)(hex)}</svg>`;
export const shapeCostume = (shape, hex) => ({ name: `particle ${shape} ${hex}`, data: new TextEncoder().encode(shapeSvg(shape, hex)), format: 'svg', res: 1, cx: 32, cy: 32 });

const KIND = ['ptL', 'ptN', 'ptD', 'ptW', 'ptPer', 'ptT', 'ptM', 'ptAt', 'ptRamp', 'ptG', 'ptShape', 'ptR', 'ptWide', 'ptEvery', 'ptFree', 'ptGo', 'ptWarm', 'ptGone', 'ptX', 'ptY', 'ptZ', 'ptCol', 'ptAl', 'ptSize', 'ptCos'];
const EACH = ['oPt', 'oPtA', 'oPtB', 'oPtA0', 'oPtB0', 'oPtC', 'oPtV', 'oPtH', 'oPtK', 'oPtE'];
/**
 * The lists of one level. look(name or null, costume): the number of a costume; moves(i): can object i move?
 * @returns the constants
 */
export function particleLists(L, objects, moves, look) {
  for (const k of [...KIND, ...EACH, 'ptHX', 'ptHY', 'ptHZ', 'ptMove']) L[k] = []; const none = { PARTS: 0, TRAILS: 0, TURNS: 0, NEMIT: 0, HIST, STREAKS: 0, PUFFS: 0, DOTS: 0 }; if (!objects.some(isEmitter)) return none;
  const made = new Map(), shapes = new Set(), c = { ...none, PARTS: 1 }; let slots = 0;
  objects.forEach((o, i) => {
    for (const k of EACH) L[k].push(0); if (!isEmitter(o)) return; const dyn = moves(i), q = planOf(o, dyn), turns = dyn && free(o), p = q.p, key = JSON.stringify([p, turns, turns ? 0 : [o.rx || 0, o.rz || 0]]);
    if (!made.has(key)) {
      const own = p.shape === 'picture' ? look(p.picture) : null; if (own && own.n < 1) throw Object.assign(new Error(`"${o.name}" uses the picture "${p.picture || 'none'}", which does not exist`), { unit: o.name });
      made.set(key, L.ptL.push(q.L)); L.ptN.push(q.N); L.ptD.push(q.burst ? 0 : q.L / q.N); L.ptW.push(q.W); L.ptPer.push(q.per); L.ptT.push(q.L / q.B); L.ptM.push(q.M); L.ptAt.push(L.ptX.length); L.ptRamp.push(L.ptCol.length + 1); L.ptG.push(q.G); L.ptShape.push(p.shape === 'dot' ? 0 : p.shape === 'streak' ? 1 : 2);
      L.ptR.push(R3(q.R)); L.ptWide.push(R3(q.across)); L.ptEvery.push(q.burst ? Math.max(0, +p.every || 0) * FPS : 0); L.ptFree.push(turns ? 1 : 0); L.ptGo.push(p.start ? 1 : 0); L.ptWarm.push(p.warm && !q.burst ? 1 : 0); L.ptGone.push(p.vanish && q.burst ? 1 : 0);
      for (const k of ['X', 'Y', 'Z']) for (const v of q[k]) L['pt' + k].push(v);
      for (const b of q.ramp) { L.ptCol.push(pack(b.color)); L.ptAl.push(R3(b.alpha)); const cos = !q.stamp ? 0 : own ? own.n + Math.min(own.frames - 1, Math.floor(b.t * own.frames)) : look(null, shapeCostume(p.shape, hexOf(b.color.map(v => Math.round(v / 8) * 8).map(v => Math.min(255, v))))).n; L.ptCos.push(cos); L.ptSize.push(R3(q.stamp ? b.size * 100 / (own ? own.high : 64) : b.size)); }
    }
    shapes.add(p.shape === 'dot' ? 'DOTS' : p.shape === 'streak' ? 'STREAKS' : 'PUFFS'); L.oPt[i] = made.get(key); if (turns) c.TURNS = 1; if (dyn) { L.ptMove.push(i + 1); if (p.trail) { L.oPtH[i] = slots * HIST + 1; slots++; } }
  });
  c.NEMIT = L.ptMove.length; c.TRAILS = slots ? 1 : 0; for (const k of shapes) c[k] = 1; for (const k of ['ptHX', 'ptHY', 'ptHZ']) L[k] = new Array(slots * HIST).fill(0); return c;
}

/** The part that runs in Scratch. Sector 3D looks up and down by moving the picture, so there the height does not mix with the rest. */
// The test at the start: how many dots, the ms they take on the PC of the measures on scratch.mit.edu (12 to 13), and the ms per frame left to particles:
// SPEED_FREE less what the rest of the scene takes, never under SPEED_LEAST. In Sector 3D rooms take about the same everywhere, so the test alone says it.
// Scenes of Polygon 3D take from 1 to 25 ms: there the test gives the price of a particle, and the rest is what the frames take without them
const SPEED = { SPEED_DOTS: 2700, SPEED_MS: 13, SPEED_LEAST: 3 }, REST = sector => sector ? { SPEED_FREE: 14, SPEED_SCENE: 6 } : { SPEED_FREE: 24, SPEED_SCENE: 6 };
export const particleRuntime = sector => fill(sector).replace(/SPEED_\w+/g, k => ({ ...SPEED, ...REST(sector) })[k]);
const fill = sector => {
  const px = i => `p1 * $at(ptX, ${i}) + p3 * $at(ptZ, ${i})`, py = i => sector ? `p5 * $at(ptY, ${i})` : `p4 * $at(ptX, ${i}) + p5 * $at(ptY, ${i}) + p6 * $at(ptZ, ${i})`, pz = i => `p7 * $at(ptX, ${i}) + ${sector ? '' : `p8 * $at(ptY, ${i}) + `}p9 * $at(ptZ, ${i})`;
  const tx = i => `(TURNS ? ${px(i)} + p2 * $at(ptY, ${i}) : ${px(i)})`, far = (i, k) => [`atX + ${px(i).replace(/p(\d)/g, 'q$1')}${k ? ` + q2 * $at(ptY, ${i})` : ''}`, `atY + ${py(i).replace(/p(\d)/g, 'q$1')}`];
  const hor = sector ? ' + hor' : '', step = 'i += next; if (TRAILS) { atX += goX; atY += goY; }', stepNear = 'i += next; if (TRAILS) { baseX += addX; baseY += addY; baseZ += addZ; }', cam = sector ? { x: 'eyeX', y: 'eyeY', z: 'eyeZ' } : { x: 'camX', y: 'camY', z: 'camZ' };
  const both = body => TURNSPLIT(body), TURNSPLIT = f => `if (TURNS && p2 != 0) { ${f(true)} } else { ${f(false)} }`;
  return String.raw`
let painted = 0, now30 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, p6 = 0, p7 = 0, p8 = 0, p9 = 0, q1 = 0, q2 = 0, q3 = 0, q4 = 0, q5 = 0, q6 = 0;
let baseX = 0, baseY = 0, baseZ = 0, addX = 0, addY = 0, addZ = 0, atX = 0, atY = 0, goX = 0, goY = 0, close_ = 0, fresh_ = 0, big_ = 0, clear_ = 1, thin = 1, wish = 0, spent = 0, rest_ = 0, sparse = 1, allowed = 1e9, level_ = 0, deep = 0, vX = 0, vY = 0, vZ = 0;
function partsReset() {
  // ms left by the rest of the scene, which takes longer too on a slow computer; a dot takes about 0.0165
  if (ADAPT) { allowed = Math.max(SPEED_LEAST, SPEED_FREE - SPEED_SCENE * pace) / (0.0165 * Math.max(pace, 0.2)); wish = 0; sparse = 1;${sector ? '' : ' spent = 0; rest_ = SPEED_SCENE * pace;'} }
  for (let i = 1; i <= NOBJ; i++) { $put(oPtV, i, $at(iVis, i)); $put(oPtC, i, -1); $put(oPtA0, i, -1e9); $put(oPtB0, i, -2e9); if ($at(oPt, i) > 0) partsBegin(i, 0); }
}
/** How fast this computer is: the time of some fixed work like the one of the particles. 1 is the PC of the measures, 2 one that takes twice as long. The best of some tries. */
function speedTest() {
  const from = $ms();
  let i = 0;
  $up(); $size(2); $color(i);
  $repeat(SPEED_DOTS, () => { i += 1; $goto(i * 0.05 - 90 + i * 0.01, 90 - i * 0.05 + i * 0.01); $down(); $up(); });
  const took_ = ($ms() - from) / SPEED_MS;
  if (took_ < pace) pace = took_;
  $clear();
}
/** Once per frame: as many particles as this computer can draw. Above that every emitter keeps one in two, three or four, a bit bigger. */
function crowd() {
  "inline";
  ${sector ? '' : `const price = 0.0165 * Math.max(pace, 0.2);
  if (load > 0) rest_ += (Math.max(load - spent * price, 0) - rest_) * 0.1;
  allowed = Math.max(SPEED_LEAST, SPEED_FREE - rest_) / price; spent = 0;`}
  if (wish > allowed * sparse) { if (sparse < 4) sparse += 1; }
  else if (sparse > 1) if (wish < allowed * (sparse - 1) * ${sector ? 0.8 : 0.9}) sparse -= 1;
  wish = 0;
}
/** The first particles of an emitter that appears. */
function partsBegin(o, at) {
  const e = $at(oPt, o);
  $put(oPtA0, o, -1e9); $put(oPtB0, o, -2e9); $put(oPtK, o, -1e9); $put(oPtE, o, 0);
  if ($at(ptGo, e)) { if ($at(ptWarm, e)) $put(oPtA, o, -1e9); else $put(oPtA, o, at); $put(oPtB, o, 1e9); }
  else { $put(oPtA, o, -1e9); $put(oPtB, o, -2e9); }
}
/** Start or stop: what is in the air goes on until its end. */
function emitTo(o, on) {
  if (on) { if ($at(oPtB, o) < 1e9) emitNow(o); }
  else if ($at(oPtB, o) == 1e9) $put(oPtB, o, time * 30);
}
function emitNow(o) {
  $put(oPtA0, o, $at(oPtA, o)); $put(oPtB0, o, Math.min($at(oPtB, o), time * 30)); $put(oPtA, o, time * 30); $put(oPtB, o, 1e9);
}
/** Once per frame, for the ones that can move: where they were, for the trail, and those that have just appeared or have finished. */
function partsTick() {
  now30 = time * 30;
  let j = 0;
  $repeat(NEMIT, () => {
    j += 1;
    const o = $at(ptMove, j);
    if ($at(oVis, o)) {
      if ($at(oPtV, o) == 0) { $put(oPtV, o, 1); partsBegin(o, now30); }
      const e = $at(oPt, o);
      if (TRAILS) if ($at(oPtH, o) > 0) {
        const u = now30 / $at(ptT, e), n = Math.floor(u), h = $at(oPtH, o);
        let k = $at(oPtK, o);
        if (k < n) {
          if (k < n - HIST) k = n - HIST;
          $repeat(n - k, () => { k += 1; const c = h + k % HIST; $put(ptHX, c, $at(oX, o)); $put(ptHY, c, $at(oY, o)); $put(ptHZ, c, $at(oZ, o)); });
          $put(oPtK, o, n);
          k = h + (n + 3) % HIST;
          $put(oPtE, o, Math.abs($at(oX, o) - $at(ptHX, k)) + Math.abs($at(oY, o) - $at(ptHY, k)) + Math.abs($at(oZ, o) - $at(ptHZ, k)));
        }
        // the next place, so that the line from the last one passes through the emitter right now
        const c = h + n % HIST, q = h + (n + 1) % HIST, w = 1 / Math.max(u - n, 0.02), ex = $at(oX, o) - $at(ptHX, c), ey = $at(oY, o) - $at(ptHY, c), ez = $at(oZ, o) - $at(ptHZ, c);
        $put(ptHX, q, $at(ptHX, c) + ex * w); $put(ptHY, q, $at(ptHY, c) + ey * w); $put(ptHZ, q, $at(ptHZ, c) + ez * w);
        if ($at(oPtE, o) == 0) $put(oPtE, o, Math.abs(ex) + Math.abs(ey) + Math.abs(ez));
      }
      if ($at(ptGone, e)) if (now30 > $at(oPtA, o) + $at(ptL, e)) if ($at(oPtB, o) > 0) { $put(oVis, o, 0); $put(oLive, o, 0); $put(oPtV, o, 0); }
    } else $put(oPtV, o, 0);
  });
}
/** Draws emitter o. far_: its distance; dim: how much of it the fog takes, 0 to 1. */
function particles(o, far_, dim) {
  painted = o;
  if (dim < 0.98) {
  const e = $at(oPt, o), s = $at(oSY, o), c = $cos($at(oRY, o)), n = $sin($at(oRY, o));
  ${sector ? 'const m1 = cy * F, m3 = -sy_ * F, m7 = sy_, m9 = cy;' : ''}
  p1 = (m1 * c - m3 * n) * s; p3 = (m1 * n + m3 * c) * s; p7 = (m7 * c - m9 * n) * s; p9 = (m7 * n + m9 * c) * s;
  ${sector ? 'p5 = F * s;' : 'p4 = (m4 * c - m6 * n) * s; p5 = m5 * s; p6 = (m4 * n + m6 * c) * s; p8 = m8 * s;'}
  if (TURNS) {
    p2 = 0;
    ${sector ? '' : `if ($at(ptFree, e)) if (Math.abs($at(oRX, o)) + Math.abs($at(oRZ, o)) > 0) {
      const cx1 = $cos($at(oRX, o)), sx1 = $sin($at(oRX, o)), cz1 = $cos($at(oRZ, o)), sz1 = $sin($at(oRZ, o)), c1 = c * sx1, c2 = n * sx1;
      const r1 = c * cz1 - c2 * sz1, r2 = -c * sz1 - c2 * cz1, r3 = n * cx1, r4 = cx1 * sz1, r5 = cx1 * cz1, r7 = -n * cz1 - c1 * sz1, r8 = n * sz1 - c1 * cz1, r9 = c * cx1;
      p1 = (m1 * r1 + m3 * r7) * s; p2 = (m1 * r2 + m3 * r8) * s; p3 = (m1 * r3 + m3 * r9) * s;
      p4 = (m4 * r1 + m5 * r4 + m6 * r7) * s; p5 = (m4 * r2 + m5 * r5 + m6 * r8) * s; p6 = (m4 * r3 + m5 * sx1 + m6 * r9) * s;
      p7 = (m7 * r1 + m8 * r4 + m9 * r7) * s; p8 = (m7 * r2 + m8 * r5 + m9 * r8) * s; p9 = (m7 * r3 + m8 * sx1 + m9 * r9) * s;
    }`}
  }
  const R = $at(ptR, e) * s;
  // Close to it each particle has its own distance. When they are all at about the same one they get the one of the emitter: at most 8 pixels away from the right place.
  deep = Math.sqrt(p7 * p7 + p9 * p9) * $at(ptWide, e)${sector ? '' : ' + Math.abs(p8) * R / s'};
  if (TURNS) if (p2 != 0) deep = R;
  deep = R * deep * F / 8;
  nearness(far_);
  fresh_ = 1; clear_ = 1 - dim; big_ = F * s; thin = 1;
  // small on the screen: fewer and bigger ones
  const wide = (TRAILS ? R + $at(oPtE, o) : R) * F / (far_ * detail);
  if (wide < 45) if ($at(ptN, e) > 9) { thin = 2; big_ *= 1.4; if (wide < 18) { thin = 4; big_ *= 1.4; } }
  if (ADAPT) {
    if ($at(ptShape, e) == 0) wish += $at(ptN, e) / thin; else wish += $at(ptN, e) / thin * 2;
    if (sparse > 1) if ($at(ptN, e) > 9) { const was = thin; thin = Math.min(4, thin * sparse); big_ *= Math.sqrt(thin / was); }
    ${sector ? '' : 'if ($at(ptShape, e) == 0) spent += $at(ptN, e) / thin; else spent += $at(ptN, e) / thin * 2;'}
  }
  spot($at(oX, o), $at(oY, o), $at(oZ, o)); baseX = vX; baseY = vY; baseZ = vZ; addX = 0; addY = 0; addZ = 0; goX = 0; goY = 0;
  $up();
  if ($at(ptD, e) > 0) {
    if (now30 < $at(oPtB0, o) + $at(ptL, e)) spray(o, e, $at(oPtA0, o), $at(oPtB0, o));
    spray(o, e, $at(oPtA, o), $at(oPtB, o));
  } else {
    puff(o, e, $at(oPtA0, o));
    const every = $at(ptEvery, e);
    if (every > 0) if (now30 >= $at(oPtA, o) + every) if ($at(oPtB, o) == 1e9) { $put(oPtA0, o, $at(oPtA, o)); $put(oPtA, o, $at(oPtA, o) + Math.floor((now30 - $at(oPtA, o)) / every) * every); }
    puff(o, e, $at(oPtA, o));
  }
  if (PUFFS) if ($at(ptShape, e) == 2) { $costume(none); $scale(1 / 0); $ghost(0); }
  }
}
function nearness(z_) { "inline"; close_ = 0; if (z_ * z_ < deep) close_ = 1; else if (z_ < 0.4) close_ = 1; }
function spot(x_, y_, z_) {
  "inline";
  const dx = x_ - ${cam.x}, dy = y_ - ${cam.y}, dz = z_ - ${cam.z};
  ${sector ? 'vX = (cy * dx - sy_ * dz) * F; vY = dy * F; vZ = sy_ * dx + cy * dz;' : 'vX = m1 * dx + m3 * dz; vY = m4 * dx + m5 * dy + m6 * dz; vZ = m7 * dx + m8 * dy + m9 * dz;'}
}
/** The place the emitter had at this time, seen from the camera. */
function past(o, e, when) {
  const u = when / $at(ptT, e), j = Math.floor(u), w = u - j, h = $at(oPtH, o), a = h + j % HIST, b_ = h + (j + 1) % HIST;
  spot($at(ptHX, a) + ($at(ptHX, b_) - $at(ptHX, a)) * w, $at(ptHY, a) + ($at(ptHY, b_) - $at(ptHY, a)) * w, $at(ptHZ, a) + ($at(ptHZ, b_) - $at(ptHZ, a)) * w);
}
/** All together, born at the same time. */
function puff(o, e, at) {
  const age = now30 - at;
  if (age >= 0) if (age < $at(ptL, e)) {
    if (TRAILS) if ($at(oPtH, o) > 0) if ($at(oPtE, o) > 0) { past(o, e, at); baseX = vX; baseY = vY; baseZ = vZ; fresh_ = 1; nearness(baseZ); }
    band(e, $at(ptRamp, e) + age / $at(ptT, e), Math.ceil($at(ptN, e) / thin), $at(ptAt, e) + ((Math.floor(at) * 7 + o * 13) % $at(ptM, e)) * $at(ptW, e) + age + 1, thin * $at(ptW, e));
  }
}
/** One after the other: those born from a to b that are still alive, from the oldest, some at a time. */
function spray(o, e, a, b) {
  const L = $at(ptL, e), T = $at(ptT, e), d = $at(ptD, e) * thin, W_ = $at(ptW, e), M = $at(ptM, e), per = $at(ptPer, e), at = $at(ptAt, e) + 1;
  let k = Math.floor((now30 - L) / d) + 1, left = Math.floor(Math.min(now30, b) / d);
  if (Math.ceil(a / d) > k) k = Math.ceil(a / d);
  left = left - k + 1;
  if (left > 0) {
    let trail = 0, age = now30 - k * d;
    const part = per * d, dr = part / T, step = thin * W_ - d;
    let r = $at(ptRamp, e) + age / T - (part - d) / 2 / T;
    if (TRAILS) if ($at(oPtH, o) > 0) if ($at(oPtE, o) > 0) { trail = 1; past(o, e, now30 - age); }
    $repeat(Math.ceil(left / per), () => {
      const n = Math.min(per, left);
      if (r < $at(ptRamp, e)) r = $at(ptRamp, e);
      if (TRAILS) if (trail) {
        baseX = vX; baseY = vY; baseZ = vZ; fresh_ = 1;
        past(o, e, now30 - Math.max(0, age - part));
        const f = d / Math.min(part, Math.max(age, 0.01));
        addX = (vX - baseX) * f; addY = (vY - baseY) * f; addZ = (vZ - baseZ) * f;
        nearness(Math.min(baseZ, vZ));
      }
      band(e, r, n, at + ((k * thin + o * 13) % M) * W_ + age, step);
      k += per; left -= per; age -= part; r -= dr;
    });
  }
}
/** Particles of the same age: count of them, from place i of the lists, each one next further on. r: their place in the colors. */
function band(e, r, count, i_, next) {
  const shape = $at(ptShape, e), al = $at(ptAl, r) * clear_, size = $at(ptSize, r) * big_, z = baseZ + addZ * count * 0.5, G = $at(ptG, e);
  let i = i_;
  if (al > 0.01) {
    if (PUFFS && shape == 2) { $ghost(100 - al * 100); ${sector ? '$bright(0);' : 'if (BRIGHTS) $bright(0);'} }
    else {
      let c = $at(ptCol, r); 
      if ($at(oPtC, painted) >= 0) c = $at(oPtC, painted);
      if (al < 0.996) c += Math.ceil(al * 255) * 16777216;
      $color(c);
    }
    if (close_ == 0) {
      if (fresh_) { fresh_ = 0; q1 = p1 / z; ${sector ? '' : 'q4 = p4 / z; q6 = p6 / z;'} q3 = p3 / z; q5 = p5 / z; level_ = 0; ${sector ? '' : 'if ((Math.abs(q4) + Math.abs(q6)) * $at(ptR, e) < 1.5) level_ = 1;'} if (TURNS) q2 = p2 / z; if (TRAILS) { goX = addX / z; goY = addY / z; } }
      atX = baseX / z; atY = baseY / z${hor};
      if (PUFFS && shape == 2) {
        $costume(${sector ? '$at(ptCos, r)' : '$at(picC, $at(ptCos, r))'}); $scale(size / z);
        $repeat(count, () => { const x = ${far('i', 0)[0]}${sector ? '' : ' + (TURNS ? q2 * $at(ptY, i) : 0)'}, y = ${far('i', 0)[1]}; if (Math.abs(x) < 240) if (Math.abs(y) < 180) { $goto(x, y); $stamp(); } ${step} });
      } else {
        $size(size / z);
        if (STREAKS && shape == 1) { ${both(k => `$repeat(count, () => { $goto(${far('i', k).join(', ')}); $down(); $goto(${far('i + G', k).join(', ')}); $up(); ${step} });`)} }
        ${sector ? '' : `else if (level_ == 1 && p2 == 0) $repeat(count, () => { $goto(${far('i', 0)[0]}${''}, atY + q5 * $at(ptY, i)); $down(); $up(); ${step} });`}
        else { ${both(k => `$repeat(count, () => { $goto(${far('i', k).join(', ')}); $down(); $up(); ${step} });`)} }
      }
    } else {
      if (PUFFS) if (shape == 2) $costume(${sector ? '$at(ptCos, r)' : '$at(picC, $at(ptCos, r))'});
      $repeat(count, () => {
        const z1 = baseZ + ${pz('i')};
        if (z1 > ${sector ? '0.2' : 'SAFE_NEAR'}) {
          if (PUFFS && shape == 2) { const x = (baseX + ${tx('i')}) / z1, y = (baseY + ${py('i')}) / z1${hor}; if (Math.abs(x) < 240) if (Math.abs(y) < 180) { $goto(x, y); $scale(size / z1); $stamp(); } }
          else {
            $size(size / z1); $goto((baseX + ${tx('i')}) / z1, (baseY + ${py('i')}) / z1${hor}); $down();
            if (STREAKS && shape == 1) { const z2 = baseZ + ${pz('i + G')}; if (z2 > ${sector ? '0.2' : 'SAFE_NEAR'}) $goto((baseX + ${tx('i + G')}) / z2, (baseY + ${py('i + G')}) / z2${hor}); }
            $up();
          }
        }
        ${stepNear}
      });
    }
  }
}
`; };
