import test from 'node:test';
import assert from 'node:assert/strict';
import { S3Client } from '@aws-sdk/client-s3';
import { createPhotoService } from '../src/photos.js';
import { createApp } from '../src/app.js';
import { ownerHash, MAX_PHOTO_BYTES } from '../src/photo-rules.js';
import { HttpError } from '../src/errors.js';

const date = new Date('2026-11-29T11:00:00Z');
const valid = { placeId: 3, contentType: 'image/png', size: 200 };
function fixture() {
  const records = new Map();
  const client = new S3Client({ region: 'eu-central-1', credentials: { accessKeyId: 'TESTKEY', secretAccessKey: 'test-only-not-a-real-credential' } });
  const photos = createPhotoService({ bucket: 'test-placeup-private', client, now: () => date, store: {
    async create(owner, photo) { records.set(`${owner}/${photo.id}`, photo); },
    async list(owner) { return [...records].filter(([key, photo]) => key.startsWith(`${owner}/`) && photo.status !== 'deleted').map(([, photo]) => photo); },
    async get(owner, id) { return records.get(`${owner}/${id}`); },
    async markDeleted(owner, ids) { for (const id of ids) records.get(`${owner}/${id}`).status = 'deleted'; },
  } });
  return { photos, records, client };
}

test('signed upload fixes the owner/key, MIME type, expiry and size limit on S3', async () => {
  const { photos } = fixture();
  const result = await photos.createUpload('alice', { ...valid, id: 'forged', userId: 'bob', objectKey: 'thumbnails/forged' });
  assert.match(result.photo.id, /^[a-f0-9-]{36}$/);
  assert.equal(result.photo.status, 'awaiting_upload');
  assert.equal(result.upload.fields.key, `uploads/${ownerHash('alice')}/${result.photo.id}`);
  assert.equal(result.upload.fields['Content-Type'], 'image/png');
  const policy = JSON.parse(Buffer.from(result.upload.fields.Policy, 'base64').toString());
  assert.ok(policy.conditions.some(item => JSON.stringify(item) === JSON.stringify(['content-length-range', 1, MAX_PHOTO_BYTES])));
  assert.ok(policy.conditions.some(item => JSON.stringify(item) === JSON.stringify(['eq', '$Content-Type', 'image/png'])));
  assert.ok(Date.parse(policy.expiration) <= Date.now() + 125_000);
  assert.equal(Object.hasOwn(result.photo, 'objectKey'), false);
});

test('invalid file types, sizes and places cannot obtain an upload policy or metadata record', async () => {
  const { photos, records } = fixture();
  for (const change of [{ size: 0 }, { size: MAX_PHOTO_BYTES + 1 }, { size: '200' }, { contentType: 'image/svg+xml' }, { contentType: 'text/html' }, { placeId: 99 }]) {
    await assert.rejects(photos.createUpload('alice', { ...valid, ...change }), error => error instanceof HttpError && error.status === 400);
  }
  assert.equal(records.size, 0);
});

test('photo lists and signed thumbnail access are restricted to the authenticated owner', async () => {
  const { photos, records } = fixture();
  const result = await photos.createUpload('alice', valid);
  assert.deepEqual(await photos.list('bob'), []);
  const stored = records.get(`${ownerHash('alice')}/${result.photo.id}`);
  Object.assign(stored, { status: 'ready', thumbnailKey: `thumbnails/${ownerHash('alice')}/${result.photo.id}.webp`, width: 100, height: 80 });
  const [photo] = await photos.list('alice');
  assert.equal(photo.id, result.photo.id);
  const url = new URL(photo.thumbnailUrl);
  assert.equal(url.pathname, `/${stored.thumbnailKey}`);
  assert.equal(url.searchParams.get('X-Amz-Expires'), '300');
  assert.equal(Object.hasOwn(photo, 'pk'), false);
  assert.equal(Object.hasOwn(photo, 'sourceVersion'), false);
});

