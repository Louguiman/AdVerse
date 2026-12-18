# ADVERSE — Master Implementation Plan (Production)

**Status:** Active execution plan  
**Last updated:** 2026-12-12  
**Rule:** Follow phases in order; do not skip Definition of Done gates. Update `docs/PROGRESS.md` after every completed slice.

## 0. Baseline (repo-verified)

### Done
- [x] Monorepo scaffold (pnpm workspaces + Turborepo), base TS config.
- [x] Local infra: Docker Compose Postgres (pgvector/pg17) + Redis.
- [x] TypeORM database package, snake-case naming, migrations-only (`synchronize:false`).
- [x] Foundation schema + RLS workspace context (`withWorkspaceContext`, `app.workspace_id` / `app.user_id`).
- [x] Auth: bootstrap/login/refresh/logout/me/switch-workspace, scrypt passwords, JWT access + hashed refresh sessions.
- [x] Workspace/portfolio/asset/domain APIs with workspace guard + RBAC permissions.
- [x] Opportunity Intelligence: sources/signals/topics/keywords/clusters/opportunities, evidence/reviews/estimates/competitors, scoring, transitions, launch proposal/launch.
- [x] Outbox events + BullMQ worker (multi-queue), mock/manual intelligence handlers, idempotent job dedupe keys.
- [x] Integration spec passing (API) + API/worker/database typechecks passing.

### Draft / In progress (must reconcile before extending)
- [~] Asset Factory draft: `1730000007000-CreateAssetFactory.ts`, `asset_theme/page/publication` entities, asset config/seo/content_plan/opportunity/theme fields, `resolve_published_asset(hostname)`.
- [~] Asset Factory API DTOs exist (`apps/api/src/modules/asset-factory/dto/*`); no module/service/controller yet.
- [ ] `apps/publisher` (public runtime) not created.
- [ ] `apps/control-center` not created.

### Not started
- [ ] Production CI/CD, env validation hardening, observability, secret manager wiring.
- [ ] Real external provider integrations.
- [ ] Agent Runtime (Module 04).
- [ ] Monetization & Revenue Engine (Module 05).
- [ ] Analytics & Portfolio Intelligence (Module 06).
- [ ] External Publisher Platform / Multi-Tenant SaaS.
- [ ] Infra/Security/Reliability production rollout (Module 07).

## 1. Non-Negotiable Rules

- **Authority boundaries:** NestJS API = authn/authz/policy/budget/approval source of truth. Workers/agent-runtime execute only authorized work. PostgreSQL = system of record. Redis/BullMQ = scheduling/delivery. Outbox = reliable domain events.
- **Tenancy/RLS:** every tenant-owned read/write is workspace-scoped (`withWorkspaceContext` + RLS + composite workspace FKs). No cross-domain direct DB access. Server resolves scope/permissions; never trust client/agent-supplied scope.
- **Schema/data:** TypeORM migrations only; additive/rollback-safe; no `synchronize:true`. Money = `numeric`/minor units + explicit currency code (never JS float). UTC timestamps. Immutable/versioned records for scores, prompts, agent/tool/policy defs, configs/publications, ledger entries.
- **Agent safety:** no raw DB/shell/prod credentials to agents/LLMs. Tool call pipeline = allowlist + schema validation + policy/RBAC/ownership/risk check + approval gate + server-built `AuthorizedToolContext` + idempotency key + redacted audit.
- **Async reliability:** idempotent jobs/consumers/webhooks; outbox claim/publish/mark-delivered; retry/backoff; DLQ + replay runbook; no blind replay of non-idempotent external side effects.
- **Security/compliance:** secrets in secret manager/env only; redact secrets/PII in logs/events/payloads; webhook signature verification; SSRF-safe provider allowlist; least-privilege DB/service roles.

## 2. Definition of Done (every slice)

- [ ] Build/typecheck/lint pass.
- [ ] Migration up on clean DB (and down/rollback strategy documented where applicable).
- [ ] Unit + integration tests added/updated.
- [ ] Cross-workspace denial test added/updated for tenant-owned surface.
- [ ] Idempotency/replay test added for async/webhook/job flows.
- [ ] Audit log + structured logs + metrics/traces added for sensitive/critical paths.
- [ ] Docs/runbook updated.
- [ ] Feature flag / rollout / rollback note recorded.

