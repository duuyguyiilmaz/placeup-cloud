import { InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser';

const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID;
const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID;
const apiScope = import.meta.env.VITE_ENTRA_API_SCOPE;
export const cloudConfigured = Boolean(tenantId && clientId && apiScope && import.meta.env.VITE_API_BASE_URL);
let clientPromise;

async function getClient() {
  if (!cloudConfigured) throw new Error('Microsoft sign-in is not configured in this environment.');
  clientPromise ??= (async () => {
    const client = new PublicClientApplication({
      auth: {
        clientId, authority: `https://login.microsoftonline.com/${tenantId}`,
        redirectUri: `${window.location.origin}/auth-redirect.html`,
        postLogoutRedirectUri: `${window.location.origin}/auth-redirect.html`,
      },
      cache: { cacheLocation: 'sessionStorage' },
    });
    await client.initialize();
    const result = await client.handleRedirectPromise();
    if (result?.account) client.setActiveAccount(result.account);
    if (!client.getActiveAccount()) {
      const account = client.getAllAccounts().find(item => item.tenantId === tenantId);
      if (account) client.setActiveAccount(account);
    }
    return client;
  })();
  return clientPromise;
}

export async function restoreMicrosoftSession() {
  if (!cloudConfigured) return false;
  return Boolean((await getClient()).getActiveAccount());
}

export async function microsoftSignIn() {
  const client = await getClient();
  try {
    const result = await client.loginPopup({ scopes: [apiScope], prompt: 'select_account' });
    client.setActiveAccount(result.account);
  } catch (error) {
    if (error.errorCode === 'user_cancelled') throw new Error('Sign-in was cancelled. You can try again.');
    if (error.errorCode === 'popup_window_error') throw new Error('Allow the Microsoft sign-in popup, then try again.');
    // Do not show raw MSAL responses, URLs or identity details in the UI or console.
    throw new Error('Microsoft sign-in could not finish. Use an account in this PlaceUp directory and try again.');
  }
}

export async function getAccessToken() {
  const client = await getClient();
  const account = client.getActiveAccount();
  if (!account) throw new Error('Sign in with Microsoft to continue.');
  try {
    return (await client.acquireTokenSilent({ account, scopes: [apiScope] })).accessToken;
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) throw new Error('Your Microsoft session needs attention. Sign out, then sign in again.');
    throw new Error('Could not refresh your Microsoft session. Please sign in again.');
  }
}

export async function microsoftSignOut() {
  const client = await getClient();
  // App clears its user state and changes the hash after this resolves. MSAL's
  // main-window navigation waits for an unload, which a hash change cannot cause.
  await client.logoutPopup({ account: client.getActiveAccount() });
}
