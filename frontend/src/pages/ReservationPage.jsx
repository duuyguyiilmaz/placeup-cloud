import { useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { BOOKING_RATE, TIME_SLOTS, formatDate, isSlotAvailable, istanbulDate, slotEnd, validateReservation } from '../lib/reservations.js';

export default function ReservationPage({ place, draft, setDraft, bookings, onCreate }) {
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const summaryDialog = useRef(null);
  const confirmationLock = useRef(false);

  function change(field, value) {
    setDraft(previous => ({ ...previous, [field]: value, ...(field === 'date' ? { time: '' } : {}) }));
    setError('');
  }

  function checkAvailability(event) {
    event.preventDefault();
    const validationError = validateReservation(draft, place, bookings);
    setError(validationError);
    if (validationError) return;
    confirmationLock.current = false;
    setReview({ ...draft, participants: Number(draft.participants), notes: draft.notes.trim() });
    summaryDialog.current.showModal();
  }

  function confirm() {
    if (confirmationLock.current || !review) return;
    confirmationLock.current = true;
    const result = onCreate(review);
    if (result.error) {
      summaryDialog.current.close();
      setError(result.error);
      confirmationLock.current = false;
      return;
    }
    summaryDialog.current.close();
  }

  return (
    <section aria-labelledby="reservation-title">
      <a href="#places" className="breadcrumb">Discover / {place.name}</a>
      <div className="reservation-heading"><p className="eyebrow">Room for your next idea</p><h1 id="reservation-title">A space for good things.</h1><p className="intro">Reserve a meeting space at {place.name}.</p></div>
      <ol className="booking-steps" aria-label="Reservation steps"><li className="current" aria-current="step"><span>1</span> Pick your details</li><li><span>2</span> Review your plan</li><li><span>3</span> Make it a date</li></ol>
      <div className="booking-layout">
        <form className="surface reservation-form" onSubmit={checkAvailability}>
          <h2>Your next plan.</h2><p className="section-description">A little planning, a lot of possibility. All times are in Istanbul time.</p>
          <div className="form-row">
            <label className="field" htmlFor="reservation-date">Date<input id="reservation-date" type="date" value={draft.date} min={istanbulDate()} required onChange={event => change('date', event.target.value)} /></label>
            <label className="field" htmlFor="participants">Participants<input id="participants" type="number" min="1" max={place.capacity} step="1" value={draft.participants} required onChange={event => change('participants', event.target.value)} /><small>Room for up to {place.capacity} people.</small></label>
          </div>
          <fieldset className="slot-fieldset"><legend>Choose a time <span>· one-hour reservation</span></legend><div className="time-slots">{TIME_SLOTS.map(time => {
            const available = isSlotAvailable({ ...draft, time }, bookings);
            return <button type="button" key={time} className={`time-slot ${draft.time === time ? 'active' : ''}`} disabled={!available} aria-pressed={draft.time === time} aria-label={`${time}${available ? '' : ', unavailable'}`} onClick={() => change('time', time)}>{time}</button>;
          })}</div><p className="field-hint">Crossed-out times are unavailable. Availability is simulated for this demo.</p></fieldset>
          <label className="field" htmlFor="reservation-notes">Anything we should know? <span className="optional">Optional</span><textarea id="reservation-notes" value={draft.notes} onChange={event => change('notes', event.target.value)} maxLength="500" rows="4" placeholder="A little extra space, a special occasion..." /><small>{draft.notes.length}/500 characters</small></label>
          <p id="reservation-error" className="form-error" role="alert">{error}</p>
          <div className="form-actions"><a href="#places" className="text-button">Back to places</a><button className="button" type="submit">Check availability</button></div>
        </form>
        <aside className="surface booking-summary" aria-label="Reservation preview"><img src={place.image} alt={place.imageDescription} width="500" height="250" /><div className="booking-summary-body"><p className="eyebrow">Your meeting space</p><h2>{place.name}</h2><p className="location"><Icon name="pin" />{place.area}, Istanbul</p><div className="chips">{place.tags.map(tag => <span key={tag}>{tag}</span>)}</div><dl className="summary-details"><div><dt>Date</dt><dd>{draft.date ? formatDate(draft.date) : 'Choose a date'}</dd></div><div><dt>Time</dt><dd>{draft.time ? `${draft.time}–${slotEnd(draft.time)}` : 'Choose a time'}</dd></div><div><dt>Participants</dt><dd>{draft.participants || '—'} people</dd></div><div className="summary-total"><dt>Total · 1 hour</dt><dd>{BOOKING_RATE} TL</dd></div></dl><p className="field-hint">Demo reservation. No payment is collected, and no real venue is booked.</p></div></aside>
      </div>
      <dialog className="confirmation-dialog" ref={summaryDialog} aria-labelledby="summary-title" onClose={() => setReview(null)}>
        <button className="dialog-close" aria-label="Back to reservation form" onClick={() => summaryDialog.current.close()}><Icon name="close" /></button>
        {review && <div className="confirmation-content"><p className="eyebrow">Available for your plans</p><h2 id="summary-title">Review your reservation.</h2><p className="section-description">Check the details before you make it a date.</p><div className="review-card"><h3>{place.name}</h3><p className="location"><Icon name="pin" />{place.area}</p><dl className="summary-details"><div><dt>Date</dt><dd>{formatDate(review.date)}</dd></div><div><dt>Time</dt><dd>{review.time}–{slotEnd(review.time)}</dd></div><div><dt>Participants</dt><dd>{review.participants} people</dd></div><div><dt>Total</dt><dd>{BOOKING_RATE} TL</dd></div></dl>{review.notes && <p className="review-notes"><strong>Your notes</strong>{review.notes}</p>}</div><p className="soft-notice">Your demo reservation has not been created yet. Confirm below to save it for this visit.</p><div className="dialog-actions"><button className="button button-light" onClick={() => summaryDialog.current.close()}>Back to edit</button><button className="button" onClick={confirm}>Confirm demo reservation</button></div></div>}
      </dialog>
    </section>
  );
}
