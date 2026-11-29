import { randomUUID } from 'node:crypto';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { MAX_PHOTO_BYTES, PHOTO_LIFETIME_SECONDS, UPLOAD_LIFETIME_SECONDS, ownerHash, publicPhoto, validatePhoto } from './photo-rules.js';

export function createPhotoService({ bucket, store, client = new S3Client({}), now = () => new Date() }) {
  if (!bucket) throw new Error('PHOTO_BUCKET is required.');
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
  };
}
