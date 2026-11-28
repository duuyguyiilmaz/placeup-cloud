# Example only. Keep real inputs in an ignored local tfvars file.
subscription_id     = "00000000-0000-0000-0000-000000000000"
notification_email  = "alerts@example.com"
budget_amount       = 5
budget_start_date   = "2026-11-01T00:00:00Z"
enable_remote_state = true
# Resource-group metadata location can differ from the storage region.
location         = "westeurope"
storage_location = "northeurope"
