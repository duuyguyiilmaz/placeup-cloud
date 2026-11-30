# Terraform and providers
terraform {
  required_version = ">= 1.17.0, < 2.0.0"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "= 5.14.0"
    }
    azuread = {
      source  = "hashicorp/azuread"
      version = "= 3.10.0"
    }
  }
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}

# Inputs
variable "tenant_id" {
  type        = string
  description = "Microsoft Entra tenant hosting the PlaceUp registrations."
}
variable "use_cli_auth" {
  type    = bool
  default = true
}
variable "application_owner_object_ids" {
  type        = set(string)
  default     = []
  description = "Stable human and deployment service-principal owners, used in both local and OIDC runs."
}

variable "subscription_id" {
  type        = string
  description = "Azure subscription hosting the frontend; must match the existing budgeted project account."
}

variable "hosting_location" {
  type        = string
  description = "Supported Static Web Apps region. Check subscription eligibility before applying."
  default     = "westeurope"
}

variable "resource_group_location" {
  type        = string
  description = "Resource-group metadata location, kept separate from the frontend hosting region."
  default     = "westeurope"
}

variable "redirect_uris" {
  type        = set(string)
  description = "Additional exact SPA callbacks, without URL fragments. The Azure hosting callback is added automatically."
  default     = ["http://localhost:5173/auth-redirect.html", "http://127.0.0.1:5173/auth-redirect.html"]
}

# Resources
provider "azuread" {
  tenant_id = var.tenant_id
  use_cli   = var.use_cli_auth
}

provider "azurerm" {
  subscription_id                 = var.subscription_id
  resource_provider_registrations = "none"
  features {}
}

data "azuread_client_config" "current" {}

locals {
  access_scope_id    = "0b482adc-156f-4d6f-805c-cc22d12ca1a9"
  application_owners = setunion(var.application_owner_object_ids, [data.azuread_client_config.current.object_id])
}

resource "azuread_application" "api" {
  display_name     = "PlaceUp API"
  owners           = local.application_owners
  sign_in_audience = "AzureADMyOrg"

  api {
    requested_access_token_version = 2
    oauth2_permission_scope {
      id                         = local.access_scope_id
      value                      = "access_as_user"
      type                       = "User"
      enabled                    = true
      admin_consent_display_name = "Use PlaceUp as the signed-in user"
      admin_consent_description  = "Read the signed-in user's PlaceUp profile and manage their reservations and photos."
      user_consent_display_name  = "Use your PlaceUp account"
      user_consent_description   = "Read your PlaceUp profile and manage your reservations and photos."
    }
  }

  lifecycle {
    ignore_changes = [identifier_uris]
  }
}

resource "azuread_application_identifier_uri" "api" {
  application_id = azuread_application.api.id
  identifier_uri = "api://${azuread_application.api.client_id}"
}

resource "azuread_service_principal" "api" {
  client_id = azuread_application.api.client_id
  owners    = local.application_owners
}

resource "azuread_application" "frontend" {
  display_name     = "PlaceUp Frontend"
  owners           = local.application_owners
  sign_in_audience = "AzureADMyOrg"

  single_page_application {
    redirect_uris = setunion(var.redirect_uris, ["https://${azurerm_static_web_app.frontend.default_host_name}/auth-redirect.html"])
  }

  required_resource_access {
    resource_app_id = azuread_application.api.client_id
    resource_access {
      id   = local.access_scope_id
      type = "Scope"
    }
  }

  depends_on = [azuread_application_identifier_uri.api]
}

resource "azuread_service_principal" "frontend" {
  client_id = azuread_application.frontend.client_id
  owners    = local.application_owners
}

resource "azuread_application_pre_authorized" "frontend" {
  application_id       = azuread_application.api.id
  authorized_client_id = azuread_application.frontend.client_id
  permission_ids       = [local.access_scope_id]
}

resource "azurerm_resource_provider_registration" "web" {
  name = "Microsoft.Web"
}

resource "azurerm_resource_group" "app" {
  name     = "rg-placeup-app"
  location = var.resource_group_location
  tags     = { project = "placeup", managed_by = "terraform" }
}

resource "azurerm_static_web_app" "frontend" {
  name                         = "placeup-frontend"
  resource_group_name          = azurerm_resource_group.app.name
  location                     = var.hosting_location
  sku_tier                     = "Free"
  sku_size                     = "Free"
  preview_environments_enabled = false
  tags                         = azurerm_resource_group.app.tags

  depends_on = [azurerm_resource_provider_registration.web]

  lifecycle {
    ignore_changes = [repository_branch, repository_url]
  }
}

# Outputs
output "tenant_id" { value = var.tenant_id }
output "frontend_client_id" { value = azuread_application.frontend.client_id }
output "api_client_id" { value = azuread_application.api.client_id }
output "api_scope" { value = "${azuread_application_identifier_uri.api.identifier_uri}/access_as_user" }
output "issuer" { value = "https://login.microsoftonline.com/${var.tenant_id}/v2.0" }
output "frontend_url" { value = "https://${azurerm_static_web_app.frontend.default_host_name}" }
output "frontend_name" { value = azurerm_static_web_app.frontend.name }
output "frontend_resource_group" { value = azurerm_resource_group.app.name }
