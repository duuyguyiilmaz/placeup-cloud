# GitHub OIDC plan and deployment

## Design

There are two workflow files:

- `.github/workflows/ci.yml` handles pull requests, pushes to `main` and manual dispatch. It runs the three application test suites once, builds the packages, checks the packaged Linux sharp runtime, and validates all five Terraform stacks without cloud credentials. The application and Terraform jobs must both succeed before cloud planning or deployment can start.
- `.github/workflows/deploy.yml` is called by CI for trusted same-repository pull requests or `main`. It authenticates to both clouds through OIDC and runs Terraform plans. A push to `main` after merge applies the Azure plan, derives AWS inputs from the resulting Azure outputs, plans/applies AWS, builds the frontend with the resulting public configuration and publishes it. Manual cloud deployment is limited to `main`. Other pull requests still get the ordinary application and Terraform checks without cloud access.

CI passes the verified Lambda bundles to deployment using an artifact from the same workflow run. A tar archive preserves Linux package permissions and symlinks, and expires after one day. Lambda tests and builds are not repeated by deployment. The frontend gets a configuration-free build check in CI and a production build after Terraform outputs are available. Plans appear in the job summary; raw saved plans are not uploaded as artifacts because provider state can contain deployment credentials.

`scripts/cloud.mjs` is the single deployment helper. Its commands are `verify-oidc`, `config-azure`, `config-aws`, `config-frontend`, `deploy`, and `check-hosting [frontend_url]`. It preserves OIDC subject checks, public configuration generation, deployment-token masking and public hosting/API/CORS checks. The workflow calls these commands directly; there are no duplicate local deployment scripts.

`infra/ci/` is a separate, locally applied identity bootstrap with remote state `bootstrap/ci.tfstate`. It is validated in GitHub but not granted permission to modify itself. It creates the Azure federated deployment application and resource roles, the Graph `Application.ReadWrite.OwnedBy` grant, and the AWS OIDC provider/project deployment role. No application password or AWS access key is created.

GitHub's repository OIDC subject template must be `repository_id`, `actor_id`, `context`, in that order. Trust is bound to immutable repository/user IDs and the exact `pull_request` or `ref:refs/heads/main` context. The workflow additionally requires an allowlisted actor and same-repository pull requests. Repository settings and public Actions variables are configured using GitHub CLI; these are repository configuration, separate from cloud resource provisioning.

Azure deployment can update resources in the application resource group, use the private Terraform state container, read provider-registration metadata and manage only application/service-principal objects it owns. The human owner is retained alongside the deployment principal on the application registrations. AWS deployment is limited to the application table, photo bucket, named runtime roles/functions, project queues/logs/secrets, and existing project API. It cannot modify its own IAM role. The CI role may read the project signing key as part of Terraform's version refresh; application runtime remains limited to the one secret. Provider-registration/bootstrap budget changes are handled locally with the original administrator account.

## Setup

1. Fill the ignored `infra/ci/backend.local.hcl` and `terraform.auto.tfvars.json` from their examples. Authenticate locally to both clouds with temporary sessions; review/apply the saved CI bootstrap plan.
2. Add both `bootstrap_owner_id` and `azure_principal_id` to the Azure application's stable `application_owner_object_ids`, then review/apply its owner-only update.
3. Configure the repository OIDC subject template and public Actions variables: `AZURE_CLIENT_ID`, `AZURE_PRINCIPAL_ID`, `BOOTSTRAP_OWNER_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_HOSTING_LOCATION`, `STATE_STORAGE_ACCOUNT`, `AWS_ACCOUNT_ID`, `AWS_REGION`, `AWS_ROLE_ARN`, `DEPLOY_ACTOR_IDS` (JSON string array), and optional `GA_MEASUREMENT_ID`. Set `CLOUD_CI_READY=true` only after the bootstrap and ownership update are applied.
4. Open a same-repository pull request as an allowlisted actor and verify both cloud plans. Merge only after all required checks pass, then verify the main deployment and live application.

The cloud job obtains short-lived GitHub OIDC credentials. Azure's frontend deployment token is retrieved during deployment, registered with GitHub's log masker, passed only to the already-installed Microsoft CLI process and never stored as a GitHub secret or browser variable. `id-token: write` is scoped to the cloud job; ordinary application and Terraform checks have only `contents: read`. Reusable workflows keep the caller's GitHub context, so the existing repository/actor/PR-or-main OIDC trust remains unchanged; see [GitHub's reusable-workflow reference](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations#github-context) and [artifact transfer guidance](https://docs.github.com/en/actions/tutorials/store-and-share-data).

## Verification status

Verified on 2026-11-29:

- [PR #1](https://github.com/duuyguyiilmaz/placeup-cloud/pull/1) passed all checks. Its [cloud-plan run](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46268835245) authenticated through OIDC to both clouds, reported no Azure changes, and planned only the two built Lambda package updates on AWS with no resource deletion.
- The actual merge to `main` triggered [successful plan/apply/frontend deployment](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46269265191). Published scripts, redirect headers, API protection and production CORS passed. The real S3-to-thumbnail smoke check also passed after this deployment and cleaned its synthetic data.
- All three package checks and five Terraform validations passed in GitHub. The initial main-merge run had 32 unit tests. The [simplified-frontend deployment](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46290308427) passed 49 tests: 26 API, seven processor and 16 frontend, including server-rendered navigation/authentication-gate checks. CI also checks the packaged Linux sharp runtime.
- The two-file workflow consolidation was verified through [PR #2](https://github.com/duuyguyiilmaz/placeup-cloud/pull/2). Its [successful CI run](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46306730214) passed all 49 tests, five Terraform validations, Linux runtime checks, same-run Lambda artifact transfer and both OIDC logins. Both cloud plans reported no changes, and apply/publish steps were skipped for the PR. The [successful main-merge run](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46307345799) then passed the gated checks, cloud plan/apply, frontend publication and published-hosting checks. A failed Terraform check during development also correctly prevented the cloud job from starting.

Application provider lock files include verified Windows/Linux hashes; package verification remains enabled. See [deployment evidence](evidence/deployment-2026-11-29.json).

On 2026-11-30, the infrastructure/helper consolidation was finalized through [PR #3](https://github.com/duuyguyiilmaz/placeup-cloud/pull/3). Its [successful PR run](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46308320779) passed all 49 tests and five Terraform validations; both cloud plans reported no changes. The [successful main deployment](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46395909438) then verified the combined helper's OIDC/configuration commands, cloud plan/apply, frontend publication and live hosting checks. Terraform source files were reduced from 25 to five, and root deployment helpers from five to one, retaining the existing resource addresses and remote-state keys.

## Teardown

Preserve the CI identities and state access until application teardown is complete. Capture evidence, review application destroy plans and empty the versioned photo bucket before application destruction. Destroy the CI bootstrap using the original administrator sessions afterward, then destroy budget/state bootstrap last. Removing Graph/RBAC grants or OIDC trust before application teardown disables the workflow.
