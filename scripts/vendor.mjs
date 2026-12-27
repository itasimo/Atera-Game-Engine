// Copies the official (BSD-3) Scratch player bundles next to the app, so Play works offline.
import { copyFileSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'node:fs';
const out = new URL('../public/vendor/', import.meta.url); mkdirSync(out, { recursive: true });
const from = p => new URL('../node_modules/' + p, import.meta.url);
copyFileSync(from('scratch-vm/dist/web/scratch-vm.min.js'), new URL('scratch-vm.js', out));
copyFileSync(from('scratch-render/dist/web/scratch-render.min.js'), new URL('scratch-render.js', out));
for (const f of readdirSync(from('scratch-storage/dist/web/'))) if (/worker\.js$/.test(f)) copyFileSync(from('scratch-storage/dist/web/' + f), new URL(f, out));
copyFileSync(from('scratch-storage/dist/web/scratch-storage.min.js'), new URL('scratch-storage.js', out));
writeFileSync(new URL('LICENSES.txt', out), ['scratch-vm', 'scratch-render', 'scratch-storage', 'scratch-audio'].map(m => `== ${m}\n` + readFileSync(from(m + '/LICENSE'), 'utf8')).join('\n\n'));
