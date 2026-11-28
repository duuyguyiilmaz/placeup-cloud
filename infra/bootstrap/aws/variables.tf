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
