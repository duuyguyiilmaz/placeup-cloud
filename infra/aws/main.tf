# Terraform and providers
terraform {
  required_version = ">= 1.17.0, < 2.0.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "= 6.74.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "= 2.7.1"
    }
  }
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}

# Inputs
variable "aws_account_id" {
  type        = string
  description = "Expected AWS account, to prevent deployment into another account."
}
variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "entra_tenant_id" { type = string }
variable "entra_api_client_id" { type = string }
variable "entra_frontend_client_id" { type = string }
variable "receipt_key_revision" {
  type        = number
  default     = 1
  description = "Increment to rotate the generated, write-only reservation-signing key. The generated key is not stored in Terraform state or plans."
  validation {
    condition     = var.receipt_key_revision >= 1 && floor(var.receipt_key_revision) == var.receipt_key_revision
    error_message = "Use a positive integer signing-key revision."
  }
}
variable "cors_origins" {
  type    = set(string)
  default = ["http://localhost:5173", "http://127.0.0.1:5173"]
}

# Resources
provider "aws" {
  region              = var.region
  allowed_account_ids = [var.aws_account_id]
  default_tags {
    tags = { project = "placeup", managed_by = "terraform" }
  }
}

resource "aws_dynamodb_table" "app" {
  name         = "placeup-app"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"
  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }
  server_side_encryption { enabled = true }
  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }
}

resource "aws_iam_role" "api" {
  name = "placeup-api-runtime"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "lambda.amazonaws.com" } }]
  })
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/placeup-api"
  retention_in_days = 7
}

resource "aws_iam_role_policy" "api" {
  name = "placeup-api-data-and-logs"
  role = aws_iam_role.api.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query"]
        Resource = aws_dynamodb_table.app.arn
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.api.arn}:*"
      }
    ]
  })
}

data "archive_file" "api" {
  type        = "zip"
  source_dir  = "${path.module}/../../backend/dist"
  output_path = "${path.module}/api.zip"
}

resource "aws_lambda_function" "api" {
  function_name    = "placeup-api"
  role             = aws_iam_role.api.arn
  runtime          = "nodejs24.x"
  handler          = "handler.handler"
  filename         = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256
  memory_size      = 256
  timeout          = 10
  environment {
    variables = {
      TABLE_NAME               = aws_dynamodb_table.app.name
      PHOTO_BUCKET             = aws_s3_bucket.photos.id
      RECEIPT_SECRET_ARN       = aws_secretsmanager_secret.receipts.arn
      ENTRA_TENANT_ID          = var.entra_tenant_id
      ENTRA_API_CLIENT_ID      = var.entra_api_client_id
      ENTRA_FRONTEND_CLIENT_ID = var.entra_frontend_client_id
    }
  }
  depends_on = [aws_iam_role_policy.api, aws_iam_role_policy.api_photos, aws_iam_role_policy.api_receipts, aws_secretsmanager_secret_version.receipts, aws_cloudwatch_log_group.api]
}

