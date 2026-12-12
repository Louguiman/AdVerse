# ADVERSE — Progress Tracker

**Last updated:** 2026-12-12  
**Source of truth:** `docs/IMPLEMENTATION_PLAN.md` (follow in order).

## Status Legend
- `[x]` done
- `[~]` in progress / draft
- `[ ]` not started
- `[!]` blocked

## Overall Progress
- **Current phase:** Phase 0 — Foundation Hardening (in progress)
- **Overall completion (rough):** 16% (foundation + OI MVP scaffold complete; P0 hardening started)

## Latest Update (2026-12-12)
- [~] P0.1 partial: added API env validation (`apps/api/src/config/env.ts`), request-id middleware (`x-request-id`), and health endpoints (`/health`, `/health/live`, `/health/ready` with DB check). Added CI workflow draft (`.github/workflows/ci.yml`) with Postgres/Redis services, migration smoke, integration test, audit, basic secret scan.
- [~] P1 Asset Factory scaffold: migration `1730000007000-CreateAssetFactory.ts` applied locally; entities wired; `asset-factory` + `public-site` API modules added (themes/config versions/pages/publish/public resolve). Integration test extended for factory publish+resolve.
- Verified: `pnpm --filter @adverse/database build` PASS; `pnpm --filter @adverse/api typecheck` PASS; `pnpm --filter @adverse/worker typecheck` PASS; `DATABASE_URL='postgresql://adverse:change-me@127.0.0.1:5432/adverse' pnpm --filter @adverse/database migration:run/show` PASS; `DATABASE_URL='postgresql://adverse:change-me@127.0.0.1:5432/adverse' JWT_ACCESS_SECRET='dev-secret' pnpm --filter @adverse/api test:integration` PASS.
- Remaining: commit/validate CI on runner, finish P0 hardening items (structured errors/logging, workspace-guard coverage tests), then complete Asset Factory API semantics/tests + publisher app.

## Phase Summary

| Phase | Name | Priority | Status | Progress |
|---|---|---:|---|---:|
| P0 | Foundation Hardening | P0 | [~] | 25% (env/health/request-id + CI draft) |
| P1 | Asset Factory | P0 | [~] | 35% (schema+API scaffold+smoke path) |
| P2 | Publisher Runtime | P0 | [ ] | 0% |
| P3 | OI Hardening | P1 | [~] | 55% (MVP implemented, prod hardening pending) |
| P4 | Agent Runtime & Orchestration | P1 | [ ] | 0% |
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
- [x] Verification: `@adverse/database` build/typecheck, `@adverse/api` typecheck, `@adverse/worker` typecheck, API integration spec passing.

## In Progress / Draft (reconcile first)

- [~] Asset Factory migration applied locally (`1730000007000-CreateAssetFactory.ts`); needs clean-DB CI validation and review.
- [~] Asset Factory/Public Site API modules implemented (minimal publish/resolve path); needs negative/cross-workspace tests and rollback endpoint.
- [ ] Publisher runtime app not implemented.

## Next Actions (ordered)

1. [ ] P0.1 Validate CI workflow on GitHub runner; fix any CI-only issues.
2. [ ] P0.2/P0.5 Add structured error/logging baseline and workspace-guard coverage tests.
3. [ ] P1.3 Finish Asset Factory semantics (rollback, domain verify gate endpoint, config validation).
4. [ ] P1.7 Add Asset Factory negative/cross-workspace/resolve-isolation tests.
5. [ ] P2.2 Scaffold `apps/publisher` (Next.js) consuming public resolve endpoint.
6. [ ] P2.6 Add publisher smoke tests (resolved render + unpublished/unknown 404).
7. [ ] P3.1/P3.4 Harden OI provider-adapter interface + DLQ/idempotency/cross-workspace tests.
8. [ ] P4.1 Create `agent-contracts`/`agent-domain` + Agent Registry migration/API (feature-flagged).
9. [ ] P4.2 Implement AI Gateway package (mock + one real adapter) with budget/routing guards.
10. [ ] P4.5/P4.6 Deliver Agent Runtime E2E acceptance workflow before Monetization MVP.

## Decision Log

- 2026-12-12: Keep `workspace` as tenant/security/billing boundary; org is optional grouping.
- 2026-12-12: API remains policy/authz authority; agents/workers execute authorized actions only.
- 2026-12-12: AI Gateway is provider-neutral package-first; extract to service when scale requires.
- 2026-12-12: Publisher v1 uses config-driven blocks/Next templates (no per-site forks/custom code).
- 2026-12-12: Analytics stays on Postgres aggregates first; ClickHouse only after measured threshold.
- 2026-12-12: SaaS billing is separate domain from property monetization; no custody/escrow/stored-value without legal/regulatory approval.

## Risks / Blockers

- [ ] Asset Factory draft migration/entities are uncommitted and not yet runtime-verified.
- [ ] No CI/migration smoke gate yet; regressions can slip in.
- [ ] Real provider credentials/market selection for OI not chosen.
- [ ] Payment provider/legal position for Mali/UEMOA marketplace/payout flows not confirmed.

## Update Protocol

After each meaningful slice:
1. Update phase/slice checkboxes.
2. Record verification commands/results.
3. Move “Next Actions” forward.
4. Add blockers/decisions with date.
