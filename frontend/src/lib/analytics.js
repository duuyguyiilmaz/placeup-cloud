const measurementId = import.meta.env?.VITE_GA_MEASUREMENT_ID || '';
export const analyticsConfigured = /^G-[A-Z0-9]{6,20}$/.test(measurementId);
const storageKey = 'placeup.analytics-choice';
let currentChoice;
let started = false;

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
  document.head.appendChild(script);
}

export function setAnalyticsChoice(choice) {
  currentChoice = choice;
  try { localStorage.setItem(storageKey, choice); } catch { /* Respect this choice in memory if storage is unavailable. */ }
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
  try {
    const parameters = eventParameters(name, values);
    if (!parameters || !analyticsConfigured || analyticsChoice() !== 'granted') return false;
    startAnalytics();
    window.gtag('event', name, { ...parameters, send_to: measurementId });
    return true;
  } catch { return false; } // Analytics must never interrupt a successful booking or upload.
}
