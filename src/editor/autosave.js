// A copy of what is not saved yet, kept by the app itself: if it closes, or the computer does, the start screen offers it again.
// The file of the project is never touched.
const open = () => new Promise((ok, no) => { const r = indexedDB.open('atera', 1); r.onupgradeneeded = () => r.result.createObjectStore('unsaved'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('unsaved', mode), r = f(t.objectStore('unsaved')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };

export const keep = (scene, path) => run('readwrite', s => s.put({ scene, path, name: scene.name, at: Date.now() }, 'last'));
export const drop = () => run('readwrite', s => s.delete('last'));
export const kept = () => run('readonly', s => s.get('last')).catch(() => null);
