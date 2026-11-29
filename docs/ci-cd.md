# GitHub OIDC plan and deployment

## Design

`.github/workflows/cloud.yml` runs application checks and Terraform plans on trusted same-repository pull requests. A push to `main` after merge applies the reviewed-in-job Azure plan, derives AWS inputs from the resulting Azure outputs, plans/applies AWS, builds the frontend and publishes it. Manual dispatch is limited to `main`. Plans appear in the job summary; raw saved plans are not uploaded as artifacts because provider state can contain deployment credentials. Ordinary checks still run for other pull requests without cloud access.

`infra/ci/` is a separate, locally applied identity bootstrap with remote state `bootstrap/ci.tfstate`. It is validated in GitHub but not granted permission to modify itself. It creates the Azure federated deployment application and resource roles, the Graph `Application.ReadWrite.OwnedBy` grant, and the AWS OIDC provider/project deployment role. No application password or AWS access key is created.

GitHub's repository OIDC subject template must be `repository_id`, `actor_id`, `context`, in that order. Trust is bound to immutable repository/user IDs and the exact `pull_request` or `ref:refs/heads/main` context. The workflow additionally requires an allowlisted actor and same-repository pull requests. Repository settings and public Actions variables are configured using GitHub CLI; these are repository configuration, separate from cloud resource provisioning.

Azure deployment can update resources in the application resource group, use the private Terraform state container, read provider-registration metadata and manage only application/service-principal objects it owns. The human owner is retained alongside the deployment principal on the application registrations. AWS deployment is limited to the application table, photo bucket, named runtime roles/functions, project queues/logs/secrets, and existing project API. It cannot modify its own IAM role. The CI role may read the project signing key as part of Terraform's version refresh; application runtime remains limited to the one secret. Provider-registration/bootstrap budget changes are handled locally with the original administrator account.

## Setup

1. Fill the ignored `infra/ci/backend.local.hcl` and `terraform.auto.tfvars.json` from their examples. Authenticate locally to both clouds with temporary sessions; review/apply the saved CI bootstrap plan.
2. Add both `bootstrap_owner_id` and `azure_principal_id` to the Azure application's stable `application_owner_object_ids`, then review/apply its owner-only update.
3. Configure the repository OIDC subject template and public Actions variables: `AZURE_CLIENT_ID`, `AZURE_PRINCIPAL_ID`, `BOOTSTRAP_OWNER_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_HOSTING_LOCATION`, `STATE_STORAGE_ACCOUNT`, `AWS_ACCOUNT_ID`, `AWS_REGION`, `AWS_ROLE_ARN`, `DEPLOY_ACTOR_IDS` (JSON string array), and optional `GA_MEASUREMENT_ID`. Set `CLOUD_CI_READY=true` only after the bootstrap and ownership update are applied.
4. Open a same-repository pull request as an allowlisted actor and verify both cloud plans. Merge only after all required checks pass, then verify the main deployment and live application.

The workflow obtains short-lived GitHub OIDC credentials. Azure's frontend deployment token is retrieved during deployment, registered with GitHub's log masker, passed only to the already-installed Microsoft CLI process and never stored as a GitHub secret or browser variable. Keep `id-token: write` scoped to the cloud job.

## Verification status

Source and bootstrap validation are in progress. Record actual pull-request and merge deployment run URLs here only after successful runs; writing a workflow alone does not prove deployment.

## Teardown

Preserve the CI identities and state access until application teardown is complete. Capture evidence, review application destroy plans and empty the versioned photo bucket before application destruction. Destroy the CI bootstrap using the original administrator sessions afterward, then destroy budget/state bootstrap last. Removing Graph/RBAC grants or OIDC trust before application teardown disables the workflow.
