import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { eventParameters, track } from '../src/lib/analytics.js';

test('analytics excludes identities, booking notes, dates, IDs, URLs and filenames', () => {
  const privateFields = { email: 'private@example.invalid', notes: 'Private meeting', date: '2027-01-01', id: 'private-reference', thumbnailUrl: 'https://private.invalid/signed', filename: 'private.png' };
  assert.deepEqual(eventParameters('reservation_created', { placeId: 3, participants: 2, ...privateFields }), { place_id: 3, party_size: 2 });
  assert.deepEqual(eventParameters('photo_uploaded', { placeId: 3, contentType: 'image/png', ...privateFields }), { place_id: 3, file_type: 'image/png' });
});

test('unknown events and invalid parameters are excluded; missing analytics configuration is harmless', () => {
  assert.equal(eventParameters('arbitrary_event', { placeId: 3 }), null);
  assert.equal(eventParameters('photo_uploaded', { placeId: 99, contentType: 'image/png' }), null);
  assert.equal(eventParameters('photo_uploaded', { placeId: 3, contentType: 'text/html' }), null);
  assert.equal(eventParameters('reservation_created', { placeId: 3, participants: -1 }), null);
  assert.equal(track('reservation_created', { placeId: 3, participants: 2 }), false);
});

test('configured analytics respects consent and reports blocked scripts without claiming delivery', async () => {
  const original = Object.fromEntries(['window', 'document', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const scripts = [];
  const storage = new Map();
  try {
    globalThis.window = { location: { search: '?analytics-check=1', hostname: 'placeup.example' }, dispatchEvent() {} };
    globalThis.document = { createElement: () => ({}), head: { appendChild: script => scripts.push(script) } };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } });
    const source = (await readFile(new URL('../src/lib/analytics.js', import.meta.url), 'utf8')).replaceAll('import.meta.env', '({ VITE_GA_MEASUREMENT_ID: "G-TEST123456" })');
    const configured = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
    configured.startAnalytics();
    assert.equal(scripts.length, 0);
    assert.equal(configured.track('reservation_created', { placeId: 3, participants: 2 }), false);
    assert.match(configured.analyticsDiagnostics().events[0].status, /permission not granted/);
    assert.equal(window.dataLayer, undefined);

    configured.setAnalyticsChoice('granted');
    configured.startAnalytics();
    assert.equal(scripts.length, 1, 'start must be idempotent');
    assert.equal(configured.analyticsDiagnostics().scriptStatus, 'loading');
    scripts[0].onerror();
    assert.match(configured.analyticsDiagnostics().scriptStatus, /failed to load/);
    scripts[0].onload();
    assert.equal(configured.analyticsDiagnostics().scriptStatus, 'loaded');
    assert.equal(configured.track('photo_uploaded', { placeId: 3, contentType: 'image/png', email: 'excluded@example.invalid' }), true);
    const event = Array.from(window.dataLayer.at(-1));
    assert.equal(event[0], 'event');
    assert.equal(event[1], 'photo_uploaded');
    assert.equal(event[2].send_to, 'G-TEST123456');
    assert.equal(event[2].email, undefined);
    assert.equal(configured.analyticsDiagnostics().events[0].status, 'queued for Google tag');
    event[2].event_callback();
    assert.equal(configured.analyticsDiagnostics().events[0].status, 'Google tag callback received');
    assert.ok(!JSON.stringify(configured.analyticsDiagnostics()).includes('excluded@example.invalid'));
    const snapshot = configured.analyticsDiagnostics();
    snapshot.events[0].status = 'tampered';
    assert.notEqual(configured.analyticsDiagnostics().events[0].status, 'tampered');
  } finally {
    for (const [key, descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
