# Threat Model (Baseline)

## Scope

ADVERSE control plane (NestJS API), async workers (BullMQ), PostgreSQL, Redis, publisher runtime, Control Center, MCP server, and external integrations (AI/search/monetization/webhooks).

## Trust Boundaries

- Public internet -> Cloudflare edge -> API/publisher/control-center origins.
- Control Center/operator browser -> API (`/api/v1`, JWT).
- Tenant/external developer -> API (JWT or scoped API key) and signed webhooks.
- API/worker -> PostgreSQL (system of record, RLS forced on workspace tables).
- API/worker -> Redis (queues/ephemeral coordination; not a security boundary).
- Worker/API -> external providers (OpenRouter/SerpAPI/monetization/webhooks) over HTTPS.
- Agent runtime/LLM -> API-authorized tool calls only; no raw DB/shell/prod credentials.

## Primary Assets

- Tenant data (workspaces, assets, opportunities, analytics, finance, compliance exports).
- Credentials/secrets (JWT secrets, API key hashes/secrets, provider keys, webhook secrets).
- Money/monetization records (ledger entries, payouts, commissions, billing).
- Audit trail and approval decisions.

## Key Threats and Controls

| Threat | Impact | Baseline control | Gap / next |
|---|---|---|---|
| Cross-tenant data access | Critical data leak | `withWorkspaceContext` + RLS + `FORCE ROW LEVEL SECURITY` + workspace guard/RBAC + integration RLS catalog check + least-privilege role provisioning/verification | Periodic pen test |
| Auth bypass / token theft | Account takeover | JWT access+hashed refresh sessions, scoped API keys hashed at rest, permission checks | MFA/IdP for operators, rate limits on all auth endpoints, secret rotation automation |
| SSRF via webhooks/provider URLs | Internal network access | Webhook URL validation, private URL blocked by default | Egress allowlist/DNS pinning in production |
| Webhook forgery/replay | False state changes | HMAC SHA256 timestamped signatures, replay-tolerant verification | Per-provider replay window enforcement and monitoring |
| Malicious agent/tool action | Unauthorized side effects | Tool allowlist/schema/policy/RBAC/risk/approval gates, idempotency keys, redacted audit | Expand high-risk action catalog, stronger sandboxing |
| Prompt injection / untrusted memory | Unsafe agent behavior | Memory sensitivity/expiry filtering, quarantine, instruction exclusion | Untrusted-channel defenses beyond run input |
| Secrets leakage | Full compromise | Env/secret-manager expected, redaction, basic CI secret scan, no secrets in repo | SAST/secret scanning in GitHub, managed secret store wiring, rotation |
| Supply-chain compromise | Code execution/backdoor | Lockfile, CI build/tests, dependency audit, Dependabot | Signed images/SBOM/provenance, enforced audit gate |
| Data loss | Service/integrity loss | Migrations, PITR expected in managed Postgres, restore drill script | Managed backup config + scheduled restore drills |
| DoS / queue poisoning | Availability loss | Global/API rate limits with Redis-backed shared counters, tenant quota guard, Cloudflare baseline, BullMQ retries/backoff | WAF tuning, autoscaling on queue lag |

## Security Requirements for New Features

- New tenant-owned table: workspace_id, composite FK/indexes, RLS enabled+forced, policy, integration coverage.
- New mutating endpoint: authn/authz, input validation, idempotency where needed, audit log for sensitive actions.
- New external call: timeout, allowlist/validation, secret ref, redacted logs, retries only when idempotent.
- New async handler: idempotent, outbox-compatible, DLQ/replay-safe, no blind non-idempotent replay.
