import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

test('history deletion uses only owner booking keys with cancelled-state conditions in one transaction', async () => {
  const sent = [];
  const store = createStore('test-table', { async send(command) { sent.push(command); return {}; } });
  const ids = ['PU-11111111-1111-4111-8111-111111111111', 'PU-22222222-2222-4222-8222-222222222222'];
  assert.deepEqual(await store.clearCancelledBookings('alice', ids), ids);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].constructor.name, 'TransactWriteCommand');
  for (const [index, item] of sent[0].input.TransactItems.entries()) {
    assert.deepEqual(item.Delete.Key, { pk: 'USER#alice', sk: `BOOKING#${ids[index]}` });
    assert.equal(item.Delete.ConditionExpression, 'attribute_not_exists(pk) OR #status = :cancelled');
    assert.equal(item.Delete.ExpressionAttributeNames['#status'], 'status');
    assert.equal(item.Delete.ExpressionAttributeValues[':cancelled'], 'cancelled');
  }
});

test('a DynamoDB condition failure becomes a conflict instead of an unconditional delete retry', async () => {
  let calls = 0;
  const store = createStore('test-table', { async send() {
    calls++;
    throw Object.assign(new Error('condition'), { name: 'TransactionCanceledException', CancellationReasons: [{ Code: 'ConditionalCheckFailed' }] });
  } });
  await assert.rejects(store.clearCancelledBookings('alice', ['PU-11111111-1111-4111-8111-111111111111']), error => error.status === 409);
  assert.equal(calls, 1);
});
