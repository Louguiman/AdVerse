provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

resource "cloudflare_record" "api" {
  zone_id = var.cloudflare_zone_id
  name    = var.api_domain
  content = var.api_origin
  type    = "CNAME"
  proxied = true
  ttl     = 1
  comment = "ADVERSE ${var.environment} API origin"
}

resource "cloudflare_record" "app" {
  zone_id = var.cloudflare_zone_id
  name    = var.app_domain
  content = var.control_center_origin
  type    = "CNAME"
  proxied = true
  ttl     = 1
  comment = "ADVERSE ${var.environment} control center origin"
}

resource "cloudflare_record" "publisher" {
  zone_id = var.cloudflare_zone_id
  name    = var.publisher_domain
  content = var.publisher_origin
  type    = "CNAME"
  proxied = true
  ttl     = 1
  comment = "ADVERSE ${var.environment} publisher origin"
}

resource "cloudflare_zone_settings_override" "zone" {
  zone_id = var.cloudflare_zone_id
  settings {
    always_use_https         = "on"
    automatic_https_rewrites = "on"
    brotli                   = "on"
    min_tls_version          = "1.2"
    ssl                      = "strict"
    tls_1_3                  = "on"
  }
}

resource "cloudflare_rate_limit" "api_auth" {
  zone_id   = var.cloudflare_zone_id
  threshold = 60
  period    = 60
  match {
    request {
      url_pattern = "${var.api_domain}/api/v1/auth/*"
      schemes     = ["HTTPS"]
      methods     = ["POST", "PUT", "PATCH", "DELETE"]
    }
  }
  action {
    mode    = "simulate"
    timeout = 60
  }
  disabled    = false
  description = "ADVERSE ${var.environment} auth rate limit baseline"
}

resource "cloudflare_ruleset" "waf_managed" {
  zone_id     = var.cloudflare_zone_id
  name        = "adverse-${var.environment}-waf"
  description = "Managed WAF baseline for ADVERSE ${var.environment}"
  kind        = "zone"
  phase       = "http_request_firewall_managed"

  rules {
    action      = "execute"
    expression  = "true"
    description = "Cloudflare managed ruleset"
    enabled     = true
    execute {
      id = "efb7b8c949ac4650a09736fc376e9aee"
    }
  }
}
