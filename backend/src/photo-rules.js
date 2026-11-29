import { createHash } from 'node:crypto';
import { HttpError } from './errors.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
export const UPLOAD_LIFETIME_SECONDS = 120;
export const DAILY_UPLOAD_LIMIT = 10;
export const ownerHash = userId => createHash('sha256').update(userId).digest('hex');
export const photoKey = (owner, id) => ({ pk: `PHOTOS#${owner}`, sk: `PHOTO#${id}` });

export function validatePhoto(input) {
  if (!Number.isInteger(input.placeId) || input.placeId < 1 || input.placeId > 6) throw new HttpError(400, 'Choose a valid place.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(input.contentType)) throw new HttpError(400, 'Choose a JPEG, PNG or WebP photo.');
  if (!Number.isInteger(input.size) || input.size < 1 || input.size > MAX_PHOTO_BYTES) throw new HttpError(400, 'Choose a photo no larger than 5 MB.');
  return { placeId: input.placeId, contentType: input.contentType, size: input.size };
}

export function publicPhoto(photo) {
  return Object.fromEntries(['id', 'placeId', 'status', 'createdAt', 'expiresAt', 'width', 'height', 'failureMessage'].filter(key => photo[key] !== undefined).map(key => [key, photo[key]]));
}
