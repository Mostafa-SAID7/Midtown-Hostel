import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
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
export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers (allow Google Fonts & Firebase Auth popups cleanly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    }),
  );

  // Explicit CORS configuration (no wildcard on authenticated routes)
  const configuredOrigin = process.env['CORS_ORIGIN'] || process.env['APP_URL'];
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (configuredOrigin && origin === configuredOrigin) {
          callback(null, true);
          return;
        }
        if (
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          origin.endsWith('.run.app') ||
          origin.endsWith('.vercel.app')
        ) {
          callback(null, true);
          return;
        }
        callback(new Error('CORS origin denied'));
      },
      credentials: true,
    }),
  );

  // Correlation ID per request
  app.use((req, res, next) => {
    const correlationId = (req.headers['x-correlation-id'] as string) || crypto.randomUUID();
    res.setHeader('X-Correlation-ID', correlationId);
    next();
  });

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
