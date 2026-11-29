import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { track } from '../lib/analytics.js';
import Icon from './Icon.jsx';

const MAX_BYTES = 5 * 1024 * 1024;
const pending = photo => ['awaiting_upload', 'processing'].includes(photo.status) && Date.now() - Date.parse(photo.createdAt) < 180_000;

export default function PhotoPanel({ places }) {
  const [photos, setPhotos] = useState([]);
  const [file, setFile] = useState(null);
  const [placeId, setPlaceId] = useState(places[0].id);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [clearIds, setClearIds] = useState([]);
  const [clearError, setClearError] = useState('');
  const [clearing, setClearing] = useState(false);
  const input = useRef(null);
  const lifetime = useRef(null);
  const clearDialog = useRef(null);
  const working = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    api('/photos', { signal: controller.signal }).then(result => setPhotos(result.photos)).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function refresh() {
    const signal = lifetime.current?.signal;
    if (signal?.aborted || working.current) return;
    const requestedRevision = revision.current;
    try {
      const result = await api('/photos', { signal });
      if (!signal?.aborted && requestedRevision === revision.current) { setPhotos(result.photos); setError(''); }
    } catch (error) { if (!signal?.aborted && requestedRevision === revision.current) setError(error.message); }
  }

  useEffect(() => {
    if (busy || !photos.some(pending)) return;
    const timer = setTimeout(refresh, 2500);
    return () => clearTimeout(timer);
  }, [photos, busy]);

  function requestClear() {
    if (working.current || loading || !photos.length) return;
    setClearIds(photos.map(photo => photo.id));
    setClearError('');
    clearDialog.current.showModal();
  }

  async function clearPhotos() {
    if (working.current || !clearIds.length) return;
    working.current = true;
    revision.current++;
    setBusy(true);
    setClearing(true);
    setClearError('');
    setMessage('');
    const signal = lifetime.current.signal;
    try {
      const { removedIds } = await api('/photos/clear', { method: 'POST', body: { ids: clearIds }, signal });
      if (signal.aborted) return;
      const removed = new Set(removedIds);
      setPhotos(previous => previous.filter(photo => !removed.has(photo.id)));
      setError('');
      setMessage('Selected photos and previews have been removed.');
      clearDialog.current.close();
    } catch (error) { if (!signal.aborted) setClearError(error.message); }
    finally {
      working.current = false;
      if (!signal.aborted) { setBusy(false); setClearing(false); }
    }
  }

  async function upload(event) {
    event.preventDefault();
    if (working.current || loading) return;
    setError('');
    setMessage('');
    if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1 || file.size > MAX_BYTES) {
      setError('Choose a JPEG, PNG or WebP photo no larger than 5 MB.');
      return;
    }
    working.current = true;
    revision.current++;
    setBusy(true);
    const signal = lifetime.current.signal;
    try {
      const result = await api('/photos', { method: 'POST', body: { placeId, contentType: file.type, size: file.size }, signal });
      const body = new FormData();
      Object.entries(result.upload.fields).forEach(([key, value]) => body.append(key, value));
      body.append('file', file);
      const response = await fetch(result.upload.url, { method: 'POST', body, signal });
      if (!response.ok) throw new Error('The photo could not be uploaded. Please choose the file and try again.');
      track('photo_uploaded', { placeId, contentType: file.type });
      if (signal.aborted) return;
      setPhotos(previous => [result.photo, ...previous].slice(0, 30));
      setFile(null);
      input.current.value = '';
      setMessage('Photo uploaded. Your preview will appear when processing finishes.');
    } catch (error) { if (!signal.aborted) setError(error.message); }
    finally { working.current = false; if (!signal.aborted) setBusy(false); }
  }

  return <section className="surface photo-panel" aria-labelledby="photos-heading">
    <div className="photo-panel-heading"><div><p className="eyebrow">Your moments</p><h2 id="photos-heading">My place photos</h2></div><div className="photo-panel-actions"><button className="text-button" type="button" disabled={busy || loading} onClick={refresh}>Refresh photos</button>{photos.length > 0 && <button className="button button-light button-small" type="button" disabled={busy || loading} onClick={requestClear}>Clear photos ({photos.length})</button>}</div></div>
    <p className="section-description">Keep a little memory of your favorite place. Photos are private to your account and kept for 7 days.</p>
    <form className="photo-upload-form" onSubmit={upload}>
      <label className="field" htmlFor="photo-place">Place<select id="photo-place" value={placeId} onChange={event => setPlaceId(Number(event.target.value))} disabled={busy}>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
      <label className="field" htmlFor="photo-file">Photo<input ref={input} id="photo-file" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => setFile(event.target.files?.[0] ?? null)} required /><small>JPEG, PNG or WebP · up to 5 MB and 20 megapixels · 10 uploads per day</small></label>
      <button className="button" type="submit" disabled={busy || loading || !file}>{busy && !clearing ? 'Uploading...' : 'Upload photo'}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="profile-message" role="status">{message}</p>}
    {loading ? <p className="section-description" role="status">Loading your photos...</p> : photos.length ? <div className="photo-grid">{photos.map(photo => {
      const place = places.find(item => item.id === photo.placeId);
      const waiting = pending(photo);
      return <article className="photo-card" key={photo.id}>
        {photo.status === 'ready' ? <img src={photo.thumbnailUrl} alt={`Your photo of ${place?.name || 'a place'}`} loading="lazy" width={photo.width} height={photo.height} referrerPolicy="no-referrer" /> : <div className="photo-placeholder" role="status">{photo.status === 'failed' ? 'Unable to process' : waiting ? 'Preparing your preview...' : 'Upload expired'}</div>}
        <div><strong>{place?.name || 'Your place'}</strong><p>{photo.status === 'ready' ? 'Preview ready' : photo.status === 'failed' ? photo.failureMessage : waiting ? 'Your preview will appear automatically.' : 'Choose your file again to start a new upload.'}</p></div>
      </article>;
    })}</div> : <p className="section-description">Your first photo is waiting to happen.</p>}
    <dialog ref={clearDialog} className="confirmation-dialog" aria-labelledby="photo-clear-title" onCancel={event => { if (clearing) event.preventDefault(); }} onClose={() => setClearIds([])}>
      <button className="dialog-close" aria-label="Keep photos" disabled={clearing} onClick={() => clearDialog.current.close()}><Icon name="close" /></button>
      <div className="confirmation-content"><p className="eyebrow">Your photos</p><h2 id="photo-clear-title">Clear your photos?</h2>
        <p className="section-description">Permanently delete {clearIds.length} selected {clearIds.length === 1 ? 'photo' : 'photos'} and their previews from your account? This cannot be undone. Clearing photos does not reset the daily upload limit.</p>
        <p className="form-error" role="alert">{clearError}</p>
        <div className="dialog-actions"><button className="button button-light" disabled={clearing} onClick={() => clearDialog.current.close()}>Keep photos</button><button className="button button-danger" disabled={clearing} onClick={clearPhotos}>{clearing ? 'Clearing...' : 'Yes, clear photos'}</button></div>
      </div>
    </dialog>
  </section>;
}
