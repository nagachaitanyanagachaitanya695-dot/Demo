// Runs every new file in migrations/ once, in order, and remembers it. Files that already ran must not be edited: add a new one.
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

export async function migrate(url, folder = new URL('../migrations/', import.meta.url), log = console.log) {
  const db = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
  await db.connect();
  try {
    await db.query('SELECT pg_advisory_lock(20270101)'); // two deployments at once take turns
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, ran_at timestamptz NOT NULL DEFAULT now())');
    const done = new Map((await db.query('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
    const names = (await readdir(folder)).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort(); let ran = 0;
    for (const name of names) {
      const sql = await readFile(new URL(name, folder), 'utf8'), checksum = createHash('sha256').update(sql).digest('hex');
      if (done.has(name)) { if (done.get(name) !== checksum) throw new Error(`${name} was changed after it ran. Put the change in a new file.`); continue; }
      try { await db.query('BEGIN'); await db.query(sql); await db.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]); await db.query('COMMIT'); }
      catch (e) { await db.query('ROLLBACK'); throw new Error(`${name} failed, nothing was changed: ${e.message}`); }
      log(`migrated ${name}`); ran++;
    }
    return ran;
  } finally { await db.end(); }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) console.log('No database connected, nothing to migrate');
  else if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') console.log('Preview build, database left alone');
  else console.log(`${await migrate(url)} new migrations`);
}
