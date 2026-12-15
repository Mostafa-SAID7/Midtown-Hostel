# New Midtown Cairo — Hospitality Platform & Hotel Management System

Multilingual (English LTR / Arabic RTL) hospitality platform, transaction-safe reservation engine, modular Express REST API, and Hotel Administration Console for **New Midtown Cairo** (`8 Gawad Housny, 4th Floor, Cairo, Egypt`).

## Architecture Overview

- **Public Hotel Website** (`src/apps/website/`): Bilingual EN/AR (`dir="ltr"` / `dir="rtl"`), Light & Dark themes, live room availability search, room detail views, facilities, interactive gallery lightbox, Downtown Cairo map, direct review submission, reservation lookup/cancellation, and front-desk contact form.
- **Hotel Administration Console** (`src/apps/admin/`, route `/admin`): Firebase Google Auth + PostgreSQL RBAC (`Super Admin`, `Hotel Owner`, `General Manager`, `Receptionist`, `Reservation Manager`, `Content Manager`, `Accountant`, `Housekeeping Manager`), Front Desk KPIs, Reservations & Unit Assignment, Room Types & Housekeeping Matrix, Daily Rates / Restrictions / Promos, Guests Directory, Multilingual CMS & Review Moderation, Authorized Media Library upload, Staff & Audit Logs, Financial Reports + CSV export, and Source-of-Truth Registry.
- **Modular Express Backend** (`server.ts`, `src/server/`): Versioned `/api/v1/*` API, OpenAPI 3.0 spec (`/api/v1/openapi.json`), PostgreSQL + Drizzle ORM (`src/db/schema.ts`), transaction-safe booking engine with PostgreSQL advisory locking (`pg_advisory_xact_lock`) to prevent double-bookings, server-side pricing snapshots, and extensible Payment & Channel Manager adapters.

## Quick Verification & Build

- `npm run lint` (`tsc --noEmit`)
- `npm run build` (`vite build`)
- `npm run dev` / `npm start` (`tsx server.ts` on port 3000)
