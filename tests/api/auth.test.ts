import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Auth and role checks through the HTTP API.
 *
 * These need no Firebase credentials: they assert what the API does for a caller who has
 * no token, a malformed one, or a token that is not a real Firebase ID token. Point
 * API_BASE_URL at a running instance (production is fine - nothing here writes):
 *   API_BASE_URL=https://midtown-hostel-3.vercel.app npm run test:api
 */
const base = process.env['API_BASE_URL'];
const skip = base ? false : 'API_BASE_URL is not set';

async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // leave as text
  }
  return { status: response.status, body };
}

const adminPaths = ['/api/v1/admin/me', '/api/v1/admin/overview', '/api/v1/admin/bookings', '/api/v1/admin/media'];

test('admin endpoints refuse a request with no token', { skip }, async () => {
  for (const path of adminPaths) {
    const { status } = await call(path);
    assert.equal(status, 401, `${path} must answer 401 without a token`);
  }
});

test('admin endpoints refuse a malformed bearer token', { skip }, async () => {
  for (const path of adminPaths) {
    const { status } = await call(path, { headers: { Authorization: 'Bearer not-a-jwt' } });
    assert.ok([401, 403].includes(status), `${path} must refuse a junk token, got ${status}`);
  }
});

test('a well-formed but unsigned token is refused, never trusted', { skip }, async () => {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'attacker', email: 'attacker@example.test', email_verified: true, exp: 4_000_000_000 }),
  ).toString('base64url');
  const forged = `${header}.${payload}.`;
  const { status } = await call('/api/v1/admin/me', { headers: { Authorization: `Bearer ${forged}` } });
  assert.ok([401, 403].includes(status), `an unsigned token must be refused, got ${status}`);
});

test('write endpoints stay closed to anonymous callers', { skip }, async () => {
  const attempts = [
    { path: '/api/v1/admin/rooms', method: 'POST', body: { roomTypeId: 1, roomNumber: 'X1' } },
    { path: '/api/v1/admin/media', method: 'POST', body: {} },
    { path: '/api/v1/admin/bookings/1/refund', method: 'POST', body: { amount: 1, reason: 'test' } },
  ];
  for (const attempt of attempts) {
    const { status } = await call(attempt.path, { method: attempt.method, body: JSON.stringify(attempt.body) });
    assert.ok([401, 403].includes(status), `${attempt.method} ${attempt.path} must be refused, got ${status}`);
  }
});

test('the public API stays open and does not leak guest data', { skip }, async () => {
  const rooms = await call('/api/v1/rooms');
  assert.equal(rooms.status, 200);
  const lookup = await call('/api/v1/bookings/lookup?ref=NMC-000000-AAAAAA&email=nobody@example.test');
  assert.ok([400, 404].includes(lookup.status), `lookup with unknown details must not succeed, got ${lookup.status}`);
  const cancel = await call('/api/v1/bookings/cancel', {
    method: 'POST',
    body: JSON.stringify({ bookingReference: 'NMC-000000-AAAAAA', cancellationToken: '1.2' }),
  });
  assert.ok([400, 403].includes(cancel.status), `cancel without a valid token must be refused, got ${cancel.status}`);
});
