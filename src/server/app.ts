import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import type { PoolClient } from 'pg';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { isDatabaseConfigured, pool } from '../db/index.ts';
import { contentSecurityPolicyDirectives, isAllowedOrigin } from './securityHeaders.ts';
import { getStoredObject } from './modules/mediaStorage.ts';
import { handleXPayWebhook, startXPayCheckout } from './modules/xpayWebhook.ts';
import { publicRouter } from './routes/publicRoutes.ts';
import { adminRouter } from './routes/adminRoutes.ts';

/**
 * The API as a plain Express app, with no listener attached.
 *
 * Two entry points use it: server.ts for local development and the static host, and
 * api/[...path].ts as a Vercel serverless function in production. Keeping the app in one
 * place is what makes /api/v1 real in production instead of a 404, and it is the reason
 * this file has no vite import and no static file serving in it.
 */
interface SchemaState {
  appliedMigrations: number;
  historyTable: 'present' | 'missing';
}

// Readiness is polled, so the migration count is cached briefly: it changes only when a
// deployment step runs, and one query per probe is wasted work against a pooled database.
const SCHEMA_CACHE_MS = 30_000;
let cachedSchemaState: { at: number; state: SchemaState } | null = null;

async function readSchemaState(client: PoolClient): Promise<SchemaState> {
  if (cachedSchemaState && Date.now() - cachedSchemaState.at < SCHEMA_CACHE_MS) {
    return cachedSchemaState.state;
  }
  let state: SchemaState = { appliedMigrations: 0, historyTable: 'missing' };
  try {
    const { rows } = await client.query<{ count: string }>(
      'select count(*)::text as count from drizzle.__drizzle_migrations',
    );
    state = { appliedMigrations: Number(rows[0]?.count ?? 0), historyTable: 'present' };
  } catch (error) {
    const code = (error as { code?: string }).code;
    // 42P01 undefined_table, 3F000 invalid_schema_name: migrations were never run here.
    if (code !== '42P01' && code !== '3F000') throw error;
  }
  cachedSchemaState = { at: Date.now(), state };
  return state;
}

