import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import sharp from 'sharp';
import { S3Client, ListObjectVersionsCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { createPhotoService } from '../../backend/src/photos.js';
import { createPhotoStore } from '../../backend/src/photo-store.js';
import { ownerHash, photoKey } from '../../backend/src/photo-rules.js';

const bucket = process.env.SMOKE_PHOTO_BUCKET;
const table = process.env.SMOKE_TABLE_NAME;
assert.ok(bucket && table, 'Set SMOKE_PHOTO_BUCKET and SMOKE_TABLE_NAME.');
const userId = `isolated-photo-smoke:${randomUUID()}`;
const owner = ownerHash(userId);
const client = new S3Client({});
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const store = createPhotoStore(table, db);
const photos = createPhotoService({ bucket, store, client });
const created = [];
const started = new Date();
const origin = process.env.SMOKE_FRONTEND_ORIGIN;
const bytes = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#426946' } }).png().toBuffer();

try {
  const result = await photos.createUpload(userId, { placeId: 3, contentType: 'image/png', size: bytes.length });
  created.push(result.photo.id);
  const form = new FormData();
  Object.entries(result.upload.fields).forEach(([key, value]) => form.append(key, value));
  form.append('file', new Blob([bytes], { type: 'image/png' }), 'synthetic-smoke.png');
  const uploaded = await fetch(result.upload.url, { method: 'POST', body: form, ...(origin ? { headers: { Origin: origin } } : {}), signal: AbortSignal.timeout(30_000) });
  assert.equal(uploaded.status, 204, 'Signed S3 POST must accept the bounded synthetic image.');
  if (origin) assert.equal(uploaded.headers.get('access-control-allow-origin'), origin, 'S3 must allow uploads from the exact frontend origin.');
  console.log('OK: real signed POST accepted a synthetic image');

  let photo;
  for (let attempt = 0; attempt < 24; attempt++) {
    photo = await store.get(owner, result.photo.id);
    if (photo.status === 'ready' || photo.status === 'failed') break;
    await delay(2000);
  }
  assert.equal(photo.status, 'ready', 'S3-triggered Lambda must finish processing.');
  assert.equal(photo.width, 480);
  assert.equal(photo.height, 320);
  assert.ok(photo.sourceVersion, 'Processor must use an immutable S3 object version.');
  const [listed] = await photos.list(userId);
  const preview = await fetch(listed.thumbnailUrl, { signal: AbortSignal.timeout(30_000) });
  assert.equal(preview.status, 200);
  assert.equal((await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).format, 'webp');
  const privateUrl = new URL(listed.thumbnailUrl);
  privateUrl.search = '';
  assert.equal((await fetch(privateUrl, { signal: AbortSignal.timeout(30_000) })).status, 403, 'Unsigned thumbnail requests must be denied.');
  assert.deepEqual(await photos.list(`other-user:${randomUUID()}`), []);
  console.log('OK: actual S3 event produced a private 480x320 WebP; other users see no photos');

  for (let count = 1; count < 10; count++) {
    const pending = await photos.createUpload(userId, { placeId: 3, contentType: 'image/png', size: bytes.length });
    created.push(pending.photo.id);
  }
  await assert.rejects(photos.createUpload(userId, { placeId: 3, contentType: 'image/png', size: bytes.length }), error => error.status === 429);
  console.log('OK: the real DynamoDB transaction enforces the daily upload limit');

  const pendingId = created[1];
  assert.equal(await store.claim(owner, pendingId, `uploads/${owner}/${pendingId}`, 'isolated-processing-version', new Date()), true);
  await assert.rejects(store.markDeleted(owner, [pendingId], new Date()), error => error.status === 409);
  await store.finish(owner, pendingId, 'isolated-processing-version', { status: 'failed' });
  await photos.clear(`other-user:${randomUUID()}`, { ids: [result.photo.id] });
  assert.equal((await photos.list(userId)).length, 10);
  await photos.clear(userId, { ids: created });
  assert.deepEqual(await photos.list(userId), []);
  for (const key of [`uploads/${owner}/${result.photo.id}`, `thumbnails/${owner}/${result.photo.id}.webp`]) {
    const versions = await client.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key }));
    assert.equal([...(versions.Versions ?? []), ...(versions.DeleteMarkers ?? [])].filter(item => item.Key === key).length, 0);
  }
  assert.equal((await fetch(listed.thumbnailUrl, { signal: AbortSignal.timeout(30_000) })).status, 404);
  await assert.rejects(photos.createUpload(userId, { placeId: 3, contentType: 'image/png', size: bytes.length }), error => error.status === 429);
  await photos.clear(userId, { ids: created });
  console.log('OK: processing-race protection, owner isolation, version removal and retry safety; clearing does not reset quota');

  const replay = new FormData();
  Object.entries(result.upload.fields).forEach(([key, value]) => replay.append(key, value));
  replay.append('file', new Blob([bytes], { type: 'image/png' }), 'synthetic-replay.png');
  assert.equal((await fetch(result.upload.url, { method: 'POST', body: replay, signal: AbortSignal.timeout(30_000) })).status, 204);
  let remaining;
  for (let attempt = 0; attempt < 24; attempt++) {
    const versions = await client.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: photo.objectKey }));
    remaining = (versions.Versions ?? []).filter(item => item.Key === photo.objectKey).length;
    if (!remaining) break;
    await delay(2000);
  }
  assert.equal(remaining, 0, 'The deployed worker must clean up a replayed upload for a deleted photo.');
  assert.deepEqual(await photos.list(userId), []);
  console.log('OK: actual S3 event removes a replayed upload without restoring a deleted photo');
} finally {
  // Only generated test partitions and exact object keys are eligible for cleanup.
  assert.ok(userId.startsWith('isolated-photo-smoke:'));
  for (const id of created) {
    for (const key of [`uploads/${owner}/${id}`, `thumbnails/${owner}/${id}.webp`]) {
      let cursor;
      do {
        const versions = await client.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key, ...cursor }));
        const objects = [...(versions.Versions ?? []), ...(versions.DeleteMarkers ?? [])].filter(item => item.Key === key).map(item => ({ Key: item.Key, VersionId: item.VersionId }));
        if (objects.length) await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects, Quiet: true } }));
        cursor = versions.IsTruncated ? { KeyMarker: versions.NextKeyMarker, VersionIdMarker: versions.NextVersionIdMarker } : undefined;
      } while (cursor);
    }
    await db.send(new DeleteCommand({ TableName: table, Key: photoKey(owner, id) }));
  }
  await db.send(new DeleteCommand({ TableName: table, Key: { pk: `PHOTOS#${owner}`, sk: `QUOTA#${started.toISOString().slice(0, 10)}` } }));
  console.log('Isolated synthetic photo smoke records cleaned.');
}
