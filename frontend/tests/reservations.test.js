import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraft, formatDate, isSlotAvailable, istanbulDate, nextDay, slotEnd, validateReservation } from '../src/lib/reservations.js';
import { places } from '../src/data/places.js';

const now = new Date('2026-11-28T08:00:00Z'); // 11:00 in Istanbul.
const place = places.find(item => item.id === 3);
const draft = { ...createDraft(place.id, now), time: '11:00' };

test('a valid future reservation passes validation', () => {
  assert.equal(validateReservation(draft, place, [], now), '');
});

test('Istanbul calendar dates are used across UTC midnight boundaries', () => {
  assert.equal(istanbulDate(new Date('2026-11-28T22:30:00Z')), '2026-11-29');
  assert.equal(createDraft(3, new Date('2026-11-28T22:30:00Z')).date, '2026-11-30');
  assert.equal(nextDay('2028-02-28'), '2028-02-29');
  assert.equal(nextDay('2026-12-31'), '2027-01-01');
});

test('past dates and impossible calendar dates are rejected', () => {
  for (const date of ['2026-11-27', '2027-02-30', '', 'not-a-date']) {
    assert.notEqual(validateReservation({ ...draft, date }, place, [], now), '');
    assert.equal(isSlotAvailable({ ...draft, date }, [], now), false);
  }
  assert.equal(formatDate('2027-02-30'), 'Choose a valid date');
});

test('a time that has started is unavailable, but a later time today can be selected', () => {
  assert.equal(isSlotAvailable({ ...draft, date: '2026-11-28', time: '10:00' }, [], now), false);
  assert.equal(isSlotAvailable({ ...draft, date: '2026-11-28', time: '11:00' }, [], now), false);
  assert.equal(isSlotAvailable({ ...draft, date: '2026-11-28', time: '12:00' }, [], now), true);
});

test('participants must be whole numbers within the room capacity', () => {
  for (const participants of [0, -1, 9, 2.5, '', 'invalid']) {
    assert.match(validateReservation({ ...draft, participants }, place, [], now), /participants/);
  }
  assert.equal(validateReservation({ ...draft, participants: '8' }, place, [], now), '');
});

test('places without a reservable meeting space cannot be booked', () => {
  const cafe = { id: 2, bookable: false, capacity: 6 };
  assert.match(validateReservation({ ...draft, placeId: cafe.id }, cafe, [], now), /reservable/);
  assert.match(validateReservation(draft, places[0], [], now), /reservable/);
});

test('a confirmed booking blocks the same room and slot, but not another room', () => {
  const booking = { ...draft, id: 'PU-TEST', status: 'confirmed' };
  assert.equal(isSlotAvailable(draft, [booking], now), false);
  assert.match(validateReservation(draft, place, [booking], now), /unavailable/);
  assert.equal(isSlotAvailable({ ...draft, placeId: 1 }, [booking], now), true);
});

test('cancellation makes a previously booked slot available again', () => {
  const booking = { ...draft, id: 'PU-TEST', status: 'cancelled' };
  assert.equal(isSlotAvailable(draft, [booking], now), true);
  assert.equal(validateReservation(draft, place, [booking], now), '');
});

test('empty availability leaves future slots free and unsupported times cannot be reserved', () => {
  for (const [placeId, time] of [[3, '10:00'], [1, '12:00']]) {
    assert.equal(isSlotAvailable({ ...draft, placeId, time }, [], now), true);
  }
  for (const time of ['', '11:30', '18:00']) {
    assert.notEqual(validateReservation({ ...draft, time }, place, [], now), '');
  }
});

test('notes have a bounded length, and date/time labels describe a one-hour booking', () => {
  assert.equal(validateReservation({ ...draft, notes: 'a'.repeat(500) }, place, [], now), '');
  assert.match(validateReservation({ ...draft, notes: 'a'.repeat(501) }, place, [], now), /500/);
  assert.equal(slotEnd('17:00'), '18:00');
  assert.equal(formatDate('2026-11-29'), '29 November 2026');
});
