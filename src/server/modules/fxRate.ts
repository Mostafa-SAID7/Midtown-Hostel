/**
 * The USD to EGP rate the checkout charges at.
 *
 * Source: open.er-api.com (exchangerate-api's free endpoint). Chosen over the ECB-based
 * frankfurter because frankfurter carries no EGP quote at all, and this one needs no key
 * and states its own update time, which is what makes the rate auditable later.
 *
 * The rate is cached for an hour in the function's memory, so a checkout does not wait on
 * a third party and a busy day stays far inside the free limit. If a refresh fails the
 * last good rate is reused; if there has never been a good rate the caller gets null and
 * refuses to charge rather than guessing. XPAY_EGP_PER_USD pins the rate and wins over
 * everything, so a wrong rate can be fixed by hand without a deploy.
 */
const SOURCE_URL = 'https://open.er-api.com/v6/latest/USD';
const CACHE_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4000;
/** Sanity bounds: an EGP quote outside this range is treated as a bad response. */
const MIN_PLAUSIBLE_RATE = 1;
const MAX_PLAUSIBLE_RATE = 1000;

export type FxRateSource = 'env' | 'live' | 'cached' | 'stale';

export interface FxRate {
  rate: number;
  source: FxRateSource;
  /** The provider's own timestamp for the quote, or null when pinned by configuration. */
  asOf: string | null;
}

let lastGood: { rate: number; asOf: string | null } | null = null;
let cachedAt = 0;

export function pinnedRate(): number | null {
  const raw = process.env['XPAY_EGP_PER_USD']?.trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export async function usdToEgpRate(): Promise<FxRate | null> {
  const pinned = pinnedRate();
  if (pinned !== null) return { rate: pinned, source: 'env', asOf: null };

  if (lastGood && Date.now() - cachedAt < CACHE_TTL_MS) {
    return { rate: lastGood.rate, source: 'cached', asOf: lastGood.asOf };
  }

  try {
    const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`rate source answered ${response.status}`);
    const payload = (await response.json()) as {
      result?: string;
      rates?: Record<string, number>;
      time_last_update_utc?: string;
    };
    const rate = Number(payload?.rates?.['EGP']);
    if (
      payload?.result === 'success' &&
      Number.isFinite(rate) &&
      rate >= MIN_PLAUSIBLE_RATE &&
      rate <= MAX_PLAUSIBLE_RATE
    ) {
      lastGood = { rate, asOf: payload.time_last_update_utc ?? null };
      cachedAt = Date.now();
      return { rate, source: 'live', asOf: lastGood.asOf };
    }
    throw new Error('rate source did not return a plausible EGP quote');
  } catch (error) {
    console.error('FX rate refresh failed:', error);
    if (lastGood) return { rate: lastGood.rate, source: 'stale', asOf: lastGood.asOf };
    return null;
  }
}
