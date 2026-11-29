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
