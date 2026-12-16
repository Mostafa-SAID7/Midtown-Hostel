# Tests

Two layers, one runner (`node:test` through the `tsx` dependency that is already in the
project, so there is no extra test framework to keep in step with Vite or esbuild).

## Unit tests - `npm test`

Deterministic, no database, no network. They run on every push in CI.

| file | covers |
| --- | --- |
| `tests/inventory.test.ts` | room-state rules: occupied, out_of_service, archived, maintenance, inspecting and dirty units are never sellable; overlapping allocations are removed; unassigned allocations reserve capacity; availability and allocation agree; a unit is never handed out twice |
| `tests/pricing.test.ts` | stay-night boundaries, weekend nights, percent/fixed rule adjustments in order, length-of-stay minimum nights, the zero floor, unsupported rule types, promotion windows against stay nights rather than checkout, usage limits, impossible discounts |
| `tests/xpay-signature.test.ts` | HMAC verification over timestamp and raw body, tampered body, missing/malformed header, stale and future timestamps, unpaid Fawry sessions, unknown event types, missing signing secret |

## Integration tests - `npm run test:integration`

These need a real Postgres, because what they test is what the database does under
concurrency. They skip themselves when `TEST_DATABASE_URL` is not set.

```bash
# any scratch database, created from the migrations - never production
export TEST_DATABASE_URL=postgres://user:pass@host:5432/midtown_test
DATABASE_URL=$TEST_DATABASE_URL npm run db:migrate
npm run test:integration
```

| file | covers |
| --- | --- |
| `tests/integration/booking-inventory.test.ts` | an occupied unit is never quoted; N+1 concurrent reservations against N units give exactly N reservations and no shared unit; promotion usage limits; idempotency key deduplication and reuse rejection; a closed date is refused, not quoted |
| `tests/integration/webhook-reconcile.test.ts` | amount mismatch and wrong currency are refused and leave the booking unpaid; the exact amount settles the booking once and marks the payment captured; a replayed event is a no-op; a bad signature never reaches the database; a live-mode event is refused in test mode; `payment.failed` marks the payment failed without touching the booking |

CI runs both layers: the `validate` job starts a `postgres:16` service container, applies
the migrations to it, and then runs the integration tests against it.

## Not covered yet

- Frontend component tests (booking form validation, RTL/locale rendering, admin gating).
- Playwright journeys: search -> availability -> booking -> lookup/cancellation, and the
  admin workflow.
- Firebase token verification against the emulator, and role-permission checks through the
  HTTP API (the current coverage is at the service layer).

These are tracked in issue #10.
