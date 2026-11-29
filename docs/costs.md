# Cost estimate and reported usage

## Reported costs - 2026-11-29

The billing APIs returned these account-wide current-month totals:

| Provider | Metric | Reported USD |
| --- | --- | ---: |
| AWS | Cost Explorer `UnblendedCost`, Nov 1 to Nov 30 exclusive | 0.0000000 |
| Azure | Cost Management `ActualCost` / `PreTaxCost`, month to date | 0.0000572 |

The sanitized [API evidence](evidence/costs-2026-11-29.json) excludes account identifiers and credentials. AWS marks the period as estimated. Current-month data is preliminary and recent deployments/usage may not yet be reflected; these figures are reported charges, not a final invoice or signup-credit balance. Capture fresh cloud-console cost screenshots before submission; those screenshots are still pending.

Later on 2026-11-29, a fresh AWS Cost Explorer query returned USD 0 again (`Estimated: true`). The account holder opened Azure Cost Analysis with the **This month** view and shared a screenshot showing **Storage < USD 0.01**, **Bandwidth USD 0.00**, and the `rg-placeup-tfstate` resource group. This supports a small remote-state storage charge; the screenshot does not provide a new exact API total. Save the console screenshots with the submission evidence before recording the demo.

## Thirty-day planning estimate

Deployment regions: Azure frontend **East US 2**, Terraform Blob storage **North Europe**, and AWS **eu-central-1 / Frankfurt**. Assume one demo user, 10,000 HTTP calls with at most one second of 256-MiB API compute per call, 100 images averaging 1 MiB with one second of 512-MiB processing, 50,000 database read units/30,000 write units, 50 MiB of logs, seven-day photo/log retention, 10 MiB of state, 10,000 state-storage operations and one signing secret. These are planning allowances with headroom, not fixed vendor quotes:

| Component | Thirty-day USD allowance |
| --- | ---: |
| Azure Static Web Apps Free | 0.00 |
| Private Azure Blob state and operations | 0.25 |
| API Gateway and both Lambda functions | 0.25 |
| DynamoDB on demand | 0.25 |
| Private S3 storage, versions and requests | 0.25 |
| Secrets Manager: one secret plus up to 10,000 reads | 0.45 |
| CloudWatch logs and SQS failure events | 0.25 |
| **Estimated operating allowance** | **1.70** |

The Lambda compute assumptions total 2,550 GB-seconds before any free allocation. Microsoft's Free hosting plan has no base hosting charge; AWS publishes per-request/duration Lambda pricing and a USD 0.40 monthly secret plus USD 0.05 per 10,000 Secrets Manager API calls. Storage/request allowances above should be revisited if file sizes, users, retention or CI frequency increase. IAM/OIDC identities do not add an always-running compute service.

Assume no more than 200 GitHub-hosted runner minutes and enough included private-repository Actions allocation remains on the account. Paid runner overages, billing-query APIs, tax, unusual retries/traffic and unrelated account usage require separate allowance. Reserve the difference up to a USD 5 planning target; keep the complete project under the assignment's USD 30 total. Budget notifications at USD 5 in each cloud alert but do not stop spending. Review final actual charges and destroy resources after recording.

Official pricing references, checked 2026-11-29: [Azure Static Web Apps](https://azure.microsoft.com/en-us/pricing/details/app-service/static/), [Azure Blob](https://azure.microsoft.com/en-us/pricing/details/storage/blobs/), [Lambda](https://aws.amazon.com/lambda/pricing/), [API Gateway](https://aws.amazon.com/api-gateway/pricing/), [DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/), [S3](https://aws.amazon.com/s3/pricing/), [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/), [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/), [SQS](https://aws.amazon.com/sqs/pricing/), and [GitHub Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions).
