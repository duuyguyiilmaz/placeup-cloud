# Terraform and providers
terraform {
  required_version = ">= 1.17.0, < 2.0.0"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "= 5.14.0"
    }
  }
}

# Remote state
# Created by this stack after the two budget alerts exist. See ../README.md.
terraform {
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}

# Inputs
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
    error_message = "Choose a verified eligible storage_location before enabling remote state."
  }
}

variable "enable_remote_state" {
  type        = bool
  default     = true
  description = "Temporarily false for the initial budget-only apply; keep true after bootstrap."
}

# Resources
provider "azurerm" {
  subscription_id                 = var.subscription_id
  resource_provider_registrations = "none"
  storage_use_azuread             = true
  features {}
}

data "azurerm_client_config" "current" {}

resource "azurerm_consumption_budget_subscription" "project" {
  name            = "placeup-monthly-budget"
  subscription_id = "/subscriptions/${var.subscription_id}"
  amount          = var.budget_amount
  time_grain      = "Monthly"

  time_period {
    start_date = var.budget_start_date
  }

  dynamic "notification" {
    for_each = {
      early_warning = { threshold = 80, type = "Actual" }
      budget_limit  = { threshold = 100, type = "Actual" }
      forecast      = { threshold = 100, type = "Forecasted" }
    }
    content {
      enabled        = true
      threshold      = notification.value.threshold
      operator       = "GreaterThanOrEqualTo"
      threshold_type = notification.value.type
      contact_emails = [var.notification_email]
    }
  }
}

resource "azurerm_resource_group" "state" {
  count    = var.enable_remote_state ? 1 : 0
  name     = "rg-placeup-tfstate"
  location = var.location
  tags     = { project = "placeup", managed_by = "terraform", purpose = "terraform-state" }

  depends_on = [azurerm_consumption_budget_subscription.project]
}

resource "azurerm_resource_provider_registration" "storage" {
  count = var.enable_remote_state ? 1 : 0
  name  = "Microsoft.Storage"

  depends_on = [azurerm_consumption_budget_subscription.project]
}

resource "azurerm_storage_account" "state" {
  count                           = var.enable_remote_state ? 1 : 0
  name                            = "stplaceup${substr(replace(var.subscription_id, "-", ""), 0, 12)}"
  resource_group_name             = azurerm_resource_group.state[0].name
  location                        = var.storage_location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  account_kind                    = "StorageV2"
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false
  https_traffic_only_enabled      = true
  min_tls_version                 = "TLS1_2"
  tags                            = azurerm_resource_group.state[0].tags

  depends_on = [azurerm_resource_provider_registration.storage]

  blob_properties {
    versioning_enabled = true
    delete_retention_policy { days = 7 }
    container_delete_retention_policy { days = 7 }
  }
}

resource "azurerm_role_assignment" "state_writer" {
  count                = var.enable_remote_state ? 1 : 0
  scope                = azurerm_storage_account.state[0].id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_storage_container" "state" {
  count                 = var.enable_remote_state ? 1 : 0
  name                  = "tfstate"
  storage_account_id    = azurerm_storage_account.state[0].id
  container_access_type = "private"

  depends_on = [azurerm_role_assignment.state_writer]
}

# Outputs
output "budget_id" {
  value = azurerm_consumption_budget_subscription.project.id
}

output "state_storage_account" {
  value = try(azurerm_storage_account.state[0].name, null)
}

output "state_container" {
  value = try(azurerm_storage_container.state[0].name, null)
}

output "state_resource_group" {
  value = try(azurerm_resource_group.state[0].name, null)
}
