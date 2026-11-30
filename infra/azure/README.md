# Azure Terraform stack

This stack manages PlaceUp Microsoft Entra registrations and Free-tier Azure Static Web Apps hosting with remote Azure Blob state at `application/azure.tfstate`. Budget/state-storage prerequisites are managed separately in `../bootstrap/azure/`.

It creates separate single-tenant API and SPA registrations, their service principals, the API identifier/scope and pre-authorization for the frontend. It requests v2 access tokens and registers exact callback URLs. There is no application password or client secret. The current Azure account holder is a member of this directory and can sign in; other demo users need membership or a guest invitation in the same tenant.

Use the ignored `backend.local.hcl` and `terraform.auto.tfvars.json`, based on the committed examples. Sign into the intended tenant with Azure CLI, then run `terraform init '-backend-config=backend.local.hcl'`, `terraform plan` and review/apply the saved plan. Outputs provide public frontend client/tenant/scope configuration and the API audience. Never create a secret for the browser. See [application setup](../../docs/application-setup.md).

The hosting resources register `Microsoft.Web`, create `rg-placeup-app`, and create a Free-tier `placeup-frontend` site. The site's exact `/auth-redirect.html` callback is added to the SPA automatically, alongside the local callbacks. No deployment key is exposed as a Terraform output. Preview environments are disabled.

Supply the existing budgeted `subscription_id` and a supported, eligible `hosting_location`. Keep `resource_group_location` unchanged after the group exists; changing the hosting region must not replace the group or registrations. On 2026-11-29, West Europe rejected the site with `RequestDisallowedByAzure` because that region was not accepting new customers. The site was then successfully created in **East US 2**, preserving the resource group's West Europe metadata location and all existing registrations. Do not replay the pre-failure plan.

The frontend is deployed at <https://yellow-forest-0a632340f.6.azurestaticapps.net>. The account holder verified Microsoft sign-in and existing reservations there. Public smoke checks verified the compiled scripts, redirect bridge/cache headers, API health, authentication enforcement and exact production CORS origin.

GitHub Actions handles deployment after merging to `main`, or through a manual **CI → Run workflow** dispatch on `main`. It adds `frontend_url` to the AWS CORS inputs, applies the cloud plans, builds with the resulting public `VITE_*` configuration and publishes using Microsoft's pinned CLI. The deployment token is masked in GitHub logs, passed only through the CLI's process environment and never stored in browser configuration or the keychain. The duplicate local PowerShell deployment helper has been retired.

Run `node scripts/cloud.mjs check-hosting <frontend_url>` from the repository root for the public smoke checks. It uses `VITE_API_BASE_URL` from the environment or the ignored `frontend/.env.local` and does not need an access token. GitHub OIDC PR plans and actual main-merge deployment are verified in [CI/CD evidence](../../docs/ci-cd.md). Account-holder browser results are recorded in [application setup](../../docs/application-setup.md).
