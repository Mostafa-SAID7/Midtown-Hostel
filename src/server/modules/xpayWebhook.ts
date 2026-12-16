import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { bookings, guests, payments } from '../../db/schema.ts';
import { createCheckoutSession, isXPayConfigured, verifyWebhook } from './xpay.ts';

/**
 * The XPay webhook, and the checkout that feeds it.
 *
 * Order matters and is the whole security argument:
 *   1. verify the signature over the raw bytes   (nothing is trusted before this)
 *   2. claim the event id                        (replays are no-ops)
 *   3. find the booking the event points at      (unknown bookings are refused)
 *   4. reconcile the amount against the booking's own stored total
 *   5. only then write the paid state
 *
 * The browser can never reach step 5: it can only ask the server to open a session.
 */

/** Rounding tolerance in minor units, for a total that was stored as a numeric. */
const AMOUNT_TOLERANCE_MINOR_UNITS = 1;

/**
 * XPay settles this account in EGP, so a USD booking total has to be converted before a
 * session is opened or a charge is reconciled. The rate is configuration, not a constant
 * in code: XPAY_EGP_PER_USD, defaulting to the researched 50.
 */
const CHARGE_CURRENCY = (process.env['XPAY_CHARGE_CURRENCY'] || 'EGP').toUpperCase();
const EGP_PER_USD = Number(process.env['XPAY_EGP_PER_USD'] || '50');

/** The amount this booking should cost in the charge currency, in minor units. */
function expectedChargeMinorUnits(totalAmount: string | null, bookingCurrency: string): number | null {
  const total = Number(totalAmount);
  if (!Number.isFinite(total)) return null;
  const from = (bookingCurrency || 'USD').toUpperCase();
  if (from === CHARGE_CURRENCY) return Math.round(total * 100);
  if (from === 'USD' && CHARGE_CURRENCY === 'EGP' && Number.isFinite(EGP_PER_USD)) {
    return Math.round(total * EGP_PER_USD * 100);
  }
  // No conversion path: refuse rather than charge a wrong number.
  return null;
}

export interface WebhookOutcome {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Drizzle wraps driver errors, so the Postgres code sits somewhere down the cause chain.
 * 23505 is unique_violation, which here always means the event id was already claimed.
 */
function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const candidate = current as { code?: string; cause?: unknown; message?: string };
    if (candidate.code === '23505') return true;
    if (typeof candidate.message === 'string' && /duplicate key|unique constraint/i.test(candidate.message)) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}

export async function handleXPayWebhook(input: {
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
  nowSeconds?: number;
}): Promise<WebhookOutcome> {
  // 1. Signature first, and fail closed when the secret is missing.
  const verification = verifyWebhook(input.headers, input.rawBody, input.nowSeconds);
  if (!verification.ok) {
    return {
      status: verification.reason === 'not_configured' ? 503 : 400,
      body: { error: 'signature_rejected', reason: verification.reason },
    };
  }
  const event = verification.event;

  // Test-mode events must never settle a real booking, and live events must never arrive
  // while this integration is wired for tests.
  const expectLive = process.env['PAYMENTS_LIVE_MODE'] === 'true';
  if (event.livemode !== expectLive) {
    return { status: 400, body: { error: 'mode_mismatch', livemode: event.livemode } };
  }

  const bookingId = Number(event.metadata['bookingId']);
  if (!Number.isInteger(bookingId) || bookingId < 1) {
    return { status: 400, body: { error: 'missing_booking_reference' } };
  }

  // 3. The booking must exist before anything is written.
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) return { status: 404, body: { error: 'unknown_booking' } };

  const expectedMinorUnits = expectedChargeMinorUnits(booking.totalAmount, booking.currency);
  const eventCurrency = (event.currency || CHARGE_CURRENCY).toUpperCase();

  // 2. Idempotency on the provider event id: the unique index on idempotency_key is what
  // makes a replay a no-op instead of a second payment row.
  const idempotencyKey = `xpay:event:${event.eventId}`;
  let paymentRowId: number | null = null;
  try {
    const [inserted] = await db
      .insert(payments)
      .values({
        bookingId,
        provider: 'xpay',
        providerIntentId: event.sessionId,
        idempotencyKey,
        amount: expectedMinorUnits === null ? '0' : (expectedMinorUnits / 100).toFixed(2),
        currency: eventCurrency,
        status: event.type === 'payment.completed' ? 'authorized' : 'failed',
        metadata: {
          eventId: event.eventId,
          eventType: event.type,
          sessionId: event.sessionId,
          reportedAmountMinorUnits: event.amountMinorUnits,
        },
      })
      .returning({ id: payments.id });
    paymentRowId = inserted?.id ?? null;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: 200, body: { ok: true, duplicate: true, eventId: event.eventId } };
    }
    throw error;
  }

  if (event.type === 'payment.failed') {
    if (paymentRowId !== null) {
      await db.update(payments).set({ status: 'failed' }).where(eq(payments.id, paymentRowId));
    }
    return { status: 200, body: { ok: true, paid: false, eventId: event.eventId } };
  }

  // 4. Reconcile against the booking's own total, never against the request.
  const actual = event.amountMinorUnits;
  if (
    expectedMinorUnits === null ||
    actual === null ||
    Math.abs(actual - expectedMinorUnits) > AMOUNT_TOLERANCE_MINOR_UNITS ||
    eventCurrency !== CHARGE_CURRENCY
  ) {
    if (paymentRowId !== null) {
      await db
        .update(payments)
        .set({
          status: 'failed',
          metadata: {
            eventId: event.eventId,
            eventType: event.type,
            sessionId: event.sessionId,
            reason: 'amount_mismatch',
            expectedMinorUnits,
            actualMinorUnits: actual,
            expectedCurrency: booking.currency,
            actualCurrency: eventCurrency,
          },
        })
        .where(eq(payments.id, paymentRowId));
    }
    return {
      status: 409,
      body: { error: 'amount_mismatch', expectedMinorUnits, actualMinorUnits: actual },
    };
  }

  // 5. Verified, reconciled, first time: the only place a booking becomes paid.
  await db
    .update(bookings)
    .set({
      paymentStatus: 'paid',
      status: booking.status === 'pending_confirmation' ? 'confirmed' : booking.status,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId));

  if (paymentRowId !== null) {
    await db.update(payments).set({ status: 'captured' }).where(eq(payments.id, paymentRowId));
  }

  return {
    status: 200,
    body: {
      ok: true,
      paid: true,
      eventId: event.eventId,
      bookingId,
      bookingReference: booking.bookingReference,
    },
  };
}

