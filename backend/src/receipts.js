import { createHmac } from 'node:crypto';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

export function createReceiptSigner({ secretId, client = new SecretsManagerClient({}), now = () => new Date() }) {
  if (!secretId) throw new Error('RECEIPT_SECRET_ARN is required.');
  let cached;
  let expiresAt = 0;
  async function key() {
    if (!cached || now().getTime() >= expiresAt) {
      expiresAt = now().getTime() + 300_000;
      cached = client.send(new GetSecretValueCommand({ SecretId: secretId, VersionStage: 'AWSCURRENT' })).then(result => {
        if (!result.SecretString || result.SecretString.length < 32 || !result.VersionId) throw new Error('Signing key is unavailable.');
        return { value: result.SecretString, version: result.VersionId };
      }).catch(error => { cached = undefined; expiresAt = 0; throw error; });
    }
    return cached;
  }
  return {
    async sign(booking) {
      const signingKey = await key();
      const document = {
        schema: 'placeup.reservation.v1', issuer: 'PlaceUp', issuedAt: now().toISOString(),
        reservation: Object.fromEntries(['id', 'placeId', 'date', 'time', 'participants', 'status', 'createdAt'].map(field => [field, booking[field]])),
        notice: 'Course-project confirmation for a sample place. This does not book a real venue or collect payment.',
      };
      return { document, algorithm: 'HMAC-SHA256', keyVersion: signingKey.version, signature: createHmac('sha256', signingKey.value).update(JSON.stringify(document)).digest('base64url') };
    },
  };
}
