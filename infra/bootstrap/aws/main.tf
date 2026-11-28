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
