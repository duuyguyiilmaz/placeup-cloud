import { useEffect, useState } from 'react';
import { analyticsDiagnostics, analyticsDiagnosticsEnabled } from '../lib/analytics.js';

export default function AnalyticsDiagnostics() {
  const [status, setStatus] = useState(analyticsDiagnostics);
  useEffect(() => {
    if (!analyticsDiagnosticsEnabled) return;
    const update = () => setStatus(analyticsDiagnostics());
    window.addEventListener('placeup:analytics-status', update);
    update();
    return () => window.removeEventListener('placeup:analytics-status', update);
  }, []);
  if (!analyticsDiagnosticsEnabled) return null;
  return <aside className="analytics-diagnostics surface" aria-labelledby="analytics-check-heading">
    <h2 id="analytics-check-heading">Analytics connection check</h2>
    <dl><div><dt>Measurement ID</dt><dd>{status.measurementId || 'missing'}</dd></div><div><dt>Statistics permission</dt><dd>{status.choice}</dd></div><div><dt>Google tag</dt><dd>{status.scriptStatus}</dd></div></dl>
    {status.choice !== 'granted' && <button className="button button-small" onClick={() => window.dispatchEvent(new Event('placeup:privacy-preferences'))}>Review statistics permission</button>}
    <p>Events below reflect this tab only. A tag callback does not confirm receipt in Google Analytics.</p>
    {status.events.length ? <ul>{status.events.map((event, index) => <li key={index}><strong>{event.name}</strong>: {event.status}</li>)}</ul> : <p>No new reservation or photo upload attempted in this tab yet.</p>}
  </aside>;
}
