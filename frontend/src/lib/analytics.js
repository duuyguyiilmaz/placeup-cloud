const measurementId = import.meta.env?.VITE_GA_MEASUREMENT_ID || '';
export const analyticsConfigured = /^G-[A-Z0-9]{6,20}$/.test(measurementId);
const storageKey = 'placeup.analytics-choice';
let currentChoice;
let started = false;
let scriptStatus = 'not loaded';
const recentEvents = [];
export const analyticsDiagnosticsEnabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('analytics-check') === '1';

function notifyDiagnostics() {
  if (analyticsDiagnosticsEnabled) window.dispatchEvent(new Event('placeup:analytics-status'));
}

export function analyticsDiagnostics() {
  return { measurementId, configured: analyticsConfigured, choice: analyticsChoice() || 'not chosen', scriptStatus, events: recentEvents.map(event => ({ ...event })) };
}

export function analyticsChoice() {
  if (currentChoice) return currentChoice;
  try { return localStorage.getItem(storageKey); } catch { return null; }
}

export function eventParameters(name, values = {}) {
  if (!Number.isInteger(values.placeId) || values.placeId < 1 || values.placeId > 6) return null;
  if (name === 'reservation_created' && Number.isInteger(values.participants) && values.participants > 0 && values.participants <= 20) {
    return { place_id: values.placeId, party_size: values.participants };
  }
  if (name === 'photo_uploaded' && ['image/jpeg', 'image/png', 'image/webp'].includes(values.contentType)) return { place_id: values.placeId, file_type: values.contentType };
  return null;
}

export function startAnalytics() {
  if (!analyticsConfigured || analyticsChoice() !== 'granted' || started) return;
  started = true;
  window.dataLayer ??= [];
  window.gtag ??= function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  window.gtag('consent', 'update', { analytics_storage: 'granted' });
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
    cookie_domain: window.location.hostname, cookie_expires: 604800,
    ...(import.meta.env?.VITE_GA_DEBUG === 'true' ? { debug_mode: true } : {}),
  });
  const script = document.createElement('script');
  script.id = 'placeup-analytics';
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  scriptStatus = 'loading';
  script.onload = () => { scriptStatus = 'loaded'; notifyDiagnostics(); };
  script.onerror = () => { scriptStatus = 'failed to load (network or browser blocking)'; notifyDiagnostics(); };
  document.head.appendChild(script);
  notifyDiagnostics();
}

export function setAnalyticsChoice(choice) {
  currentChoice = choice;
  try { localStorage.setItem(storageKey, choice); } catch { /* Respect this choice in memory if storage is unavailable. */ }
  notifyDiagnostics();
  if (choice === 'granted') startAnalytics();
  else if (started) {
    window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (/^_ga(?:_[A-Z0-9]+)?$/i.test(name)) {
        document.cookie = `${name}=; Max-Age=0; Path=/`;
        document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${window.location.hostname}`;
      }
    }
    window.location.reload(); // Restart without the Google script after withdrawing consent.
  }
}

export function track(name, values) {
  let diagnostic;
  if (analyticsDiagnosticsEnabled && ['reservation_created', 'photo_uploaded'].includes(name)) {
    diagnostic = { name, status: 'checking' };
    recentEvents.unshift(diagnostic);
    recentEvents.splice(10);
  }
  const status = value => { if (diagnostic) { diagnostic.status = value; notifyDiagnostics(); } };
  try {
    const parameters = eventParameters(name, values);
    if (!parameters) { status('not queued: invalid event parameters'); return false; }
    if (!analyticsConfigured) { status('not queued: measurement ID missing'); return false; }
    if (analyticsChoice() !== 'granted') { status('not queued: statistics permission not granted'); return false; }
    startAnalytics();
    status('queued for Google tag');
    window.gtag('event', name, {
      ...parameters, send_to: measurementId,
      ...(diagnostic ? { event_callback: () => status('Google tag callback received'), event_timeout: 5000 } : {}),
    });
    return true;
  } catch { status('not queued: analytics error'); return false; } // Analytics must never interrupt a successful booking or upload.
}
