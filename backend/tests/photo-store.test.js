import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoStore } from '../src/photo-store.js';

test('photo deletion guard is atomic, owner scoped, rejects processing and retains the original expiry/quota', async () => {
  const commands = [];
  const store = createPhotoStore('test', { async send(command) { commands.push(command); return {}; } });
  const date = new Date('2026-11-29T15:00:00Z');
  await store.markDeleted('owner', ['one', 'two'], date);
  assert.equal(commands.length, 1);
  for (const [index, { Update: update }] of commands[0].input.TransactItems.entries()) {
    assert.deepEqual(update.Key, { pk: 'PHOTOS#owner', sk: `PHOTO#${['one', 'two'][index]}` });
    assert.equal(update.ConditionExpression, 'attribute_exists(pk) AND #status <> :processing');
    assert.equal(update.ExpressionAttributeValues[':processing'], 'processing');
    assert.equal(update.ExpressionAttributeValues[':deleted'], 'deleted');
    assert.ok(!update.UpdateExpression.includes('expiresAt'));
  }
});

test('a processing race returns a conflict; deleted and expired records stay out of photo lists', async () => {
  const date = new Date('2026-11-29T15:00:00Z');
  const record = { id: 'ready', status: 'ready', expiresAt: date.getTime() / 1000 + 600, createdAt: date.toISOString() };
  const store = createPhotoStore('test', { async send(command) {
    if (command.constructor.name === 'QueryCommand') return { Items: [record, { ...record, id: 'deleted', status: 'deleted' }, { ...record, id: 'expired', expiresAt: 1 }] };
    throw Object.assign(new Error('changed'), { name: 'TransactionCanceledException', CancellationReasons: [{ Code: 'ConditionalCheckFailed' }] });
  } });
  assert.deepEqual(await store.list('owner', date), [record]);
  await assert.rejects(store.markDeleted('owner', ['id'], date), error => error.status === 409);
});
