import sharp from 'sharp';
import { MAX_PHOTO_BYTES } from '../../backend/src/photo-rules.js';

export class InvalidPhoto extends Error {}

export async function thumbnail(bytes, expectedContentType) {
  if (bytes.length < 1 || bytes.length > MAX_PHOTO_BYTES) throw new InvalidPhoto();
  try {
    const image = sharp(bytes, { limitInputPixels: 20_000_000, failOn: 'warning' });
    const metadata = await image.metadata();
    if ({ jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[metadata.format] !== expectedContentType || (metadata.pages ?? 1) !== 1) throw new InvalidPhoto();
    return await image.rotate().resize({ width: 480, height: 320, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
  } catch {
    throw new InvalidPhoto('Choose a valid, non-animated JPEG, PNG or WebP photo with at most 20 megapixels.');
  }
}

export function createProcessor({ bucket, store, readObject, writeObject, deleteObject, now = () => new Date(), processImage = thumbnail }) {
  return async event => {
    for (const record of event.Records ?? []) {
      if (record.eventSource !== 'aws:s3' || !record.eventName?.startsWith('ObjectCreated:') || record.s3?.bucket?.name !== bucket) continue;
      const object = record.s3.object;
      const key = decodeURIComponent(object.key.replace(/\+/g, ' '));
      const match = /^uploads\/([a-f0-9]{64})\/([a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(key);
      if (!match || !object.versionId) continue;
      const [, owner, id] = match;
      if (!await store.claim(owner, id, key, object.versionId, now())) {
        if ((await store.get(owner, id))?.status === 'deleted') await deleteObject(key, object.versionId);
        continue;
      }
      try {
        const photo = await store.get(owner, id);
        if (photo?.status === 'deleted') { await deleteObject(key, object.versionId); continue; }
        if (!photo || !Number.isSafeInteger(object.size) || object.size !== photo.size || object.size > MAX_PHOTO_BYTES) throw new InvalidPhoto();
        const original = await readObject(key, object.versionId);
        if (original.length !== photo.size) throw new InvalidPhoto();
        const result = await processImage(original, photo.contentType);
        const thumbnailKey = `thumbnails/${owner}/${id}.webp`;
        await writeObject(thumbnailKey, result.data);
        await store.finish(owner, id, object.versionId, { status: 'ready', thumbnailKey, width: result.info.width, height: result.info.height, processedAt: now().toISOString() });
      } catch (error) {
        if (!(error instanceof InvalidPhoto)) throw error; // Transient AWS failures must be retried by Lambda.
        await store.finish(owner, id, object.versionId, { status: 'failed', failureMessage: 'This image could not be processed. Try a JPEG, PNG or WebP under 5 MB and 20 megapixels.' });
      }
    }
  };
}
