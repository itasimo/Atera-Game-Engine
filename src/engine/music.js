// Tunes made in the editor: notes on a grid, for four instruments. Each one becomes a WAV of the project, that Scratch plays like any other sound:
// in the game it costs nothing. The last notes ring into the beginning, so that a tune that repeats has no gap.
import * as B from '../compiler/ir.js';

export const RATE = 22050, LOW = 36, HIGH = 84, MOST_BARS = 16, STEPS = 16; // notes as in MIDI: 60 is C4. 16 steps in a bar
export const VOICES = { square: 'Square', triangle: 'Soft', saw: 'Sharp', sine: 'Flute', pluck: 'Plucked', drums: 'Drums' };
export const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = n => NAMES[n % 12] + (Math.floor(n / 12) - 1);
/** 60, "C4" or "F#3" → the number of a note, or null. */
export const noteOf = v => { if (Number.isInteger(v)) return v >= LOW && v <= HIGH ? v : null; const m = /^([A-G]#?)(\d)$/.exec(v), n = m ? NAMES.indexOf(m[1]) + 12 * (+m[2] + 1) : -1; return n >= LOW && n <= HIGH ? n : null; };
export const DRUMS = { 36: 'Kick', 38: 'Snare', 40: 'Clap', 42: 'Hat', 44: 'Open hat', 46: 'Tom', 48: 'Bell' };
/** A new tune. A note is [step, note, how many steps]. */
export const newTune = () => ({ tempo: 120, bars: 2, tracks: [{ voice: 'square', volume: 60, notes: [] }, { voice: 'triangle', volume: 80, notes: [] }, { voice: 'pluck', volume: 60, notes: [] }, { voice: 'drums', volume: 70, notes: [] }] });
/** Four bars to begin from. */
export const exampleTune = () => {
  const roots = [48, 43, 45, 41], minor = [0, 0, 1, 0], up = [[0, 72], [3, 76], [6, 79], [10, 76], [12, 74], [16, 71], [19, 74], [22, 79], [28, 74], [32, 72], [35, 76], [38, 81], [42, 79], [44, 76], [48, 77], [51, 81], [54, 79], [58, 77], [60, 74]];
  return { tempo: 112, bars: 4, tracks: [{ voice: 'square', volume: 45, notes: up.map(([s, n]) => [s, n, 3]) }, { voice: 'triangle', volume: 90, notes: roots.flatMap((n, b) => [0, 6, 8, 14].map(s => [b * 16 + s, n, 2])) }, { voice: 'pluck', volume: 45, notes: roots.flatMap((n, b) => [2, 4, 6, 10, 12, 14].map((s, i) => [b * 16 + s, n + 12 + [0, minor[b] ? 3 : 4, 7][i % 3], 2])) }, { voice: 'drums', volume: 60, notes: roots.flatMap((_, b) => [...[0, 8, 10].map(s => [b * 16 + s, 36, 1]), ...[4, 12].map(s => [b * 16 + s, 38, 1]), ...[2, 6, 10, 14].map(s => [b * 16 + s, 42, 1])]) }] };
};
export const secondsOf = t => t.bars * STEPS * 15 / t.tempo;

const WAVE = { square: p => p < 0.5 ? 0.7 : -0.7, triangle: p => Math.abs(p * 4 - 2) - 1, saw: p => p * 1.4 - 0.7, sine: p => Math.sin(p * 2 * Math.PI) };
const noise = seed => () => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return (seed >>> 0) / 2147483648 - 1; };
/** One drum: t in seconds → from -1 to 1. */
function drum(n, rnd) {
  let last = 0; const high = v => { const o = v - last; last = v; return o; };
  return { 36: t => Math.sin(2 * Math.PI * (45 * t + 9 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11), 38: t => rnd() * Math.exp(-t * 17) * 0.7 + Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 24) * 0.5, 40: t => rnd() * (t < 0.03 ? 1 - (t * 100 % 1) * 0.7 : Math.exp(-(t - 0.03) * 22)) * 0.7, 42: t => high(rnd()) * Math.exp(-t * 55) * 0.45, 44: t => high(rnd()) * Math.exp(-t * 11) * 0.4, 46: t => Math.sin(2 * Math.PI * (90 * t + 7 * (1 - Math.exp(-t * 16)))) * Math.exp(-t * 9) * 0.9, 48: t => (Math.sin(2 * Math.PI * 1320 * t) + Math.sin(2 * Math.PI * 1980 * t) * 0.5) * Math.exp(-t * 7) * 0.4 }[n] || (() => 0);
}
/** The sound of a tune, from -1 to 1. */
export function render(tune) {
  const step = RATE * 15 / tune.tempo, size = Math.round(tune.bars * STEPS * step), out = new Float32Array(size), end = tune.bars * STEPS;
  for (const { voice, volume, notes, mute } of tune.tracks) if (!mute) for (const [at, n, long] of notes) if (at < end) {
    const from = Math.round(at * step), loud = volume / 100 * 0.35, held = Math.min(long, end - at) * step;
    if (voice === 'drums') { const f = drum(n, noise(n * 7919 + 1)), k = Math.min(size, RATE * 0.6); for (let i = 0; i < k; i++) out[(from + i) % size] += f(i / RATE) * loud * Math.min(1, (k - i) / 300) * 1.4; continue; }
    const f = WAVE[voice] || WAVE.triangle, hz = 440 * 2 ** ((n - 69) / 12), ring = voice === 'pluck' ? 0.35 : 0.06, k = Math.min(size, Math.round(held + ring * RATE)); let p = 0;
    for (let i = 0; i < k; i++) { p = (p + hz / RATE) % 1; const soft = Math.min(1, i / 80) * (i > held ? Math.max(0, 1 - (i - held) / (ring * RATE)) : 1) * (voice === 'pluck' ? Math.exp(-i / RATE * 5) * 1.3 : 0.75 + 0.25 * Math.exp(-i / RATE * 9)); out[(from + i) % size] += f(p) * loud * soft; }
  }
  let top = 0; for (const v of out) top = Math.max(top, Math.abs(v)); if (top > 0.98) for (let i = 0; i < size; i++) out[i] *= 0.98 / top; return out;
}
/** Numbers from -1 to 1 → the bytes of a WAV file. */
export function wavOf(all, rate = RATE) {
  const b = new Uint8Array(44 + all.length * 2), v = new DataView(b.buffer), say = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); say(0, 'RIFF'); v.setUint32(4, 36 + all.length * 2, true); say(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); say(36, 'data'); v.setUint32(40, all.length * 2, true);
  for (let i = 0; i < all.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, all[i])) * 32767), true); return b;
}
const base64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
/** A tune as a sound of the project. The notes stay with it, to change them later. */
export function tuneSound(tune) { const all = render(tune); return { data: base64(wavOf(all)), format: 'wav', rate: RATE, samples: all.length, tune }; }
/** What somebody else has written, made right or refused: notes can have names, and what is missing takes its normal value. */
export function readTune(t, no) {
  const D = newTune(), whole = (v, lo, hi, what) => Number.isInteger(v) && v >= lo && v <= hi ? v : no(`${what} is a whole number from ${lo} to ${hi}`), tempo = +(t.tempo ?? D.tempo), bars = whole(t.bars ?? D.bars, 1, MOST_BARS, 'bars'); if (!(tempo >= 40 && tempo <= 240)) no('tempo goes from 40 to 240'); if (!Array.isArray(t.tracks) || !t.tracks.length || t.tracks.length > 8) no('A tune has from 1 to 8 tracks');
  const drums = Object.fromEntries(Object.entries(DRUMS).map(([k, n]) => [n.toLowerCase(), +k]));
  return { tempo, bars, tracks: t.tracks.map(({ voice = 'square', volume = 60, notes, mute }) => ({ voice: Object.hasOwn(VOICES, voice) ? voice : no(`voice can be: ${Object.keys(VOICES).join(', ')}`), volume: Math.max(0, Math.min(100, +volume || 0)), ...(mute && { mute: true }), notes: (Array.isArray(notes) ? notes : no('Each track has notes: [[step, "C4", length], …]')).map(([at, n, long = 1]) => {
    const v = voice === 'drums' ? DRUMS[n] ? +n : drums[String(n).toLowerCase()] : noteOf(n); if (v == null) no(voice === 'drums' ? `"${n}" is not a drum: ${Object.keys(drums).join(', ')}` : `"${n}" is not a note from ${noteName(LOW)} to ${noteName(HIGH)}`); return [whole(at, 0, bars * STEPS - 1, 'The step of a note'), v, whole(long, 1, bars * STEPS, 'The length of a note')];
  }) })) };
}

