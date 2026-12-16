import assert from 'node:assert/strict';
import test from 'node:test';

const SECRET = 'test-cancellation-secret';
process.env['CANCELLATION_TOKEN_SECRET'] = SECRET;
delete process.env['XPAY_WEBHOOK_SECRET'];

const { issueCancellationToken, verifyCancellationToken, CANCELLATION_TOKEN_TTL_DAYS } = await import(
  '../src/server/modules/cancellationToken.ts'
);

test('a token verifies for the booking it was issued for', () => {
  const issued = issueCancellationToken('NMC-261216-ABC123');
  assert.ok(issued);
  const check = verifyCancellationToken('NMC-261216-ABC123', issued!.token);
  assert.equal(check.ok, true);
  if (check.ok) assert.equal(check.expiresAt.getTime(), issued!.expiresAt.getTime());
});

test('the reference is normalised, so lower case still works', () => {
  const issued = issueCancellationToken('NMC-261216-ABC123');
  assert.equal(verifyCancellationToken(' nmc-261216-abc123 ', issued!.token).ok, true);
});

test('a token for one booking cannot cancel another', () => {
  const issued = issueCancellationToken('NMC-261216-ABC123');
  const check = verifyCancellationToken('NMC-261216-ZZZ999', issued!.token);
  assert.equal(check.ok, false);
  if (!check.ok) assert.equal(check.reason, 'bad_signature');
});

test('a tampered token is refused', () => {
  const issued = issueCancellationToken('NMC-261216-ABC123');
  const [expiry, signature] = issued!.token.split('.');
  const flipped = signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A');
  const check = verifyCancellationToken('NMC-261216-ABC123', `${expiry}.${flipped}`);
  assert.equal(check.ok, false);
  if (!check.ok) assert.equal(check.reason, 'bad_signature');
});

test('an extended expiry cannot be forged', () => {
  const issued = issueCancellationToken('NMC-261216-ABC123');
  const signature = issued!.token.split('.')[1];
  const extended = Date.now() + 400 * 24 * 60 * 60 * 1000;
  const check = verifyCancellationToken('NMC-261216-ABC123', `${extended}.${signature}`);
  assert.equal(check.ok, false);
});

test('an expired token is refused', () => {
  const issued = issueCancellationToken('NMC-261216-ABC123');
  const later = new Date(issued!.expiresAt.getTime() + 1000);
  const check = verifyCancellationToken('NMC-261216-ABC123', issued!.token, later);
  assert.equal(check.ok, false);
  if (!check.ok) assert.equal(check.reason, 'expired');
});

test('the token lives for the documented number of days', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  const issued = issueCancellationToken('NMC-261216-ABC123', now);
  const days = (issued!.expiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
  assert.equal(days, CANCELLATION_TOKEN_TTL_DAYS);
});

test('garbage is rejected without throwing', () => {
  for (const value of ['', 'no-dot', '.', '123.', '.abc', 'abc.def', '0.abc']) {
    const check = verifyCancellationToken('NMC-261216-ABC123', value);
    assert.equal(check.ok, false, `expected ${JSON.stringify(value)} to be refused`);
  }
  assert.equal(verifyCancellationToken('NMC-261216-ABC123', undefined).ok, false);
});

test('with no signing secret nothing is issued or accepted', () => {
  const saved = process.env['CANCELLATION_TOKEN_SECRET'];
  delete process.env['CANCELLATION_TOKEN_SECRET'];
  delete process.env['XPAY_WEBHOOK_SECRET'];
  try {
    assert.equal(issueCancellationToken('NMC-261216-ABC123'), null);
    const check = verifyCancellationToken('NMC-261216-ABC123', '1.abc');
    assert.equal(check.ok, false);
    if (!check.ok) assert.equal(check.reason, 'not_configured');
  } finally {
    process.env['CANCELLATION_TOKEN_SECRET'] = saved;
  }
});

test('the XPay webhook secret is used until a dedicated one is set', () => {
  const saved = process.env['CANCELLATION_TOKEN_SECRET'];
  delete process.env['CANCELLATION_TOKEN_SECRET'];
  process.env['XPAY_WEBHOOK_SECRET'] = 'fallback-secret';
  try {
    const issued = issueCancellationToken('NMC-261216-ABC123');
    assert.ok(issued);
    assert.equal(verifyCancellationToken('NMC-261216-ABC123', issued!.token).ok, true);
  } finally {
    delete process.env['XPAY_WEBHOOK_SECRET'];
    process.env['CANCELLATION_TOKEN_SECRET'] = saved;
  }
});
