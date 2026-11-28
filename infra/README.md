# Infrastructure as code

Status: budget and remote-state bootstrap is applied and verified. Application infrastructure has not been deployed.

- `bootstrap/azure/`: the Azure 5 USD monthly budget and shared private Azure Blob state-storage prerequisites.
- `bootstrap/aws/`: the AWS 5 USD monthly budget. Its remote state uses a separate key in the same Azure container.

- `azure/`: frontend hosting, Entra configuration, GitHub OIDC trust and Azure budget resources.
- `aws/`: API, database, private object storage, event-driven function, secrets vault, GitHub OIDC trust and AWS budget resources.

Each provider has a separate bootstrap stack and a separate state key in the private Azure Blob backend. See [the bootstrap sequence and verified status](bootstrap/README.md) for the initial temporary local execution and completed migration. Provider lock files pin the validated providers. GitHub OIDC identities and the application stacks remain future work.

Before creating application resources, configure a USD 5 budget alert on each account. Use free offers/student credits and keep the complete project under USD 30. Add deployment, bootstrap and destroy instructions once tested. Any resource created manually must be listed and justified in the root README.

Never commit state, plan files, credentials or secret values. Terraform provider lock files should be committed when created.
