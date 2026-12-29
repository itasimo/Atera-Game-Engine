// Open / save: native dialogs in the desktop app, normal downloads in a browser.
export const desktop = '__TAURI_INTERNALS__' in window;
const RECENT = 'atera.recent';
export const recents = () => { try { return JSON.parse(localStorage[RECENT] || '[]'); } catch { return []; } };
/** more: type, how big it is and its picture (kept from the last time when there is no new one). */
export const remember = (path, name, more = {}) => {
  const was = recents().find(r => r.path === path), list = [{ ...was, path, name, at: Date.now(), ...more }, ...recents().filter(r => r.path !== path)].slice(0, 12);
  try { localStorage[RECENT] = JSON.stringify(list); } catch { localStorage[RECENT] = JSON.stringify(list.map(({ pic, ...r }) => r)); } // no room for the pictures
};
export const forget = path => { localStorage[RECENT] = JSON.stringify(recents().filter(r => r.path !== path)); };

export async function save(data, name, ext, label, path) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  if (desktop) {
    const [{ save: dlg }, { writeFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
    path ||= await dlg({ defaultPath: `${name}.${ext}`, filters: [{ name: label, extensions: [ext] }] });
    if (!path) return null;
    if (ext === 'atera') { if (!/\.atera$/i.test(path)) path += '.atera'; const { invoke } = await import('@tauri-apps/api/core'); await invoke('save_project', { path, text: data }); return path; }
    await writeFile(path, bytes); return path;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = `${name}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); return a.download;
}
export async function readProject(path) { const { invoke } = await import('@tauri-apps/api/core'); await invoke('allow_project', { path }); const { readTextFile } = await import('@tauri-apps/plugin-fs'); return readTextFile(path); }
/** The earlier versions of a project that Atera has kept, as times, from the newest. */
export async function versions(path) { const { invoke } = await import('@tauri-apps/api/core'); return invoke('project_versions', { path }); }
export async function readVersion(path, at) { const { invoke } = await import('@tauri-apps/api/core'); return invoke('read_version', { path, at }); }
/** When a file was written last, or 0. */
export async function writtenAt(path) { try { const { stat } = await import('@tauri-apps/plugin-fs'); return +(await stat(path)).mtime || 0; } catch { return 0; } }
/** Pick files; returns [{name, path?, bytes}] */
export async function pick(exts, label, multiple = false) {
  if (desktop) {
    const [{ open }, { readFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
    const r = await open({ multiple, filters: [{ name: label, extensions: exts }] }); if (!r) return [];
    return Promise.all([r].flat().map(async p => ({ name: p.split(/[\\/]/).pop(), path: p, bytes: await readFile(p) })));
  }
  return new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.multiple = multiple; i.accept = exts.map(e => '.' + e).join(); i.onchange = async () => ok(await Promise.all([...i.files].map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))); i.oncancel = () => ok([]); i.click(); });
}
