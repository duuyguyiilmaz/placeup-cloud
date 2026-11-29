variable "aws_account_id" {
  type        = string
  description = "Expected AWS account, to prevent deployment into another account."
}
variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "entra_tenant_id" { type = string }
variable "entra_api_client_id" { type = string }
variable "entra_frontend_client_id" { type = string }
variable "receipt_key_revision" {
  type        = number
  default     = 1
  description = "Increment to rotate the generated, write-only reservation-signing key. The generated key is not stored in Terraform state or plans."
  validation {
    condition     = var.receipt_key_revision >= 1 && floor(var.receipt_key_revision) == var.receipt_key_revision
    error_message = "Use a positive integer signing-key revision."
  }
}
variable "cors_origins" {
  type    = set(string)
  default = ["http://localhost:5173", "http://127.0.0.1:5173"]
}
