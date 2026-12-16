import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pool } from './src/db/index.ts';
import { publicRouter } from './src/server/routes/publicRoutes.ts';
import { adminRouter } from './src/server/routes/adminRoutes.ts';

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';
const paymentCheckoutOrigin = process.env['PAYMENT_CHECKOUT_ORIGIN'];
const allowedOrigins = new Set(
  (process.env['CORS_ORIGINS'] || process.env['CORS_ORIGIN'] || process.env['APP_URL'] || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
);

type RequestMetric = { count: number; clientErrors: number; serverErrors: number; totalDurationMs: number };
const requestMetrics = new Map<string, RequestMetric>();

function safeCorrelationId(value: string | undefined): string {
  return value && /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : crypto.randomUUID();
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);

  const verifyDatabase = async (timeoutMs = 2000) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL statement_timeout = ${Math.max(1, Math.floor(timeoutMs))}`);
      await client.query('SELECT 1');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };

  if (isProduction) {
    // Fail startup rather than accepting traffic when the mandatory database is unavailable.
    await verifyDatabase(3000);
  }

  app.use(helmet({
    contentSecurityPolicy: isProduction ? {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'", ...(paymentCheckoutOrigin ? [paymentCheckoutOrigin] : [])],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://www.gstatic.com', 'https://www.googleapis.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://www.googleapis.com', 'https://firestore.googleapis.com', 'https://*.googleapis.com'],
        frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com', ...(paymentCheckoutOrigin ? [paymentCheckoutOrigin] : [])],
        upgradeInsecureRequests: [],
      },
    } : false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    frameguard: { action: 'deny' },
  }));

  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      if (!isProduction && (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
        return callback(null, true);
      }
      return callback(Object.assign(new Error('CORS origin denied'), { status: 403 }));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Correlation-ID', 'Idempotency-Key'],
    exposedHeaders: ['X-Correlation-ID'],
    maxAge: 600,
  }));

  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const correlationId = safeCorrelationId(
      typeof req.headers['x-correlation-id'] === 'string' ? req.headers['x-correlation-id'] : undefined,
    );
    res.locals['correlationId'] = correlationId;
    res.setHeader('X-Correlation-ID', correlationId);
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const routeLabel = req.route?.path
        ? `${req.baseUrl}${req.route.path}`
        : req.baseUrl || 'unmatched';
      const routeKey = `${req.method} ${routeLabel}`;
      const current = requestMetrics.get(routeKey) ?? { count: 0, clientErrors: 0, serverErrors: 0, totalDurationMs: 0 };
      current.count += 1;
      current.clientErrors += res.statusCode >= 400 && res.statusCode < 500 ? 1 : 0;
      current.serverErrors += res.statusCode >= 500 ? 1 : 0;
      current.totalDurationMs += durationMs;
      requestMetrics.set(routeKey, current);
      // Deliberately omit query strings, request bodies, tokens, and guest fields.
      console.info(JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : 'info',
        event: 'http_request',
        correlationId,
        method: req.method,
        route: routeLabel,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
      }));
    });
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);
  // Sensitive public reservation endpoints have stricter IP-based limits than the general API.
  app.use('/api/v1/bookings/lookup', rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 8,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many reservation verification attempts. Try again later.' },
  }));
  app.use('/api/v1/bookings/cancel', rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many cancellation attempts. Try again later.' },
  }));

  app.get('/internal/metrics', (req, res) => {
    const expected = process.env['METRICS_TOKEN'];
    const providedHeader = req.headers.authorization;
    if (!expected || !providedHeader?.startsWith('Bearer ')) {
      res.status(404).end();
      return;
    }
    const expectedBuffer = Buffer.from(expected);
    const providedBuffer = Buffer.from(providedHeader.slice('Bearer '.length));
    if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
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

  app.get('/livez', (_req, res) => res.status(200).json({ ok: true }));
  app.get('/readyz', async (_req, res) => {
    try {
      await verifyDatabase(2000);
      res.status(200).json({ ok: true, dependencies: { postgres: 'ready' } });
    } catch {
      res.status(503).json({ ok: false, dependencies: { postgres: 'unavailable' } });
    }
  });

  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsDir, { fallthrough: false, index: false }));

  app.use('/api/v1', publicRouter);
  app.use('/api/v1/admin', adminRouter);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const error = err as Error & { status?: number; statusCode?: number; type?: string };
    const status = error.status ?? error.statusCode ??
      (error.type === 'entity.too.large' ? 413 : error.message === 'CORS origin denied' ? 403 : 500);
    const safeStatus = status >= 400 && status < 500 ? status : 500;
    console.error(JSON.stringify({
      level: 'error',
      event: 'http_error',
      correlationId: res.locals['correlationId'],
      statusCode: safeStatus,
      errorName: error.name || 'Error',
      errorType: error.type || 'internal',
    }));
    res.status(safeStatus).json({
      error: safeStatus === 413 ? 'Request body is too large.' :
        safeStatus === 403 ? 'Request origin is not allowed.' :
        safeStatus === 400 ? 'Invalid request.' : 'An unexpected server error occurred.',
      correlationId: res.locals['correlationId'],
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(PORT, '0.0.0.0', () => {
      httpServer.removeListener('error', reject);
      console.info(JSON.stringify({ level: 'info', event: 'server_started', port: PORT, production: isProduction }));
      resolve();
    });
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(JSON.stringify({ level: 'info', event: 'shutdown_started', signal }));
    httpServer.close(async (error) => {
      try {
        await pool.end();
        if (error) {
          console.error(JSON.stringify({ level: 'error', event: 'shutdown_failed', message: error.message }));
          process.exitCode = 1;
        } else {
          console.info(JSON.stringify({ level: 'info', event: 'shutdown_completed' }));
        }
      } catch (closeError) {
        console.error('Failed to close PostgreSQL pool:', closeError);
        process.exitCode = 1;
      }
    });
    httpServer.closeIdleConnections?.();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch(async (err) => {
  console.error('Failed to start server:', err);
  try { await pool.end(); } catch { /* preserve the startup error */ }
  process.exit(1);
});
