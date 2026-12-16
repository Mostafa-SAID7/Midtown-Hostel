import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createScriptPool } from './connection.ts';

/**
 * Applies every committed migration in drizzle/ to the target database.
 *
 * Run this as its own deployment step (before the new application version starts
 * serving traffic), never from a request handler:
 *   npm run db:migrate
 */
async function main() {
  const { pool, target } = createScriptPool();
  const startedAt = Date.now();
  try {
    console.log(JSON.stringify({ event: 'db_migrate_start', target, folder: 'drizzle' }));
    await migrate(drizzle(pool), { migrationsFolder: 'drizzle' });
    console.log(JSON.stringify({ event: 'db_migrate_done', target, durationMs: Date.now() - startedAt }));
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      event: 'db_migrate_failed',
      message: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
