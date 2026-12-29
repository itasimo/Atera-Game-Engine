// Cameras as objects of the scene: from the eyes of somebody, behind them, over a shoulder, from above, still, or along a cutscene.
//
// At export each one becomes a script of its object, like the other things of components.js. It moves the object to where the camera has
// to be, after all the other scripts of the frame, and only while it is the one in use. The engine then looks from there (cameraFrom),
// and glides from the camera before if asked to.

const N = v => String(Math.round((+v || 0) * 1e4) / 1e4), D = Math.PI / 180, RATE = 15; // places of a cutscene for each second
const wrong = (o, m) => { throw Object.assign(new Error(`${o.name}: ${m}`), { unit: o.name }); };
export const NEW_CAMERA = { view: 'third', target: '', start: true };
/** name → [label, only for Polygon 3D, first values]. rx and ry are the angles of the object. turn: the camera turns with who it follows. */
export const VIEWS = {
  first: ['First person', false, { distance: 0, height: 0.6, side: 0, turn: true, smooth: 0, walls: false }, { rx: 0, ry: 0 }],
  third: ['Third person', false, { distance: 7, height: 1.2, side: 0, turn: true, smooth: 8, walls: true }, { rx: -14, ry: 0 }],
  shoulder: ['Over the shoulder', false, { distance: 3, height: 0.8, side: 0.8, turn: true, smooth: 14, walls: true }, { rx: -6, ry: 0 }],
  side: ['From the side', true, { distance: 14, height: 1.5, side: 0, turn: false, smooth: 5, walls: false }, { rx: -6, ry: 0 }],
  top: ['From above', true, { distance: 18, height: 0, side: 0, turn: false, smooth: 5, walls: false }, { rx: -70, ry: 0 }],
  fixed: ['Stays where it is', false, {}, {}],
  scene: ['Cutscene', false, { shots: [], pause: true, bars: true, smooth: true, skip: 'space', blend: 1, back: 1 }, {}]
};
export const follows = c => !!c && c.view !== 'fixed' && c.view !== 'scene';
/** The camera with everything that was not chosen. In Sector 3D the place of an object is at its feet. */
export function full(c, sector) { const v = VIEWS[c.view] ? c.view : 'third', p = VIEWS[v][2]; return { ...NEW_CAMERA, ...p, ...(sector && p.height !== undefined && { height: Math.round((p.height + 0.9) * 100) / 100 }), ...c, view: v }; }
export function newCamera(view, sector) { return { camera: { ...full({ view }, sector), start: view !== 'scene' }, ...VIEWS[view][3], ...(sector && view === 'third' && { rx: -5 }) }; }
const wrap = a => a - 360 * Math.round(a / 360);

/** Where it is at the beginning: { x, y, z, yaw, pitch, fov }. For the editor. */
export function poseOf(o, objects, sector, fov) {
  const c = full(o.camera, sector), t = objects.find(q => q.id === c.target), at = { x: o.x || 0, y: o.y || 0, z: o.z || 0, yaw: o.ry || 0, pitch: o.rx || 0, fov: c.fov || fov };
  if (follows(c)) { if (!t) return at; const yaw = (o.ry || 0) + (c.turn && !c.control ? t.ry || 0 : 0), [dx, dy, dz] = offset(c, yaw, at.pitch); return { ...at, x: (t.x || 0) + dx, y: (t.y || 0) + c.height + dy, z: (t.z || 0) + dz, yaw }; }
  if (c.view === 'scene' && c.shots[0]) { const s = c.shots[0]; Object.assign(at, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, fov: s.fov || at.fov }); }
  return aim(at, c, t);
}
const offset = (c, yaw, pitch) => { const [s, k, sp, cp] = [Math.sin(yaw * D), Math.cos(yaw * D), Math.sin(pitch * D), Math.cos(pitch * D)]; return [k * c.side - s * cp * c.distance, -sp * c.distance, -s * c.side - k * cp * c.distance]; };
export function aim(p, c, t) { if (!t) return p; const [x, y, z] = [t.x - p.x, t.y + (c.aim || 0) - p.y, t.z - p.z]; return { ...p, yaw: Math.atan2(x, z) / D, pitch: Math.atan2(y, Math.hypot(x, z)) / D }; }
/** The numbers of a camera that follows t, for it to look from view { x, y, z, yaw, pitch }. */
export function fromView(c, t, v) {
  const ry = wrap(v.yaw - (c.turn && !c.control ? t.ry || 0 : 0)), [x, y, z] = [v.x - t.x, v.y - t.y, v.z - t.z], s = Math.sin(v.yaw * D), k = Math.cos(v.yaw * D), cp = Math.cos(v.pitch * D), R = q => Math.round(q * 100) / 100, ahead = x * s + z * k;
  const distance = cp > 0.2 ? Math.max(0, -ahead / cp) : Math.max(0, -y / Math.sin(v.pitch * D)); return { camera: { distance: R(distance), side: R(x * k - z * s), height: R(y + Math.sin(v.pitch * D) * distance) }, rx: R(v.pitch), ry: R(ry) };
}

