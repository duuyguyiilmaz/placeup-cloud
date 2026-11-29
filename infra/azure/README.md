# Azure Terraform stack

This stack manages PlaceUp Microsoft Entra registrations and Free-tier Azure Static Web Apps hosting with remote Azure Blob state at `application/azure.tfstate`. Budget/state-storage prerequisites are managed separately in `../bootstrap/azure/`.

It creates separate single-tenant API and SPA registrations, their service principals, the API identifier/scope and pre-authorization for the frontend. It requests v2 access tokens and registers exact callback URLs. There is no application password or client secret. The current Azure account holder is a member of this directory and can sign in; other demo users need membership or a guest invitation in the same tenant.

Use the ignored `backend.local.hcl` and `terraform.auto.tfvars.json`, based on the committed examples. Sign into the intended tenant with Azure CLI, then run `terraform init '-backend-config=backend.local.hcl'`, `terraform plan` and review/apply the saved plan. Outputs provide public frontend client/tenant/scope configuration and the API audience. Never create a secret for the browser. See [application setup](../../docs/application-setup.md).

The hosting resources register `Microsoft.Web`, create `rg-placeup-app`, and create a Free-tier `placeup-frontend` site. The site's exact `/auth-redirect.html` callback is added to the SPA automatically, alongside the local callbacks. No deployment key is exposed as a Terraform output. Preview environments are disabled.

Supply the existing budgeted `subscription_id` and a supported, eligible `hosting_location`. Keep `resource_group_location` unchanged after the group exists; changing the hosting region must not replace the group or registrations. On 2026-11-29, West Europe rejected the site with `RequestDisallowedByAzure` because that region was not accepting new customers. The site was then successfully created in **East US 2**, preserving the resource group's West Europe metadata location and all existing registrations. Do not replay the pre-failure plan.

The frontend is deployed at <https://yellow-forest-0a632340f.6.azurestaticapps.net>. The account holder verified Microsoft sign-in and existing reservations there. Public smoke checks verified the compiled scripts, redirect bridge/cache headers, API health, authentication enforcement and exact production CORS origin.

After a successful apply, add `frontend_url` to the AWS stack's `cors_origins` and review/apply the AWS plan. Configure the frontend's public `VITE_*` values before building. Install Microsoft's pinned CLI into the ignored tools folder:

```powershell
npm.cmd install --prefix .local-tools/swa-cli --no-audit --no-fund --save-exact @azure/static-web-apps-cli@2.1.0
```

From the repository root, deploy the built frontend:

```powershell
./scripts/deploy-frontend.ps1 -SwaExecutable './.local-tools/swa-cli/node_modules/.bin/swa.cmd'
```

If Terraform is not on the current shell's PATH, supply `-TerraformExecutable` with its installed executable path. The script builds the frontend, obtains the existing site's deployment token through Azure CLI, passes it only through a temporary process environment variable, disables keychain persistence, and restores the prior environment afterward. It never prints or commits the token. Do not use `--print-token` or add a deployment token to browser configuration.

Run `node scripts/check-hosting.mjs <frontend_url>` from the repository root for the public smoke checks. It uses `VITE_API_BASE_URL` from the environment or the ignored `frontend/.env.local` and does not need an access token. GitHub OIDC PR plans and actual main-merge deployment are verified in [CI/CD evidence](../../docs/ci-cd.md). Account-holder browser results are recorded in [application setup](../../docs/application-setup.md).
