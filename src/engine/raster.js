// Draws without a browser: what a Scratch project puts on the stage (for the MCP server), and the pictures that scripts make in on export.
// Only what Atera makes: a small part of SVG, and pictures in PNG. Everything is painted at twice the size and then halved, for smooth borders.
import { zlibSync, unzlibSync } from 'fflate';

const S = 2, TAU = Math.PI * 2;
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const at = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], back = m => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const hex = c => { if (!c || c === 'none' || c === 'transparent') return null; const s = c.slice(1), l = s.length < 6 ? [...s].map(v => v + v) : s.match(/../g); return l.slice(0, 3).map(v => parseInt(v, 16)); };

/** The outline of a thick line with round ends, always turning the same way so that pieces that overlap add up. */
function capsule([x0, y0], [x1, y1], r) {
  const a = Math.atan2(y1 - y0, x1 - x0), n = Math.max(4, Math.min(16, Math.ceil(r * 1.5))), out = [];
  for (let i = 0; i <= n; i++) { const t = a - Math.PI / 2 + i / n * Math.PI; out.push([x1 + r * Math.cos(t), y1 + r * Math.sin(t)]); } for (let i = 0; i <= n; i++) { const t = a + Math.PI / 2 + i / n * Math.PI; out.push([x0 + r * Math.cos(t), y0 + r * Math.sin(t)]); } return out;
}
export class Canvas {
  constructor(w = 480, h = 360) { this.w = w; this.h = h; this.W = w * S; this.H = h * S; this.n = 3; this.px = new Uint8ClampedArray(this.W * this.H * 3).fill(255); }
  /** polys: closed outlines in big pixels. paint: [r, g, b], or a function (x, y) → [r, g, b, alpha]. */
  fill(polys, paint, alpha = 1, evenodd = false) {
    if (!paint || alpha <= 0) return; let top = Infinity, low = -Infinity; for (const p of polys) for (const [, y] of p) { if (y < top) top = y; if (y > low) low = y; }
    const { W, H, px, n: C } = this, [cx0, cy0, cx1, cy1] = this.clip || [0, 0, W, H], rows = [], y0 = Math.max(0, cy0, Math.ceil(top - 0.5)), y1 = Math.min(H - 1, cy1 - 1, Math.floor(low - 0.5));
    for (const p of polys) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      let [ax, ay] = p[j], [bx, by] = p[i], d = 1; if (ay === by) continue; if (ay > by) { [ax, ay, bx, by] = [bx, by, ax, ay]; d = -1; }
      for (let y = Math.max(y0, Math.ceil(ay - 0.5)); y <= y1 && y + 0.5 < by; y++) (rows[y - y0] ||= []).push([ax + (y + 0.5 - ay) / (by - ay) * (bx - ax), d]);
    }
    rows.forEach((row, k) => {
      row.sort((a, b) => a[0] - b[0]); let n = 0; const y = y0 + k;
      for (let i = 0; i < row.length - 1; i++) {
        n += evenodd ? 1 : row[i][1]; if (evenodd ? n % 2 === 0 : n === 0) continue;
        for (let x = Math.max(0, cx0, Math.ceil(row[i][0] - 0.5)), e = Math.min(W, cx1, Math.ceil(row[i + 1][0] - 0.5)), o = (y * W + x) * C; x < e; x++, o += C) {
          const c = typeof paint === 'function' ? paint(x + 0.5, y + 0.5) : paint, a = c.length > 3 ? alpha * c[3] : alpha; if (a >= 0.999) { px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; if (C === 4) px[o + 3] = 255; } else if (C === 4) { const was = px[o + 3] / 255, sum = a + was * (1 - a); if (sum > 0) { for (let q = 0; q < 3; q++) px[o + q] = (c[q] * a + px[o + q] * was * (1 - a)) / sum; px[o + 3] = sum * 255; } } else for (let q = 0; q < 3; q++) px[o + q] += (c[q] - px[o + q]) * a;
        }
      }
    });
  }
  /** A stroke of the pen, in the coordinates of the stage. */
  line(x0, y0, x1, y1, size, color, alpha = 1) { const p = (x, y) => [(x + this.w / 2) * S, (this.h / 2 - y) * S]; this.fill([capsule(p(x0, y0), p(x1, y1), Math.max(0.5, size / 2) * S)], color, alpha); }
  /** A costume, as a sprite or a stamp would show it. */
  costume(c, x, y, size = 100, { direction = 90, ghost = 0, bright = 0 } = {}) {
    if (!c || ghost >= 100 || size <= 0) return; const k = size / 100, a = (direction - 90) * Math.PI / 180, r = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
    const m = mul(mul([S, 0, 0, S, (this.w / 2 + x) * S, (this.h / 2 - y) * S], r), [k, 0, 0, k, -c.cx * k, -c.cy * k]), look = { alpha: 1 - ghost / 100, bright: bright * 2.55 };
    if (c.format === 'svg') this.svg(c.svg ||= parseSvg(new TextDecoder().decode(c.data)), m, look); else if (c.format === 'png') this.picture(c.png ||= decodePng(c.data), mul(m, [1 / (c.res || 1), 0, 0, 1 / (c.res || 1), 0, 0]), look);
  }
  picture(p, m, { alpha, bright }) {
    const q = back(m), corner = [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]].map(v => at(m, v));
    this.fill([corner], (x, y) => { const [u, v] = at(q, [x, y]), i = (Math.max(0, Math.min(p.h - 1, Math.floor(v))) * p.w + Math.max(0, Math.min(p.w - 1, Math.floor(u)))) * 4; return [p.px[i] + bright, p.px[i + 1] + bright, p.px[i + 2] + bright, p.px[i + 3] / 255]; }, alpha);
  }
  svg(list, base, { alpha, bright }) {
    // a part of a bigger picture, such as a strip of a thing: nothing is seen outside its box
    if (list.box) { const [w, h] = list.box, [a, b] = [at(base, [0, 0]), at(base, [w, h])]; if (Math.abs(base[1]) < 1e-9) this.clip = [Math.round(Math.min(a[0], b[0])), Math.round(Math.min(a[1], b[1])), Math.round(Math.max(a[0], b[0])), Math.round(Math.max(a[1], b[1]))]; }
    try { this.shapes(list, base, { alpha, bright }); } finally { this.clip = null; }
  }
  shapes(list, base, { alpha, bright }) {
    for (const e of list) {
      const m = mul(base, e.m), k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), lit = c => c && c.map((v, i) => i < 3 ? Math.max(0, Math.min(255, v + bright)) : v), polys = e.polys.map(p => p.pts.map(v => at(m, v)));
      if (e.fill?.stops) this.fill(polys, gradient(e, m, lit), alpha * e.fillOpacity, e.evenodd); else this.fill(polys, lit(e.fill), alpha * e.fillOpacity, e.evenodd);
      if (e.stroke && e.width > 0) { const r = Math.max(0.35, e.width * k / 2), parts = []; polys.forEach((p, i) => { if (p.length === 1) parts.push(capsule(p[0], p[0], r)); for (let j = 1; j < p.length + (e.polys[i].closed ? 1 : 0); j++) parts.push(capsule(p[j - 1], p[j % p.length], r)); }); this.fill(parts, lit(e.stroke), alpha * e.strokeOpacity); }
    }
  }
  /** The bytes of a PNG file. */
  png() {
    const { w, h, W, px } = this, out = new Uint8Array(h * (1 + w * 3)); let o = 0;
    for (let y = 0; y < h; y++) { out[o++] = 0; for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) s += px[((y * S + j) * W + x * S + i) * 3 + c]; out[o++] = Math.round(s / (S * S)); } }
    return encodePng(w, h, out, 2);
  }
}
function gradient(e, m, lit) {
  const g = e.fill, all = e.polys.flatMap(p => p.pts), lo = [0, 1].map(k => Math.min(...all.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...all.map(p => p[k]))), box = g.user ? [1, 0, 0, 1, 0, 0] : [hi[0] - lo[0] || 1, 0, 0, hi[1] - lo[1] || 1, lo[0], lo[1]], q = back(mul(m, box)), dx = g.x2 - g.x1, dy = g.y2 - g.y1, d = dx * dx + dy * dy || 1;
  return (x, y) => {
    const [u, v] = at(q, [x, y]), t = g.radial ? Math.hypot(u - g.cx, v - g.cy) / g.r : ((u - g.x1) * dx + (v - g.y1) * dy) / d; let i = 0; while (i < g.stops.length - 1 && g.stops[i + 1][0] < t) i++;
    const a = g.stops[i], b = g.stops[i + 1] || a, f = b[0] > a[0] ? Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))) : 0, c = a[1].map((n, k) => n + (b[1][k] - n) * f); return lit(c);
  };
}

