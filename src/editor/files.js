// Open / save: native dialogs in the desktop app, normal downloads in a browser.
export const desktop = '__TAURI_INTERNALS__' in window;
const RECENT = 'atera.recent';
export const recents = () => { try { return JSON.parse(localStorage[RECENT] || '[]'); } catch { return []; } };
export const remember = (path, name) => { localStorage[RECENT] = JSON.stringify([{ path, name, at: Date.now() }, ...recents().filter(r => r.path !== path)].slice(0, 6)); };
export const forget = path => { localStorage[RECENT] = JSON.stringify(recents().filter(r => r.path !== path)); };

export async function save(data, name, ext, label, path) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  if (desktop) {
    const [{ save: dlg }, { writeFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
    path ||= await dlg({ defaultPath: `${name}.${ext}`, filters: [{ name: label, extensions: [ext] }] });
    if (!path) return null; await writeFile(path, bytes); return path;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = `${name}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); return a.download;
}
export async function readProject(path) { const { invoke } = await import('@tauri-apps/api/core'); await invoke('allow_project', { path }); const { readTextFile } = await import('@tauri-apps/plugin-fs'); return readTextFile(path); }
/** Pick files; returns [{name, path?, bytes}] */
export async function pick(exts, label, multiple = false) {
  if (desktop) {
    const [{ open }, { readFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
    const r = await open({ multiple, filters: [{ name: label, extensions: exts }] }); if (!r) return [];
    return Promise.all([r].flat().map(async p => ({ name: p.split(/[\\/]/).pop(), path: p, bytes: await readFile(p) })));
  }
  return new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.multiple = multiple; i.accept = exts.map(e => '.' + e).join(); i.onchange = async () => ok(await Promise.all([...i.files].map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))); i.oncancel = () => ok([]); i.click(); });
}
