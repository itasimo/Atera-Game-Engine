// Editor Settings (how the editor behaves, not the game) and the list of the keyboard shortcuts.
import { h, num, dialog } from './dom.js';
import { prefs, setPrefs, range, DEFAULTS } from './prefs.js';
import { desktop } from './files.js';

const steps = (l, unit = '') => l.map(v => [v, v + unit]);
export const STEPS = { snapMove: [0.05, 0.1, 0.25, 0.5, 1, 2], snapTurn: [5, 10, 15, 30, 45, 90], snapSize: [0.05, 0.1, 0.25, 0.5, 1], snapMap: [0.1, 0.25, 0.5, 1, 2] };
const GROUPS = [
  ['General', [
    desktop && ['zoom', 'Size of the interface', 'Makes text and buttons bigger or smaller.', steps([80, 90, 100, 110, 125, 150], '%')],
    desktop && ['reopen', 'Open the last project at start', 'Skips the start screen, unless there is something not saved to recover.'],
    desktop && ['saveEvery', 'Save the file by itself', 'Only for projects that already have a file.', [[0, 'Never'], [1, 'Every minute'], [5, 'Every 5 minutes'], [10, 'Every 10 minutes']]],
    ['copyEvery', 'Copy for emergencies', 'If Atera closes by accident, the start screen offers this copy.', [[5, 'Every 5 seconds'], [20, 'Every 20 seconds'], [60, 'Every minute']]],
    ['steps', 'First steps', 'The short guide in the corner of the viewport.']
  ].filter(Boolean)],
  ['Viewport', [
    ['flySpeed', 'Flying speed', 'Units a second with W A S D. Shift is almost three times as fast.', { step: 1 }],
    ['look', 'Mouse sensitivity', 'How much the view turns.', { step: 0.1 }],
    ['invert', 'Invert up and down', 'Moving the mouse up looks down.'],
    ['wheel', 'Wheel speed', 'How far one notch of the wheel moves.', { step: 0.25 }],
    ['grid', 'Grid', 'Lines on the ground, or on the map.'],
    ['snapMove', 'Snap: move', 'The magnet in the toolbar turns snapping on and off.', { step: 0.05 }],
    ['snapTurn', 'Snap: rotate', 'In degrees.', { step: 5 }],
    ['snapSize', 'Snap: scale', '', { step: 0.05 }],
    ['snapMap', 'Snap: map', 'For the rooms and things of Sector 3D.', { step: 0.1 }]
  ]],
  ['Code', [
    ['font', 'Text size', 'In pixels.', { step: 0.5 }],
    ['wrap', 'Wrap long lines', 'Long lines continue below instead of going out of the window.'],
    ['reference', 'Show the language beside the code', 'The list of what AteraScript has, with a search.']
  ]],
  ['Play', [
    ['volume', 'Volume while testing', 'From 0 to 100. The exported game does not change.', { step: 5 }],
    ['meter', 'Show frames and time', 'Below 33 ms a game keeps 30 FPS on this computer.']
  ]]
];
export const PAGES = [...GROUPS.map(g => g[0]), 'Shortcuts'];

const keys = sector => [
  ['Everywhere', [['Ctrl+P', 'Find a command, an object or a script'], ['Ctrl+,', 'Editor Settings'], ['F1', 'This list'], ['Alt+P', 'Play, and stop'], ['Esc', 'Stop playing'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+O', 'Open a project'], ['Ctrl+E', 'Export to Scratch'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo'], ['Ctrl+B', 'Show or hide the panel below'], ['Ctrl+Shift+B', 'Show or hide the panel on the right']]],
  ['Objects', [['Ctrl+C, Ctrl+V', 'Copy, paste'], ['Ctrl+D', 'Duplicate'], ['Del', 'Delete'], ['Ctrl+A', 'Select all'], ['Ctrl+click', 'Add to the selection'], ...(sector ? [] : [['Ctrl+G', 'Group'], ['Ctrl+Shift+G', 'Ungroup']])]],
  sector ? ['Map', [['W', 'Select and move'], ['R', 'Draw a room'], ['C', 'Draw a room corner by corner'], ['P', 'Join two walls with a portal'], ['F', 'Show the selection, or everything'], ['Right mouse', 'Move the map'], ['Wheel', 'Zoom']]]
    : ['Viewport', [['Right mouse + W A S D', 'Fly; Q and E go down and up, Shift is faster'], ['Middle mouse', 'Move sideways'], ['Wheel', 'Forward and back'], ['Alt + left mouse', 'Turn around the selection'], ['W, E, R', 'Move, rotate, scale'], ['F', 'Go to the selection']]]
];
const shortcuts = sector => h('div.keys', {}, keys(sector).map(([g, l]) => h('div', {}, h('h4', {}, g), l.map(([k, t]) => h('div.key', {}, h('span', {}, t), h('kbd', {}, k))))));

function control([k, label, , how]) {
  if (Array.isArray(how)) { const l = how.some(([v]) => v === prefs[k]) ? how : [[prefs[k], String(prefs[k])], ...how], s = h('select', { 'aria-label': label, onchange: () => setPrefs({ [k]: +s.value }) }, l.map(([v, t]) => h('option', { value: v }, t))); s.value = prefs[k]; return s; }
  return how ? num(prefs[k], v => setPrefs({ [k]: v }), { ...how, ...range(k), label }) : h('input', { type: 'checkbox', checked: prefs[k], 'aria-label': label, onchange: e => setPrefs({ [k]: e.target.checked }) });
}
export function openSettings(page = 'General', sector = false) {
  const nav = h('nav'), body = h('div.prefs');
  const show = p => {
    page = p; nav.replaceChildren(...PAGES.map(n => h('button' + (n === p ? '.on' : ''), { 'aria-current': String(n === p), onclick: () => show(n) }, n)));
    const g = GROUPS.find(q => q[0] === p); if (!g) return body.replaceChildren(shortcuts(sector));
    const own = Object.fromEntries(g[1].map(([k]) => [k, DEFAULTS[k]]));
    body.replaceChildren(...g[1].map(r => h('label.pref', {}, h('span', {}, h('b', {}, r[1]), r[2] ? h('small', {}, r[2]) : null), control(r))), h('div.row', {}, h('button.btn', { onclick: () => { setPrefs(own); show(p); } }, 'Back to normal')));
  };
  show(page); const d = dialog('Editor Settings', h('div.setbox', {}, nav, body), ['Close']); nav.querySelector('.on').focus(); return d;
}