// ---------------------------------------------------------------- cutscenes
const PARTS = ['x', 'y', 'z', 'yaw', 'pitch', 'fov'];
/** A shot: { x, y, z, yaw, pitch, fov, seconds: to get there, wait: how long it stays, cut: it jumps there }. → { rows: a place for each moment, cuts, seconds } */
export function filmOf(c, fov) {
  const list = c.shots.map(s => ({ seconds: 2, wait: 0, ...s, fov: +s.fov || fov })), rows = [], cuts = []; if (!list.length) return { rows, cuts, seconds: 0 };
  for (let i = 1; i < list.length; i++) list[i].yaw = list[i - 1].yaw + wrap(list[i].yaw - list[i - 1].yaw);
  const n = s => Math.max(1, Math.round(Math.max(0, +s || 0) * RATE)), time = i => n(list[i].seconds) / RATE, begins = i => i === 0 || list[i].cut, still = i => list[i].wait > 0 || begins(i) || i === list.length - 1 || list[i + 1].cut;
  // how fast it goes through each one: it stops where it waits, at the ends and before a cut
  const speed = (i, k) => still(i) ? 0 : (list[i + 1][k] - list[i - 1][k]) / (time(i) + time(i + 1));
  list.forEach((s, i) => {
    if (begins(i)) { if (i) cuts.push(rows.length - 1); rows.push(PARTS.map(k => s[k])); }
    else { const a = list[i - 1], T = time(i), m = n(s.seconds); for (let j = 1; j <= m; j++) { const t = j / m; rows.push(PARTS.map(k => c.smooth === false ? a[k] + (s[k] - a[k]) * t : a[k] * (1 + 2 * t) * (1 - t) ** 2 + speed(i - 1, k) * T * t * (1 - t) ** 2 + s[k] * t * t * (3 - 2 * t) + speed(i, k) * T * t * t * (t - 1))); } }
    for (let j = 0, m = Math.round(Math.max(0, +s.wait || 0) * RATE); j < m; j++) rows.push(PARTS.map(k => s[k]));
  });
  return { rows, cuts, seconds: rows.length / RATE };
}
/** Where a cutscene is after so many seconds. */
export function filmAt(film, seconds) { const { rows, cuts } = film, t = Math.min(rows.length - 1, seconds * RATE), k = Math.floor(t), f = cuts.includes(k) ? 0 : t - k, a = rows[k], b = rows[k + 1] || a; return Object.fromEntries(PARTS.map((p, i) => [p, a[i] + (b[i] - a[i]) * f])); }

