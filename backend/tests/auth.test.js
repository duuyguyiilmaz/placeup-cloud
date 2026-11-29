import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createTokenVerifier } from '../src/auth.js';

const tenantId = '11111111-1111-1111-1111-111111111111';
const audience = '22222222-2222-2222-2222-222222222222';
const clientId = '33333333-3333-3333-3333-333333333333';
let keys, authenticate;
before(async () => {
  keys = await generateKeyPair('RS256');
  const jwk = await exportJWK(keys.publicKey);
  jwk.kid = 'test-key';
  authenticate = createTokenVerifier({ tenantId, audience, clientId, jwks: createLocalJWKSet({ keys: [jwk] }) });
});

async function token(changes = {}, key = keys.privateKey) {
  const timestamp = Math.floor(Date.now() / 1000);
  return new SignJWT({ iss: `https://login.microsoftonline.com/${tenantId}/v2.0`, aud: audience, tid: tenantId, oid: '44444444-4444-4444-4444-444444444444', azp: clientId, ver: '2.0', scp: 'access_as_user', name: 'Test member', iat: timestamp, nbf: timestamp, exp: timestamp + 300, ...changes })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' }).sign(key);
}

test('accepts an API access token and derives ownership from tenant + object ID', async () => {
  const identity = await authenticate(`Bearer ${await token()}`);
  assert.equal(identity.id, `${tenantId}:44444444-4444-4444-4444-444444444444`);
});

test('rejects missing, malformed, expired and not-yet-valid tokens', async () => {
  for (const header of [undefined, 'Bearer forged', `Bearer ${await token({ exp: 1 })}`, `Bearer ${await token({ nbf: Math.floor(Date.now() / 1000) + 600 })}`]) {
    await assert.rejects(() => authenticate(header), error => error.status === 401);
  }
});

test('rejects a forged signature, wrong issuer and wrong audience including frontend ID tokens', async () => {
  const foreignKey = await generateKeyPair('RS256');
  for (const value of [await token({}, foreignKey.privateKey), await token({ iss: 'https://attacker.example' }), await token({ aud: clientId })]) {
    await assert.rejects(() => authenticate(`Bearer ${value}`), error => error.status === 401);
  }
});

test('requires the allowed tenant, frontend client and delegated scope', async () => {
  for (const changes of [{ tid: 'other-tenant' }, { azp: 'other-client' }, { scp: 'unrelated_scope' }, { ver: '1.0' }]) {
    await assert.rejects(async () => authenticate(`Bearer ${await token(changes)}`), error => error.status === 403);
  }
});
