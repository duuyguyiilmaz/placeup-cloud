import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const configFile = new URL('../frontend/.env.local', import.meta.url);
if (existsSync(configFile)) process.loadEnvFile(fileURLToPath(configFile));
const frontend = new URL(process.argv[2] || process.env.FRONTEND_URL);
const api = new URL(process.env.VITE_API_BASE_URL);
assert.equal(frontend.protocol, 'https:', 'The published frontend must use HTTPS.');

async function get(url, options) {
  return fetch(url, { signal: AbortSignal.timeout(30_000), ...options });
}

async function verify() {
const page = await get(frontend);
assert.equal(page.status, 200, 'Frontend must return HTTP 200.');
const html = await page.text();
assert.match(html, /id="root"/, 'Expected the PlaceUp React entry point.');
const mainAsset = /<script\b[^>]*src="([^"]+)"/.exec(html)?.[1];
assert.ok(mainAsset, 'The frontend must reference a compiled script.');
const script = await get(new URL(mainAsset, frontend));
assert.equal(script.status, 200, 'The main script must load.');
assert.match(script.headers.get('content-type'), /javascript/, 'The main script must not be an HTML fallback.');
console.log('OK: published React page and compiled script');

const callback = await get(new URL('/auth-redirect.html', frontend));
assert.equal(callback.status, 200, 'Microsoft callback must load.');
assert.match(callback.headers.get('cache-control'), /no-store/, 'Microsoft callback must not be cached.');
assert.equal(callback.headers.get('referrer-policy'), 'no-referrer');
const bridgeAsset = /<script\b[^>]*src="([^"]+)"/.exec(await callback.text())?.[1];
assert.ok(bridgeAsset, 'Microsoft callback must include the redirect bridge.');
const bridgeScript = await get(new URL(bridgeAsset, frontend));
assert.equal(bridgeScript.status, 200);
assert.match(bridgeScript.headers.get('content-type'), /javascript/);
console.log('OK: Microsoft redirect bridge and privacy/cache headers');

const health = await get(new URL('/health', api));
assert.equal(health.status, 200);
assert.equal((await health.json()).status, 'ok');
const protectedResponse = await get(new URL('/me', api), { headers: { Origin: frontend.origin } });
assert.equal(protectedResponse.status, 401, 'The deployed API must require authentication.');
console.log('OK: API health and rejection of unauthenticated profile access');

const preflight = origin => get(new URL('/me', api), {
  method: 'OPTIONS',
  headers: { Origin: origin, 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'authorization,content-type' },
});
const allowed = await preflight(frontend.origin);
assert.ok(allowed.ok, 'Published frontend preflight must succeed.');
assert.equal(allowed.headers.get('access-control-allow-origin'), frontend.origin);
assert.match(allowed.headers.get('access-control-allow-headers'), /authorization/i);
assert.match(allowed.headers.get('access-control-allow-headers'), /content-type/i);
assert.match(allowed.headers.get('access-control-allow-methods'), /PATCH/);
const denied = await preflight('https://untrusted.invalid');
assert.equal(denied.headers.get('access-control-allow-origin'), null, 'Unknown origins must not receive CORS permission.');
console.log('OK: exact production CORS origin; unknown origin is excluded');
console.log('Browser sign-in and authenticated reservations still require the account-holder check.');
}

for (let attempt = 1; ; attempt++) {
  try { await verify(); break; }
  catch (error) {
    // A just-published HTML page and its hashed assets can briefly propagate separately.
    // Refetch the complete page/asset pair; keep every assertion and fail if it persists.
    const transientStatus = error.code === 'ERR_ASSERTION' && error.expected === 200 && [404, 502, 503, 504].includes(error.actual);
    if (!transientStatus || attempt === 6) throw error;
    console.log(`Waiting for published hosting to settle (${attempt}/6).`);
    await delay(3000);
  }
}
