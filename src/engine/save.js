// What stays after the game is closed: codes that the player writes down, and cloud variables of Scratch.
//
// A code has only digits: three to check it, then the numbers. A whole number is how many digits it has and the digits; a 0 before
// it announces a sign or two decimals (01 negative, 02 decimals, 03 both). 12 is "212", so codes stay short.
//
// The leaderboard is one cloud variable, "☁ top 5": a 1, then five times 8 digits of score and 20 characters of name, two digits
// each. That is 241 of the 256 digits that Scratch allows. Two of them cannot be compared with "=": Scratch would turn them into
// numbers and lose the last digits, so an x goes in front.
import * as B from '../compiler/ir.js';

export const BOARD = 'cloud.top 5', PLACES = 5;
export const SAVE_LISTS = { nameChars: [...'abcdefghijklmnopqrstuvwxyz0123456789_-'], topN: Array(PLACES).fill(''), topS: Array(PLACES).fill(-1) };

export const saveRuntime = `
let packed = '', boardSeen = '';
function packNum(v) {
  let r = Math.round(v), flag = 0;
  if (Math.abs(v - r) > 0.001) { r = Math.round(v * 100); flag = 2; }
  if (r < 0) { r = 0 - r; flag += 1; }
  if (r > 999999999) r = 999999999;
  if (flag > 0) packed = \`\${packed}0\${flag}\`;
  packed = \`\${packed}\${$len(r)}\${r}\`;
}
/** From 100 to 999: a wrong or swapped digit changes it. */
function packSum() {
  let s = 7;
  for (let i = 1; i <= $len(packed); i++) s = (s * 31 + $letter(packed, i) * 1 + 1) % 900;
  return s + 100;
}
function packEnd() { const s = packSum(); packed = \`\${s}\${packed}\`; }
/** Leaves the numbers of a code in packed. Spaces do not matter. */
function unpack(code) {
  let head = '', n = 0;
  packed = '';
  for (let i = 1; i <= $len(code); i++) if ($indexOf(nameChars, $letter(code, i)) > 26) {
    n += 1;
    if (n < 4) head = \`\${head}\${$letter(code, i)}\`; else packed = \`\${packed}\${$letter(code, i)}\`;
  }
  if (n < 5) return 0;
  const s = packSum();
  if (s == head * 1) return 1;
  return 0;
}
function readPacked(code, n) {
  const ok = unpack(code);
  if (ok == 0) return 0;
  let i = 1, flag = 0, c = 0, v = '';
  for (let k = 1; k <= n; k++) {
    if (i > $len(packed)) return 0;
    flag = 0; c = $letter(packed, i) * 1;
    if (c == 0) { flag = $letter(packed, i + 1) * 1; i += 2; c = $letter(packed, i) * 1; }
    v = '';
    for (let j = 1; j <= c; j++) v = \`\${v}\${$letter(packed, i + j)}\`;
    i += c + 1;
  }
  let r = v * 1;
  if (flag > 1) { r = r / 100; flag -= 2; }
  if (flag == 1) r = 0 - r;
  return r;
}
/** The names and scores of the cloud variable in topN and topS, when it has changed. */
function boardRead() {
  if (!(\`x\${board}\` == \`x\${boardSeen}\`)) {
    boardSeen = board;
    let p = 1, s = '', c = 0;
    for (let e = 1; e <= ${PLACES}; e++) {
      s = '';
      for (let j = 1; j <= 8; j++) s = \`\${s}\${$letter(board, p + j)}\`;
      $put(topS, e, s * 2 / 2); // without the zeros in front
      s = ''; p += 8;
      for (let j = 1; j <= 20; j++) {
        c = \`\${$letter(board, p + 1)}\${$letter(board, p + 2)}\` * 1;
        if (c > 10) s = \`\${s}\${$at(nameChars, c - 10)}\`;
        p += 2;
      }
      $put(topN, e, s);
      if ($len(s) == 0) $put(topS, e, -1);
    }
  }
}
function boardName(n) { boardRead(); return $at(topN, n); }
function boardScore(n) { boardRead(); if ($at(topS, n) > 0) return $at(topS, n); return 0; }
/** Only the best score of each player stays. */
function boardSend(score, who) {
  if ($len(who) == 0) return 0;
  boardRead();
  let v = Math.round(score), at = 0;
  if (v < 0) v = 0;
  if (v > 99999999) v = 99999999;
  for (let i = 1; i <= ${PLACES}; i++) if (\`x\${$at(topN, i)}\` == \`x\${who}\`) at = i;
  if (at > 0) { if ($at(topS, at) >= v) return 0; }
  else { at = ${PLACES}; if ($at(topS, at) >= v) return 0; }
  $until(at == 1 || $at(topS, at - 1) >= v, () => { $put(topS, at, $at(topS, at - 1)); $put(topN, at, $at(topN, at - 1)); at -= 1; });
  $put(topS, at, v); $put(topN, at, who);
  let out = '1', c = 0, s = 0;
  for (let e = 1; e <= ${PLACES}; e++) {
    s = $at(topS, e);
    if (s < 0) s = 0;
    s += 100000000;
    for (let j = 2; j <= 9; j++) out = \`\${out}\${$letter(s, j)}\`;
    for (let j = 1; j <= 20; j++) {
      c = 0;
      if (j <= $len($at(topN, e))) c = $indexOf(nameChars, $letter($at(topN, e), j)) + 10;
      if (c < 10) out = \`\${out}00\`; else out = \`\${out}\${c}\`;
    }
  }
  board = out; // read again at the next look: names come back in small letters for everybody
  return 1;
}
`;

