import { createApp } from '../src/server/app.ts';

/**
 * Vercel serverless entry point.
 *
 * Every /api/* request lands here instead of the static site, which is what turns the
 * Express routes from dead code into the production API. The file name is a catch-all,
 * so Express still sees the full original path (`/api/v1/rooms` and so on), and the
 * rewrite in vercel.json is what sends /api/* to this file.
 */
const app = createApp();

export default app;
