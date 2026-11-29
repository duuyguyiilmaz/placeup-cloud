# Private photo upload and processing

## Verified on 2026-11-29

- Tests cover signed owner/key/type/size policy restrictions, owner isolation, real PNG-to-WebP conversion, duplicate events, immutable source versions, output-prefix exclusion and transient-error retries.
- The live smoke test uploaded a synthetic image through S3 POST. The actual event-triggered Lambda created a private 480x320 WebP. Unsigned access returned 403, another owner saw no records, and the real DynamoDB transaction rejected an eleventh daily upload authorization. Synthetic records and object versions were cleaned afterward.
- The account holder verified a photo upload, generated preview and persistence after refresh through **My profile → My place photos** on the live Azure site.
- Photo clearing was published by a [successful deployment](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46287914834). All 45 unit tests passed (25 API, seven worker, 13 frontend), with package builds and Terraform checks. The expanded live synthetic smoke test verified exact S3 version removal, a previously signed preview becoming unavailable, persistent list removal, owner isolation, the processing/deletion conflict, safe retries and unchanged daily quota. Replaying the still-valid signed upload triggered the deployed worker to delete the new source version without restoring the photo. All synthetic records and object versions were cleaned afterward. The account holder used **Clear photos → Yes, clear photos** on the live site and confirmed that photos remained absent after refresh. See [verification evidence](evidence/photo-clearing-2026-11-29.json).

## API and storage

`POST /photos` accepts `placeId`, `contentType` and `size`. Ownership comes from the verified Microsoft token. The server generates the ID/key, signs a two-minute S3 POST policy for that exact key/type and a 1-byte to 5-MiB size range, and atomically creates a pending record plus a quota increment. Each user gets ten authorizations per UTC day; unused authorizations count. The browser submits the signed form directly to S3.

`GET /photos` returns up to 30 unexpired records from the authenticated owner's partition. Ready entries include five-minute signed preview URLs. Object keys use a SHA-256 identity digest and generated IDs; original filenames, names and email addresses are excluded.

**Clear photos** in the profile opens an explicit confirmation for the displayed selection (up to 30). Authenticated `POST /photos/clear` accepts only generated photo IDs, derives ownership from the token, marks the owner's records deleted and removes all versions/delete markers of each exact original and thumbnail key from private S3. Processing records reject the deletion transaction so an in-flight thumbnail cannot be recreated after cleanup; wait for the preview and retry. Short-lived deletion markers remain in DynamoDB until their existing TTL to reject delayed/replayed upload events. They are excluded from lists. The worker deletes the immutable source version of any replay for a deleted photo. Partial storage failures can be retried with the same selection. Quota records and other users' photos are untouched; deletion does not replenish the ten daily upload authorizations.

The versioned bucket blocks public access, enforces TLS, uses bucket-owner-enforced ownership and AES256 encryption. CORS allows only the configured local and production origins. Current images expire after seven days, noncurrent versions after one day. DynamoDB TTL is asynchronous; the API filters expired photos itself. Profiles and reservations have no expiry attribute.

## Processing

Only `uploads/` events trigger the separate processor. It claims the pending photo record and reads the exact immutable S3 version from the event. Actual bytes must be JPEG/PNG/WebP, non-animated, no larger than 5 MiB and 20 megapixels. It strips metadata and writes a WebP bounded by 480x320 to `thumbnails/`. Completed duplicates and later overwrites cannot replace a finished preview; generated output cannot cause a processing loop.

Invalid files become failed records. Transient AWS errors are retried twice, with one-hour maximum event age and an encrypted seven-day SQS failure destination. Runtime roles separate API upload/preview signing from worker source-version reads and thumbnail writes. Do not log tokens, signed policies/URLs or original image bytes.

## Build and teardown

Follow [the Linux runtime build](../lambda/README.md) before reviewing/applying the AWS Terraform plan. Keep built packages unchanged between plan and apply. The versioned photo bucket intentionally uses `force_destroy=false`: after preserving submission evidence and reviewing teardown, empty its object versions/delete markers before destroying the application stack. Terraform state storage is separate and must remain available until application teardown completes.
