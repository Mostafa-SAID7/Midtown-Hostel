import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * The XPay webhook is the only path that can mark a booking paid, so these tests exercise
 * it end to end against a real database: signature, mode, idempotency and the amount
 * reconciliation that stops a crafted callback from settling a booking for the wrong money.
 */
const databaseUrl = process.env['TEST_DATABASE_URL'];
if (databaseUrl) process.env['DATABASE_URL'] = databaseUrl;
const WEBHOOK_SECRET = 'whsec_integration_secret';
process.env['XPAY_WEBHOOK_SECRET'] = WEBHOOK_SECRET;
process.env['PAYMENTS_LIVE_MODE'] = 'false';
const skip = databaseUrl ? false : 'TEST_DATABASE_URL is not set';

const { computeSignature } = await import('../../src/server/modules/xpay.ts');
const { handleXPayWebhook } = await import('../../src/server/modules/xpayWebhook.ts');
const { ensureDatabaseSeeded } = await import('../../src/server/seed/seedData.ts');
const { db, pool } = await import('../../src/db/index.ts');
const { eq } = await import('drizzle-orm');
const { bookings, guests, hotels, payments } = await import('../../src/db/schema.ts');

const NOW = 1_800_000_000;

function signed(rawBody: string, secret = WEBHOOK_SECRET) {
  const t = String(NOW);
  return {
    headers: { 'xpay-signature': `t=${t},v1=${computeSignature(secret, t, rawBody)}` },
    rawBody,
    nowSeconds: NOW,
  };
}

function eventBody(input: {
  eventId: string;
  bookingId: number;
  sessionId: string;
  amountMinorUnits: number;
  currency?: string;
  livemode?: boolean;
}) {
  return JSON.stringify({
    id: input.eventId,
    type: 'checkout.session.completed',
    livemode: input.livemode ?? false,
    data: {
      object: {
        id: input.sessionId,
        paymentStatus: 'paid',
        amountTotal: input.amountMinorUnits,
        currency: input.currency ?? 'EGP',
        metadata: { bookingId: String(input.bookingId) },
      },
    },
  });
}

