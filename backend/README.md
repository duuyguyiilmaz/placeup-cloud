# Backend API

Status: planned; no API has been implemented or deployed yet.

This directory will contain the API called by the React frontend, hosted on AWS API Gateway and Lambda.

Planned responsibilities:

- Validate Microsoft Entra access tokens and enforce per-user authorization.
- Read places and persist favorites/reservations in DynamoDB.
- Enforce date, capacity and booking-conflict rules on the server.
- Issue authorized, short-lived URLs for uploads and private file access.
- Read real application secrets from AWS Secrets Manager at runtime.

Deployment resources belong in `../infra/aws/`; the S3-triggered image processor is a separate component in `../lambda/`.
