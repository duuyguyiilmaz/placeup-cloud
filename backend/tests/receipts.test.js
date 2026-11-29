import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createReceiptSigner } from '../src/receipts.js';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/errors.js';

const booking = { id: 'PU-12345678-1234-1234-1234-123456789abc', placeId: 3, date: '2027-01-05', time: '10:00', participants: 2, status: 'confirmed', createdAt: '2026-11-29T10:00:00Z', notes: 'Private notes must not be exported' };
const testKey = 'a-test-key-for-unit-tests-only-'.repeat(3);

test('receipt signatures cover the document, exclude personal notes and cache only a runtime vault read', async () => {
  let calls = 0;
  let clock = new Date('2026-11-29T11:00:00Z');
  const signer = createReceiptSigner({ secretId: 'test-secret', now: () => clock, client: { async send(command) {
    assert.deepEqual(command.input, { SecretId: 'test-secret', VersionStage: 'AWSCURRENT' });
    calls++;
    return { SecretString: testKey, VersionId: 'test-version' };
  } } });
  const [receipt] = await Promise.all([signer.sign(booking), signer.sign(booking)]);
  assert.equal(calls, 1);
  assert.equal(Object.hasOwn(receipt.document.reservation, 'notes'), false);
  assert.equal(Object.hasOwn(receipt, 'SecretString'), false);
  const sign = data => createHmac('sha256', testKey).update(JSON.stringify(data)).digest('base64url');
  assert.equal(receipt.signature, sign(receipt.document));
  assert.notEqual(receipt.signature, sign({ ...receipt.document, reservation: { ...receipt.document.reservation, participants: 8 } }));
  clock = new Date(clock.getTime() + 301_000);
  await signer.sign(booking);
  assert.equal(calls, 2);
});

test('temporary vault failures are retried; a failed lookup is not cached forever', async () => {
  let attempts = 0;
  const signer = createReceiptSigner({ secretId: 'test-secret', client: { async send() {
    if (++attempts === 1) throw new Error('Temporary vault failure');
    return { SecretString: testKey, VersionId: 'test-version' };
  } } });
  await assert.rejects(signer.sign(booking), /Temporary vault failure/);
  assert.ok((await signer.sign(booking)).signature);
});

test('the receipt endpoint signs only the authenticated owner reservation from the database', async () => {
  let signed = 0;
  const app = owner => createApp({ authenticate: async () => ({ id: owner }), store: { async getBooking(userId, id) {
    if (userId !== 'alice' || id !== booking.id) throw new HttpError(404, 'Reservation not found.');
    return booking;
  } }, receipts: { async sign(record) { assert.equal(record, booking); signed++; return { signature: 'test' }; } } });
  const request = { rawPath: `/reservations/${booking.id}/receipt`, requestContext: { http: { method: 'GET' } } };
  assert.equal((await app('bob')(request)).statusCode, 404);
  assert.equal(signed, 0);
  assert.equal((await app('alice')(request)).statusCode, 200);
  assert.equal(signed, 1);
});
