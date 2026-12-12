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
- [~] P0.1/P0.2: env validation, request-id + request logging, structured HTTP error filter, health/readiness. CI workflow includes Postgres/Redis, migration smoke, typecheck, integration, publisher build, audit+secret scan.
- [~] P1 Asset Factory: migration `1730000007000-CreateAssetFactory.ts` applied locally; `asset-factory` module (themes/config versions/pages/publish/rollback) + domain verify endpoint + public resolve endpoint (`/api/v1/public/site/resolve?host=`) with cache headers.
- [~] P2 Publisher: `apps/publisher` Next.js app resolves host via public API and renders published snapshot (home + slug pages, 404 for unknown/unpublished). No control-center imports/DB writes.
- [x] Verification: `pnpm --filter @adverse/database build` PASS; `pnpm --filter @adverse/api typecheck` PASS; `pnpm --filter @adverse/worker typecheck` PASS; `pnpm --filter @adverse/publisher typecheck/build` PASS; migration run/show PASS; API integration PASS (includes publish/rollback/verify/public resolve + cross-workspace isolation).
- Remaining: validate CI on runner, add workspace-guard/permission negative tests, publisher smoke/e2e, domain verification workflow (real DNS/SSL), rollback/version diff UI/API polish.

## Phase Summary

| Phase | Name | Priority | Status | Progress |
|---|---|---:|---|---:|
| P0 | Foundation Hardening | P0 | [~] | 40% (env/health/logging/errors + CI draft) |
| P1 | Asset Factory | P0 | [~] | 60% (schema+API+verify+rollback+isolation test) |
| P2 | Publisher Runtime | P0 | [~] | 35% (resolve endpoint + Next publisher scaffold) |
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
- [~] Asset Factory/Public Site API modules implemented (publish/rollback/verify/resolve); cross-workspace isolation test added; needs more negative/permission coverage.
- [~] Publisher runtime app scaffolded (`apps/publisher`) and builds; needs smoke/e2e against running API and deployment config.

## Next Actions (ordered)

1. [ ] P0.1 Validate CI workflow on GitHub runner; fix any CI-only issues.
2. [ ] P0.5 Add workspace-guard/permission negative tests across modules.
3. [ ] P1.7 Expand Asset Factory tests (config validation, publish without verified domain gate decision, rollback audit assertions).
4. [ ] P2.6 Add publisher smoke/e2e (resolved render + unknown host 404) and deployment env docs.
5. [ ] P3.1 Add OI provider-adapter interface boundary + DLQ/replay hardening.
6. [ ] P4.1 Start Agent Registry contracts/migration (feature-flagged).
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
