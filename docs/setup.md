# Setup and deployment

For the current architecture and verified results, see [architecture](architecture.md). The [root README](../README.md) lists manual setup exceptions and remote-state keys. Local examples contain public configuration placeholders; credentials, state, plans and `.env.local` stay outside Git.

## Tools and sign-in

Use Node.js 24, npm, Terraform 1.17.2, Azure CLI and AWS CLI v2. Install from the [Terraform](https://developer.hashicorp.com/terraform/install), [Microsoft](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli-windows) and [AWS](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) distribution pages. On Windows, use `npm.cmd` in PowerShell. A new terminal may be needed after installation.

Cloud-console sessions do not automatically authenticate local CLIs:

```powershell
az login --use-device-code
az account show --query "{name:name,state:state}" --output table
aws login --profile placeup
aws sts get-caller-identity --profile placeup
```

Complete browser sign-in and MFA personally and verify the intended tenant/subscription/account. Use temporary sessions rather than creating root access keys. For IAM Identity Center, use the account's SSO flow instead. See [AWS CLI sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html).

## Manual account prerequisites

Account/subscription signup, identity/payment verification and personal MFA require the account holder. GA4 account/property/web-stream setup and GitHub repository settings are also manual; the [README](../README.md#terraform-state-and-manual-setup-exceptions) records their reasons. Azure/AWS application resources, budgets, private state storage, Entra registrations and deployment identities are managed by Terraform.

## Initial cloud setup

1. Follow the [bootstrap instructions](../infra/bootstrap/README.md) to create the two USD 5 monthly budget alerts and private Azure Blob state backend. Budgets notify but do not cap spending. Keep each stack's distinct remote-state key.
2. Copy each application's `backend.example.hcl` to ignored `backend.local.hcl`. Supply account/tenant settings through ignored `terraform.auto.tfvars.json`, following `application.example.tfvars`.
3. In `infra/azure/`, initialize with `terraform init '-backend-config=backend.local.hcl'`, save a plan with `terraform plan '-out=hosting.tfplan'`, review it and apply that saved plan. See the [Azure stack](../infra/azure/README.md). The deployed frontend is in East US 2, state storage in North Europe and AWS resources in Frankfurt (`eu-central-1`). Use an eligible region for a new environment; preserve existing resource-group locations.
4. Use the Azure public outputs as AWS Entra inputs and include `frontend_url` in AWS `cors_origins`. Build the API and processor from the repository root before planning AWS:

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend test
npm.cmd --prefix backend run build
npm.cmd --prefix lambda ci
npm.cmd --prefix lambda test
npm.cmd --prefix lambda run build
npm.cmd --prefix lambda/dist ci --omit=dev --include=optional --os=linux --cpu=x64 --libc=glibc --ignore-scripts
```

5. If the AWS provider cannot resolve the CLI login session, export its temporary credentials only into the current PowerShell process, without printing their values:

```powershell
$temporaryAwsCredentials = aws configure export-credentials --profile placeup --format process | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $temporaryAwsCredentials.SessionToken) { throw 'AWS login is required.' }
$env:AWS_ACCESS_KEY_ID = $temporaryAwsCredentials.AccessKeyId
$env:AWS_SECRET_ACCESS_KEY = $temporaryAwsCredentials.SecretAccessKey
$env:AWS_SESSION_TOKEN = $temporaryAwsCredentials.SessionToken
$env:AWS_REGION = 'eu-central-1'
```

6. In `infra/aws/`, initialize with `terraform init '-backend-config=backend.local.hcl'`, save/review `terraform plan '-out=api.tfplan'`, then apply that plan. Keep the built packages unchanged between plan and apply. Azure authentication is also needed for the remote state backend. See the [AWS stack](../infra/aws/README.md).

## Local frontend

Copy `frontend/.env.example` to ignored `frontend/.env.local` and set the public Entra tenant/client ID, API scope and API URL from Terraform outputs. Set `VITE_GA_MEASUREMENT_ID=G-...` if testing analytics. No client secret belongs in browser configuration.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Open the printed local URL. Restart Vite after changing environment settings. Use a Microsoft account in the configured directory. Test a future reservation, refresh, cancel and verify the slot reopens; test photo upload/preview and refresh. Automated tests alone do not prove interactive Microsoft sign-in. Package-specific build/smoke instructions are in [backend](../backend/README.md) and [processor](../lambda/README.md).

## CI setup

1. Fill ignored `infra/ci/backend.local.hcl` and `terraform.auto.tfvars.json` using the examples. With original administrator sessions, review/apply the [CI identity stack](../infra/ci/main.tf), which uses remote key `bootstrap/ci.tfstate`.
2. Retain both the human `bootstrap_owner_id` and deployment `azure_principal_id` in Azure's `application_owner_object_ids`; review/apply that ownership update.
3. Configure GitHub's repository OIDC subject template as `repository_id`, `actor_id`, `context`, in that order. Trust uses immutable IDs and exact `pull_request` or `ref:refs/heads/main` contexts. Set these public Actions variables:

```text
AZURE_CLIENT_ID, AZURE_PRINCIPAL_ID, BOOTSTRAP_OWNER_ID,
AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID, AZURE_HOSTING_LOCATION,
STATE_STORAGE_ACCOUNT, AWS_ACCOUNT_ID, AWS_REGION, AWS_ROLE_ARN,
DEPLOY_ACTOR_IDS, GA_MEASUREMENT_ID
```

`DEPLOY_ACTOR_IDS` is a JSON string array; `GA_MEASUREMENT_ID` is optional. Set `CLOUD_CI_READY=true` only after identity/bootstrap setup is applied.

4. Open a trusted same-repository PR, verify application/Terraform checks and both cloud plans, then merge to `main`. CI applies the saved plans and publishes the frontend. Manual **CI → Run workflow** deployment is supported on `main`. OIDC obtains short-lived credentials; no cloud access keys are saved as repository secrets. Architecture and current successful runs are documented under [CI/CD](architecture.md#cicd).

The single helper provides `config-azure`, `config-aws`, `config-frontend`, `verify-oidc`, `deploy` and `check-hosting`. Run the public hosting check locally with:

```powershell
node scripts/cloud.mjs check-hosting https://yellow-forest-0a632340f.6.azurestaticapps.net
```

It uses `VITE_API_BASE_URL` from the environment or ignored `frontend/.env.local`; no user access token is required. The deployment command itself is intended for GitHub's Linux runner.

## GA4 setup

Create a GA4 property with Turkey reporting time zone and a **Web** stream for the live frontend URL, following [Google's setup guide](https://support.google.com/analytics/answer/9304153). Put its public measurement ID in local `VITE_GA_MEASUREMENT_ID` and GitHub `GA_MEASUREMENT_ID`; rebuild/redeploy after changes. No Google API key or Measurement Protocol secret is needed.

Choose **Allow statistics**, create a successful reservation and upload a photo, then verify `reservation_created` and `photo_uploaded` in the correct property's Realtime report. A loaded tag or unit test does not prove GA4 received an event. Save the screenshots for the [demo](demo-checklist.md). `VITE_GA_DEBUG=true` is an optional local setting; production defaults to false.

## Teardown

After recording and saving evidence, review destroy plans and export needed data. Empty the versioned photo bucket's objects, versions and delete markers before destroying AWS application resources; DynamoDB destruction removes persistent project records. Destroy the Azure application stack next, CI identities afterward and budget/state bootstrap last. Use the [bootstrap state-recovery sequence](../infra/bootstrap/README.md#teardown) before removing its backend. Keep administrator/state access until all managed resources are gone, then inspect remaining resources and actual costs.
