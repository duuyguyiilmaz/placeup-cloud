# Terraform and providers
terraform {
  required_version = ">= 1.17.0, < 2.0.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "= 6.74.0"
    }
  }
}

# Remote state
# Both cloud stacks use separate state keys in the private Azure state container.
terraform {
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}

# Inputs
variable "aws_account_id" {
  type        = string
  description = "The AWS account ID verified using STS before bootstrap."
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Use a 12-digit AWS account ID."
  }
}

variable "notification_email" {
  type        = string
  sensitive   = true
  description = "The account holder's chosen budget notification address."
  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.notification_email))
    error_message = "Provide a valid notification email address."
  }
}

variable "budget_amount" {
  type    = number
  default = 5
  validation {
    condition     = var.budget_amount > 0 && var.budget_amount <= 30
    error_message = "The project budget must be greater than zero and no more than 30 USD."
  }
}

# Resources
provider "aws" {
  region              = "us-east-1"
  allowed_account_ids = [var.aws_account_id]
  default_tags {
    tags = { project = "placeup", managed_by = "terraform" }
  }
}

resource "aws_budgets_budget" "project" {
  name         = "placeup-monthly-budget"
  account_id   = var.aws_account_id
  budget_type  = "COST"
  limit_amount = tostring(var.budget_amount)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Track service spend before free credits/refunds hide the underlying usage.
  cost_types {
    include_credit = false
    include_refund = false
    use_blended    = false
  }

  dynamic "notification" {
    for_each = {
      early_warning = { threshold = 80, type = "ACTUAL" }
      budget_limit  = { threshold = 100, type = "ACTUAL" }
      forecast      = { threshold = 100, type = "FORECASTED" }
    }
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value.threshold
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value.type
      subscriber_email_addresses = [var.notification_email]
    }
  }
}

# Outputs
output "budget_id" {
  value = aws_budgets_budget.project.id
}

output "budget_name" {
  value = aws_budgets_budget.project.name
}
