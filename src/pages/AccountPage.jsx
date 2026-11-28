import { useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { BOOKING_RATE, formatDate, slotEnd } from '../lib/reservations.js';

export default function AccountPage({ page, user, onUpdateUser, onSignOut, bookings, places, onCancel, onBookAgain, announcement }) {
  const [name, setName] = useState(user.name);
  const [profileMessage, setProfileMessage] = useState('');
  const [filter, setFilter] = useState('all');
  const [cancelling, setCancelling] = useState(null);
  const cancellationDialog = useRef(null);
  const visibleBookings = bookings.filter(booking => filter === 'all' || booking.status === filter);
  const activeCount = bookings.filter(booking => booking.status === 'confirmed').length;
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();

  function requestCancellation(booking) {
    setCancelling(booking);
    cancellationDialog.current.showModal();
  }

  return (
    <section className="account-layout" aria-label="My account">
      <aside className="account-sidebar"><div className="account-person"><span className="avatar">{initials}</span><h2>{user.name}</h2><p>Demo account</p></div><nav className="account-nav" aria-label="Account navigation"><a href="#profile" aria-current={page === 'profile' ? 'page' : undefined}><Icon name="user" />My profile</a><a href="#favorites"><Icon name="heart" />My favorites</a><a href="#reservations" aria-current={page === 'reservations' ? 'page' : undefined}><Icon name="calendar" />My reservations</a><button onClick={onSignOut}><Icon name="logout" />Sign out of demo</button></nav></aside>
      <div className="account-main">
        {page === 'profile' ? <><p className="eyebrow">Your little corner</p><h1>Make yourself at home.</h1><p className="intro">A few details to make this space feel like yours.</p><form className="surface profile-form" onSubmit={event => { event.preventDefault(); const trimmed = name.trim(); if (!trimmed) { setProfileMessage('Enter a display name.'); return; } onUpdateUser({ ...user, name: trimmed }); setProfileMessage('Your demo profile has been updated.'); }}><label className="field" htmlFor="profile-name">Display name<input id="profile-name" value={name} onChange={event => setName(event.target.value)} maxLength="60" required autoComplete="nickname" /></label><div className="profile-identity"><Icon name="user" /><div><strong>Local demo account</strong><p>Microsoft sign-in is not connected. Changes last until you refresh this tab.</p></div></div><p className="profile-message" role="status">{profileMessage}</p><button className="button" type="submit">Save profile</button></form></> : <><p className="eyebrow">Good things ahead</p><h1>Good things on the calendar.</h1><p className="intro">Your upcoming plans, all in one place.</p>{announcement && <p className="soft-notice success-notice" role="status"><Icon name="check" />{announcement}</p>}<div className="booking-tabs" aria-label="Filter reservations">{[['all', `All (${bookings.length})`], ['confirmed', `Confirmed (${activeCount})`], ['cancelled', `Cancelled (${bookings.length - activeCount})`]].map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>{visibleBookings.length ? <div className="reservation-list">{visibleBookings.map(booking => {
          const place = places.find(item => item.id === booking.placeId);
          return <article key={booking.id} className="surface reservation-card"><img src={place.image} alt={place.imageDescription} width="260" height="200" /><div className="reservation-card-content"><div className="reservation-card-heading"><div><p className="eyebrow">Meeting space</p><h2>{place.name}</h2></div><span className={`reservation-status ${booking.status}`}>{booking.status === 'confirmed' ? 'Confirmed' : 'Cancelled'}</span></div><div className="reservation-meta"><span><Icon name="calendar" />{formatDate(booking.date)}</span><span><Icon name="clock" />{booking.time}–{slotEnd(booking.time)}</span><span><Icon name="meeting" />{booking.participants} people</span></div><p className="booking-reference">{place.area} · {booking.id}</p>{booking.notes && <p className="booking-note">{booking.notes}</p>}<div className="reservation-card-footer"><strong>{BOOKING_RATE} TL / 1 hour</strong>{booking.status === 'confirmed' ? <button className="button button-light button-small" onClick={() => requestCancellation(booking)}>Cancel reservation</button> : <button className="button button-light button-small" onClick={() => onBookAgain(place)}>Book again</button>}</div></div></article>;
        })}</div> : <div className="empty-state"><Icon name="calendar" /><h2>{filter === 'all' ? 'Your calendar has room for good things.' : 'No reservations here yet.'}</h2><p>{filter === 'all' ? 'Find a meeting space and make your first plan.' : 'Choose another filter to see your other plans.'}</p><a className="button" href="#places">Discover places</a></div>}<p className="soft-notice account-demo-note">Local demo only. These reservations do not book a real venue and reset when you refresh.</p></>}
      </div>
      <dialog ref={cancellationDialog} className="confirmation-dialog" aria-labelledby="cancellation-title" onClose={() => setCancelling(null)}>
        <button className="dialog-close" aria-label="Keep reservation" onClick={() => cancellationDialog.current.close()}><Icon name="close" /></button>
        {cancelling && <div className="confirmation-content"><p className="eyebrow">A little change of plans</p><h2 id="cancellation-title">A change of plans?</h2><p className="section-description">Cancel this demo reservation? Its time slot will become available again.</p><div className="review-card"><h3>{places.find(place => place.id === cancelling.placeId).name}</h3><p className="location">{formatDate(cancelling.date)} · {cancelling.time}–{slotEnd(cancelling.time)}</p><p className="booking-reference">{cancelling.participants} people · {cancelling.id}</p></div><div className="dialog-actions"><button className="button button-light" onClick={() => cancellationDialog.current.close()}>Keep reservation</button><button className="button button-danger" onClick={() => { onCancel(cancelling.id); cancellationDialog.current.close(); }}>Yes, cancel it</button></div></div>}
      </dialog>
    </section>
  );
}
