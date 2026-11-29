import test from 'node:test';
import assert from 'node:assert/strict';
import { eventParameters, track } from '../src/lib/analytics.js';

test('analytics excludes identities, booking notes, dates, IDs, URLs and filenames', () => {
  const privateFields = { email: 'private@example.invalid', notes: 'Private meeting', date: '2027-01-01', id: 'private-reference', thumbnailUrl: 'https://private.invalid/signed', filename: 'private.png' };
  assert.deepEqual(eventParameters('reservation_created', { placeId: 3, participants: 2, ...privateFields }), { place_id: 3, party_size: 2 });
  assert.deepEqual(eventParameters('photo_uploaded', { placeId: 3, contentType: 'image/png', ...privateFields }), { place_id: 3, file_type: 'image/png' });
});

test('unknown events and invalid parameters are excluded; missing analytics configuration is harmless', () => {
  assert.equal(eventParameters('arbitrary_event', { placeId: 3 }), null);
  assert.equal(eventParameters('photo_uploaded', { placeId: 99, contentType: 'image/png' }), null);
  assert.equal(eventParameters('photo_uploaded', { placeId: 3, contentType: 'text/html' }), null);
  assert.equal(eventParameters('reservation_created', { placeId: 3, participants: -1 }), null);
  assert.equal(track('reservation_created', { placeId: 3, participants: 2 }), false);
});