## 3. Target Architecture

- **Apps:** `api` (policy/business), `worker` (BullMQ), `agent-runtime` (LangGraph), `publisher` (public Next.js, read-only), `control-center` (internal Next.js), later `analytics-collector`.
- **Packages:** `database`, `contracts/shared`, `agent-contracts/domain/policy/toolkit/workflow-contracts`, `ai-gateway` + provider adapters, `analytics-contracts/sdk/metrics/query`, `monetization-contracts`.
- **Infra:** Postgres+pgvector, Redis, S3/R2, secret manager, OTEL/logs/errors, CI/CD, staging/prod, CDN/WAF/rate limiting, PITR backups.

## 4. Execution Phases

### Phase 0 — Foundation Hardening (P0, Sprints 0-1)
**Goal:** make current platform safe to extend.
- [ ] P0.1 Repo/CI: pin Node/pnpm; CI (install/build/typecheck/lint/test, Postgres+Redis services, clean-DB migration smoke, dep/secret scan); branch protection/CODEOWNERS.
- [ ] P0.2 Config/secrets: strict env schema validation (api/worker); DB roles (`migrator`,`app`,`worker`,`readonly`,`publisher_resolver`); secret-manager adapter; redaction.
- [ ] P0.3 API standards: error envelope, request/correlation IDs, pagination/sort/filter, idempotency-key for mutating POSTs, rate limits, helmet/CORS, `/health/live` `/health/ready`.
- [ ] P0.4 DB/RLS audit: verify tenant tables have workspace_id + composite FK + RLS + indexes; review `resolve_published_asset` privileges; additive fix migration.
- [ ] P0.5 Observability: pino JSON logs, OTEL traces/metrics, error reporting, BullMQ/DB metrics, alerts (5xx, queue lag, DLQ, DB saturation, auth failures).
- [ ] P0.6 Testing: split integration suites; fixtures; cross-workspace denial tests; outbox replay + worker idempotency tests.
**Exit:** CI green from clean DB; no cross-tenant leak; env/runbook documented.

### Phase 1 — Asset Factory (P0, Sprints 2-3)
**Goal:** ship internal “approved opportunity -> deployable digital property”.
- [ ] P1.1 Reconcile draft: review/finalize `1730000007000-CreateAssetFactory.ts` + entities; additive fixes only.
- [ ] P1.2 Schema extensions as needed: `asset_templates/capabilities/content_items/media_assets/seo_records/quality_checks/builds` (workspace-scoped/RLS/indexed). Keep one-active-publication constraint.
- [ ] P1.3 API module: template registry by `AssetType`; theme CRUD/apply (tokens/blueprint, no per-site fork); versioned asset config; page/content CRUD; SEO/quality checks; publish/unpublish/rollback.
- [ ] P1.4 Publish flow: `Draft->Configuring->QualityChecked->ReadyToPublish->Published/Paused/Archived`; validate quality+domain readiness; immutable snapshot (config+theme+pages+SEO/content plan); atomic active switch; outbox events.
- [ ] P1.5 Domains/deployments: primary-domain rules, verification/SSL status, deployment records (preview/staging/prod), rollback, health checks.
- [ ] P1.6 Media: S3/R2 signed upload, DB metadata, CDN URL, type/size constraints.
- [ ] P1.7 Tests: create-from-approved-opportunity, config versioning, publish, rollback, cross-workspace denial, resolver isolation.
**Exit:** approved opportunity -> configured asset -> published snapshot -> rollback works; audited.

### Phase 2 — Publisher Runtime (P0, Sprint 4)
**Goal:** independent public delivery, no control-center dependency.
- [ ] P2.1 Public read contract: `GET /public/site/resolve?host=` (rate-limited, cache headers, read-only resolver role; verified domain + active publication only).
- [ ] P2.2 `apps/publisher` (Next.js): resolves hostname -> renders snapshot by template/capabilities; ISR/cache; safe 404/maintenance; no DB writes; no control-center secrets/imports.
- [ ] P2.3 Templates: config-driven blocks for blog/magazine/directory/tool/portal/marketplace/knowledge-base.
- [ ] P2.4 SEO/runtime: sitemap/robots/metadata/canonical/schema from snapshot; Core Web Vitals budget; CDN.
**Exit:** verified host serves snapshot; unknown/unverified host 404; no tenant leak.

