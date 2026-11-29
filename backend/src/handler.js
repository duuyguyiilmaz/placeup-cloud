import { createApp } from './app.js';
import { createTokenVerifier } from './auth.js';
import { createStore } from './store.js';
import { createPhotoStore } from './photo-store.js';
import { createPhotoService } from './photos.js';
import { createReceiptSigner } from './receipts.js';

export const handler = createApp({
  authenticate: createTokenVerifier({ tenantId: process.env.ENTRA_TENANT_ID, audience: process.env.ENTRA_API_CLIENT_ID, clientId: process.env.ENTRA_FRONTEND_CLIENT_ID }),
  store: createStore(process.env.TABLE_NAME),
  photos: createPhotoService({ bucket: process.env.PHOTO_BUCKET, store: createPhotoStore(process.env.TABLE_NAME) }),
  receipts: createReceiptSigner({ secretId: process.env.RECEIPT_SECRET_ARN }),
});
