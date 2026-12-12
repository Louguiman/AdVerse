# ADVERSE

Autonomous Digital Publishing & Monetization Platform (Foundation).

## Workspace
- Monorepo: pnpm + Turborepo
- Apps: `control-center`, `api`, `worker`, `agent-runtime`, `publisher-runtime`, `mcp-server`
- Shared packages: `database`, `contracts`, `config`, `logger`, `auth`, `ui`, SDKs

## Initial focus
- Foundation database schema (identity, tenancy, portfolio, assets, domains, deployments, integrations, audit, outbox)
- Opportunity Intelligence schema (signals, keywords, opportunities, scoring, evidence)

## Dev setup
1. `cp .env.example .env`
2. `pnpm install`
3. `docker compose -f infrastructure/compose/docker-compose.yml up -d`
4. `pnpm db:migration:run`
