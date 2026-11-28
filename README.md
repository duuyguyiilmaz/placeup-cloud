# PlaceUp

An Istanbul place-discovery and booking application for a multi-cloud course project.
The frontend keeps the original prototype's green and cream palette and photographs.

## Current status

This repository currently contains the local React frontend, not a deployed multi-cloud application.

- React + Vite with a responsive discovery page.
- Six sample places, name/neighborhood search, activity filters, and place-detail dialogs.
- A sign-in screen with an explicitly labeled local demo account. Microsoft sign-in remains disabled until Entra is configured.
- Profile editing and favorites, held in browser memory for the current demo session.
- Reservation form, date/capacity/availability validation, review dialog, final confirmation, reservation history, cancellation confirmation, and booking again.
- Saving a place or opening protected account/booking screens prompts sign-in; the demo then resumes the requested action.
- Reservations use Istanbul dates/times and last only for the current tab session. Refreshing or signing out resets all demo data. No real venue is booked and no payment is collected.
- Accessible native dialogs, keyboard focus indicators, and mobile layouts.
- GitHub Actions installs dependencies, runs reservation-rule tests, and builds the frontend for pull requests and pushes to `main`.
- Azure and AWS local CLI sign-in have been verified. Both accounts now have a Terraform-managed monthly 5 USD budget with actual/forecast email notifications.
- `infra/bootstrap/` contains the budget and private Azure Blob remote-state setup. Account/email inputs and temporary credentials stay outside source control.
- Bootstrap is applied: both budgets exist and both Terraform bootstrap states are stored remotely in a private Azure Blob container in North Europe. Both canonical stacks returned no-change plans after migration; see [execution status](infra/bootstrap/README.md#execution-status--2026-11-28). Local state backups and private runtime configuration remain ignored.
- A separate GitHub Actions workflow checks Terraform formatting and validates both bootstrap stacks without cloud credentials.
- `frontend/prototype.html` is preserved unchanged as the original design and flow reference. It is not the production entry point.

Microsoft Entra application sign-in, real persistent reservations, the API, database, uploads, GA4, application infrastructure, GitHub OIDC and application deployment are **not implemented yet**. Frontend route guards are for navigation only; the backend must enforce real authentication, authorization and booking constraints. The workflows currently test/build the frontend and statically validate bootstrap Terraform. PR plans and merge deployments will be added when GitHub OIDC identities and application stacks are ready.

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

To try the local reservation flow:

1. Open The Green Room or Common Ground from the discovery page and select **Reserve a meeting space**.
2. Choose **Try the demo account** if prompted. This is not Microsoft authentication.
3. Choose a date, an available one-hour slot, and a valid number of participants.
4. Open the review dialog. **Back to edit** or closing the dialog preserves the form without creating a booking.
5. Select **Confirm demo reservation** to create a booking and open **My reservations**.
6. Cancel using the confirmation dialog. The cancelled slot becomes available again.

For tomorrow's sample availability, Common Ground at 10:00 and The Green Room at 12:00 are busy. Actual confirmed demo reservations also block their own place/date/time until cancelled.

The production files are written to `frontend/dist/`. The original HTML prototype is not included in that output.

## Project layout

```text
placeup-cloud/
├── frontend/              React application and its npm package
│   ├── src/               Pages, components, styles and reservation rules
│   ├── public/            Original prototype photographs and favicon
│   ├── tests/             Reservation-rule tests
│   ├── prototype.html     Original prototype, preserved
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── backend/               API implementation will go here
├── lambda/                Upload-triggered image processor will go here
├── infra/
│   ├── bootstrap/          Budget alerts and shared remote-state prerequisites
│   ├── azure/             Azure Terraform stack will go here
│   └── aws/               AWS Terraform stack will go here
├── docs/                  Tooling, authentication and bootstrap guidance
├── .github/
│   └── workflows/         GitHub Actions; kept at the repository root
├── README.md
└── .gitignore
```

The assignment requires application code, Terraform and GitHub Actions in the same repository; it does not mandate exact directory names. `backend/`, `lambda/`, `infra/azure/` and `infra/aws/` are still application-stack placeholders. The implemented prerequisite stacks are in `infra/bootstrap/azure/` and `infra/bootstrap/aws/`; see their [bootstrap and migration instructions](infra/bootstrap/README.md). GitHub Actions uses `frontend/` for frontend checks and the respective bootstrap directories for Terraform validation.

## Planned multi-cloud architecture

The following diagram is the intended architecture, not a description of resources already deployed.

```mermaid
flowchart LR
    User[Browser] --> Frontend[Azure Static Web Apps\nReact frontend]
    User --> Entra[Microsoft Entra ID\nUser sign-in]
    Frontend --> API[AWS API Gateway + Lambda\nEntra access-token validation]
    API --> DB[(AWS DynamoDB\nPlaces, favorites, bookings)]
    API --> Secrets[AWS Secrets Manager\nBooking-document signing key]
    User -->|Authorized short-lived upload URL| Storage[(Private AWS S3\nOriginal images)]
    Storage -->|Object-created event| Processor[AWS Lambda\nImage thumbnail processing]
    Processor --> Output[(Private AWS S3\nThumbnails)]
    Processor --> DB
    Frontend --> GA[Google Analytics 4\nCustom events]
```

Azure hosts the browser frontend; it calls the backend hosted on AWS. AWS provides the API, persistent data, private file storage, and the upload-triggered function. Entra ID handles sign-in. Signing keys will live in Secrets Manager, not source code or plaintext app settings.

Planned custom events: `reservation_created` and `photo_uploaded`, emitted after successful operations without personal information.

## Cloud deployment roadmap

See [cloud account and local tooling setup](docs/cloud-setup.md) for the prerequisite commands and onboarding details.

1. Confirm Azure and AWS account access and create a USD 5 budget alert in each account before provisioning application resources.
2. Implement the backend, Entra token validation, persistent bookings, and authorized uploads.
3. Create separate Azure/AWS Terraform stacks plus a documented bootstrap for remote state, budgets, and GitHub OIDC trust.
4. On pull requests, run application checks and Terraform plans; on merges to `main`, deploy using GitHub OIDC.
5. Demonstrate the full flow, record costs, and destroy application resources after recording.

Azure and AWS account signup, provider identity/payment verification, personal MFA enrollment and any default directory automatically created by the provider are manual onboarding prerequisites. They require the account holder's identity/billing interaction before Terraform can authenticate. See [manual account prerequisites](docs/cloud-setup.md#manual-account-prerequisites). Budget alerts and state-storage prerequisites are managed with Terraform. Application hosting, API and database resources have not been deployed. No application resources have been created manually; record and justify any additional manual exception here.

## Costs and submission evidence

Running the local frontend alone does not provision cloud resources. Bootstrap infrastructure uses account-wide budget notifications and a Standard LRS storage account for small Terraform state files, with no VM, NAT gateway or always-on compute. The complete application's usage-based cost estimate and actual billing evidence are still pending. The full project must remain under USD 30; budget alerts notify about spending but do not guarantee a hard spending cap. The displayed Azure signup credit is not an actual-cost screenshot.

Before submission, add:

- A region- and usage-based cost estimate and a screenshot of actual cloud costs.
- Verified deployment instructions and the live application URL.
- A demonstration video link, at most 10 minutes, showing the working application, upload-triggered function, GA4 real-time custom event, Terraform, CI/CD, secrets vault, and costs.
- Each team member's name and contribution.

## Repository hygiene

Never commit credentials, tokens, `.env` files, cloud credential folders, Terraform state or Terraform plan files. `.gitignore` excludes these. Browser `VITE_*` variables, if added later, are public configuration and must never contain secrets. GitHub cloud deployments will use OIDC instead of long-lived access keys.
