# Security & Data Protection Model

- **Authentication**: Firebase ID tokens verified server-side with `firebase-admin` (`adminAuth.verifyIdToken`) on every `/api/v1/admin/*` request.
- **Role-Based Access Control (RBAC)**: 8 hospitality roles and 15 granular permissions stored in PostgreSQL (`roles`, `permissions`, `role_permissions`, `users`) enforced by `requirePermission(...)` middleware.
- **Transaction & Concurrency Safety**: Reservations execute inside `db.transaction` with `pg_advisory_xact_lock(roomTypeId)` and server-side overlap checks (`checkInDate < reqOut AND checkOutDate > reqIn`) to prevent double-booking race conditions.
- **Pricing Integrity**: All nightly rates, seasonal/weekend adjustments, promo discounts, and taxes are calculated exclusively on the server and persisted as an immutable `pricing_snapshot` JSON record.
- **Upload & Path Confinement**: Media uploads enforce MIME type allowlisting (`image/jpeg`, `image/png`, `image/webp`), 5 MB size limits, randomized filenames, and `path.resolve` directory confinement under `public/uploads/`.
- **HTTP Hardening & Auditing**: `helmet`, explicit `CORS` origin checks, `express-rate-limit`, Zod input validation, CSV formula neutralization, and immutable `audit_logs` on administrative mutations.
