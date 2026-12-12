# ADVERSE Engineering Rules

- TypeScript strict mode; no `any` unless justified.
- TypeORM only; no Prisma. No `synchronize: true` in production.
- All schema changes go through versioned migrations.
- DTO validation on all external API inputs.
- No cross-domain direct DB access; use module services/repositories.
- All tenant-owned operations require workspace authorization and workspace-scoped DB context.
- RLS is defense-in-depth, not a substitute for app authz.
- No direct production writes from LLMs/agents; tool calls must be authorized and audited.
- Financial amounts use decimal-safe types (`numeric`/minor units), never JS float math.
- Secrets in secret manager/env; never commit credentials.
- Background jobs/events must be idempotent where possible (outbox + at-least-once).
- Public publishing runtime must run independently from control center.
