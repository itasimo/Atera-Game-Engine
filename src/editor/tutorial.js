// The guided tutorial: a card says what to do, a frame shows where, and it goes on by itself when it is done. It works on a normal project, that stays.
import { h, icon } from './dom.js';
import { S } from './state.js';

const SPIN = 'on update {\n  self.yaw += 90 * dt\n}\n', KEYS = 'on update {\n  self.yaw += 90 * dt\n  if key("right") { self.x += 4 * dt }\n  if key("left") { self.x -= 4 * dt }\n}\n', CHASE = 'on update {\n  self.walkTo($Player, 2, 1.5)\n}\n';
const one = q => document.querySelector(q), row = k => () => one(`.details [data-f="${k}"]`), said = (k, re) => () => Object.values(S.scene.assets.scripts).some(s => re.test(s));
const playing = c => !!c.player() && !c.player().paused, picked = () => S.scene.objects.find(o => o.id === S.sel);
const PLAY = { at: () => one('.toolbar .play'), done: playing }, STOP = { title: 'Stop the game', text: 'Press Stop, or Esc, to go back to the editor.', at: () => one('.toolbar .play'), done: c => !c.player() };
const END = [
  { title: 'Save', text: 'Press Save, or Ctrl+S. Everything is in one file: scripts, pictures and sounds too. The last 10 versions are kept.', at: () => one('.toolbar .tb'), start: m => { m.dirty = true; S.dirty = true; }, done: () => !S.dirty },
  { title: 'Take it to Scratch', text: 'Export to Scratch makes an .sb3 file. On scratch.mit.edu, make a new project and choose File, Load from your computer.', at: () => one('.toolbar .primary'), done: c => c.exported() }
];
/** title, text; at: what to put the frame around; code: what "Write it for me" writes; done(tools, memory): is it time for the next one? start(memory): when it is shown. */
const LESSONS = {
  polygon: [
    { title: 'Look around', text: 'Hold the right mouse button on the scene and move the mouse. While you hold it, W A S D fly. The wheel goes forward and back.', at: () => one('.stage'), start: (m, c) => { m.pose = JSON.stringify(c.view().view()); }, done: (c, m) => JSON.stringify(c.view().view()) !== m.pose },
    { title: 'Select the cube', text: 'Click the orange cube. Its properties appear in the Details, on the right.', at: () => one('.stage'), done: () => picked()?.mesh === 'cube' && picked().name !== 'Floor' },
    { title: 'Lift it', text: 'Drag the arrow that points up, or write 2 as the Y of its Location.', at: row('Location'), done: () => S.scene.objects.some(o => o.name !== 'Floor' && o.mesh === 'cube' && o.y > 1.2) },
    { title: 'Paint it', text: 'Choose another color in the Details. A texture can be chosen just above it.', at: row('Color'), start: m => { m.colors = S.scene.objects.map(o => o.color).join(); }, done: (c, m) => S.scene.objects.map(o => o.color).join() !== m.colors },
    { title: 'Give it a script', text: 'In Scripts, press Add script and then New script. A script says what the object does in the game.', at: row('Scripts'), start: m => { m.n = Object.keys(S.scene.assets.scripts).length; }, done: (c, m) => Object.keys(S.scene.assets.scripts).length > m.n && S.scene.objects.some(o => o.scripts?.length) },
    { title: 'Make it turn', text: 'A new script has an example inside. Make it this short: "on update" runs at every frame, and "self" is the object. dt is how long the frame lasted, in seconds: so 90 * dt is 90 degrees in a second.', code: SPIN, at: () => one('.stage'), done: said('spin', /self\.yaw\s*\+=\s*90/) },
    { ...PLAY, title: 'Try it', text: 'Press Play. This is the real Scratch, with your game in it.' }, STOP,
    { title: 'Move it with the keys', text: 'Go back to the script, in the tab with its name, and add two lines: key("right") is true while the right arrow is held.', code: KEYS, at: () => one('.stage'), done: said('keys', /key\(\s*"/) },
    { ...PLAY, title: 'Now you move it', text: 'Press Play again, then hold the left and right arrows.', start: m => { m.x = null; }, done: (c, m) => { const p = c.player(), x = p?.read('oX'); if (!x || p.paused) return false; m.x ??= x.map(Number); return x.some((v, i) => Math.abs(+v - m.x[i]) > 0.5); } }, STOP, ...END
  ],
  sector: [
    { ...PLAY, title: 'Try the game', text: 'There is already a room, with a player in it. Press Play, then walk with W A S D and turn with the arrows.' }, STOP,
    { title: 'Draw another room', text: 'Press R, then drag a rectangle that touches the first room. Where two rooms touch there is an opening.', at: () => one('.toolbar .seg'), start: m => { m.n = S.scene.map.rooms.length; }, done: (c, m) => S.scene.map.rooms.length > m.n },
    { title: 'Dress it', text: 'Choose a texture for its floor in the Details: "Floor tiles", for example. Walls, ceiling and light are there too.', at: row('Floor texture'), done: () => S.scene.map.rooms.some(r => r.floorTexture) },
    { title: 'Add somebody', text: 'Open Add and choose a thing, such as the demon. Then drag it into the new room.', at: () => one('.toolbar .add'), start: m => { m.n = S.scene.objects.length; }, done: (c, m) => S.scene.objects.length > m.n },
    { title: 'Give it a script', text: 'In Scripts, press Add script and then New script. A script says what the object does in the game.', at: row('Scripts'), start: m => { m.n = Object.keys(S.scene.assets.scripts).length; }, done: (c, m) => Object.keys(S.scene.assets.scripts).length > m.n && S.scene.objects.some(o => o.scripts?.length && !/^Player/.test(o.scripts[0].asset)) },
    { title: 'Make it follow you', text: '"on update" runs at every frame, and "self" is the object. walkTo finds the way to the player: 2 is the speed, and it stops at 1.5 units.', code: CHASE, at: () => one('.stage'), done: said('chase', /self\.walkTo\(/) },
    { ...PLAY, title: 'See if it finds you', text: 'Press Play and walk to the other room.' }, STOP, ...END
  ]
};
export const lessonsOf = type => LESSONS[type];
let now = null;
/** c: { view(), player(), exported(), code(text) }. */
export function startTutorial(root, c, type) {
  endTutorial(); const steps = LESSONS[type], card = h('div.tutor', { role: 'status' }), ring = h('div.ring', { hidden: true }); root.append(ring, card); const t = now = { root, card, ring, at: -1, memory: {}, timer: 0, wait: 0 };
  const show = i => {
    t.at = i; t.wait = 0; const s = steps[i]; if (!s) { ring.hidden = true; card.replaceChildren(h('header', {}, h('b', {}, 'Well done: this is a whole game'), close()), h('p', {}, 'The examples in the start screen show enemies, screens, cutscenes and music, and their scripts can be read. In a script, stay on a word to read what it does.'), h('div.row.end', {}, h('button.btn.primary', { onclick: endTutorial }, 'Close'))); return; }
    s.start?.(t.memory, c);
    card.replaceChildren(h('header', {}, h('b', {}, s.title), h('span.dim', {}, `${i + 1} of ${steps.length}`), close()), h('p', {}, s.text), s.code ? h('pre', {}, s.code) : '',
      h('div.row.end', {}, i ? h('button.btn', { onclick: () => show(i - 1) }, 'Back') : null, h('button.btn', { onclick: () => show(i + 1) }, 'Skip'), s.code ? h('button.btn.primary', { onclick: () => c.code(s.code) }, 'Write it for me') : null));
  };
  const close = () => h('button.mini', { title: 'Close. It comes back from the Help menu.', 'aria-label': 'Close the tutorial', onclick: endTutorial }, icon('x', 13));
  t.timer = setInterval(() => {
    if (!root.isConnected) return endTutorial(); const s = steps[t.at]; if (!s) return;
    const e = s.at?.(); if (e && t.seen !== t.at && e.closest('.details')) { t.seen = t.at; e.scrollIntoView({ block: 'center' }); }
    const b = e?.getBoundingClientRect(), a = root.getBoundingClientRect(); ring.hidden = !b?.width; if (b) Object.assign(ring.style, { left: b.left - a.left - 3 + 'px', top: b.top - a.top - 3 + 'px', width: b.width + 6 + 'px', height: b.height + 6 + 'px' });
    // a moment after it is done, so that one sees what happened
    if (!t.wait && s.done(c, t.memory)) { t.wait = 1; card.classList.add('ok'); setTimeout(() => { card.classList.remove('ok'); if (now === t && t.wait) show(t.at + 1); }, 900); }
  }, 200);
  show(0);
}
export function endTutorial() { if (!now) return; clearInterval(now.timer); now.card.remove(); now.ring.remove(); now = null; }
export const learning = () => !!now;
