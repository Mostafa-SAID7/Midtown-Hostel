# Database lifecycle

The schema lives in `src/db/schema.ts`. Every change to it ships as a committed Drizzle
migration in `drizzle/`, and the application never creates or alters tables at request
time.

## Environment

| variable | purpose |
| --- | --- |
| `DATABASE_URL` | pooled connection string the application uses (Neon hands this out) |
| `DATABASE_URL_DIRECT` | optional direct connection used by `drizzle-kit` and the scripts for DDL |
| `SQL_HOST`, `SQL_PORT`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` | discrete alternative for a local server; used when `DATABASE_URL` is unset |
| `SQL_SSL` | set to `disable` only for a local server without TLS; TLS is on by default everywhere |

`server.ts` refuses to start in production when neither `DATABASE_URL` nor the discrete
variables are present, and `/readyz` answers `503` with `postgres: "not_configured"` in
the serverless function, where the process cannot exit.

## Create a new database from migrations

```bash
DATABASE_URL=postgres://... npm run db:migrate     # applies drizzle/ in order
DATABASE_URL=postgres://... npm run db:status      # exits 0 only when nothing is pending
```

`db:migrate` uses the same TLS and connection rules as the application, records each
applied migration in `drizzle.__drizzle_migrations`, and exits non-zero on the first
failure, so a deploy pipeline can stop there.

## Change the schema

```bash
npm run db:generate     # writes drizzle/000N_*.sql plus drizzle/meta/
# review the SQL, commit both, then:
npm run db:migrate      # in the target environment
npm run db:status       # confirm nothing is pending
```

Generated migrations are additive by default. A destructive change (dropping or
renaming a column) needs its own reviewed migration, because the running version of the
application must keep working until the new one is promoted.

## Existing database created with `drizzle-kit push`

The production database was created with `drizzle-kit push` before migrations were
committed, so it already has the schema but no history. Stamp the history once:

```bash
DATABASE_URL=postgres://... npm run db:baseline -- --confirm
```

It refuses to run against a database that does not already have `public.bookings`, and
it only writes `drizzle.__drizzle_migrations` rows; it never runs DDL. After that,
`db:status` reports the database as up to date and `db:migrate` becomes a no-op.

## Deployment order

1. `npm run db:migrate` against the target database (a separate step, never on request).
2. `npm run db:status`, which exits `2` when a committed migration is still pending.
3. Promote the deployment. Set `REQUIRE_MIGRATIONS=true` on it once history exists, and
   `/readyz` then answers `503` if the database has no applied migrations.

## Health endpoints

| endpoint | meaning |
| --- | --- |
| `/livez` | the process is up. No dependencies. |
| `/readyz` | `SELECT 1` against Postgres, plus the applied migration count. `503` when Postgres is unreachable, not configured, or migrations are required and missing. |
| `/api/v1/health` | the same database check, for the existing API clients. |

## Rollback

Migrations are forward-only; Drizzle does not generate down-migrations.

- A migration that only adds objects can be left in place while the previous application
  version runs.
- To undo data or schema damage, restore the Neon branch to a point in time before the
  migration (Neon keeps history per branch), then run `db:status` to confirm.
- If the damage is contained, write a new forward migration that reverses it, so every
  environment converges on the same history.
