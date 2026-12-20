# ADVERSE — Progress Tracker

**Last updated:** 2026-12-20
**Source of truth:** `docs/IMPLEMENTATION_PLAN.md` (follow in order).

## Status Legend
- `[x]` done
- `[~]` in progress / draft
- `[ ]` not started
- `[!]` blocked

## Overall Progress
- **Current phase:** Phase 7 — External Publisher Platform & SaaS (P7.1 tenant productization next; Phase 6 complete)
- **Overall completion (rough):** 62% (foundation + OI MVP + Asset Factory + Publisher MVP + Agent Runtime foundations + monetization ingestion/webhook/placement/policy/attribution/posting/reconciliation + advertising eligibility/consent/reporting + affiliate programs/links/conversions/commissions/payouts + immutable finance ledger/recognition/cost allocation/profitability + analytics registries/canonical events/ingestion jobs/consent-aware SDK/Postgres aggregates/dashboard feeds/intelligence/experiments and human-approved recommendation decision loop complete)

## Latest Update (2026-12-20)
- [x] P6.5 experiments/decision loop completion: added workspace-RLS experiment/assignment/event and recommendation/approval/execution/outcome registries (`1730000019500`), scoped experiment lifecycle/assignment/event/results APIs, evidence-backed recommendation proposal/decision/execute/outcome APIs with audit/outbox, and idempotent worker handling for `analytics.recommendation_execution_requested`; integration/API/worker/queue coverage passes.
- [x] P6.4 intelligence completion: added workspace-RLS versioned asset performance scores with weighted components/confidence/data completeness, evidence-backed lifecycle transitions, anomaly/refresh-candidate detection, investigation workflow, conservative/base/optimistic forecasts with stored assumptions and outcome recording (`1730000019400`), plus integration/worker coverage.
- [x] P6.3 integrations/reporting completion: added workspace-RLS report snapshot and external report-run registries (`1730000019300`), asset/portfolio dashboards with consistent window/currency/feed filters, predefined audience/acquisition/search/content/revenue/financial/ops feeds (no arbitrary SQL), cached snapshots, deduped optional external feed runs, adapter-pending worker lifecycle, and integration/worker coverage.
- [x] P6.2 SDK + ingestion completion: added consent-aware `@adverse/analytics-sdk` with payload allowlisting/sensitive-field stripping, event dedupe and batching, collector API with schema-version validation, consent checks, DB-backed per-source rate limiting (`1730000019200`) and dedupe, plus Postgres hourly aggregates maintained by the worker with aggregate query APIs and SDK/integration/worker coverage.
- [x] P6.1 analytics foundation completion: added workspace-RLS versioned metric catalogue, source/connection/stream/schema registries (`1730000019000`), canonical consent-aware event envelopes with sensitive-field rejection and dedupe, ingestion jobs/errors, analytics permissions (`1730000019100`), scoped APIs, and idempotent worker processing/queue routing with integration/worker coverage.
- [x] P5.5 attribution + finance ledger completion: added workspace-RLS finance accounts, double-entry transactions/entries, immutable append-only entry/recognition/cost-allocation guards (`1730000018000`), finance permissions, revenue recognition lifecycle events (estimated/confirmed/approved/payable/paid/cash-received), versioned approved cost allocations, decimal+currency profitability APIs (gross/net/direct/allocated/contribution/operating margin/cashflow/receivables), and idempotent monetization posting -> ledger worker coverage.
- [x] P5.4 affiliate MVP completion: added workspace-RLS affiliate programs/accounts/campaigns/links/clicks/conversions/commissions/payouts (`1730000017900`), scoped APIs, public redirect click capture, signed webhook/API ingestion with provider-tx dedupe, decimal-safe commission calculation, pending/approved/reversed/paid settlement requests applied idempotently by the worker, resolver disclosure data, publisher disclosure rendering, and integration/worker/e2e coverage.
- [x] P5.3 advertising MVP completion: added `reporting_unit` to placements (`1730000017800`) and public resolver, `POST /monetization/placements/:placementId/eligibility` with audited AdSense checks and optional policy decision application, consent-managed publisher loader with user-initiated opt-in, reporting-unit rendering, and integration/e2e coverage.
- [x] P5.2 attribution/posting/reconciliation completion: added workspace-RLS `monetization_attributions` (`1730000017700`), queued attribution/posting/reconciliation requests, idempotent worker handlers with audit/outbox, scoped list/report APIs with decimal-safe totals, provider fetch adapter contract, and integration/spec coverage.
- [x] P5.2 policy-status decision models: added workspace-RLS `monetization_policy_decisions` (`1730000017600`), scoped decision record/list APIs with idempotent upsert by subject/policy, outbox/worker application to placement `policy_status`, audited apply/dedupe, and integration/spec coverage.
- [x] P5.2 provider sync request lifecycle: added workspace-RLS `monetization_sync_runs` (`1730000017500`), idempotent `POST /monetization/provider-accounts/:id/sync` (202 + one outbox event per window), `GET /monetization/sync-runs`, and a worker handler that records requested -> running -> succeeded with auditable adapter-pending completion.
- [x] P5.2 stage-aware monetization outbox: every emitted `monetization.*` event now has an explicit worker outcome (event processing or acknowledged lifecycle event), unknown monetization events fail loudly, ingest/reprocess leave `processed_at` null for the worker, and CI runs monetization/route specs.
- [x] P4.9 Control Center Agent Ops: replaced the control-center stub with an internal Next.js polling console over existing workspace-scoped APIs (auth/workspace selector, Agent Directory, Run Inspector, Workflow runs/templates, Approval Inbox, Cost Center, Memory Explorer, Evaluation Lab), audited action forms for approval/run/workflow/memory mutations, and CI typecheck/build coverage.
- [x] P4.7/P4.8 prompt-injection request guards: agent/API/workflow run creation rejects injection-suspected goal/input, with runtime block retained as defense-in-depth and API integration coverage.
- [x] P5.3 placement model/policy: added workspace-RLS `monetization_placements` (`1730000017400`) with policy status, API CRUD/list, resolver excludes blocked placements (falls back to legacy channel config when no placement row), and integration coverage.
- [x] P5.2 signed webhook ingestion + processing: `POST /api/v1/monetization/webhooks/:providerKey` verifies HMAC-SHA256 via env secret refs (provider adapter), stores idempotent normalized events; worker routes/processes monetization outbox events and supports authorized reprocess (`POST /monetization/events/:id/reprocess`); integration/spec coverage added.
- [x] P5.3 ads placement MVP slice: active ads channels expose consent-gated placements via public site resolver (`1730000017300`), publisher renders no-script `AdSlot` placeholders by position (no click automation/auto-load), integration + publisher e2e cover resolver/publisher rendering.
- [x] P5.2 provider ingestion foundation: added workspace-RLS `monetization_events` (`1730000017200`) + API ingest/list endpoints with provider-account/asset scope checks, idempotent `(workspace,provider,event)` dedupe, decimal-safe amount normalization, raw+normalized payload storage, audit/outbox (`monetization.event_ingested`), and integration coverage (dedupe/isolation/invalid payload).
- [x] P4.5 outcome materialization: opportunity-discovery runs now persist an evaluated opportunity, evidence, and weighted score after human approval, expose refs in run output, emit audit/outbox events, and reuse the same refs on replay; workflow->Asset Factory E2E uses the persisted opportunity.
- [x] P4.5/P4.6 workflow E2E: integration now covers discovery graph -> active `trend-scout` agent-run wait -> human-review approval -> approved resume -> succeeded, and workflow approval hashes now match API decision-side normalization (`41d4f35`).
- [x] P4.1c/P4.2/P4.3 Agent eval+run foundations: AI Gateway wired for provider-driven eval execution (`POST /agents/:id/versions/:id/evaluations/run`) and agent-run execution (`agent-run-dispatch` -> worker -> `@adverse/agent-runtime`), with run/step/message/evidence/usage records, `202 Accepted` run create, polling/list/get, cancel/retry, timeout/concurrency/budget guards, and audit/outbox events.
- [x] P4.4/P4.6 Tool authz + approvals: `agent_tool_calls` (redacted args/result, idempotency, approval binding) + policy-gated execute endpoint; `agent_approvals/approval_events` with hash-bound approve/reject/cancel/expiry/execute and run pause/resume on gated tools.
- [x] P4.5/P4.7/P4.8/P3.4 runtime hardening: workflow definitions/runs/checkpoints with LangGraph/Postgres checkpointer segments and durable wait nodes; agent memory items/versions/embeddings/sources/access logs with scoped retrieval; ops kill switches + per-run/day/provider budgets; outbox dead-letter list/replay + processed_at stuck-event reconciler.
- [x] P4.2 AI Gateway package: provider-neutral adapters (`MockAdapter` + `OpenRouterAdapter` for OpenAI-compatible endpoints), model capability registry, requirement-based routing, capability-equivalent fallback only, JSON-schema validation with fenced-JSON extraction, timeout/retry/circuit breaker, secret redaction + tracing hooks, and BigInt micro-USD cost with budget reserve/settle. Spec covers routing/cost/schema/retry/fallback/budget/breaker/timeout/redaction.
- [x] P4.1b/P4.8 Agent domain/policy gate: `@adverse/agent-domain` + `@adverse/agent-policy` provide validation/eval scoring and activation policy; activation requires validated version + active prompt + passing evaluation meeting `AGENT_ACTIVATION_MIN_SCORE` (`AGENT_ACTIVATION_REQUIRE_EVALUATION` configurable), and eval result updates validate status/score (`77e604e`).
- [x] P2.6 Publisher e2e + deploy docs: `apps/publisher/e2e/publisher.e2e.mjs` builds/starts `next start` against a mock resolver and asserts home/slug render, `robots.txt`, and unknown-host 404; deployment env/cache/edge notes added to README; wired into CI.
- [x] P1.7 Asset Factory tests: config validation (unknown theme 404, missing config 400), publish gates (no config -> 400, unverified domain -> 400), and audit assertions for `asset.config_versioned`/`asset.published`/`asset.rollback`.
- [x] P3.1/P3.4 tests: provider contract spec now covers registry validation, case-insensitive selection, custom registration, capabilities and result-schema rejection; outbox spec covers event-type filter, per-workspace limit, replay idempotency, final-attempt dead-lettering, and cross-workspace isolation (same event type in another workspace is never replayed).
- [x] P0.5 Permission-negative coverage: integration spec now verifies analyst (read-only) is allowed `agents.read` routes but denied `workspace.read` and manage routes (`portfolios/assets/agents/tools/model-policies`), plus agent registry cross-workspace 404.
- [x] P0.1/P0.2: env validation, request-id + request logging, structured HTTP error filter, health/readiness. CI includes Postgres/Redis, migration smoke, typecheck, worker/provider/outbox/langgraph/ai-gateway/agent-graph specs, integration, publisher build+e2e, audit+secret scan.
- [x] Verification (local): typecheck PASS (20/20); `@adverse/ai-gateway` spec PASS; `@adverse/agent-graph` spec PASS; worker provider/outbox/monetization/analytics/routes specs PASS; API integration PASS (`AGENT_REGISTRY_ENABLED=true`); migrations applied through `1730000019500-CreateExperimentsAndRecommendations`.

