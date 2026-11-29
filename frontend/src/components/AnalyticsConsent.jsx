import { useEffect, useState } from 'react';
import { analyticsChoice, analyticsConfigured, setAnalyticsChoice, startAnalytics } from '../lib/analytics.js';

export default function AnalyticsConsent() {
  const [open, setOpen] = useState(() => analyticsConfigured && !analyticsChoice());
  useEffect(() => {
    startAnalytics();
    const show = () => setOpen(true);
    window.addEventListener('placeup:privacy-preferences', show);
    return () => window.removeEventListener('placeup:privacy-preferences', show);
  }, []);
  if (!analyticsConfigured || !open) return null;
  function choose(choice) { setAnalyticsChoice(choice); setOpen(false); }
  return <aside className="analytics-banner surface" role="region" aria-labelledby="analytics-heading">
    <h2 id="analytics-heading">Usage statistics</h2>
    <p>Allow Google Analytics to measure successful bookings and photo uploads? Profile details and reservation notes are excluded. You can change this choice in Privacy preferences.</p>
    <div><button className="button button-light button-small" onClick={() => choose('denied')}>No thanks</button><button className="button button-small" onClick={() => choose('granted')}>Allow statistics</button></div>
  </aside>;
}
