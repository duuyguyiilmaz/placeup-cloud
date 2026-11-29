# Runtime signing key in Secrets Manager

Implemented on 2026-11-29. `GET /reservations/{id}/receipt` requires the same Microsoft API access token as reservations. The backend derives ownership from the token, reads that owner's database record, and signs a course-project confirmation. Clients cannot supply arbitrary documents for signing. The profile/booking notes and secret value are excluded from the JSON confirmation.

The API uses `secretsmanager:GetSecretValue` for only `placeup/reservation-signing`. Its environment contains the secret ARN, not the key. The current secret/version is cached in memory for at most five minutes. Returned files contain the document, HMAC-SHA256 signature and opaque key version. A trusted verifier with vault access can recompute the HMAC; this is a symmetric authentication code, not a public-key signature or a real venue booking.

Terraform generates the 64-character key using the AWS provider's ephemeral random-password resource and sends it through `secret_string_wo`. The key value is not stored in Terraform plans/state or exposed as an output. Increment `receipt_key_revision` to rotate it; the runtime cache refreshes within five minutes. Secrets Manager uses its default managed encryption key and seven-day recovery window.

Automated verification passed against the actual vault: a synthetic confirmation matched the stored key/version, changing its contents changed the signature, and notes/key were excluded. An in-memory inspection of Terraform state confirmed `has_secret_string_wo=true` with empty secret value fields; no key was printed or saved. Unit tests also cover ownership, runtime caching and recovery after a temporary lookup error.

The frontend's **Download confirmation** action is published. On 2026-11-29 the account holder confirmed that the file downloaded successfully from a confirmed reservation on the live site. This JSON feature is for project demonstration and does not collect payment or contact a real venue.