## Phase Summary

| Phase | Name | Priority | Status | Progress |
|---|---|---:|---|---:|
| P0 | Foundation Hardening | P0 | [~] | 60% (env/health/logging/errors + CI draft + permission-negative tests) |
| P1 | Asset Factory | P0 | [~] | 80% (schema+API+verify+rollback+isolation+config/publish-gate/audit tests) |
| P2 | Publisher Runtime | P0 | [~] | 75% (resolver + Next runtime + SEO routes + e2e + deploy docs) |
| P3 | OI Hardening | P1 | [~] | 78% (MVP + provider boundary + DLQ/replay + stuck-outbox reconciler) |
| P4 | Agent Runtime & Orchestration | P1 | [~] | 66% (registry/gateway/runs/tools/approvals/workflows/memory/budget-kill-switches + LangGraph/Postgres checkpointer, persisted discovery outcomes, and polling Control Center; interrupt workflows and richer eval datasets pending) |
| P5 | Monetization & Revenue Engine | P1 | [~] | 41% (foundation + signed/idempotent ingestion + worker processing/reprocess + provider sync/policy decisions + attribution/posting/reconciliation queues + active ads placements with eligibility checks, consent-managed loader, and reporting units) |
| P6 | Analytics & Portfolio Intelligence | P2 | [x] | 100% |
| P7 | External Publisher Platform / SaaS | P2 | [ ] | 0% |
| P8 | Infra, Security & Reliability | P0 parallel | [~] | 10% (local compose only) |

