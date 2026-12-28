// Particle emitters in the editor: their section in the Details, the preview in the 3D view and the small one in the panels. Same numbers as in the game.
import * as THREE from 'three';
import { h, menu } from './dom.js';
import { S, commit, emit } from './state.js';
import { choose, check, number, pickColor, sec, note, button } from './fields.js';
import { pictureUrl } from './mapview.js';
import { plan, preset, shapeSvg, PARTICLES, PARTICLE_SHAPES, NEW_PARTICLES } from '../engine/particles.js';
import { PICTURES } from '../sector/textures.js';

const imgs = new Map(), look = (p, white = true) => p.shape === 'picture' ? pictureUrl(S.scene, p.picture) : p.shape === 'dot' || p.shape === 'streak' ? 'data:image/svg+xml,' + encodeURIComponent('<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="32" fill="#fff"/></svg>') : 'data:image/svg+xml,' + encodeURIComponent(shapeSvg(p.shape, white));
const image = url => { if (!url) return null; let i = imgs.get(url); if (!i) { i = new Image(); i.src = url; imgs.set(url, i); } return i.complete && i.naturalWidth ? i : null; };
/** The particles in the air after t seconds: f(place in the lists, place in the colors, place of the end of the streak). */
export function each(q, t, f) {
  const now = t * 30, one = (row, age) => { const i = (row % q.M) * q.W + Math.floor(age); f(i, q.ramp[Math.min(q.B, Math.floor(age * q.B / q.L))], i + q.G); };
  if (q.burst) { const every = Math.max(q.L + 12, (+q.p.every || 0) * 30), n = Math.floor(now / every), age = now - n * every; if (age < q.L) for (let k = 0; k < q.N; k++) one(k + n * 7, age); return; }
  const d = q.L / q.N; for (let k = Math.floor((now - q.L) / d) + 1; k <= now / d; k++) one((k % q.M + q.M) % q.M, now - k * d);
}

// ---------------------------------------------------------------- small preview, seen from the side
export function paint(canvas, p, t) {
  const g = canvas.getContext('2d'), { width: W, height: H } = canvas, q = plan(p), k = Math.min(W / 2 / Math.max(0.6, q.across + Math.max(+p.size, +p.sizeEnd) / 2), H / Math.max(1, q.hi - q.lo)) * 0.92, y0 = H / 2 + (q.hi + q.lo) / 2 * k; g.clearRect(0, 0, W, H);
  each(q, t, (i, b, e) => {
    const x = W / 2 + q.X[i] * k, y = y0 - q.Y[i] * k, r = Math.max(0.5, b.size * k / 2), c = `rgb(${b.color.map(Math.round).join()})`; g.globalAlpha = b.alpha;
    if (p.shape === 'streak') { g.strokeStyle = c; g.lineWidth = Math.max(1, r * 2); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(W / 2 + q.X[e] * k, y0 - q.Y[e] * k); g.stroke(); return; }
    const m = q.stamp && image(look(p, '#' + b.color.map(v => Math.round(v / 16) * 16).map(v => Math.min(255, v).toString(16).padStart(2, '0')).join(''))); if (m) { const w = r * 2 * (p.shape === 'picture' ? m.naturalWidth / m.naturalHeight : 1); g.drawImage(m, x - w / 2, y - r, w, r * 2); } else if (!q.stamp) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }); g.globalAlpha = 1;
}
function moving(p) { const c = h('canvas.emitview', { width: 560, height: 260, 'aria-label': 'Preview of the particles' }), step = t => { if (!c.isConnected) return; paint(c, p(), t / 1000); requestAnimationFrame(step); }; requestAnimationFrame(() => requestAnimationFrame(step)); return c; }
export function particleCard(k) { const c = h('canvas', { width: 128, height: 96 }), p = preset(k); const go = () => paint(c, p, p.mode === 'burst' ? 0.25 : 4); go(); setTimeout(go, 300); setTimeout(go, 1200); return c; }

