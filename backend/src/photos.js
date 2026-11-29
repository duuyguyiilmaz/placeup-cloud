import { randomUUID } from 'node:crypto';
import { S3Client, GetObjectCommand, ListObjectVersionsCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { HttpError } from './errors.js';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { MAX_PHOTO_BYTES, PHOTO_LIFETIME_SECONDS, UPLOAD_LIFETIME_SECONDS, ownerHash, publicPhoto, validatePhoto } from './photo-rules.js';

export function createPhotoService({ bucket, store, client = new S3Client({}), now = () => new Date() }) {
  if (!bucket) throw new Error('PHOTO_BUCKET is required.');
  async function deleteVersions(key) {
    let cursor;
    do {
      const result = await client.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key, ...cursor }));
      const objects = [...(result.Versions ?? []), ...(result.DeleteMarkers ?? [])].filter(object => object.Key === key).map(object => ({ Key: key, VersionId: object.VersionId }));
      if (objects.length) {
        const deleted = await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects, Quiet: true } }));
        if (deleted.Errors?.length) throw new Error('PhotoStorageDeletionFailed');
      }
      cursor = result.IsTruncated ? { KeyMarker: result.NextKeyMarker, VersionIdMarker: result.NextVersionIdMarker } : undefined;
    } while (cursor);
  }
  return {
    async createUpload(userId, input) {
      const valid = validatePhoto(input);
      const date = now();
      const owner = ownerHash(userId);
      const id = randomUUID();
      const photo = { ...valid, id, status: 'awaiting_upload', createdAt: date.toISOString(), expiresAt: Math.floor(date.getTime() / 1000) + PHOTO_LIFETIME_SECONDS, objectKey: `uploads/${owner}/${id}` };
      const upload = await createPresignedPost(client, {
        Bucket: bucket, Key: photo.objectKey, Expires: UPLOAD_LIFETIME_SECONDS,
        Fields: { 'Content-Type': valid.contentType, success_action_status: '204' },
        Conditions: [['content-length-range', 1, MAX_PHOTO_BYTES], ['eq', '$Content-Type', valid.contentType], ['eq', '$success_action_status', '204']],
      });
      await store.create(owner, photo, date);
      return { photo: publicPhoto(photo), upload };
    },
    async list(userId) {
      const photos = await store.list(ownerHash(userId), now());
      return Promise.all(photos.map(async photo => ({
        ...publicPhoto(photo),
        ...(photo.status === 'ready' ? { thumbnailUrl: await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: photo.thumbnailKey }), { expiresIn: 300 }) } : {}),
      })));
    },
    async clear(userId, input) {
      const ids = input?.ids;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 30 || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))) {
        throw new HttpError(400, 'Choose between 1 and 30 distinct photos.');
      }
      const owner = ownerHash(userId);
      const existing = (await Promise.all(ids.map(id => store.get(owner, id)))).filter(Boolean);
      if (existing.some(photo => photo.status === 'processing')) throw new HttpError(409, 'A photo is still processing. Wait for its preview, then try clearing photos again.');
      // Retain a short-lived tombstone to reject delayed/replayed upload events.
      await store.markDeleted(owner, existing.map(photo => photo.id), now());
      for (let offset = 0; offset < existing.length; offset += 3) {
        // Derive exact keys from verified ownership and IDs, never from client input or stored URLs.
        await Promise.all(existing.slice(offset, offset + 3).flatMap(photo => [deleteVersions(`uploads/${owner}/${photo.id}`), deleteVersions(`thumbnails/${owner}/${photo.id}.webp`)]));
      }
      return { removedIds: ids };
    },
  };
}
