variable "subscription_id" {
  type        = string
  description = "The Azure subscription selected and verified during bootstrap."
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
  type        = number
  default     = 5
  description = "Monthly alert amount in the subscription billing currency; verify USD after creation."
  validation {
    condition     = var.budget_amount > 0 && var.budget_amount <= 30
    error_message = "The project budget must be greater than zero and no more than 30."
  }
}

variable "budget_start_date" {
  type        = string
  description = "First day of the current month, for example 2026-11-01T00:00:00Z."
  validation {
    condition     = can(regex("^[0-9]{4}-[0-9]{2}-01T00:00:00Z$", var.budget_start_date))
    error_message = "Use the first day of the month in UTC RFC3339 format."
  }
}

variable "location" {
  type    = string
  default = "westeurope"
}

variable "storage_location" {
  type        = string
  default     = null
  nullable    = true
  description = "A verified region accepting storage for this subscription. Separate from resource-group metadata location."
  validation {
    condition     = !var.enable_remote_state || var.storage_location != null
    error_message = "Choose a verified eligible storage_location before enabling remote state. West Europe rejected this new subscription."
  }
}

variable "enable_remote_state" {
  type        = bool
  default     = true
  description = "Temporarily false for the initial budget-only apply; keep true after bootstrap."
}
