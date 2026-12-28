// Pictures made by code, so a project needs no files to start: patterns for the walls and characters for the things.
import { svgAsset } from '../compiler/sb3.js';
import { stepsOf } from '../engine/hues.js';

export const TEXELS = 32; // a pattern is 32 x 32
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const N = 32, wrap = v => ((v % N) + N) % N;
const smooth = (x, y, step, seed) => { const n = N / step, i = Math.floor(x / step), j = Math.floor(y / step), u = x / step - i, v = y / step - j, h = (a, b) => noise((a + n) % n + seed * 31, (b + n) % n + seed * 17), k = t => t * t * (3 - 2 * t); return (h(i, j) * (1 - k(u)) + h(i + 1, j) * k(u)) * (1 - k(v)) + (h(i, j + 1) * (1 - k(u)) + h(i + 1, j + 1) * k(u)) * k(v); };
const step = (v, n) => Math.round(v * n) / n;
const block = (x, y, w, h, shift, seed) => { const row = Math.floor(y / h), X = wrap(x + (row % 2) * shift); return { col: Math.floor(X / w), row, x: X % w, y: y % h, r: noise(Math.floor(X / w) + seed, row + seed * 3) }; };
/**
 * 32 × 32 pixels for each wall texture. at: (column, row from the top) → how bright the color of the wall is there, or another color.
 * Every column becomes a list of strokes, one for each change of color going down, and rows that are the same everywhere are drawn along the whole wall: so big areas
 * of the same color cost less than single pixels. size: how many units it covers.
 * coarse: the same for 3D objects, where every rectangle is a stroke: diagonal lines become steps.
 */
