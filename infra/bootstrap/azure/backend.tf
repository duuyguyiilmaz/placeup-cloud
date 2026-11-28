# Created by this stack after the two budget alerts exist. See ../README.md.
terraform {
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}