// ---------------------------------------------------------------- in the 3D view
export class Cloud {
  constructor(scene) {
    this.scene = scene; this.map = new THREE.Texture();
    const uniforms = { map: { value: this.map }, wide: { value: 1 }, high: { value: 500 }, tint: { value: 1 } };
    this.dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: 'attribute vec4 rgba; attribute float size; uniform float high; varying vec4 c; void main(){ c = rgba; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = size * high * projectionMatrix[1][1] / -p.z; }', fragmentShader: 'uniform sampler2D map; uniform float tint, wide; varying vec4 c; void main(){ vec2 at = (gl_PointCoord - .5) / vec2(min(1., wide), min(1., 1. / wide)) + .5; if (at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1.) discard; vec4 m = texture2D(map, vec2(at.x, 1. - at.y)); gl_FragColor = vec4(mix(m.rgb, c.rgb, tint), m.a * c.a); }' }));
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 rgba; varying vec4 c; void main(){ c = rgba; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec4 c; void main(){ gl_FragColor = c; }' }));
    for (const m of [this.dots, this.lines]) { m.frustumCulled = false; m.raycast = () => {}; scene.add(m); }
  }
  update(o, it, t, high) {
    const p = o.particles, q = plan(p, [o.rx || 0, o.rz || 0]), pos = [], col = [], size = [], s = it.scale.y, a = (o.ry || 0) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), line = p.shape === 'streak'; let wide = 1;
    this.dots.visible = !line && it.visible; this.lines.visible = line && it.visible; if (!it.visible) return;
    if (!line) { const url = look(p, '#ffffff'), m = image(url); if (this.url !== url && m) { this.url = url; const b = document.createElement('canvas'), k = 128 / Math.max(m.naturalWidth, m.naturalHeight); b.width = Math.max(1, m.naturalWidth * k); b.height = Math.max(1, m.naturalHeight * k); b.getContext('2d').drawImage(m, 0, 0, b.width, b.height); this.map.dispose(); this.map = new THREE.CanvasTexture(b); this.dots.material.uniforms.map.value = this.map; } if (m) wide = m.naturalWidth / m.naturalHeight; if (this.url !== url) this.dots.visible = false; }
    const put = i => pos.push(it.position.x + (q.X[i] * c + q.Z[i] * n) * s, it.position.y + q.Y[i] * s, it.position.z - (q.Z[i] * c - q.X[i] * n) * s);
    each(q, t, (i, b, e) => { put(i); const v = [...b.color.map(v => v / 255), b.alpha]; col.push(...v); size.push(b.size * s * Math.max(1, wide)); if (line) { put(e); col.push(...v); } });
    const g = (line ? this.lines : this.dots).geometry, room = Math.max(1, q.N + 2) * (line ? 2 : 1), set = (k, l, w) => { let at = g.getAttribute(k); if (!at || at.count < room) { g.dispose(); g.setAttribute(k, at = new THREE.BufferAttribute(new Float32Array(room * w), w)); } at.array.set(l.slice(0, at.array.length)); at.needsUpdate = true; };
    set('position', pos, 3); set('rgba', col, 4); if (!line) { set('size', size, 1); Object.assign(this.dots.material.uniforms, {}).high.value = high / 2; this.dots.material.uniforms.wide.value = wide; this.dots.material.uniforms.tint.value = p.shape === 'picture' ? 0 : 1; } g.setDrawRange(0, Math.min(room, pos.length / 3));
  }
  remove() { for (const m of [this.dots, this.lines]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.map.dispose(); }
}

// ---------------------------------------------------------------- the section in the Details
export function particleSection(o, all, put) {
  const p = Object.assign(o.particles, { ...NEW_PARTICLES, ...o.particles }), list = all.filter(q => q.particles), set = (k, v, again) => { for (const q of list) q.particles[k] = v; commit(o.id + 'particles' + k); if (again) emit('details'); }, n = (label, k, opt) => number(label, p[k], v => set(k, v), opt), burst = p.mode === 'burst';
  const pics = [['', 'Choose…'], ...Object.entries(PICTURES).map(([k, q]) => [k, q.label]), ...Object.keys(S.scene.assets.images).map(k => [k, k])], own = p.shape === 'picture', code = /^[A-Za-z_]\w*$/.test(o.name) ? '$' + o.name : `$"${o.name}"`, q = plan(p);
  return [sec('Particles', S.scene.type === 'sector' ? moving(() => o.particles) : null,
      note(button('Start from…', e => menu(e.clientX, e.clientY, Object.entries(PARTICLES).map(([k, v]) => ({ label: v.label, icon: 'particles', run: () => { for (const x of list) x.particles = preset(k); commit(); emit('details'); } }))), 'particles')),
      choose('Shape', p.shape, PARTICLE_SHAPES, v => set('shape', v, true)), own ? choose('Picture', p.picture, pics, v => set('picture', v)) : null, p.shape === 'streak' ? n('Streak length', 'streak', { step: 1, min: 1, max: 10 }) : null,
      ...(own ? [] : [pickColor('Color', p.color, v => set('color', v)), pickColor('Color at the end', p.colorEnd, v => set('colorEnd', v))]),
      n('Opacity %', 'opacity', { step: 5, min: 0, max: 100 }), n('Opacity at the end %', 'opacityEnd', { step: 5, min: 0, max: 100 }), n('Size', 'size', { step: 0.05, min: 0.01 }), n('Size at the end', 'sizeEnd', { step: 0.05, min: 0 }), check('Visible', o.visible !== false, v => put('visible', v))),
    sec('Emission', choose('Emits', p.mode, [['steady', 'All the time'], ['burst', 'All at once']], v => set('mode', v, true)), burst ? n('How many', 'count', { step: 5, min: 1, max: 300 }) : n('Per second', 'rate', { step: 5, min: 0.2, max: 600 }), n('Lifetime', 'life', { step: 0.1, min: 0.1, max: 10 }),
      check('Starts by itself', p.start, v => set('start', v)), burst ? n('Again every', 'every', { step: 0.5, min: 0 }) : check('Already going at the start', p.warm, v => set('warm', v)), burst ? check('Goes away when finished', p.vanish, v => set('vanish', v)) : null, check('Stay behind when it moves', p.trail, v => set('trail', v)),
      note(`${q.N} particles in the air${q.N >= 300 ? ': the most there can be' : ''}. ${own || q.stamp ? 'Dots and streaks cost less than pictures.' : ''} In a script: ${code}.emitting = false, ${code}.emit()`)),
    sec('Motion', choose('From', p.from, [['point', 'A point'], ['disc', 'A disc'], ['ring', 'A ring'], ['box', 'A flat square'], ['ball', 'A ball']], v => set('from', v, true)), p.from === 'point' ? null : n('Radius', 'area', { step: 0.1, min: 0 }), n('Speed', 'speed', { step: 0.5 }), n('Speed variation %', 'vary', { step: 5, min: 0, max: 100 }), n('Spread (degrees)', 'spread', { step: 5, min: 0, max: 180 }),
      n('Gravity', 'gravity', { step: 0.5 }), n('Air drag', 'drag', { step: 0.25, min: 0 }), n('Wander', 'wander', { step: 0.1, min: 0 }), n('Swirl (degrees a second)', 'swirl', { step: 15 }), note('They go up from the emitter: turn it to aim them. A negative speed goes down, negative gravity pulls up.'))];
}
