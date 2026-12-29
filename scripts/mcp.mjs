// The MCP server in two files that need nothing else but Node.js: they are installed with the app (see "resources" in src-tauri/tauri.conf.json).
import { rolldown } from 'rolldown'; import { rmSync, statSync, writeFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const at = p => fileURLToPath(new URL('../' + p, import.meta.url)), out = process.argv[2] ? process.argv[2] + '/' : at('src-tauri/mcp/');
if (!process.argv[2]) rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
async function pack(input, file, format, minify, plugins = []) {
  const b = await rolldown({ input, platform: 'node', plugins, logLevel: 'silent' }); await b.write({ file: out + file, format, minify, codeSplitting: false }); await b.close();
  console.log(`${file}  ${(statSync(out + file).size / 1e6).toFixed(1)} MB`);
}
await Promise.all([
  pack(at('mcp/server.mjs'), 'server.mjs', 'esm', true),
  pack('machine', 'machine.cjs', 'cjs', true, [{ name: 'machine', resolveId: id => id === 'machine' ? at('machine.cjs') : null, load: id => id === at('machine.cjs') ? "module.exports = { VM: require('scratch-vm'), Storage: require('scratch-storage'), quiet: require('minilog') };" : null, transform: code => code.includes('\\033') ? { code: code.replaceAll('\\033', '\\x1b'), map: null } : null }]), // an old way to write the escape character, not allowed in strict code
]);
writeFileSync(out + 'LICENSES.txt', 'machine.cjs contains these packages, and the ones they use.\n\n' + ['scratch-vm', 'scratch-storage'].map(n => { const d = at('node_modules/' + n + '/'), f = readdirSync(d).find(q => /^licen[sc]e/i.test(q)); return `${n}\n\n${readFileSync(d + f, 'utf8')}`; }).join('\n\n'));
