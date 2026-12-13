# ADVERSE Foundation Database (v0.1)

## Scope
- Identity: `users`, `auth_identities`, `auth_sessions`
- Tenancy/RBAC: `workspaces`, `workspace_roles`, `workspace_members`
- Portfolio: `portfolios`, `assets`, `domains`, `asset_configs`, `deployments`
- Integrations/audit/events: `integrations`, `audit_logs`, `outbox_events`
- Opportunity Intelligence: `signal_sources`, `signals`, `topics`, `keywords`, `keyword_metrics`, `keyword_clusters`, `keyword_cluster_items`, `opportunities`, `opportunity_scores`, `opportunity_evidence`, `competitor_observations`, `opportunity_reviews`
- Agent Registry: `agent_definitions`, `agent_versions`, `agent_prompts`, `agent_tool_definitions`, `agent_model_policies`, `agent_evaluations`

## Guardrails
- Tenant isolation enforced by app authz + composite FKs + PostgreSQL RLS (`app.workspace_id` transaction-local).
- Migrations are authoritative; `synchronize` is disabled.
- Financial/metric decimal values use `numeric` (never JS float math).
- Secrets stored as references (`secret_reference`), not raw credentials.
- Outbox uses at-least-once delivery; consumers must be idempotent.

## Run
- `docker compose -f infrastructure/compose/docker-compose.yml up -d`
- `pnpm --filter @adverse/database migration:run`
