output "api_hostname" {
  value = cloudflare_record.api.hostname
}

output "app_hostname" {
  value = cloudflare_record.app.hostname
}

output "publisher_hostname" {
  value = cloudflare_record.publisher.hostname
}

output "managed_postgres_plan" {
  value = var.managed_postgres_plan
}

output "managed_redis_plan" {
  value = var.managed_redis_plan
}

output "object_storage_bucket" {
  value = var.object_storage_bucket
}