## Completed / Verified

- [x] Monorepo scaffold (pnpm workspaces, Turborepo, TS base, env example, gitignore).
- [x] Docker local infra: Postgres pgvector/pg17 + Redis 7.
- [x] Database package: TypeORM datasource/entities/enums/naming/seed; migrations-only.
- [x] Foundation migration + identity RLS + workspace RLS fixes applied locally.
- [x] Workspace transaction context (`set_config` workspace/user) implemented.
- [x] Auth APIs: bootstrap/login/refresh/logout/me/switch-workspace; scrypt hashing; hashed refresh sessions.
- [x] Workspace/portfolio/asset/domain APIs with workspace guard + RBAC.
- [x] OI schema/migrations/entities (signals/topics/keywords/clusters/opportunities/evidence/reviews/estimates/competitors/launch proposals/jobs).
- [x] OI APIs: CRUD + score/review/transition/evidence/estimates/competitors/launch proposal/launch + collect/evaluate/enrich/analyze/estimate endpoints.
- [x] Outbox + BullMQ worker: multi-queue dispatch, retries/backoff, idempotent handlers (mock/manual providers); DLQ + processed_at stuck-event reconciler.
- [x] Asset Factory MVP: `asset_themes/pages/publications`, config snapshotting, publish/rollback, verified-domain gate, outbox events, cross-workspace isolation.
- [x] Domain verify + verified/active publish gate; public resolver returns active publication snapshot only.
- [x] Publisher runtime: host normalization, home/slug rendering, per-host metadata, robots/sitemap, 404 fallback + e2e.
- [x] OI provider boundary: typed registry (`IntelligenceProvider`/`ProviderCollectInput`), adapter classes, result validation, unknown-provider rejection, provider spec.
- [x] Agent Registry: `agent_definitions/versions/prompts/tool_definitions/model_policies/evaluations` with RLS + composite workspace FKs; `@adverse/agent-contracts` status machines; create/get/version/validate/activate/evals + provider-driven eval run; audit + outbox.
- [x] Agent domain/policy: `@adverse/agent-domain` + `@adverse/agent-policy` activation/eval gates wired into API.
- [x] AI Gateway: `@adverse/ai-gateway` (mock + OpenRouter adapters, routing/fallback, JSON-schema validation, timeout/retry/breaker, redaction/tracing, BigInt micro-USD budget reserve/settle).
- [x] Agent run engine: `agent_runs/steps/messages/evidence/usage` (`1730000010000`), API create/list/get/cancel/retry (`202 Accepted`), worker dispatch + `@adverse/agent-runtime` executor, usage totals, timeout/concurrency/budget guards.
- [x] Tool authz/approvals: `agent_tool_calls` + `agent_approvals/approval_events` with schema/policy gate, redaction, idempotency, hash-bound decisions, expiry/cancel, and gated-tool run pause/resume.
- [x] Workflows: `workflow_definitions/runs/checkpoints` (`1730000013000`), API + worker executor, `@adverse/agent-graph` LangGraph/Postgres checkpointer segments, durable wait nodes for agent-run/approval.
- [x] Memory/ops: `agent_memory_items/*` (`1730000014000`) scoped ingest/query/version/access logs; `agent_ops_policies` (`1730000015000`) kill switches + budget/usage endpoints and runtime enforcement.
- [x] Workflow outcome materialization: idempotent discovery outcome persistence with evidence/score refs, audit/outbox events, replay-safe checkpoint, and E2E launch of the persisted opportunity.
- [x] Verification (local): typecheck PASS (20/20); ai-gateway + agent-graph specs PASS; worker provider/outbox/langgraph PASS; API integration PASS including workflow discovery/approval/outcome-materialization and Asset Factory handoff E2E.

