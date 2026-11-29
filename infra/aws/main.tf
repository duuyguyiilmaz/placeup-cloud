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
