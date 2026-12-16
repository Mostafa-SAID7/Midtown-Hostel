import { readFileSync } from 'fs';
import { join } from 'path';
import { createScriptPool } from './connection.ts';

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

function readJournal(): JournalEntry[] {
  const journal = JSON.parse(readFileSync(join('drizzle', 'meta', '_journal.json'), 'utf8')) as {
    entries: JournalEntry[];
  };
  return journal.entries;
}

/**
 * Reports which committed migrations the target database has applied.
 *
 * Exit codes: 0 when every migration is applied, 2 when migrations are pending or the
 * bookkeeping table is missing, so a deployment pipeline can gate on it:
 *   npm run db:status
 */
async function main() {
  const entries = readJournal();
  const { pool, target } = createScriptPool();
  try {
    const { rows } = await pool.query<{ created_at: string }>(
      "select created_at from drizzle.__drizzle_migrations order by created_at",
    ).catch((error: { code?: string }) => {
      if (error.code === '42P01' || error.code === '3F000') return { rows: [] as { created_at: string }[] };
      throw error;
    });

    const appliedTimestamps = new Set(rows.map((row) => Number(row.created_at)));
    const applied = entries.filter((entry) => appliedTimestamps.has(entry.when));
    const pending = entries.filter((entry) => !appliedTimestamps.has(entry.when));

    console.log(
      JSON.stringify(
        {
          event: 'db_status',
          target,
          committed: entries.length,
          applied: applied.map((entry) => entry.tag),
          pending: pending.map((entry) => entry.tag),
          historyTable: rows.length > 0 ? 'present' : 'missing',
        },
        null,
        2,
      ),
    );
    if (pending.length > 0) {
      process.exitCode = 2;
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      event: 'db_status_failed',
      message: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
