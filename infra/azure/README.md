# Azure Terraform stack

Status: application stack planned. Budget and remote-state prerequisites are managed separately in `../bootstrap/azure/`.

This stack will provision the Azure frontend hosting and supporting identity/access resources. The frontend will call the backend hosted on AWS.

Planned scope includes Azure Static Web Apps, Microsoft Entra application configuration, GitHub Actions OIDC trust and a budget alert. Provider configuration, remote state and bootstrap requirements will be documented when implemented.
