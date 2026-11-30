# PlaceUp

PlaceUp lets a team reserve an hour at one of two sample meeting spaces in Istanbul. After signing in with Microsoft, users can book an available slot, download a signed confirmation and upload a private photo of the venue.

[Watch the PlaceUp demo on YouTube](https://youtu.be/9oipcf_tcrk)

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

| Provider | Components and design decision |
| --- | --- |
| Azure | Static Web Apps serves the compiled React site on the Free tier. Entra ID provides the required Microsoft sign-in. Blob Storage keeps Terraform state available to local and CI runs. |
| AWS | API Gateway checks Entra tokens and invokes Lambda on demand. DynamoDB stores bookings and slot availability. Private S3 storage triggers thumbnail generation on upload, and Secrets Manager holds the confirmation signing key. |
| Google Analytics | GA4 receives consented browser events so bookings and uploads can be verified in Realtime. |

## Deployment

1. Bootstrap the remote state store and budgets, then configure the local Terraform inputs.
2. Apply the Azure stack to obtain the frontend URL and Entra IDs. Build the two Lambda packages and apply the AWS stack using the Azure outputs.
3. Configure GitHub OIDC trust and Actions variables. Open a pull request to run checks and Terraform plans, then merge to main to deploy.

[Deployment commands and prerequisites](docs/setup.md)

## Contribution

Duygu Yılmaz implemented the application and cloud infrastructure, configured the deployment pipeline, tested the live workflows and recorded the demo.

## Running app

| Feature | What happens in PlaceUp |
| --- | --- |
| Microsoft sign-in | **Continue with Microsoft** signs the user in through Entra ID and returns them to PlaceUp. |
| Reserve a space | A booking made through **Places → Reserve** appears in **My reservations** after a refresh. Its reference identifies the corresponding `BOOKING#` record in DynamoDB. |
| Upload a photo | Uploading an image in **My photos** creates an object under `uploads/` in private S3 storage. That event triggers `placeup-photo-processor`, which saves a WebP preview under `thumbnails/`. |
| Analytics | When the user selects **Allow statistics**, successful bookings and uploads appear in GA4 Realtime as `reservation_created` and `photo_uploaded`. |

## Terraform, pipeline and secrets

- **Infrastructure as code.** Azure Terraform defines hosting and Entra registrations. AWS Terraform defines the API, database, private bucket, event trigger and signing secret. [Azure code](infra/azure/main.tf) · [AWS code](infra/aws/main.tf)
- **Plan on a pull request.** PR #3 reorganized Terraform source files. All 49 application tests and five Terraform validations passed. Both cloud plans reported no changes. [Pull request](https://github.com/duuyguyiilmaz/placeup-cloud/pull/3) · [PR plan](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46308320779)
- **Deploy on merge.** Merging that PR to `main` triggered GitHub Actions. It authenticated to Azure and AWS through OIDC, applied the plans, published the frontend and checked the live site. [Deployment run](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46395909438) · [Workflow code](.github/workflows/deploy.yml)
- **Signed confirmation.** When a user selects **Download confirmation**, the API Lambda reads `placeup/reservation-signing` from AWS Secrets Manager and signs the reservation with HMAC-SHA256. The Lambda configuration references the secret by its ARN.

## Costs and what I would improve

On **29 November 2026**, AWS Cost Explorer reported **USD 0.00** for the month to date. Azure Cost Analysis showed **under USD 0.01** for the Terraform state storage and **USD 0.00** for bandwidth. These were preliminary readings. The **30-day estimate is USD 1.70** for light demo usage, including 100 photo uploads. [Cost breakdown and assumptions](docs/costs.md)

![Azure Cost Analysis shows Terraform state storage under USD 0.01 and bandwidth at USD 0.00](docs/azure-cost.png)

![AWS Cost Explorer shows a month-to-date total of approximately USD 0.00](docs/aws-cost.png)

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
