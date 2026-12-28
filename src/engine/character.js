// A ready-made person: a body to collide with, six parts attached to it, and four animations.
export const CHARACTER = `// Walks with WASD or the arrows, runs with E, jumps with space. The camera follows.
prop speed = 4
prop run = 7
prop turn = 160
prop jump = 10
prop gravity = 26

var fall = 0

on update {
  if key("a") or key("left")  { self.yaw -= turn * dt }
  if key("d") or key("right") { self.yaw += turn * dt }

  var walk = 0
  if key("w") or key("up")   { walk = speed }
  if walk > 0 and key("e")   { walk = run }
  if key("s") or key("down") { walk = -speed * 0.6 }

  if self.grounded { fall = -1 } else { fall -= gravity * dt }
  if self.grounded and key("space") { fall = jump }
  self.slide(sin(self.yaw) * walk * dt, fall * dt, cos(self.yaw) * walk * dt)

  // the second number is the speed: below zero would not make sense, so walking back is only slower
  if fall > 1 or fall < -4 { self.animate("Jump") }
  else if walk == run { self.animate("Run") }
  else if walk != 0 { self.animate("Walk", abs(walk) / 4) }
  else { self.animate("Idle") }

  camera.follow(self, 6, 2.6, 6)
}
`;
/** @param newId makes the id of each object. @returns the body first, then what is attached to it */
export function character(newId, { name = 'Character', pos = [0, 0.9, 0], shirt = '#3f7fd6', trousers = '#3a4358', skin = '#e8b08a', script = 'Character.as' } = {}) {
  const make = (part, mesh, p, s, color, extra) => ({ id: newId(), name: part, tag: '', mesh, x: pos[0] + p[0], y: pos[1] + p[1], z: pos[2] + p[2], rx: 0, ry: 0, rz: 0, sx: s[0], sy: s[1], sz: s[2], color, mobility: 'movable', solid: false, visible: true, layer: 1, scripts: [], ...extra });
  const body = make(name, 'empty', [0, 0, 0], [0.7, 1.8, 0.7], '#ffffff', { scripts: script ? [{ asset: script, props: {} }] : [] });
  const parts = {
    torso: make('Torso', 'cube', [0, 0.12, 0], [0.56, 0.64, 0.3], shirt), head: make('Head', 'cube', [0, 0.65, 0], [0.38, 0.4, 0.38], skin),
    armL: make('Left arm', 'limb', [-0.37, 0.42, 0], [0.17, 0.62, 0.19], skin), armR: make('Right arm', 'limb', [0.37, 0.42, 0], [0.17, 0.62, 0.19], skin),
    legL: make('Left leg', 'limb', [-0.15, -0.2, 0], [0.22, 0.7, 0.24], trousers), legR: make('Right leg', 'limb', [0.15, -0.2, 0], [0.22, 0.7, 0.24], trousers)
  };
  for (const k in parts) parts[k].parent = body.id;
  const at = Object.fromEntries(Object.entries(parts).map(([k, o]) => [k, [o.x - body.x, o.y - body.y, o.z - body.z].map(v => Math.round(v * 1e3) / 1e3)]));
  /** Angles of the limbs, and how much the upper part goes up or down. */
  const pose = (armL, armR, legL, legR, up = 0, lean = 0, out = 4) => {
    const p = { armL: [armL, 0, -out], armR: [armR, 0, out], legL: [legL, 0, 0], legR: [legR, 0, 0], torso: [-lean, 0, 0], head: [0, 0, 0] };
    return Object.fromEntries(Object.entries(p).map(([k, r]) => { const q = at[k].slice(); q[1] += k === 'head' ? up * 1.2 : k.startsWith('leg') ? 0 : up; if (!k.startsWith('leg')) q[2] += (q[1] + 0.2) * Math.sin(lean * Math.PI / 180); return [parts[k].id, [...r, ...q].map(v => Math.round(v * 1e3) / 1e3)]; }));
  };
  const swing = (length, a, b, up, lean) => ({ length, keys: [{ t: 0, pose: pose(-a, a, b, -b, 0, lean) }, { t: length / 4, pose: pose(0, 0, 0, 0, up, lean) }, { t: length / 2, pose: pose(a, -a, -b, b, 0, lean) }, { t: length * 3 / 4, pose: pose(0, 0, 0, 0, up, lean) }] });
  body.clips = [
    { name: 'Idle', length: 2.4, keys: [{ t: 0, pose: pose(0, 0, 0, 0) }, { t: 1.2, pose: pose(0, 0, 0, 0, 0.02, 0, 7) }] },
    { name: 'Walk', ...swing(0.8, 32, 34, 0.03, 0) }, { name: 'Run', ...swing(0.52, 62, 55, 0.06, 9) },
    { name: 'Jump', length: 0.3, loop: false, keys: [{ t: 0, pose: pose(0, 0, 0, 0) }, { t: 0.3, pose: pose(150, 150, 35, -20, 0, 0, 12) }] }
  ];
  return [body, ...Object.values(parts)];
}
