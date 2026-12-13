// IndexedDB storage. Stores:
//   goals    { id, name, input, unit, period, combine, target, direction, createdAt }
//   entries  { goalId, date: 'YYYY-MM-DD', value: true | number, updatedAt }   key = [goalId, date]
//   settings { key, value }   e.g. { key: 'weekStart', value: 1 }

const DB_NAME = 'goal-tracker';
const DB_VERSION = 2;
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = (e) => {
        const db = r.result;
        // v1 used a different entry format; start fresh.
        if (e.oldVersion < 2) {
          for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name);
          db.createObjectStore('goals', { keyPath: 'id' });
          const s = db.createObjectStore('entries', { keyPath: ['goalId', 'date'] });
          s.createIndex('goalId', 'goalId');
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbPromise;
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

// Goals
export async function getGoals() { return req((await store('goals')).getAll()); }
export async function saveGoal(goal) { return req((await store('goals', 'readwrite')).put(goal)); }

export async function deleteGoal(id) {
  const db = await open();
  const tx = db.transaction(['goals', 'entries'], 'readwrite');
  tx.objectStore('goals').delete(id);
  const cur = tx.objectStore('entries').index('goalId').openCursor(IDBKeyRange.only(id));
  cur.onsuccess = () => {
    const c = cur.result;
    if (c) { c.delete(); c.continue(); }
  };
  return done(tx);
}

// Entries
export async function getAllEntries() { return req((await store('entries')).getAll()); }
export async function saveEntry(entry) { return req((await store('entries', 'readwrite')).put(entry)); }
export async function deleteEntry(goalId, date) { return req((await store('entries', 'readwrite')).delete([goalId, date])); }

// Settings
export async function getSettings() {
  const rows = await req((await store('settings')).getAll());
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
export async function setSetting(key, value) { return req((await store('settings', 'readwrite')).put({ key, value })); }

// Backup
export async function exportAll() {
  const [goals, entries, settings] = await Promise.all([getGoals(), getAllEntries(), getSettings()]);
  return { app: 'goal-tracker', version: 2, exportedAt: new Date().toISOString(), settings, goals, entries };
}

/** Replaces ALL data with the backup contents. */
export async function importAll(data) {
  const db = await open();
  const tx = db.transaction(['goals', 'entries', 'settings'], 'readwrite');
  const g = tx.objectStore('goals');
  const e = tx.objectStore('entries');
  const s = tx.objectStore('settings');
  g.clear(); e.clear(); s.clear();
  data.goals.forEach((x) => g.put(x));
  data.entries.forEach((x) => e.put(x));
  Object.entries(data.settings || {}).forEach(([key, value]) => s.put({ key, value }));
  return done(tx);
}
