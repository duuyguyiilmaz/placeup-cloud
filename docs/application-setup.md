# Entra sign-in and persistent API

The frontend is live at <https://yellow-forest-0a632340f.6.azurestaticapps.net>. Terraform manages Entra/Free-tier hosting in `infra/azure/` and the AWS API, database, private photo processing and runtime secret in `infra/aws/`. The separate `infra/ci/` bootstrap manages GitHub OIDC identities. Each stack has its own private Azure Blob state key. PR plans and actual main-merge deployment are verified. GA4 is configured and deployed; the account holder verified both custom events in Realtime and the signed-confirmation download on 2026-11-29.

## Authentication design

The SPA uses Microsoft's MSAL Browser library with authorization code + PKCE and a tenant-specific authority. It requests the API's `api://<api-client-id>/access_as_user` scope. Only access tokens go to AWS. Session storage retains the Microsoft session across reloads in the same tab; account records and bookings live in DynamoDB. Signing out clears the session's visible account data, not the persisted records. The simplified UI has Places, My reservations and My photos; protected destinations resume after sign-in. Favorites and browser-only demo login were retired, and account API responses no longer expose favorites.

The [simplified-frontend deployment and checks](evidence/frontend-simplification-2026-11-29.json) passed on 2026-11-29. The account holder refreshed the live site and confirmed all three menus, two venues and entry to the reservation form worked. Browser automation could not visually inspect the page because its current URL could not be determined reliably; server-rendered UI checks and account-holder verification are recorded separately.

MSAL v5 popup/silent flows use the bundled `/auth-redirect.html` bridge, served from the same origin. Exact callback URLs are registered by Terraform; the bridge has no analytics and is served with `Cache-Control: no-store`. The production Azure hosting configuration is prepared in `frontend/public/staticwebapp.config.json`.

API Gateway and the backend both validate the access token. The backend additionally requires the configured frontend's authorized-party claim. Requests cannot choose another owner or set their own booking reference/status. Availability exposes time labels only. Changing an email or display name cannot change data ownership.

In **My reservations**, **Clear cancelled history** opens a confirmation showing the number of selected cancelled records (up to 100 per operation). Confirming calls the authenticated `POST /reservations/clear-cancelled` endpoint with that exact selection. One DynamoDB transaction deletes only booking keys in the token-derived owner's partition, conditioned on cancelled status or an already-missing record for safe retries. A confirmed record rejects the whole transaction. Slot locks are untouched. This permanently removes cancelled history; it does not cancel active bookings. After clearing, refresh the page to verify the selected records remain absent.

Verified on 2026-11-29: 20 backend and 13 frontend unit tests passed, both packages built, AWS Terraform formatting/validation passed, and the live isolated DynamoDB smoke test confirmed persistent deletion, owner isolation, retry safety and protection of confirmed reservations/slot locks. The account holder used the published button and confirmed the cancelled records stayed absent after refresh. Public HTTPS checks confirmed the live button/confirmation code, the authenticated API route and normal hosting/auth/CORS behavior. No existing user reservation was removed by automated tests.

This is a single-tenant project: the current account holder can sign in through the personal Microsoft identity that is already a member of this Azure directory. An arbitrary Microsoft account outside this directory will not automatically have access. Arrange instructor membership/guest access for the final demo if needed.

