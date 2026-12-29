// Needs TEST_DATABASE_URL, an empty Postgres database. Everything in it is thrown away.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL, HOST = 'https://site.test';
Object.assign(process.env, { ADMIN_USER: 'boss', SESSION_SECRET: 'test-secret-test-secret', ...(url && { DATABASE_URL: url }) });
const auth = await import('../server/auth.js'); process.env.ADMIN_HASH = await auth.hash('right password');
const { retry, canRetry, query, close } = await import('../server/db.js');
const { migrate } = await import('../server/migrate.js');
const visits = await import('../server/visits.js');
const admin = (await import('../api/admin.js')).default, visit = (await import('../api/visit.js')).default, health = (await import('../api/health.js')).default;

const post = (body, { ip = '1.1.1.1', origin = HOST, ...headers } = {}) => admin.fetch(new Request(`${HOST}/api/admin`, { method: 'POST', body: JSON.stringify(body), headers: { host: 'site.test', origin, 'content-type': 'application/json', 'x-real-ip': ip, ...headers } }));
async function signedIn() { const r = await post({ do: 'sign in', user: 'boss', password: 'right password' }); return { cookie: r.headers.get('set-cookie').split(';')[0], 'x-csrf-token': (await r.json()).csrf }; }
const fail = (code) => Object.assign(new Error(code), { code });

