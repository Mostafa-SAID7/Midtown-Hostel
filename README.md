# New Midtown Cairo — Hospitality Platform & Hotel Management System

Multilingual (English LTR / Arabic RTL) hospitality platform, transaction-safe reservation engine, modular Express REST API, and Hotel Administration Console for **New Midtown Cairo** (`8 Gawad Housny, 4th Floor, Cairo, Egypt`).

## Architecture Overview

- **Public Hotel Website** (`src/apps/website/`): Bilingual EN/AR (`dir="ltr"` / `dir="rtl"`), Light & Dark themes, live room availability search, room detail views, facilities, interactive gallery lightbox, Downtown Cairo map, direct review submission, reservation lookup/cancellation, and front-desk contact form.
- **Hotel Administration Console** (`src/apps/admin/`, route `/admin`): Firebase Google Auth + PostgreSQL RBAC (`Super Admin`, `Hotel Owner`, `General Manager`, `Receptionist`, `Reservation Manager`, `Content Manager`, `Accountant`, `Housekeeping Manager`), Front Desk KPIs, Reservations & Unit Assignment, Room Types & Housekeeping Matrix, Daily Rates / Restrictions / Promos, Guests Directory, Multilingual CMS & Review Moderation, Authorized Media Library upload, Staff & Audit Logs, Financial Reports + CSV export, and Source-of-Truth Registry.
- **Modular Express Backend** (`server.ts`, `src/server/`): Versioned `/api/v1/*` API, OpenAPI 3.0 spec (`/api/v1/openapi.json`), PostgreSQL + Drizzle ORM (`src/db/schema.ts`), transaction-safe booking engine with PostgreSQL advisory locking (`pg_advisory_xact_lock`) to prevent double-bookings, server-side pricing snapshots, and extensible Payment & Channel Manager adapters.

## Local Development

Requirements: Node.js 22.12+ and Bun.

```bash
bun install --frozen-lockfile
bun run dev
```

## Production Build & Runtime

The production build emits both the Vite client bundle (`dist/`) and a bundled Node.js server (`dist-server/server.js`). Production startup does not depend on the `tsx` development runner.

```bash
bun install --frozen-lockfile
bun run lint
bun run build
NODE_ENV=production bun run start
```

The production process verifies PostgreSQL before binding its HTTP listener. Configure `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, and `ADMIN_OWNER_EMAIL` before deployment. Set `SQL_SSL=true` when required by the database provider, and configure exact browser origins in `CORS_ORIGINS` (comma-separated, origin only).

## Database Lifecycle

Drizzle configuration lives at `src/db/drizzle.config.ts`.

- `bun run db:generate` creates a versioned migration from schema changes.
- Review the generated SQL and commit it with the application change.
- `bun run db:migrate` applies committed migrations as a controlled deployment step.
- `bun run db:check` checks migration consistency.

Do not run schema generation or destructive schema synchronization against production as an automatic application-startup action. Back up production data and test each migration against a staging copy first.

## Health, Logs & Metrics

- `/livez`: process liveness only.
- `/readyz` and `/api/v1/health`: bounded PostgreSQL readiness checks.
- HTTP logs are structured JSON and include a validated correlation ID. Request bodies, query strings, bearer tokens, and guest details are intentionally excluded.
- `/internal/metrics` returns in-memory request/error/latency counters and PostgreSQL pool saturation only when a strong `METRICS_TOKEN` is configured and supplied as a Bearer token. Metrics reset when the process restarts; use an external monitoring backend for durable history and alerting.

## Operational Security Notes

- Super Admin bootstrap requires a Firebase-verified email that exactly matches `ADMIN_OWNER_EMAIL`. There is no first-user privilege fallback. The one-time bootstrap is serialized and audited.
- Reservation lookup/cancellation currently have stricter IP-based rate limits and lookup data minimization. A one-time email verification workflow is still required before these endpoints are suitable for high-risk production use; configure a transactional email provider before enabling that capability.
- Media upload still requires durable object storage, content-signature validation, safe image re-encoding, and malware-scanning or an approved risk-based control.
- CI currently enforces TypeScript validation and the production build. Automated database integration, browser, accessibility, and end-to-end suites remain follow-up work.
