// The start screen: recent projects, and new ones from a ready-made scene.
import { h, raw, icon, tr, menu, toast } from './dom.js';
import * as files from './files.js';
import * as autosave from './autosave.js';
import { openSettings } from './settings.js';
import { coinGame, blankGame, houseGame, arenaGame, lavaGame, villageGame } from '../engine/templates.js';
import { campGame } from '../engine/camp.js';
import { storyGame } from '../engine/story.js';
import { vaultGame, blankLevel } from '../sector/levels.js';

/** Every type of project and what it can start from: [key, name, what it is, what it shows, scene]. The last one is always the empty one. */
export const TYPES = {
  polygon: {
    label: 'Polygon 3D', icon: 'cube', text: 'Free camera, meshes, lights and fog. For platformers, racing and exploration.', start: [
      ['coin', 'Coin Island', 'A small platformer: run, jump and collect all the coins. The best one to look inside first.', ['Playable', 'Ramps', 'HUD'], coinGame],
      ['story', 'Story', 'A menu, a cutscene, a guide who walks along a path, and messages. Made without code.', ['Screens', 'Triggers', 'Day and night'], storyGame],
      ['camp', 'The Camp', 'A clearing in the woods with a fire that crackles, trees that are flat pictures and gems to find.', ['Sprites', '3D sound', 'Particles'], campGame],
      ['lava', 'Lava Temple', 'Rooms of brick and tiles around a pool of lava that moves.', ['Textures', 'Animated textures'], lavaGame],
      ['village', 'Villages', 'A long world loaded one village at a time, with people who walk around.', ['Characters', 'Prefabs', 'Zones'], villageGame],
      ['arena', 'Arena', 'Enemies that chase the player, and bullets to stop them.', ['Playable', 'Copies made in the game'], arenaGame],
      ['house', 'House', 'A house to walk through, with lamps whose light and shadows are baked at export.', ['Baked light', 'Interiors'], houseGame],
      ['blank', 'Blank scene', 'A floor, a sun and a camera. Everything else is yours.', [], blankGame]
    ]
  },
  sector: {
    label: 'Sector 3D', icon: 'rooms', text: 'Doom-style rooms with different heights, drawn on a map.', start: [
      ['vault', 'The Vault', 'A short level with everything Sector 3D has: demons, doors, buttons and an endless corridor.', ['Playable', 'Doors', 'Portals'], vaultGame],
      ['level', 'Blank level', 'One room and a player. Draw the others on the map.', [], blankLevel]
    ]
  }
};
export const blankOf = type => TYPES[type].start.at(-1)[4]();

const HOUR = 36e5, DAY = 24 * HOUR;
/** "5 minutes ago", "yesterday", or the date when it is more than a week. */
export function ago(at, now = Date.now()) {
  if (!at) return ''; const d = now - at, n = (v, w) => `${v} ${w}${v === 1 ? '' : 's'} ago`;
  if (d < 6e4) return 'just now'; if (d < HOUR) return n(Math.floor(d / 6e4), 'minute'); if (d < DAY) return n(Math.floor(d / HOUR), 'hour');
  if (d < 2 * DAY) return 'yesterday'; if (d < 7 * DAY) return n(Math.floor(d / DAY), 'day'); return new Date(at).toLocaleDateString([], { dateStyle: 'medium' });
}
const folder = p => p.split(/[\\/]/).slice(0, -1).join('\\');

let page = null; const chosen = { polygon: 'coin', sector: 'vault', recent: null }; let name = 'My Game', words = '';
/**
 * Show it. open(scene, path): start working on a scene; openPath(path); openFile(); load(text): a project dropped on the window.
 */
