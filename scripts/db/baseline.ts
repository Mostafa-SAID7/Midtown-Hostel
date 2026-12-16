import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { createScriptPool } from './connection.ts';

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

/**
 * Records committed migrations as already applied, without running them.
 *
 * This exists for one situation: a database whose schema was created with
 * `drizzle-kit push` before migrations were committed (this project's production
 * database). Running the init migration there would fail with "relation already exists",
 * so the history is stamped instead. Only run it against a database that already has the
 * schema; against an empty database use `npm run db:migrate`.
 *
 *   npm run db:baseline -- --confirm
 */
async function main() {
  if (!process.argv.includes('--confirm')) {
    console.error('Refusing to write migration history without --confirm.');
    process.exitCode = 1;
    return;
  }

  const journal = JSON.parse(readFileSync(join('drizzle', 'meta', '_journal.json'), 'utf8')) as {
    entries: JournalEntry[];
  };
  const { pool, target } = createScriptPool();
  try {
    const marker = await pool.query<{ present: string | null }>("select to_regclass('public.bookings')::text as present");
    if (!marker.rows[0]?.present) {
      throw new Error('public.bookings does not exist: this database is empty, run npm run db:migrate instead');
    }

    await pool.query('create schema if not exists drizzle');
    await pool.query(`create table if not exists drizzle.__drizzle_migrations (
      id serial primary key,
      hash text not null,
      created_at bigint
    )`);

    const recorded: string[] = [];
    for (const entry of journal.entries) {
      const sqlFile = join('drizzle', `${entry.tag}.sql`);
      const hash = createHash('sha256').update(readFileSync(sqlFile)).digest('hex');
      const existing = await pool.query('select 1 from drizzle.__drizzle_migrations where created_at = $1', [entry.when]);
      if (existing.rowCount && existing.rowCount > 0) continue;
      await pool.query('insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)', [hash, entry.when]);
      recorded.push(entry.tag);
    }

    console.log(JSON.stringify({ event: 'db_baseline', target, recorded, skipped: journal.entries.length - recorded.length }));
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      event: 'db_baseline_failed',
      message: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
