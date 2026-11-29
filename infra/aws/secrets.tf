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
