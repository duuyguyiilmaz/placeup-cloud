# PlaceUp

PlaceUp lets a team reserve an hour at one of two sample meeting spaces in Istanbul. After signing in with Microsoft, users can book an available slot, download a signed confirmation and upload a private photo of the venue.

[Open PlaceUp](https://yellow-forest-0a632340f.6.azurestaticapps.net) · Sign in with an account in the project's Microsoft directory.

**Demo video** · Recording link pending.

## Deployed multi-cloud architecture

```mermaid
flowchart LR
    web["Azure Static Web Apps"] -->|Serves React app| browser["Browser"]
    browser <-->|Sign in| entra["Microsoft Entra ID"]
    browser -->|Access token| gateway["AWS API Gateway"]
    gateway --> api["API Lambda"]
    api -->|Bookings and photo metadata| db[("DynamoDB")]
    api -->|Read signing key| vault["Secrets Manager"]
    browser -->|Signed photo upload| bucket[("Private S3 bucket")]
    bucket -->|New object in uploads/| worker["Photo processor Lambda"]
    worker -->|Write WebP to thumbnails/| bucket
    worker -->|Mark preview ready| db
    browser -->|Events after consent| ga["Google Analytics 4"]
```

The browser calls AWS using an Entra access token. API Gateway and the API Lambda validate it before the API reads or writes the user's records. For photos, the API authorizes the upload and the browser sends the file directly to S3. Only uploads trigger the processor, so saving a preview in the same bucket does not start it again.

## Running app

| Demo action | What to show |
| --- | --- |
| Sign in | Choose **Continue with Microsoft** and return to PlaceUp with the signed-in name visible. Select **Allow statistics** before making the booking and upload. |
| Book a space | Choose **Places → Reserve**, confirm a future slot and refresh **My reservations**. Match the booking reference to its `BOOKING#` record in the DynamoDB table `placeup-app`. |
| Upload a photo | Open **My photos** and upload an image. Show the generated preview, then the S3 trigger on `placeup-photo-processor`. The original is under `uploads/` and the preview is under `thumbnails/`. |
| Verify an event | Open **GA4 → Realtime → Event count by Event name**. A successful booking emits `reservation_created`. A successful photo upload emits `photo_uploaded`. |

## Terraform, pipeline and secrets

- **Infrastructure as code.** Azure Terraform defines hosting and Entra registrations. AWS Terraform defines the API, database, private bucket, event trigger and signing secret. [Azure code](infra/azure/main.tf) · [AWS code](infra/aws/main.tf)
- **Plan on a pull request.** PR #3 reorganized Terraform source files. All 49 application tests and five Terraform validations passed. Both cloud plans reported no changes. [Pull request](https://github.com/duuyguyiilmaz/placeup-cloud/pull/3) · [PR plan](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46308320779)
- **Deploy on merge.** Merging that PR to `main` triggered GitHub Actions. It authenticated to Azure and AWS through OIDC, applied the plans, published the frontend and checked the live site. [Deployment run](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46395909438) · [Workflow code](.github/workflows/deploy.yml)
- **Vault secret.** In AWS Secrets Manager, show the details page for `placeup/reservation-signing`, leaving the value hidden. **Download confirmation** calls the API Lambda, which uses the secret to sign the user's reservation with HMAC-SHA256. Lambda configuration holds the secret ARN.

## Costs and what I would improve

On **29 November 2026**, AWS Cost Explorer reported **USD 0.00** for the month to date. Azure Cost Analysis showed **under USD 0.01** for the Terraform state storage and **USD 0.00** for bandwidth. These were preliminary readings. The **30-day estimate is USD 1.70** for light demo usage, including 100 photo uploads. [Cost breakdown and assumptions](docs/costs.md)

**Next improvement.** Add a CloudWatch alarm on the photo processor's SQS failure queue. If an upload still fails after Lambda's retries, the alarm could notify the maintainer before a user reports a missing preview.

## Terraform state and manual setup exceptions

Terraform manages the state storage, budget alerts, deployment identities and application resources. Each of the five stacks uses a separate state key in the private Azure Blob `tfstate` container. [Bootstrap instructions](infra/bootstrap/README.md)

| Step outside the application stacks | Reason |
| --- | --- |
| Cloud account signup, billing verification, MFA and local CLI sign-in | The account holder completes identity and billing checks before provisioning. Azure supplies the initial directory. |
| GA4 property and web stream | The account holder creates the stream in Google Analytics and supplies its public measurement ID for the frontend build. |
| GitHub repository, OIDC subject template and Actions variables | These settings identify the repository and actors allowed to deploy. Terraform provisions the corresponding trust and roles in both clouds. |
| Frontend publication | Terraform provisions the hosting resource. GitHub Actions builds and publishes the React files on merge. |

[Setup and teardown](docs/setup.md) · [Technical details](docs/architecture.md) · [Verification records](docs/evidence.json)