## In Progress / Draft (reconcile first)

- [~] P4.3/P4.4/P4.6: run engine, tool calls, and approvals exist; workflow discovery/approval, run -> gated tool -> approval -> resume -> audit/cost, and materialized opportunity -> review -> launch -> Asset Factory E2E are covered, but tighter policy edges remain.
- [~] P4.5: LangGraph/checkpointer used for graph segments; discovery graph now supports optional multi-agent wait nodes (`trend-scout`, `keyword-analyst`, `market-analyst`) with durable checkpoints, and outcomes materialize as evaluated opportunities with evidence/score refs (idempotent, audited). Interrupt/resume-native waits and parallel/conditional budget-aware graphs remain pending.
- [~] P4.7: memory ingest/query/versioning, prompt-injection quarantine (content+metadata/provenance), quarantine-safe retrieval/reactivation block, and shared local embedding generation with backfill CLI delivered; deeper defenses for all untrusted channels and Control Center Memory Explorer pending.
- [~] P4.8: kill switches + budget guards, read-only usage reconciliation, missing-cost backfill, dry-run-first duplicate-usage cleanup, and scheduled approval-timeout sweep exist; activation min-score gate wired, but eval datasets/regression suites and prod metrics pending. P4.9 polling Agent Ops UI is delivered.
- [~] P3.1/P3.4: mock/manual + SerpAPI search adapter behind registry (timeout/quota/circuit config, contract tests) and DLQ/reconcile done; more real provider types, persisted quotas/cost caps, and cross-workspace provider tests pending.
- [~] P2/P1: publisher/asset-factory MVP pass local tests; real DNS/SSL verification workflow still pending.
- [ ] P0.1 CI workflow not yet validated on a GitHub runner.

