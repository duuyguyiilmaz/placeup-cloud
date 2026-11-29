import { createRemoteJWKSet, jwtVerify } from 'jose';
import { HttpError } from './errors.js';

export function createTokenVerifier({ tenantId, audience, clientId, jwks } = {}) {
  if (!tenantId || !audience || !clientId) throw new Error('Entra tenant, API audience and frontend client ID are required.');
  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;
  const keySet = jwks ?? createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
  return async function authenticate(header) {
    const match = /^Bearer ([^\s]+)$/i.exec(header ?? '');
    if (!match || match[1].length > 16000) throw new HttpError(401, 'Sign in with Microsoft to continue.');
    let payload;
    try {
      ({ payload } = await jwtVerify(match[1], keySet, {
        issuer, audience, algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat', 'nbf', 'oid', 'tid', 'scp', 'azp'], clockTolerance: 5,
      }));
    } catch {
      throw new HttpError(401, 'Your Microsoft session is invalid or expired. Please sign in again.');
    }
    if (payload.tid !== tenantId || payload.ver !== '2.0' || payload.azp !== clientId ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(payload.oid) || typeof payload.scp !== 'string' || !payload.scp.split(' ').includes('access_as_user')) {
      throw new HttpError(403, 'This token does not allow access to PlaceUp.');
    }
    return { id: `${payload.tid}:${payload.oid}`, name: typeof payload.name === 'string' ? payload.name.slice(0, 60) : 'PlaceUp member' };
  };
}
