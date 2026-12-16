// Kleine IndexedDB-Hülle (Schlüssel → Wert). Alle Daten bleiben auf dem Gerät.
import { CONFIG } from './config.js';
const DB_NAME = CONFIG.db; // eigener Name je App: beide laufen auf derselben Domain
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('kv', { keyPath: 'key' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction('kv', mode);
    const os = t.objectStore('kv');
    let result;
    const r = fn(os);
    if (r && 'onsuccess' in r) r.onsuccess = () => { result = r.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('abort'));
  }));
}

export const getAll = () => tx('readonly', (os) => os.getAll());
export const put = (key, value) => tx('readwrite', (os) => os.put({ key, value }));
export const del = (key) => tx('readwrite', (os) => os.delete(key));
export const clear = () => tx('readwrite', (os) => os.clear());
