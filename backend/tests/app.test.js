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
    async clearCancelledBookings(owner, ids) {
      if (ids.some(id => { const item = owned.get(id); return item?.owner === owner && item.booking.status !== 'cancelled'; })) throw new HttpError(409, 'Only cancelled reservations can be removed.');
      for (const id of ids) if (owned.get(id)?.owner === owner) owned.delete(id);
      return ids;
    },
  };
  const app = owner => createApp({ authenticate: async () => ({ id: owner, name: 'Test' }), store, now: () => new Date('2026-11-28T08:00:00Z'), logError: () => {} });
  return { app, calls };
}

test('only health is accessible without authentication', async () => {
  const app = createApp({ authenticate: async () => { throw new HttpError(401, 'Sign in.'); }, store: {} });
  assert.equal((await app(request('GET', '/health'))).statusCode, 200);
  assert.equal((await app(request('GET', '/reservations'))).statusCode, 401);
  assert.equal((await app(request('POST', '/reservations/clear-cancelled', { ids: [] }))).statusCode, 401);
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

test('clears only the signed-in user cancelled history; retries are harmless and confirmed bookings survive', async () => {
  const { app } = fixture();
  const create = async (owner, time) => JSON.parse((await app(owner)(request('POST', '/reservations', { ...valid, time }))).body).booking;
  const cancelled = await create('alice', '10:00');
  await app('alice')(request('POST', `/reservations/${cancelled.id}/cancel`));
  const active = await create('alice', '11:00');
  const other = await create('bob', '10:00');
  await app('bob')(request('POST', `/reservations/${other.id}/cancel`));
  const remove = request('POST', '/reservations/clear-cancelled', { ids: [cancelled.id, other.id], userId: 'bob' });
  assert.equal((await app('alice')(remove)).statusCode, 200);
  assert.equal((await app('alice')(remove)).statusCode, 200);
  assert.deepEqual(JSON.parse((await app('alice')(request('GET', '/reservations'))).body).bookings, [active]);
  assert.deepEqual(JSON.parse((await app('bob')(request('GET', '/reservations'))).body).bookings.map(item => item.id), [other.id]);
  assert.equal((await app('bob')(request('POST', '/reservations', valid))).statusCode, 201);
});

test('clearing a batch containing an active booking fails without removing cancelled history', async () => {
  const { app } = fixture();
  const cancelled = JSON.parse((await app('alice')(request('POST', '/reservations', valid))).body).booking;
  await app('alice')(request('POST', `/reservations/${cancelled.id}/cancel`));
  const active = JSON.parse((await app('alice')(request('POST', '/reservations', valid))).body).booking;
  assert.equal((await app('alice')(request('POST', '/reservations/clear-cancelled', { ids: [cancelled.id, active.id] }))).statusCode, 409);
  assert.equal(JSON.parse((await app('alice')(request('GET', '/reservations'))).body).bookings.length, 2);
  assert.equal((await app('bob')(request('POST', '/reservations', valid))).statusCode, 409);
});

test('history clearing rejects malformed, duplicate and oversized selections', async () => {
  const { app } = fixture();
  const id = 'PU-11111111-1111-4111-8111-111111111111';
  for (const ids of [undefined, [], 'all', [id, id], ['PU-' + '-'.repeat(36)], [42], Array(101).fill(id)]) {
    assert.equal((await app('alice')(request('POST', '/reservations/clear-cancelled', { ids }))).statusCode, 400);
  }
});

test('account responses omit retired favorites and favorite-only writes are rejected', async () => {
  let updates = 0;
  const app = createApp({ authenticate: async () => ({ id: 'alice', name: 'Alice' }), store: {
    async getProfile() { return { name: 'Alice', favorites: [1, 3] }; },
    async updateProfile(_, changes) { updates++; return { ...changes, favorites: [1, 3] }; },
  } });
  const profile = JSON.parse((await app(request('GET', '/me'))).body);
  assert.equal(profile.user.name, 'Alice');
  assert.equal(Object.hasOwn(profile, 'favorites'), false);
  assert.equal((await app(request('PATCH', '/me', { favorites: [1] }))).statusCode, 400);
  assert.equal(updates, 0);
  const updated = await app(request('PATCH', '/me', { name: 'Alice Updated' }));
  assert.equal(updated.statusCode, 200);
  assert.equal(Object.hasOwn(JSON.parse(updated.body), 'favorites'), false);
});
