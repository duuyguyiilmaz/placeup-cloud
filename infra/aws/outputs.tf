output "api_url" { value = aws_apigatewayv2_api.app.api_endpoint }
output "table_name" { value = aws_dynamodb_table.app.name }
output "photo_bucket" { value = aws_s3_bucket.photos.id }
output "photo_processor_function" { value = aws_lambda_function.photos.function_name }
output "receipt_secret_arn" { value = aws_secretsmanager_secret.receipts.arn }
