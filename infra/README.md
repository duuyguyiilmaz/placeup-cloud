# Infrastructure as code

Status: directory structure only; no Terraform resources or cloud environments exist yet.

- `azure/`: frontend hosting, Entra configuration, GitHub OIDC trust and Azure budget resources.
- `aws/`: API, database, private object storage, event-driven function, secrets vault, GitHub OIDC trust and AWS budget resources.

Each provider will have a separate Terraform stack with remote state. Remote-state storage, budget alerts and the initial OIDC trust require a documented bootstrap before application deployment. That implementation will be added during the cloud phase.

Before creating application resources, configure a USD 5 budget alert on each account. Use free offers/student credits and keep the complete project under USD 30. Add deployment, bootstrap and destroy instructions once tested. Any resource created manually must be listed and justified in the root README.

Never commit state, plan files, credentials or secret values. Terraform provider lock files should be committed when created.
