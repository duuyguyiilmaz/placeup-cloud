import { useEffect, useRef, useState } from 'react';
import Icon from './components/Icon.jsx';
import PlaceCard from './components/PlaceCard.jsx';
import PhotoPanel from './components/PhotoPanel.jsx';
import { places } from './data/places.js';
import AuthPage from './pages/AuthPage.jsx';
import ReservationPage from './pages/ReservationPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import { createDraft, validateReservation } from './lib/reservations.js';
import { api } from './lib/api.js';
import { cloudConfigured, microsoftSignIn, microsoftSignOut, restoreMicrosoftSession } from './lib/auth.js';
import AnalyticsConsent from './components/AnalyticsConsent.jsx';
import AnalyticsDiagnostics from './components/AnalyticsDiagnostics.jsx';
import { analyticsConfigured, track } from './lib/analytics.js';

const protectedPages = new Set(['reservations', 'photos', 'reserve']);
const pageTitles = { places: 'Places', login: 'Sign in', reserve: 'New reservation', reservations: 'My reservations', photos: 'My photos' };
function readPage() {
  const route = window.location.hash.slice(1);
  if (route === 'profile') return 'photos';
  return Object.hasOwn(pageTitles, route) ? route : 'places';
}

export default function App() {
  const [route, setRoute] = useState(readPage);
  const [user, setUser] = useState(null);
  const [draft, setDraft] = useState(() => createDraft(places[0].id));
  const [bookings, setBookings] = useState([]);
  const [bookingMessage, setBookingMessage] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [authBusy, setAuthBusy] = useState(cloudConfigured);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState('');
  const [operationError, setOperationError] = useState('');
  const main = useRef(null);
  const page = user && route === 'login' ? 'places' : !user && protectedPages.has(route) ? 'login' : route;
  const bookingPlace = places.find(place => place.id === draft.placeId);

  useEffect(() => {
    let active = true;
    if (!cloudConfigured) return;
    (async () => {
      try {
        if (await restoreMicrosoftSession()) {
          const [profile, reservations] = await Promise.all([api('/me'), api('/reservations')]);
          if (active) { setUser(profile.user); setBookings(reservations.bookings); }
        }
      } catch (error) { if (active) setAuthError(error.message); }
      finally { if (active) setAuthBusy(false); }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(readPage());
      main.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  useEffect(() => { document.title = `PlaceUp · ${pageTitles[page]}`; }, [page]);

  async function signIn() {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      await microsoftSignIn();
      const [profile, reservations] = await Promise.all([api('/me'), api('/reservations')]);
      setUser(profile.user);
      setBookings(reservations.bookings);
      setOperationError('');
      window.location.hash = protectedPages.has(route) ? route : 'places';
    } catch (error) { setAuthError(error.message); }
    finally { setAuthBusy(false); }
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setOperationError('');
    try { await microsoftSignOut(); }
    catch { setOperationError('Sign-out could not finish. Please try again.'); setSigningOut(false); return; }
    setUser(null);
    setBookings([]);
    setDraft(createDraft(places[0].id));
    setBookingMessage('');
    setAuthError('');
    setAnnouncement('You have signed out.');
    setSigningOut(false);
    window.location.hash = 'places';
  }

  function startBooking(place) {
    setDraft(createDraft(place.id));
    window.location.hash = 'reserve';
  }

  async function createBooking(review) {
    if (!user) return { error: 'Sign in before creating a reservation.' };
    const place = places.find(item => item.id === review.placeId);
    const error = validateReservation(review, place, bookings, new Date(), false);
    if (error) return { error };
    try {
      const { booking } = await api('/reservations', { method: 'POST', body: review });
      setBookings(previous => [...previous, booking]);
      track('reservation_created', { placeId: booking.placeId, participants: booking.participants });
      setBookingMessage(`Your reservation at ${place.name} is confirmed.`);
      setAnnouncement(`Reservation ${booking.id} confirmed.`);
      window.location.hash = 'reservations';
      return { booking };
    } catch (error) { return { error: error.message }; }
  }

  async function cancelBooking(id) {
    try {
      const { booking } = await api(`/reservations/${id}/cancel`, { method: 'POST' });
      setBookings(previous => previous.map(item => item.id === id ? booking : item));
      setBookingMessage('Reservation cancelled. Its time slot is available again.');
      setAnnouncement('Reservation cancelled.');
      return {};
    } catch (error) { return { error: error.message }; }
  }

  async function clearCancelledHistory(ids) {
    try {
      const { removedIds } = await api('/reservations/clear-cancelled', { method: 'POST', body: { ids } });
      const removed = new Set(removedIds);
      setBookings(previous => previous.filter(booking => booking.status !== 'cancelled' || !removed.has(booking.id)));
      setBookingMessage('Cancelled reservations removed from your history.');
      setAnnouncement('Cancelled reservation history cleared.');
      return {};
    } catch (error) { return { error: error.message }; }
  }

  return <>
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); main.current.focus(); }}>Skip to content</a>
    <header className="site-header"><div className="nav-container">
      <a className="logo" href="#places" aria-label="PlaceUp home"><Icon name="pin" />PlaceUp<span>.</span></a>
      <nav className="main-nav" aria-label="Main navigation">
        <a href="#places" aria-current={page === 'places' ? 'page' : undefined}>Places</a>
        <a href="#reservations" aria-current={page === 'reservations' ? 'page' : undefined}>My reservations</a>
        <a href="#photos" aria-current={page === 'photos' ? 'page' : undefined}>My photos</a>
      </nav>
      <div className="nav-right">{user ? <><span className="signed-in-name"><Icon name="user" />{user.name}</span><button className="button button-light button-small" onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out...' : 'Sign out'}</button></> : <a className="button button-small" href="#login">Sign in</a>}</div>
    </div></header>
    <AnalyticsDiagnostics />
    <main id="main-content" className={`content ${page === 'login' ? 'content-auth' : ''}`} ref={main} tabIndex="-1">
      {operationError && <p className="form-error" role="alert">{operationError}</p>}
      {authError && page !== 'login' && <p className="form-error" role="alert">{authError} <a href="#login">Sign in again</a></p>}
      {page === 'places' && <section aria-labelledby="places-heading">
        <div className="page-heading"><h1 id="places-heading">Places</h1><p className="intro">Choose a meeting space in Istanbul and reserve a one-hour slot.</p></div>
        <div className="cards">{places.map(place => <PlaceCard key={place.id} place={place} onReserve={startBooking} />)}</div>
        <p className="sample-note">Sample venues for a course project. No payment is collected and no real venue is booked.</p>
      </section>}
      {page === 'login' && <AuthPage onMicrosoftSignIn={signIn} configured={cloudConfigured} busy={authBusy} error={authError} />}
      {page === 'reserve' && <ReservationPage place={bookingPlace} draft={draft} setDraft={setDraft} bookings={bookings} onCreate={createBooking} />}
      {page === 'reservations' && <AccountPage key={user.id} bookings={bookings} places={places} onCancel={cancelBooking} onClearCancelled={clearCancelledHistory} onBookAgain={startBooking} announcement={bookingMessage} />}
      {page === 'photos' && <section aria-labelledby="photos-page-heading"><div className="page-heading"><h1 id="photos-page-heading">My photos</h1><p className="intro">Upload a place photo and view its generated preview.</p></div><PhotoPanel places={places} /></section>}
    </main>
    <AnalyticsConsent />
    <footer className="site-footer"><span>PlaceUp · Istanbul meeting spaces</span>{analyticsConfigured && <button className="text-button" onClick={() => window.dispatchEvent(new Event('placeup:privacy-preferences'))}>Privacy preferences</button>}</footer>
    <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
  </>;
}
