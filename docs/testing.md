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

The two files share one database and `booking-inventory.test.ts` clears every booking for
the hotel between subtests, which cascades to payments. They therefore run one file at a time
(`--test-concurrency=1`); in parallel the webhook file sees rows the other file has just
deleted, and the run goes red for a reason that has nothing to do with the code under test.

| file | covers |
| --- | --- |
| `tests/integration/booking-inventory.test.ts` | an occupied unit is never quoted; N+1 concurrent reservations against N units give exactly N reservations and no shared unit; promotion usage limits; idempotency key deduplication and reuse rejection; a closed date is refused, not quoted |
| `tests/integration/webhook-reconcile.test.ts` | amount mismatch and wrong currency are refused and leave the booking unpaid; the exact amount settles the booking once and marks the payment captured; a replayed event is a no-op; a bad signature never reaches the database; a live-mode event is refused in test mode; `payment.failed` marks the payment failed without touching the booking |

CI runs every suite in `.github/workflows/ci.yml`, one job each: `validate` (typecheck and
production build), `unit` (`npm test`), `integration` (`postgres:16` service container,
migrations applied, then `npm run test:integration`), `api` (production server started
against a `postgres:16` service container, then `npm run test:api`) and `e2e` (same, plus
the Playwright Chrome channel, then `npm run test:e2e`). The integration and API jobs fail
if their suite reports that it skipped itself for a missing environment variable, so a
green check always means the tests ran.

## Component tests - part of `npm test`

`tests/components/booking-form.test.tsx` renders the real booking page with React Testing
Library over jsdom, with `fetch` stubbed:

- the page asks `/api/v1/availability` with the searched dates and shows the room, the
  stay total and the nightly rate
- opening the page does not create a reservation (no call to `/api/v1/bookings`)
- choosing a room reveals the guest form, whose name and email fields are required
- the reservations screen asks for a cancellation token

## Browser journeys - `npm run test:e2e`

Playwright, driven by the system Chrome (`channel: 'chrome'`, no browser download), against
an already-running app:

```bash
npm run build
PLAYWRIGHT_BASE_URL=http://localhost:4173 npm run test:e2e
```

`tests/e2e/journey.spec.ts` covers the booking page quoting availability through choosing a
room to the guest form, the reservations screen's lookup and token fields, and a layout
assertion that the card price stays on one line and the Reserve button stays inside the
card. Setting `E2E_ALLOW_WRITE=1` additionally submits a reservation, so it is off by
default: the journey should not write rows into whatever database the app is pointed at.

## Auth and role checks through the API - `npm run test:api`

`tests/api/auth.test.ts` needs no Firebase credentials, because it asserts what the API does
for callers who have none:

```bash
API_BASE_URL=https://midtown-hostel-3.vercel.app npm run test:api
```

- every admin endpoint answers 401 without a token
- a malformed bearer token, and an unsigned `alg: none` token with `email_verified: true`,
  are refused rather than trusted
- write endpoints (rooms, media, refunds) stay closed to anonymous callers
- the public API still answers, and lookup and cancellation do not succeed with unknown
  details or an invalid token

## Not covered yet

- Admin-side component tests: the dashboard needs a signed-in Firebase session, so its gate
  is covered by the API auth tests rather than by rendering it.
- RTL/locale rendering of the booking flow.
- A full journey that completes a booking and cancels it with its token, and the admin
  workflow, both of which need a seeded database the test run is allowed to write to.
- Firebase ID token verification against the emulator (the API tests cover the refusal
  paths, not a valid sign-in).

These are tracked in issue #10.