export const PATTERNS = {
  plain: { label: 'Plain', size: 2, at: null },
  brick: { label: 'Bricks', size: 2, at(x, y) { const b = block(x, y, 16, 8, 8, 1); return b.y === 7 ? 0.42 : b.y === 0 ? 1.16 : b.x === 15 ? 0.46 : b.r < 0.3 ? 0.88 : b.r > 0.75 ? 1.08 : 1; } },
  stone: { label: 'Stone blocks', size: 2, at(x, y) { const b = block(x, y, 16, 16, 8, 5); return b.y === 15 ? 0.45 : b.y === 0 ? 1.18 : b.x === 15 ? 0.45 : b.x === 0 ? 1.18 : b.x === 14 ? 0.78 : smooth(x, y, 4, 2) > 0.74 ? 0.84 : 0.96; } },
  panel: { label: 'Metal panel', size: 2, at(x, y) { const X = x % 16, r = (X === 2 || X === 13) && (y === 3 || y === 27); return y === 31 || X === 15 ? 0.4 : y === 0 || X === 0 ? 1.3 : r ? 1.45 : y === 30 || X === 14 ? 0.75 : y === 15 ? 0.6 : y === 16 ? 1.15 : 1; } },
  tech: { label: 'Tech wall', size: 2, at(x, y) {
    if (y < 2) return y ? 0.62 : 1.25; if (y > 29) return y === 30 ? 0.62 : 0.35; const X = x % 16; if (X === 0) return 0.38; if (X === 1) return 1.22; if (X === 15) return 0.7;
    if (y > 5 && y < 13 && x < 16) { if (y === 6 || X === 3 || X === 13) return X > 2 && X < 14 ? 0.5 : 1; if (y === 12) return X > 2 && X < 14 ? 1.2 : 1; if (X > 3 && X < 13) return y % 2 ? 0.34 : 0.62; } // a grate
    if (x > 18 && x < 30 && y > 5 && y < 13) { if (y === 6 || y === 12 || x === 19 || x === 29) return 0.5; return (y === 8 && x < 27) || (y === 10 && x < 24) ? '#e8a23c' : '#1c2a30'; } // a small screen
    return y === 17 ? 0.5 : y === 18 ? 1.18 : y > 18 ? 0.86 : 1;
  } },
  wood: { label: 'Wood planks', size: 2, at(x, y) { const X = x % 8, k = x >> 3, r = noise(k, 9), cut = (y + k * 11) % 32; return X === 7 ? 0.42 : cut === 0 ? 0.5 : cut === 1 ? 1.12 : X === 0 ? 1.14 : (cut === 3 || cut === 30) && X === 3 ? 0.4 : X === 2 + Math.floor(r * 3) && cut > 6 && cut < 26 ? 0.78 : 0.88 + step(r, 3) * 0.2; } },
  door: { label: 'Door', size: 2, at(x, y) {
    if (x < 2 || x > 29) return x === 1 || x === 30 ? 0.4 : 0.75; if (x === 15 || x === 16) return x === 15 ? 0.35 : 1.25; if (y === 0) return 1.25; if (y === 31) return 0.4;
    if (y > 13 && y < 18) return (x + y) % 8 < 4 ? '#d8b02c' : '#26262a'; const X = x < 15 ? x - 2 : x - 17, Y = y < 14 ? y : y - 17; return X > 1 && X < 11 && Y > 2 && Y < 12 ? (X === 2 || Y === 3 ? 0.55 : X === 10 || Y === 11 ? 1.2 : 0.82) : 1;
  } },
  crate: { label: 'Crates', size: 1, at(x, y) { const e = Math.min(x, y, 31 - x, 31 - y); return e === 0 ? 0.4 : e < 4 ? (e === 1 && (x < 16 || y < 16) ? 1.25 : 1.06) : e === 4 ? 0.45 : Math.abs(x - y) < 3 ? 1.08 : Math.abs(x - y) === 3 ? 0.5 : x % 8 === 7 ? 0.62 : 0.84; },
    coarse(x, y) { const e = Math.min(x, y, 31 - x, 31 - y); return e === 0 ? 0.4 : e < 4 ? 1.06 : e === 4 ? 0.45 : y > 12 && y < 19 ? (y === 18 ? 0.5 : 1.06) : x % 8 === 7 ? 0.62 : 0.84; } },
  hazard: { label: 'Hazard stripes', size: 1, at: (x, y) => y < 3 || y > 28 ? 0.5 : (x + y) % 16 < 8 ? 1 : 0.18, coarse: (x, y) => ((x >> 2) + (y >> 2)) % 4 < 2 ? 1 : 0.18 },
  rock: { label: 'Rock', size: 3, at(x, y) { const v = smooth(x, y, 8, 3) * 0.65 + smooth(x, y, 4, 7) * 0.35, l = smooth(x, wrap(y - 1), 8, 3) * 0.65 + smooth(x, wrap(y - 1), 4, 7) * 0.35, a = step(v, 5), b = step(l, 5); return a < b ? 0.62 : 0.62 + a * 0.6; } },
  computer: { label: 'Computers', size: 2, at(x, y) {
    if (y < 2 || y > 29 || x === 0) return y === 1 || y === 30 ? 1.2 : 0.4; if (x > 2 && x < 18 && y > 4 && y < 17) { if (x === 3 || x === 17 || y === 5 || y === 16) return 0.45; return y % 3 === 1 && x < 6 + Math.floor(noise(2, y) * 11) ? '#6fe08a' : '#10241a'; }
    if (x > 20 && x < 30 && y > 4 && y < 17) return y % 4 === 1 ? 0.45 : (x - 21) % 3 === 1 && y % 4 === 3 ? ['#e05040', '#e8b840', '#58c878', '#5890d8'][(x + y) % 4] : 0.8; if (y > 19 && y < 28) return y % 2 ? 0.5 : 0.95; return 1;
  } },
  tiles: { label: 'Floor tiles', size: 2, at(x, y) { const X = x % 16, Y = y % 16; return X === 15 || Y === 15 ? 0.55 : X === 0 || Y === 0 ? 1.15 : (x >> 4) === (y >> 4) ? 1 : 0.88; } },
  checker: { label: 'Checkerboard', size: 2, at: (x, y) => (x >> 4) === (y >> 4) ? 1 : 0.5 },
  grass: { label: 'Grass', size: 3, at(x, y) { const X = x >> 1, r = noise(X, (y >> 2) + 40), h = Math.floor(noise(X, (y >> 2) + 77) * 3); return x % 2 || y % 4 > h + 1 ? 1 : r < 0.08 ? 0.78 : r > 0.94 ? 1.22 : 1; } },
  dirt: { label: 'Dirt', size: 3, at(x, y) { const r = noise((x >> 1) + 5, y + 90); return r < 0.05 ? 0.72 : r > 0.96 ? 1.2 : smooth(x, y, 8, 11) > 0.74 ? 0.88 : 1; } },
  roof: { label: 'Roof tiles', size: 2, at(x, y) { const b = block(x, y, 8, 8, 4, 3); return b.y === 7 ? 0.5 : b.y === 0 ? 1.2 : b.x === 7 ? 0.62 : b.r > 0.75 ? 0.86 : 1; } },
  // animated: k is the frame, and the last one leads back to the first
  water: { label: 'Water', size: 3, frames: 8, fps: 6, at(x, y, k) { const a = smooth(wrap(x + k * 4), y, 8, 21), b = smooth(wrap(x - k * 4), wrap(y + 9), 8, 34), v = (a + b) / 2, d = Math.abs(v - 0.5); return y % 2 === 0 && d < 0.035 ? 1.45 : v > 0.68 ? 1.16 : v < 0.32 ? 0.82 : 1; }, coarse(x, y, k) { const a = smooth(wrap((x & ~3) + k * 4), y & ~3, 8, 21), b = smooth(wrap((x & ~3) - k * 4), wrap((y & ~3) + 9), 8, 34), v = (a + b) / 2; return y % 4 === 0 && Math.abs(v - 0.5) < 0.05 ? 1.4 : 1; } },
  lava: { label: 'Lava', size: 3, frames: 8, fps: 5, at(x, y, k) { const a = smooth(wrap(x + k * 4), y, 8, 51), b = smooth(x, wrap(y + k * 4), 8, 64), v = (a + b) / 2; return v < 0.36 ? '#7a2010' : v < 0.43 ? '#b8380f' : v > 0.66 ? '#ffd24a' : v > 0.58 ? '#ff9a28' : '#ee5a18'; }, coarse(x, y, k) { const a = smooth(wrap((x & ~3) + k * 4), y & ~3, 8, 51), b = smooth(x & ~3, wrap((y & ~3) + k * 4), 8, 64), v = (a + b) / 2; return v < 0.4 ? '#8c2610' : v > 0.63 ? '#ffb838' : '#ee5a18'; } },
  energy: { label: 'Energy field', size: 2, frames: 8, fps: 12, at(x, y, k) { const Y = (y + k * 2) % 16; return Y === 0 ? 1.8 : Y < 3 ? 1.35 : Y === 8 ? 0.6 : 1; } },
  arrows: { label: 'Moving arrows', size: 2, frames: 8, fps: 10, at(x, y, k) { const X = x % 16, d = (y + k * 2 + Math.abs(X - 8)) % 16; return X === 0 ? 0.5 : d < 5 ? '#ffd23c' : 1; }, coarse(x, y, k) { const X = x % 16, d = (y + k * 2 + (X > 7 ? X - 8 >> 2 : 7 - X >> 2) * 4) % 16; return d < 5 ? '#ffd23c' : 1; } },
  monitor: { label: 'Blinking monitors', size: 2, frames: 6, fps: 4, at(x, y, k) {
    const X = x % 16, Y = y % 16; if (X === 0 || Y === 15) return 0.45; if (X > 2 && X < 14 && Y > 1 && Y < 10) { if (X === 3 || X === 13 || Y === 2 || Y === 9) return 0.5; return Y % 2 === 0 && X < 5 + Math.floor(noise((x >> 4) * 7 + (y >> 4), Y / 2 + k + 3) * 9) ? (x >> 4) === (y >> 4) ? '#6fe08a' : '#6ab8f0' : '#10241a'; }
    return Y === 12 && X % 4 === 2 ? noise(x, y + k * 5) > 0.5 ? '#ff6040' : '#58282a' : 1;
  } }
};
/** A texture by name, one of these or an imported one: { size, fps, own, frames: [(x, y) → brightness or color] }. Null if it is a single color. */
const plains = new WeakMap(), parts = c => [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16));
/** The color of these pixels if they are all of one color, or nearly. */
export function plainColor(px) {
  const n = new Map(); for (const c of px) n.set(c, (n.get(c) || 0) + 1); const main = [...n].sort((a, b) => b[1] - a[1])[0][0], m = parts(main); return [...n.keys()].every(c => parts(c).every((v, k) => Math.abs(v - m[k]) <= 10)) ? main : null;
}
/** The color of an imported texture that is all of one color, or nearly (a JPG is never exact): the engine then uses a plain color, that costs nothing. */
export function solidColor(assets, name) {
  const own = assets?.textures?.[name]; if (!own) return null; if (plains.has(own)) return plains.get(own);
  const r = own.colors ? new Set(own.colors).size > 1 ? null : own.colors[0] || '#c8c8c8' : plainColor((own.frames || [own.pixels]).flat()); plains.set(own, r); return r;
}
export function textureOf(assets, name, coarse = false) {
  const own = assets?.textures?.[name]; if (own?.colors) { const c = stepsOf(own); return { own, size: 2, fps: 30 / c.every, frames: c.list.map(h => () => h) }; } if (own) return { own, size: own.size || 2, fps: own.fps || 8, frames: (own.frames || [own.pixels]).map(px => (x, y) => px[y * TEXELS + x]) };
  const P = PATTERNS[name]; return P?.at ? { own: null, size: P.size, fps: P.fps || 0, frames: Array.from({ length: P.frames || 1 }, (_, k) => (x, y) => (coarse && P.coarse || P.at)(x, y, k)) } : null;
}
const svg = (name, w, h, body) => svgAsset(name, `<svg version="1.1" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`, w / 2, h);
const face = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
/** size: width and height in units when added to a map. body: drawing 100 units wide. */
export const PICTURES = {
  demon: { label: 'Demon', size: [1.3, 1.6], h: 123, body: `<path d="M22 40 10 8 36 26zM78 40 90 8 64 26z" fill="#e8dcc0"/><path d="M50 18C24 18 16 40 18 62L6 92l18-6 2 37h16l4-24h8l4 24h16l2-37 18 6-12-30C84 40 76 18 50 18z" fill="#b8402c"/><path d="M50 60c-14 0-22 8-22 20s10 18 22 18 22-6 22-18-8-20-22-20z" fill="#d86a48"/><path d="M30 38l16 8-14 5zM70 38l-16 8 14 5z" fill="#ffe14a"/><path d="M34 58h32l-5 10-5-6-6 7-6-7-5 6z" fill="#fff3dc"/>` },
  ghost: { label: 'Ghost', size: [1.2, 1.5], h: 125, body: `<path d="M50 4C22 4 10 26 10 54v66l14-14 13 14 13-14 13 14 13-14 14 14V54C90 26 78 4 50 4z" fill="#cfe0ee"/>${face(35, 46, 9, '#26323e')}${face(65, 46, 9, '#26323e')}<ellipse cx="50" cy="72" rx="9" ry="12" fill="#26323e"/>` },
  barrel: { label: 'Barrel', size: [0.9, 1.1], h: 122, body: '<path d="M8 12h84v98H8z" fill="#5d7a48"/><path d="M8 12h22v98H8z" fill="#77965c"/><path d="M74 12h18v98H74z" fill="#465e36"/><path d="M4 28h92v9H4zM4 84h92v9H4z" fill="#3a4c2e"/><ellipse cx="50" cy="12" rx="42" ry="10" fill="#8fe05a"/><ellipse cx="50" cy="110" rx="42" ry="10" fill="#465e36"/>' },
  medkit: { label: 'Medkit', size: [0.7, 0.5], h: 72, body: '<path d="M34 10h32v12H34z" fill="#8f979f"/><path d="M4 18h92v54H4z" fill="#eef1f3"/><path d="M4 60h92v12H4z" fill="#c4ccd3"/><path d="M42 26h16v10h12v14H58v10H42V50H30V36h12z" fill="#d8343a"/>' },
  key: { label: 'Key', size: [0.5, 0.7], h: 140, body: '<path d="M50 6a30 30 0 1 0 .1 0zM50 22a14 14 0 1 1-.1 0z" fill="#ffd23c" fill-rule="evenodd"/><path d="M42 62h16v72H42zM58 98h22v12H58zM58 118h16v12H58z" fill="#e8b020"/>' },
  gem: { label: 'Gem', size: [0.5, 0.5], h: 100, body: '<path d="M50 4 94 40 50 98 6 40z" fill="#3fb8ff"/><path d="M50 4 70 40H30z" fill="#a8e2ff"/><path d="M30 40h40L50 98z" fill="#6fcaff"/>' },
  fireball: { label: 'Fireball', size: [0.4, 0.4], h: 100, body: `${face(50, 50, 48, '#e85a18')}${face(50, 50, 34, '#ffb02e')}${face(50, 50, 18, '#fff3b0')}` },
  torch: { label: 'Torch', size: [0.5, 1.6], h: 320, frames: 4, fps: 8, body: k => `<path d="M42 120h16v190H42z" fill="#6a5238"/><path d="M18 306h64v14H18z" fill="#4a3a28"/><path d="M26 96h48l-8 30H34z" fill="#8a909a"/><g transform="translate(50 98) skewX(${[0, 7, 0, -7][k]}) scale(${k > 1 ? -1 : 1} ${[1, 0.88, 1.03, 0.93][k]}) translate(-50 -98)"><path d="M50 4c8 26 28 40 22 70-3 16-12 24-22 24s-19-8-22-24c-4-26 14-36 22-70z" fill="#ff8c1e"/><path d="M50 44c4 14 13 20 10 36-2 9-5 14-10 14s-8-5-10-14c-3-14 6-20 10-36z" fill="#ffe88a"/></g>` },
  pillar: { label: 'Pillar', size: [0.8, 3], h: 375, body: '<path d="M14 20h72v335H14z" fill="#8d8a84"/><path d="M14 20h18v335H14z" fill="#aaa69e"/><path d="M68 20h18v335H68z" fill="#6c6963"/><path d="M0 0h100v24H0zM0 351h100v24H0z" fill="#9c9890"/>' },
  tree: { label: 'Tree', size: [2, 3.6], h: 180, body: '<path d="M43 140h14v40H43z" fill="#6b4628"/><path d="M43 140h5v40h-5z" fill="#83593a"/><path d="M50 62 96 150H4z" fill="#2c6b3c"/><path d="M50 62 50 150H4z" fill="#377f48"/><path d="M50 32 86 108H14z" fill="#34794a"/><path d="M50 32 50 108H14z" fill="#429257"/><path d="M50 2 74 62H26z" fill="#3f8a52"/><path d="M50 2 50 62H26z" fill="#52a868"/>' },
  plant: { label: 'Plant', size: [1, 1.1], h: 110, body: '<path d="M30 82h40l-6 28H36z" fill="#9a5a38"/><path d="M50 84C20 80 6 52 10 24c22 6 34 22 38 44C44 40 48 18 58 2c14 18 14 42 4 66 8-16 18-26 32-28 2 24-16 42-44 44z" fill="#3f8f45"/>' }
};
export const pictureOf = (name, frame = 0) => { const p = PICTURES[name]; return p && svg('thing ' + name + (frame ? ' ' + (frame + 1) : ''), 100, p.h, typeof p.body === 'function' ? p.body(frame) : p.body); };
