// Editor Settings (how the editor behaves, not the game) and the list of the keyboard shortcuts.
import { h, num, dialog, icon } from './dom.js';
import { prefs, setPrefs, range, DEFAULTS } from './prefs.js';
import { LANGUAGES, tr } from './words.js';
import { desktop } from './files.js';
import { KEY as MCP, claudeCode, configOf, status } from './mcp.js';

const steps = (l, unit = '') => l.map(v => [v, v + unit]);
export const STEPS = { snapMove: [0.05, 0.1, 0.25, 0.5, 1, 2], snapTurn: [5, 10, 15, 30, 45, 90], snapSize: [0.05, 0.1, 0.25, 0.5, 1], snapMap: [0.1, 0.25, 0.5, 1, 2] };
const GROUPS = [
  ['General', [
    ['language', 'Language', 'Of the editor. AteraScript, its documents and its errors are in English.', [['auto', 'The one of the computer'], ...Object.entries(LANGUAGES).map(([k, [n]]) => [k, n])]],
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
export const PAGES = [...GROUPS.map(g => g[0]), 'MCP', 'Shortcuts'];

const keys = sector => [
  ['Everywhere', [['Ctrl+P', 'Find a command, an object or a script'], ['Ctrl+,', 'Editor Settings'], ['F1', 'This list'], ['Alt+P', 'Play, and stop'], ['Esc', 'Stop playing'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+O', 'Open a project'], ['Ctrl+E', 'Export to Scratch'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo'], ['Ctrl+B', 'Show or hide the panel below'], ['Ctrl+Shift+B', 'Show or hide the panel on the right']]],
  ['While playing', [['F6', 'Pause, and go on'], ['F7', 'One frame, when paused']]],
  ['Code', [['Tab', 'Take the completion'], ['F12 or Ctrl+click', 'Go to where it is declared'], ['Shift+F12', 'Everywhere it is used'], ['F2', 'Rename it in all the scripts'], ['Ctrl+Shift+F', 'Search in all the scripts'], ['Ctrl+F', 'Search in this script'], ['Ctrl+/', 'Turn lines into comments, and back']]],
  ['Objects', [['Ctrl+C, Ctrl+V', 'Copy, paste'], ['Ctrl+D', 'Duplicate'], ['Del', 'Delete'], ['Ctrl+A', 'Select all'], ['Ctrl+click', 'Add to the selection'], ...(sector ? [] : [['Ctrl+G', 'Group'], ['Ctrl+Shift+G', 'Ungroup']])]],
  sector ? ['Map', [['W', 'Select and move'], ['R', 'Draw a room'], ['C', 'Draw a room corner by corner'], ['P', 'Join two walls with a portal'], ['F', 'Show the selection, or everything'], ['Right mouse', 'Move the map'], ['Wheel', 'Zoom']]]
    : ['Viewport', [['Right mouse + W A S D', 'Fly; Q and E go down and up, Shift is faster'], ['Middle mouse', 'Move sideways'], ['Wheel', 'Forward and back'], ['Alt + left mouse', 'Turn around the selection'], ['W, E, R', 'Move, rotate, scale'], ['F', 'Go to the selection']]]
];
const shortcuts = sector => h('div.keys', {}, keys(sector).map(([g, l]) => h('div', {}, h('h4', {}, g), l.map(([k, t]) => h('div.key', {}, h('span', {}, t), h('kbd', {}, k))))));

/** How to connect an AI assistant to the MCP server. Nothing here changes other programs: it only gives the text to copy. */
function mcpPage() {
  const box = h('div'), path = h('input.field', { value: localStorage[MCP] || '', placeholder: 'C:/…/Atera-Game-Engine/mcp/server.mjs', spellcheck: false, 'aria-label': 'Where the server is', onchange: () => { const v = path.value.trim().replace(/^"|"$/g, ''); if (v) localStorage[MCP] = v; else delete localStorage[MCP]; fill(); } });
  const copy = (title, hint, text) => { const b = h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(text); b.textContent = tr('Copied'); } catch { getSelection().selectAllChildren(pre); b.textContent = tr('Press Ctrl+C'); } setTimeout(() => { b.textContent = 'Copy'; }, 1800); } }, 'Copy'), pre = h('pre.paste', {}, text); return h('div.mcp', {}, h('div.row', {}, h('b', {}, title), h('span.grow'), b), h('small', {}, hint), pre); };
  async function fill() {
    const s = await status(localStorage[MCP]); if (s.path && !localStorage[MCP]) path.value = s.path; const p = s.path || path.value || 'C:/path/to/Atera-Game-Engine/mcp/server.mjs';
    const say = (ok, text) => h('div.row' + (ok === false ? '.warn' : ''), {}, icon(ok === false ? 'x' : ok ? 'check' : 'gear'), text);
    box.replaceChildren(...(desktop ? [say(!!s.path, s.path ? 'The server was found.' : 'The server is not there. Install Atera again, or write where mcp/server.mjs is.'), say(!!s.node, s.node ? 'Node.js ' + s.node + ' is installed.' : 'Node.js was not found. Install it from nodejs.org, then open Atera again.')] : [say(null, 'In a browser the server cannot be looked for: write its path above.')]),
      copy('Claude Code', 'Run this once in a terminal, in any folder.', claudeCode(p)), copy('Claude Desktop and other programs', 'Add this to their file of MCP servers (in Claude Desktop: Settings > Developer > Edit Config), then open the program again.', configOf(p)));
  }
  fill();
  return [h('p.hint', {}, 'With this server an AI assistant can make and change your projects: add objects, write scripts, look at the scene, play the game and export it. It works on .atera files on this computer, and starts only when the assistant needs it.'), h('label.pref.wide', {}, h('span', {}, h('b', {}, 'Where the server is'), h('small', {}, 'Empty: Atera looks for it by itself.')), path), box,
    h('p.hint', {}, 'Save here before you ask for something. When the file changes, the editor shows the new version within a couple of seconds, and Undo goes back.')];
}
function control([k, label, , how]) {
  if (Array.isArray(how)) { const l = how.some(([v]) => v === prefs[k]) ? how : [[prefs[k], String(prefs[k])], ...how], s = h('select', { 'aria-label': label, onchange: () => setPrefs({ [k]: typeof prefs[k] === 'number' ? +s.value : s.value }) }, l.map(([v, t]) => h('option', { value: v }, t))); s.value = prefs[k]; return s; }
  return how ? num(prefs[k], v => setPrefs({ [k]: v }), { ...how, ...range(k), label }) : h('input', { type: 'checkbox', checked: prefs[k], 'aria-label': label, onchange: e => setPrefs({ [k]: e.target.checked }) });
}
export function openSettings(page = 'General', sector = false) {
  const nav = h('nav'), body = h('div.prefs');
  const show = p => {
    page = p; nav.replaceChildren(...PAGES.map(n => h('button' + (n === p ? '.on' : ''), { 'aria-current': String(n === p), onclick: () => show(n) }, n)));
    const g = GROUPS.find(q => q[0] === p); if (!g) return body.replaceChildren(...(p === 'MCP' ? mcpPage() : [shortcuts(sector)]));
    const own = Object.fromEntries(g[1].map(([k]) => [k, DEFAULTS[k]]));
    body.replaceChildren(...g[1].map(r => h('label.pref', {}, h('span', {}, h('b', {}, r[1]), r[2] ? h('small', {}, r[2]) : null), control(r))), h('div.row', {}, h('button.btn', { onclick: () => { setPrefs(own); show(p); } }, 'Back to normal')));
  };
  show(page); const d = dialog('Editor Settings', h('div.setbox', {}, nav, body), ['Close']); nav.querySelector('.on').focus(); return d;
}
