output "azure_client_id" { value = azuread_application.github.client_id }
output "azure_principal_id" { value = azuread_service_principal.github.object_id }
output "bootstrap_owner_id" { value = data.azuread_client_config.bootstrap.object_id }
output "aws_role_arn" { value = aws_iam_role.github.arn }
output "trusted_subjects" { value = local.subjects }
