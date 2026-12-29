// The music editor of the Assets page: notes on a grid. What it keeps is a sound of the project, with its notes beside it.
import { h, icon, num } from './dom.js';
import { S, commit, emit } from './state.js';
import { choose, number, check, note, button } from './fields.js';
import { VOICES, DRUMS, LOW, HIGH, MOST_BARS, STEPS, RATE, noteName, render, secondsOf, tuneSound } from '../engine/music.js';

const T = { track: 0, long: 2, top: null, left: 0, at: [0, 60], loop: true }, CELL = 24, ROW = 15, KEYS = 58, COLORS = ['#4a9eff', '#ff9d3c', '#5fd07a', '#d57bff', '#ffd84a', '#ff6b7d', '#4fd6d0', '#b0b7c3'];
let audio = null, sounding = null; // one tune sounds at a time
const speakers = () => { audio ||= new AudioContext(); audio.resume(); return audio; };
function sound(all, { loop = false, from = 0 } = {}) { const cx = speakers(), b = cx.createBuffer(1, all.length, RATE), s = cx.createBufferSource(); b.copyToChannel(all, 0); s.buffer = b; s.loop = loop; s.connect(cx.destination); s.start(0, from % b.duration); return s; }
export function silence() { if (sounding) { const s = sounding; sounding = null; s.node.onended = null; s.node.stop(); s.stop(); } }
/** Play any sound of the project, and stop it with a second call. */
export async function playSound(a, done) { silence(); const cx = speakers(), bytes = Uint8Array.from(atob(a.data), c => c.charCodeAt(0)), b = await cx.decodeAudioData(bytes.buffer), node = cx.createBufferSource(); node.buffer = b; node.connect(cx.destination); node.start(); sounding = { node, stop: done }; node.onended = () => { sounding = null; done(); }; }