// ---------------------------------------------------------------- SVG
const N = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }, unit = v => /%$/.test(v) ? N(v) / 100 : N(v);
function transformOf(t) {
  let m = [1, 0, 0, 1, 0, 0]; for (const [, f, a] of (t || '').matchAll(/(\w+)\(([^)]*)\)/g)) { const [x, y, z] = a.split(/[\s,]+/).filter(Boolean).map(Number), r = x * Math.PI / 180; if (f === 'translate') m = mul(m, [1, 0, 0, 1, x, y || 0]); else if (f === 'scale') m = mul(m, [x, 0, 0, y ?? x, 0, 0]); else if (f === 'rotate') { const c = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; m = mul(m, y === undefined ? c : mul(mul([1, 0, 0, 1, y, z], c), [1, 0, 0, 1, -y, -z])); } } return m;
}
const ring = (cx, cy, rx, ry, n = 28) => ({ closed: true, pts: Array.from({ length: n }, (_, i) => [cx + rx * Math.cos(i / n * TAU), cy + ry * Math.sin(i / n * TAU)]) });
function rounded(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); if (!(r > 0)) return { closed: true, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }; const pts = []; for (const [cx, cy, a] of [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]]) for (let i = 0; i <= 6; i++) { const t = (a + i * 15) * Math.PI / 180; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return { closed: true, pts }; }
/** The outlines of a path: curves become short lines. */
export function pathOf(d) {
  const t = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [], out = []; let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, last = '', now = null;
  const n = () => +t[i++], to = (a, b) => { if (!now) out.push(now = { closed: false, pts: [[x, y]] }); now.pts.push([a, b]); x = a; y = b; }, curve = (f, k = 10) => { for (let j = 1; j <= k; j++) f(j / k); };
  while (i < t.length) {
    if (/[a-zA-Z]/.test(t[i])) c = t[i++]; const r = c === c.toLowerCase(), X = r ? x : 0, Y = r ? y : 0, C = c.toUpperCase();
    if (C === 'M') { x = X + n(); y = Y + n(); sx = x; sy = y; out.push(now = { closed: false, pts: [[x, y]] }); c = r ? 'l' : 'L'; } else if (C === 'L') to(X + n(), Y + n()); else if (C === 'H') to(X + n(), y); else if (C === 'V') to(x, Y + n());
    else if (C === 'Z') { if (now) now.closed = true; now = null; x = sx; y = sy; if (i < t.length && !/[a-zA-Z]/.test(t[i])) break; }
    else if (C === 'C' || C === 'S') { const x0 = x, y0 = y, x1 = C === 'C' ? X + n() : /[CS]/.test(last) ? 2 * x - px : x, y1 = C === 'C' ? Y + n() : /[CS]/.test(last) ? 2 * y - py : y, x2 = X + n(), y2 = Y + n(), x3 = X + n(), y3 = Y + n(); curve(u => { const v = 1 - u, a = v * v * v, b = 3 * v * v * u, e = 3 * v * u * u, f = u * u * u; to(a * x0 + b * x1 + e * x2 + f * x3, a * y0 + b * y1 + e * y2 + f * y3); }); px = x2; py = y2; }
    else if (C === 'Q') { const x0 = x, y0 = y, x1 = X + n(), y1 = Y + n(), x2 = X + n(), y2 = Y + n(); curve(u => { const v = 1 - u; to(v * v * x0 + 2 * v * u * x1 + u * u * x2, v * v * y0 + 2 * v * u * y1 + u * u * y2); }); }
    else if (C === 'A') {
      let rx = Math.abs(n()), ry = Math.abs(n()); const q = n() * Math.PI / 180, big = n(), sweep = n(), x0 = x, y0 = y, x1 = X + n(), y1 = Y + n(), cq = Math.cos(q), sq = Math.sin(q), a = (x0 - x1) / 2, b = (y0 - y1) / 2, u = cq * a + sq * b, v = -sq * a + cq * b, L = u * u / (rx * rx) + v * v / (ry * ry); if (L > 1) { rx *= Math.sqrt(L); ry *= Math.sqrt(L); }
      const k = (big !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u) / (rx * rx * v * v + ry * ry * u * u || 1))), U = k * rx * v / ry, V = -k * ry * u / rx, cx = cq * U - sq * V + (x0 + x1) / 2, cy = sq * U + cq * V + (y0 + y1) / 2, a0 = Math.atan2((v - V) / ry, (u - U) / rx); let da = Math.atan2((-v - V) / ry, (-u - U) / rx) - a0; if (sweep && da < 0) da += TAU; if (!sweep && da > 0) da -= TAU;
      curve(j => { const w = a0 + da * j; to(cx + rx * Math.cos(w) * cq - ry * Math.sin(w) * sq, cy + rx * Math.cos(w) * sq + ry * Math.sin(w) * cq); }, 20);
    } else break; last = C;
  }
  return out;
}
let letters = null; export const useFont = g => { letters = g; };
/** Texts are drawn with the letters of the HUD: the place and the size are right, the font is not. */
function textOf(s, a) {
  const size = N(a['font-size']) || 16, step = size * 0.56, k = size * 0.72 / 6, w = step * s.length, x0 = N(a.x) - (a['text-anchor'] === 'middle' ? w / 2 : a['text-anchor'] === 'end' ? w : 0), polys = [];
  [...s.toUpperCase()].forEach((ch, i) => { for (const part of (letters?.[ch] || '').split(' ')) { const pts = []; for (let j = 0; j + 1 < part.length; j += 2) pts.push([x0 + i * step + part[j] * k * 0.85 + step * 0.1, N(a.y) - part[j + 1] * k]); if (pts.length) polys.push({ closed: false, pts }); } }); return polys;
}
const plainText = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
export function parseSvg(src) {
  const out = [], defs = {}, stack = [{ m: [1, 0, 0, 1, 0, 0] }], box = /^\s*<svg[^>]*\sviewBox="([-\d.e]+) ([-\d.e]+) [-\d.e]+ [-\d.e]+"/.exec(src); let g = null, text = null;
  if (box && (+box[1] || +box[2])) { const size = k => N(new RegExp(`^\\s*<svg[^>]*\\s${k}="([-\\d.e]+)`).exec(src)?.[1]); stack[0].m = [1, 0, 0, 1, -box[1], -box[2]]; out.box = [size('width'), size('height')]; }
  for (const [, close, tag, attrs, own, after] of src.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:\-]+="[^"]*")*)\s*(\/?)>([^<]*)/g)) {
    if (close) { if (tag === 'g' || tag === 'svg') stack.pop(); else if (/Gradient$/.test(tag)) g = null; continue; } const a = Object.fromEntries([...attrs.matchAll(/([\w:\-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
    if (/Gradient$/.test(tag)) { g = defs[a.id] = { radial: tag === 'radialGradient', user: a.gradientUnits === 'userSpaceOnUse', x1: unit(a.x1 || '0'), y1: unit(a.y1 || '0'), x2: unit(a.x2 || '1'), y2: unit(a.y2 || '0'), cx: unit(a.cx || '.5'), cy: unit(a.cy || '.5'), r: unit(a.r || '.5'), stops: [] }; continue; }
    if (tag === 'stop') { g?.stops.push([unit(a.offset || '0'), [...hex(a['stop-color'] || '#000'), a['stop-opacity'] === undefined ? 1 : N(a['stop-opacity'])]]); continue; }
    const up = stack.at(-1), s = { ...up, ...a, m: a.transform ? mul(up.m, transformOf(a.transform)) : up.m }; if (tag === 'g' || tag === 'svg') { if (!own) stack.push(s); continue; }
    const polys = tag === 'rect' ? [rounded(N(a.x), N(a.y), N(a.width), N(a.height), N(a.rx))] : tag === 'circle' ? [ring(N(a.cx), N(a.cy), N(a.r), N(a.r))] : tag === 'ellipse' ? [ring(N(a.cx), N(a.cy), N(a.rx), N(a.ry))] : tag === 'path' ? pathOf(a.d || '') : tag === 'line' ? [{ closed: false, pts: [[N(a.x1), N(a.y1)], [N(a.x2), N(a.y2)]] }]
      : tag === 'polygon' || tag === 'polyline' ? [{ closed: tag === 'polygon', pts: (a.points.match(/[-\d.e]+/g) || []).reduce((l, v, i, all) => (i % 2 && l.push([+all[i - 1], +v]), l), []) }] : tag === 'text' ? textOf(plainText(after), a) : null; if (!polys) continue;
    const url = /url\(#(.+?)\)/.exec(s.fill || ''), fill = tag === 'text' ? null : url ? defs[url[1]] : hex(s.fill || '#000'), stroke = tag === 'text' ? hex(s.fill || '#000') : hex(s.stroke), whole = s.opacity === undefined ? 1 : N(s.opacity);
    out.push({ polys, m: s.m, fill, stroke, width: tag === 'text' ? N(a['font-size']) * 0.09 : s['stroke-width'] === undefined ? 1 : N(s['stroke-width']), evenodd: s['fill-rule'] === 'evenodd', fillOpacity: whole * (s['fill-opacity'] === undefined ? 1 : N(s['fill-opacity'])), strokeOpacity: whole * (s['stroke-opacity'] === undefined ? 1 : N(s['stroke-opacity'])) });
  }
  return out;
}

// ---------------------------------------------------------------- PNG
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const v of b) c = CRC[(c ^ v) & 255] ^ c >>> 8; return ~c >>> 0; };
const join = list => { const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of list) { out.set(b, o); o += b.length; } return out; }, view = b => new DataView(b.buffer, b.byteOffset, b.length);
const chunk = (type, data) => { const b = new Uint8Array(data.length + 12), v = view(b); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i); b.set(data, 8); v.setUint32(data.length + 8, crc(b.subarray(4, data.length + 8))); return b; };
/** rows: each one a 0 and then its bytes. kind: 2 for RGB, 6 for RGBA. */
export function encodePng(w, h, rows, kind) { const head = new Uint8Array(13), v = view(head); v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = kind; return join([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlibSync(rows)), chunk('IEND', new Uint8Array(0))]); }
/** → { w, h, px: RGBA }. 8 bits for each color and not interlaced, as nearly all are. */
export function decodePng(b) {
  const V = view(b); if (b.length < 33 || V.getUint32(0) !== 0x89504E47) throw new Error('not a PNG file'); const w = V.getUint32(16), h = V.getUint32(20), depth = b[24], kind = b[25], n = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  if (depth !== 8 || b[28] || !n) throw new Error('only PNG files with 8 bits for each color, not interlaced, can be read: save it again as a normal PNG'); if (w * h > 3e7) throw new Error('the picture is too big');
  let pal = null, clear = null; const data = []; for (let o = 8; o + 8 <= b.length;) { const l = V.getUint32(o), t = String.fromCharCode(...b.subarray(o + 4, o + 8)), d = b.subarray(o + 8, o + 8 + l); if (t === 'PLTE') pal = d; else if (t === 'tRNS') clear = d; else if (t === 'IDAT') data.push(d); o += l + 12; }
  const raw = unzlibSync(join(data)), W = w * n, cur = new Uint8Array(W * h), px = new Uint8Array(w * h * 4); if (raw.length < (W + 1) * h) throw new Error('the PNG file is damaged');
  for (let y = 0; y < h; y++) { const f = raw[y * (W + 1)]; for (let i = 0; i < W; i++) { const a = i >= n ? cur[y * W + i - n] : 0, u = y ? cur[(y - 1) * W + i] : 0, c = y && i >= n ? cur[(y - 1) * W + i - n] : 0, p = a + u - c, pa = Math.abs(p - a), pu = Math.abs(p - u), pc = Math.abs(p - c); cur[y * W + i] = raw[y * (W + 1) + 1 + i] + (f === 1 ? a : f === 2 ? u : f === 3 ? a + u >> 1 : f === 4 ? pa <= pu && pa <= pc ? a : pu <= pc ? u : c : 0); } }
  for (let i = 0; i < w * h; i++) { const k = i * n, v = cur[k]; px.set(kind === 3 ? [pal[v * 3], pal[v * 3 + 1], pal[v * 3 + 2], clear?.[v] ?? 255] : kind === 2 ? [v, cur[k + 1], cur[k + 2], 255] : kind === 6 ? [v, cur[k + 1], cur[k + 2], cur[k + 3]] : [v, v, v, kind === 4 ? cur[k + 1] : 255], i * 4); }
  return { w, h, px };
}
/** The same picture in another size, each pixel the mean of those it covers. */
export function resize(p, w, h) {
  const px = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 0, 0, 0, 0], x0 = Math.floor(x * p.w / w), x1 = Math.max(x0 + 1, Math.ceil((x + 1) * p.w / w)), y0 = Math.floor(y * p.h / h), y1 = Math.max(y0 + 1, Math.ceil((y + 1) * p.h / h)); for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * p.w + i) * 4, a = p.px[o + 3]; for (let c = 0; c < 3; c++) s[c] += p.px[o + c] * a; s[3] += a; s[4]++; } px.set([...s.slice(0, 3).map(v => s[3] ? Math.round(v / s[3]) : 0), Math.round(s[3] / s[4])], (y * w + x) * 4); }
  return { w, h, px };
}
export function pngOf({ w, h, px }) { const rows = new Uint8Array(h * (w * 4 + 1)); for (let y = 0; y < h; y++) rows.set(px.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1); return encodePng(w, h, rows, 6); }
export const base64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };

