import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

/**
 * Neon (and every other managed Postgres) refuses plaintext connections, so TLS is on by
 * default here and can only be turned off explicitly with SQL_SSL=disable for a local
 * server. DATABASE_URL wins when it is set, which is what Neon hands out and what the
 * Vercel function receives; the discrete SQL_* variables stay for the existing local setup.
 */
const connectionString = process.env['DATABASE_URL']?.trim();
const sslConfig = process.env['SQL_SSL'] === 'disable' ? false : { rejectUnauthorized: false };

export const createPool = () => {  if (!global._postgresPool) {
    global._postgresPool = new Pool(
      connectionString
        ? {
            connectionString,
            ssl: sslConfig,
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 5000,
          }
        : {
            host: process.env['SQL_HOST'],
            port: Number(process.env['SQL_PORT'] || 5432),
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME'],
            ssl: sslConfig,
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 5000,
          },
    );

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
export { pool };

/**
 * Fails fast when the process has no usable database configuration, with a message that
 * names the missing variables instead of a connection error to "undefined".
 * Returns null when the configuration is usable.
 */
export function describeDatabaseConfigProblem(): string | null {
  if (connectionString) return null;
  const missing = [
    !process.env['SQL_HOST'] && 'SQL_HOST',
    !process.env['SQL_DB_NAME'] && 'SQL_DB_NAME',
    !(process.env['SQL_USER'] || process.env['SQL_ADMIN_USER']) && 'SQL_USER',
    !(process.env['SQL_PASSWORD'] || process.env['SQL_ADMIN_PASSWORD']) && 'SQL_PASSWORD',
  ].filter(Boolean);
  if (missing.length === 0) return null;
  return `Database is not configured: set DATABASE_URL, or the discrete variables (missing: ${missing.join(', ')})`;
}

export function isDatabaseConfigured(): boolean {
  return describeDatabaseConfigProblem() === null;
}
