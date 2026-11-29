import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/errors.js';

const valid = { placeId: 3, date: '2027-01-05', time: '10:00', participants: 2, notes: 'Team meeting' };
function request(method, path, body, extra = {}) {
  return { rawPath: path, headers: { authorization: 'Bearer test-token' }, requestContext: { http: { method } }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), ...extra };
}
function fixture() {
  const owned = new Map();
  const calls = [];
  const store = {
    async createBooking(owner, booking) {
      if ([...owned.values()].some(item => item.booking.status === 'confirmed' && ['placeId', 'date', 'time'].every(key => item.booking[key] === booking[key]))) throw new HttpError(409, 'Slot already taken.');
      owned.set(booking.id, { owner, booking });
      calls.push({ owner, booking });
    },
    async listBookings(owner) { return [...owned.values()].filter(item => item.owner === owner).map(item => item.booking); },
    async cancelBooking(owner, id) {
      const item = owned.get(id);
      if (!item || item.owner !== owner) throw new HttpError(404, 'Reservation not found.');
      item.booking = { ...item.booking, status: 'cancelled' };
      return item.booking;
    },
  };
  const app = owner => createApp({ authenticate: async () => ({ id: owner, name: 'Test' }), store, now: () => new Date('2026-11-28T08:00:00Z'), logError: () => {} });
  return { app, calls };
}

test('only health is accessible without authentication', async () => {
  const app = createApp({ authenticate: async () => { throw new HttpError(401, 'Sign in.'); }, store: {} });
  assert.equal((await app(request('GET', '/health'))).statusCode, 200);
  assert.equal((await app(request('GET', '/reservations'))).statusCode, 401);
});

test('server ignores forged owner/status/reference and isolates users for listing and cancellation', async () => {
  const { app, calls } = fixture();
  const created = await app('alice')(request('POST', '/reservations', { ...valid, userId: 'bob', id: 'fake', status: 'cancelled' }));
  assert.equal(created.statusCode, 201);
  const { booking } = JSON.parse(created.body);
  assert.equal(calls[0].owner, 'alice');
  assert.equal(booking.status, 'confirmed');
  assert.ok(!Object.hasOwn(booking, 'userId'));
  assert.match(booking.id, /^PU-[a-f0-9-]{36}$/);
  assert.deepEqual(JSON.parse((await app('bob')(request('GET', '/reservations'))).body).bookings, []);
  assert.equal((await app('bob')(request('POST', `/reservations/${booking.id}/cancel`))).statusCode, 404);
  assert.equal((await app('alice')(request('POST', `/reservations/${booking.id}/cancel`))).statusCode, 200);
});

test('rejects invalid dates, times, capacity and oversized or malformed bodies before writing', async () => {
  const { app, calls } = fixture();
  for (const changes of [{ date: '2027-02-30' }, { date: '2020-01-01' }, { time: '25:00' }, { participants: 9 }, { participants: '2' }, { placeId: 2 }, { notes: 'x'.repeat(501) }]) {
    assert.equal((await app('alice')(request('POST', '/reservations', { ...valid, ...changes }))).statusCode, 400);
  }
  assert.equal((await app('alice')(request('POST', '/reservations', undefined, { body: '{broken' }))).statusCode, 400);
  assert.equal((await app('alice')(request('POST', '/reservations', { ...valid, notes: 'x'.repeat(9000) }))).statusCode, 413);
  assert.equal(calls.length, 0);
});

test('surfaces a booking conflict and permits the slot after cancellation', async () => {
  const { app } = fixture();
  const first = JSON.parse((await app('alice')(request('POST', '/reservations', valid))).body).booking;
  assert.equal((await app('bob')(request('POST', '/reservations', valid))).statusCode, 409);
  await app('alice')(request('POST', `/reservations/${first.id}/cancel`));
  assert.equal((await app('bob')(request('POST', '/reservations', valid))).statusCode, 201);
});