/** Functions for scripts. `rt` calls an engine function, `ir` wraps blocks as an argument. */
export function saveApi(rt, ir) {
  const pack = rt('packNum'), end = rt('packEnd'), read = rt('readPacked'), check = rt('unpack'), name = rt('boardName'), points = rt('boardScore'), send = rt('boardSend');
  const place = (cx, a, n, what) => { if (a.length !== 1) cx.fail(`${what}() needs a place, from 1 to ${PLACES}`, n); return a; };
  return {
    saveCode: { type: 'str', fn(cx, a, n) { if (!a.length || a.length > 20) cx.fail('saveCode() needs from 1 to 20 numbers: saveCode(level, game.coins)', n); for (const x of a) if (cx.isStr(x)) cx.fail('A code can only keep numbers', x); const v = cx.many(a), p = cx.slot(cx.globals.get('packed')); cx.emit(B.set(p, '')); for (const x of v) pack.fn(cx, [ir(x)], n, false); end.fn(cx, [], n, false); return cx.spill(B.V(p)); } },
    readCode: { type: 'num', fn(cx, a, n) { if (a.length !== 2) cx.fail('readCode() needs the code and which number you want: readCode(code, 1)', n); return read.fn(cx, a, n, true); } },
    validCode: { type: 'bool', fn(cx, a, n) { if (a.length !== 1) cx.fail('validCode() needs a code', n); return B.eq(check.fn(cx, a, n, true), 1); } },
    // the bubble of a sprite that is shown would be used for the question: hidden, the question is in the box
    ask: { type: 'str', fn(cx, a, n) { if (a.length !== 1) cx.fail('ask() needs the question: ask("Your code?")', n); const q = cx.expr(a[0]); cx.emit(B.stack('looks_hide')); cx.emit(B.stack('sensing_askandwait', { QUESTION: q })); cx.emit(B.stack('looks_show')); return cx.spill(B.reporter('sensing_answer', {}, {})); } },
    submitScore: { type: 'bool', fn(cx, a, n) { if (a.length !== 1) cx.fail('submitScore() needs the score', n); return B.eq(send.fn(cx, [a[0], ir(B.reporter('sensing_username', {}, {}))], n, true), 1); } },
    topName: { type: 'str', fn: (cx, a, n) => name.fn(cx, place(cx, a, n, 'topName'), n, true) },
    topScore: { type: 'num', fn: (cx, a, n) => points.fn(cx, place(cx, a, n, 'topScore'), n, true) }
  };
}
