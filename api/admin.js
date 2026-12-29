import Cursor from 'pg-cursor';
import * as auth from '../server/auth.js';
import { connected, query, use } from '../server/db.js';

const ROWS = 5000, LONG = 20_000, FAILS = 5;
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
const log = (action, detail) => connected() && query('write', 'INSERT INTO admin_log (action, detail) VALUES ($1, $2)', [action, detail]).catch(() => {});

// Five wrong passwords lock that address out for 15 minutes. Kept in the database, and in memory when there is none.
const memory = new Map();
async function failures(who) {
  if (connected()) try { return (await query('write', "SELECT fails FROM sign_in_failures WHERE who = $1 AND since > now() - interval '15 minutes'", [who])).rows[0]?.fails ?? 0; } catch { /* fall through */ }
  const m = memory.get(who); return m && m.until > Date.now() ? m.fails : 0;
}
async function failed(who) {
  if (memory.size > 5000) memory.clear();
  const m = memory.get(who); memory.set(who, { fails: (m && m.until > Date.now() ? m.fails : 0) + 1, until: Date.now() + 9e5 });
  if (connected()) await query('write', `INSERT INTO sign_in_failures (who, fails) VALUES ($1, 1) ON CONFLICT (who) DO UPDATE SET
    fails = CASE WHEN sign_in_failures.since > now() - interval '15 minutes' THEN sign_in_failures.fails + 1 ELSE 1 END,
    since = CASE WHEN sign_in_failures.since > now() - interval '15 minutes' THEN sign_in_failures.since ELSE now() END`, [who]).catch(() => {});
}
async function forgive(who) { memory.delete(who); if (connected()) await query('write', 'DELETE FROM sign_in_failures WHERE who = $1', [who]).catch(() => {}); }

async function signIn(request, { user, password }) {
  const who = auth.who(request);
  if (await failures(who) >= FAILS) return json({ error: 'Too many wrong tries. Wait 15 minutes, then sign in again.' }, 429, { 'retry-after': '900' });
  if (!await auth.check(user ?? '', password ?? '')) { await failed(who); return json({ error: 'That ID and password don’t match.' }, 401); }
  await forgive(who); await log('sign in');
  const sess = auth.open();
  return json({ csrf: auth.token(sess), database: connected() }, 200, { 'set-cookie': auth.cookie(sess) });
}

// One statement, reading only, five seconds at most, and never more rows than a phone can hold.
async function run(sql) {
  if (typeof sql !== 'string' || !sql.trim()) return json({ error: 'Write a query first.' }, 400);
  if (sql.length > LONG) return json({ error: 'That query is too long.' }, 400);
  if (!connected()) return json({ error: 'No database is connected yet.' }, 503);
  await log('query', sql);
  const began = Date.now();
  try {
    const { rows, fields } = await use('read', async (db) => {
      await db.query('BEGIN READ ONLY');
      try {
        await db.query("SET LOCAL statement_timeout = '5s'");
        const cursor = db.query(new Cursor(sql, [], { rowMode: 'array', types: { getTypeParser: () => (v) => v } }));
        const rows = await cursor.read(ROWS + 1), fields = (cursor._result?.fields ?? []).map((f) => f.name);
        await cursor.close();
        return { rows, fields };
      } finally { await db.query('ROLLBACK').catch(() => {}); }
    });
    return json({ fields, rows: rows.slice(0, ROWS), more: rows.length > ROWS, ms: Date.now() - began });
  } catch (e) {
    if (e.severity) return json({ error: e.code === '25006' ? 'This console only reads. Changes go in a migration file.' : e.code === '57014' ? 'Stopped after 5 seconds. Add a LIMIT or narrow it down.' : e.message, position: +e.position || null }, 400);
    console.error('admin query:', e.code || e.message);
    return json({ error: 'The database can’t be reached right now. Try again in a minute.' }, 503);
  }
}

export default {
  async fetch(request) {
    if (!auth.ready()) return json({ error: 'The admin section isn’t set up.' }, 503);
    const sess = auth.session(request);
    if (request.method === 'GET') return sess ? json({ csrf: auth.token(sess), database: connected() }) : json({ error: 'Signed out' }, 401);
    if (request.method !== 'POST') return json({ error: 'Not allowed' }, 405);
    if (!auth.sameSite(request) || !(request.headers.get('content-type') || '').startsWith('application/json')) return json({ error: 'Not allowed' }, 403);
    let body; try { const text = await request.text(); if (text.length > LONG * 2) throw 0; body = JSON.parse(text); } catch { return json({ error: 'Not understood' }, 400); }
    if (body?.do === 'sign in') return signIn(request, body);
    if (!sess) return json({ error: 'Your session ended. Sign in again.' }, 401);
    if (!auth.tokenOk(request, sess)) return json({ error: 'Not allowed' }, 403);
    if (body?.do === 'sign out') return json({}, 200, { 'set-cookie': auth.cookie('') });
    if (body?.do === 'query') return run(body.sql);
    return json({ error: 'Not understood' }, 400);
  },
};