test('photo API derives ownership from the token and requires authentication for both routes', async () => {
  const { photos } = fixture();
  const request = (method, body) => ({ rawPath: '/photos', requestContext: { http: { method } }, body: JSON.stringify(body) });
  const alice = createApp({ authenticate: async () => ({ id: 'alice' }), store: {}, photos });
  const bob = createApp({ authenticate: async () => ({ id: 'bob' }), store: {}, photos });
  assert.equal((await alice(request('POST', { ...valid, userId: 'bob' }))).statusCode, 201);
  assert.equal(JSON.parse((await bob(request('GET'))).body).photos.length, 0);
  const denied = createApp({ authenticate: async () => { throw new HttpError(401, 'Sign in.'); }, store: {}, photos });
  assert.equal((await denied(request('GET'))).statusCode, 401);
  assert.equal((await denied(request('POST', valid))).statusCode, 401);
  assert.equal((await denied({ ...request('POST', { ids: [] }), rawPath: '/photos/clear' })).statusCode, 401);
});

test('photo clearing marks deletion first, removes every exact object version and leaves other owners untouched', async () => {
  const { photos, records, client } = fixture();
  const alice = await photos.createUpload('alice', valid);
  const bob = await photos.createUpload('bob', valid);
  const record = records.get(`${ownerHash('alice')}/${alice.photo.id}`);
  Object.assign(record, { status: 'ready', objectKey: `uploads/${ownerHash('bob')}/${bob.photo.id}`, thumbnailKey: 'untrusted-stored-key' });
  const deleted = [];
  const listed = [];
  client.send = async command => {
    assert.equal(record.status, 'deleted');
    if (command.constructor.name === 'ListObjectVersionsCommand') {
      const { Prefix: key } = command.input;
      listed.push(key);
      if (!command.input.VersionIdMarker) return { IsTruncated: true, NextKeyMarker: key, NextVersionIdMarker: 'page-2', Versions: [{ Key: key, VersionId: 'v1' }, { Key: key + '-not-selected', VersionId: 'foreign' }], DeleteMarkers: [{ Key: key, VersionId: 'marker' }] };
      return { Versions: [{ Key: key, VersionId: 'v2' }] };
    }
    deleted.push(...command.input.Delete.Objects);
    return {};
  };
  const app = createApp({ authenticate: async () => ({ id: 'alice' }), store: {}, photos });
  const ids = [alice.photo.id, bob.photo.id];
  const result = await app({ rawPath: '/photos/clear', requestContext: { http: { method: 'POST' } }, body: JSON.stringify({ ids, userId: 'bob', objectKey: record.objectKey }) });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body).removedIds, ids);
  assert.deepEqual(await photos.list('alice'), []);
  assert.equal((await photos.list('bob')).length, 1);
  const expectedKeys = [`uploads/${ownerHash('alice')}/${alice.photo.id}`, `thumbnails/${ownerHash('alice')}/${alice.photo.id}.webp`];
  assert.deepEqual([...new Set(listed)].sort(), expectedKeys.sort());
  assert.equal(deleted.length, 6);
  assert.ok(deleted.every(object => expectedKeys.includes(object.Key) && object.VersionId !== 'foreign'));
});

test('processing photos are left intact; malformed and oversized clear selections are rejected', async () => {
  const { photos, records, client } = fixture();
  const result = await photos.createUpload('alice', valid);
  const record = records.get(`${ownerHash('alice')}/${result.photo.id}`);
  record.status = 'processing';
  client.send = async () => { assert.fail('S3 must not be called'); };
  await assert.rejects(photos.clear('alice', { ids: [result.photo.id] }), error => error.status === 409);
  assert.equal(record.status, 'processing');
  for (const ids of [undefined, [], [result.photo.id, result.photo.id], ['../another-owner'], Array(31).fill(result.photo.id)]) {
    await assert.rejects(photos.clear('alice', { ids }), error => error.status === 400);
  }
});

test('S3 partial failures can be retried using the retained deletion guard', async () => {
  const { photos, records, client } = fixture();
  const result = await photos.createUpload('alice', valid);
  let fail = true;
  client.send = async command => command.constructor.name === 'ListObjectVersionsCommand'
    ? { Versions: [{ Key: command.input.Prefix, VersionId: 'version-1' }] }
    : fail ? { Errors: [{ Code: 'InternalError' }] } : {};
  const selection = { ids: [result.photo.id] };
  await assert.rejects(photos.clear('alice', selection), /PhotoStorageDeletionFailed/);
  assert.equal(records.get(`${ownerHash('alice')}/${result.photo.id}`).status, 'deleted');
  fail = false;
  assert.deepEqual(await photos.clear('alice', selection), { removedIds: selection.ids });
  assert.deepEqual(await photos.list('alice'), []);
});
