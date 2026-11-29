resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "github" {
  name                 = "placeup-github-deploy"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = { StringEquals = {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        "token.actions.githubusercontent.com:sub" = local.subjects
      } }
    }]
  })
}

resource "aws_iam_role_policy" "github" {
  name = "placeup-application-deployment"
  role = aws_iam_role.github.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["iam:GetRole", "iam:CreateRole", "iam:UpdateRole", "iam:UpdateAssumeRolePolicy", "iam:DeleteRole", "iam:TagRole", "iam:UntagRole", "iam:GetRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole"]
        Resource = ["arn:aws:iam::${var.aws_account_id}:role/placeup-api-runtime", "arn:aws:iam::${var.aws_account_id}:role/placeup-photo-processor-runtime"]
      },
      {
        Effect    = "Allow", Action = ["iam:PassRole"]
        Resource  = ["arn:aws:iam::${var.aws_account_id}:role/placeup-api-runtime", "arn:aws:iam::${var.aws_account_id}:role/placeup-photo-processor-runtime"]
        Condition = { StringEquals = { "iam:PassedToService" = "lambda.amazonaws.com" } }
      },
      { Effect = "Allow", Action = ["lambda:*"], Resource = "arn:aws:lambda:${var.region}:${var.aws_account_id}:function:placeup-*" },
      { Effect = "Allow", Action = ["dynamodb:*"], Resource = "arn:aws:dynamodb:${var.region}:${var.aws_account_id}:table/placeup-app" },
      {
        Effect   = "Allow", Action = ["apigateway:GET", "apigateway:POST", "apigateway:PUT", "apigateway:PATCH", "apigateway:DELETE"]
        Resource = ["arn:aws:apigateway:${var.region}::/apis/${var.api_gateway_id}", "arn:aws:apigateway:${var.region}::/apis/${var.api_gateway_id}/*", "arn:aws:apigateway:${var.region}::/tags/*"]
      },
      {
        Effect   = "Allow", Action = ["s3:*"]
        Resource = ["arn:aws:s3:::placeup-photos-${var.aws_account_id}-${var.region}", "arn:aws:s3:::placeup-photos-${var.aws_account_id}-${var.region}/*"]
      },
      {
        Effect   = "Allow", Action = ["logs:CreateLogGroup", "logs:DeleteLogGroup", "logs:ListTagsForResource", "logs:TagResource", "logs:UntagResource", "logs:PutRetentionPolicy", "logs:DeleteRetentionPolicy"]
        Resource = ["arn:aws:logs:${var.region}:${var.aws_account_id}:log-group:/aws/lambda/placeup-*", "arn:aws:logs:${var.region}:${var.aws_account_id}:log-group:/aws/lambda/placeup-*:*"]
      },
      { Effect = "Allow", Action = ["logs:DescribeLogGroups", "secretsmanager:GetRandomPassword"], Resource = "*" },
      { Effect = "Allow", Action = ["sqs:*"], Resource = "arn:aws:sqs:${var.region}:${var.aws_account_id}:placeup-*" },
      {
        Effect   = "Allow"
        Action   = ["secretsmanager:CreateSecret", "secretsmanager:DescribeSecret", "secretsmanager:GetResourcePolicy", "secretsmanager:GetSecretValue", "secretsmanager:ListSecretVersionIds", "secretsmanager:PutSecretValue", "secretsmanager:UpdateSecret", "secretsmanager:TagResource", "secretsmanager:UntagResource", "secretsmanager:DeleteSecret", "secretsmanager:RestoreSecret", "secretsmanager:UpdateSecretVersionStage"]
        Resource = "arn:aws:secretsmanager:${var.region}:${var.aws_account_id}:secret:placeup/*"
      }
    ]
  })
}
