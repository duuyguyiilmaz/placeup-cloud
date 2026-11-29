import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let server, App, AccountPage;
const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
before(async () => {
  globalThis.window = { location: { hash: '', search: '' } };
  server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true }, appType: 'custom' });
  App = (await server.ssrLoadModule('/src/App.jsx')).default;
  AccountPage = (await server.ssrLoadModule('/src/pages/AccountPage.jsx')).default;
});
after(async () => {
  await server?.close();
  if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow);
  else delete globalThis.window;
});

test('landing screen has one places list, two bookable venues and three main destinations', () => {
  window.location.hash = '';
  window.location.search = '?analytics-check=1';
  const html = renderToStaticMarkup(createElement(App));
  assert.equal((html.match(/class="place-card"/g) ?? []).length, 2);
  for (const text of ['The Green Room', 'Common Ground', 'My reservations', 'My photos']) assert.ok(html.includes(text));
  assert.ok(html.includes('href="#places"'));
  assert.ok(html.includes('href="#reservations"'));
  assert.ok(html.includes('href="#photos"'));
  const navigation = /<nav class="main-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.doesNotMatch(navigation, /Favorites|Discover|Find a place|Meeting spaces/i);
  assert.doesNotMatch(html, /Try the demo|View place|out of 5|heart-button/i);
  assert.doesNotMatch(html, /Analytics connection check|Measurement ID|analytics-diagnostics/);
});

test('protected destinations require Microsoft sign-in, including the old profile link', () => {
  for (const hash of ['#reservations', '#photos', '#reserve', '#profile']) {
    window.location.hash = hash;
    const html = renderToStaticMarkup(createElement(App));
    assert.ok(html.includes('microsoft-button') && html.includes('Use your Microsoft account'));
    assert.doesNotMatch(html, /id="photo-file"|id="reservation-date"|Download confirmation|Sign out|Try the demo/);
  }
});

test('reservation history retains receipt, cancellation and clearing actions without a profile sidebar', () => {
  const places = [{ id: 1, name: 'The Green Room', area: 'Moda' }];
  const base = { placeId: 1, date: '2027-01-05', time: '10:00', participants: 2, notes: '' };
  const bookings = [{ ...base, id: 'PU-confirmed', status: 'confirmed' }, { ...base, id: 'PU-cancelled', status: 'cancelled' }];
  const html = renderToStaticMarkup(createElement(AccountPage, { places, bookings, announcement: '', onCancel() {}, onClearCancelled() {}, onBookAgain() {} }));
  for (const text of ['Download confirmation', 'Cancel reservation', 'Clear cancelled history (1)', 'Confirmed (1)', 'Cancelled (1)']) assert.ok(html.includes(text));
  assert.doesNotMatch(html, /Favorites|My profile|Save profile|350 TL/);
});
