# S3-triggered photo processor

Implemented and deployed on 2026-11-29. A synthetic S3 POST triggered the separate Lambda, generated a private 480x320 WebP and updated DynamoDB. The account holder also verified upload, preview and persistence after refresh on the published frontend.

The function handles immutable source versions under `uploads/`. It validates actual bytes, rotates the image, strips metadata and writes WebP previews under `thumbnails/`, outside the trigger prefix. Duplicate completed events are ignored. Invalid images become failed records; transient AWS failures are retried, with exhausted failures sent to an encrypted SQS queue. See [photo implementation and verified checks](../docs/architecture.md#private-photos).

## Build

From the repository root (use `npm` on Linux):

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix lambda ci
npm.cmd --prefix lambda test
npm.cmd --prefix lambda run build
npm.cmd --prefix lambda/dist ci --omit=dev --include=optional --os=linux --cpu=x64 --libc=glibc --ignore-scripts
```

The final command installs the locked Linux x64/glibc sharp runtime even when building on Windows. Terraform archives `lambda/dist/`; do not rebuild between plan and apply. `runtime-package-lock.json` pins the separate production runtime. Never deploy the development Windows sharp binary.

The opt-in `scripts/smoke-photos.mjs` uses temporary AWS credentials, `AWS_REGION`, `SMOKE_TABLE_NAME`, `SMOKE_PHOTO_BUCKET`, and optional `SMOKE_FRONTEND_ORIGIN`. It uploads a synthetic image, waits for the actual S3-triggered worker, checks ownership/privacy/quota, and cleans only its generated test records and exact object versions.
