# PlaceUp

An Istanbul meeting-space booking application for a multi-cloud course project.
The frontend uses a green and cream palette with two sample meeting spaces.

## Current status

The React frontend is live on Azure Static Web Apps and connects to Terraform-managed Microsoft Entra sign-in and an AWS API/DynamoDB backend. The implemented application flows are verified; the remaining submission items are listed below.

Live app: <https://yellow-forest-0a632340f.6.azurestaticapps.net>. Sign-in is limited to members of the project's Microsoft directory.

- React + Vite with three main screens: **Places**, **My reservations** and **My photos**.
- Two reservable sample venues, with a direct **Reserve** action on each card. Duplicate discovery/search pages, marketing panels, ratings and favorites were removed to keep the cloud demonstration focused.
- Microsoft Entra sign-in using MSAL authorization code + PKCE; API Gateway and Lambda validate API access tokens. Protected screens require Microsoft sign-in; there is no browser-only demo login.
- Reservations and photo metadata persist in DynamoDB; original photos and generated previews are private S3 objects.
- Reservation form, date/capacity/availability validation, review dialog, final confirmation, reservation history, cancellation confirmation, and booking again.
- Clear cancelled reservation history after an explicit confirmation, in batches of up to 100 selected records. Backend transactions restrict deletion to the signed-in owner's cancelled records and preserve confirmed reservations and slot locks.
- Clear profile photos after confirmation, removing selected private S3 originals, thumbnails and their stored versions. Owner-scoped deletion guards prevent delayed upload events from restoring removed photos; the daily upload quota is retained.
- Opening a protected reservation/photo screen prompts sign-in and resumes the requested destination afterward.
- Reservations use Istanbul dates/times. Real API writes enforce booking constraints and atomically lock a room/date/time; cancellation releases the matching lock. No real venue is booked and no payment is collected.
- Accessible native dialogs, keyboard focus indicators, and mobile layouts.
- GitHub Actions installs dependencies, runs reservation-rule tests, and builds the frontend for pull requests and pushes to `main`.
- Azure and AWS local CLI sign-in have been verified. Both accounts now have a Terraform-managed monthly 5 USD budget with actual/forecast email notifications.
- `infra/bootstrap/` contains the budget and private Azure Blob remote-state setup. Account/email inputs and temporary credentials stay outside source control.
- Bootstrap is applied: both budgets exist and both Terraform bootstrap states are stored remotely in a private Azure Blob container in North Europe. Both canonical stacks returned no-change plans after migration; see [execution status](infra/bootstrap/README.md#execution-status--2026-11-28). Local state backups and private runtime configuration remain ignored.
- GitHub Actions also runs backend token/ownership/booking tests and checks Terraform formatting/validation for both bootstrap and both application stacks without cloud credentials.
- Two workflow files keep CI and cloud deployment together: `ci.yml` runs application/Terraform checks and calls `deploy.yml` for trusted PR plans or `main` deployment after all checks pass. Verified Lambda packages are reused rather than tested and built again; see [CI/CD](docs/architecture.md#cicd).

Azure Free-tier hosting, private S3 uploads, a separate S3-triggered thumbnail Lambda, and the runtime Secrets Manager signing key are deployed. The account holder verified upload, generated preview and persistence after refresh on the live site; see [photo checks](docs/architecture.md#private-photos) and [runtime secrets](docs/architecture.md#runtime-secret). GitHub OIDC PR plans and actual main-merge deployment are verified; see [successful runs](docs/architecture.md#cicd). GA4 is configured and published; the account holder verified both custom events in Realtime. On 2026-11-29, the account holder also verified local sign-in/sign-out, persistent reservations/cancellation, live Azure sign-in with existing reservations, and the signed-confirmation download. Submission still needs fresh cost screenshots, team details and the demo recording.

## Run locally

Use Node.js 24 LTS and npm. From the repository root in Windows PowerShell:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open the Local URL printed by Vite, normally <http://127.0.0.1:5173>.
`npm.cmd` avoids the PowerShell script execution restriction without changing Windows security settings.
Leave the terminal running while working; press `Ctrl+C` to stop the server.
On macOS/Linux, use `npm` in place of `npm.cmd`. The build, preview and test commands below are also run from `frontend/`.

Alternatively, start the frontend directly from the repository root with `npm.cmd --prefix frontend run dev`.

Build and preview the production frontend:

```powershell
npm.cmd run build
npm.cmd run preview
```

Run the reservation-rule tests:

```powershell
npm.cmd test
```

For Microsoft sign-in and persistent reservations, follow [application setup](docs/setup.md). Configure public values in an ignored `frontend/.env.local`, restart Vite and choose **Continue with Microsoft**. The app is single-tenant; use an account belonging to the configured directory.

For the demonstration, open **Places**, select **Reserve**, sign in with Microsoft if prompted, choose a future date/time and participants, then choose **Review reservation → Confirm reservation**. **My reservations** provides refresh-persistent bookings, confirmation downloads, cancellation and cancelled-history clearing. **My photos** provides upload, generated previews and permanent photo clearing. Availability comes from the deployed API. Microsoft configuration is required for these real operations.

The production files are written to `frontend/dist/`.

## Project layout

```text
placeup-cloud/
├── frontend/              React application and its npm package
│   ├── src/               Pages, components, styles and reservation rules
│   ├── public/            Venue photographs, favicon and hosting configuration
│   ├── tests/             Reservation, navigation and analytics tests
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── backend/               Entra-authenticated Lambda API and tests
├── lambda/                Deployed S3-triggered thumbnail processor and tests
├── infra/
│   ├── bootstrap/          Budget alerts and shared remote-state prerequisites
│   ├── ci/                 GitHub OIDC identities and scoped deployment roles
│   ├── azure/             Entra registrations and Free-tier frontend hosting
│   └── aws/               API, DynamoDB, runtime IAM and log retention
├── docs/                  Architecture, setup, costs, demo and verification evidence
├── scripts/cloud.mjs      Shared CI configuration, OIDC, deployment and hosting checks
├── .github/
│   └── workflows/         GitHub Actions; kept at the repository root
├── README.md
└── .gitignore
```

Application code, Terraform and GitHub Actions are in the same repository. The prerequisite stacks are in `infra/bootstrap/azure/` and `infra/bootstrap/aws/`; see their [bootstrap instructions](infra/bootstrap/README.md). `infra/ci/` contains the separate identity bootstrap. Application resources use separate Azure/AWS stacks and remote state keys. See [application setup](docs/setup.md).

Each Terraform stack keeps its configuration in one `main.tf`. Bootstrap creates the budgets and private remote-state storage; the separate CI setup creates the OIDC identities needed before deployment can run. These are active prerequisites, not temporary files. Deployment utilities are consolidated into the single `scripts/cloud.mjs` helper.

## Deployed multi-cloud architecture

The architecture below is configured and deployed; the account holder verified both GA4 custom events in Realtime. GitHub OIDC plans and main-merge deployment are verified in the linked CI/CD evidence.

```mermaid
flowchart LR
    User[Browser] --> Frontend[Azure Static Web Apps\nReact frontend]
    User --> Entra[Microsoft Entra ID\nUser sign-in]
    Frontend --> API[AWS API Gateway + Lambda\nEntra access-token validation]
    API --> DB[(AWS DynamoDB\nProfiles, bookings, photo metadata)]
    API --> Secrets[AWS Secrets Manager\nBooking-document signing key]
    User -->|Authorized short-lived upload URL| Storage[(Private AWS S3\nOriginal images)]
    Storage -->|Object-created event| Processor[AWS Lambda\nImage thumbnail processing]
    Processor --> Output[(Private AWS S3\nThumbnails)]
    Processor --> DB
    Frontend --> GA[Google Analytics 4\nCustom events]
```

Azure hosts the browser frontend; it calls the backend hosted on AWS. AWS provides the API, persistent data, private file storage, and upload-triggered function. Entra ID handles sign-in. The confirmation-signing key lives in Secrets Manager and is read at runtime; it is excluded from source, plaintext app settings and Terraform state.

Implemented custom events: `reservation_created` and `photo_uploaded`, emitted only after successful real operations and visitor opt-in. The supplied measurement ID is deployed; the account holder verified both events in Realtime on 2026-11-29. Custom parameters exclude identities, notes, filenames, booking references and signed URLs.

GA4 account/property/web-stream setup is handled manually in the account holder's Google session. The supplied measurement ID is configured and deployed. Event code, deployment configuration and actual Realtime verification are documented in [activation and verification](docs/architecture.md#analytics). uBlock Origin Lite initially blocked analytics; both events appeared after the account holder disabled filtering for the demo site.

## Cloud deployment

See [cloud account and local tooling setup](docs/setup.md) for the prerequisite commands and onboarding details.

1. Confirm Azure and AWS account access and create a USD 5 budget alert in each account before provisioning application resources.
2. Implement the backend, Entra token validation, persistent bookings, and authorized uploads.
3. Create separate Azure/AWS Terraform stacks plus a documented bootstrap for remote state, budgets, and GitHub OIDC trust.
4. On pull requests, run application checks and Terraform plans; on merges to `main`, deploy using GitHub OIDC.
5. Demonstrate the full flow, record costs, and destroy application resources after recording.

Azure and AWS account signup, provider identity/payment verification, personal MFA enrollment and any default directory automatically created by the provider are manual onboarding prerequisites. They require the account holder's identity/billing interaction before Terraform can authenticate. See [manual account prerequisites](docs/setup.md#manual-account-prerequisites). Budget alerts, state storage, Entra application registrations, frontend hosting, the API, database, private photo storage, functions, queues, logs, runtime secret and deployment roles are managed with Terraform. No Azure/AWS application resources were created manually.

## Terraform state and manual setup exceptions

All five Terraform stacks use the private Azure Blob `tfstate` container with separate keys:

| Stack | Remote state key |
| --- | --- |
| `infra/azure/` | `application/azure.tfstate` |
| `infra/aws/` | `application/aws.tfstate` |
| `infra/ci/` | `bootstrap/ci.tfstate` |
| `infra/bootstrap/azure/` | `bootstrap/azure.tfstate` |
| `infra/bootstrap/aws/` | `bootstrap/aws.tfstate` |

The initial state storage was itself created with Terraform using temporary local bootstrap state, then both bootstrap states were migrated to the remote backend. Local backups are ignored and are not the authoritative state. See [bootstrap verification](infra/bootstrap/README.md#execution-status--2026-11-28).

The following setup and publication steps are outside the Azure/AWS Terraform resource stacks and are documented exceptions:

| Step | How and why |
| --- | --- |
| Account/subscription signup, billing verification, personal MFA and CLI login | Completed by the account holder because they require personal identity, terms, payment or interactive authentication before infrastructure provisioning. Provider-created default directory setup belongs to this onboarding. |
| GA4 property and web data stream | Created in the account holder's Google Analytics session to select reporting settings and complete account setup. The public measurement ID is deployment configuration; both custom events were verified. See [analytics](docs/architecture.md#analytics). |
| GitHub repository, OIDC subject template and public Actions variables | Configured through Git/GitHub CLI as repository and deployment bootstrap settings. Azure/AWS federated identities and permissions are created by `infra/ci/`; no saved cloud access keys are used. See [CI/CD](docs/architecture.md#cicd). |
| Frontend build and artifact publication | Performed by the deployment scripts and GitHub Actions using Microsoft's CLI. Terraform creates the Static Web App hosting resource; the pipeline publishes the application files with a deployment token held only in the process environment. |

Record and justify any further manual exception here before submission.

## Costs and submission evidence

The [region/usage planning estimate and actual API-reported costs](docs/costs.md) are documented, with a sanitized billing snapshot. Fresh provider-console screenshots remain pending. The architecture has no VM, NAT gateway or provisioned concurrency. The full project must remain under USD 30; budget alerts notify but do not cap charges. Current-month data is preliminary and signup credit is not actual-cost evidence.

Before submission, add:

- Fresh provider-console screenshots of actual costs.
- A demonstration video link, at most 10 minutes, showing the working application, upload-triggered function, GA4 real-time custom event, Terraform, CI/CD, secrets vault, and costs.
- Each team member's name and contribution.

Use the [timed recording and submission checklist](docs/demo-checklist.md) to collect the remaining evidence.

## Repository hygiene

Never commit credentials, tokens, `.env` files, cloud credential folders, Terraform state or Terraform plan files. `.gitignore` excludes these. Browser `VITE_*` variables are public configuration and must never contain secrets. GitHub cloud deployments use OIDC instead of long-lived access keys.