export function startScreen(app, acts) {
  const list = files.desktop ? files.recents() : []; page ||= list.length ? 'recent' : 'polygon'; if (page === 'recent' && !list.length) page = 'polygon';
  const nav = h('nav', { 'aria-label': 'Projects' }), cards = h('div.cards'), head = h('header'), info = h('section.about'), lost = h('div.lost', { hidden: true });
  const show = p => { page = p; draw(); };
  const tab = (k, ic, label, n) => h('button' + (page === k ? '.on' : ''), { 'aria-current': String(page === k), onclick: () => show(k) }, icon(ic), h('span.grow', {}, label), n ? h('small', {}, n) : null);
  const card = (key, on, img, title, sub, pick, go) => h('button.card' + (on ? '.on' : ''), { 'data-tpl': key, 'aria-pressed': String(on), onclick: pick, ondblclick: go }, h('span.pic', {}, img), h('b', {}, title), h('small', {}, sub));
  const picture = src => h('img', { src, alt: '', draggable: false }), none = ic => h('span.nopic', {}, icon(ic, 40));

  function draw() {
    nav.replaceChildren(...[list.length ? tab('recent', 'folder', 'Recent projects', list.length) : null, h('h4', {}, 'New project'), ...Object.entries(TYPES).map(([k, t]) => tab(k, t.icon, t.label))].filter(Boolean));
    if (page === 'recent') recent(); else fresh();
  }
  function fresh() {
    const T = TYPES[page], [key, title, text, tags, make] = T.start.find(([k]) => k === chosen[page]);
    const create = () => { const s = make(); s.name = name.trim() || 'My Game'; acts.open(s); };
    head.replaceChildren(h('div', {}, h('h1', {}, T.label), h('p', {}, T.text)));
    const at = cards.scrollTop; cards.replaceChildren(...T.start.map(([k, t, , g]) => card(k, k === key, picture(`/start/${k}.webp`), t, g.map(x => tr(x)).join(', ') || 'Empty', () => { chosen[page] = k; const typing = document.activeElement?.id; fresh(); (typing === 'pn' ? info.querySelector('#pn') : cards.querySelector('.on')).focus(); }, create))); cards.scrollTop = at;
    const field = h('input', { id: 'pn', value: name, spellcheck: false, oninput: () => { name = field.value; }, onkeydown: e => { if (e.key === 'Enter') create(); }, onfocus: () => field.select() });
    info.replaceChildren(h('div.pic', {}, picture(`/start/${key}.webp`)), h('h2', {}, title), h('p', {}, text), tags.length ? h('div.tags', {}, tags.map(t => h('span', {}, t))) : null, h('span.grow'),
      h('div.setup', {}, h('label', { htmlFor: 'pn' }, 'Project name', field), h('button.btn.primary', { onclick: create }, icon('plus'), 'Create project')));
  }
  function recent() {
    const has = r => `${r.name} ${r.path}`.toLowerCase().includes(words.toLowerCase()), found = list.filter(has); if (!found.some(r => r.path === chosen.recent)) chosen.recent = found[0]?.path;
    const find = h('input', { type: 'search', placeholder: 'Search your projects', 'aria-label': 'Search your projects', value: words, oninput: () => { words = find.value; recent(); const f = head.querySelector('input'); f.focus(); f.setSelectionRange(words.length, words.length); } });
    head.replaceChildren(h('h1', {}, 'Recent projects'), h('div.search', {}, icon('search', 14), find));
    const more = (r, x, y) => menu(x, y, [{ label: 'Open', icon: 'folder', run: () => acts.openPath(r.path) }, { label: 'Remove from this list', icon: 'x', run: () => forget(r) }]);
    const pic = r => r.pic ? picture(r.pic) : none(TYPES[r.type]?.icon || 'cube');
    cards.replaceChildren(...found.map(r => { const c = card(r.path, r.path === chosen.recent, pic(r), raw(r.name), `${TYPES[r.type] ? TYPES[r.type].label + ', ' : ''}${ago(r.at)}`, () => { chosen.recent = r.path; recent(); cards.querySelector('.on').focus(); }, () => acts.openPath(r.path)); c.title = r.path; c.oncontextmenu = e => { e.preventDefault(); more(r, e.clientX, e.clientY); }; return c; }), found.length ? '' : h('p.dim', {}, 'No project has this name.'));
    const r = found.find(q => q.path === chosen.recent); info.hidden = !r; if (!r) return;
    const facts = [['Type', TYPES[r.type]?.label], ['Levels', r.levels > 1 ? r.levels : null], [r.type === 'sector' ? 'Rooms' : 'Objects', r.size], ['Saved', r.at ? new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : null], ['Folder', folder(r.path)]].filter(([, v]) => v);
    info.replaceChildren(h('div.pic', {}, pic(r)), h('h2', {}, raw(r.name)), h('dl', {}, facts.map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])), h('span.grow'),
      h('div.go', {}, h('button.btn', { title: 'The file is not deleted', onclick: () => forget(r) }, 'Remove from list'), h('button.btn.primary', { onclick: () => acts.openPath(r.path) }, 'Open project')));
  }
  const forget = r => { files.forget(r.path); startScreen(app, acts); };

  autosave.kept().then(k => {
    if (!k) return; lost.hidden = false;
    lost.replaceChildren(icon('save', 20), h('div.grow', {}, h('b', {}, `${k.name} was not saved`), h('small', {}, `Atera kept a copy, ${ago(k.at)}.`)), h('button.btn', { onclick: () => { autosave.drop(); lost.hidden = true; } }, 'Discard'), h('button.btn.primary', { onclick: () => acts.recover(k) }, 'Recover'));
  });
  const side = h('aside', {}, h('div.brand', {}, h('img', { src: '/icon.svg', alt: '' }), h('div', {}, 'Atera', h('small', {}, '3D games for Scratch'))), nav, h('button.btn', { onclick: acts.openFile }, icon('folder'), 'Open project…'), h('button.btn.learn', { onclick: () => { const s = blankOf(page === 'sector' ? 'sector' : 'polygon'); s.name = 'Tutorial'; acts.teach(s); }, title: 'A small game in ten minutes, one step at a time' }, icon('play'), 'Guided tutorial'), h('span.grow'),
    h('button.quiet', { onclick: () => openSettings() }, icon('tune'), 'Editor Settings'), h('button.quiet', { onclick: () => openSettings('Shortcuts') }, icon('code'), 'Keyboard shortcuts'));
  const root = h('div.home', { ondragover: e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); root.classList.add('over'); } }, ondragleave: e => { if (!root.contains(e.relatedTarget)) root.classList.remove('over'); }, ondrop: async e => {
    e.preventDefault(); root.classList.remove('over'); const f = [...e.dataTransfer.files].find(q => /\.atera$/i.test(q.name)); if (f) acts.load(await f.text()); else toast('Drop a project here: its name ends in .atera', true);
  } }, side, h('main', {}, lost, head, cards), info);
  // the arrows go from one card to the next, Enter opens it
  cards.addEventListener('keydown', e => {
    const all = [...cards.querySelectorAll('.card')], i = all.indexOf(document.activeElement); if (i < 0) return; if (e.key === 'Enter') { e.preventDefault(); return all[i].ondblclick ? all[i].ondblclick() : all[i].dispatchEvent(new MouseEvent('dblclick')); }
    const across = all.filter(c => c.offsetTop === all[0].offsetTop).length, to = i + ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[e.key] || 0); if (to !== i && all[to]) { e.preventDefault(); all[to].click(); }
  });
  app.replaceChildren(root); draw();
}

/** A small picture of what is on the canvas, for the list of recent projects. */
export function smallPicture(canvas) {
  try { const c = document.createElement('canvas'), W = c.width = 320, H = c.height = 200, k = Math.max(W / canvas.width, H / canvas.height), w = canvas.width * k, q = canvas.height * k; c.getContext('2d').drawImage(canvas, (W - w) / 2, (H - q) / 2, w, q); return c.toDataURL('image/webp', 0.8); } catch { return null; }
}