## Next Actions (ordered)

1. [ ] P0.1 Validate CI workflow on a GitHub runner; fix any CI-only path/env issues.
2. [x] P4.5/P4.6 Extended Agent Runtime E2E coverage from discovery graph and gated-tool approval/resume with audit/cost assertions to outcome materialization and Asset Factory handoff.
3. [x] P4.7/P4.8/P4.9 Added deeper prompt-injection defenses and Agent Ops UI surfacing (min-score gate, content+metadata quarantine, quarantine-safe retrieval/reactivation, usage reconciliation/cost/duplicate cleanup, approval timeout, embedding backfill, and polling Control Center wired).
4. [x] P3.1 Added `serpapi-search` OI provider adapter behind registry with env timeout/quota/circuit config and contract tests.
5. [x] P5.1 Started Monetization foundation: channels/profiles/provider accounts/assessments migration+entities+API (workspace-scoped, recommendation != activation) with integration coverage.
6. [x] P5.2 Complete: signed webhook/idempotent ingest/reprocess, stage-aware outbox dispatch, provider sync lifecycle, policy decisions, attribution/posting/reconciliation queues, read-only reconciliation reports, and provider fetch adapter contract; provider-specific fetch implementations blocked on credentials/legal approval.
7. [x] P5.3 AdSense eligibility/policy hooks + consent-managed script loader + reporting units; no invalid traffic/click automation.
8. [x] P6.5 Experiments/decision loop complete: A/B lifecycle/events/results plus evidence-backed, human-approved recommendation execution/outcome tracking.
9. [ ] P7.1 Tenant productization: org/workspace onboarding, invitations/roles, plans/quotas/rate limits, feature flags, and admin console/support surfaces.

## Decision Log

- 2026-12-12: Keep `workspace` as tenant/security/billing boundary; org is optional grouping.
- 2026-12-12: API remains policy/authz authority; agents/workers execute authorized actions only.
- 2026-12-12: AI Gateway is provider-neutral package-first; extract to service when scale requires.
- 2026-12-12: Publisher v1 uses config-driven blocks/Next templates (no per-site forks/custom code).
- 2026-12-12: Analytics stays on Postgres aggregates first; ClickHouse only after measured threshold.
- 2026-12-12: SaaS billing is separate domain from property monetization; no custody/escrow/stored-value without legal/regulatory approval.

## Recent Progress

