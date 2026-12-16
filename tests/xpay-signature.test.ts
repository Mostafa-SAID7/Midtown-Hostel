import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

const SECRET = 'whsec_test_secret_for_unit_tests';
process.env['XPAY_WEBHOOK_SECRET'] = SECRET;

const { computeSignature, verifyWebhook, SIGNATURE_TOLERANCE_SECONDS } = await import(
  '../src/server/modules/xpay.ts'
);

const NOW = 1_800_000_000;

function envelope(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    id: 'evt_test_1',
    type: 'checkout.session.completed',
    livemode: false,
    data: {
      object: {
        id: 'cs_test_1',
        paymentStatus: 'paid',
        amountTotal: 150000,
        currency: 'EGP',
        metadata: { bookingId: '42' },
      },
    },
    ...overrides,
  });
}

function signedHeaders(body: string, timestamp = String(NOW)) {
  return { 'xpay-signature': `t=${timestamp},v1=${computeSignature(SECRET, timestamp, body)}` };
}

test('a correctly signed paid event verifies and is normalised', () => {
  const body = envelope();
  const result = verifyWebhook(signedHeaders(body), body, NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.event.eventId, 'evt_test_1');
  assert.equal(result.event.type, 'payment.completed');
  assert.equal(result.event.sessionId, 'cs_test_1');
  assert.equal(result.event.amountMinorUnits, 150000);
  assert.equal(result.event.currency, 'EGP');
  assert.equal(result.event.metadata['bookingId'], '42');
  assert.equal(result.event.livemode, false);
});

test('a tampered body fails the signature', () => {
  const body = envelope();
  const headers = signedHeaders(body);
  const tampered = body.replace('150000', '1');
  const result = verifyWebhook(headers, tampered, NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, 'bad_signature');
});

test('an unsigned or malformed header is refused', () => {
  const body = envelope();
  assert.equal(verifyWebhook({}, body, NOW).ok, false);
  const noHeader = verifyWebhook({}, body, NOW);
  assert.equal(noHeader.ok === false && noHeader.reason, 'missing_header');
  const malformed = verifyWebhook({ 'xpay-signature': 'garbage' }, body, NOW);
  assert.equal(malformed.ok === false && malformed.reason, 'malformed_header');
});

test('an old signature is rejected even when the signature itself is valid', () => {
  const body = envelope();
  const stale = String(NOW - SIGNATURE_TOLERANCE_SECONDS - 2);
  const result = verifyWebhook(signedHeaders(body, stale), body, NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, 'stale_timestamp');
});

test('a future-dated signature is rejected too', () => {
  const body = envelope();
  const ahead = String(NOW + SIGNATURE_TOLERANCE_SECONDS + 2);
  const result = verifyWebhook(signedHeaders(body, ahead), body, NOW);
  assert.equal(result.ok === false && result.reason, 'stale_timestamp');
});

test('a Fawry-style unpaid session is not treated as paid', () => {
  const body = JSON.stringify({
    id: 'evt_test_2',
    type: 'checkout.session.completed',
    livemode: false,
    data: { object: { id: 'cs_test_2', paymentStatus: 'unpaid', amountTotal: 5000, currency: 'EGP' } },
  });
  const result = verifyWebhook(signedHeaders(body), body, NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, 'unsupported_event');
});

test('an unknown event type is ignored, not guessed at', () => {
  const body = envelope({ type: 'customer.created' });
  const result = verifyWebhook(signedHeaders(body), body, NOW);
  assert.equal(result.ok === false && result.reason, 'unsupported_event');
});

test('no signing secret means nothing verifies', () => {
  const body = envelope();
  const headers = signedHeaders(body);
  const saved = process.env['XPAY_WEBHOOK_SECRET'];
  delete process.env['XPAY_WEBHOOK_SECRET'];
  try {
    const result = verifyWebhook(headers, body, NOW);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, 'not_configured');
  } finally {
    process.env['XPAY_WEBHOOK_SECRET'] = saved;
  }
});

test('the signature is HMAC-SHA256 over timestamp and raw body', () => {
  const body = envelope();
  const expected = createHmac('sha256', SECRET).update(`${NOW}.${body}`).digest('hex');
  assert.equal(computeSignature(SECRET, String(NOW), body), expected);
});
