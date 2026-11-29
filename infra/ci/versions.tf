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