// ---------------------------------------------------------------- in the game
/** Blocks that start the song number i (0: none). One that already plays goes on, so it can be called in every frame. */
export const musicTo = (i, volume) => [...(volume === undefined ? [] : [B.ifElse(B.not(B.eq(B.V('music volume'), volume)), [B.set('music volume', volume), B.stack('event_broadcast', { BROADCAST_INPUT: 'music volume' })])]), B.ifElse(B.not(B.eq(B.V('music'), i)), [B.set('music', i), B.stack('event_broadcast', { BROADCAST_INPUT: 'music' })])];
/** The sprite that plays the songs, one after the other for ever. */
export function musicSprite(songs, blank) {
  const M = B.V('music');
  return { sprite: { name: 'Music', vars: new Map(), costumes: [{ ...blank, name: 'empty' }], sounds: songs, procs: [], scripts: [
    // "stop other scripts" also stops the sound this sprite is waiting for, and no other one
    { op: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: ['music', 'm music'] }, body: [{ op: 'control_stop', i: {}, f: { STOP_OPTION: 'other scripts in sprite' }, mut: { tagName: 'mutation', children: [], hasnext: 'true' } }, B.stack('sound_setvolumeto', { VOLUME: B.V('music volume') }), B.until(B.eq(M, 0), [B.stack('sound_playuntildone', { SOUND_MENU: B.add(M, 0) })])] },
    { op: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: ['music volume', 'm music volume'] }, body: [B.stack('sound_setvolumeto', { VOLUME: B.V('music volume') })] }] },
  messages: ['music', 'music volume'], shared: ['music', 'music volume'] };
}
