import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

/**
 * drizzle-kit needs a direct (non-pooled) connection to run DDL, so it takes
 * DATABASE_URL_DIRECT when Neon provides one, then DATABASE_URL, then the discrete SQL_*
 * variables. TLS is on unless SQL_SSL=disable, because a managed Postgres rejects
 * plaintext connections and the previous ssl:false made every push fail there.
 */
const databaseUrl =
  process.env['DATABASE_URL_DIRECT']?.trim() || process.env['DATABASE_URL']?.trim() || '';
const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];
const useSsl = process.env['SQL_SSL'] !== 'disable';

if (!databaseUrl && !sqlHost) throw new Error('SQL_HOST must be set in environment variables.');
if (!databaseUrl && !sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
if (!databaseUrl && !user) throw new Error('SQL_ADMIN_USER must be set in environment variables.');
if (!databaseUrl && !password) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? { url: databaseUrl, ssl: useSsl ? { rejectUnauthorized: false } : false }
    : {
        host: sqlHost as string,
        port: Number(process.env['SQL_PORT'] || 5432),
        user: user as string,
        password: password as string,
        database: sqlDbName as string,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
      },
  verbose: true,
});
