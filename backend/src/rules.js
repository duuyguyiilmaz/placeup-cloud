import { HttpError } from './errors.js';

export const bookablePlaces = new Map([[1, { name: 'The Green Room', capacity: 8 }], [3, { name: 'Common Ground', capacity: 8 }]]);
export const timeSlots = Array.from({ length: 9 }, (_, index) => `${String(index + 9).padStart(2, '0')}:00`);

export function validateDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Choose a valid date.');
  const parsed = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new HttpError(400, 'Choose a valid date.');
}

export function validateBooking(input, now = new Date()) {
  const place = bookablePlaces.get(input?.placeId);
  if (!place) throw new HttpError(400, 'Choose a place with a reservable meeting space.');
  validateDate(input.date);
  if (!timeSlots.includes(input.time) || new Date(`${input.date}T${input.time}:00+03:00`) <= now) {
    throw new HttpError(400, 'Choose an available future time in Istanbul.');
  }
  if (!Number.isInteger(input.participants) || input.participants < 1 || input.participants > place.capacity) {
    throw new HttpError(400, `Choose between 1 and ${place.capacity} participants.`);
  }
  if (typeof input.notes !== 'string' || input.notes.length > 500) throw new HttpError(400, 'Keep your notes to 500 characters or fewer.');
  // Copy only permitted fields. Clients cannot select an owner, price, reference or status.
  return { placeId: input.placeId, date: input.date, time: input.time, participants: input.participants, notes: input.notes.trim() };
}
