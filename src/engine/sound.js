// Sounds that come from a place: louder when the camera is near, and more on the left or on the right.
//
// In Scratch volume and direction belong to a sprite, not to a sound. So each sound that plays has a sprite of its own, a "voice", and the engine
// tells it 30 times a second how loud it is and from which side. When all the voices are busy the quietest one leaves its place, if the new sound is louder.
import * as B from '../compiler/ir.js';

export const NEW_SOUND = { name: '', loop: true, range: 20, volume: 100, start: 'auto' };
const MANY = 6, FEW = 3, LONG = 60; // voices; every voice has its own copy of the sounds in memory, so there are fewer when they are long
const shared = ['voO', 'voS', 'voL', 'voVol', 'voPan'];

/** How many voices a game needs: none if nothing in it plays from a place. */
export function voicesOf(scenes, sounds = {}) {
  const used = new Set(scenes.flatMap(s => s.objects.filter(o => o.sound?.name).map(o => o.sound.name))), code = scenes.flatMap(s => Object.values(s.assets?.scripts || {})).some(t => /\.\s*play\s*\(/.test(String(t)));
  if (!used.size && !code) return 0; const all = code ? Object.values(sounds) : [...used].map(n => sounds[n]).filter(Boolean); return all.reduce((t, s) => t + s.samples / s.rate, 0) > LONG ? FEW : MANY;
}
/** What each voice is doing. These lists stay as they are when the level changes. */
export const voiceLists = voices => Object.fromEntries([...shared, 'voE', 'voR', 'voG'].map(k => [k, new Array(voices).fill(0)]));
/** Lists of a level: the objects with a sound of their own. `number(name, object)`: which sound it is. */
export function soundLists(scene, voices, number) {
  const L = {}, own = voices ? scene.objects.map((o, i) => [o, i + 1]).filter(([o]) => o.sound?.name) : [], s = own.map(([o]) => ({ ...NEW_SOUND, ...o.sound }));
  L.seO = own.map(([, i]) => i); L.seS = own.map(([o]) => number(o.sound.name, o)); L.seR = s.map(s => Math.max(0.5, +s.range || 0)); L.seG = s.map(s => Math.max(0, Math.min(100, +s.volume))); L.seL = s.map(s => s.loop ? 1 : 0); L.seV = own.map(() => 0);
  L.iSing = own.length ? scene.objects.map(o => o.sound?.name && o.sound.start !== 'wait' ? 1 : 0) : []; L.oSing = L.iSing.slice(); return { lists: L, consts: { VOICES: voices, SINGERS: own.length } };
}

const hears = (m, body) => ({ op: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: [m, 'm ' + m] }, body });
/** The sprites that play. `sounds`: only the ones that are played from a place, in the order of their numbers. */
export function voiceSprites(voices, sounds, blank) {
  const sprites = Array.from({ length: voices }, (_, i) => {
    const of = l => B.item(l, i + 1), play = B.stack('sound_playuntildone', { SOUND_MENU: B.add(of('voS'), 0) }), volume = B.stack('sound_setvolumeto', { VOLUME: of('voVol') });
    return { name: `Voice ${i + 1}`, vars: new Map(), costumes: [{ ...blank, name: 'empty' }], sounds, procs: [], scripts: [
      // "stop other scripts" also stops the sound this sprite is waiting for, and no other one
      hears(`voice ${i + 1}`, [{ op: 'control_stop', i: {}, f: { STOP_OPTION: 'other scripts in sprite' }, mut: { tagName: 'mutation', children: [], hasnext: 'true' } },
        B.ifElse(B.gt(of('voS'), 0), [volume, B.ifElse(B.eq(of('voL'), 1), [B.until(B.eq(of('voL'), 0), [play])], [play]), B.setItem('voO', i + 1, 0)])]),
      // one block each: after these blocks Scratch waits for the next frame
      hears('voices', [volume]), hears('voices', [B.stack('sound_seteffectto', { VALUE: of('voPan') }, { EFFECT: 'PAN' })])] };
  });
  return { sprites, shared, messages: ['voices', ...sprites.map((_, i) => `voice ${i + 1}`)] };
}