### Phase 3 — OI Hardening (P1, Sprint 5)
**Goal:** production-safe intelligence pipeline.
- [~] P3.1 Provider adapters: search trends/keywords/SERP-news/social interfaces; mock+real adapters; secret refs; per-provider quota/rate/cost caps; timeout/circuit breaker. Delivered: `serpapi-search` collect adapter behind registry (fixed allowlisted endpoint, env key, timeout, per-minute quota, circuit breaker, contract tests). Remaining: more provider types, secret-ref integration, and persisted/cost quota policy.
- [ ] P3.2 Data quality: evidence provenance/freshness/expiry/confidence; dedupe/import/export; source config validation.
- [ ] P3.3 Lifecycle/scoring: versioned scoring config; stale-data penalty; manual override w/ audit; strict status machine; launch only from approved proposal + permission + idempotency.
- [~] P3.4 Async ops: job cancel/retry/DLQ/progress; stuck-outbox reconciler (processed_at + worker/CLI replay of stale queued events); business-key idempotency partially covered by outbox/domain idempotency keys.
**Exit:** staging real-provider dry-run; deterministic/idempotent/audited.

### Phase 4 — Agent Runtime & Orchestration (P1, Sprints 6-14, Module 04)
**Goal:** supervised, reusable agent platform (agents reason/propose; API authorizes).
- [~] P4.1 Registry/contracts: `agent_definitions/versions/prompts/tool_definitions/model_policies/evaluations` + `agent-contracts`/`agent-domain`/`agent-policy` delivered (schema/RLS/API, validate/activate regression gate with min-score config, provider-driven eval run via AI Gateway, audit/outbox). Remaining: eval datasets/runner polish and richer regression suites.
- [~] P4.2 AI Gateway: `@adverse/ai-gateway` delivered (mock + OpenRouter adapters, capability registry/task routing, capable-only fallback, JSON-schema validation, timeout/retry/circuit breaker, redaction/tracing, BigInt micro-USD budget reserve/settle). Remaining: richer provider registry config, per-workspace/provider policy wiring, and agent-runtime model routing unification.
- [~] P4.3 Run engine: `agent_runs/steps/messages/evidence/usage` + `apps/agent-runtime` executor delivered; API create/list/get/cancel/retry (`202 Accepted` + polling), `agent-run-dispatch` worker, timeout/concurrency/budget guards, audit/outbox. Remaining: streaming/heartbeat ops metrics and stronger idempotency/lease semantics.
- [~] P4.4 Tool registry/authz: `agent_tool_calls` delivered with schema -> policy/RBAC/workspace/autonomy/risk gate, approval binding, redacted args/result, unique idempotency key, builtin read-only tools. Remaining: broader tool catalog and server-built scoped execution contexts per domain.
- [~] P4.5 LangGraph workflows: `workflow_definitions/runs/checkpoints` + `@adverse/agent-graph` delivered; workspace-scoped Postgres checkpointer for graph segments, refs-only state, cancel/deadline/node guards, durable wait nodes for agent-run/approval; discovery E2E covers agent-run wait -> approval wait -> approved resume -> success, and gated-tool run E2E asserts audit/cost. Discovery outcomes now materialize as evaluated opportunities with evidence/score refs, idempotent replay checkpoint, audit/outbox events, and no auto-approval/launch; Asset Factory handoff E2E is covered. Remaining: interrupt/resume-native approval waits and conditional/parallel/budget-aware graphs.
- [~] P4.6 Approvals: `agent_approvals/approval_events` delivered (request/approve/reject/cancel/expire-sweep, payload hash verification, execute approved tool, run/workflow resume hooks); workflow human-review hash normalization matches API decision-side verification, and gated-tool E2E covers run pause -> hash-bound approval -> tool execution -> durable resume -> audit/outbox/cost. Action-specific default expiry is applied for tool/workflow approvals (API default + runtime/workflow creation). Remaining: richer risk/expiry policy config and full always-approval coverage for high-risk ops.
- [~] P4.7 Memory/evidence: `agent_memory_items/versions/embeddings/sources/access_logs` delivered with scoped ingest/versioning/query/access logs, workspace/asset/sensitivity/expiry filtering, instruction exclusion, prompt-injection quarantine, shared local-hash embedding generation, and idempotent backfill CLI. Remaining: deeper untrusted-channel defenses beyond run input. Control Center Memory Explorer delivered in P4.9.
- [~] P4.8 Evals/budgets/ops: ops policy + daily usage endpoints and runtime/API kill switches/budgets delivered; eval records/run endpoint exists; activation enforces passing eval min-score gate; read-only usage reconciliation reports missing/zero/duplicate usage; missing usage costs are backfilled from AI Gateway rates; dry-run-first duplicate cleanup soft-deletes exact duplicates; scheduled approval-timeout sweep expires due approvals. Remaining: eval datasets/regression suites, prod metrics.
- [x] P4.9 Control Center Agent Ops: Agent Directory, Run Inspector, Workflow runs/templates, Approval Inbox, Cost Center, Memory Explorer, Evaluation Lab (polling first).
**E2E acceptance:** market-discovery workflow runs 3 agents -> assessment+evidence+scores stored -> approval requested -> authorized human approves exact action -> opportunity available to Asset Factory; full history/cost visible; no auto-provision/publish.