/**
 * Open a hosted checkout for an existing reservation. The guest proves the booking with
 * the reference and the email they booked with, and the amount comes from the stored
 * booking total, so a crafted client cannot choose what it pays.
 */
export async function startXPayCheckout(input: {
  bookingReference: string;
  email: string;
  returnUrl: string;
}): Promise<WebhookOutcome> {
  if (!isXPayConfigured()) {
    return { status: 503, body: { error: 'payments_not_configured' } };
  }

  const reference = input.bookingReference.trim().toUpperCase();
  const email = input.email.trim().toLowerCase();
  if (!reference || !email) {
    return { status: 400, body: { error: 'booking_reference_and_email_required' } };
  }

  const rows = await db
    .select({ booking: bookings })
    .from(bookings)
    .innerJoin(guests, eq(bookings.guestId, guests.id))
    .where(and(eq(bookings.bookingReference, reference), eq(guests.email, email)))
    .limit(1);
  const booking = rows[0]?.booking;
  if (!booking) return { status: 404, body: { error: 'unknown_booking' } };
  if (booking.paymentStatus === 'paid') return { status: 409, body: { error: 'already_paid' } };
  if (booking.status === 'cancelled') return { status: 409, body: { error: 'booking_cancelled' } };

  const amountMinorUnits = expectedChargeMinorUnits(booking.totalAmount, booking.currency);
  if (amountMinorUnits === null || amountMinorUnits < 1) {
    return { status: 409, body: { error: 'booking_has_no_total' } };
  }

  const session = await createCheckoutSession({
    amountMinorUnits,
    currency: CHARGE_CURRENCY,
    description: `New Midtown Cairo reservation ${booking.bookingReference}`,
    returnUrl: input.returnUrl,
    metadata: { bookingId: String(booking.id), bookingRef: booking.bookingReference },
  });

  await db
    .update(bookings)
    .set({ paymentStatus: 'awaiting_payment', updatedAt: new Date() })
    .where(eq(bookings.id, booking.id));

  await db.insert(payments).values({
    bookingId: booking.id,
    provider: 'xpay',
    providerIntentId: session.id,
    idempotencyKey: `xpay:session:${session.id}`,
    amount: (amountMinorUnits / 100).toFixed(2),
    currency: CHARGE_CURRENCY,
    status: 'pending',
    metadata: { sessionId: session.id, createdFrom: 'checkout' },
  });

  return {
    status: 200,
    body: {
      sessionId: session.id,
      url: session.url,
      amountMinorUnits,
      currency: CHARGE_CURRENCY,
      bookingReference: booking.bookingReference,
    },
  };
}