export const soundRuntime = String.raw`
let gain_ = 0, pan_ = 0, singer = 0;
/** How loud something at o is for the camera, 0 to loud, and from which side, -100 to 100. */
function hearing(o, range, loud) {
  const ax = $at(oX, o) - camX, ay = $at(oY, o) - camY, az = $at(oZ, o) - camZ, far_ = Math.sqrt(ax * ax + ay * ay + az * az);
  if (far_ < range) { gain_ = 1 - far_ / range; gain_ *= gain_ * loud; } else gain_ = 0;
  // what is very near is heard from both sides
  pan_ = (ax * $cos(camYaw) - az * $sin(camYaw)) * 85 / (far_ < 2 ? 2 : far_);
}
function hush(v) { $put(voO, v, 0); $put(voS, v, 0); $put(voL, v, 0); $put(voE, v, 0); $put(voVol, v, 0); $voice(v); }
/** Play sound s from object o. e: which of the objects with a sound of their own it is, or 0. */
function soundFrom(o, s, range, loud, e) {
  hearing(o, range, loud);
  if (gain_ > 0.5) {
    let v = 0, low = gain_ * 0.8;
    for (let i = 1; i <= VOICES; i++) {
      if ($at(voO, i) == 0) { low = -1; v = i; }
      else if ($at(voVol, i) < low) { low = $at(voVol, i); v = i; }
    }
    if (v > 0) {
      $put(voO, v, o); $put(voS, v, s); $put(voR, v, range); $put(voG, v, loud); $put(voE, v, e); $put(voVol, v, gain_); $put(voPan, v, pan_);
      if (e > 0) { $put(seV, e, v); $put(voL, v, $at(seL, e)); } else $put(voL, v, 0);
      $voice(v);
    }
  }
}
function soundReset() {
  for (let i = 1; i <= VOICES; i++) if ($at(voO, i) > 0) hush(i);
  for (let i = 1; i <= SINGERS; i++) { const o = $at(seO, i); $put(oSing, o, $at(iSing, o)); $put(seV, i, 0); }
}
function soundsOff() {
  for (let i = 1; i <= VOICES; i++) if ($at(voO, i) > 0) hush(i);
  for (let i = 1; i <= SINGERS; i++) $put(oSing, $at(seO, i), 0);
}
/** Every frame: where the sounds are now. Objects with a sound of their own are looked at a few at a time. */
function hear() {
  let on = 0;
  for (let i = 1; i <= VOICES; i++) {
    const o = $at(voO, i);
    if (o > 0) {
      hearing(o, $at(voR, i), $at(voG, i));
      let quiet = 0;
      if ($at(voE, i) > 0) if (gain_ == 0 || $at(oVis, o) == 0) quiet = 1; else if ($at(voL, i)) if ($at(oSing, o) == 0) quiet = 1;
      if (quiet) hush(i); else { on = 1; $put(voVol, i, gain_); $put(voPan, i, pan_); }
    }
  }
  if (on) $voices();
  if (SINGERS) $repeat(SINGERS < 4 ? SINGERS : 4, () => {
    singer += 1;
    if (singer > SINGERS) singer = 1;
    const o = $at(seO, singer), v = $at(seV, singer);
    if ($at(oSing, o)) if ($at(oVis, o)) {
      let busy = 0;
      if (v > 0) if ($at(voO, v) > 0) if ($at(voE, v) == singer) busy = 1;
      if (busy == 0) { soundFrom(o, $at(seS, singer), $at(seR, singer), $at(seG, singer), singer); if ($at(seL, singer) == 0) $put(oSing, o, 0); }
    }
  });
}
`;
