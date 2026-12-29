// The MCP server as it is installed with the app: two files in a folder without node_modules.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn, execFileSync } from 'node:child_process'; import { mkdtempSync, rmSync, mkdirSync, copyFileSync, readdirSync, realpathSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
test('the server that comes with the app makes a game, plays it and reads its guides', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'atera packed ')));
  let c; try {
    execFileSync(process.execPath, ['scripts/mcp.mjs', join(dir, 'mcp')]); mkdirSync(join(dir, 'docs')); for (const f of readdirSync('docs').filter(f => f.endsWith('.md'))) copyFileSync('docs/' + f, join(dir, 'docs', f));
    c = spawn(process.execPath, [join(dir, 'mcp', 'server.mjs')], { cwd: dir, stdio: ['pipe', 'pipe', 'ignore'] }); let rest = '', id = 0; const wait = new Map();
    c.stdout.on('data', d => { rest += d; const l = rest.split('\n'); rest = l.pop(); for (const x of l) { const m = JSON.parse(x); wait.get(m.id)?.(m); } });
    const ask = (method, params) => new Promise((done, no) => { wait.set(++id, done); c.once('exit', () => no(new Error('the server stopped'))); c.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); }), call = async (name, args) => { const { result: r } = await ask('tools/call', { name, arguments: args }); assert.ok(!r.isError, name + ': ' + r.content[0].text); return r.content; };
    await ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } }); const path = join(dir, 'a.atera');
    assert.match((await call('read_guide', { topic: 'first-game' }))[0].text, /on update/); await call('create_project', { path, template: 'coin' }); const got = await call('play_game', { path, steps: [{ seconds: 0.5 }] }); assert.ok(got.some(q => q.type === 'image' && q.data.length > 1000), 'a picture of the game');
  } finally { c?.kill(); await new Promise(r => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
