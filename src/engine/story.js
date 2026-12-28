// An example with a story: a menu, a loading screen, day and night, somebody who shows the way when you come near, a lamp that changes
// color, and characters whose animations are chosen by a state machine. All of it is set in the editor; the only script moves the player.
import { character, CHARACTER } from './character.js';
import { newMachine } from './components.js';
import { villageGame } from './templates.js';

/** The script of a character without the animations: its state machine chooses them. */
export const MOVER = CHARACTER.replace('// Walks with', '// The States page chooses its animations.\n// Walks with').replace(/\n  \/\/ the second number[^]*?(?=\n  camera\.follow)/, '');
const part = (type, name, x, y, w, h, extra) => ({ id: 'u' + name.replace(/\W/g, ''), type, name, x, y, w, h, ...extra });
export function storyGame() {
  const g = villageGame(); let n = 5000; const id = () => 'o' + (++n), text = { font: 'Sans Serif', color: '#ffffff', align: 'center' }, player = g.objects.find(o => o.name === 'Player'); player.scripts = [{ asset: 'Player.as', props: {} }]; player.machine = newMachine(player);
  const guide = character(id, { name: 'Guide', pos: [8, 0.9, -4.2], shirt: '#8a5ad0', trousers: '#33304a', script: null }), [who] = guide; who.ry = -90; who.machine = newMachine(who);
  who.motion = { type: 'path', start: 'wait', points: [[7, 0, -0.8], [15, 0, 0.4], [24, 0, -0.6], [33, 0, -1.4]], speed: 3.4, mode: 'once', smooth: true, face: true, then: [{ do: 'screen', screen: 'Words', on: false }, { do: 'screen', screen: 'Here', on: true }, { do: 'wait', seconds: 5 }, { do: 'screen', screen: 'Here', on: false }] };
  const box = (name, x, trigger) => ({ ...structuredClone(who), id: id(), name, x, y: 1.5, z: -5, ry: 0, sx: 4, sy: 3, sz: 6, color: '#7dff6a', mobility: 'static', motion: undefined, machine: undefined, clips: undefined, trigger });
  const lamp = { ...structuredClone(who), id: id(), name: 'Beacon', mesh: 'sphere', x: 9, y: 2.6, z: -8.5, ry: 0, sx: 0.8, sy: 0.8, sz: 0.8, color: '#ff6a4a', glow: true, castShadow: false, mobility: 'static', motion: { type: 'bob', axis: 'y', height: 0.25, seconds: 3 }, colors: { list: ['#ff6a4a', '#ffd24a', '#5ad0ff'], every: 40, smooth: true }, machine: undefined, clips: undefined };
  const objects = [...g.objects.filter(o => o.name !== 'Game'), ...guide, box('Meeting', 5, { who: 'Player', once: true, actions: [{ do: 'screen', screen: 'Words', on: true }, { do: 'motion', target: who.id, on: true }] }), box('Arrival', 44, { who: 'Player', once: true, actions: [{ do: 'message', name: 'arrived' }] }), lamp].map(o => JSON.parse(JSON.stringify(o)));
  const panel = [part('box', 'Back', 0, -128, 440, 70, { fill: '#12161e', radius: 10, clear: 12, enter: 'rise' }), part('text', 'Who', -110, -107, 200, 22, { ...text, text: 'Guide', size: 15, color: '#ffd36a', align: 'left' })];
  return {
    ...g, name: 'Story', objects, settings: { ...g.settings, sky: { ...g.settings.sky, cycle: { on: true, seconds: 120, list: ['Dawn', 'Day', 'Sunset', 'Night'], start: 1 } } },
    world: { render: { ...g.settings.render }, loading: { screen: 'Loading', seconds: 1.5 }, intro: '', scripts: [{ asset: 'World.as', props: {} }] },
    screens: [
      { id: 's1', name: 'Menu', show: 'start', key: '', pause: true, alone: true, items: [part('box', 'Shade', 0, 0, 480, 360, { fill: '#0c1424', radius: 0, clear: 45 }), part('text', 'Title', 0, 85, 440, 60, { ...text, font: 'Marker', text: 'The Three Villages', size: 40, enter: 'drop' }), part('button', 'Play', 0, -15, 150, 42, { ...text, text: 'Play', size: 20, fill: '#2f7fd8', radius: 10, enter: 'rise', key: 'space', actions: [{ do: 'screen', screen: 'Menu', on: false }] }), part('text', 'Keys', 0, -85, 420, 40, { ...text, text: 'W A S D to walk, E to run, space to jump\nP to pause', size: 14, color: '#c8d4e6' })] },
      { id: 's2', name: 'HUD', show: 'level', key: '', pause: false, alone: false, items: [part('box', 'Panel', -170, 158, 124, 26, { fill: '#12161e', radius: 8, clear: 40 }), part('text', 'Goal', -170, 158, 120, 20, { ...text, text: '{game.found} of 1 found', size: 13 })] },
      { id: 's3', name: 'Pause', show: 'script', key: 'p', pause: true, alone: false, items: [part('box', 'Back2', 0, 0, 230, 120, { fill: '#12161e', radius: 12, clear: 10, enter: 'pop' }), part('text', 'Paused', 0, 28, 200, 34, { ...text, text: 'Paused', size: 26 }), part('button', 'Continue', 0, -22, 140, 36, { ...text, text: 'Continue', size: 17, fill: '#2f7fd8', radius: 8, actions: [{ do: 'screen', screen: 'Pause', on: false }] })] },
      { id: 's4', name: 'Words', show: 'script', key: '', pause: false, alone: false, items: [...panel, part('text', 'Line', 0, -134, 420, 30, { ...text, text: 'Hello! Come, I will show you the next village.', size: 17, align: 'left' })] },
      { id: 's5', name: 'Here', show: 'script', key: '', pause: false, alone: false, items: [...panel, part('text', 'Line', 0, -134, 420, 30, { ...text, text: 'Here we are. The windmill is just ahead.', size: 17, align: 'left' })].map(p => ({ ...p, id: p.id + '5' })) },
      { id: 's6', name: 'Loading', show: 'script', key: '', pause: false, alone: false, items: [part('box', 'Dark', 0, 0, 480, 360, { fill: '#10141c', radius: 0, clear: 0 }), part('spinner', 'Turning', 0, 40, 44, 44, { fill: '#ffffff', loop: 'spin' }), part('bar', 'Progress', 0, -35, 260, 12, { value: 'loading', fill: '#4aa3ff', back: '#262c38' }), part('text', 'Percent', 0, -65, 240, 24, { ...text, text: 'Loading {loading}%', size: 15 })] }
    ],
    assets: { ...g.assets, scripts: { 'Player.as': MOVER, 'Villager.as': g.assets.scripts['Villager.as'], 'Mill.as': g.assets.scripts['Mill.as'], 'World.as': '// Runs in every level.\non start { game.found = 0 }\non message "arrived" { game.found = 1 }\non update { watch("FPS", round(fps), 150, 174) }\n' } }
  };
}
