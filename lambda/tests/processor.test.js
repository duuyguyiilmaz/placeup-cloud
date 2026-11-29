import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createProcessor, thumbnail, InvalidPhoto } from '../src/processor.js';
import { MAX_PHOTO_BYTES, ownerHash } from '../../backend/src/photo-rules.js';

const owner = ownerHash('test-owner');
const id = '12345678-1234-1234-1234-123456789abc';
const key = `uploads/${owner}/${id}`;
const bytes = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#426946' } }).png().toBuffer();
function event(changes = {}) {
  return { Records: [{ eventSource: 'aws:s3', eventName: 'ObjectCreated:Post', s3: { bucket: { name: 'test-photos' }, object: { key, versionId: 'immutable-version-1', size: bytes.length, ...changes } } }] };
}
function fixture({ data = bytes, failRead = false } = {}) {
  const record = { status: 'awaiting_upload', size: data.length, contentType: 'image/png' };
  const reads = [];
  const writes = [];
  const deletions = [];
  const handler = createProcessor({ bucket: 'test-photos', store: {
    async claim(_, __, ___, version) {
      if (record.status !== 'awaiting_upload' && !(record.status === 'processing' && record.sourceVersion === version)) return false;
      Object.assign(record, { status: 'processing', sourceVersion: version });
      return true;
    },
    async get() { return record; },
    async finish(_, __, version, changes) { if (record.sourceVersion === version) Object.assign(record, changes); },
  }, async readObject(key, version) {
    reads.push({ key, version });
    if (failRead) throw new Error('Transient S3 failure');
    return data;
  }, async writeObject(key, data) { writes.push({ key, data }); }, async deleteObject(key, version) { deletions.push({ key, version }); } });
  return { handler, record, reads, writes, deletions };
}

test('actual PNG becomes a smaller WebP; the exact immutable source version is used', async () => {
  const { handler, record, reads, writes } = fixture();
  await handler(event());
  assert.equal(record.status, 'ready');
  assert.deepEqual(reads, [{ key, version: 'immutable-version-1' }]);
  assert.equal(record.width, 480);
  assert.equal(record.height, 320);
  assert.equal(writes[0].key, `thumbnails/${owner}/${id}.webp`);
  assert.equal((await sharp(writes[0].data).metadata()).format, 'webp');
});

test('completed events, other versions and generated thumbnails do not run processing again', async () => {
  const { handler, writes } = fixture();
  await handler(event());
  await handler(event());
  await handler(event({ versionId: 'other-version' }));
  await handler(event({ key: `thumbnails/${owner}/${id}.webp` }));
  assert.equal(writes.length, 1);
});

test('unrecognized content and mismatched declared file sizes fail without publishing a thumbnail', async () => {
  const { handler, record, writes } = fixture({ data: Buffer.from('<script>not an image</script>') });
  await handler(event({ size: record.size }));
  assert.equal(record.status, 'failed');
  assert.equal(writes.length, 0);
  const oversized = fixture();
  await oversized.handler(event({ size: MAX_PHOTO_BYTES + 1 }));
  assert.equal(oversized.record.status, 'failed');
  assert.equal(oversized.reads.length, 0);
  await assert.rejects(thumbnail(bytes, 'image/jpeg'), InvalidPhoto);
});

test('untrusted bucket and missing immutable version are ignored', async () => {
  const { handler, reads } = fixture();
  const foreign = event();
  foreign.Records[0].s3.bucket.name = 'another-bucket';
  await handler(foreign);
  await handler(event({ versionId: undefined }));
  assert.equal(reads.length, 0);
});

test('transient storage failures are thrown so Lambda retries the original version', async () => {
  const { handler, record, writes } = fixture({ failRead: true });
  await assert.rejects(handler(event()), /Transient S3 failure/);
  assert.equal(record.status, 'processing');
  assert.equal(writes.length, 0);
});

test('delayed or replayed uploads for deleted photos remove only their immutable source version', async () => {
  const { handler, record, reads, writes, deletions } = fixture();
  record.status = 'deleted';
  await handler(event());
  assert.deepEqual(deletions, [{ key, version: 'immutable-version-1' }]);
  assert.equal(reads.length, 0);
  assert.equal(writes.length, 0);
  assert.equal(record.status, 'deleted');
});

test('temporary failure deleting a replayed upload is retried by Lambda', async () => {
  const handler = createProcessor({ bucket: 'test-photos', store: { async claim() { return false; }, async get() { return { status: 'deleted' }; } }, async deleteObject() { throw new Error('Transient delete failure'); } });
  await assert.rejects(handler(event()), /Transient delete failure/);
});
