import { defineConfig } from 'vite';

/**
 * Production build of the Express server.
 *
 * The app is written in TypeScript with explicit .ts import specifiers, which only a
 * bundler can resolve, so the deployable server is produced by Vite's SSR build instead of
 * being executed through tsx (a devDependency) at runtime. Node modules stay external, so
 * `pg`, `express` and friends resolve from node_modules at runtime as usual.
 */
export default defineConfig({
  // The public/ folder belongs to the frontend build; copying it here would put the site's
  // assets inside the server artifact.
  publicDir: false,
  build: {
    ssr: 'server.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    sourcemap: true,
    rollupOptions: {
      output: {
        entryFileNames: 'server.js',
      },
    },
  },
});
