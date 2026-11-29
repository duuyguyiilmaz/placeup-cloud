import { randomUUID } from 'node:crypto';
import { HttpError } from './errors.js';
import { bookablePlaces, validateBooking, validateDate } from './rules.js';

function bodyOf(event) {
  if (!event.body) return {};
  const body = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  if (Buffer.byteLength(body) > 8192) throw new HttpError(413, 'Request is too large.');
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new HttpError(400, 'Send a valid JSON object.');
  }
}

export function createApp({ authenticate, store, photos, receipts, now = () => new Date(), logError = console.error }) {
  return async function handler(event) {
    const method = event.requestContext?.http?.method;
    const path = event.rawPath;
    const response = (statusCode, value) => ({
      statusCode, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      body: JSON.stringify(value),
    });
    try {
      if (method === 'GET' && path === '/health') return response(200, { status: 'ok', service: 'placeup-api' });
      const headers = event.headers ?? {};
      const identity = await authenticate(headers.authorization ?? headers.Authorization);
      if (method === 'GET' && path === '/photos') return response(200, { photos: await photos.list(identity.id) });
      if (method === 'POST' && path === '/photos') return response(201, await photos.createUpload(identity.id, bodyOf(event)));
      if (method === 'POST' && path === '/photos/clear') return response(200, await photos.clear(identity.id, bodyOf(event)));
      if (method === 'GET' && path === '/me') {
        const profile = await store.getProfile(identity.id);
        return response(200, { user: { id: identity.id, name: profile?.name || identity.name, mode: 'microsoft' }, favorites: profile?.favorites ?? [] });
      }
      if (method === 'PATCH' && path === '/me') {
        const input = bodyOf(event);
        const changes = {};
        if (Object.hasOwn(input, 'name')) {
          if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 60) throw new HttpError(400, 'Enter a display name of 1 to 60 characters.');
          changes.name = input.name.trim();
        }
        if (Object.hasOwn(input, 'favorites')) {
          if (!Array.isArray(input.favorites) || input.favorites.length > 6 || input.favorites.some(id => !Number.isInteger(id) || id < 1 || id > 6)) throw new HttpError(400, 'Choose valid favorite places.');
          changes.favorites = [...new Set(input.favorites)];
        }
        if (!Object.keys(changes).length) throw new HttpError(400, 'No profile changes supplied.');
        const profile = await store.updateProfile(identity.id, changes);
        return response(200, { user: { id: identity.id, name: profile.name || identity.name, mode: 'microsoft' }, favorites: profile.favorites ?? [] });
      }
      if (method === 'GET' && path === '/reservations') return response(200, { bookings: await store.listBookings(identity.id) });
      if (method === 'POST' && path === '/reservations/clear-cancelled') {
        const { ids } = bodyOf(event);
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !/^PU-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))) {
          throw new HttpError(400, 'Choose between 1 and 100 distinct cancelled reservations.');
        }
        return response(200, { removedIds: await store.clearCancelledBookings(identity.id, ids) });
      }
      if (method === 'GET' && path === '/availability') {
        const { placeId, date } = event.queryStringParameters ?? {};
        if (!bookablePlaces.has(Number(placeId))) throw new HttpError(400, 'Choose a reservable place.');
        validateDate(date);
        return response(200, { busyTimes: await store.busyTimes(Number(placeId), date) });
      }
      if (method === 'POST' && path === '/reservations') {
        const booking = { ...validateBooking(bodyOf(event), now()), id: `PU-${randomUUID()}`, status: 'confirmed', createdAt: now().toISOString() };
        await store.createBooking(identity.id, booking);
        return response(201, { booking });
      }
      const receipt = /^\/reservations\/(PU-[0-9a-f-]{36})\/receipt$/.exec(path);
      if (method === 'GET' && receipt) return response(200, await receipts.sign(await store.getBooking(identity.id, receipt[1])));
      const cancellation = /^\/reservations\/(PU-[0-9a-f-]{36})\/cancel$/.exec(path);
      if (method === 'POST' && cancellation) {
        const booking = await store.cancelBooking(identity.id, cancellation[1]);
        return response(200, { booking });
      }
      throw new HttpError(404, 'This endpoint does not exist.');
    } catch (error) {
      if (error instanceof HttpError) return response(error.status, { error: error.message });
      // Log only diagnostic identifiers, never Authorization headers, tokens or reservation notes.
      logError({ name: error.name, requestId: event.requestContext?.requestId });
      return response(500, { error: 'PlaceUp could not complete the request. Please try again.' });
    }
  };
}
