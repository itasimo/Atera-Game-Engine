// What to give to an AI assistant to connect it to the MCP server of Atera (see docs/mcp.md).
export const KEY = 'atera.mcp';
const slashes = p => p.trim().replace(/^\\\\\?\\/, '').replaceAll('\\', '/');
export const claudeCode = path => `claude mcp add --scope user atera -- node "${slashes(path)}"`;
export const configOf = path => JSON.stringify({ mcpServers: { atera: { command: 'node', args: [slashes(path)] } } }, null, 2);
/** Is the server where it should be, and is there Node.js? Only the desktop app can tell. */
export async function status(path) {
  if (!('__TAURI_INTERNALS__' in globalThis)) return { path: path || null, node: null };
  const { invoke } = await import('@tauri-apps/api/core'), [p, node] = await Promise.all([invoke('mcp_server', { path: path || null }), invoke('node_version')]); return { path: p, node };
}
