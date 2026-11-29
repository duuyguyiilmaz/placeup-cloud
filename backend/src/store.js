import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, UpdateCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { HttpError } from './errors.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const userKey = id => `USER#${id}`;
const slotKey = booking => ({ pk: `SLOTS#${booking.placeId}#${booking.date}`, sk: booking.time });
const bookingKey = (userId, id) => ({ pk: userKey(userId), sk: `BOOKING#${id}` });
const publicBooking = ({ pk, sk, ...booking }) => booking;
const conflict = error => error.name === 'TransactionCanceledException' && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed');

export function createStore(tableName, client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })) {
  if (!tableName) throw new Error('TABLE_NAME is required.');
  async function transact(TransactItems) {
    const command = { TransactItems, ClientRequestToken: randomUUID() };
    for (let attempt = 0; ; attempt++) {
      try { return await client.send(new TransactWriteCommand(command)); }
      catch (error) {
        const retryableConflict = error.name === 'TransactionConflictException' ||
          (error.name === 'TransactionCanceledException' && error.CancellationReasons?.some(reason => reason.Code === 'TransactionConflict'));
        if (!retryableConflict || attempt === 3) throw error;
        await delay(40 * 2 ** attempt + Math.floor(Math.random() * 30));
      }
    }
  }
  async function queryAll(KeyConditionExpression, ExpressionAttributeValues, ProjectionExpression) {
    const items = [];
    let cursor;
    do {
      const result = await client.send(new QueryCommand({ TableName: tableName, KeyConditionExpression, ExpressionAttributeValues, ProjectionExpression, ConsistentRead: true, ExclusiveStartKey: cursor }));
      items.push(...(result.Items ?? []));
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return items;
  }
  return {
    async getProfile(userId) {
      return (await client.send(new GetCommand({ TableName: tableName, Key: { pk: userKey(userId), sk: 'PROFILE' }, ConsistentRead: true }))).Item;
    },
    async updateProfile(userId, changes) {
      const fields = Object.keys(changes);
      const result = await client.send(new UpdateCommand({
        TableName: tableName, Key: { pk: userKey(userId), sk: 'PROFILE' },
        UpdateExpression: `SET ${fields.map((_, i) => `#f${i} = :v${i}`).join(', ')}`,
        ExpressionAttributeNames: Object.fromEntries(fields.map((name, i) => [`#f${i}`, name])),
        ExpressionAttributeValues: Object.fromEntries(fields.map((name, i) => [`:v${i}`, changes[name]])), ReturnValues: 'ALL_NEW',
      }));
      return result.Attributes;
    },
    async listBookings(userId) {
      return (await queryAll('pk = :pk AND begins_with(sk, :prefix)', { ':pk': userKey(userId), ':prefix': 'BOOKING#' })).map(publicBooking).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getBooking(userId, id) {
      const booking = (await client.send(new GetCommand({ TableName: tableName, Key: bookingKey(userId, id), ConsistentRead: true }))).Item;
      if (!booking) throw new HttpError(404, 'Reservation not found.');
      return publicBooking(booking);
    },
    async busyTimes(placeId, date) {
      // Only time labels are exposed; no other user's identity, notes or booking reference.
      return (await queryAll('pk = :pk', { ':pk': `SLOTS#${placeId}#${date}` }, 'sk')).map(item => item.sk);
    },
    async createBooking(userId, booking) {
      try {
        await transact([
          { Put: { TableName: tableName, Item: { ...bookingKey(userId, booking.id), ...booking }, ConditionExpression: 'attribute_not_exists(pk)' } },
          { Put: { TableName: tableName, Item: { ...slotKey(booking), bookingId: booking.id }, ConditionExpression: 'attribute_not_exists(pk)' } },
        ]);
      } catch (error) {
        if (conflict(error)) throw new HttpError(409, 'That time was just reserved. Please choose another slot.');
        throw error;
      }
    },
    async cancelBooking(userId, id) {
      const booking = (await client.send(new GetCommand({ TableName: tableName, Key: bookingKey(userId, id), ConsistentRead: true }))).Item;
      if (!booking) throw new HttpError(404, 'Reservation not found.');
      if (booking.status === 'cancelled') return publicBooking(booking);
      try {
        await transact([
          { Update: { TableName: tableName, Key: bookingKey(userId, id), UpdateExpression: 'SET #status = :cancelled', ConditionExpression: '#status = :confirmed', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':cancelled': 'cancelled', ':confirmed': 'confirmed' } } },
          { Delete: { TableName: tableName, Key: slotKey(booking), ConditionExpression: 'bookingId = :id', ExpressionAttributeValues: { ':id': id } } },
        ]);
      } catch (error) {
        if (conflict(error)) throw new HttpError(409, 'This reservation changed. Refresh your reservations and try again.');
        throw error;
      }
      return { ...publicBooking(booking), status: 'cancelled' };
    },
    async clearCancelledBookings(userId, ids) {
      try {
        await transact(ids.map(id => ({ Delete: {
          TableName: tableName, Key: bookingKey(userId, id),
          // Missing rows are harmless on retry. Never delete a confirmed booking or slot lock.
          ConditionExpression: 'attribute_not_exists(pk) OR #status = :cancelled',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':cancelled': 'cancelled' },
        } })));
      } catch (error) {
        if (conflict(error)) throw new HttpError(409, 'Only cancelled reservations can be removed. Refresh your reservations and try again.');
        throw error;
      }
      return ids;
    },
  };
}
