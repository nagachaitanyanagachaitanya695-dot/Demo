// Visits are added up in memory and written together. While one write is running the next ones gather,
// so a crowd of any size costs each server one connection and one small query at a time.
import { connected, query } from './db.js';

const LIMIT = 300; // countries x days waiting at most
let waiting = new Map(), writing = null;
export const pending = () => [...waiting.values()].reduce((a, b) => a + b, 0);

export function add(country, now = new Date()) {
  const key = `${now.toISOString().slice(0, 10)}|${/^[A-Z]{2}$/.test(country || '') ? country : 'ZZ'}`;
  if (waiting.has(key) || waiting.size < LIMIT) waiting.set(key, (waiting.get(key) || 0) + 1);
}
async function drain() {
  while (waiting.size) {
    const batch = waiting; waiting = new Map();
    const rows = [...batch].map(([key, n]) => [...key.split('|'), n]).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)); // same order everywhere: no deadlocks
    try {
      await query('write', `INSERT INTO visits (day, country, views) SELECT * FROM unnest($1::date[], $2::text[], $3::bigint[])
        ON CONFLICT (day, country) DO UPDATE SET views = visits.views + EXCLUDED.views`, [0, 1, 2].map((i) => rows.map((r) => r[i])));
    } catch (e) {
      for (const [key, n] of batch) if (waiting.has(key) || waiting.size < LIMIT) waiting.set(key, (waiting.get(key) || 0) + n); // keep them for the next visitor's try
      console.error('visits not written yet:', e.code || e.message);
      return;
    }
  }
}
export function flush() { if (!connected()) return Promise.resolve(); return (writing ??= drain().finally(() => { writing = null; })); }