// ---------------------------------------------------------------- the script
/** @param then the instructions for when a cutscene ends  @param first is it the camera of the start of the level? */
export function cameraCode(o, scene, nameOf, then, first, loose) {
  const sector = scene.type === 'sector', c = full(o.camera, sector), fov = +c.fov || scene.settings?.camera?.fov || (sector ? 80 : 75), who = c.target ? nameOf(c.target) : null, held = loose && follows(c), T = held ? 'to' : `$"${who}"`, // when scripts attach things, who it follows can change: it is who it is attached to
     tied = o.parent !== undefined && o.parent !== '';
  if (follows(c) && !who) wrong(o, 'choose who this camera follows'); if (who === o.name) wrong(o, 'a camera cannot follow itself'); if (tied && (who || c.view === 'scene')) wrong(o, 'this camera is attached to something, which already moves it: detach it, or choose "Stays where it is" with nobody to look at');
  const look = `  var lx = ${T}.x - self.x\n  var lz = ${T}.z - self.z\n  self.yaw = atan2(lx, lz)\n  self.pitch = atan2(${T}.y + ${N(c.aim)} - self.y, sqrt(lx * lx + lz * lz))`, low = sector ? 35 : 80;
  if (c.view === 'scene') {
    const { rows, cuts } = filmOf(c, fov); if (!rows.length) wrong(o, 'this cutscene has no shots yet: add them in its Details'); const last = rows.length - 1, used = PARTS.map((p, i) => [p, rows.map(r => Math.round(r[i] * 1e3) / 1e3)]).filter(([p]) => !(who && (p === 'yaw' || p === 'pitch'))), moves = l => l.some(v => v !== l[0]), to = p => p === 'fov' ? 'camera.fov' : 'self.' + p;
    return `${used.filter(([, l]) => moves(l)).map(([p, l]) => `const c${p} = [${l.join(', ')}]`).join('\n')}
${cuts.length ? `const cuts = [${cuts.join(', ')}]` : ''}
var t = 0
var goes = 0
var was = 0
on start { self.moving = ${c.start ? 1 : 0} }
fn over() {
  goes = 0
  self.moving = 0
  camera.cutscene = 0
  if was > 0 { camera.from(was, ${N(c.back)}) } else { camera.back(${N(c.back)}) }
${c.pause ? '  resumeGame()' : ''}
${then}
}
on update {
  if self.moving > 0 {
    if goes == 0 {
      goes = 1
      t = 0
      was = camera.object
      camera.from(self, ${c.start ? `(time > 0.2) * ${N(c.blend)}` : N(c.blend)})
      camera.cutscene = 1
${c.pause ? '      pauseGame()' : ''}
    } else { t += dt * ${RATE} }
    var k = min(floor(t), ${last})
    var n = min(k + 1, ${last})
    var f = t - k
${cuts.length ? '    if cuts.includes(k) { f = 0 }' : ''}
${used.map(([p, l]) => moves(l) ? `    ${to(p)} = c${p}[k] + (c${p}[n] - c${p}[k]) * f` : `    ${to(p)} = ${l[0]}`).join('\n')}
${who ? look : ''}
    if t >= ${last}${c.skip ? ` or (t > 5 and pressed(${JSON.stringify(c.skip)}))` : ''} { over() }
  } else if goes == 1 { over() }
}
${c.bars ? 'on gui {\n  if goes == 1 {\n    rect(-240, 144, 480, 36, #000000)\n    rect(-240, -180, 480, 36, #000000)\n  }\n}' : ''}`;
  }
  const start = first ? 'on start { camera.from(self) }' : '';
  if (c.main && c.view === 'fixed' && !who) return start; // the scripts move it, or who it is attached to
  if (c.view === 'fixed') return `var fov = ${N(fov)}\n${start}\non update {\n  if camera.object == self {\n    camera.fov = fov\n${who ? look : ''}\n  }\n}`;

  const own = !c.turn || c.control, S = +c.smooth || 0, speed = N(c.speed ?? 120), limit = `self.pitch = clamp(self.pitch, ${-low}, ${low})`, always0 = c.view === 'first' && !c.side;
  const control = { arrows: `if key("left") { self.yaw -= ${speed} * dt }\nif key("right") { self.yaw += ${speed} * dt }\nif key("up") { self.pitch += ${speed} * 0.6 * dt }\nif key("down") { self.pitch -= ${speed} * 0.6 * dt }\n${limit}`,
    mouse: `if mouse.x > 40 { self.yaw += (mouse.x - 40) / 200 * ${speed} * dt }\nif mouse.x < -40 { self.yaw += (mouse.x + 40) / 200 * ${speed} * dt }\nself.pitch = ${N(c.view === 'first' ? 0 : o.rx)} + mouse.y / 180 * ${sector ? 25 : 40}`,
    drag: `if mouse.down {\nif held == 1 {\nself.yaw -= (mouse.x - mx) * ${N((c.speed ?? 120) / 240)}\nself.pitch -= (mouse.y - my) * ${N((c.speed ?? 120) / 240)}\n${limit}\n}\nheld = 1\nmx = mouse.x\nmy = mouse.y\n} else { held = 0 }` }[c.control] || '';
  return `${always0 ? '' : `var distance = ${N(c.distance)}`}
var height = ${N(c.height)}
${c.side ? `var side = ${N(c.side)}` : ''}
var fov = ${N(fov)}
${own ? '' : `var turn = ${N(o.ry)}`}
${S ? (held ? 'var had = 0\n' : '') + 'var ready = 0\nvar ax = 0\nvar ay = 0\nvar az = 0' : ''}
${S && !own ? 'var aw = 0' : ''}
${c.control === 'drag' ? 'var held = 0\nvar mx = 0\nvar my = 0' : ''}
${start}
on update {
${held ? '  var to = self.parent\n' + (S ? '  if to != had { had = to\n    ready = 0 }\n' : '') + '  if to > 0 { cameraGoes(to) }\n' : ''}  if camera.object == self${held ? ' and to > 0' : ''} {
${control}
${control && c.face ? `${T}.yaw = self.yaw` : ''}
    camera.fov = fov
${S ? `    var k = 1
    if ready == 1 { k = 1 - exp(-${N(S)} * dt) }
    ready = 1
    ax += (${T}.x - ax) * k
    ay += (${T}.y + height - ay) * k
    az += (${T}.z - az) * k
${own ? '' : `    var w = (${T}.yaw + turn - aw) % 360\n    if w > 180 { w -= 360 }\n    aw += w * k\n    self.yaw = aw`}
    self.pos = (ax, ay, az)` : `    self.pos = (${T}.x, ${T}.y + height, ${T}.z)\n${own ? '' : `    self.yaw = ${T}.yaw + turn`}`}
${always0 ? '' : `    var flat = cos(self.pitch) * distance
    var dx = ${c.side ? 'cos(self.yaw) * side ' : ''}- sin(self.yaw) * flat
    var dy = -sin(self.pitch) * distance
    var dz = ${c.side ? '-sin(self.yaw) * side ' : ''}- cos(self.yaw) * flat
${c.walls ? '    var r = cameraReach(self, dx, dy, dz)\n    dx = dx * r\n    dy = dy * r\n    dz = dz * r' : ''}
    self.x += dx
    self.y += dy
    self.z += dz`}
  }${S ? ' else { ready = 0 }' : ''}
}`;
}

