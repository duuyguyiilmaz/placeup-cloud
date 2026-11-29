import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { createReceiptSigner } from '../src/receipts.js';

const secretId = process.env.SMOKE_SECRET_ARN;
assert.ok(secretId, 'Set SMOKE_SECRET_ARN.');
const client = new SecretsManagerClient({});
const signer = createReceiptSigner({ secretId, client });
const booking = { id: `PU-${randomUUID()}`, placeId: 3, date: '2027-01-05', time: '10:00', participants: 2, status: 'confirmed', createdAt: new Date().toISOString(), notes: 'Synthetic private notes' };
const receipt = await signer.sign(booking);
const stored = await client.send(new GetSecretValueCommand({ SecretId: secretId, VersionStage: 'AWSCURRENT' }));
const sign = document => createHmac('sha256', stored.SecretString).update(JSON.stringify(document)).digest('base64url');
assert.equal(receipt.signature, sign(receipt.document));
assert.equal(receipt.keyVersion, stored.VersionId);
assert.notEqual(receipt.signature, sign({ ...receipt.document, reservation: { ...receipt.document.reservation, participants: 8 } }));
assert.equal(Object.hasOwn(receipt.document.reservation, 'notes'), false);
assert.equal(Object.hasOwn(receipt, 'SecretString'), false);
console.log('OK: real vault key signs a synthetic confirmation; tampering changes the signature; notes and the key are excluded.');
