// game/store.js
// A small key-value store on IndexedDB (the browser's database storage). It holds the bookshelf: every logbook with its save points.
// localStorage is limited to about 5 MB per site in Safari; IndexedDB allows hundreds of MB (owner, 2026-11-29).
// Values are stored as they are (structured clone), not as JSON text. Every call fails soft: callers keep a localStorage fallback.

const DB_NAME = 'aquanova', STORE = 'kv', VERSION = 1;
let dbp = null;

export const idbAvailable = () => { try { return typeof indexedDB !== 'undefined' && !!indexedDB; } catch (e) { return false; } };

function db() {
    if (!dbp) dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, VERSION);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB blocked'));
    }).catch((e) => { dbp = null; throw e; });
    return dbp;
}

/** Read a value (undefined if there is none). */
export async function idbGet(key) {
    const d = await db();
    return new Promise((resolve, reject) => { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

/** Write a value; resolves once the browser has committed it. */
export async function idbSet(key, value) {
    const d = await db();
    return new Promise((resolve, reject) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(value, key); t.oncomplete = () => resolve(true); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });
}

/** Delete a value. */
export async function idbDel(key) {
    const d = await db();
    return new Promise((resolve, reject) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(key); t.oncomplete = () => resolve(true); t.onerror = () => reject(t.error); });
}
