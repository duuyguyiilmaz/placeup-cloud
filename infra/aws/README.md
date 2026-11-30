# AWS Terraform stack

This stack manages the PlaceUp API and DynamoDB database. The existing account budget is managed separately in `../bootstrap/aws/`. Remote Azure Blob state uses `application/aws.tfstate`.

Implemented resources:

- HTTP API Gateway, Entra JWT authorizer, nine protected routes, public health route and explicit CORS origins.
- The published Azure frontend origin and both local development origins are allowed explicitly. An unknown origin receives no CORS permission; authenticated endpoints still require an access token.
- A Node.js 24 Lambda with 256 MB memory and a 10-second timeout; no VPC, VM, NAT gateway or provisioned concurrency.
- Encrypted, on-demand DynamoDB table for per-user profile/favorites/reservations and atomic slot locks.
- Runtime role limited to the app table, its own logs, scoped photo upload/preview operations and the one runtime signing secret. Logs are retained seven days. API routes throttle at 5 requests/second, burst 10. This account's Lambda concurrency quota is 10; no reserved concurrency is requested.

Build the API before Terraform plans: `npm.cmd --prefix backend ci` then `npm.cmd --prefix backend run build`, from the repository root. Do not rebuild while a Terraform archive/plan/apply is running. Set public identity/account inputs using the examples and ignored local files. Authenticate to Azure for state and to AWS with a temporary session for the provider. See [application setup](../../docs/setup.md) for commands and teardown order.

Private S3 storage and the separate S3-triggered Lambda are deployed; see [photo setup](../../docs/architecture.md#private-photos) for bounds, privacy, version handling, retries and verified checks. Build its locked Linux runtime as documented in `../../lambda/README.md` before Terraform plans. Runtime Secrets Manager signing is documented in [secrets](../../docs/architecture.md#runtime-secret). GitHub deployment roles are in the separate `../ci/` bootstrap.
