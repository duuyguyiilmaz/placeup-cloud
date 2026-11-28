# Upload-triggered image processor

Status: planned; no function has been implemented or deployed yet.

This directory will contain the AWS Lambda function triggered by an S3 object-created event after an authorized image upload.

The function will generate a thumbnail, write it to private object storage and update the processing status in DynamoDB. Original uploads and generated outputs will be separated so generated thumbnails do not trigger a processing loop.

The event trigger, IAM permissions, private storage and function deployment will be defined by Terraform in `../infra/aws/`. This event-driven function is separate from the HTTP API in `../backend/`.
