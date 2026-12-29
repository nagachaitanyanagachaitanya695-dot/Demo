// One small pool per server instance, retries that back off, and a breaker that leaves a struggling database alone.
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

const MAX = 3, TRIES = 4, BASE = 80, REST = 15_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const connected = () => !!process.env.DATABASE_URL;

const pools = new Map();
function pool(kind) {
  // Reads go to the replica when there is one. DATABASE_URL should be the pooled address the database gives.
  const url = (kind === 'read' && process.env.DATABASE_REPLICA_URL) || process.env.DATABASE_URL;
  if (!url) throw Object.assign(new Error('No database is connected'), { code: 'NO_DATABASE' });
  if (!pools.has(url)) {
    const p = new pg.Pool({ connectionString: url, max: MAX, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 4_000, allowExitOnIdle: true });
    p.on('error', () => {}); // a dropped idle connection is replaced on the next query
    try { attachDatabasePool(p); } catch { /* only exists on Vercel */ }
    pools.set(url, p);
  }
  return pools.get(url);
}

// Nothing was written when one of these happens, so trying again can't count anything twice.
const UNTOUCHED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', '40001', '40P01', '53300', '57P03', '08001', '08004']);
const DROPPED = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', '57P01', '08006', '08003']);
const noConnection = (e) => /timeout exceeded when trying to connect|Connection terminated due to connection timeout/i.test(e.message);
export const canRetry = (e, kind) => UNTOUCHED.has(e.code) || noConnection(e) || (kind === 'read' && (DROPPED.has(e.code) || /Connection terminated/i.test(e.message)));

export async function retry(work, kind, { tries = TRIES, base = BASE } = {}) {
  for (let i = 0; ; i++) {
    try { return await work(); }
    catch (e) {
      if (i + 1 >= tries || !canRetry(e, kind)) throw e;
      await wait(Math.random() * base * 2 ** i); // 0-80, 0-160, 0-320 ms: random, so everyone doesn't come back at once
    }
  }
}

let restUntil = 0, failures = 0;
export async function use(kind, work) {
  if (Date.now() < restUntil) throw Object.assign(new Error('The database is resting'), { code: 'RESTING' });
  try {
    const result = await retry(async () => {
      const client = await pool(kind).connect(); let broken;
      try { return await work(client); } catch (e) { broken = DROPPED.has(e.code) || /Connection terminated/i.test(e.message); throw e; } finally { client.release(broken); }
    }, kind);
    failures = 0;
    return result;
  } catch (e) {
    if ((UNTOUCHED.has(e.code) || DROPPED.has(e.code) || noConnection(e)) && ++failures >= 3) { restUntil = Date.now() + REST; failures = 0; }
    throw e;
  }
}
export const query = (kind, text, values) => use(kind, (c) => c.query(text, values));
export async function close() { await Promise.all([...pools.values()].map((p) => p.end())); pools.clear(); restUntil = 0; failures = 0; }
