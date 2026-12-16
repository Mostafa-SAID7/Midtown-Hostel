import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowedCorsOrigins,
  contentSecurityPolicyDirectives,
  isAllowedOrigin,
} from '../src/server/securityHeaders.ts';

const PROD = { configuredOrigin: 'https://midtown-hostel-3.vercel.app', allowLocalhost: false };

test('the site itself and named origins may call the API', () => {
  assert.equal(isAllowedOrigin('https://midtown-hostel-3.vercel.app', PROD), true);
  assert.equal(
    isAllowedOrigin('https://admin.example', { ...PROD, extraOrigins: 'https://admin.example, https://ops.example' }),
    true,
  );
});

test('requests without an Origin header are same-origin or server-to-server', () => {
  assert.equal(isAllowedOrigin(undefined, PROD), true);
  assert.equal(isAllowedOrigin('', PROD), true);
});

test('cloud app domains are no longer trusted just for their hostname', () => {
  assert.equal(isAllowedOrigin('https://evil.run.app', PROD), false);
  assert.equal(isAllowedOrigin('https://midtown-hostel-3.vercel.app.evil.com', PROD), false);
  assert.equal(isAllowedOrigin('https://other-app.vercel.app', PROD), false);
  assert.equal(isAllowedOrigin('https://example.com', PROD), false);
});

test('localhost is a development convenience, not a production allowance', () => {
  assert.equal(isAllowedOrigin('http://localhost:5173', { ...PROD, allowLocalhost: true }), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:3000', { ...PROD, allowLocalhost: true }), true);
  assert.equal(isAllowedOrigin('http://localhost:5173', PROD), false);
  assert.equal(isAllowedOrigin('https://localhost:5173', { ...PROD, allowLocalhost: true }), false);
});

test('a malformed configured origin is ignored instead of opened up', () => {
  assert.deepEqual(allowedCorsOrigins({ configuredOrigin: 'not a url', allowLocalhost: false }), []);
  assert.equal(isAllowedOrigin('https://example.com', { configuredOrigin: 'not a url', allowLocalhost: false }), false);
});

test('the policy normalises origins, so a trailing slash still matches', () => {
  const allowed = allowedCorsOrigins({ configuredOrigin: 'https://example.com/', allowLocalhost: false });
  assert.deepEqual(allowed, ['https://example.com']);
});

test('the CSP forbids the dangerous defaults and names what the site needs', () => {
  const directives = contentSecurityPolicyDirectives();
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.equal(directives['script-src'].includes("'unsafe-eval'"), false);
  assert.equal(directives['script-src'].some((host) => host.includes('googleapis.com')), true);
  assert.equal(directives['connect-src'].some((host) => host.includes('identitytoolkit.googleapis.com')), true);
  assert.equal(directives['frame-src'].some((host) => host.includes('accounts.google.com')), true);
  assert.equal(directives['style-src'].includes('https://fonts.googleapis.com'), true);
});

test('the edge header in vercel.json matches the policy the app enforces', async () => {
  const { readFileSync } = await import('node:fs');
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  const cspHeader = config.headers
    .flatMap((entry) => entry.headers)
    .find((header) => header.key === 'Content-Security-Policy');
  assert.ok(cspHeader, 'vercel.json must set a Content-Security-Policy header');
  const fromJson = cspHeader!.value;
  const fromModule = Object.entries(contentSecurityPolicyDirectives())
    .map(([key, values]) => `${key} ${values.join(' ')}`)
    .join('; ');
  assert.equal(
    fromJson,
    fromModule,
    'vercel.json serves the static site, so its CSP must match src/server/securityHeaders.ts',
  );
});
