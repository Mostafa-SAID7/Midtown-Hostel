# Build, run and deploy

## Supported runtime

Node.js **>= 22.12** (see `engines` in package.json; CI pins 22.12.0).

## Commands

| command | what it does |
| --- | --- |
| `npm run dev` | development server with Vite middleware and HMR |
| `npm run build` | builds the frontend into `dist/` and the server into `dist-server/server.js` |
| `npm start` | runs the compiled server with plain Node: `node dist-server/server.js` |
| `npm run start:dev` | runs `server.ts` through tsx, for a production-like local run from source |
| `npm run lint` | TypeScript type-check |
| `npm test` | unit tests |
| `npm run test:integration` | database-backed tests, needs `TEST_DATABASE_URL` |

The server is TypeScript with explicit `.ts` import specifiers, so it cannot be executed by
Node directly. `npm run build` compiles it with Vite's SSR build (see
`vite.server.config.ts`); production never runs tsx or any other devDependency. Node
modules stay external, so `node_modules` must be present in the deployed artifact.

## Production smoke test

```bash
npm ci --omit=dev || npm install --omit=dev   # production-only dependencies
npm run build                                  # needs devDependencies, so run it before pruning
NODE_ENV=production DATABASE_URL=... PORT=3000 node dist-server/server.js
curl -fsS localhost:3000/livez                 # {"ok":true}
```

`server.ts` exits with a non-zero status in production when the database is not configured,
so a broken environment fails at boot instead of serving a site that cannot book.

## Deployment (Vercel)

- The Vite preset owns the frontend build; `vercel.json` routes `/api/*`, `/uploads/*`,
  `/livez` and `/readyz` to the function and everything else to the SPA entry point, so deep
  links such as `/book` and `/rooms/<slug>` work.
- The function uses `api/[...path].ts`, which mounts the same Express app; the compiled
  `dist-server` artifact is for self-hosted or container deployments.
- Run `npm run db:migrate` against the target database before promoting a deployment, then
  `npm run db:status` (see `docs/database.md`).

## Health endpoints

| endpoint | meaning |
| --- | --- |
| `/livez` | process only |
| `/readyz` | Postgres plus applied migration count |
| `/api/v1/health` | the same database check for API clients |
