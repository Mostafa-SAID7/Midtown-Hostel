import { Pool, type PoolConfig } from 'pg';

/**
 * Connection settings for the command-line database scripts.
 *
 * These must match src/db/index.ts, because a migration that connects differently from
 * the application (plaintext instead of TLS, pooled instead of direct) is how a deploy
 * "works" and production still fails.
 */
export function resolveConnection(): { config: PoolConfig; target: string } {
  const connectionString = process.env['DATABASE_URL_DIRECT']?.trim() || process.env['DATABASE_URL']?.trim();
  const useSsl = process.env['SQL_SSL'] !== 'disable';
  const ssl = useSsl ? { rejectUnauthorized: false } : false;

  if (connectionString) {
    const target = (() => {
      try {
        const url = new URL(connectionString);
        return `${url.hostname}${url.pathname}`;
      } catch {
        return 'DATABASE_URL';
      }
    })();
    return { config: { connectionString, ssl, max: 1 }, target };
  }

  const host = process.env['SQL_HOST'];
  const database = process.env['SQL_DB_NAME'];
  const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
  const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];
  const missing = [
    !host && 'SQL_HOST',
    !database && 'SQL_DB_NAME',
    !user && 'SQL_ADMIN_USER/SQL_USER',
    !password && 'SQL_ADMIN_PASSWORD/SQL_PASSWORD',
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`DATABASE_URL is not set and the discrete variables are missing: ${missing.join(', ')}`);
  }
  return {
    config: {
      host,
      port: Number(process.env['SQL_PORT'] || 5432),
      database,
      user,
      password,
      ssl,
      max: 1,
    },
    target: `${host}/${database}`,
  };
}

export function createScriptPool(): { pool: Pool; target: string } {
  const { config, target } = resolveConnection();
  return { pool: new Pool(config), target };
}
