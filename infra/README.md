# Infrastructure as code

Budget/remote-state bootstrap is applied and verified. Deployed stacks provide Entra registrations, Free-tier Azure hosting, the AWS API/database, private photos/event processing, runtime Secrets Manager and GitHub OIDC identities. PR cloud plans and actual main-merge deployment are verified. GA4 is configured and deployed; the account holder verified both custom events in Realtime.

- `bootstrap/azure/`: the Azure 5 USD monthly budget and shared private Azure Blob state-storage prerequisites.
- `bootstrap/aws/`: the AWS 5 USD monthly budget. Its remote state uses a separate key in the same Azure container.

- `ci/`: separate local bootstrap for GitHub OIDC trust and scoped cloud deployment permissions.
- `azure/`: Entra registrations/service principals, scope/pre-authorization, and Free-tier hosting with its exact callback.
- `aws/`: authenticated API, database, private versioned photo storage, S3-triggered processor/failure queue, runtime signing secret and scoped runtime roles.

Each stack has its own state key in the private Azure Blob backend. See [bootstrap](bootstrap/README.md), [application setup](../docs/setup.md), and [CI/CD](../docs/architecture.md#cicd). Provider lock files pin the validated providers.

Each stack has one `main.tf` containing its providers, inputs, resources and outputs. File consolidation preserves resource addresses, stack directories and all five remote-state keys. The example input/backend files support a fresh setup; provider lock files pin verified dependencies. The separate bootstrap stacks create the state backend and budgets, while `ci/` creates the deployment identities before application CI can authenticate. These prerequisites are managed by Terraform rather than left as manual cloud resources.

Before creating application resources, configure a USD 5 budget alert on each account. Use free offers/student credits and keep the complete project under USD 30. Add deployment, bootstrap and destroy instructions once tested. Any resource created manually must be listed and justified in the root README.

Never commit state, plan files, credentials or secret values. Terraform provider lock files should be committed when created.
