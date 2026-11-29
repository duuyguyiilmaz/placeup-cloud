# Local cloud tooling and account setup

Local Azure/AWS authentication, the two Terraform-managed 5 USD monthly budgets and remote bootstrap states have been verified. Entra registrations, Free-tier Azure frontend hosting and the AWS API/database are managed by separate application stacks; see [application setup](application-setup.md). The published frontend is in East US 2; the private Terraform state storage remains in North Europe.

## Tooling

Use the official Windows x64 distributions:

- [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli-windows): Microsoft MSI.
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html): AWS current-user MSI.
- [Terraform](https://developer.hashicorp.com/terraform/install): Windows AMD64 binary archive, verified against the release SHA-256 manifest.

Download packages only from the official sites. Azure/AWS MSI packages should have valid Microsoft/Amazon Authenticode signatures. Local downloaded installers are kept under `.local-tools/`, which is ignored by Git. Terraform should be on the user's PATH; a new terminal may be necessary after installation.

### Azure MSI administrator permission

The Azure CLI MSI installs for all users. A non-elevated installation can fail with MSI error 1925 and exit code 1603, even when the command has been allowed by an automation tool. Command approval and Windows administrator elevation are separate permissions.

Run the verified Microsoft installer with Windows administrator consent. The account holder must personally approve the Windows UAC prompt or enter administrator credentials. Do not disable UAC or change PowerShell execution policy to resolve this installer error. Microsoft also offers a ZIP distribution for non-administrator installation; that distribution is currently documented as preview.

Verify the commands in a new PowerShell terminal:

```powershell
az version
aws --version
terraform version
```

The Windows setup for this project was verified with Azure CLI 2.93.0, AWS CLI 2.42.5 and Terraform 1.17.2. Azure uses the system MSI installation; AWS uses its current-user installation. Terraform is installed under `%LOCALAPPDATA%\Programs\HashiCorp\Terraform\1.17.2` and added to the user PATH. Installers and installation logs are not committed.

## Account authentication

Opening the cloud consoles in Chrome does not automatically sign in the local tools.

For Azure, sign in interactively with the Microsoft account associated with the project's Azure subscription, then confirm the intended subscription:

```powershell
az login --use-device-code
az account show --query "{name:name,state:state}" --output table
```

Complete sign-in, consent and MFA yourself in Microsoft's browser flow. Do not put login codes, access tokens or cached credentials in the repository.

For AWS console credentials (root, IAM user, or IAM federation), AWS CLI 2.32.0 or later supports a temporary-credential browser login. The installed version supports this method:

```powershell
aws login --profile placeup
aws sts get-caller-identity --profile placeup
```

Complete the sign-in personally and verify that the intended account was selected. IAM users/roles may need the AWS-managed `SignInLocalDevelopmentAccess` policy. For an IAM Identity Center account, use that account's SSO profile flow instead. Do not create root access keys or commit credentials. Use root only for necessary account/bootstrap work and provision appropriate deployment roles before day-to-day application infrastructure changes. See [AWS local development sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html).

## Budget alerts and remote state

Before application infrastructure is created, configure a USD 5 alert in each provider account and verify the notification address. Budget alerts notify about spend; they are not a hard spending cap.

Budget resources are managed with Terraform under [infra/bootstrap](../infra/bootstrap/README.md). Both monthly amounts, notification rules and selected recipient were read back from the cloud APIs after creation. Azure's billing profile currency was verified as USD. Remote-state storage uses the documented bootstrap/migration sequence. GitHub OIDC trust is managed by the separate infra/ci bootstrap; see [verified CI/CD](ci-cd.md). Do not run `terraform apply` until the selected account, notification destination and planned resources have been reviewed.

Remote-state bootstrap completed in North Europe after West Europe rejected this new subscription. The existing resource group was preserved. Azure and AWS states are separate private blobs; both canonical stacks produced no-change plans after migration. Use the canonical directories and their ignored runtime configuration, not the old local bootstrap working copies. See [normal use after bootstrap](../infra/bootstrap/README.md#normal-use-after-this-bootstrap).

## Manual account prerequisites

These onboarding steps are separate from application resource provisioning:

- Azure account/subscription signup and identity/payment verification were completed manually through Microsoft's website.
- AWS account signup and identity/payment verification were completed manually through AWS's website.
- Personal account MFA enrollment is completed by the account holder.
- Any provider-created default identity directory belongs to this initial onboarding step; its actual identity and permissions still need to be verified.

These are human identity, billing and security setup steps required before Terraform can authenticate. Application resources, application identity registrations, storage, databases, functions and deployment roles will be managed in Terraform. Add any further manual exceptions to the root README with a justification.

## Teardown

After the demo recording and cost evidence are captured, destroy the application resources using Terraform, inspect remaining billable resources and charges, and cancel the unused Azure subscription. Handle remote-state/bootstrap teardown separately so state remains available until all managed application resources have been destroyed.