Official references: [MSAL sign-in](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/login-user), [MSAL v5 redirect bridge](https://github.com/AzureAD/microsoft-authentication-library-for-js/blob/dev/lib/msal-browser/docs/redirect-bridge.md), [AWS JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html).

## Reproduce the deployment

1. Complete the documented budget/remote-state bootstrap. Authenticate Azure CLI to the state-storage/Entra tenant and AWS CLI with a temporary session.
2. Copy each application's `backend.example.hcl` to ignored `backend.local.hcl`, supply the storage name and retain distinct keys. Supply account/tenant inputs through ignored `terraform.auto.tfvars.json` files, using `application.example.tfvars` as field references.
3. In `infra/azure/`, run `terraform init '-backend-config=backend.local.hcl'`, `terraform plan '-out=hosting.tfplan'`, review the plan and `terraform apply hosting.tfplan`. This creates registrations and Free-tier frontend hosting in the existing subscription and tenant. See [Azure hosting instructions](../infra/azure/README.md) for eligible regions and local deployment. Add the resulting `frontend_url` to AWS `cors_origins` before planning the AWS stack.
4. Use its public outputs as AWS `entra_*` input values. From the repository root, run `npm.cmd --prefix backend ci`, `npm.cmd --prefix backend test`, and `npm.cmd --prefix backend run build`.
   Also build the photo function before planning AWS: `npm.cmd --prefix lambda ci`, `npm.cmd --prefix lambda test`, `npm.cmd --prefix lambda run build`, then `npm.cmd --prefix lambda/dist ci --omit=dev --include=optional --os=linux --cpu=x64 --libc=glibc --ignore-scripts`. See [processor build](../lambda/README.md).
5. When the AWS SDK does not resolve the CLI login session, populate temporary credentials in the current PowerShell process only (never print them):

```powershell
$temporaryAwsCredentials = aws configure export-credentials --profile placeup --format process | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $temporaryAwsCredentials.SessionToken) { throw 'AWS login is required.' }
$env:AWS_ACCESS_KEY_ID = $temporaryAwsCredentials.AccessKeyId
$env:AWS_SECRET_ACCESS_KEY = $temporaryAwsCredentials.SecretAccessKey
$env:AWS_SESSION_TOKEN = $temporaryAwsCredentials.SessionToken
$env:AWS_REGION = 'eu-central-1'
```

6. In `infra/aws/`, run `terraform init '-backend-config=backend.local.hcl'`, `terraform plan '-out=api.tfplan'`, review and `terraform apply api.tfplan`. The provider verifies the expected AWS account. Keep the built bundle unchanged between plan and apply.
7. Put the public Entra tenant, frontend client ID, API scope and API URL into ignored `frontend/.env.local`, following `.env.example`. Restart Vite after changing environment configuration. No client secret belongs in these files.
8. Run `npm.cmd --prefix frontend run dev` from the repository root and open the printed URL. Choose **Sign in → Continue with Microsoft**, using an account in this directory. Alternatively choose **Reserve** on a place first; sign-in resumes that reservation form. Reserve a sample meeting room, refresh and confirm that the reservation remains. Cancel it and verify that its slot becomes available. This interactive check requires the account holder; unit tests alone do not prove browser sign-in.
9. Merge the reviewed application changes to `main` to deploy through GitHub Actions, or manually dispatch **CI** on `main`, as described in the Azure instructions. Run `node scripts/cloud.mjs check-hosting <frontend_url>` to verify public hosting, callback headers, API protection and CORS. Browser sign-in must also be checked on the live origin.

## Verification and limits

### Account-holder browser checks - 2026-11-29

Verified by the account holder on the local frontend against the deployed AWS API:

- Microsoft sign-in succeeds and opens the authenticated app.
- Sign-out succeeds after removing MSAL's main-window hash navigation. React clears the visible account state and routes home after the popup completes; MSAL's full-page navigation wait cannot complete on a hash-only change.
- A reservation remains visible after a browser refresh.
- Cancellation remains visible after refresh, and the same room/date/time can be selected again.

On the published Azure origin, the account holder also verified successful Microsoft sign-in and visibility of their existing reservations. The full creation/cancellation cycle above was checked locally against the same deployed API; it has not yet been separately repeated on the Azure origin.

### Automated checks

- Frontend reservation-rule tests and production build; the output includes the separate redirect bridge page.
- Backend tests exercise signed JWT acceptance/rejection, ID-token audience rejection, ownership isolation and booking validation.
- The opt-in live DynamoDB check covers competing transactions, persistent reads, isolation, cancellation/rebooking and profile persistence. It uses unique test partitions and cleans them afterward.
- Public health should return 200. Protected endpoints without a token or with a forged token should return 401. CORS allows only configured frontend origins.
- Public hosting checks passed against the published site: HTML/compiled JavaScript load, redirect bridge with `no-store`/`no-referrer`, API health, unauthenticated profile rejection, successful CORS preflight from the exact production origin, and exclusion of an unknown origin.
- After deployment, both application stacks passed Terraform validation and returned no-change plans with `-detailed-exitcode` equal to 0. The production CORS update changed only the API's allowed origins.
- Browser sign-in and the authenticated UI are verified separately by the account holder; see the dated results above.

GitHub Actions definitions check all three packages and validate five Terraform stacks. Actual OIDC PR plans and main-merge deployment passed; see [CI/CD evidence](ci-cd.md). The runtime signing key is in Secrets Manager, with no value in source, browser settings, Lambda settings or Terraform state; see [secret checks](secrets.md). Private uploads and account-holder live verification are recorded in [photo checks](photos.md).

## Teardown

After the final recording, first destroy the AWS application stack, then the Azure application stack, while keeping bootstrap storage and both cloud login sessions available. Destroying DynamoDB deletes persistent project data. Review each destroy plan and export any needed submission evidence first. Destroy bootstrap resources last, using the bootstrap recovery/local-state sequence so that the backend is not removed while it is still needed. Budgets do not cap charges.
