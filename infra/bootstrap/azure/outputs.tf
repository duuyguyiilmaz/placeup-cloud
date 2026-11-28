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
