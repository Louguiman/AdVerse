# ADVERSE — Progress Tracker

**Last updated:** 2026-12-13  
**Source of truth:** `docs/IMPLEMENTATION_PLAN.md` (follow in order).

## Status Legend
- `[x]` done
- `[~]` in progress / draft
- `[ ]` not started
- `[!]` blocked

## Overall Progress
- **Current phase:** Phase 4 — Agent Runtime & Orchestration (P4.1 Agent Registry delivered)
- **Overall completion (rough):** 24% (foundation + OI MVP + Asset Factory + Publisher MVP + Agent Registry complete)

## Latest Update (2026-12-13)
- [x] P4.2 AI Gateway package: provider-neutral adapters (`MockAdapter` + `OpenRouterAdapter` for OpenAI-compatible endpoints), model capability registry, requirement-based routing, capability-equivalent fallback only, JSON-schema validation with fenced-JSON extraction, timeout/retry/circuit breaker, secret redaction + tracing hooks, and BigInt micro-USD cost with budget reserve/settle. Spec covers routing/cost/schema/retry/fallback/budget/breaker/timeout/redaction.
- [x] P4.1b Agent domain/policy: extracted `@adverse/agent-domain` (prompt template render/collect, validation decision, evaluation scoring) and `@adverse/agent-policy` (`evaluateActivationPolicy` regression gate). Activation now requires a validated version, an active prompt, and a passing evaluation (configurable via `AGENT_ACTIVATION_REQUIRE_EVALUATION` / `AGENT_ACTIVATION_MIN_SCORE`); integration spec covers blocked-without-eval then pass-then-activate for both versions.
- [x] P2.6 Publisher e2e + deploy docs: `apps/publisher/e2e/publisher.e2e.mjs` builds/starts `next start` against a mock resolver and asserts home/slug render, `robots.txt`, and unknown-host 404; deployment env/cache/edge notes added to README; wired into CI.
- [x] P1.7 Asset Factory tests: config validation (unknown theme 404, missing config 400), publish gates (no config -> 400, unverified domain -> 400), and audit assertions for `asset.config_versioned`/`asset.published`/`asset.rollback`.
- [x] P3.1/P3.4 tests: provider contract spec now covers registry validation, case-insensitive selection, custom registration, capabilities and result-schema rejection; outbox spec covers event-type filter, per-workspace limit, replay idempotency, final-attempt dead-lettering, and cross-workspace isolation (same event type in another workspace is never replayed).
- [x] P0.5 Permission-negative coverage: integration spec now verifies analyst (read-only) is allowed `agents.read` routes but denied `workspace.read` and manage routes (`portfolios/assets/agents/tools/model-policies`), plus agent registry cross-workspace 404.
- [x] P4.1 Agent Registry (first slice): migration `1730000009000-CreateAgentRegistry.ts` + `1730000009500-GrantAgentRegistryPermissions.ts` (enums, `agent_definitions/versions/prompts/tool_definitions/model_policies/evaluations`, composite workspace FKs, RLS); `@adverse/agent-contracts` (status machines + contracts); `agent-registry` API (list/get definitions, version create, prompt upsert, validate, activate validated-only, evaluations + result recording, tools, model policies) behind `AGENT_REGISTRY_ENABLED` flag; audit + `agent.version_activated` outbox event.
- [x] P0.1/P0.2: env validation, request-id + request logging, structured HTTP error filter, health/readiness. CI includes Postgres/Redis, migration smoke, typecheck, worker provider spec, integration, publisher build, audit+secret scan.
- [x] P1 Asset Factory MVP: migration `1730000007000-CreateAssetFactory.ts` applied; `asset-factory` module (themes/config versions/pages/publish/rollback) + domain verify + public resolve endpoint (`/api/v1/public/site/resolve?host=`) with cache headers.
- [x] P2 Publisher MVP: `apps/publisher` Next.js app resolves host via public API, renders snapshot (home/slug/404), metadata, `robots.txt`, `sitemap.xml`; runbook in `apps/publisher/README.md`.
- [x] P3.1/P3.4: typed provider-adapter registry with validation + provider spec; outbox dead-letter columns + final-attempt marking + workspace-scoped replay spec; outbox failure/replay spec.
- [x] Verification: DB build/typecheck/migration, API typecheck, worker typecheck + provider/outbox specs, publisher typecheck/build, API integration PASS (includes Asset Factory publish/rollback/verify/resolve, cross-workspace isolation, agent registry lifecycle/activation/evals, and permission-negative checks).
- Remaining: validate CI on runner, permission-negative tests, publisher e2e, real DNS/SSL verification, rollback/version diff polish, more DLQ/idempotency cross-workspace tests.

## Phase Summary

