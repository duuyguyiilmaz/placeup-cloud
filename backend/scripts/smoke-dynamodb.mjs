import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { createStore } from '../src/store.js';

const table = process.env.SMOKE_TABLE_NAME;
if (!table) throw new Error('Set SMOKE_TABLE_NAME explicitly to run the live DynamoDB check.');
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const store = createStore(table, client);
const run = `SMOKE-${randomUUID()}`;
const owners = [`${run}:alice`, `${run}:bob`];
const placeId = `TEST-${run}`; // Isolated partition, never a real catalog place.
const records = owners.map(() => ({ placeId, id: `PU-${randomUUID()}`, date: '2099-12-31', time: '17:00', participants: 2, notes: '', status: 'confirmed', createdAt: new Date().toISOString() }));

try {
  const results = await Promise.allSettled(records.map((booking, index) => store.createBooking(owners[index], booking)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const rejected = results.find(result => result.status === 'rejected');
  if (rejected.reason.status !== 409) console.error({ name: rejected.reason.name, reasons: rejected.reason.CancellationReasons?.map(reason => reason.Code) });
  assert.equal(rejected.reason.status, 409);
  const winner = results.findIndex(result => result.status === 'fulfilled');
  const loser = 1 - winner;
  const freshStore = createStore(table, client);
  assert.equal((await freshStore.listBookings(owners[winner])).length, 1);
  assert.equal((await freshStore.listBookings(owners[loser])).length, 0);
  assert.deepEqual(await freshStore.busyTimes(placeId, '2099-12-31'), ['17:00']);
  await assert.rejects(() => freshStore.cancelBooking(owners[loser], records[winner].id), error => error.status === 404);
  await freshStore.cancelBooking(owners[winner], records[winner].id);
  assert.deepEqual(await freshStore.busyTimes(placeId, '2099-12-31'), []);
  await freshStore.createBooking(owners[loser], records[loser]);
  await assert.rejects(() => freshStore.clearCancelledBookings(owners[loser], [records[loser].id]), error => error.status === 409);
  await freshStore.clearCancelledBookings(owners[winner], [records[winner].id, records[loser].id]);
  assert.equal((await createStore(table, client).listBookings(owners[winner])).length, 0);
  assert.equal((await freshStore.listBookings(owners[loser])).length, 1);
  assert.deepEqual(await freshStore.busyTimes(placeId, '2099-12-31'), ['17:00']);
  await freshStore.clearCancelledBookings(owners[winner], [records[winner].id]);
  await freshStore.updateProfile(owners[winner], { name: 'Integration test', favorites: [1, 3] });
  assert.deepEqual((await freshStore.getProfile(owners[winner])).favorites, [1, 3]);
  console.log('PASS: persistent reads, atomic competing bookings, owner isolation, cancellation, rebooking, safe cancelled-history clearing and profile persistence.');
} finally {
  const keys = [
    ...records.map((record, i) => ({ pk: `USER#${owners[i]}`, sk: `BOOKING#${record.id}` })),
    ...owners.map(owner => ({ pk: `USER#${owner}`, sk: 'PROFILE' })),
    { pk: `SLOTS#${placeId}#2099-12-31`, sk: '17:00' },
  ];
  await Promise.all(keys.map(Key => client.send(new DeleteCommand({ TableName: table, Key }))));
  console.log('Removed all isolated smoke-test records.');
}
