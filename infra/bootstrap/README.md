# Budget and remote-state bootstrap

These stacks create account-wide monthly budget alerts first, then the private Azure Blob container used for all Terraform state. The Azure and AWS bootstrap stacks have separate remote-state keys. Application stacks will also use separate keys.

## Execution status — 2026-11-28

- Both cloud budgets have been created using Terraform and read back from their cloud APIs: 5 USD/month, three notifications each, and the selected recipient verified.
- Azure's state resource group, `Microsoft.Storage` registration, Standard LRS storage account, private container and storage-scoped Blob Data Contributor assignment were all created with Terraform.
- The storage account is in **North Europe**. West Europe rejected creation for this new subscription, so storage location was separated from the existing resource group's metadata location. The resource group was preserved without replacement.
- **Both bootstrap states are now remote** in the private `tfstate` container, under `bootstrap/azure.tfstate` and `bootstrap/aws.tfstate`. Authentication uses Microsoft Entra through Azure CLI; shared-key access and anonymous blob access are disabled, HTTPS is required, and blob versioning/7-day soft-delete are enabled.
- Backend metadata and remote blob existence were checked. Both canonical stacks returned exit code **0** from `terraform plan -detailed-exitcode`: no pending changes after migration.
- The old `.local-tools/bootstrap/` state files are ignored backups, not authoritative working copies. Each old directory contains `REMOTE-MIGRATED.txt`. Do not run applies from those directories.
- At completion of this prerequisite bootstrap, no application resources had been created. Subsequent Entra/API/database work is documented in [application setup](../../docs/application-setup.md).

Budget notifications use the account holder's selected email, passed via `TF_VAR_notification_email` at runtime. Do not commit account IDs, email addresses, credentials or state files. Budgets alert at 80% and 100% actual spend and 100% forecast spend; they do not stop resources or cap charges. AWS tracks spend before credits/refunds. Azure uses the subscription billing currency, which must be verified after creation.

## First-run sequence

The initial state container cannot exist before the first Terraform execution that creates it. To keep the checked-in stacks configured for remote state throughout, use a temporary working copy under the ignored `.local-tools/` directory for this one bootstrap operation:

1. Authenticate to the intended Azure and AWS accounts. Export temporary AWS credentials for the Terraform process if its SDK does not resolve the AWS CLI login session. Never print or write those credentials to a file.
2. Copy each stack's `main.tf` into its own ignored temporary working directory. In that temporary copy only, remove the dedicated `terraform { backend "azurerm" { ... } }` block under **Remote state**, so the initial run can use local state before storage exists. Keep the provider requirements, resource addresses and resource code unchanged. The canonical `main.tf` retains its remote backend.
3. Set the required runtime variables. For Azure, use the first day of the current month as `budget_start_date` and `enable_remote_state=false`.
4. Initialize, validate and inspect a saved Terraform plan for each temporary working copy. Each initial plan must create only one budget. Apply those plans and verify the actual cloud budgets and notification configuration.
5. Only after both budgets exist, verify an eligible storage region, set `storage_location` and `enable_remote_state=true` for Azure, and inspect/apply the plan adding the state prerequisites. This is the only bootstrap role assignment; application deployment roles are separate future work. After a partial apply, preserve the temporary state and re-plan; do not replay the stale saved plan.
6. Copy each temporary local `terraform.tfstate` into the corresponding canonical bootstrap stack, with its provider lock file. Initialize the canonical stacks with `terraform init -migrate-state`, specifying the created storage account/container and keys `bootstrap/azure.tfstate` and `bootstrap/aws.tfstate`.
7. Verify that both remote blobs exist, run a no-change plan from the canonical stacks, and stop using the temporary working copies. Local state/backup files remain ignored and must never be committed.

## Normal use after this bootstrap

Use the canonical `infra/bootstrap/azure/` and `infra/bootstrap/aws/` directories. Each has an ignored `backend.local.hcl` and `terraform.auto.tfvars.json` containing non-credential backend/account/notification inputs. Those files are local to this checkout; example files are committed for reference. Supply your own account/address and check regional availability when setting up a different environment.

From the appropriate stack directory:

```powershell
terraform init '-backend-config=backend.local.hcl'
terraform plan '-input=false'
```

Azure CLI must be signed into the state-storage tenant. For the AWS provider, a current temporary AWS authentication context is also required. If the provider SDK does not resolve the CLI login session, populate only the current process environment without printing or writing the credential values:

```powershell
$temporaryAwsCredentials = aws configure export-credentials --profile placeup --format process | ConvertFrom-Json
$env:AWS_ACCESS_KEY_ID = $temporaryAwsCredentials.AccessKeyId
$env:AWS_SECRET_ACCESS_KEY = $temporaryAwsCredentials.SecretAccessKey
$env:AWS_SESSION_TOKEN = $temporaryAwsCredentials.SessionToken
terraform plan '-input=false'
```

Never paste credential values into source files, app settings, chat or terminal command arguments. GitHub will use OIDC roles when CI/CD deployment is implemented.

Required provider registrations must already exist before their resources can be created. Verify Microsoft.Consumption and Microsoft.Storage registration; record any registration/bootstrap exception and manage any new registration with Terraform.

## Runtime inputs

- Azure: `TF_VAR_subscription_id`, `TF_VAR_notification_email`, `TF_VAR_budget_start_date`.
- AWS: `TF_VAR_aws_account_id`, `TF_VAR_notification_email`, and a valid temporary AWS authentication context.
- Azure CLI must be on the process PATH for provider and remote-backend authentication.
- Azure resource-group metadata defaults to `westeurope`. Set `TF_VAR_storage_location` to a verified eligible region before enabling state storage; no storage region is silently assumed. The AWS budget API is global and uses `us-east-1`.

Example backend arguments (identifiers, not secrets):

```text
-backend-config=storage_account_name=<created-account>
-backend-config=container_name=tfstate
-backend-config=key=bootstrap/azure.tfstate
```

Use `bootstrap/aws.tfstate` for the AWS bootstrap stack. Local bootstrap uses Azure CLI; GitHub OIDC backend access will be configured with CI/CD during application deployment work.

## Teardown

Destroy the application stacks first, preserving these bootstrap stacks and their state. After capturing final cost evidence, migrate bootstrap state to a protected local working copy before destroying the storage account that holds it. Remove bootstrap resources last, and keep a protected state backup until teardown is verified.
