# PlaceUp

An Istanbul place-discovery and booking application for a multi-cloud course project.
The frontend keeps the original prototype's green and cream palette and photographs.

## Current status

This repository currently contains the first local React frontend milestone, not a deployed multi-cloud application.

- React + Vite with a responsive discovery page.
- Six sample places, name/neighborhood search, activity filters, and place-detail dialogs.
- Favorites held in browser memory for the current visit; refreshing resets them.
- Accessible native dialogs, keyboard focus indicators, and mobile layouts.
- GitHub Actions installs dependencies and builds the frontend for pull requests and pushes to `main`.
- `prototype.html` is preserved unchanged as the original design and flow reference. It is not the production entry point.

Microsoft Entra sign-in, real reservations, the API, database, uploads, GA4, Terraform, remote state, cloud OIDC and deployment are **not implemented yet**. The current workflow only builds the frontend; it does not create cloud resources or deploy.

## Run locally

Use Node.js 24 LTS and npm. From this folder in Windows PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the Local URL printed by Vite, normally <http://127.0.0.1:5173>.
`npm.cmd` avoids the PowerShell script execution restriction without changing Windows security settings.
Leave the terminal running while working; press `Ctrl+C` to stop the server.
On macOS/Linux, use `npm` in place of `npm.cmd`.

Build and preview the production frontend:

```powershell
npm.cmd run build
npm.cmd run preview
```

The production files are written to `dist/`. The original HTML prototype is not included in that output.

## Project layout

```text
src/
  main.jsx                 React entry point
  App.jsx                  Discovery, search, favorites, and details
  components/              Shared icons and place cards
  data/places.js           Temporary sample data
  styles.css               Responsive styles
public/
  images/                  Photos extracted from the original prototype
prototype.html             Original prototype, preserved
.github/workflows/         Frontend CI
```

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

1. Confirm Azure and AWS account access and create a USD 5 budget alert in each account before provisioning application resources.
2. Implement the backend, Entra token validation, persistent bookings, and authorized uploads.
3. Create separate Azure/AWS Terraform stacks plus a documented bootstrap for remote state, budgets, and GitHub OIDC trust.
4. On pull requests, run application checks and Terraform plans; on merges to `main`, deploy using GitHub OIDC.
5. Demonstrate the full flow, record costs, and destroy application resources after recording.

No cloud resources have been created by this setup. No manual cloud exceptions currently exist; any later bootstrap/manual exception must be listed and justified here.

## Costs and submission evidence

Local development does not provision cloud resources. Cloud costs have not yet been estimated from the selected regions and account free-tier/student-credit eligibility. The full project must remain under USD 30; budget alerts notify about spending but do not guarantee a hard spending cap.

Before submission, add:

- A region- and usage-based cost estimate and a screenshot of actual cloud costs.
- Verified deployment instructions and the live application URL.
- A demonstration video link, at most 10 minutes, showing the working application, upload-triggered function, GA4 real-time custom event, Terraform, CI/CD, secrets vault, and costs.
- Each team member's name and contribution.

## Repository hygiene

Never commit credentials, tokens, `.env` files, cloud credential folders, Terraform state or Terraform plan files. `.gitignore` excludes these. Browser `VITE_*` variables, if added later, are public configuration and must never contain secrets. GitHub cloud deployments will use OIDC instead of long-lived access keys.
