import { useEffect, useRef, useState } from 'react';
import Icon from './components/Icon.jsx';
import PlaceCard from './components/PlaceCard.jsx';
import { activities, places } from './data/places.js';
import AuthPage from './pages/AuthPage.jsx';
import ReservationPage from './pages/ReservationPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import { createDraft, validateReservation } from './lib/reservations.js';

const protectedPages = new Set(['favorites', 'profile', 'reservations', 'reserve']);
const pageTitles = {
  home: 'Find your kind of place', places: 'Find a place', favorites: 'Your favorites',
  login: 'Welcome back', reserve: 'Reserve a meeting space',
  reservations: 'My reservations', profile: 'My profile',
};

function readPage() {
  const page = window.location.hash.slice(1);
  return Object.hasOwn(pageTitles, page) ? page : 'home';
}

export default function App() {
  const [route, setRoute] = useState(readPage);
  const [user, setUser] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [saved, setSaved] = useState([]);
  const [selected, setSelected] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const [pendingSave, setPendingSave] = useState(null);
  const [draft, setDraft] = useState(createDraft);
  const [bookings, setBookings] = useState([]);
  const [bookingMessage, setBookingMessage] = useState('');
  const dialog = useRef(null);
  const main = useRef(null);
  const page = !user && protectedPages.has(route) ? 'login' : route;
  const bookingPlace = places.find(place => place.id === draft.placeId);

  useEffect(() => {
    const onHashChange = () => {
      if (dialog.current?.open) dialog.current.close();
      const nextRoute = readPage();
      setRoute(nextRoute);
      if (nextRoute !== 'login' && !protectedPages.has(nextRoute)) setPendingSave(null);
      main.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.title = `PlaceUp · ${pageTitles[page]}`;
  }, [page]);

  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
  }, [selected]);

  function chooseCategory(value) {
    setCategory(value);
    setSearch('');
    setQuery('');
    window.location.hash = 'places';
  }

  function clearFilters() {
    setCategory('');
    setSearch('');
    setQuery('');
  }

  function toggleSave(id) {
    if (!user) {
      setPendingSave(id);
      if (dialog.current.open) dialog.current.close();
      window.location.hash = 'login';
      return;
    }
    const wasSaved = saved.includes(id);
    setSaved(previous => wasSaved ? previous.filter(value => value !== id) : [...previous, id]);
    setAnnouncement(`${places.find(place => place.id === id).name} ${wasSaved ? 'removed from' : 'added to'} favorites.`);
  }

  function signInToDemo() {
    setUser({ name: 'Demo User', mode: 'demo' });
    if (pendingSave !== null) {
      setSaved(previous => previous.includes(pendingSave) ? previous : [...previous, pendingSave]);
      setAnnouncement(`${places.find(place => place.id === pendingSave).name} added to favorites.`);
      setPendingSave(null);
      window.location.hash = 'favorites';
    } else {
      window.location.hash = protectedPages.has(route) ? route : 'profile';
    }
  }

  function signOut() {
    setUser(null);
    setSaved([]);
    setBookings([]);
    setPendingSave(null);
    setDraft(createDraft());
    setAnnouncement('Demo session ended.');
    setBookingMessage('');
    window.location.hash = 'home';
  }

  function startBooking(place) {
    if (!place.bookable) return;
    setPendingSave(null);
    setDraft(createDraft(place.id));
    if (dialog.current.open) dialog.current.close();
    window.location.hash = 'reserve';
  }

  function createBooking(review) {
    if (!user) return { error: 'Sign in to the demo before creating a reservation.' };
    const place = places.find(item => item.id === review.placeId);
    const error = validateReservation(review, place, bookings);
    if (error) return { error };
    const booking = { ...review, id: `PU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, status: 'confirmed' };
    setBookings(previous => [...previous, booking]);
    setBookingMessage(`Your demo reservation at ${place.name} is confirmed.`);
    setAnnouncement(`Demo reservation ${booking.id} confirmed.`);
    window.location.hash = 'reservations';
    return { booking };
  }

  function cancelBooking(id) {
    const booking = bookings.find(item => item.id === id && item.status === 'confirmed');
    if (!booking) return;
    setBookings(previous => previous.map(item => item.id === id ? { ...item, status: 'cancelled' } : item));
    setBookingMessage(`Demo reservation ${id} has been cancelled. Its time slot is available again.`);
    setAnnouncement(`Demo reservation ${id} cancelled.`);
  }

  const normalizedQuery = query.trim().toLocaleLowerCase('en');
  const results = places.filter(place =>
    (!category || place.activity === category) &&
    (!normalizedQuery || `${place.name} ${place.area} Istanbul`.toLocaleLowerCase('en').includes(normalizedQuery)),
  );
  const visiblePlaces = page === 'home' ? places.slice(0, 3) : page === 'favorites' ? places.filter(place => saved.includes(place.id)) : results;

  return (
    <>
      <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); main.current.focus(); }}>Skip to content</a>
      <header className="site-header">
        <div className="nav-container">
          <a className="logo" href="#home" aria-label="PlaceUp home">
            <svg viewBox="0 0 30 34" fill="none" aria-hidden="true"><path d="M15 32S2 21 2 13a13 13 0 0 1 26 0c0 8-13 19-13 19Z" fill="currentColor" /><path d="m9 16 6-8 6 8m-6-7v15" stroke="#f7f5ef" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            PlaceUp<span>.</span>
          </a>
          <nav className="main-nav" aria-label="Main navigation">
            <a href="#home" aria-current={page === 'home' ? 'page' : undefined}>Discover</a>
            <a href="#places" onClick={clearFilters} aria-current={page === 'places' && !category ? 'page' : undefined}>Find a place</a>
            <a href="#places" onClick={() => chooseCategory('Meetings')} aria-current={page === 'places' && category === 'Meetings' ? 'page' : undefined}>Meeting spaces</a>
          </nav>
          <div className="nav-right">
            <span className="city"><Icon name="pin" />Istanbul</span>
            <a className="favorites-link" href="#favorites" aria-label={`Favorites, ${saved.length} saved places`} aria-current={page === 'favorites' ? 'page' : undefined}><Icon name="heart" /><span className="favorite-count">{saved.length}</span></a>
            {user ? <a className="account-link" href="#profile" aria-label={`My account, ${user.name}`}><span className="avatar avatar-small"><Icon name="user" /></span><span className="account-label">My account<small>Demo session</small></span></a> : <a className="button button-small" href="#login" onClick={() => setPendingSave(null)}>Log in</a>}
          </div>
        </div>
      </header>

      <main id="main-content" className={`content ${page === 'login' ? 'content-auth' : ''}`} ref={main} tabIndex="-1">
        {['home', 'places', 'favorites'].includes(page) && <>
        {page === 'home' ? (
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-copy"><p className="eyebrow">A place for every plan</p><h1 id="hero-title">Good places.<br />For whatever<br /><em>you have in mind.</em></h1><p className="intro">A quiet corner to focus. A table to catch up.<br className="desktop-break" /> Discover places that fit the way you spend your day.</p></div>
            <div className="hero-photo"><img src={places[0].image} alt="A sunlit cafe with a green sofa, coffee and a laptop" width="612" height="360" fetchPriority="high" /><div className="floating-note"><span className="note-icon"><Icon name="book" /></span><div><strong>A little space to focus</strong><span>The Green Room · Moda</span></div><span className="note-rating">★ 4.8</span></div></div>
          </section>
        ) : (
          <section className="page-heading"><p className="eyebrow">Your kind of place</p><h1>{page === 'favorites' ? 'Keep the good places close.' : 'Make room for your plans.'}</h1><p className="intro">{page === 'favorites' ? 'A little collection of places you would love to return to.' : 'Find a quiet corner, a shared table, or a space for your next idea.'}</p></section>
        )}

        {page !== 'favorites' && <>
          <form className="search-bar" onSubmit={event => { event.preventDefault(); setQuery(search); window.location.hash = 'places'; }} role="search">
            <Icon name="search" />
            <div className="search-field"><label htmlFor="place-search">What are you looking for?</label><input id="place-search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Place name or neighborhood" type="search" /></div>
            <div className="activity-field"><label htmlFor="activity">Your activity</label><div className="select-wrap"><select id="activity" value={category} onChange={event => setCategory(event.target.value)}><option value="">Any activity</option>{activities.map(activity => <option key={activity.name}>{activity.name}</option>)}</select><Icon name="chevron" /></div></div>
            <button className="button" type="submit">Find my place</button>
          </form>
          <div className="activities" aria-label="Browse by activity">{activities.map(activity => <button key={activity.name} className={`activity ${category === activity.name ? 'selected' : ''}`} aria-pressed={category === activity.name} onClick={() => chooseCategory(activity.name)}><Icon name={activity.icon} /><span><strong>{activity.name}</strong><small>{activity.description}</small></span></button>)}</div>
        </>}

        <section aria-labelledby="places-heading">
          <div className="section-heading"><div><h2 id="places-heading">{page === 'home' ? 'Find your next favorite.' : page === 'favorites' ? 'Your saved places.' : category || 'All the possibilities.'}</h2><p className="section-description">{page === 'home' ? 'Thoughtful spots for all the things you do.' : `${visiblePlaces.length} ${visiblePlaces.length === 1 ? 'place' : 'places'}${page === 'favorites' ? ' in your collection' : ' to discover in Istanbul'}.`}</p></div>{page === 'home' ? <a href="#places" className="text-button" onClick={clearFilters}>Explore all places</a> : page === 'places' && (category || query) ? <button className="text-button" onClick={clearFilters}>Clear filters</button> : null}</div>
          {visiblePlaces.length ? <div className="cards">{visiblePlaces.map(place => <PlaceCard key={place.id} place={place} saved={saved.includes(place.id)} onSave={toggleSave} onOpen={setSelected} />)}</div> : <div className="empty-state"><Icon name={page === 'favorites' ? 'heart' : 'search'} /><h3>{page === 'favorites' ? 'Your next favorite is waiting.' : 'No places match just yet.'}</h3><p>{page === 'favorites' ? 'Tap the heart on a place to keep it here during your visit.' : 'Try another neighborhood or clear your filters.'}</p>{page === 'favorites' ? <a className="button" href="#places" onClick={clearFilters}>Discover places</a> : <button className="button" onClick={clearFilters}>Clear filters</button>}</div>}
        </section>
        </>}
        {page === 'login' && <AuthPage onDemoSignIn={signInToDemo} />}
        {page === 'reserve' && <ReservationPage place={bookingPlace} draft={draft} setDraft={setDraft} bookings={bookings} onCreate={createBooking} />}
        {['profile', 'reservations'].includes(page) && <AccountPage key={page} page={page} user={user} onUpdateUser={setUser} onSignOut={signOut} bookings={bookings} places={places} onCancel={cancelBooking} onBookAgain={startBooking} announcement={bookingMessage} />}
      </main>

      <footer className="site-footer"><span>PlaceUp · Find your kind of place.</span><span>{user ? 'Local demo · Plans reset on refresh or sign-out.' : 'Istanbul, one good place at a time.'}</span></footer>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      <dialog ref={dialog} className="place-dialog" aria-labelledby="dialog-title" onClose={() => setSelected(null)} onClick={event => { if (event.target === dialog.current) { const bounds = dialog.current.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current.close(); } }}>
        {selected && <><button className="dialog-close" autoFocus onClick={() => dialog.current.close()} aria-label="Close place details"><Icon name="close" /></button><img className="dialog-photo" src={selected.image} alt={selected.imageDescription} width="640" height="300" /><div className="dialog-body"><p className="eyebrow">{selected.activity}</p><h2 id="dialog-title">{selected.name}</h2><p className="location"><Icon name="pin" />{selected.area}, Istanbul</p><p className="detail-description">{selected.description}</p><div className="chips">{selected.tags.map(tag => <span key={tag}>{tag}</span>)}</div><dl className="detail-facts"><div><dt>Rating</dt><dd>★ {selected.rating} <span>({selected.reviews} reviews)</span></dd></div><div><dt>Group size</dt><dd>Up to {selected.capacity} people</dd></div><div><dt>Price guide</dt><dd>{selected.price}</dd></div></dl><div className="detail-actions">{selected.bookable && <button className="button" onClick={() => startBooking(selected)}>Reserve a meeting space</button>}<button className="button button-light" onClick={() => toggleSave(selected.id)}><Icon name={saved.includes(selected.id) ? 'check' : 'heart'} />{saved.includes(selected.id) ? 'Saved to favorites' : 'Save this place'}</button></div></div></>}
      </dialog>
    </>
  );
}
