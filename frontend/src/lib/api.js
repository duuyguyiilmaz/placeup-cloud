import { getAccessToken } from './auth.js';

export async function api(path, { method = 'GET', body, signal } = {}) {
  const token = await getAccessToken();
  let response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_BASE_URL.replace(/\/$/, '')}${path}`, {
      method, signal,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('PlaceUp could not reach the server. Check your connection and try again.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || (response.status === 401 ? 'Your Microsoft session expired. Please sign in again.' : 'PlaceUp could not complete this request.'));
  return result;
}
