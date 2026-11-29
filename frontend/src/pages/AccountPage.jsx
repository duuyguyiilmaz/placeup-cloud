import { useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import PhotoPanel from '../components/PhotoPanel.jsx';
import { api } from '../lib/api.js';
import { BOOKING_RATE, formatDate, slotEnd } from '../lib/reservations.js';

export default function AccountPage({ page, user, onUpdateUser, onSignOut, signingOut, bookings, places, onCancel, onClearCancelled, onBookAgain, announcement }) {
  const [name, setName] = useState(user.name);
  const [profileMessage, setProfileMessage] = useState('');
  const [filter, setFilter] = useState('all');
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [receiptBusy, setReceiptBusy] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [clearIds, setClearIds] = useState([]);
  const [clearError, setClearError] = useState('');
  const demo = user.mode === 'demo';
  const cancellationDialog = useRef(null);
  const historyDialog = useRef(null);
  const visibleBookings = bookings.filter(booking => filter === 'all' || booking.status === filter);
  const activeCount = bookings.filter(booking => booking.status === 'confirmed').length;
  const cancelledIds = bookings.filter(booking => booking.status === 'cancelled').slice(0, 100).map(booking => booking.id);
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();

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

  return (
    <section className="account-layout" aria-label="My account">
      <aside className="account-sidebar"><div className="account-person"><span className="avatar">{initials}</span><h2>{user.name}</h2><p>{demo ? 'Demo account' : 'Microsoft account'}</p></div><nav className="account-nav" aria-label="Account navigation"><a href="#profile" aria-current={page === 'profile' ? 'page' : undefined}><Icon name="user" />My profile</a><a href="#favorites"><Icon name="heart" />My favorites</a><a href="#reservations" aria-current={page === 'reservations' ? 'page' : undefined}><Icon name="calendar" />My reservations</a><button onClick={onSignOut} disabled={signingOut || busy} aria-busy={signingOut}><Icon name="logout" />{signingOut ? 'Signing out...' : demo ? 'Sign out of demo' : 'Sign out'}</button></nav></aside>
      <div className="account-main">
        {receiptError && <p className="form-error" role="alert">{receiptError}</p>}
        {page === 'reservations' && cancelledIds.length > 0 && <div className="history-actions"><button className="button button-light button-small" type="button" disabled={busy || Boolean(receiptBusy)} onClick={requestHistoryClear}>Clear cancelled history ({cancelledIds.length})</button></div>}
        {page === 'profile' ? <><p className="eyebrow">Your little corner</p><h1>Make yourself at home.</h1><p className="intro">A few details to make this space feel like yours.</p><form className="surface profile-form" onSubmit={async event => { event.preventDefault(); if (busy) return; const trimmed = name.trim(); if (!trimmed) { setProfileMessage('Enter a display name.'); return; } setBusy(true); const result = await onUpdateUser({ ...user, name: trimmed }); setBusy(false); setProfileMessage(result.error || 'Your profile has been saved.'); }}><label className="field" htmlFor="profile-name">Display name<input id="profile-name" value={name} onChange={event => setName(event.target.value)} maxLength="60" required autoComplete="nickname" /></label><div className="profile-identity"><Icon name="user" /><div><strong>{demo ? 'Local demo account' : 'Signed in with Microsoft'}</strong><p>{demo ? 'Changes last until you refresh this tab.' : 'Your profile, favorites and reservations are saved to your account.'}</p></div></div><p className="profile-message" role="status">{profileMessage}</p><button className="button" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save profile'}</button></form></> : <><p className="eyebrow">Good things ahead</p><h1>Good things on the calendar.</h1><p className="intro">Your upcoming plans, all in one place.</p>{announcement && <p className="soft-notice success-notice" role="status"><Icon name="check" />{announcement}</p>}<div className="booking-tabs" aria-label="Filter reservations">{[['all', `All (${bookings.length})`], ['confirmed', `Confirmed (${activeCount})`], ['cancelled', `Cancelled (${bookings.length - activeCount})`]].map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>{visibleBookings.length ? <div className="reservation-list">{visibleBookings.map(booking => {
          const place = places.find(item => item.id === booking.placeId);
          return <article key={booking.id} className="surface reservation-card"><img src={place.image} alt={place.imageDescription} width="260" height="200" /><div className="reservation-card-content"><div className="reservation-card-heading"><div><p className="eyebrow">Meeting space</p><h2>{place.name}</h2></div><span className={`reservation-status ${booking.status}`}>{booking.status === 'confirmed' ? 'Confirmed' : 'Cancelled'}</span></div><div className="reservation-meta"><span><Icon name="calendar" />{formatDate(booking.date)}</span><span><Icon name="clock" />{booking.time}–{slotEnd(booking.time)}</span><span><Icon name="meeting" />{booking.participants} people</span></div><p className="booking-reference">{place.area} · {booking.id}</p>{booking.notes && <p className="booking-note">{booking.notes}</p>}<div className="reservation-card-footer"><strong>{BOOKING_RATE} TL / 1 hour</strong>{!demo && <button className="text-button" type="button" disabled={Boolean(receiptBusy)} onClick={() => downloadReceipt(booking)}>{receiptBusy === booking.id ? 'Preparing...' : 'Download confirmation'}</button>}{booking.status === 'confirmed' ? <button className="button button-light button-small" onClick={() => requestCancellation(booking)}>Cancel reservation</button> : <button className="button button-light button-small" onClick={() => onBookAgain(place)}>Book again</button>}</div></div></article>;
        })}</div> : <div className="empty-state"><Icon name="calendar" /><h2>{filter === 'all' ? 'Your calendar has room for good things.' : 'No reservations here yet.'}</h2><p>{filter === 'all' ? 'Find a meeting space and make your first plan.' : 'Choose another filter to see your other plans.'}</p><a className="button" href="#places">Discover places</a></div>}<p className="soft-notice account-demo-note">{demo ? 'Local demo only. These reservations reset when you refresh.' : 'Your reservations are saved to your account. These sample places do not book a real venue.'}</p></>}
        {page === 'profile' && !demo && <PhotoPanel places={places} />}
      </div>
      <dialog ref={historyDialog} className="confirmation-dialog" aria-labelledby="history-clear-title" onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setClearIds([])}>
        <button className="dialog-close" aria-label="Keep history" disabled={busy} onClick={() => historyDialog.current.close()}><Icon name="close" /></button>
        <div className="confirmation-content">
          <p className="eyebrow">Reservation history</p><h2 id="history-clear-title">Clear cancelled history?</h2>
          <p className="section-description">Permanently remove {clearIds.length} cancelled {clearIds.length === 1 ? 'reservation' : 'reservations'} from your account? This cannot be undone. Confirmed reservations will stay.</p>
          <p className="form-error" role="alert">{clearError}</p>
          <div className="dialog-actions">
            <button className="button button-light" disabled={busy} onClick={() => historyDialog.current.close()}>Keep history</button>
            <button className="button button-danger" disabled={busy} onClick={async () => {
              if (busy) return;
              setBusy(true);
              const result = await onClearCancelled(clearIds);
              setBusy(false);
              if (result.error) setClearError(result.error);
              else historyDialog.current.close();
            }}>{busy ? 'Clearing...' : 'Yes, clear history'}</button>
          </div>
        </div>
      </dialog>
      <dialog ref={cancellationDialog} className="confirmation-dialog" aria-labelledby="cancellation-title" onClose={() => setCancelling(null)}>
        <button className="dialog-close" aria-label="Keep reservation" onClick={() => cancellationDialog.current.close()}><Icon name="close" /></button>
        {cancelling && <div className="confirmation-content"><p className="eyebrow">A little change of plans</p><h2 id="cancellation-title">A change of plans?</h2><p className="section-description">Cancel this reservation? Its time slot will become available again.</p><div className="review-card"><h3>{places.find(place => place.id === cancelling.placeId).name}</h3><p className="location">{formatDate(cancelling.date)} · {cancelling.time}–{slotEnd(cancelling.time)}</p><p className="booking-reference">{cancelling.participants} people · {cancelling.id}</p></div><p className="form-error" role="alert">{cancelError}</p><div className="dialog-actions"><button className="button button-light" disabled={busy} onClick={() => cancellationDialog.current.close()}>Keep reservation</button><button className="button button-danger" disabled={busy} onClick={async () => { if (busy) return; setBusy(true); const result = await onCancel(cancelling.id); setBusy(false); if (result.error) setCancelError(result.error); else cancellationDialog.current.close(); }}>{busy ? 'Cancelling...' : 'Yes, cancel it'}</button></div></div>}
      </dialog>
    </section>
  );
}
