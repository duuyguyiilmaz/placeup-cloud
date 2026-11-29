variable "tenant_id" { type = string }
variable "subscription_id" { type = string }
variable "aws_account_id" { type = string }
variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "state_storage_account" { type = string }
variable "state_resource_group" {
  type    = string
  default = "rg-placeup-tfstate"
}
variable "application_resource_group" {
  type    = string
  default = "rg-placeup-app"
}
variable "github_repository_id" { type = string }
variable "api_gateway_id" {
  type        = string
  description = "Existing project API ID; the deployment role is scoped to this HTTP API."
}
variable "github_actor_ids" {
  type        = set(string)
  description = "Explicit immutable GitHub user IDs allowed to request cloud credentials."
  validation {
    condition     = length(var.github_actor_ids) > 0 && alltrue([for id in var.github_actor_ids : can(regex("^[0-9]+$", id))])
    error_message = "Supply at least one numeric, immutable GitHub actor ID."
  }
}

locals {
  subscription_scope = "/subscriptions/${var.subscription_id}"
  application_scope  = "${local.subscription_scope}/resourceGroups/${var.application_resource_group}"
  state_scope        = "${local.subscription_scope}/resourceGroups/${var.state_resource_group}/providers/Microsoft.Storage/storageAccounts/${var.state_storage_account}/blobServices/default/containers/tfstate"
  subjects = toset(flatten([for actor in var.github_actor_ids : [
    "repository_id:${var.github_repository_id}:actor_id:${actor}:ref:refs/heads/main",
    "repository_id:${var.github_repository_id}:actor_id:${actor}:pull_request"
  ]]))
}
