# PlaceUp architecture

The live [PlaceUp frontend](https://yellow-forest-0a632340f.6.azurestaticapps.net) runs on Azure Static Web Apps. Its React interface calls an AWS API Gateway HTTP API backed by Lambda. DynamoDB stores account data, reservations and photo metadata. Private S3 uploads trigger a separate thumbnail Lambda. Microsoft Entra ID authenticates users; Secrets Manager holds the reservation-confirmation signing key; GA4 receives opted-in custom events.

The interface has **Places**, **My reservations** and **My photos**, with two sample venues. No real venue is contacted and no payment is collected. See [setup](setup.md), [costs](costs.md) and the [demo checklist](demo-checklist.md).

## Authentication and reservations

MSAL Browser uses authorization code + PKCE with a tenant-specific authority. The frontend requests `api://<api-client-id>/access_as_user` and sends an access token to AWS. API Gateway and Lambda validate the token; the backend also checks its scope and authorized frontend. Ownership comes from the verified tenant/user identity, so a request cannot select another owner by email or a submitted ID.

This is a single-tenant application: demo users must be members or invited guests of the project's Microsoft directory. An arbitrary Microsoft account does not automatically have access. Exact production/local callbacks use `/auth-redirect.html`; the bridge has no analytics and is served with `Cache-Control: no-store`. Session storage retains the Microsoft session across tab reloads. Sign-out clears the visible session, while DynamoDB records persist.

Reservations use Istanbul dates and one-hour slots from 09:00 through 17:00, for up to eight people. A DynamoDB transaction creates the owner's reservation and its room/date/time lock atomically. Competing requests cannot book the same slot. Cancellation persists and releases the matching lock. Availability responses expose busy time labels only.

**Clear cancelled history** confirms an exact selection of up to 100 records. The authenticated transaction deletes only the owner's cancelled or already-missing records, protecting confirmed reservations and slot locks. Retries are safe. **Download confirmation** returns an owned reservation's signed JSON document.

## Private photos

1. `POST /photos` derives ownership from the token, creates pending metadata and increments the daily quota. It returns a signed S3 POST policy valid for two minutes, restricted to the generated key, declared type and a maximum of 5 MiB. Users receive ten authorizations per UTC day; unused authorizations count.
2. The browser uploads directly to the private bucket's `uploads/` prefix. Keys contain a SHA-256 ownership digest and generated IDs, without original filenames or email addresses.
3. An S3 object-created event invokes `placeup-photo-processor`. It reads the exact immutable object version, verifies JPEG/PNG/WebP bytes, rejects animated/oversized images and images above 20 megapixels, strips metadata and writes a WebP bounded by 480×320 to `thumbnails/`. Output cannot retrigger the upload-prefix handler.
4. The worker updates DynamoDB. `GET /photos` lists up to 30 unexpired owned records; ready previews use five-minute signed GET URLs. Completed duplicates do not replace a finished preview. Invalid images become failed records; transient AWS failures are retried twice, with a one-hour maximum event age and an encrypted seven-day SQS failure destination.

The versioned bucket blocks public access, enforces TLS, AES256 encryption and bucket-owner-enforced ownership. CORS allows only configured frontend origins. Current images expire after seven days and noncurrent versions after one day. DynamoDB TTL deletion is asynchronous, so the API filters expired photos itself. Profiles and reservations do not expire.

**Clear photos** confirms the displayed selection, up to 30 IDs. The API marks owned records deleted and removes all versions/delete markers of the exact original and thumbnail keys. In-progress processing blocks clearing until the preview finishes. Deleted metadata remains until its existing TTL to reject late/replayed uploads; lists exclude it. The worker removes a replayed upload's exact source version. Storage failures can be retried, other users' files are untouched, and clearing does not reset the daily quota.

## Runtime secret

`GET /reservations/{id}/receipt` reads the owner's reservation and signs a course-project JSON confirmation with HMAC-SHA256. Clients cannot submit arbitrary documents for signing. Notes, profile fields and the key value are excluded. The result contains the document, signature and opaque key version. Verification requires access to the symmetric key.

The API role can read only `placeup/reservation-signing`. Lambda settings contain its ARN, never its value; runtime caching lasts at most five minutes. Terraform generates the 64-character key with an ephemeral resource and sends it through `secret_string_wo`, keeping the value out of plans, state and outputs. Increase `receipt_key_revision` to rotate it. Secrets Manager uses managed encryption and a seven-day recovery window.

Vault-backed checks verified the HMAC and tampering detection; in-memory state inspection confirmed the absence of stored key values. No key was printed or saved. The account holder verified the confirmation download on the live site.

## Analytics

GA4 uses the public measurement ID `G-YTZDEYDG1Y`. **Allow statistics** loads the tag; **No thanks** leaves it unloaded. **Privacy preferences** reopens the choice; withdrawal removes the app's GA cookies and reloads without the tag. Microsoft callback pages exclude analytics.

| Custom event | Successful operation | Explicit parameters |
| --- | --- | --- |
| `reservation_created` | Authenticated reservation POST | `place_id`, `party_size` |
| `photo_uploaded` | Signed S3 upload | `place_id`, `file_type` |

Custom parameters exclude names, email, notes, booking references, dates, original filenames and signed URLs. Google signals/ad personalization and the automatic initial page view are disabled in code. GA4 stream-level Enhanced Measurement is configured separately. Analytics errors do not interrupt bookings or uploads.

Both custom events were verified by the account holder in GA4 Realtime on 2026-11-29. uBlock Origin Lite initially blocked delivery; site-specific **No filtering** resolved the demo issue. If events are missing, check consent, browser filtering and the selected GA4 property. The temporary diagnostics panel was removed after verification.

## CI/CD

- `ci.yml` handles PRs, pushes to `main` and manual dispatch. It runs the 49 tests once, builds/checks application packages and the Linux sharp runtime, and validates all five Terraform stacks without cloud credentials.
- After both check jobs succeed, `deploy.yml` handles trusted same-repository PR plans or `main` deployment through Azure/AWS OIDC. Other PRs receive the ordinary checks without cloud access. Apply and publication run only on `main`, outside PRs.
- A one-day artifact transfers the same run's verified Lambda bundles in a tar archive preserving Linux permissions/symlinks. Tests and Lambda builds are not repeated. The frontend is checked without configuration in CI, then built with Terraform-derived public configuration for deployment. Raw Terraform plans are not uploaded; plan summaries appear in the job summary.
- `scripts/cloud.mjs` provides OIDC validation, configuration, publication and public hosting checks. Its deployment token is masked and held only in the publishing process environment. No stored AWS access key or Azure application password is required.

`infra/ci/` creates the federated identities and scoped permissions using the original administrator account. GitHub trust binds immutable repository/actor IDs and exact PR/main contexts. The deployment role can manage the application resources and state, not its own identity/bootstrap. Azure permissions include owned application registrations and scoped application/state roles; runtime roles restrict API and worker access to their required resources. See [CI setup](setup.md#ci-setup).

## Verification

The [latest PR](https://github.com/duuyguyiilmaz/placeup-cloud/pull/3) passed [49 tests, five Terraform validations and both OIDC plans](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46308320779); both plans reported no changes. Its [main deployment](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46395909438) passed cloud plan/apply, publication and public hosting/API/CORS checks on 2026-11-30.

Account-holder checks on 2026-11-29 verified sign-in/sign-out, reservation persistence/cancellation, live Azure sign-in with existing records, photo upload/preview persistence, history/photo clearing after refresh, confirmation download and both GA4 events. Automated isolated live checks additionally covered booking conflicts, ownership, private upload/thumbnail processing, deletion/replay safety and vault-backed signatures; their synthetic data was cleaned. Browser automation did not visually inspect the UI because its current URL could not be determined reliably; account-holder checks and server-rendered tests are recorded separately.

[Evidence](evidence.json) preserves the original dated snapshots and current CI links. Historical test counts describe those earlier runs; the current total is 49: 26 API, seven processor and 16 frontend tests. Console cost screenshots, the final video and team details remain submission items in the [demo checklist](demo-checklist.md).
