export const TIME_SLOTS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
export const BOOKING_RATE = 350;

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function istanbulDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = name => parts.find(item => item.type === name).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function nextDay(date) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function createDraft(placeId = 3, now = new Date()) {
  return { placeId, date: nextDay(istanbulDate(now)), time: '', participants: 2, notes: '' };
}

export function slotEnd(time) {
  return `${String(Number(time.slice(0, 2)) + 1).padStart(2, '0')}:00`;
}

export function formatDate(date) {
  if (!isCalendarDate(date)) return 'Choose a valid date';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul',
  }).format(new Date(`${date}T12:00:00Z`));
}

export function isSlotAvailable(draft, bookings, now = new Date(), simulate = true) {
  if (!isCalendarDate(draft.date) || !TIME_SLOTS.includes(draft.time)) return false;
  const startsAt = new Date(`${draft.date}T${draft.time}:00+03:00`);
  if (!Number.isFinite(startsAt.getTime()) || startsAt <= now) return false;
  // A small set of sample busy slots makes the local availability state visible.
  const sampleBusy = simulate && draft.date === nextDay(istanbulDate(now)) &&
    ((draft.placeId === 3 && draft.time === '10:00') || (draft.placeId === 1 && draft.time === '12:00'));
  if (sampleBusy) return false;
  return !bookings.some(booking => booking.status === 'confirmed' &&
    booking.placeId === draft.placeId && booking.date === draft.date && booking.time === draft.time);
}

export function validateReservation(draft, place, bookings, now = new Date(), simulate = true) {
  if (!place?.bookable || draft.placeId !== place.id) return 'Choose a place with a reservable meeting space.';
  if (!isCalendarDate(draft.date)) return 'Choose a valid date.';
  if (draft.date < istanbulDate(now)) return 'Choose today or a future date.';
  const participants = Number(draft.participants);
  if (!Number.isInteger(participants) || participants < 1 || participants > place.capacity) {
    return `Choose between 1 and ${place.capacity} participants.`;
  }
  if (!TIME_SLOTS.includes(draft.time)) return 'Choose an available time slot.';
  if (!isSlotAvailable(draft, bookings, now, simulate)) return 'That time is unavailable. Please choose another slot.';
  if (typeof draft.notes !== 'string' || draft.notes.length > 500) return 'Keep your notes to 500 characters or fewer.';
  return '';
}