// ---------------------------------------------------------------- the camera of the level
/** Every level has one: the object with camera.main. In older projects, and in those made without the editor, it was only in the settings. */
export const mainOf = objects => objects.find(o => o.camera?.main);
/** Give an open level its camera as an object, if it does not begin with another one. */
export function giveCamera(data, sector, newId) {
  if (data.objects.some(o => o.camera && (o.camera.main || (o.camera.view !== 'scene' && o.camera.start !== false)))) return null;
  const s = { x: 0, y: 5, z: -10, yaw: 0, pitch: 0, ...data.settings?.camera }, names = new Set(data.objects.map(o => o.name)); let name = 'Camera'; for (let i = 2; names.has(name); i++) name = 'Camera ' + i;
  const o = { id: newId(), name, tag: '', x: s.x, y: s.y, z: s.z, rx: s.pitch || 0, ry: s.yaw || 0, rz: 0, sx: 1, sy: 1, sz: 1, solid: false, visible: true, scripts: [], ...(sector ? { picture: 'none' } : { mesh: 'empty', color: '#4fc3ff', mobility: 'movable', layer: 1 }), camera: { view: 'fixed', target: '', start: true, main: true } };
  data.objects.push(o); return o;
}
const PLACE = [['x', 'x'], ['y', 'y'], ['z', 'z'], ['yaw', 'ry'], ['pitch', 'rx']];
/** The settings of a level with the camera where its object is. */
export function placeCamera(level) {
  const o = mainOf(level.objects); if (!o) return level; const sector = level.type === 'sector', p = poseOf(o, level.objects, sector, level.settings?.camera?.fov);
  return { ...level, settings: { ...level.settings, camera: { ...level.settings?.camera, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, ...(p.fov && { fov: p.fov }) } } };
}
/** While a project is open: its settings always say where the object is, and only one object is the camera of the level. */
export function syncCamera(scene) {
  const o = mainOf(scene.objects); if (!o) return; for (const q of scene.objects) if (q !== o && q.camera?.main) { delete q.camera.main; q.camera.start = false; }
  scene.settings ||= {}; scene.settings.camera = Object.assign(scene.settings.camera || {}, placeCamera(scene).settings.camera);
}
/** The object where the settings say, if they are not the ones from before: on export can write them. */
export function movedCamera(level, before) {
  const o = mainOf(level.objects), c = level.settings?.camera, b = before?.camera; if (!o || !c || !b || !PLACE.some(([k]) => c[k] !== b[k])) return; for (const [k, f] of PLACE) o[f] = c[k];
}
/** Without its object, when nothing needs it: the camera is then as light as numbers in the settings. */
export function lightCamera(level, project, numbered) {
  const o = mainOf(level.objects); if (!o) return level; const c = o.camera, bare = c.view === 'fixed' && !c.target && !o.parent && !o.scripts?.length && !['motion', 'trigger', 'colors', 'machine', 'sound'].some(k => o[k]) && !o.vars?.length; if (!bare) return level;
  const text = Object.values(project.assets?.scripts || {}).join('\n'), rest = level.objects.filter(q => q !== o), used = text.includes('$' + o.name) || text.includes('"' + o.name + '"') || JSON.stringify([rest, project.screens, project.world, level.map]).includes(`"${o.id}"`);
  // on export has written down objects by their number: then its place in the list stays
  return used ? level : { ...level, objects: numbered ? level.objects.map(q => { if (q !== o) return q; const { camera, ...plain } = q; return { ...plain, mobility: 'static' }; }) : rest };
}