test('integration: XPay webhook reconciliation', { skip }, async (t) => {
  await ensureDatabaseSeeded();
  const [hotel] = await db.select().from(hotels).limit(1);
  assert.ok(hotel);

  let counter = 0;
  async function makeBooking(totalAmount: string, currency: string) {
    counter += 1;
    const [guest] = await db
      .insert(guests)
      .values({
        hotelId: hotel!.id,
        fullName: 'Webhook Guest',
        email: `webhook${counter}-${Date.now()}@example.test`,
        phone: '+201000000001',
      })
      .returning();
    const [booking] = await db
      .insert(bookings)
      .values({
        bookingReference: `NMC-TEST-${counter}-${Date.now()}`,
        hotelId: hotel!.id,
        guestId: guest.id,
        checkInDate: '2027-05-01',
        checkOutDate: '2027-05-03',
        nights: 2,
        adults: 1,
        children: 0,
        roomsCount: 1,
        status: 'pending_confirmation',
        paymentStatus: 'awaiting_payment',
        currency,
        totalAmount,
        sourceChannel: 'direct_web',
        locale: 'en',
        expiresAt: new Date(Date.now() + 86400000),
      })
      .returning();
    return booking;
  }

  async function makeSession(bookingId: number, sessionId: string, amount: string, fxRate: number) {
    const [row] = await db
      .insert(payments)
      .values({
        bookingId,
        provider: 'xpay',
        providerIntentId: sessionId,
        amount,
        currency: 'EGP',
        status: 'pending',
        metadata: { fxRate },
      })
      .returning();
    return row;
  }

  await t.test('a mismatched amount is refused and the booking stays unpaid', async () => {
    const booking = await makeBooking('1500.00', 'USD');
    await makeSession(booking.id, 'cs_test_mismatch', '45000.00', 30);

    const result = await handleXPayWebhook(
      signed(eventBody({ eventId: 'evt_mismatch_1', bookingId: booking.id, sessionId: 'cs_test_mismatch', amountMinorUnits: 4_000_000 })),
    );
    assert.equal(result.status, 409);
    assert.equal(result.body['error'], 'amount_mismatch');
    assert.equal(result.body['expectedMinorUnits'], 4_500_000);

    const [after] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(after.paymentStatus, 'awaiting_payment');
    assert.equal(after.status, 'pending_confirmation');

    const failed = await db.select().from(payments).where(eq(payments.bookingId, booking.id));
    assert.equal(failed.filter((row) => row.status === 'failed').length, 1);
    assert.equal(failed.filter((row) => row.status === 'captured').length, 0);
  });

  await t.test('a callback in the wrong currency is refused', async () => {
    const booking = await makeBooking('1500.00', 'USD');
    await makeSession(booking.id, 'cs_test_currency', '45000.00', 30);
    const result = await handleXPayWebhook(
      signed(eventBody({ eventId: 'evt_currency_1', bookingId: booking.id, sessionId: 'cs_test_currency', amountMinorUnits: 4_500_000, currency: 'USD' })),
    );
    assert.equal(result.status, 409);
    assert.equal(result.body['error'], 'amount_mismatch');
    const [after] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(after.paymentStatus, 'awaiting_payment');
  });

  await t.test('the exact amount settles the booking once', async () => {
    const booking = await makeBooking('1500.00', 'USD');
    await makeSession(booking.id, 'cs_test_paid', '45000.00', 30);

    const body = eventBody({ eventId: 'evt_paid_1', bookingId: booking.id, sessionId: 'cs_test_paid', amountMinorUnits: 4_500_000 });
    const first = await handleXPayWebhook(signed(body));
    assert.equal(first.status, 200);
    assert.equal(first.body['paid'], true);

    const [after] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(after.paymentStatus, 'paid');
    assert.equal(after.status, 'confirmed');

    const captured = await db.select().from(payments).where(eq(payments.bookingId, booking.id));
    assert.equal(captured.filter((row) => row.status === 'captured').length, 1);

    const replay = await handleXPayWebhook(signed(body));
    assert.equal(replay.status, 200);
    assert.equal(replay.body['duplicate'], true);
    const afterReplay = await db.select().from(payments).where(eq(payments.bookingId, booking.id));
    assert.equal(afterReplay.length, captured.length);
  });

  await t.test('a bad signature never reaches the database', async () => {
    const booking = await makeBooking('1500.00', 'USD');
    await makeSession(booking.id, 'cs_test_badsig', '45000.00', 30);
    const body = eventBody({ eventId: 'evt_badsig_1', bookingId: booking.id, sessionId: 'cs_test_badsig', amountMinorUnits: 4_500_000 });
    const result = await handleXPayWebhook(signed(body, 'whsec_wrong_secret'));
    assert.equal(result.status, 400);
    assert.equal(result.body['error'], 'signature_rejected');

    const [after] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(after.paymentStatus, 'awaiting_payment');
  });

  await t.test('a live-mode event is refused while the integration is in test mode', async () => {
    const booking = await makeBooking('1500.00', 'USD');
    await makeSession(booking.id, 'cs_test_live', '45000.00', 30);
    const body = eventBody({ eventId: 'evt_live_1', bookingId: booking.id, sessionId: 'cs_test_live', amountMinorUnits: 4_500_000, livemode: true });
    const result = await handleXPayWebhook(signed(body));
    assert.equal(result.status, 400);
    assert.equal(result.body['error'], 'mode_mismatch');
  });

  await t.test('a payment.failed event marks the payment failed and leaves the booking alone', async () => {
    const booking = await makeBooking('1500.00', 'USD');
    await makeSession(booking.id, 'cs_test_failed', '45000.00', 30);
    const body = JSON.stringify({
      id: 'evt_failed_1',
      type: 'checkout.session.expired',
      livemode: false,
      data: { object: { id: 'cs_test_failed', paymentStatus: 'unpaid', amountTotal: 4_500_000, currency: 'EGP', metadata: { bookingId: String(booking.id) } } },
    });
    const result = await handleXPayWebhook(signed(body));
    assert.equal(result.status, 200);
    assert.equal(result.body['paid'], false);
    const [after] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(after.paymentStatus, 'awaiting_payment');
    const rows = await db.select().from(payments).where(eq(payments.bookingId, booking.id));
    assert.ok(rows.some((row) => row.status === 'failed'));
  });

  await pool.end();
});
