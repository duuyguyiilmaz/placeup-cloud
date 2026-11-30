# Terraform and providers
terraform {
  required_version = ">= 1.17.0, < 2.0.0"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "= 6.74.0" }
    azuread = { source = "hashicorp/azuread", version = "= 3.10.0" }
    azurerm = { source = "hashicorp/azurerm", version = "= 5.14.0" }
  }
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}

provider "azuread" {
  tenant_id = var.tenant_id
  use_cli   = true
}
provider "azurerm" {
  subscription_id                 = var.subscription_id
  resource_provider_registrations = "none"
  features {}
}
provider "aws" {
  region              = var.region
  allowed_account_ids = [var.aws_account_id]
  default_tags { tags = { project = "placeup", managed_by = "terraform" } }
}

# Inputs
variable "tenant_id" { type = string }
variable "subscription_id" { type = string }
variable "aws_account_id" { type = string }
variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "state_storage_account" { type = string }
variable "state_resource_group" {
  type    = string
  default = "rg-placeup-tfstate"
}
variable "application_resource_group" {
  type    = string
  default = "rg-placeup-app"
}
variable "github_repository_id" { type = string }
variable "api_gateway_id" {
  type        = string
  description = "Existing project API ID; the deployment role is scoped to this HTTP API."
}
variable "github_actor_ids" {
  type        = set(string)
  description = "Explicit immutable GitHub user IDs allowed to request cloud credentials."
  validation {
    condition     = length(var.github_actor_ids) > 0 && alltrue([for id in var.github_actor_ids : can(regex("^[0-9]+$", id))])
    error_message = "Supply at least one numeric, immutable GitHub actor ID."
  }
}

locals {
  subscription_scope = "/subscriptions/${var.subscription_id}"
  application_scope  = "${local.subscription_scope}/resourceGroups/${var.application_resource_group}"
  state_scope        = "${local.subscription_scope}/resourceGroups/${var.state_resource_group}/providers/Microsoft.Storage/storageAccounts/${var.state_storage_account}/blobServices/default/containers/tfstate"
  subjects = toset(flatten([for actor in var.github_actor_ids : [
    "repository_id:${var.github_repository_id}:actor_id:${actor}:ref:refs/heads/main",
    "repository_id:${var.github_repository_id}:actor_id:${actor}:pull_request"
  ]]))
}

# Azure deployment identity
data "azuread_client_config" "bootstrap" {}
data "azuread_service_principal" "graph" {
  client_id = "00000003-0000-0000-c000-000000000000"
}

resource "azuread_application" "github" {
  display_name = "PlaceUp GitHub deployment"
  owners       = [data.azuread_client_config.bootstrap.object_id]
  required_resource_access {
    resource_app_id = data.azuread_service_principal.graph.client_id
    resource_access {
      id   = data.azuread_service_principal.graph.app_role_ids["Application.ReadWrite.OwnedBy"]
      type = "Role"
    }
  }
}
resource "azuread_service_principal" "github" {
  client_id = azuread_application.github.client_id
  owners    = [data.azuread_client_config.bootstrap.object_id]
}
resource "azuread_app_role_assignment" "owned_applications" {
  app_role_id         = data.azuread_service_principal.graph.app_role_ids["Application.ReadWrite.OwnedBy"]
  principal_object_id = azuread_service_principal.github.object_id
  resource_object_id  = data.azuread_service_principal.graph.object_id
}
resource "azuread_application_federated_identity_credential" "github" {
  for_each       = local.subjects
  application_id = azuread_application.github.id
  display_name   = "github-${substr(sha256(each.value), 0, 16)}"
  audiences      = ["api://AzureADTokenExchange"]
  issuer         = "https://token.actions.githubusercontent.com"
  subject        = each.value
}
resource "azurerm_role_assignment" "state" {
  scope                = local.state_scope
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azuread_service_principal.github.object_id
}
resource "azurerm_role_assignment" "application" {
  scope                = local.application_scope
  role_definition_name = "Contributor"
  principal_id         = azuread_service_principal.github.object_id
}
resource "azurerm_role_definition" "provider_reader" {
  name        = "PlaceUpProviderMetadataReader"
  scope       = local.subscription_scope
  description = "Read provider registration metadata without subscription-wide write access."
  permissions { actions = ["Microsoft.Resources/subscriptions/providers/read"] }
  assignable_scopes = [local.subscription_scope]
}
resource "azurerm_role_assignment" "provider_reader" {
  scope              = local.subscription_scope
  role_definition_id = azurerm_role_definition.provider_reader.role_definition_resource_id
  principal_id       = azuread_service_principal.github.object_id
}

# AWS deployment identity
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

# Outputs
output "azure_client_id" { value = azuread_application.github.client_id }
output "azure_principal_id" { value = azuread_service_principal.github.object_id }
output "bootstrap_owner_id" { value = data.azuread_client_config.bootstrap.object_id }
output "aws_role_arn" { value = aws_iam_role.github.arn }
output "trusted_subjects" { value = local.subjects }
