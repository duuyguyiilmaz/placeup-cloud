# Backend API

Node.js API for AWS API Gateway HTTP API + Lambda, with Microsoft Entra access-token validation and persistent DynamoDB data. Infrastructure is in `../infra/aws/`.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Public service readiness |
| GET / PATCH | `/me` | The signed-in user's display name and favorites |
| GET / POST | `/reservations` | List own reservations / create one |
| POST | `/reservations/{id}/cancel` | Cancel an owned reservation |
| GET | `/availability?placeId=3&date=YYYY-MM-DD` | Occupied time labels, without user or booking details |

All endpoints except health require an Entra v2 access token for this API, the `access_as_user` scope and the registered frontend client. API Gateway validates the JWT; Lambda independently checks its RS256 signature against Microsoft's JWKS, issuer, audience, lifetime, tenant, delegated scope and authorized client. ID tokens cannot authorize API calls. Ownership is derived from signed `tid` + `oid`, never a request body or email.

Reservations are course-project bookings for sample places, without payments or actual venue bookings. Server-side date/time/capacity/note validation applies. A DynamoDB transaction creates both the owner's reservation and a unique room/date/time lock; competing requests return 409. Cancellation atomically changes the owned reservation and removes its matching lock. Strongly consistent queries include pagination. The catalog currently supports the two meeting spaces shown by the frontend; public discovery data is still bundled with the frontend.

## Development and checks

From the repository root:

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend test
npm.cmd --prefix backend run build
```

The build bundles the handler and dependencies into `backend/dist/handler.mjs`; Terraform archives it. Build before planning the AWS stack and do not rebuild while Terraform is archiving/applying a saved plan. Only code is packaged; environment files and credentials are excluded.

For a local API with real Entra verification and real DynamoDB, supply the public values in `.env.example` through an ignored `.env.local`, authenticate to AWS with temporary credentials, then run `npm.cmd --prefix backend run dev`. There is no development authentication bypass. Alternatively, the local frontend can call the deployed API directly.

Tests cover signed-token failures, ID-token audience rejection, user isolation, forged request fields and invalid booking inputs. The opt-in live check `node backend/scripts/smoke-dynamodb.mjs` requires `SMOKE_TABLE_NAME` and temporary AWS credentials. It checks a real atomic booking conflict, persistence across store instances, cancellation/rebooking and profile persistence, and removes its uniquely isolated test records in `finally`.

`GET /photos` and `POST /photos` provide owner-scoped private previews and bounded S3 upload authorizations; the separate S3-triggered worker is documented in [photo setup](../docs/architecture.md#private-photos). `GET /reservations/{id}/receipt` signs only an owned reservation using the key read from Secrets Manager; see [runtime secrets](../docs/architecture.md#runtime-secret). API settings contain public IDs, the table/bucket name and secret ARN, never the signing key. No client secret is needed for SPA authorization code + PKCE.
