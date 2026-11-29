import { useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../lib/api.js';
import { formatDate, slotEnd } from '../lib/reservations.js';

export default function AccountPage({ bookings, places, onCancel, onClearCancelled, onBookAgain, announcement }) {
  const [filter, setFilter] = useState('all');
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [receiptBusy, setReceiptBusy] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [clearIds, setClearIds] = useState([]);
  const [clearError, setClearError] = useState('');
  const cancellationDialog = useRef(null);
  const historyDialog = useRef(null);
  const visibleBookings = bookings.filter(booking => filter === 'all' || booking.status === filter);
  const activeCount = bookings.filter(booking => booking.status === 'confirmed').length;
  const cancelledIds = bookings.filter(booking => booking.status === 'cancelled').slice(0, 100).map(booking => booking.id);

  function requestCancellation(booking) {
    setCancelError('');
    setCancelling(booking);
    cancellationDialog.current.showModal();
  }
  function requestHistoryClear() {
    if (busy || !cancelledIds.length) return;
    setClearIds(cancelledIds);
    setClearError('');
    historyDialog.current.showModal();
  }
  async function downloadReceipt(booking) {
    if (receiptBusy) return;
    setReceiptBusy(booking.id);
    setReceiptError('');
    try {
      const receipt = await api(`/reservations/${booking.id}/receipt`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `PlaceUp-${booking.id}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setReceiptError(error.message); }
    finally { setReceiptBusy(''); }
  }

  return <section className="account-main" aria-labelledby="reservations-heading">
    <div className="page-heading"><h1 id="reservations-heading">My reservations</h1><p className="intro">View your bookings, download a confirmation or cancel a reservation.</p></div>
    {announcement && <p className="soft-notice success-notice" role="status"><Icon name="check" />{announcement}</p>}
    {receiptError && <p className="form-error" role="alert">{receiptError}</p>}
    <div className="reservation-toolbar">
      <div className="booking-tabs" aria-label="Filter reservations">{[['all', `All (${bookings.length})`], ['confirmed', `Confirmed (${activeCount})`], ['cancelled', `Cancelled (${bookings.length - activeCount})`]].map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>
      {cancelledIds.length > 0 && <button className="button button-light button-small" disabled={busy || Boolean(receiptBusy)} onClick={requestHistoryClear}>Clear cancelled history ({cancelledIds.length})</button>}
    </div>
    {visibleBookings.length ? <div className="reservation-list">{visibleBookings.map(booking => {
      const place = places.find(item => item.id === booking.placeId);
      return <article key={booking.id} className="surface reservation-card"><div className="reservation-card-content">
        <div className="reservation-card-heading"><h2>{place.name}</h2><span className={`reservation-status ${booking.status}`}>{booking.status === 'confirmed' ? 'Confirmed' : 'Cancelled'}</span></div>
        <div className="reservation-meta"><span><Icon name="calendar" />{formatDate(booking.date)}</span><span><Icon name="clock" />{booking.time}–{slotEnd(booking.time)}</span><span><Icon name="meeting" />{booking.participants} people</span></div>
        <p className="booking-reference">{place.area} · {booking.id}</p>
        {booking.notes && <p className="booking-note">{booking.notes}</p>}
        <div className="reservation-card-footer">
          <button className="button button-light button-small" disabled={Boolean(receiptBusy) || busy} onClick={() => downloadReceipt(booking)}>{receiptBusy === booking.id ? 'Preparing...' : 'Download confirmation'}</button>
          {booking.status === 'confirmed' ? <button className="text-button" disabled={busy} onClick={() => requestCancellation(booking)}>Cancel reservation</button> : <button className="text-button" onClick={() => onBookAgain(place)}>Reserve again</button>}
        </div>
      </div></article>;
    })}</div> : <div className="empty-state"><Icon name="calendar" /><h2>No reservations here yet.</h2><p>Choose a place to create a reservation.</p><a className="button" href="#places">View places</a></div>}
    <dialog ref={historyDialog} className="confirmation-dialog" aria-labelledby="history-clear-title" onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setClearIds([])}>
      <button className="dialog-close" aria-label="Keep history" disabled={busy} onClick={() => historyDialog.current.close()}><Icon name="close" /></button>
      <div className="confirmation-content"><h2 id="history-clear-title">Clear cancelled history?</h2>
        <p className="section-description">Permanently remove {clearIds.length} cancelled {clearIds.length === 1 ? 'reservation' : 'reservations'}? This cannot be undone. Confirmed reservations will stay.</p>
        <p className="form-error" role="alert">{clearError}</p>
        <div className="dialog-actions"><button className="button button-light" disabled={busy} onClick={() => historyDialog.current.close()}>Keep history</button><button className="button button-danger" disabled={busy} onClick={async () => {
          if (busy) return;
          setBusy(true);
          const result = await onClearCancelled(clearIds);
          setBusy(false);
          if (result.error) setClearError(result.error);
          else historyDialog.current.close();
        }}>{busy ? 'Clearing...' : 'Yes, clear history'}</button></div>
      </div>
    </dialog>
    <dialog ref={cancellationDialog} className="confirmation-dialog" aria-labelledby="cancellation-title" onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setCancelling(null)}>
      <button className="dialog-close" aria-label="Keep reservation" disabled={busy} onClick={() => cancellationDialog.current.close()}><Icon name="close" /></button>
      {cancelling && <div className="confirmation-content"><h2 id="cancellation-title">Cancel reservation?</h2><p className="section-description">Its time slot will become available again.</p>
        <div className="review-card"><h3>{places.find(place => place.id === cancelling.placeId).name}</h3><p className="location">{formatDate(cancelling.date)} · {cancelling.time}–{slotEnd(cancelling.time)}</p></div>
        <p className="form-error" role="alert">{cancelError}</p>
        <div className="dialog-actions"><button className="button button-light" disabled={busy} onClick={() => cancellationDialog.current.close()}>Keep reservation</button><button className="button button-danger" disabled={busy} onClick={async () => {
          if (busy) return;
          setBusy(true);
          const result = await onCancel(cancelling.id);
          setBusy(false);
          if (result.error) setCancelError(result.error);
          else cancellationDialog.current.close();
        }}>{busy ? 'Cancelling...' : 'Yes, cancel it'}</button></div>
      </div>}
    </dialog>
  </section>;
}
