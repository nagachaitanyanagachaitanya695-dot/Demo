// How much can it take? Runs the real server code here with a real Postgres (TEST_DATABASE_URL), never against the live site:
// Vercel only allows load tests of its network on the Enterprise plan, with permission.
import autocannon from 'autocannon';
import { fork } from 'node:child_process';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL, PORT = 4199, site = `http://127.0.0.1:${PORT}`, seconds = +process.env.SECONDS || 6;
if (!url) throw new Error('Set TEST_DATABASE_URL to a throwaway Postgres database');
const { migrate } = await import('../server/migrate.js'); await migrate(url);
const server = fork('server/local.js', { env: { ...process.env, PORT, DATABASE_URL: url }, silent: true });
await new Promise((r) => server.stdout.once('data', r));
const db = new pg.Client({ connectionString: url }); await db.connect();
const seen = async () => +(await db.query('SELECT coalesce(sum(views),0) AS n FROM visits')).rows[0].n;
const xacts = async () => { await db.query('SELECT pg_stat_clear_snapshot()'); return +(await db.query('SELECT xact_commit AS n FROM pg_stat_database WHERE datname = current_database()')).rows[0].n; };
const show = (name, r) => console.log(`${name.padEnd(34)} ${Math.round(r.requests.average).toString().padStart(6)}/s   middle ${r.latency.p50} ms, slowest 1% ${r.latency.p99} ms   failed ${r.errors + r.non2xx + r.timeouts}`);
let ok = true;
for (const people of [50, 500, 2000]) {
  const r = await autocannon({ url: `${site}/`, connections: people, duration: seconds, headers: { 'accept-encoding': 'br' } }); show(`page, ${people} at the same moment`, r); ok &&= !(r.errors + r.non2xx + r.timeouts);
}
for (const people of [50, 500, 2000]) {
  const before = await seen(), x = await xacts(); let most = 0, on = true;
  const watch = (async () => { while (on) { const n = +(await db.query("SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()")).rows[0].n; most = Math.max(most, n); await new Promise((r) => setTimeout(r, 200)); } })();
  const r = await autocannon({ url: `${site}/api/visit`, method: 'POST', connections: people, duration: seconds, headers: { origin: site } }); on = false; await watch; show(`visit counter, ${people} at once`, r);
  await new Promise((r) => setTimeout(r, 1500)); const added = await seen() - before, sent = r['2xx'];
  console.log(`${''.padEnd(34)} ${added} counted of ${sent} answered, ${most} database connections, about ${Math.round(sent / Math.max(1, await xacts() - x))} visits per database write`);
  ok &&= added >= sent && !(r.errors + r.non2xx + r.timeouts);
}
await db.end(); server.kill(); console.log(ok ? 'Nothing failed, nothing was lost' : 'SOMETHING FAILED'); process.exit(ok ? 0 : 1);