- 2026-12-18: P5.2 policy decisions: `POST /api/v1/monetization/policy-decisions` records a workspace-scoped, versioned policy decision for a placement/channel/asset/provider account with dedupe by evaluation time; the worker applies placement decisions to `monetization_placements.policy_status`, emits `monetization.placement_updated`, and records idempotent audit/outbox state. Verification: migration applied, worker typecheck, monetization spec, route spec, API typecheck, and API integration PASS.
- 2026-12-18: P5.2 provider sync requests: `POST /api/v1/monetization/provider-accounts/:id/sync` creates a deduped workspace-scoped sync run and a single `monetization.sync_requested` outbox event; the worker transitions the run to succeeded with cursor/count metadata and audit logging while real provider fetching remains adapter-pending. Verification: migration applied, worker typecheck, monetization spec, route spec, API typecheck, and API integration PASS.
- 2026-12-17: P5.2 stage-aware dispatch: `handleMonetizationOutboxEvent` explicitly handles `event_ingested`/`event_reprocessed` and acknowledges channel/config/placement/assessment lifecycle events; unrecognized `monetization.*` types now throw instead of being silently ignored. API ingest/reprocess no longer set `processed_at`, so the worker can mark event completion idempotently. Verification: worker typecheck, monetization spec, route spec, API typecheck, and API integration PASS; CI now runs `test:monetization` and `test:routes`.
- 2026-12-17: P4.9 Control Center: `apps/control-center` is now a Next.js internal app with bearer-cookie auth/workspace switching, 15-second polling, workspace-scoped read views for agents/runs/workflows/approvals/cost/memory/evaluations, and audited action forms for approval decisions/run retry-cancel/workflow resume-cancel/memory status. Verification: control-center typecheck PASS and `next build` PASS; CI now typechecks and builds it.
- 2026-12-16: P4.7 runtime hardening: agent runs now block prompt-injection-suspected goal/input before model execution (audit/outbox failure recorded) with integration coverage; approval requests use action-specific default expiry.
- 2026-12-16: P4.6 approval expiry defaults: action-specific default expiry now applied when approvals are created (API default + agent-runtime tool approvals + workflow human-review), with integration assertions for tool and workflow approvals.
- 2026-12-16: P3.1 OI provider: added `serpapi-search` collect adapter (`apps/worker/src/intelligence/providers/serpapi-search.provider.ts`) behind provider registry with fixed endpoint, env key/timeout/quota/circuit settings, and contract tests.
- 2026-12-16: P4.7 prompt-injection hardening: shared untrusted-text assessor in `@adverse/agent-policy` now scans memory content/metadata/provenance/source fields, quarantined items cannot be reactivated, retrieval excludes quarantined rows with access-log denials, and workflow outcome persistence falls back when agent output is injection-suspected.
- 2026-12-16: P5.1 monetization foundation: added workspace-RLS schema/entities/API for channels/profiles/provider accounts/assessments (`1730000017000`), secret-ref provider accounts, recommendation-only assessments (no activation), audit/outbox, and integration coverage.
- 2026-12-16: P4.5 multi-agent discovery waits: `opportunity-discovery` now checkpoints/waits for optional `keyword-analyst` and `market-analyst` agent runs (in addition to `trend-scout`) before human review, while missing unconfigured agents fall through safely.
- 2026-12-16: P4.5 workflow outcome persistence: discovery workflows now materialize evaluated opportunities with agent-derived evidence, weighted score refs, audit/outbox events, and an idempotent checkpoint marker; replay reuses the same refs, and the E2E handoff launches the persisted opportunity into Asset Factory without auto-approval/publishing (`workflow-outcome.ts`).
- 2026-12-16: P4.6 gated-tool E2E: added run-linked high-risk tool coverage with approval request/decision/execute/resume, durable artifact cleanup, audit/outbox assertions, and decimal-safe usage totals; fixed approval resume to detach tool calls from deleted steps and made memory access-log audits deterministic (`86b5bdd`).
- 2026-12-15: P4.8 duplicate usage cleanup: added opt-in `cleanup:duplicate-usage` CLI that soft-deletes exact duplicate usage rows while retaining the oldest row, defaults to dry-run, supports workspace/limit filters, and verifies idempotency with a spec (`7a26652`).
- 2026-12-15: P4.8 usage cost backfill: added idempotent worker CLI that recomputes zero-cost usage rows from AI Gateway model rates, skips zero-rate/unknown models, supports dry-run/workspace/limit filters, and covers repeat runs with a spec (`218ecda`).
- 2026-12-15: P4.7 embedding backfill: shared local-hash embedding helper in `@adverse/database`, idempotent `backfill:memory-embeddings` worker with dry-run/workspace/limit filters, spec coverage, and API integration unchanged (`007ee39`).
- 2026-12-15: P4.6 approval timeout: added scheduled worker sweep for due pending approvals with transactional status/event/audit/outbox writes, workspace scoping, idempotent repeat passes, `APPROVAL_TIMEOUT_SWEEP_MS`, and spec coverage (`cf145c6`).
- 2026-12-15: P4.8 usage reconciliation: added read-only worker report for terminal agent runs with missing/zero usage and duplicate usage signatures, `reconcile:usage` CLI + `test:usage` spec with workspace-scoped fixtures (`e5bda1e`).
- 2026-12-15: P4.7 prompt-injection hardening: detect common injection directives in memory ingest/versions, archive suspicious items, flag metadata/signals, emit audit/outbox quarantine events, exclude them from retrieval, and add integration coverage (`f23ff23`).
- 2026-12-15: P4.8 eval activation gate: restored/wired activation policy + min-score config (`AGENT_ACTIVATION_REQUIRE_EVALUATION`/`AGENT_ACTIVATION_MIN_SCORE`), enforced score/status validation on eval results, and added integration coverage for min-score block + invalid status (`77e604e`).
- 2026-12-15: P4.5/P4.6 workflow E2E: added discovery workflow acceptance coverage with active agent validation/evaluation, agent-run wait, canonical payload hash, human-review wait/approval, resume, and success assertions; API typecheck and integration PASS (`41d4f35`).
- 2026-04-27: P4.5 LangGraph workflows: added `@langchain/langgraph` integration in the worker with a workspace-scoped `BaseCheckpointSaver` backed by `workflow_checkpoints`, compiled state graphs with refs-only state and cancel/deadline/node guards, and routed graph segments through LangGraph while approval/agent-run waits remain explicit durable wait nodes (`0749dfd`, `215df6f`, `aad692a`).
- 2026-04-27: P3.4 stuck-outbox reconciler: added `processed_at` migration/entity, worker routes extracted, completed jobs mark outbox processed, stale queued events are checked against BullMQ and requeued (missing job) or finalized (completed/exhausted failures), periodic worker loop + `reconcile:outbox` CLI, and spec covers requeue/complete paths (`9dad2b9`, `94ae37d`).
- 2026-04-27: P4.8 budgets/kill switches: added/applied `1730000015000-CreateAgentOpsPolicies.ts` and workspace-scoped `agent_ops_policies`; API exposes policy get/upsert and daily usage endpoints, creates reject blocked runs (workspace/agent/provider kill switch and daily/provider/run budgets), and `apps/agent-runtime` re-checks policy before execution, uses decimal-safe budget conversion, and records `agent_run.blocked` + outbox; integration covers workspace/agent/budget blocks and usage (`7af5653`, `2d6b347`).
- 2026-04-27: P4.7 memory/evidence foundation: added/applied `1730000014000-CreateAgentMemory.ts` with `agent_memory_items/versions/embeddings/sources/access_logs` (workspace RLS, pgvector, provenance/confidence/freshness/expiry); API exposes workspace-scoped ingest/list/detail/version/status/query/access-log endpoints, filters asset/sensitivity/status/expiry before semantic rank, excludes instruction rows from retrieval, records conflicts and access decisions, and integration covers versioning, retrieval filtering, instruction exclusion, and archival (`b07d1cd`, `78939c6`).
- 2026-04-27: P3.4 job control hardening: API intelligence jobs gained retry/cancel endpoints (workspace/RBAC; retry requeues outbox, cancelled retryable); worker publishBatch skips dead-lettered outbox rows; integration spec covers cancel+retry (`9ab5461`).
- 2026-04-27: P3.4 DLQ ops: added workspace-scoped dead-letter list/replay API (`GET/POST /api/v1/intelligence/dead-letters(/replay)`) with audit; integration spec covers list+replay (`16dec9f`, `d6b16c4`, `49683b1`).
- 2026-04-27: P4.4 tool registry/authz foundation: added `agent_tool_calls` (+approval_id migration, workspace RLS/idempotency) and `POST /api/v1/agents/tools/:toolKey/execute` with workspace authz, tool-status/run checks, JSON-schema input validation, agent-policy approval/risk gate, builtin read-only handlers, redacted input/output, audit, and idempotent dedupe; run inspector includes tool calls; integration covers low-risk success+dedupe and high-risk approval-required denial (`20bc906`, `942a5c6`, `74c203c`).
- 2026-04-27: P4.6 approvals foundation: added `agent_approvals`/`agent_approval_events` migration+RLS/hash/audit/outbox; API list/get/create/approve/reject/cancel with payload-hash verification and expiry handling; gated tool execution binds `approvalId` and auto-creates pending approval on denial; agent runtime auto-requests approval for gated declared tool calls, pauses runs as `awaiting_approval`, reuses approved matching approval on rerun, and approved-tool execution endpoint can resume waiting runs; integration covers request/approve/cancel and approved execution (`ac1f45d`, `9e515e3`, `afd96b4`, `c4e2e29`, `c5ecbd9`, `fb81765`, `60dd9df`, `296a44e`, `9f143e8`, `8c08a05`, `7d07e86`).
- 2026-04-27: P4.5 workflow foundation: added `workflow_definitions/workflow_runs/workflow_checkpoints` migration+RLS/FKs (refs-only checkpoint state) and API for definition/run create/list/get/cancel/resume with audit+outbox; worker executes named deterministic graphs (`opportunity-discovery`, `content-research`, `content-quality`) with checkpoint persistence, resume-safe node skipping, cancellation checks, node/deadline guards, and success/failure audit+outbox; graph executor extracted to `@adverse/agent-graph`; discovery graph bridges to `trend-scout` agent run and resumes/fails waiting workflow on agent completion (`97b4c95`, `0e2e912`, `150a984`, `f804baa`, `e31acc3`, `a796e19`, `f6de90f`, `e359a3f`, `c1c8c1b`, `e44ee7f`, `f0d5a1f`, `801b3f1`).
- 2026-04-27: P4 ops hardening: approval-expiry sweep endpoint, approval-run resume clears stale run artifacts, approval lookups scoped to workspace, archived agent definitions blocked from new runs, workflow human-review node creates approval and approval decision resumes/fails waiting workflow, tool-call filters/listing and workflow graph catalog endpoint added (`fb4e238`, `5c04328`, `b829960`, `8f561aa`, `67d2bff`, `d3f3437`, `0e528ed`, `8236c3a`, `ed93bd8`).
- 2026-04-27: P4.3 agent run engine foundation: added/applied `1730000010000-CreateAgentRuns.ts` + entities for `agent_runs/steps/messages/evidence/usage` (workspace RLS/FKs); API agent-registry exposes run create/list/get/cancel/retry (`202 Accepted`, idempotency, concurrency limit, audit + `agent.run_requested` outbox); worker executes runs via extracted `apps/agent-runtime` executor (`executeAgentRun`) with model-policy selection/budget/timeout guard, step/message/evidence/usage recording, cancel-respect, and success/failure audit+outbox events; run inspector API returns steps/messages/evidence/usage/totals; integration spec covers run lifecycle (`1c19146`, `2e7bb88`, `440236d`, `58432b2`, `5a33bba`, `80ccb32`, `4b27d9f`, `4685bd0`, `19a187f`, `5f75086`).

## Risks / Blockers

- [ ] CI workflow exists but has not been validated on GitHub runner.
- [ ] Real provider credentials/market selection for OI not chosen; only mock/manual adapters exist.
- [ ] Payment provider/legal position for Mali/UEMOA marketplace/payout flows not confirmed.

## Update Protocol

After each meaningful slice:
1. Update phase/slice checkboxes.
2. Record verification commands/results.
3. Move “Next Actions” forward.
4. Add blockers/decisions with date.
