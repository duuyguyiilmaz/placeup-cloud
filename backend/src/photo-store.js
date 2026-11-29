import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { HttpError } from './errors.js';
import { DAILY_UPLOAD_LIMIT, photoKey } from './photo-rules.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export function createPhotoStore(tableName, client = DynamoDBDocumentClient.from(new DynamoDBClient({}))) {
  if (!tableName) throw new Error('TABLE_NAME is required.');
  async function transact(transaction) {
    for (let attempt = 0; ; attempt++) {
      try { return await client.send(transaction); }
      catch (error) {
        const conflict = error.name === 'TransactionConflictException' || error.CancellationReasons?.some(reason => reason.Code === 'TransactionConflict');
        if (!conflict || attempt === 3) throw error;
        await delay(50 * 2 ** attempt + Math.floor(Math.random() * 30));
      }
    }
  }
  return {
    async create(owner, photo, date) {
      try {
        const transaction = new TransactWriteCommand({ ClientRequestToken: randomUUID(), TransactItems: [
          { Put: { TableName: tableName, Item: { ...photoKey(owner, photo.id), ...photo }, ConditionExpression: 'attribute_not_exists(pk)' } },
          { Update: {
            TableName: tableName, Key: { pk: `PHOTOS#${owner}`, sk: `QUOTA#${date.toISOString().slice(0, 10)}` },
            UpdateExpression: 'SET expiresAt = :expiry ADD #count :one',
            ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
            ExpressionAttributeNames: { '#count': 'count' },
            ExpressionAttributeValues: { ':expiry': Math.floor(date.getTime() / 1000) + 172800, ':one': 1, ':limit': DAILY_UPLOAD_LIMIT },
          } },
        ] });
        await transact(transaction);
      } catch (error) {
        if (error.name === 'TransactionCanceledException' && error.CancellationReasons?.[1]?.Code === 'ConditionalCheckFailed') throw new HttpError(429, 'You can upload up to 10 photos per day. Please try again tomorrow.');
        throw error;
      }
    },
    async list(owner, date) {
      const photos = [];
      let cursor;
      do {
        const result = await client.send(new QueryCommand({
          TableName: tableName, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
          ExpressionAttributeValues: { ':pk': `PHOTOS#${owner}`, ':prefix': 'PHOTO#' },
          ExclusiveStartKey: cursor, ConsistentRead: true,
        }));
        photos.push(...(result.Items ?? []));
        cursor = result.LastEvaluatedKey;
      } while (cursor);
      return photos.filter(photo => photo.status !== 'deleted' && photo.expiresAt > date.getTime() / 1000).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
    },
    async get(owner, id) {
      return (await client.send(new GetCommand({ TableName: tableName, Key: photoKey(owner, id), ConsistentRead: true }))).Item;
    },
    async markDeleted(owner, ids, date) {
      if (!ids.length) return;
      const transaction = new TransactWriteCommand({ ClientRequestToken: randomUUID(), TransactItems: ids.map(id => ({ Update: {
        TableName: tableName, Key: photoKey(owner, id),
        UpdateExpression: 'SET #status = :deleted, deletedAt = :date',
        ConditionExpression: 'attribute_exists(pk) AND #status <> :processing',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':deleted': 'deleted', ':processing': 'processing', ':date': date.toISOString() },
      } })) });
      try { await transact(transaction); }
      catch (error) {
        if (error.name === 'TransactionCanceledException' && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed')) throw new HttpError(409, 'A photo is still processing. Wait for its preview, then try clearing photos again.');
        throw error;
      }
    },
    async claim(owner, id, objectKey, version, date) {
      try {
        await client.send(new UpdateCommand({
          TableName: tableName, Key: photoKey(owner, id),
          UpdateExpression: 'SET #status = :processing, sourceVersion = :version',
          ConditionExpression: 'objectKey = :key AND expiresAt > :now AND (#status = :awaiting OR (#status = :processing AND sourceVersion = :version))',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':processing': 'processing', ':awaiting': 'awaiting_upload', ':version': version, ':key': objectKey, ':now': Math.floor(date.getTime() / 1000) },
        }));
        return true;
      } catch (error) {
        if (error.name === 'ConditionalCheckFailedException') return false;
        throw error;
      }
    },
    async finish(owner, id, version, changes) {
      const fields = Object.keys(changes);
      try {
        await client.send(new UpdateCommand({
          TableName: tableName, Key: photoKey(owner, id),
          UpdateExpression: `SET ${fields.map((_, i) => `#f${i} = :v${i}`).join(', ')}`,
          ConditionExpression: '#state = :processing AND sourceVersion = :version',
          ExpressionAttributeNames: { '#state': 'status', ...Object.fromEntries(fields.map((field, i) => [`#f${i}`, field])) },
          ExpressionAttributeValues: { ':processing': 'processing', ':version': version, ...Object.fromEntries(fields.map((field, i) => [`:v${i}`, changes[field]])) },
        }));
      } catch (error) {
        if (error.name !== 'ConditionalCheckFailedException') throw error;
      }
    },
  };
}
