variable "cloudflare_api_token" {
  type      = string
  sensitive = true
}

variable "cloudflare_account_id" {
  type = string
}

variable "cloudflare_zone_id" {
  type = string
}

variable "app_domain" {
  type = string
}

variable "api_domain" {
  type = string
}

variable "publisher_domain" {
  type = string
}

variable "api_origin" {
  type = string
}

variable "publisher_origin" {
  type = string
}

variable "control_center_origin" {
  type = string
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production"
  }
}

variable "managed_postgres_plan" {
  type    = string
  default = ""
}

variable "managed_redis_plan" {
  type    = string
  default = ""
}

variable "object_storage_bucket" {
  type    = string
  default = ""
}
