import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { pool, describeDatabaseConfigProblem } from './src/db/index.ts';
import { createApp } from './src/server/app.ts';

/**
 * Local and self-hosted entry point. Vercel serves the same app from api/[...path].ts as a
 * serverless function, so nothing in this file may be required for the Vercel deployment
 * to work: it only adds a listener, the Vite dev middleware, and graceful shutdown.
 */
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  // Validate the database configuration before binding the port. In production a missing
  // database means every booking and admin request would fail, so the process stops here
  // with a message that names the variable instead of serving a broken site.
  const databaseProblem = describeDatabaseConfigProblem();
  if (databaseProblem) {
    if (isProduction) {
      console.error(JSON.stringify({ level: 'error', event: 'startup_failed', reason: databaseProblem }));
      process.exit(1);
    }
    console.warn(JSON.stringify({ level: 'warn', event: 'database_not_configured', reason: databaseProblem }));
  }

  const app = createApp();
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(PORT, '0.0.0.0', () => {
      httpServer.removeListener('error', reject);
      console.info(
        JSON.stringify({ level: 'info', event: 'server_started', port: PORT, production: isProduction }),
      );
      resolve();
    });
  });

  // Graceful shutdown, ported from the production-readiness branch: stop accepting
  // connections, then close the pool so Postgres never sees half-open clients on deploy.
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

startServer().catch((error) => {
  console.error('Failed to start the server:', error);
  process.exit(1);
});
