# AWS Terraform stack

Status: application stack planned. The existing account budget is managed separately in `../bootstrap/aws/`.

This stack will provision the backend and event-processing infrastructure:

- API Gateway and the backend Lambda function.
- DynamoDB tables and private S3 storage.
- The S3 event trigger and image-processing Lambda from `../../lambda/`.
- Secrets Manager, least-privilege IAM roles, bounded log retention and GitHub OIDC trust.
- A budget alert and the supporting remote-state/bootstrap resources.

Deployment inputs, remote state and destroy instructions will be added when implemented. Creating this directory does not provision cloud resources.