/** A picture to draw on, transparent where nothing is. Places are in its pixels, from the bottom left corner. */
export class Picture extends Canvas {
  constructor(w, h) { super(w, h); this.px = new Uint8ClampedArray(this.W * this.H * 4); this.n = 4; }
  to(x, y) { return [x * S, (this.h - y) * S]; }
  poly(points, color, alpha) { this.fill([points.map(p => this.to(...p))], color, alpha); }
  disc(x, y, r, color, alpha) { this.fill([ring(...this.to(x, y), r * S, r * S, Math.max(16, Math.min(90, Math.ceil(r * 4)))).pts], color, alpha); }
  stroke(x0, y0, x1, y1, size, color, alpha) { this.fill([capsule(this.to(x0, y0), this.to(x1, y1), Math.max(0.25, size / 2) * S)], color, alpha); }
  /** A costume that fills the rectangle at x, y. w0, h0: its own size. */
  put(c, x, y, w, h, w0, h0) {
    const [a, b] = this.to(x, y + h), m = [w / w0 * S, 0, 0, h / h0 * S, a, b], look = { alpha: 1, bright: 0 };
    if (c.format === 'svg') this.svg(parseSvg(new TextDecoder().decode(c.data)), m, look); else if (c.format === 'png') { const p = decodePng(c.data); this.picture(p, mul(m, [w0 / p.w, 0, 0, h0 / p.h, 0, 0]), look); } else throw new Error('only PNG pictures can be drawn');
  }
  /** Colors by a function of the place: (x, y) in small pixels from the bottom left → [r, g, b, a] or null. */
  each(f) { const { W, H, px } = this; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = f((x + 0.5) / S, this.h - (y + 0.5) / S); if (c) px.set([c[0], c[1], c[2], c[3] ?? 255], (y * W + x) * 4); } }
  /** At its real size: { w, h, px: RGBA } */
  small() { return resize({ w: this.W, h: this.H, px: this.px }, this.w, this.h); }
}
export const FINE = S; // how many of the pixels that are painted make one of the picture, along each side