// ---------------------------------------------------------------- the game
const V = ['X', 'Y', 'Z', 'Yaw', 'Pitch', 'Fov'], all = f => V.map(k => f(k)).join(' ');
/** camBy: the object that has the camera, or 0 when the scripts move it. s*: the last picture. f*: where a glide begins. o*: the camera of the scripts, kept for when it comes back. */
export const cameraRuntime = String.raw`
let camBy = 0, camScene = 0, camLeft = 0, camRate = 1;
let ${V.flatMap(k => ['s', 'f', 'o', 'm'].map(p => `cam_${p}${k} = 0`)).join(', ')};
/** Object o has the camera, or nobody: 0. secs: how long it takes to get there. */
function setCamera(o, secs) {
  let to = o, from = camBy;
  if (MAIN) if (to == 0) to = MAIN; // the camera of the level is an object too
  if (to != camBy) {
    if (camBy == 0) { ${all(k => `cam_o${k} = cam${k};`)} }
    if (MAINW) if (camBy == MAIN) cam_oFov = camFov;
    ${all(k => `cam_f${k} = cam_s${k};`)}
    camBy = to; camLeft = 0;
    if (MAINW) if (to == MAIN) {
      cam_mX = $at(oX, to); cam_mY = $at(oY, to); cam_mZ = $at(oZ, to); cam_mPitch = $at(oRX, to); cam_mYaw = $at(oRY, to);
      camFov = cam_oFov; cam_mFov = camFov;
      if (from > 0) { camX = cam_mX; camY = cam_mY; camZ = cam_mZ; camPitch = cam_mPitch; camYaw = cam_mYaw; }
    }
    if (to == 0) { ${all(k => `cam${k} = cam_o${k};`)} }
    if (secs > 0) { camLeft = 1; camRate = 1 / secs; }
  }
}
/** Object o has been attached to another one: if it is the camera in use, it glides to its new place. */
function cameraGlide(o, secs) {
  if (camBy == o) if (secs > 0) { ${all(k => `cam_f${k} = cam_s${k};`)} camLeft = 1; camRate = 1 / secs; }
}
/** Scripts find the camera where they left it, and not on its way. */
function cameraBefore() { if (camLeft > 0) if (camBy == 0 || (MAINW && camBy == MAIN)) { ${all(k => `cam${k} = cam_m${k};`)} } }
function cameraFrom() {
  // what is attached goes to its place now, also the camera: otherwise it would be one frame late
  if (ATT) { attDone = 0; if (paused == 0 || redraw > 0 || camScene > 0 || camLeft > 0) { attached(); attDone = 1; } }
  // scripts that write camera.x and the like move the camera of the level, if nothing else does
  if (MAINW) if (camBy == MAIN) {
    let free = 1;
    if (ATT) if ($at(oPar, MAIN) > 0) free = 0;
    if (free) if ($at(oX, MAIN) == cam_mX && $at(oY, MAIN) == cam_mY && $at(oZ, MAIN) == cam_mZ && $at(oRX, MAIN) == cam_mPitch && $at(oRY, MAIN) == cam_mYaw) {
      $put(oX, MAIN, camX); $put(oY, MAIN, camY); $put(oZ, MAIN, camZ); $put(oRX, MAIN, camPitch); $put(oRY, MAIN, camYaw);
    }
    cam_mFov = camFov;
  }
  if (camBy > 0) { camX = $at(oX, camBy); camY = $at(oY, camBy); camZ = $at(oZ, camBy); camYaw = $at(oRY, camBy); camPitch = $at(oRX, camBy);
    if (MAINW) if (camBy == MAIN) { cam_mX = camX; cam_mY = camY; cam_mZ = camZ; cam_mPitch = camPitch; cam_mYaw = camYaw; }
  }
  if (camLeft > 0) {
    if (camBy == 0) { ${all(k => `cam_m${k} = cam${k};`)} }
    camLeft -= dt * camRate; redraw = 1;
    if (camLeft > 0) {
      const k = camLeft * camLeft * (3 - 2 * camLeft);
      ${all(k => k === 'Yaw' ? '' : `cam${k} += (cam_f${k} - cam${k}) * k;`)}
      const d = cam_fYaw - camYaw;
      camYaw += (d - 360 * Math.round(d / 360)) * k;
    } else if (camBy == 0) { ${all(k => `cam${k} = cam_m${k};`)} }
  }
  if (camScene > 0) redraw = 1;
  ${all(k => `cam_s${k} = cam${k};`)}
}
`;
/** How much of the way from object o to o + (dx, dy, dz) is free of static solid things, 0 to 1. Boxes are 0.2 bigger, so that the camera does not see inside them. */
export const reachPolygon = String.raw`
function cameraReach(o, dx, dy, dz) {
  const x = $at(oX, o), y = $at(oY, o), z = $at(oZ, o);
  let best = 1, wide = Math.abs(dx);
  if (Math.abs(dz) > wide) wide = Math.abs(dz);
  if (NFIXED) {
    let n = Math.ceil(wide / 4.4);
    if (n < 1) n = 1;
    let j = -0.5;
    $repeat(n, () => {
      j += 1;
      const ix = Math.floor((x + dx * j / n - SX0) / SCELL), iz = Math.floor((z + dz * j / n - SZ0) / SCELL);
      if (ix >= 0) if (ix < SNX) if (iz >= 0) if (iz < SNZ) {
        let i = $at(solAt, iz * SNX + ix + 1);
        $repeat($at(solN, iz * SNX + ix + 1), () => {
          i += 1;
          const s = $at(solIn, i);
          if ($at(oVis, s)) {
            // through the box around it, one direction at a time: where the way goes in and where it comes out
            let hi = $at(hX, s) * $at(oSX, s) + 0.2, c = $at(oX, s) + $at(cX, s) * $at(oSX, s) - x, a = (c - hi) / dx, b = (c + hi) / dx, into = a, out = b;
            if (a > b) { into = b; out = a; }
            if (into < best) if (out > 0) {
              hi = $at(hZ, s) * $at(oSZ, s) + 0.2; c = $at(oZ, s) + $at(cZ, s) * $at(oSZ, s) - z; a = (c - hi) / dz; b = (c + hi) / dz;
              if (a > b) { const w = a; a = b; b = w; }
              if (a > into) into = a;
              if (b < out) out = b;
              hi = $at(hY, s) * $at(oSY, s) + 0.2; c = $at(oY, s) + $at(cY, s) * $at(oSY, s) - y; a = (c - hi) / dy; b = (c + hi) / dy;
              if (a > b) { const w = a; a = b; b = w; }
              if (a > into) into = a;
              if (b < out) out = b;
              if (into > 0) if (into < best) if (into < out) {
                let q = $at(sP, s);
                $repeat($at(sN, s), () => {
                  q += 1;
                  const e = $at(qX, q) * dx + $at(qY, q) * dy + $at(qZ, q) * dz, g = $at(qD, q) + 0.2 - $at(qX, q) * x - $at(qY, q) * y - $at(qZ, q) * z;
                  if (e < 0) { if (g / e > into) into = g / e; } else if (g / e < out) out = g / e;
                });
                if (into > 0) if (into < best) if (into < out) best = into;
              }
            }
          }
        });
      }
    });
  }
  return best;
}
`;
export const reachSector = String.raw`
function cameraReach(o, dx, dy, dz) {
  whereIs(o);
  const x = $at(oX, o), y = $at(oY, o), z = $at(oZ, o);
  let c = $at(oCell, o), i = 0, best = 1;
  $until(c == 0 || i > 60, () => {
    i += 1;
    let t = 1, go = 0, e = $at(cE, c);
    const s = $at(cS, c);
    $repeat($at(cEN, c), () => {
      e += 1;
      const k = $at(eNX, e) * dx + $at(eNZ, e) * dz;
      if (k > 0.000001) { const j = ($at(eD, e) - $at(eNX, e) * x - $at(eNZ, e) * z) / k; if (j < t) { const q = (x + dx * j - $at(eX, e)) * $at(eNZ, e) - (z + dz * j - $at(eZ, e)) * $at(eNX, e); if (q > -0.001) if (q < $at(eLen, e) + 0.001) { t = j; go = $at(eTo, e); } } }
    });
    // the floor and the ceiling of this room
    if (dy < 0) { const j = ($at(sF, s) + 0.2 - y) / dy; if (j < t) { t = j; go = 0; } }
    if (dy > 0) { const j = ($at(sC, s) - 0.2 - y) / dy; if (j < t) { t = j; go = 0; } }
    best = t; c = 0;
    if (go > 0) { const h = y + dy * t, b = $at(cS, go); if (h > $at(sF, b) + 0.1) if (h < $at(sC, b) - 0.1) { c = go; best = 1; } }
  });
  if (best < 1) { best -= 0.25 / (Math.sqrt(dx * dx + dz * dz) + 0.01); if (best < 0) best = 0; }
  return best;
}
`;
