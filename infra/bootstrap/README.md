# Budget and remote-state bootstrap

These stacks create account-wide monthly budget alerts first, then the private Azure Blob container used for all Terraform state. The Azure and AWS bootstrap stacks have separate remote-state keys. Application stacks will also use separate keys.

## Execution status — 2026-11-28

- Both cloud budgets have been created using Terraform and read back from their cloud APIs: 5 USD/month, three notifications each, and the selected recipient verified.
- Azure's resource group and `Microsoft.Storage` provider registration have been created by Terraform.
- The state storage account was rejected by Azure with `RequestDisallowedByAzure`: West Europe is not accepting new customers for this subscription.
- Private state storage and remote-state migration are **not complete**. Both bootstrap states remain protected by the repository's ignore rules under `.local-tools/bootstrap/azure/terraform.tfstate` and `.local-tools/bootstrap/aws/terraform.tfstate`. Preserve those files; they track the existing budgets/resource group/provider registration.
- Next: verify an eligible storage region, provide `storage_location`, create the remaining storage/role/container resources, and migrate both states. Changing storage location does not require replacing the existing resource group.
- No application hosting, API, database or upload resources have been created.

Budget notifications use the account holder's selected email, passed via `TF_VAR_notification_email` at runtime. Do not commit account IDs, email addresses, credentials or state files. Budgets alert at 80% and 100% actual spend and 100% forecast spend; they do not stop resources or cap charges. AWS tracks spend before credits/refunds. Azure uses the subscription billing currency, which must be verified after creation.

## First-run sequence

The initial state container cannot exist before the first Terraform execution that creates it. To keep the checked-in stacks configured for remote state throughout, use a temporary working copy under the ignored `.local-tools/` directory for this one bootstrap operation:

1. Authenticate to the intended Azure and AWS accounts. Export temporary AWS credentials for the Terraform process if its SDK does not resolve the AWS CLI login session. Never print or write those credentials to a file.
2. Copy each stack's `.tf` files **except `backend.tf`** into its own ignored temporary working directory. Do not change resource addresses or resource code.
3. Set the required runtime variables. For Azure, use the first day of the current month as `budget_start_date` and `enable_remote_state=false`.
4. Initialize, validate and inspect a saved Terraform plan for each temporary working copy. Each initial plan must create only one budget. Apply those plans and verify the actual cloud budgets and notification configuration.
5. Only after both budgets exist, verify an eligible storage region, set `storage_location` and `enable_remote_state=true` for Azure, and inspect/apply the plan adding the state prerequisites. This is the only bootstrap role assignment; application deployment roles are separate future work. After a partial apply, preserve the temporary state and re-plan; do not replay the stale saved plan.
6. Copy each temporary local `terraform.tfstate` into the corresponding canonical bootstrap stack, with its provider lock file. Initialize the canonical stacks with `terraform init -migrate-state`, specifying the created storage account/container and keys `bootstrap/azure.tfstate` and `bootstrap/aws.tfstate`.
7. Verify that both remote blobs exist, run a no-change plan from the canonical stacks, and stop using the temporary working copies. Local state/backup files remain ignored and must never be committed.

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