resource "aws_apigatewayv2_api" "app" {
  name          = "placeup-api"
  protocol_type = "HTTP"
  cors_configuration {
    allow_origins = var.cors_origins
    allow_methods = ["GET", "PATCH", "POST", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 300
  }
}

resource "aws_apigatewayv2_integration" "api" {
  api_id                 = aws_apigatewayv2_api.app.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_authorizer" "entra" {
  api_id           = aws_apigatewayv2_api.app.id
  name             = "microsoft-entra"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  jwt_configuration {
    audience = [var.entra_api_client_id]
    issuer   = "https://login.microsoftonline.com/${var.entra_tenant_id}/v2.0"
  }
}

resource "aws_apigatewayv2_route" "health" {
  api_id    = aws_apigatewayv2_api.app.id
  route_key = "GET /health"
  target    = "integrations/${aws_apigatewayv2_integration.api.id}"
}

resource "aws_apigatewayv2_route" "authenticated" {
  for_each = toset(["GET /me", "PATCH /me", "GET /reservations", "POST /reservations", "POST /reservations/clear-cancelled", "GET /availability", "POST /reservations/{id}/cancel", "GET /reservations/{id}/receipt", "GET /photos", "POST /photos", "POST /photos/clear"])

  api_id               = aws_apigatewayv2_api.app.id
  route_key            = each.value
  target               = "integrations/${aws_apigatewayv2_integration.api.id}"
  authorization_type   = "JWT"
  authorizer_id        = aws_apigatewayv2_authorizer.entra.id
  authorization_scopes = ["access_as_user"]
}

resource "aws_apigatewayv2_stage" "app" {
  api_id      = aws_apigatewayv2_api.app.id
  name        = "$default"
  auto_deploy = true
  default_route_settings {
    throttling_burst_limit = 10
    throttling_rate_limit  = 5
  }
}

resource "aws_lambda_permission" "gateway" {
  statement_id  = "AllowPlaceUpApiGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.app.execution_arn}/*/*"
}

# Private photos and event processing
resource "aws_s3_bucket" "photos" {
  bucket = "placeup-photos-${var.aws_account_id}-${var.region}"
}

resource "aws_s3_bucket_public_access_block" "photos" {
  bucket                  = aws_s3_bucket.photos.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "photos" {
  bucket = aws_s3_bucket.photos.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "photos" {
  bucket = aws_s3_bucket.photos.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_policy" "photos" {
  bucket = aws_s3_bucket.photos.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Deny", Principal = "*", Action = "s3:*"
      Resource  = [aws_s3_bucket.photos.arn, "${aws_s3_bucket.photos.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

resource "aws_s3_bucket_versioning" "photos" {
  bucket = aws_s3_bucket.photos.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_lifecycle_configuration" "photos" {
  bucket = aws_s3_bucket.photos.id
  rule {
    id     = "short-lived-course-photos"
    status = "Enabled"
    filter { prefix = "" }
    expiration { days = 7 }
    noncurrent_version_expiration { noncurrent_days = 1 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
  depends_on = [aws_s3_bucket_versioning.photos]
}

resource "aws_s3_bucket_cors_configuration" "photos" {
  bucket = aws_s3_bucket.photos.id
  cors_rule {
    allowed_origins = var.cors_origins
    allowed_methods = ["POST", "GET", "HEAD"]
    allowed_headers = ["content-type"]
    max_age_seconds = 300
  }
}

resource "aws_iam_role_policy" "api_photos" {
  name = "placeup-authorized-photo-urls"
  role = aws_iam_role.api.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:PutObject"], Resource = "${aws_s3_bucket.photos.arn}/uploads/*" },
      { Effect = "Allow", Action = ["s3:GetObject"], Resource = "${aws_s3_bucket.photos.arn}/thumbnails/*" },
      { Effect = "Allow", Action = ["s3:DeleteObjectVersion"], Resource = ["${aws_s3_bucket.photos.arn}/uploads/*", "${aws_s3_bucket.photos.arn}/thumbnails/*"] },
      { Effect = "Allow", Action = ["s3:ListBucketVersions"], Resource = aws_s3_bucket.photos.arn, Condition = { StringLike = { "s3:prefix" = ["uploads/*", "thumbnails/*"] } } }
    ]
  })
}

resource "aws_iam_role" "photos" {
  name = "placeup-photo-processor-runtime"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "lambda.amazonaws.com" } }]
  })
}

resource "aws_cloudwatch_log_group" "photos" {
  name              = "/aws/lambda/placeup-photo-processor"
  retention_in_days = 7
}

resource "aws_sqs_queue" "photo_failures" {
  name                      = "placeup-photo-processing-failures"
  message_retention_seconds = 604800
  sqs_managed_sse_enabled   = true
}

resource "aws_iam_role_policy" "photos" {
  name = "placeup-photo-processing"
  role = aws_iam_role.photos.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:GetObjectVersion"], Resource = "${aws_s3_bucket.photos.arn}/uploads/*" },
      { Effect = "Allow", Action = ["s3:PutObject"], Resource = "${aws_s3_bucket.photos.arn}/thumbnails/*" },
      { Effect = "Allow", Action = ["s3:DeleteObjectVersion"], Resource = "${aws_s3_bucket.photos.arn}/uploads/*" },
      { Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:UpdateItem"], Resource = aws_dynamodb_table.app.arn, Condition = { "ForAllValues:StringLike" = { "dynamodb:LeadingKeys" = ["PHOTOS#*"] } } },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.photos.arn}:*" },
      { Effect = "Allow", Action = ["sqs:SendMessage"], Resource = aws_sqs_queue.photo_failures.arn }
    ]
  })
}

data "archive_file" "photos" {
  type        = "zip"
  source_dir  = "${path.module}/../../lambda/dist"
  output_path = "${path.module}/photos.zip"
}

resource "aws_lambda_function" "photos" {
  function_name    = "placeup-photo-processor"
  role             = aws_iam_role.photos.arn
  runtime          = "nodejs24.x"
  architectures    = ["x86_64"]
  handler          = "handler.handler"
  filename         = data.archive_file.photos.output_path
  source_code_hash = data.archive_file.photos.output_base64sha256
  memory_size      = 512
  timeout          = 30
  environment {
    variables = {
      PHOTO_BUCKET = aws_s3_bucket.photos.id
      TABLE_NAME   = aws_dynamodb_table.app.name
    }
  }
  depends_on = [aws_iam_role_policy.photos, aws_cloudwatch_log_group.photos]
}

resource "aws_lambda_function_event_invoke_config" "photos" {
  function_name                = aws_lambda_function.photos.function_name
  maximum_event_age_in_seconds = 3600
  maximum_retry_attempts       = 2
  destination_config {
    on_failure { destination = aws_sqs_queue.photo_failures.arn }
  }
}

resource "aws_lambda_permission" "photos_s3" {
  statement_id   = "AllowPhotoBucketEvents"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.photos.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.photos.arn
  source_account = var.aws_account_id
}

resource "aws_s3_bucket_notification" "photos" {
  bucket = aws_s3_bucket.photos.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.photos.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
  }
  depends_on = [aws_lambda_permission.photos_s3, aws_s3_bucket_versioning.photos, aws_lambda_function_event_invoke_config.photos]
}

# Runtime signing secret
resource "aws_secretsmanager_secret" "receipts" {
  name                    = "placeup/reservation-signing"
  description             = "Runtime HMAC key for PlaceUp course-project reservation confirmations."
  recovery_window_in_days = 7
}

ephemeral "aws_secretsmanager_random_password" "receipts" {
  password_length     = 64
  exclude_punctuation = true
}

resource "aws_secretsmanager_secret_version" "receipts" {
  secret_id                = aws_secretsmanager_secret.receipts.id
  secret_string_wo         = ephemeral.aws_secretsmanager_random_password.receipts.random_password
  secret_string_wo_version = var.receipt_key_revision
}

resource "aws_iam_role_policy" "api_receipts" {
  name = "placeup-reservation-signing-key"
  role = aws_iam_role.api.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.receipts.arn }]
  })
}

# Outputs
output "api_url" { value = aws_apigatewayv2_api.app.api_endpoint }
output "table_name" { value = aws_dynamodb_table.app.name }
output "photo_bucket" { value = aws_s3_bucket.photos.id }
output "photo_processor_function" { value = aws_lambda_function.photos.function_name }
output "receipt_secret_arn" { value = aws_secretsmanager_secret.receipts.arn }