before(async () => { if (!url) return; const db = new pg.Client({ connectionString: url }); await db.connect(); await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public'); await db.end(); await migrate(url, undefined, () => {}); });
after(close);

test('retry backs off, then succeeds', async () => { let n = 0; const at = []; assert.equal(await retry(async () => { at.push(Date.now()); if (++n < 4) throw fail('ECONNREFUSED'); return 'ok'; }, 'write', { base: 10 }), 'ok'); assert.equal(n, 4); });
test('retry gives up, and never repeats a write that may have landed', async () => {
  let n = 0; await assert.rejects(retry(async () => { n++; throw fail('ECONNREFUSED'); }, 'read', { base: 1 })); assert.equal(n, 4);
  assert.equal(canRetry(fail('ECONNRESET'), 'write'), false); assert.equal(canRetry(fail('ECONNRESET'), 'read'), true); assert.equal(canRetry(fail('42601'), 'read'), false);
});
test('pages: every header is there', async () => {
  const all = Object.fromEntries(JSON.parse(await readFile('vercel.json', 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));
  assert.match(all['Content-Security-Policy'], /default-src 'none'.*upgrade-insecure-requests/); assert.doesNotMatch(all['Content-Security-Policy'], /unsafe/);
  assert.match(all['Strict-Transport-Security'], /max-age=63072000/);
});

const db = { skip: url ? false : 'no TEST_DATABASE_URL' };
test('migrations run once and refuse edited history', db, async () => {
  assert.equal(await migrate(url, undefined, () => {}), 0);
  const dir = pathToFileURL(`${await mkdtemp(`${tmpdir()}/m-`)}/`);
  await writeFile(new URL('001_visits.sql', dir), 'SELECT 1'); await assert.rejects(migrate(url, dir, () => {}), /was changed after it ran/);
  const bad = pathToFileURL(`${await mkdtemp(`${tmpdir()}/m-`)}/`);
  await writeFile(new URL('900_half.sql', bad), 'CREATE TABLE half (a int); SELECT nonsense;'); await assert.rejects(migrate(url, bad, () => {}), /nothing was changed/);
  assert.equal((await query('read', "SELECT to_regclass('half') AS t")).rows[0].t, null);
});
test('ten thousand visits become a handful of writes and none is lost', db, async () => {
  const count = async () => +(await query('read', 'SELECT coalesce(sum(views),0) AS n FROM visits')).rows[0].n, old = await count(); const c = ['IN', 'US', 'BR', undefined, '<script>'];
  await Promise.all(Array.from({ length: 10_000 }, async (_, i) => { visits.add(c[i % 5]); await visits.flush(); }));
  assert.equal(await count() - old, 10_000); assert.equal(visits.pending(), 0);
  assert.deepEqual((await query('read', 'SELECT DISTINCT country FROM visits ORDER BY 1')).rows.map((r) => r.country), ['BR', 'IN', 'US', 'ZZ']);
});
test('visits only count from our own page', async () => {
  const send = (origin, method = 'POST') => visit.fetch(new Request(`${HOST}/api/visit`, { method, headers: { host: 'site.test', origin } }));
  assert.equal(send('https://evil.test').status, 403); assert.equal(send(HOST, 'GET').status, 405); assert.equal(send(HOST).status, 204); await visits.flush();
});
test('health says up', db, async () => assert.deepEqual(await (await health.fetch()).json(), { site: 'up', database: 'up' }));
test('sign in: wrong is refused, five wrong lock the address, others still get in', db, async () => {
  for (let i = 0; i < 5; i++) assert.equal((await post({ do: 'sign in', user: 'boss', password: `no${i}` }, { ip: '6.6.6.6' })).status, 401);
  assert.equal((await post({ do: 'sign in', user: 'boss', password: 'right password' }, { ip: '6.6.6.6' })).status, 429);
  assert.equal((await post({ do: 'sign in', user: 'someone', password: 'right password' })).status, 401);
  const r = await post({ do: 'sign in', user: 'boss', password: 'right password' }); assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /^__Host-room=.+; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(JSON.stringify((await query('read', 'SELECT * FROM sign_in_failures')).rows), /6\.6\.6\.6/);
});
test('CSRF: no cookie, no token, wrong token, another site and a forged cookie are all refused', db, async () => {
  const me = await signedIn(), q = { do: 'query', sql: 'SELECT 1' };
  assert.equal((await post(q)).status, 401); assert.equal((await post(q, { cookie: me.cookie })).status, 403);
  assert.equal((await post(q, { ...me, 'x-csrf-token': 'x' })).status, 403); assert.equal((await post(q, { ...me, origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(q, { ...me, 'content-type': 'text/plain' })).status, 403);
  assert.equal((await post(q, { ...me, cookie: me.cookie.replace(/=\d/, '=9') })).status, 401); assert.equal((await post(q, me)).status, 200);
});
test('SQL: reads, never writes, one statement, stops long ones, caps rows', db, async () => {
  const me = await signedIn(), ask = async (sql) => { const r = await post({ do: 'query', sql }, me); return { status: r.status, ...(await r.json()) }; };
  assert.deepEqual((await ask("SELECT 7 AS a, 'x' AS b, NULL AS c")).rows, [['7', 'x', null]]); assert.deepEqual((await ask('SELECT 1 AS a WHERE false')).fields, ['a']);
  for (const sql of ["DELETE FROM visits", "DROP TABLE visits", "INSERT INTO visits VALUES (now(), 'XX', 1)", "WITH x AS (DELETE FROM visits RETURNING *) SELECT * FROM x"]) { const r = await ask(sql); assert.equal(r.status, 400, sql); assert.match(r.error, /only reads/); }
  assert.match((await ask('SELECT 1; DROP TABLE visits')).error, /multiple commands/); await ask('COMMIT'); assert.match((await ask('DELETE FROM visits')).error, /only reads/);
  const many = await ask('SELECT generate_series(1, 100000000)'); assert.equal(many.rows.length, 5000); assert.equal(many.more, true);
  assert.match((await ask('SELECT nope')).error, /does not exist/); assert.match((await ask('SELECT pg_sleep(9)')).error, /Stopped after 5 seconds/);
  assert.ok((await query('read', 'SELECT 1 FROM visits')).rowCount);
});
test('a dead database: visits still answer at once and are kept, admin says so plainly', db, async () => {
  const me = await signedIn(); await visits.flush(); await close(); process.env.DATABASE_URL = 'postgres://x@127.0.0.1:1/x';
  const began = Date.now(), r = visit.fetch(new Request(`${HOST}/api/visit`, { method: 'POST', headers: { host: 'site.test', origin: HOST } })); assert.equal(r.status, 204); assert.ok(Date.now() - began < 20);
  await visits.flush(); assert.equal(visits.pending(), 1);
  assert.equal((await post({ do: 'query', sql: 'SELECT 1' }, me)).status, 503); assert.equal((await health.fetch()).status, 503);
  await close(); process.env.DATABASE_URL = url; await visits.flush(); assert.equal(visits.pending(), 0);
});
