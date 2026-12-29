// Writes THIRD-PARTY-LICENSES.txt: the licences of everything that is inside the app and its installer. Run it when a dependency changes: npm run licenses
// It reads what is installed on this computer (node_modules, and the crates of Cargo for the Windows app) and downloads nothing.
import { execFileSync } from 'node:child_process'; import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), json = p => JSON.parse(readFileSync(p, 'utf8')), isText = f => /^(mit-|bsd-)?(licen[sc]e|copying|notice|unlicense|ofl)/i.test(f) && !/\.(js|json|html|spdx)$/i.test(f);
const texts = d => readdirSync(d, { withFileTypes: true }).filter(f => f.isFile() && isText(f.name)).map(f => readFileSync(join(d, f.name), 'utf8').replace(/\r\n?/g, '\n').trim()), nameOf = a => typeof a === 'string' ? a : a?.name || '', all = [];

// packages of npm: the ones of the app, and of the Scratch player and the MCP server that are copied into it, with all that they use
const seen = new Set(), find = (name, from) => { for (let d = from; ; d = dirname(d)) { const p = join(d, 'node_modules', name); if (existsSync(join(p, 'package.json'))) return p; if (d === dirname(d)) return null; } };
const npm = (name, from) => {
  const d = find(name, from); if (!d || seen.has(d)) return; seen.add(d); const j = json(join(d, 'package.json')), old = j.licenses || j.license;
  const license = typeof j.license === 'string' ? j.license : [old].flat().map(l => l?.type).filter(Boolean).join(' OR ') || (/\bMIT\b/.test(readmeOf(d)) ? 'MIT' : '');
  all.push({ from: 'npm', name: j.name, version: j.version, license, by: nameOf(j.author).replace(/ ?<[^>]*>/g, ''), url: String(j.repository?.url || j.repository || j.homepage || '').replace(/^git\+/, ''), texts: texts(d) }); for (const k in j.dependencies || {}) npm(k, d);
};
const readmeOf = d => { const f = readdirSync(d).find(f => /^readme/i.test(f)); return f ? readFileSync(join(d, f), 'utf8') : ''; };
for (const k of [...Object.keys(json(join(root, 'package.json')).dependencies), 'scratch-vm', 'scratch-render', 'scratch-storage', 'scratch-audio', 'scratch-svg-renderer', 'scratch-render-fonts']) npm(k, root);

// crates: what the program of Windows is made of, not what only builds it
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--offline', '--locked', '--format-version', '1', '--filter-platform', 'x86_64-pc-windows-gnu'], { cwd: join(root, 'src-tauri'), maxBuffer: 1 << 28, encoding: 'utf8' }));
const nodes = new Map(meta.resolve.nodes.map(n => [n.id, n])), packs = new Map(meta.packages.map(p => [p.id, p])), used = new Set(), crate = id => { if (used.has(id)) return; used.add(id); for (const d of nodes.get(id).deps) if (d.dep_kinds.some(k => k.kind === null)) crate(d.pkg); };
crate(meta.resolve.root); used.delete(meta.resolve.root);
for (const id of used) { const p = packs.get(id); all.push({ from: 'crates.io', name: p.name, version: p.version, license: p.license || '', by: p.authors.join(', ').replace(/ ?<[^>]*>/g, ''), url: p.repository || `https://crates.io/crates/${p.name}`, texts: texts(dirname(p.manifest_path)) }); }

const unknown = all.filter(p => !p.license && !p.texts.length); if (unknown.length) { console.error('No licence found for: ' + unknown.map(p => p.name).join(', ')); process.exit(1); }
const byText = new Map(), key = t => t.replace(/\s+/g, ' '); for (const p of all) for (const t of p.texts) { const k = key(t); if (!byText.has(k)) byText.set(k, { t, who: new Set() }); byText.get(k).who.add(`${p.name} ${p.version}`); }
const list = from => [...new Set(all.filter(p => p.from === from).map(p => `${p.name} ${p.version} - ${p.license || 'see below'}${p.by ? ' - ' + p.by : ''}${p.url ? ' - ' + p.url : ''}${p.texts.length ? '' : ' (no file with the licence in the package)'}`))].sort((a, b) => a.localeCompare(b, 'en')).join('\n'), line = '='.repeat(80);
const out = `Atera is under the MIT licence: see LICENSE. It contains the software below, each under its own licence.
This file is written by scripts/licenses.mjs.

The packages under MPL-2.0 are used as they are published: their source is at the addresses below.
The fonts for the text on the screens come from scratch-render-fonts; they are under the SIL Open Font License, which is below, except
Grand9K Pixel, by Jayvee D. Enaguas (Grand Chaos), under Creative Commons BY-SA 3.0: https://creativecommons.org/licenses/by-sa/3.0/

${line}\nPackages of npm: the editor, the Scratch player and the MCP server\n${line}\n${list('npm')}

${line}\nCrates of Rust: the app for Windows\n${line}\n${list('crates.io')}

${[...byText.values()].map(({ t, who }) => `${line}\n${[...who].sort().join(', ')}\n${line}\n${t}`).join('\n\n')}
`;
writeFileSync(join(root, 'THIRD-PARTY-LICENSES.txt'), out); console.log(`${all.length} packages, ${byText.size} texts, ${(out.length / 1024).toFixed(0)} KB`);
