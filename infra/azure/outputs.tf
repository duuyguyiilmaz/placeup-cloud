output "tenant_id" { value = var.tenant_id }
output "frontend_client_id" { value = azuread_application.frontend.client_id }
output "api_client_id" { value = azuread_application.api.client_id }
output "api_scope" { value = "${azuread_application_identifier_uri.api.identifier_uri}/access_as_user" }
output "issuer" { value = "https://login.microsoftonline.com/${var.tenant_id}/v2.0" }
output "frontend_url" { value = "https://${azurerm_static_web_app.frontend.default_host_name}" }
output "frontend_name" { value = azurerm_static_web_app.frontend.name }
output "frontend_resource_group" { value = azurerm_resource_group.app.name }
