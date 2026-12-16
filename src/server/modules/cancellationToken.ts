import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Signed cancellation tokens.
 *
 * A guest cancels with the booking reference plus a token that was issued to them when
 * they booked. The token is an HMAC over the reference and an expiry, so nothing has to be
 * stored, it cannot be guessed from the reference, it stops working after it expires, and
 * rotating the secret invalidates every outstanding token.
 *
 * The secret is CANCELLATION_TOKEN_SECRET when set. Until that variable exists, the XPay
 * webhook secret is used as the signing key, because it is already a server-only secret in
 * production; a deployment with neither refuses to issue tokens instead of falling back to
 * a guessable default.
 */

export const CANCELLATION_TOKEN_TTL_DAYS = 30;

export type CancellationTokenCheck =
  | { ok: true; expiresAt: Date }
  | { ok: false; reason: 'not_configured' | 'malformed' | 'expired' | 'bad_signature' };

function signingSecret(): string | null {
  const dedicated = process.env['CANCELLATION_TOKEN_SECRET']?.trim();
  if (dedicated) return dedicated;
  const fallback = process.env['XPAY_WEBHOOK_SECRET']?.trim();
  return fallback ? fallback : null;
}

function sign(secret: string, bookingReference: string, expiresAtMs: number): string {
  return createHmac('sha256', secret).update(`${bookingReference}|${expiresAtMs}`).digest('base64url');
}

export function issueCancellationToken(
  bookingReference: string,
  now: Date = new Date(),
): { token: string; expiresAt: Date } | null {
  const secret = signingSecret();
  if (!secret) return null;
  const reference = bookingReference.trim().toUpperCase();
  if (!reference) return null;
  const expiresAtMs = now.getTime() + CANCELLATION_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  const token = `${expiresAtMs}.${sign(secret, reference, expiresAtMs)}`;
  return { token, expiresAt: new Date(expiresAtMs) };
}

export function verifyCancellationToken(
  bookingReference: string,
  token: string | undefined,
  now: Date = new Date(),
): CancellationTokenCheck {
  const secret = signingSecret();
  if (!secret) return { ok: false, reason: 'not_configured' };
  const reference = bookingReference.trim().toUpperCase();
  const value = (token ?? '').trim();
  const separator = value.indexOf('.');
  if (separator <= 0 || separator === value.length - 1) return { ok: false, reason: 'malformed' };

  const expiresRaw = value.slice(0, separator);
  const provided = value.slice(separator + 1);
  const expiresAtMs = Number(expiresRaw);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= 0) return { ok: false, reason: 'malformed' };

  const expected = sign(secret, reference, expiresAtMs);
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return { ok: false, reason: 'bad_signature' };
  }
  if (expiresAtMs <= now.getTime()) return { ok: false, reason: 'expired' };
  return { ok: true, expiresAt: new Date(expiresAtMs) };
}

/** Only used to keep tokens distinct when several are issued in the same millisecond. */
export function cancellationTokenNonce(): string {
  return randomUUID();
}
