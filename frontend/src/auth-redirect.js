import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';

broadcastResponseToMainFrame().catch(() => {
  window.history.replaceState(null, '', '/auth-redirect.html');
  document.getElementById('auth-error').textContent = 'Return to the PlaceUp tab and try signing in again.';
});
