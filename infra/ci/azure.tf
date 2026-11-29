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
