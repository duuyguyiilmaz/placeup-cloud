# Both cloud stacks use separate state keys in the private Azure state container.
terraform {
  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
  }
}