### Phase 5 — Monetization & Revenue Engine (P1, Sprints 15-21, Module 05)
**Goal:** measurable, attributable, compliant monetization.
- [ ] P5.1 Foundation: channels/profiles/assessments/providers/provider_accounts/channel_configurations (secret refs). Versioned scoring; recommendation != activation.
- [x] P5.2 Provider framework: raw payload + normalized monetization events stored (`monetization_events`), idempotent ingest/list API, signed webhook HMAC verification via env secret refs, provider adapter boundary with fetch contract, worker outbox processing + authorized reprocess, explicit stage-aware dispatch for every emitted `monetization.*` event, idempotent provider sync request lifecycle (`monetization_sync_runs`), policy-status decision models (`monetization_policy_decisions`) applied to placement status, and workspace-RLS attribution/posting/reconciliation queues (`monetization_attributions`) with idempotent worker handlers, audited money state transitions, and read-only reconciliation reports. Real provider credentials/provider-specific fetch implementations remain deployment/blocked work.
- [~] P5.3 Advertising MVP: placement model/policy status stored (`monetization_placements`), API CRUD, resolver excludes blocked placements and publisher renders consent-gated no-script slots; AdSense eligibility checks, consent-managed loader, and reporting units pending; no invalid traffic/click automation.
- [ ] P5.4 Affiliate MVP: programs/accounts/campaigns/links/clicks/conversions/commissions/payouts; redirect/click capture; webhook/API ingestion; pending/approved/reversed/paid; dedupe by provider tx id; disclosure.
- [ ] P5.5 Attribution + finance ledger: double-entry immutable ledger; decimal+currency; separate estimated/confirmed/approved/payable/paid/cash-received; explicit versioned cost allocation; profitability APIs (gross/net/direct/allocated/contribution/operating margin/cashflow/receivables).
- [ ] P5.6 Sponsorships & leads: advertisers/campaigns/placements/creatives/deliveries/invoices; leads/recipients/events with consent/validation/qualification/accept/reject/dispute/retention.
- [ ] P5.7 Billing/subscriptions/marketplace (phased): reusable billing (plans/prices/subscriptions/entitlements/usage/invoices/payments/refunds/events). Separate catalogs: property monetization vs ADVERSE SaaS billing. Marketplace via licensed provider flows only; **no custody/escrow/stored-value** without legal/regulatory approval.
**MVP exit:** profiles + ads/affiliate ingestion + attribution + ledger + expense/profitability + reconciliation; idempotent webhooks; auditable money mutations.

