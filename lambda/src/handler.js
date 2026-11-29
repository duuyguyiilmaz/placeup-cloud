import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createPhotoStore } from '../../backend/src/photo-store.js';
import { createProcessor } from './processor.js';

const client = new S3Client({});
const bucket = process.env.PHOTO_BUCKET;
export const handler = createProcessor({
  bucket, store: createPhotoStore(process.env.TABLE_NAME),
  async readObject(Key, VersionId) {
    const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key, VersionId }));
    return Buffer.from(await object.Body.transformToByteArray());
  },
  async writeObject(Key, Body) {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key, Body, ContentType: 'image/webp', CacheControl: 'private, max-age=300', ServerSideEncryption: 'AES256' }));
  },
  async deleteObject(Key, VersionId) {
    if (!VersionId) throw new Error('ImmutablePhotoVersionRequired');
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key, VersionId }));
  },
});
