# Disaster Recovery Runbook

## Scope

This runbook covers PostgreSQL loss or corruption for ADVERSE. Define RPO/RTO per deployment before external beta; the restore drill proves recoverability, not a contractual target.

## Prerequisites

- Read-only access to the latest encrypted backup or a verified base backup.
- A disposable PostgreSQL 17-compatible target with the `vector` and `uuid-ossp` extensions available.
- Secrets for the target environment from the secret manager, never from this repository.
- Incident commander approval before touching the primary database.

## Restore Drill

Run the automated drill from the repository root:

```bash
infrastructure/scripts/dr-restore-drill.sh
```

The script:

1. Dumps the source database.
2. Creates a disposable restore database.
3. Restores the dump.
4. Compares migration count, workspace count, and RLS-enabled table count.
5. Drops the disposable database.

It uses local `pg_dump`/`pg_restore`/`psql` when installed, otherwise it falls back to the local Docker Compose Postgres service. A missing tool or failed comparison exits non-zero.

Optional environment variables:

```bash
POSTGRES_SERVICE=postgres
POSTGRES_USER=adverse
POSTGRES_DB=adverse
RESTORE_DRILL_DB=adverse_restore_drill_manual
DATABASE_URL=postgresql://adverse:change-me@127.0.0.1:5432/adverse
```

When host PostgreSQL tools are used, `DATABASE_URL` is required and the drill database is derived from it.

## Manual Restore

1. Freeze writes and take a final dump only if the primary is healthy enough.
2. Provision a clean target database.
3. Restore with `pg_restore --no-owner --no-privileges --dbname <target> <backup>`.
4. Run migrations only if the backup predates the deployed migration set.
5. Verify:
   - `SELECT count(*) FROM typeorm_migrations;`
   - `SELECT count(*) FROM workspaces;`
   - Every workspace-scoped table has `relrowsecurity` and `relforcerowsecurity`.
   - Login, workspace switch, and a read-only tenant request succeed.
6. Rotate credentials if the incident involved credential exposure.
7. Point the application at the restored database and monitor error rate, outbox lag, and webhook delivery.

## Verification Query

```sql
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, count(p.polname) AS policies
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_policy p ON p.polrelid = c.oid
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND EXISTS (
    SELECT 1 FROM information_schema.columns col
    WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
  )
GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
ORDER BY c.relname;
```

Every row must show RLS enabled, forced, and at least one policy.

## Rollback

- Keep the original database untouched until the restored target passes verification.
- If verification fails, discard the restored target and re-run from the last known-good backup.
- Do not replay external side-effect webhooks until the restored database is authoritative.

## Post-Drill Checklist

- Record drill date, backup age, restore duration, and comparison results.
- File any gaps in tooling, access, or documentation.
- Rotate any credentials exposed during the drill.
- Delete the disposable restore database and local dump files.