/** `extra`: more rows for the panel on the right. `saved(asset)`: what is in the project now. */
export function tuneEditor(host, name, { extra = () => [], saved }) {
  silence(); let tune = structuredClone(S.scene.assets.sounds[name].tune), hover = null, held = null, since = 0; T.track = Math.min(T.track, tune.tracks.length - 1);
  const cv = h('canvas.roll', { tabIndex: 0, 'aria-label': 'Notes. Arrows move, Enter puts or takes away a note, Shift and left or right make it shorter or longer' }), room = h('div.rollroom', {}, cv), bar = h('div.pagebar.wraps'), side = h('div.inspect');
  const track = () => tune.tracks[T.track], drums = () => track().voice === 'drums', rows = () => drums() ? Object.keys(DRUMS).map(Number).reverse() : Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i), tall = () => drums() ? 30 : ROW, steps = () => tune.bars * STEPS;
  const save = key => { const a = tuneSound(structuredClone(tune)); S.scene.assets.sounds[name] = a; saved(a); commit(key ? 'tune' + name + key : null, 'assets'); emit('scene'); if (sounding) play(true); };
  const where = () => sounding ? (audio.currentTime - since) % secondsOf(tune) : 0;
  function play(again) {
    const from = again ? where() : 0; silence(); const node = sound(render(tune), { loop: T.loop, from }); since = audio.currentTime - from; sounding = { node, stop: () => { tools(); draw(); } }; node.onended = () => { sounding = null; tools(); draw(); }; tools();
    const step = () => { if (!cv.isConnected) { if (sounding?.node === node) silence(); return; } if (sounding?.node !== node) return; draw(); requestAnimationFrame(step); }; requestAnimationFrame(step);
  }
  const taste = n => { if (!sounding) sound(render({ tempo: 120, bars: 1, tracks: [{ ...track(), mute: false, notes: [[0, n, 2]] }] }).slice(0, RATE * 0.5)); };
  function draw() {
    const R = rows(), H = tall(), w = KEYS + steps() * CELL, hh = R.length * H + 18, k = devicePixelRatio || 1; if (cv.width !== Math.round(w * k) || cv.height !== Math.round(hh * k)) { cv.width = Math.round(w * k); cv.height = Math.round(hh * k); cv.style.width = w + 'px'; cv.style.height = hh + 'px'; }
    const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#17181b'; g.fillRect(0, 0, w, hh); g.font = '11px system-ui, sans-serif'; g.textBaseline = 'middle';
    R.forEach((n, i) => { const y = 18 + i * H, black = !drums() && noteName(n).includes('#'); g.fillStyle = black ? '#1b1c20' : '#222429'; g.fillRect(KEYS, y, w, H - 1); if (!drums() && n % 12 === 0) { g.fillStyle = '#3a3d45'; g.fillRect(KEYS, y + H - 1, w, 1); } });
    for (let s = 0; s <= steps(); s++) { g.fillStyle = s % 16 === 0 ? '#5b606c' : s % 4 === 0 ? '#3b3e46' : '#2a2c32'; g.fillRect(KEYS + s * CELL, s % 16 ? 18 : 0, 1, hh); if (s % 16 === 0 && s < steps()) { g.fillStyle = '#9aa0aa'; g.fillText(String(s / 16 + 1), KEYS + s * CELL + 5, 9); } }
    const put = (t, i, on) => { for (const q of t.notes) { const [s, n, l] = q, r = R.indexOf(n); if (r < 0 || s >= steps()) continue; g.globalAlpha = on ? t.mute ? 0.45 : 1 : 0.2; g.fillStyle = COLORS[i % COLORS.length]; g.beginPath(); g.roundRect(KEYS + s * CELL + 1.5, 19.5 + r * H, Math.min(drums() ? 1 : l, steps() - s) * CELL - 2, H - 4, 3); g.fill(); if (on && held?.note === q) { g.strokeStyle = '#fff'; g.stroke(); } } g.globalAlpha = 1; };
    if (!drums()) tune.tracks.forEach((t, i) => { if (i !== T.track && t.voice !== 'drums') put(t, i, false); }); put(track(), T.track, true);
    if (document.activeElement === cv) { const r = R.indexOf(T.at[1]); if (r >= 0) { g.strokeStyle = '#ffffff99'; g.strokeRect(KEYS + T.at[0] * CELL + 0.5, 18.5 + r * H, CELL, H - 2); } }
    if (sounding) { g.fillStyle = '#ff8a3d'; g.fillRect(KEYS + where() / secondsOf(tune) * steps() * CELL, 0, 2, hh); }
    // the names stay in sight
    const x = room.scrollLeft; g.fillStyle = '#17181b'; g.fillRect(x, 0, KEYS, hh); R.forEach((n, i) => { const y = 18 + i * H, black = !drums() && noteName(n).includes('#'); g.fillStyle = black ? '#26282d' : '#d9dce2'; g.fillRect(x, y, KEYS - 4, H - 1); g.fillStyle = black ? '#9aa0aa' : '#22242a'; g.fillText(drums() ? DRUMS[n] : noteName(n), x + 6, y + H / 2); });
  }
  const spot = e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top - 18, R = rows(), r = Math.floor(y / tall()), s = Math.floor((x - KEYS) / CELL); return { s, n: R[r], keys: x < room.scrollLeft + KEYS, part: (x - KEYS) / CELL }; };
  const at = ({ s, n }) => track().notes.findLast(q => q[1] === n && s >= q[0] && s < q[0] + (drums() ? 1 : q[2])), take = q => { track().notes = track().notes.filter(x => x !== q); }, order = () => track().notes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  cv.addEventListener('pointerdown', e => {
    cv.focus({ preventScroll: true }); const p = spot(e); if (p.n === undefined) return; if (p.keys) return taste(p.n); if (p.s < 0 || p.s >= steps()) return; T.at = [p.s, p.n]; const q = at(p);
    if (e.button === 2) { if (q) { take(q); save(); draw(); } return; } if (e.button) return; cv.setPointerCapture(e.pointerId);
    if (q) held = { note: q, from: p, was: [...q], long: !drums() && p.part > q[0] + q[2] - 0.35 }; else { const q = [p.s, p.n, drums() ? 1 : Math.min(T.long, steps() - p.s)]; track().notes.push(q); held = { note: q, from: p, was: [...q], long: !drums(), fresh: true }; taste(p.n); } draw();
  });
  cv.addEventListener('pointermove', e => {
    const p = spot(e); if (!held) { const q = !p.keys && at(p); cv.style.cursor = p.keys ? 'pointer' : q ? !drums() && p.part > q[0] + q[2] - 0.35 ? 'ew-resize' : 'grab' : 'crosshair'; return; } const { note: q, from, was } = held;
    if (held.long) { const l = Math.max(1, Math.min(steps() - q[0], held.fresh && p.s === from.s ? was[2] : p.s - q[0] + 1)); if (l !== q[2]) { q[2] = l; held.moved = true; } }
    else { const s = Math.max(0, Math.min(steps() - 1, was[0] + p.s - from.s)), n = p.n ?? q[1]; if (s !== q[0] || n !== q[1]) { if (n !== q[1]) taste(n); q[0] = s; q[1] = n; held.moved = true; } } draw();
  });
  const drop = () => { if (!held) return; const { note: q, fresh, moved } = held; held = null; if (!fresh && !moved) take(q); else { if (!drums()) T.long = q[2]; track().notes = track().notes.filter(x => x === q || x[0] !== q[0] || x[1] !== q[1]); } order(); save(); draw(); };
  cv.addEventListener('pointerup', drop); cv.addEventListener('pointercancel', drop); cv.addEventListener('contextmenu', e => e.preventDefault()); cv.addEventListener('focus', () => draw()); cv.addEventListener('blur', () => draw());
  cv.addEventListener('keydown', e => {
    const R = rows(); let [s, n] = T.at, r = Math.max(0, R.indexOf(n)); const q = at({ s, n: R[r] }), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d && e.shiftKey && q && d[0]) { q[2] = Math.max(1, Math.min(steps() - q[0], q[2] + d[0])); T.long = q[2]; save('long'); } else if (d) { s = Math.max(0, Math.min(steps() - 1, s + d[0])); r = Math.max(0, Math.min(R.length - 1, r + d[1])); } else if (e.key === 'Enter' || e.key === 'Delete') { if (q) take(q); else if (e.key === 'Enter') { track().notes.push([s, R[r], drums() ? 1 : Math.min(T.long, steps() - s)]); taste(R[r]); } order(); save(); } else if (e.key === ' ') { if (sounding) silence(); else play(); } else return;
    e.preventDefault(); e.stopPropagation(); T.at = [s, R[r]]; draw(); const x = KEYS + s * CELL, y = 18 + r * tall(); if (x < room.scrollLeft + KEYS) room.scrollLeft = x - KEYS; if (x + CELL > room.scrollLeft + room.clientWidth) room.scrollLeft = x + CELL - room.clientWidth; if (y < room.scrollTop) room.scrollTop = y; if (y + 30 > room.scrollTop + room.clientHeight) room.scrollTop = y + 30 - room.clientHeight;
  });
  room.addEventListener('scroll', () => { T.left = room.scrollLeft; T.top = room.scrollTop; draw(); });
  const change = (k, v, key) => { tune[k] = v; save(key); tools(); draw(); }, set = (k, v, key) => { track()[k] = v; save(key); panel(); tools(); draw(); };
  function choice(i) { T.track = i; tools(); panel(); draw(); center(); }
  function tools() {
    bar.replaceChildren(h('button.btn' + (sounding ? '.primary' : ''), { title: 'Play and stop (Space, on the notes)', onclick: () => { if (sounding) silence(); else play(); } }, icon(sounding ? 'stop' : 'play', 14), sounding ? 'Stop' : 'Play'), h('label.row', {}, h('input', { type: 'checkbox', checked: T.loop, onchange: e => { T.loop = e.target.checked; if (sounding) play(true); } }), 'Repeat'), h('span.sep'),
      h('label.row', {}, 'Tempo', num(tune.tempo, v => change('tempo', v, 'tempo'), { step: 5, min: 40, max: 240, label: 'Tempo, beats a minute' })), h('label.row', {}, 'Bars', num(tune.bars, v => change('bars', Math.round(v), 'bars'), { step: 1, min: 1, max: MOST_BARS, label: 'Bars' })), h('span.sep'),
      ...tune.tracks.map((t, i) => h('button.cat' + (i === T.track ? '.on' : ''), { 'aria-pressed': String(i === T.track), title: t.mute ? 'Silent' : '', onclick: () => choice(i) }, h('span.dot', { style: `background:${COLORS[i % COLORS.length]};opacity:${t.mute ? 0.3 : 1}` }), VOICES[t.voice])), tune.tracks.length < 8 ? button('Track', () => { tune.tracks.push({ voice: 'square', volume: 60, notes: [] }); save(); choice(tune.tracks.length - 1); }, 'plus') : '');
  }
  function panel() {
    const t = track(); side.replaceChildren(...extra(), choose('Instrument', t.voice, Object.entries(VOICES), v => { if ((v === 'drums') !== (t.voice === 'drums')) t.notes = t.notes.map(([s, n, l]) => v === 'drums' ? [s, Object.keys(DRUMS)[n % 7] * 1, 1] : [s, 48 + n % 12, l]); set('voice', v); center(); }), number('Volume', t.volume, v => set('volume', v, 'volume' + T.track), { step: 5, min: 0, max: 100 }), check('Silent', t.mute, v => { if (v) t.mute = true; else delete t.mute; save(); tools(); draw(); }),
      note(button('Clear the notes', () => { t.notes = []; save(); draw(); }, null, !t.notes.length), button('Remove the track', () => { tune.tracks.splice(T.track, 1); save(); choice(Math.max(0, T.track - 1)); }, null, tune.tracks.length < 2)), note('Click to put a note, drag to make it longer. Click it again, or use the right button, to take it away. Drag it to move it.'), note(`music("${name}") plays it again and again in the game, play("${name}") once. Or choose it in Level Settings > Music.`), note(`${secondsOf(tune).toFixed(1)} seconds. It costs nothing while the game runs.`));
  }
  const center = () => { if (drums()) { room.scrollTop = 0; return; } const l = track().notes.map(q => q[1]), n = l.length ? (Math.min(...l) + Math.max(...l)) / 2 : 64; room.scrollTop = (HIGH - n) * ROW - room.clientHeight / 2; };
  host.replaceChildren(h('div.painter', {}, bar, room), side); tools(); panel(); draw(); if (T.name === name && T.top !== null) { room.scrollTop = T.top; room.scrollLeft = T.left; } else { T.name = name; room.scrollLeft = 0; center(); } draw();
}
