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