### Phase 6 — Analytics & Portfolio Intelligence (P2, Sprints 22-26, Module 06)
**Goal:** explain performance and drive decisions.
- [ ] P6.1 Foundation: versioned metric catalogue, source/connection/stream/schema registries, canonical event envelope, ingestion metadata/errors/jobs, permissions.
- [ ] P6.2 SDK + ingestion: `@adverse/analytics-sdk` (consent-aware, no PII/sensitive form values/secrets); collector validation/dedupe/rate-limit/schema versioning; Postgres aggregates first; add ClickHouse only at measured volume/latency threshold.
- [ ] P6.3 Integrations/reporting: Search Console + GA4 (optional), monetization/finance/ops feeds; asset/portfolio dashboards (audience/acquisition/search/content/revenue/financial/ops); consistent filters; no arbitrary SQL.
- [ ] P6.4 Intelligence: asset performance score (components+confidence+data completeness), evidence-backed lifecycle states, content performance/refresh candidates, anomaly rules/alerts/investigations, statistical forecasts (conservative/base/optimistic, stored assumptions/outcomes).
- [ ] P6.5 Experiments/decision loop: controlled A/B tests (hypothesis/sample/guardrails), recommendation records (evidence/impact/confidence/approval), execution/outcome tracking; agent-assisted, human-approved actions.
**Exit:** sampled-source reconciliation; deduped actionable alerts; forecasts labeled estimates; evidence-backed auditable recommendations.

### Phase 7 — External Publisher Platform & SaaS (P2, Sprints 27-30)
**Goal:** safe multi-tenant commercial product.
- [ ] P7.1 Tenant productization: org/workspace onboarding, invitations/roles, plans/quotas/rate limits, feature flags, admin console/support.
- [ ] P7.2 SaaS billing: subscriptions (eligible provider), invoices/usage limits/dunning; separate from property monetization.
- [ ] P7.3 Developer platform: scoped hashed API keys, OAuth/OIDC where needed, signed webhooks (replay protection/retry/redelivery), OpenAPI/versioned API/SDK/MCP with same authz.
- [ ] P7.4 Isolation/compliance: tenant isolation pen test, RLS verification, data export/delete, audit export, retention controls, SLO/on-call/DR restore drills.
**Exit:** two isolated external tenants run end-to-end with billing/limits; no data crossover.

### Phase 8 — Infrastructure, Security & Reliability (P0 parallel, finalize before external beta)
- [ ] P8.1 Infra: env topology (dev/staging/prod), Docker images, IaC, Cloudflare DNS/WAF/CDN/TLS, managed Postgres/Redis/object storage, autoscaling.
- [ ] P8.2 CI/CD: build/test/scan/migrate/deploy pipeline; blue-green/canary; rollback; migration gate.
- [ ] P8.3 Security: threat model, SAST/dep/secret scans, pentest, least-privilege IAM, key rotation, audit logs, backup encryption, incident response.
- [ ] P8.4 Reliability: PITR backups + restore drills, DLQ/replay runbooks, health checks, SLOs, on-call alerts, capacity/load tests.
- [ ] P8.5 Compliance: consent/retention/deletion, jurisdiction-configurable ad/affiliate/tax/payment rules; legal review before regulated payment/custody/marketplace.

## 5. Key Decisions to Freeze

1. Approve/refactor uncommitted Asset Factory draft migration before adding dependent migrations.
2. AI Gateway as package first; extract to service when scaling requires.
3. First real OI provider/market/credentials for staging dry-run.
4. Publisher v1 = config-driven blocks/Next templates (no per-site forks/custom code).
5. Stay on Postgres aggregates for analytics until measured threshold justifies ClickHouse.
6. Mali/UEMOA payment provider(s) and legal position for payouts/marketplace before P5.7.
7. Control Center starts minimal internal ops UI (Phase 1-2), expands in Phases 4-6.

## 6. Immediate Next 10 Actions

1. P0.1: add CI + env schema validation + health/readiness + request IDs.
2. P1.1: audit/fix draft Asset Factory migration/entities; add clean-DB migration smoke test.
3. P1.3: implement `asset-factory` Nest module (themes/pages/config/version/publish/rollback) on existing DTOs.
4. P1.7: add Asset Factory integration tests (publish/rollback/cross-workspace/resolver isolation).
5. P2.1: add public resolve endpoint + publisher resolver role/privilege tests.
6. P2.2: scaffold `apps/publisher` (Next.js) to render active snapshot by hostname.
7. P3.1/P3.4: harden OI provider-adapter interface + DLQ/idempotency/cross-workspace tests.
8. P4.1: create `agent-contracts`/`agent-domain` + Agent Registry migration/API (feature-flagged).
9. P4.2: implement AI Gateway package (mock + one real adapter) with budget/routing guards.
10. P4.5/P4.6: complete Agent Runtime E2E acceptance workflow before Monetization MVP (discovery wait/approval E2E done; outcome/Asset Factory handoff, audit/cost, and gated-tool approval path remaining).