| Phase | Name | Priority | Status | Progress |
|---|---|---:|---|---:|
| P0 | Foundation Hardening | P0 | [~] | 60% (env/health/logging/errors + CI draft + permission-negative tests) |
| P1 | Asset Factory | P0 | [~] | 80% (schema+API+verify+rollback+isolation+config/publish-gate/audit tests) |
| P2 | Publisher Runtime | P0 | [~] | 75% (resolver + Next runtime + SEO routes + e2e + deploy docs) |
| P3 | OI Hardening | P1 | [~] | 78% (MVP + provider boundary + DLQ/replay + stuck-outbox reconciler) |
| P4 | Agent Runtime & Orchestration | P1 | [~] | 58% (registry/gateway/runs/tools/approvals/workflows/memory/budget-kill-switches + LangGraph/Postgres checkpointer for non-interrupt graphs; interrupt workflows and control-center pending) |
| P5 | Monetization & Revenue Engine | P1 | [ ] | 0% |
| P6 | Analytics & Portfolio Intelligence | P2 | [ ] | 0% |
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
- [x] Outbox + BullMQ worker: multi-queue dispatch, retries/backoff, idempotent handlers (mock/manual providers).
- [x] Asset Factory MVP: `asset_themes/pages/publications`, config snapshotting, publish/rollback, verified-domain gate, outbox events, cross-workspace isolation.
- [x] Domain verify + verified/active publish gate; public resolver returns active publication snapshot only.
- [x] Publisher runtime: host normalization, home/slug rendering, per-host metadata, robots/sitemap, 404 fallback.
- [x] OI provider boundary: typed registry (`IntelligenceProvider`/`ProviderCollectInput`), adapter classes, result validation, unknown-provider rejection, provider spec.
- [x] Outbox DLQ: `dead_lettered_at`/`dead_letter_reason`, final-attempt marking, workspace-scoped replay CLI (`replay:dead-letters`).
- [x] Agent Registry: `agent_definitions/versions/prompts/tool_definitions/model_policies/evaluations` with RLS + composite workspace FKs; `@adverse/agent-contracts` status machines; API create/get/version/validate/activate(validated-only)/evals with audit + outbox; workspace permissions seeded and backfilled.
- [x] Agent domain/policy: `@adverse/agent-domain` (prompt template render/collect, validation decision, eval score/pass helpers) + `@adverse/agent-policy` (activation regression gate) wired into validate/activate with env-configurable require-passing/min-score.
- [x] AI Gateway package: `@adverse/ai-gateway` with mock/OpenRouter adapters, capability registry + router, capable-only fallback, JSON-schema validation, timeout/retry/breaker, redaction/tracing, BigInt micro-USD costs and budget reserve/settle; spec passing.
- [x] Verification: DB build/typecheck/migration, API typecheck, worker typecheck + provider/outbox specs, publisher typecheck/build, API integration spec passing.

## In Progress / Draft (reconcile first)

- [~] P4.1: registry schema/contracts/domain/policy/API done; still need provider-driven prompt/eval execution wired to the AI Gateway.
- [~] P4.2: AI Gateway package delivered (adapters/routing/schema/retry/breaker/budget); still need agent-runtime wiring and per-workspace/provider budget policy.
- [~] P3.1/P3.4: provider registry + DLQ/replay covered by specs (selection, idempotency, cross-workspace); still need real adapters and quota/circuit-breaker wiring.
- [~] P2/P1: publisher runtime and Asset Factory pass MVP tests; publisher e2e covers render/robots/404 against a mock resolver; real DNS/SSL verification workflow still pending.
- [~] CI is defined but has not yet run on GitHub Actions.

## Next Actions (ordered)

1. [ ] P0.1 Validate CI workflow on GitHub runner; fix any CI-only issues (publisher e2e + agent/ai-gateway builds now part of CI).
2. [ ] P4.1c/P4.3: wire AI Gateway into provider-driven eval execution and the agent run engine (`agent_runs/steps/messages/evidence/usage`, `202 Accepted` + polling).
3. [ ] P4.5/P4.6 Deliver Agent Runtime E2E acceptance workflow before Monetization MVP.

## Decision Log

- 2026-12-12: Keep `workspace` as tenant/security/billing boundary; org is optional grouping.
- 2026-12-12: API remains policy/authz authority; agents/workers execute authorized actions only.
- 2026-12-12: AI Gateway is provider-neutral package-first; extract to service when scale requires.
- 2026-12-12: Publisher v1 uses config-driven blocks/Next templates (no per-site forks/custom code).
- 2026-12-12: Analytics stays on Postgres aggregates first; ClickHouse only after measured threshold.
- 2026-12-12: SaaS billing is separate domain from property monetization; no custody/escrow/stored-value without legal/regulatory approval.

## Recent Progress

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