export function createApp() {  const app = express();
  app.set('trust proxy', 1);

  // Security headers. The CSP is enforced, not disabled: it names the hosts the site
  // actually loads (itself, Google Fonts, Firebase Auth) and forbids the rest.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: contentSecurityPolicyDirectives(),
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    }),
  );

  // Exact-origin CORS allow list. The site and its API share an origin in production, so
  // cross-origin access is only for the origins named in CORS_ORIGIN / CORS_EXTRA_ORIGINS;
  // localhost is allowed outside production for local work.
  const corsPolicy = {
    configuredOrigin: process.env['CORS_ORIGIN'] || process.env['APP_URL'],
    extraOrigins: process.env['CORS_EXTRA_ORIGINS'],
    allowLocalhost: process.env['NODE_ENV'] !== 'production',
  };
  app.use(
    cors({
      origin: (origin, callback) => {
        // A denied origin gets no CORS headers; the guard below turns it into a clear 403
        // instead of an unhandled middleware error.
        callback(null, isAllowedOrigin(origin, corsPolicy));
      },
      credentials: true,
    }),
  );
  app.use((req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (isAllowedOrigin(origin, corsPolicy)) {
      next();
      return;
    }
    res.status(403).json({ error: 'Origin not allowed' });
  });

  // Correlation ID and per-route request metrics, ported from the production-readiness
  // branch. The metrics are exposed behind METRICS_TOKEN at /internal/metrics.
  const requestMetrics = new Map<
    string,
    { count: number; clientErrors: number; serverErrors: number; totalDurationMs: number }
  >();
  const safeCorrelationId = (value: string | undefined) =>
    value && /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : crypto.randomUUID();

  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const correlationId = safeCorrelationId(
      typeof req.headers['x-correlation-id'] === 'string' ? req.headers['x-correlation-id'] : undefined,
    );
    res.locals['correlationId'] = correlationId;
    res.setHeader('X-Correlation-ID', correlationId);
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const routeLabel = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.baseUrl || 'unmatched';
      const metric = requestMetrics.get(routeLabel) ?? {
        count: 0,
        clientErrors: 0,
        serverErrors: 0,
        totalDurationMs: 0,
      };
      metric.count += 1;
      metric.totalDurationMs += durationMs;
      if (res.statusCode >= 500) metric.serverErrors += 1;
      else if (res.statusCode >= 400) metric.clientErrors += 1;
      requestMetrics.set(routeLabel, metric);
      // One structured line per request: correlation id, method, path, status, duration.
      console.info(
        JSON.stringify({
          level: res.statusCode >= 500 ? 'error' : 'info',
          event: 'http_request',
          correlationId,
          method: req.method,
          path: req.originalUrl.split('?')[0],
          statusCode: res.statusCode,
          durationMs: Number(durationMs.toFixed(2)),
          route: routeLabel,
        }),
      );
    });
    next();
  });

  // The XPay webhook verifies an HMAC over the exact bytes XPay sent, so this path keeps
  // the raw buffer and is mounted before the JSON parser. Express marks the body as read,
  // so express.json() below leaves these requests alone.
  app.use('/api/v1/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }));

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Rate limiting on API endpoints
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  // Tighter limits on the endpoints that can be used to fish for a reservation: the public
  // lookup and the cancellation flow, ported from the production-readiness branch.
  app.use(
    '/api/v1/bookings/lookup',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 8,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many reservation verification attempts. Try again later.' },
    }),
  );
  app.use(
    '/api/v1/bookings/cancel',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 5,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many cancellation attempts. Try again later.' },
    }),
  );

  // Liveness is process-only; readiness actually asks Postgres, so a broken database is
  // reported as such instead of a cheerful static ok.
  app.get('/livez', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.get('/readyz', async (_req, res) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ ok: false, dependencies: { postgres: 'not_configured' } });
      return;
    }
    try {
      const client = await pool.connect();
      try {
        await client.query('SELECT 1');
        const schema = await readSchemaState(client);
        const requireMigrations = process.env['REQUIRE_MIGRATIONS'] === 'true';
        const migrationsOk = !requireMigrations || schema.appliedMigrations > 0;
        res.status(migrationsOk ? 200 : 503).json({
          ok: migrationsOk,
          dependencies: { postgres: 'ready' },
          schema: {
            appliedMigrations: schema.appliedMigrations,
            historyTable: schema.historyTable,
            required: requireMigrations,
          },
        });
      } finally {
        client.release();
      }
    } catch {
      res.status(503).json({ ok: false, dependencies: { postgres: 'unavailable' } });
    }
  });

  app.get('/internal/metrics', (req, res) => {
    const expected = process.env['METRICS_TOKEN'];
    const provided = req.headers.authorization;
    if (!expected || !provided?.startsWith('Bearer ')) {
      res.status(404).end();
      return;
    }
    const expectedBuffer = Buffer.from(expected);
    const providedBuffer = Buffer.from(provided.slice('Bearer '.length));
    if (
      expectedBuffer.length !== providedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, providedBuffer)
    ) {
      res.status(404).end();
      return;
    }
    res.json({
      requests: [...requestMetrics.entries()].map(([route, metric]) => ({
        route,
        ...metric,
        averageDurationMs: metric.count ? Number((metric.totalDurationMs / metric.count).toFixed(2)) : 0,
      })),
      postgresPool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
    });
  });

  // Site images are served from object storage when it is configured, with a year-long
  // cache header, because the bucket is private and cannot be made public. This runs
  // before the static mount so it wins in production and in a local checkout that still
  // has the files on disk. Both paths exist because vercel.json rewrites /uploads/* to
  // /api/uploads/* for the function, while a local server hits /uploads/* directly.
  const serveStoredImage: express.RequestHandler = async (req, res, next) => {
    const file = path.basename(String(req.params['file'] || ''));
    if (!file || file.includes('..')) {
      next();
      return;
    }
    const object = await getStoredObject(`site/${file}`);
    if (!object) {
      next();
      return;
    }
    res.setHeader('Content-Type', object.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    if (object.contentLength) res.setHeader('Content-Length', String(object.contentLength));
    object.body.on('error', (err) => {
      console.error('Streaming stored image failed:', err);
      res.destroy(err as Error);
    });
    object.body.pipe(res);
  };
  app.get('/api/uploads/site/:file', serveStoredImage);
  app.get('/uploads/site/:file', serveStoredImage);

  // Uploaded media lives on disk locally. A serverless function has a read-only
  // filesystem, so this is best-effort there and never a reason to fail a request.
  try {
    const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    app.use('/uploads', express.static(uploadsDir));
  } catch (error) {
    console.warn('Uploads directory unavailable, skipping static mount:', error);
  }

  // Mount versioned API routes
  app.use('/api/v1', publicRouter);
  app.use('/api/v1/admin', adminRouter);

  // XPay: the callback is authenticated by its signature, not by a session.
  app.post('/api/v1/payments/webhook/xpay', async (req, res) => {
    try {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      const outcome = await handleXPayWebhook({ headers: req.headers, rawBody: raw });
      res.status(outcome.status).json(outcome.body);
    } catch (error) {
      console.error('XPay webhook error:', error);
      res.status(500).json({ error: 'webhook_processing_failed' });
    }
  });

  // Opening a hosted checkout for an existing reservation.
  app.post('/api/v1/payments/checkout', async (req, res) => {
    try {
      const body = (req.body ?? {}) as { bookingReference?: string; email?: string; returnUrl?: string };
      const outcome = await startXPayCheckout({
        bookingReference: String(body.bookingReference ?? ''),
        email: String(body.email ?? ''),
        returnUrl: String(body.returnUrl ?? 'https://midtown-hostel-3.vercel.app/booking-confirmed'),
      });
      res.status(outcome.status).json(outcome.body);
    } catch (error) {
      console.error('Checkout error:', error);
      res.status(500).json({ error: 'checkout_failed' });
    }
  });

  // Anything under /api that no route matched answers as JSON, never as the SPA shell.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Centralized API error handler (never leaks SQL/internal stack traces)
  app.use(
    '/api',
    (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error('Unhandled API error:', err);
      const message =
        err instanceof Error && err.message.includes('Only JPEG, PNG, and WebP')
          ? err.message
          : 'An unexpected server error occurred.';
      res.status(400).json({ error: message });
    },
  );

  return app;
}
