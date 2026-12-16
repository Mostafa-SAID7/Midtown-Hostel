/**
 * Browser security policy: who may call the API cross-origin, and what the site may load.
 *
 * Both are written as plain data so they can be unit tested without starting Express, and
 * so the policy has one definition instead of a string literal buried in middleware.
 */

export interface CorsPolicyInput {
  /** The site's own origin, from CORS_ORIGIN or APP_URL. */
  configuredOrigin?: string;
  /** Extra exact origins, from CORS_EXTRA_ORIGINS (comma separated). */
  extraOrigins?: string;
  /** Local development only: allow any localhost/127.0.0.1 port. */
  allowLocalhost: boolean;
}

function parseOriginList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Exact-origin allow list. No wildcard host suffixes: an app served from any
 * `*.vercel.app` or `*.run.app` address is not this site, and the site itself is same
 * origin with its API, so it never needs CORS at all.
 */
export function allowedCorsOrigins(input: CorsPolicyInput): string[] {
  const origins = new Set<string>();
  for (const origin of [input.configuredOrigin, ...parseOriginList(input.extraOrigins)]) {
    if (!origin) continue;
    try {
      origins.add(new URL(origin).origin);
    } catch {
      // A malformed value is ignored rather than opened up.
    }
  }
  return [...origins];
}

export function isAllowedOrigin(origin: string | undefined, input: CorsPolicyInput): boolean {
  // Same-origin and server-to-server requests send no Origin header.
  if (!origin) return true;
  const allowed = allowedCorsOrigins(input);
  if (allowed.includes(origin)) return true;
  if (input.allowLocalhost) {
    try {
      const { protocol, hostname } = new URL(origin);
      if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * What the site is allowed to load. Firebase Auth needs its own hosts for sign-in, Google
 * Fonts for the type, and the XPay checkout is a redirect (not a frame), so it is not
 * listed as a frame source.
 */
export function contentSecurityPolicyDirectives(): Record<string, string[]> {
  return {
    'default-src': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'"],
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      'https://apis.google.com',
      'https://*.googleapis.com',
      'https://*.firebaseapp.com',
      'https://*.gstatic.com',
    ],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
    'connect-src': [
      "'self'",
      'https://*.googleapis.com',
      'https://*.firebaseio.com',
      'https://*.firebaseapp.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://api.xpay.app',
    ],
    // The contact page embeds the OpenStreetMap viewer for the hotel's location.
    'frame-src': [
      'https://*.firebaseapp.com',
      'https://accounts.google.com',
      'https://www.openstreetmap.org',
    ],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  };
}
