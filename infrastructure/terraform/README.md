# ADVERSE Terraform (P8.1 baseline)

This is a baseline IaC slice for Cloudflare edge configuration. It is not applied automatically.

## Scope

- CNAME records for control center, API, and publisher hostnames.
- Zone TLS/HTTPS hardening settings.
- Managed WAF ruleset attachment.
- Baseline auth rate limit in `simulate` mode (switch to `ban`/`block` after staging validation).
- Variables documenting managed Postgres, Redis, and object storage selections.

Managed Postgres/Redis/object storage are represented as required environment selections here because the provider/account is not fixed in-repo. When the target cloud is selected, add provider modules/resources and keep the same variable contract.

## Usage

```bash
cd infrastructure/terraform
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform validate
terraform plan
```

Apply only with reviewed production/staging credentials and change control.
