// WebGL scene view. World space is Atera's (y up, z forward); three.js gets it with z mirrored.
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { meshOf, DEFAULT_SETTINGS, DEFAULT_LIGHT, realTime } from '../engine/bake.js';
import { normal } from '../engine/meshes.js';
import { mapper } from '../engine/texture.js';
import { strip } from './textures.js';
import { samples } from '../engine/components.js';
import { aspectOf } from '../engine/sprites.js';
import { pictureUrl } from './mapview.js';
import { skyOf } from '../engine/sky.js';
import { paintSky } from './sky.js';
import { prefs } from './prefs.js';
import { Cloud } from './emitter.js';
import { S, on, select, commit, emit, selected, chosenRoots, links } from './state.js';
import { placeOf, putCamera, filmFor, shotOf, startsWith } from './cameras.js';

const D = Math.PI / 180;
const LAMPS = 'for (int i = 0; i < 8; i++) { if (i >= nl) break; vec3 v = lp[i].xyz - q; float r = length(v); if (r < lp[i].w) { v /= r; float a = 1. - r * r / (lp[i].w * lp[i].w); a *= a; if (ld[i].w > -1.5) a *= pow(smoothstep(ld[i].w, ld[i].w + (1. - ld[i].w) * .4, -dot(v, ld[i].xyz)), 1.5); m += lc[i] * a * max(0., dot(normalize(n), v)); } }';
export class Viewport {
  constructor(host) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(devicePixelRatio);
    r.outputColorSpace = THREE.LinearSRGBColorSpace; THREE.ColorManagement.enabled = false;
    host.append(r.domElement, this.label = Object.assign(document.createElement('div'), { className: 'camview', hidden: true })); r.domElement.tabIndex = 0;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(60, 1, 0.05, 2000); this.cam.layers.enable(1); this.eye = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 2000); // what only the editor sees is in layer 1
    this.yaw = 25; this.pitch = -24; this.pos = new THREE.Vector3(-9, 10, 22);
    const g = this.grid = new THREE.GridHelper(200, 200, 0x5a5a5a, 0x3c3c3c); g.material.transparent = true; g.material.opacity = 0.28; g.position.y = 0.002; this.scene.add(g);
    this.uniforms = { sun: { value: new THREE.Vector3() }, amb: { value: 0.35 }, sunColor: { value: new THREE.Color(1, 1, 1) }, nd: { value: 0 }, nl: { value: 0 }, lp: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, ld: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, lc: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) } };
    this.baked = new Map(); this.maps = new Map();
    this.clouds = new Map(); this.items = new Map(); this.geo = new Map();
    this.camIcon = this.makeCamIcon(); this.scene.add(this.camIcon); this.camIcon.children[0].layers.set(1); this.grid.layers.set(1); this.guides = new THREE.Group(); this.scene.add(this.guides); this.point = null;
    const t = this.gizmo = new TransformControls(this.cam, r.domElement); t.setSize(0.85); this.scene.add(t.getHelper());
    t.addEventListener('dragging-changed', e => { this.dragging = e.value; if (!e.value) this.applyGizmo(true); });
    t.addEventListener('objectChange', () => this.applyGizmo(false));
    this.controls(); new ResizeObserver(() => this.resize()).observe(host);
    on('open level', () => { for (const id of [...this.baked.keys()]) this.dropBaked(id); const c = this.settings().camera; this.pos.set(c.x - 7, c.y + 6, -(c.z - 4)); this.yaw = 25; this.pitch = -24; this.geo.clear(); });
    on('scene', () => this.sync()); on('select', () => this.pick()); on('tool', () => this.tool());
    this.tool(); this.resize(); this.loop();
  }
  settings() { const s = S.scene?.settings || {}; return Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, { ...v, ...s[k] }])); }
  makeCamIcon() {
    const g = new THREE.Group(), m = new THREE.LineBasicMaterial({ color: 0x4fc3ff }); const w = 0.8, k = 0.6, d = -1.1;
    const p = [[0, 0, 0, w, k, d], [0, 0, 0, -w, k, d], [0, 0, 0, w, -k, d], [0, 0, 0, -w, -k, d], [w, k, d, -w, k, d], [-w, k, d, -w, -k, d], [-w, -k, d, w, -k, d], [w, -k, d, w, k, d]].flat();
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.add(new THREE.LineSegments(ge, m)); return g;
  }
  geometry(o) {
    if (o.mesh === 'sprite') return this.quad ||= new THREE.PlaneGeometry(1, 1);
    const size = [o.sx, o.sy, o.sz].map(v => v || 0.001), key = o.mesh + (o.texture ? '|' + size.join() : ''); if (this.geo.has(key)) return this.geo.get(key);
    let m; try { m = meshOf(S.scene, o.mesh); } catch { m = meshOf(S.scene, 'cube'); }
    const pos = [], nor = [], col = [], own = [], uv = [], put = o.texture && mapper(m.verts.map(v => v.map((c, k) => c * size[k]))); const c = new THREE.Color();
    for (const f of m.faces) { const n = normal(m.verts, f.v); if (f.color) c.set(f.color); else c.set(1, 1, 1);
      const at = put && (() => { const s = n.map((v, k) => v / size[k]), l = Math.hypot(...s); return put(f.v.map(i => m.verts[i].map((c, k) => c * size[k])), s.map(v => v / l)); })();
      for (let i = 1; i + 1 < f.v.length; i++) for (const k of [f.v[0], f.v[i + 1], f.v[i]]) { const v = m.verts[k]; pos.push(v[0], v[1], -v[2]); nor.push(n[0], n[1], -n[2]); col.push(c.r, c.g, c.b); own.push(f.color ? 1 : 0); if (at) uv.push(...at[f.v.indexOf(k)]); } }
    const g = new THREE.BufferGeometry();
    if (!pos.length) { this.geo.set(key, g); g.empty = true; return g; }
    for (const [n, a, s] of [['position', pos, 3], ['normal', nor, 3], ['tint', col, 3], ['own', own, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    if (put) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere(); // three keeps it reversed-winding safe because normals are explicit
    this.geo.set(key, g); return g;
  }
  /** The uniforms and the code for a texture, with all its frames in one picture. */
  texture(o) {
    if (!o.texture) return null; const s = strip(o.texture, o.color || '#c8c8c8', true); let t = this.maps.get(s.key);
    if (!t) { t = new THREE.CanvasTexture(s.canvas); t.flipY = false; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; this.maps.set(s.key, t); }
    return { map: { value: t }, strip: { value: new THREE.Vector4(1 / (s.size * (o.textureSize || 1)), s.frames, 0, s.fps) } };
  }
  /** The picture of a sprite, as it is: how light changes it is seen in the game. */
  spriteMaterial(o) {
    const url = pictureUrl(S.scene, o.picture); let t = this.maps.get(url);
    if (!t) { const c = document.createElement('canvas'); c.width = c.height = 1; t = new THREE.CanvasTexture(c); this.maps.set(url, t); if (url) { const i = new Image(); i.onload = () => { const k = 256 / Math.max(i.naturalWidth, i.naturalHeight), b = document.createElement('canvas'); b.width = Math.max(1, Math.round(i.naturalWidth * k)); b.height = Math.max(1, Math.round(i.naturalHeight * k)); b.getContext('2d').drawImage(i, 0, 0, b.width, b.height); t.dispose(); t.image = b; t.needsUpdate = true; }; i.src = url; } }
    return new THREE.ShaderMaterial({ uniforms: { map: { value: t }, color: { value: new THREE.Color() }, over: { value: 0 }, glow: { value: 0 } }, vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D map; varying vec2 at; void main(){ vec4 c = texture2D(map, at); if (c.a < .4) discard; gl_FragColor = vec4(c.rgb, 1.); }' });
  }
  static TEXEL = 'uniform sampler2D map; uniform vec4 strip; varying vec2 at; vec3 texel() { vec2 p = fract(at * strip.x); return texture2D(map, vec2(p.x, (strip.z + clamp(p.y, .002, .998)) / strip.y)).rgb; } ';
  material(tex) { // same shading formula as the baked color ramps, so the view matches the exported game
    return new THREE.ShaderMaterial({
      defines: tex ? { TEX: 1 } : {}, uniforms: { ...this.uniforms, ...tex, color: { value: new THREE.Color() }, over: { value: 0 }, glow: { value: 0 } },
      vertexShader: 'attribute vec3 tint; attribute float own; varying vec3 n, t; varying float w; varying vec3 q;\n#ifdef TEX\nvarying vec2 at;\n#endif\nvoid main(){\n#ifdef TEX\nat = uv;\n#endif\nq = (modelMatrix * vec4(position, 1.)).xyz; n = normalize(mat3(transpose(inverse(modelMatrix))) * normal); t = tint; w = own; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: (tex ? Viewport.TEXEL : '') + 'uniform vec3 sun, color, sunColor; uniform float amb, over, glow; uniform int nl; uniform vec4 lp[8], ld[8]; uniform vec3 lc[8]; varying vec3 n, t, q; varying float w; void main(){ vec3 m = vec3(0.); ' + LAMPS + ' vec3 c = ' + (tex ? 'texel()' : 'w > .5 && over < .5 ? t : color') + '; float d = dot(normalize(n), sun) * .5 + .5; float l = (1. - amb) * pow(d, 1.4); gl_FragColor = vec4(glow > .5 ? c : c * (amb + l * sunColor + m), 1.); }'
    });
  }
  sync() {
    if (!S.scene) return;
    const st = this.settings(), sun = st.sun;
    this.uniforms.sun.value.set(Math.sin(sun.yaw * D) * Math.cos(sun.pitch * D), Math.sin(sun.pitch * D), -Math.cos(sun.yaw * D) * Math.cos(sun.pitch * D));
    this.uniforms.amb.value = sun.ambient; this.uniforms.sunColor.value.set(sun.color);
    this.scene.background = this.skyTexture(skyOf(S.scene.settings, S.scene.assets));
    const real = realTime, lamps = S.scene.objects.filter(o => o.light && o.visible !== false).sort((a, b) => real(b) - real(a)).slice(0, 8); this.uniforms.nl.value = lamps.length; this.uniforms.nd.value = lamps.filter(real).length;
    lamps.forEach((o, i) => { const l = { ...DEFAULT_LIGHT, ...o.light }, c = new THREE.Color(l.color), e = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(o.rx * D, -o.ry * D, o.rz * D, 'YXZ')); this.uniforms.lp.value[i].set(o.x, o.y, -o.z, l.range); this.uniforms.ld.value[i].set(e.x, e.y, e.z, l.type === 'spot' ? Math.cos(l.angle * D / 2) : -2); this.uniforms.lc.value[i].set(c.r, c.g, c.b).multiplyScalar(l.intensity); });
    const seen = new Set();
    for (const o of S.scene.objects) {
      seen.add(o.id); let it = this.items.get(o.id);
      if (!it) { it = new THREE.Mesh(undefined, this.material()); it.userData.id = o.id; it.rotation.order = 'YXZ'; this.items.set(o.id, it); this.scene.add(it); }
      const g = this.geometry(o);
      if (it.geometry !== g || it.userData.emits !== !!o.particles || it.userData.empty !== !!g.empty || it.userData.zone !== this.boxKind(o)) { it.geometry = g; it.userData.emits = !!o.particles; it.userData.empty = !!g.empty; it.userData.zone = this.boxKind(o); it.getObjectByName('mark')?.removeFromParent(); if (g.empty) { it.add(o.camera ? this.camMark() : this.boxKind(o) ? this.zoneMark(this.boxKind(o)) : this.emptyMark(o.particles ? 0xff8a3a : 0xffd23f)); } this.outline(it); }
      this.put(it, o);
      const look = o.mesh === 'sprite' ? 'sprite ' + pictureUrl(S.scene, o.picture) : [o.texture && strip(o.texture, o.color || '#c8c8c8', true).key, o.textureSize].join(); if (it.userData.look !== look) { it.userData.look = look; it.material.dispose(); it.material = o.mesh === 'sprite' ? this.spriteMaterial(o) : this.material(this.texture(o)); }
      const u = it.material.uniforms; u.color.value.set(o.color || '#c8c8c8'); u.over.value = o.overrideColor ? 1 : 0; u.glow.value = o.glow ? 1 : 0;
      for (const l of it.children) l.layers.set(1); it.material.side = o.doubleSided ? THREE.DoubleSide : THREE.FrontSide; it.visible = !o.hiddenInEditor && (!this.only || this.only.has(o.id)); this.lampShape(it, o); this.useBaked(it, o);
    }
    for (const [id, it] of this.items) if (!seen.has(id)) { if (this.gizmo.object === it) this.gizmo.detach(); it.removeFromParent(); this.items.delete(id); this.dropBaked(id); }
    const c = st.camera; this.camIcon.visible = !startsWith(S.scene.objects); this.camIcon.position.set(c.x, c.y, -c.z); this.camIcon.rotation.set(c.pitch * D, -c.yaw * D, 0, 'YXZ');
    this.guide(); this.pick();
  }
  put(it, o) { if (this.dragging && this.gizmo.object === it) return; if (o.camera) { const v = placeOf(o, this); it.position.set(v.x, v.y, -v.z); it.rotation.set(v.pitch * D, -v.yaw * D, 0); it.scale.set(1, 1, 1); return; } const p = this.pose?.get(o.id) || o; it.position.set(p.x, p.y, -p.z); it.rotation.set(p.rx * D, -p.ry * D, p.rz * D); if (o.mesh === 'sprite') { const s = o.sy || 0.001; it.quaternion.copy(this.cam.quaternion); it.scale.set(s * aspectOf(S.scene.assets, o.picture), s, s); } else it.scale.set(o.sx || 0.001, o.sy || 0.001, o.sz || 0.001); }
  place() { for (const o of S.scene.objects) { const it = this.items.get(o.id); if (it) { this.put(it, o); this.useBaked(it, o); } } }
  /** Show only these objects (a set of ids), or all of them again. */
  solo(ids) { if (!ids && !this.only) return; this.only = ids; for (const m of this.baked.values()) if (m.userData.ghost) m.visible = !ids; if (S.scene) for (const o of S.scene.objects) { const it = this.items.get(o.id); if (it) { it.visible = !o.hiddenInEditor && (!ids || ids.has(o.id)); this.useBaked(it, o); } } }
  /** Show some objects in other places (id → place): the pose of an animation. */
  setPose(pose) { if (!pose && !this.pose) return; this.pose = pose; if (S.scene) this.place(); }
  /** Show static objects exactly as they were lit for the game, until they are edited. */
  setBaked(list) {
    if (!list) return; const live = new Set();
    for (const b of list) {
      const at = b.id.lastIndexOf('~e'), ghost = at > 0, o = S.scene.objects.find(x => x.id === (ghost ? b.id.slice(0, at) : b.id)); if (!o) continue; // ~e: placed by on export, it can be seen but not chosen
      live.add(b.id);
      const pos = [], col = [], alb = [], uv = []; for (const f of b.faces) for (let i = 1; i + 1 < f.v.length; i++) for (const k of [f.v[0], f.v[i + 1], f.v[i]]) { const v = b.verts[k]; pos.push(v[0], v[1], -v[2]); if (f.uv) { uv.push(...f.uv[f.v.indexOf(k)]); col.push(...f.light); alb.push(...(f.glow ? [0, 0, 0] : [1, 1, 1])); } else { col.push(f.rgb[0] / 255, f.rgb[1] / 255, f.rgb[2] / 255); alb.push(...f.alb.map(v => v / 255)); } }
      this.dropBaked(b.id); if (!pos.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('alb', new THREE.Float32BufferAttribute(alb, 3));
      const tex = uv.length ? this.texture(o) : null; if (tex) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const m = new THREE.Mesh(g, this.bakedMaterial(tex)); m.userData.key = this.shapeKey(o); m.userData.ghost = ghost; m.visible = !this.only; this.baked.set(b.id, m); this.scene.add(m);
    }
    for (const id of [...this.baked.keys()]) if (!live.has(id)) this.dropBaked(id);
    for (const o of S.scene.objects) { const it = this.items.get(o.id); if (it) this.useBaked(it, o); }
  }
  /** Baked colors, plus the lamps that move. */
  bakedMaterial(tex) {
    if (!tex && this.litMaterial) return this.litMaterial;
    const m = new THREE.ShaderMaterial({ defines: tex ? { TEX: 1 } : {}, uniforms: tex ? { ...this.uniforms, ...tex } : this.uniforms, vertexShader: 'attribute vec3 color, alb; varying vec3 c, a, q;\n#ifdef TEX\nvarying vec2 at;\n#endif\nvoid main(){\n#ifdef TEX\nat = uv;\n#endif\nc = color; a = alb; q = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: (tex ? Viewport.TEXEL : '') + 'uniform int nd; uniform vec4 lp[8], ld[8]; uniform vec3 lc[8]; varying vec3 c, a, q; void main(){ vec3 n = normalize(cross(dFdx(q), dFdy(q))), m = vec3(0.);' + LAMPS.replace('nl', 'nd').replace('normalize(n)', 'n') + ' gl_FragColor = vec4(' + (tex ? 'texel() * (c + a * m)' : 'c + a * m') + ', 1.); }' }); if (!tex) this.litMaterial = m; return m;
  }
  shapeKey(o) { return JSON.stringify([o.x, o.y, o.z, o.rx, o.ry, o.rz, o.sx, o.sy, o.sz, o.mesh, o.color, o.glow, o.doubleSided, o.overrideColor, realTime(o), o.texture && strip(o.texture, o.color || '#c8c8c8', true).key, o.textureSize]); }
  dropBaked(id) { const m = this.baked.get(id); if (m) { m.removeFromParent(); m.geometry.dispose(); this.baked.delete(id); } }
  useBaked(it, o) { const b = this.baked.get(o.id), ok = !!b && !this.pose?.has(o.id) && b.userData.key === this.shapeKey(o); if (b) b.visible = ok && it.visible; it.material.visible = !ok; }
  /** Range sphere or cone of a lamp, visible while it is selected. */
  lampShape(it, o) {
    const l = o.light && { ...DEFAULT_LIGHT, ...o.light }, key = l ? [l.type, l.range, l.angle, l.color, o.sx, o.sy, o.sz].join() : ''; if (it.userData.lamp === key) return; it.userData.lamp = key; it.getObjectByName('sel')?.removeFromParent(); const mk = it.getObjectByName('mark');
    if (!l) { if (!it.userData.empty) this.outline(it); return; }
    if (mk) mk.material.color.set(l.color);
    const p = [], arc = f => { for (let i = 0; i < 40; i++) p.push(...f(i / 40 * 2 * Math.PI), ...f((i + 1) / 40 * 2 * Math.PI)); }, R = l.range;
    if (l.type === 'spot') { const a = l.angle * D / 2, r = R * Math.sin(a), z = -R * Math.cos(a); arc(t => [r * Math.cos(t), r * Math.sin(t), z]); for (const t of [0, 1, 2, 3]) p.push(0, 0, 0, r * Math.cos(t * Math.PI / 2), r * Math.sin(t * Math.PI / 2), z); }
    else { arc(t => [R * Math.cos(t), R * Math.sin(t), 0]); arc(t => [R * Math.cos(t), 0, R * Math.sin(t)]); arc(t => [0, R * Math.cos(t), R * Math.sin(t)]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const e = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: l.color, transparent: true, opacity: 0.7 })); e.name = 'sel'; e.visible = o.id === S.sel; e.scale.set(1 / (o.sx || 1), 1 / (o.sy || 1), 1 / (o.sz || 1)); it.add(e);
  }
  emptyMark(color = 0xffd23f) { const g = new THREE.BufferGeometry(); const a = 0.35; g.setAttribute('position', new THREE.Float32BufferAttribute([-a, 0, 0, a, 0, 0, 0, -a, 0, 0, a, 0, 0, 0, -a, 0, 0, a], 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })); l.name = 'mark'; return l; }
  camMark() { const l = this.makeCamIcon().children[0]; l.removeFromParent(); l.material.color.set(0xffc24d); l.name = 'mark'; return l; }
  boxKind(o) { return o.camera ? 'camera' : o.zone ? 0x46d9ff : o.trigger && o.mesh === 'empty' ? 0x7dff6a : 0; }
  zoneMark(color) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color })); l.name = 'mark'; return l; }
  outline(it) { it.getObjectByName('sel')?.removeFromParent(); if (it.userData.empty) return; const e = new THREE.LineSegments(new THREE.EdgesGeometry(it.geometry, 10), new THREE.LineBasicMaterial({ color: 0xffa31a })); e.name = 'sel'; e.visible = false; it.add(e); }
  skyTexture(s) {
    const c = this.skyCanvas ||= Object.assign(document.createElement('canvas'), { width: 1024, height: 512 }), k = JSON.stringify([s.enabled, s.top, s.horizon, s.picture, s.turns, s.raise]); if (this.skyKey === k) return this.scene.background; this.skyKey = k;
    const t = new THREE.CanvasTexture(c), draw = () => { if (this.skyKey === k) { paintSky(c, s, draw); t.needsUpdate = true; } }; t.mapping = THREE.EquirectangularReflectionMapping; this.scene.background?.dispose?.(); draw(); return t;
  }
  /** Paths of the objects that move along one, with the points of the selected one, and the areas of the zones. */
  guide() {
    if (this.dragging && this.gizmo.object?.userData.guide) return; for (const g of [...this.guides.children]) { g.geometry?.dispose(); g.removeFromParent(); }
    for (const o of S.scene.objects) if (o.motion?.type === 'path' && !o.hiddenInEditor) {
      const on = o.id === S.sel, base = this.pathBase(o), s = samples(o.motion); if (s) { const g = new THREE.BufferGeometry().setFromPoints(s.x.map((x, i) => new THREE.Vector3(x, s.y[i], -s.z[i]).applyMatrix4(base))); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff7ad9, transparent: true, opacity: on ? 1 : 0.4 })); l.userData.line = o.id; this.guides.add(l); }
      if (on) o.motion.points.forEach((p, i) => { const m = new THREE.Mesh(this.ball ||= new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: this.point?.i === i ? 0xffffff : 0xff7ad9, depthTest: false })); m.renderOrder = 9; m.position.set(p[0], p[1], -p[2]).applyMatrix4(base); m.userData.guide = { id: o.id, i }; this.guides.add(m); });
    } else if (o.zone?.loading === 'area' && o.zone.box && !o.hiddenInEditor) { const b = o.zone.box, l = this.zoneMark(0xffb03a), v = k => b['s' + k] == null ? [0, 400] : [b[k] || 0, b['s' + k]], [x, y, z] = ['x', 'y', 'z'].map(v); l.position.set(x[0], y[0], -z[0]); l.scale.set(x[1], y[1], z[1]); l.material.transparent = true; l.material.opacity = o.id === S.sel ? 1 : 0.35; l.userData.guide = { id: o.id, area: true }; this.guides.add(l); }
    else if (o.camera?.view === 'scene' && !o.hiddenInEditor) {
      const on = o.id === S.sel, f = filmFor(o), P = v => new THREE.Vector3(v.x, v.y, -v.z); if (f) this.guides.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: Math.min(400, Math.ceil(f.seconds * 15)) + 1 }, (_, i) => P(f.at(i / 15)))), new THREE.LineBasicMaterial({ color: 0xffc24d, transparent: true, opacity: on ? 1 : 0.35 })));
      if (on) o.camera.shots.forEach((s, i) => { const m = new THREE.Mesh(this.ball ||= new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: i === shotOf(o, this) ? 0xffffff : 0xffc24d, depthTest: false })); m.renderOrder = 9; m.position.copy(P(s)); m.userData.guide = { id: o.id, i, shot: true }; this.guides.add(m); });
    }
    for (const g of this.guides.children) g.layers.set(1);
  }
  pathBase(o) { const up = S.scene.objects.find(q => q.id === o.parent), at = new THREE.Vector3(o.x, o.y, -o.z), turn = up ? new THREE.Quaternion().setFromEuler(new THREE.Euler(up.rx * D, -up.ry * D, up.rz * D, 'YXZ')) : new THREE.Quaternion(); return new THREE.Matrix4().compose(at, turn, new THREE.Vector3(1, 1, 1)); }
  handle() { const p = this.point; return p && !p.shot && p.id === S.sel ? this.guides.children.find(g => g.userData.guide && (p.area ? g.userData.guide.area && g.userData.guide.id === p.id : g.userData.guide.i === p.i)) : null; }
  editArea(id) { this.point = { id, area: true }; this.pick(); }
  pick() { if (this.point && this.point.id !== S.sel) this.point = null; if (this.drawnFor !== S.sel) { this.drawnFor = S.sel; if (S.scene) this.guide(); } for (const [id, it] of this.items) { const l = it.getObjectByName('sel'); if (l) { const on = id === S.sel || S.more.includes(id); l.visible = on; } } const it = this.handle() || this.items.get(S.sel); if (it) this.gizmo.attach(it); else this.gizmo.detach(); }
  tool() { const g = this.gizmo; g.enabled = S.tool !== 'select'; g.getHelper().visible = S.tool !== 'select'; if (S.tool !== 'select') g.setMode(S.tool); g.setSpace(S.tool === 'translate' ? 'world' : 'local'); g.setTranslationSnap(S.snap ? prefs.snapMove : null); g.setRotationSnap(S.snap ? prefs.snapTurn * D : null); g.setScaleSnap(S.snap ? prefs.snapSize : null); }
  applyGizmo(done) {
    const guide = this.gizmo.object?.userData.guide; if (guide) { const g = this.gizmo.object, o = S.scene.objects.find(x => x.id === guide.id), r = v => +v.toFixed(3); if (!o) return; if (guide.area) { const b = o.zone.box, v = { x: g.position.x, y: g.position.y, z: -g.position.z }; for (const k of ['x', 'y', 'z']) if (b['s' + k] != null) { b[k] = r(v[k]); b['s' + k] = r(Math.max(0.5, Math.abs(g.scale[k]))); } } else { const v = g.position.clone().applyMatrix4(this.pathBase(o).invert()); o.motion.points[guide.i] = [r(v.x), r(v.y), r(-v.z)]; const l = this.guides.children.find(q => q.userData.line === o.id), s = samples(o.motion); if (l && s) { l.geometry.dispose(); const base = this.pathBase(o); l.geometry = new THREE.BufferGeometry().setFromPoints(s.x.map((x, i) => new THREE.Vector3(x, s.y[i], -s.z[i]).applyMatrix4(base))); } } if (done) { this.dragging = false; commit(); emit('details'); } return; }
    const it = this.gizmo.object, o = it && S.scene.objects.find(x => x.id === it.userData.id); if (!o) return; const r = v => +v.toFixed(4), e = new THREE.Euler().setFromQuaternion(it.quaternion, 'YXZ'), was = { ...o };
    if (o.camera) { if (S.tool !== 'scale') { const v = placeOf(o, this), turn = S.tool === 'rotate'; putCamera(o, { x: it.position.x, y: it.position.y, z: -it.position.z, yaw: turn ? -e.y / D : v.yaw, pitch: turn ? e.x / D : v.pitch }, this); } this.guideSoon(done); emit('transform'); if (done) { this.dragging = false; this.place(); commit(); emit('details'); } return; }
    if (this.pose?.has(o.id)) { if (S.tool !== 'scale') { this.onPose?.(o.id, { x: r(it.position.x), y: r(it.position.y), z: r(-it.position.z), rx: r(e.x / D), ry: r(-e.y / D), rz: r(e.z / D) }); if (done) commit(); return; } }
    if (S.tool === 'translate') { o.x = r(it.position.x); o.y = r(it.position.y); o.z = r(-it.position.z); }
    const flat = o.mesh === 'sprite'; if (flat && S.tool === 'rotate') { this.dragging = false; return this.put(it, o); }
    if (flat && S.tool === 'scale') { const s = o.sy || 0.001, k = [it.scale.x / (s * aspectOf(S.scene.assets, o.picture)), it.scale.y / s, it.scale.z / s].sort((a, b) => Math.abs(b - 1) - Math.abs(a - 1))[0]; for (const q of ['sx', 'sy', 'sz']) o[q] = r(Math.max(0.05, Math.abs(o[q] * k))); }
    if (S.tool === 'rotate') { o.rx = r(e.x / D); o.ry = r(-e.y / D); o.rz = r(e.z / D); }
    if (S.tool === 'scale' && !flat) { o.sx = r(it.scale.x); o.sy = r(it.scale.y); o.sz = r(it.scale.z); }
    // the others that are selected do the same
    const turn = S.tool === 'rotate' && it.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(was.rx * D, -was.ry * D, was.rz * D, 'YXZ')).invert());
    for (const q of chosenRoots()) if (q !== o) {
      if (S.tool === 'translate') for (const k of ['x', 'y', 'z']) q[k] = r(q[k] + o[k] - was[k]);
      if (S.tool === 'scale') for (const k of ['sx', 'sy', 'sz']) q[k] = r(q[k] * (was[k] ? o[k] / was[k] : 1));
      if (turn) { const v = new THREE.Vector3(q.x - o.x, q.y - o.y, o.z - q.z).applyQuaternion(turn), a = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(q.rx * D, -q.ry * D, q.rz * D, 'YXZ')).premultiply(turn), 'YXZ'); q.x = r(o.x + v.x); q.y = r(o.y + v.y); q.z = r(o.z - v.z); q.rx = r(a.x / D); q.ry = r(-a.y / D); q.rz = r(a.z / D); }
    }
    links.follow(S.scene); this.place(); emit('transform'); if (done) commit();
  }
  focus() { const it = this.items.get(S.sel); if (!it) return; const box = new THREE.Box3().setFromObject(it); for (const o of S.scene.objects) if (S.more.includes(o.id) || o.parent === S.sel) box.expandByObject(this.items.get(o.id)); const s = box.getBoundingSphere(new THREE.Sphere()); const f = new THREE.Vector3(); this.cam.getWorldDirection(f); this.pos.copy(s.center).addScaledVector(f, -Math.max(2, s.radius * 2.6)); }
  /** A point in front of the camera, on the floor if possible: where new objects go. */
  dropPoint() { const f = new THREE.Vector3(); this.cam.getWorldDirection(f); const t = f.y < -0.05 ? Math.min(25, this.pos.y / -f.y) : 8; const p = this.pos.clone().addScaledVector(f, Math.max(3, t)); const q = v => Math.round(v * 2) / 2; return [q(p.x), Math.max(0, q(p.y)), q(-p.z)]; }
  controls() {
    const el = this.renderer.domElement, keys = this.keys = new Set(); let mode = null, down = null;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      el.focus(); down = [e.clientX, e.clientY]; if (this.gizmo.axis && e.button === 0) { down = null; return; }
      mode = e.button === 2 ? 'fly' : e.button === 1 ? 'pan' : e.altKey ? 'orbit' : 'click'; this.mode = mode; el.setPointerCapture(e.pointerId); if (e.button === 1) e.preventDefault();
    });
    el.addEventListener('pointermove', e => {
      if (!mode || mode === 'click') return; const dx = e.movementX, dy = e.movementY;
      if (mode === 'pan') { const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion); this.pos.addScaledVector(r, -dx * 0.02).addScaledVector(u, dy * 0.02); return; }
      const it = this.items.get(S.sel); const c = mode === 'orbit' ? (it ? it.position.clone() : new THREE.Vector3()) : null; const dist = c && this.pos.distanceTo(c);
      this.yaw += dx * 0.2 * prefs.look; this.pitch = Math.max(-89, Math.min(89, this.pitch - dy * 0.2 * prefs.look * (prefs.invert ? -1 : 1))); this.orient();
      if (c) { const f = new THREE.Vector3(); this.cam.getWorldDirection(f); this.pos.copy(c).addScaledVector(f, -dist); }
    });
    el.addEventListener('pointerup', e => {
      if (mode === 'click' && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4) this.click(e); mode = this.mode = null;
    });
    el.addEventListener('wheel', e => { e.preventDefault(); const f = new THREE.Vector3(); this.cam.getWorldDirection(f); this.pos.addScaledVector(f, -Math.sign(e.deltaY) * 1.2 * prefs.wheel); }, { passive: false });
    el.addEventListener('keydown', e => { keys.add(e.code); }); addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  }
  /** What is under the mouse: { id, point } with the point in Atera space. */
  hit(e) {
    const r = this.renderer.domElement.getBoundingClientRect(); const ray = new THREE.Raycaster(); ray.layers.enable(1); ray.params.Line.threshold = 0.15;
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam);
    const x = ray.intersectObjects([...this.items.values()].filter(i => i.visible), true).find(x => x.object.name !== 'sel');
    const q = v => S.snap ? +(Math.round(v / prefs.snapMove) * prefs.snapMove).toFixed(4) : +v.toFixed(3);
    if (x) return { id: x.object.userData.id || x.object.parent.userData.id, point: [q(x.point.x), q(x.point.y), q(-x.point.z)] };
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return p && p.distanceTo(this.pos) < 200 ? { id: null, point: [q(p.x), 0, q(-p.z)] } : null;
  }
  /** Shows where something that is dragged would go: around an object, or a cross on the ground. */
  aim(hit, id) {
    const it = hit && id ? this.items.get(id) : null, key = !hit ? null : it ? id : hit.point.join(); if (key === this.aimed?.key) return; this.aimed?.what.removeFromParent(); this.aimed?.what.geometry.dispose(); this.aimed = null; if (!hit) return; let what;
    if (it) what = new THREE.BoxHelper(it, 0x4aa3ff); else { const [x, y, z] = hit.point, s = 0.5; what = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([[-s, 0, 0], [s, 0, 0], [0, 0, -s], [0, 0, s], [0, 0, 0], [0, 1.2, 0]].map(p => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0x4aa3ff })); what.position.set(x, y + 0.02, -z); }
    what.material.depthTest = false; what.renderOrder = 10; this.scene.add(what); this.aimed = { key, what };
  }
  ballAt(e) { const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.layers.enable(1); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam); return ray.intersectObjects(this.guides.children.filter(g => g.isMesh))[0]?.object.userData.guide || null; }
  /** The first click takes the whole thing, another one the part under the mouse. */
  click(e) {
    const ball = this.ballAt(e); if (ball) { this.point = ball; this.guide(); if (ball.shot) { this.place(); emit('details'); } return this.pick(); } if (this.point) { this.point = null; this.guide(); this.pick(); }
    let id = this.hit(e)?.id || null; const more = e.ctrlKey || e.metaKey || e.shiftKey; if (!id) { if (!more) select(null); return; }
    if (!this.pose) { const by = new Map(S.scene.objects.map(o => [o.id, o])), up = []; for (let o = by.get(id); o && !up.includes(o.id); o = by.get(o.parent)) up.push(o.id); if (!up.includes(S.sel)) { const s = by.get(S.sel)?.parent; if (!s || !up.includes(s)) id = up.at(-1); } }
    select(id, more ? 'toggle' : undefined);
  }
  guideSoon(done) { if (!done) { const f = this.dragging; this.dragging = false; this.guide(); this.dragging = f; } }
  playFilm(o) { const f = o && filmFor(o); this.playing = f ? { id: o.id, f, t0: performance.now() } : null; }
  /** What the selected camera sees, in a corner. */
  preview() {
    let p = this.playing; const o = S.scene?.objects.find(q => q.id === S.sel), stop = () => { p = this.playing = null; emit('details'); }; if (p && p.id !== o?.id) stop(); const on = !!o?.camera; if (this.label.hidden === on) this.label.hidden = !on; if (!on) return;
    if (p && (performance.now() - p.t0) / 1000 > p.f.seconds + 0.4) stop(); const v = p ? p.f.at((performance.now() - p.t0) / 1000) : placeOf(o, this), W = this.host.clientWidth, w = Math.round(Math.min(320, W * 0.4)), k = Math.round(w * 0.75), r = this.renderer, e = this.eye, helper = this.gizmo.getHelper(), shown = helper.visible;
    e.fov = 2 * Math.atan(Math.tan(v.fov * D / 2) * 0.75) / D; e.updateProjectionMatrix(); e.position.set(v.x, v.y, -v.z); e.rotation.set(v.pitch * D, -v.yaw * D, 0, 'YXZ'); for (const it of this.items.values()) if (it.geometry === this.quad) it.quaternion.copy(e.quaternion);
    helper.visible = false; r.setScissorTest(true); { const y = this.host.clientHeight - k - 12; r.setViewport(W - w - 12, y, w, k); r.setScissor(W - w - 12, y, w, k); } r.render(this.scene, e); r.setScissorTest(false); r.setViewport(0, 0, W, this.host.clientHeight); helper.visible = shown;
    this.label.style.width = w + 'px'; this.label.style.height = k + 'px'; const text = p ? `${o.name}: ${Math.min(p.f.seconds, (performance.now() - p.t0) / 1000).toFixed(1)} s` : o.name + (o.camera.view === 'scene' ? `, shot ${shotOf(o, this) + 1}` : ''); if (this.label.textContent !== text) this.label.textContent = text;
  }
  orient() { this.cam.rotation.set(this.pitch * D, -this.yaw * D, 0, 'YXZ'); }
  resize() { const w = this.host.clientWidth, k = this.host.clientHeight; if (!w || !k) return; this.renderer.setSize(w, k, false); this.cam.aspect = w / k; this.cam.updateProjectionMatrix(); }
  loop() {
    let t0 = performance.now();
    const step = t => { requestAnimationFrame(step); const dt = Math.min(0.1, (t - t0) / 1000); t0 = t; if (this.paused || !this.host.offsetParent) return;
      if (this.mode === 'fly') { const k = this.keys, v = new THREE.Vector3((k.has('KeyD') - k.has('KeyA')), (k.has('KeyE') - k.has('KeyQ')), (k.has('KeyS') - k.has('KeyW'))); v.applyQuaternion(this.cam.quaternion); this.pos.addScaledVector(v, dt * prefs.flySpeed * (k.has('ShiftLeft') ? 2.7 : 1)); }
      this.emitters(t / 1000); this.orient(); for (const it of this.items.values()) if (it.geometry === this.quad) it.quaternion.copy(this.cam.quaternion); for (const m of [...this.items.values(), ...this.baked.values()]) { const s = m.material.uniforms?.strip?.value; if (s && s.y > 1) s.z = Math.floor(t / 1000 * s.w) % s.y; } this.cam.position.copy(this.pos); this.renderer.render(this.scene, this.cam); this.preview(); };
    requestAnimationFrame(step);
  }
  /** Every emitter with its particles, always moving. */
  emitters(t) {
    const live = new Set(); if (S.scene) for (const o of S.scene.objects) { const it = o.particles && this.items.get(o.id); if (!it) continue; live.add(o.id); let c = this.clouds.get(o.id); if (!c) this.clouds.set(o.id, c = new Cloud(this.scene)); c.update(o, it, t, this.renderer.domElement.height); }
    for (const [id, c] of this.clouds) if (!live.has(id)) { c.remove(); this.clouds.delete(id); }
  }
  view() { return { x: +this.pos.x.toFixed(2), y: +this.pos.y.toFixed(2), z: +(-this.pos.z).toFixed(2), yaw: +this.yaw.toFixed(1), pitch: +this.pitch.toFixed(1) }; }
  refreshMesh(name) { for (const k of [...this.geo.keys()]) if (k === name || k.startsWith(name + '|')) this.geo.delete(k); this.sync(); }
}
