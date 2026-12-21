#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infrastructure/compose/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-adverse}"
POSTGRES_DB="${POSTGRES_DB:-adverse}"
STRICT_ROLE="${STRICT_ROLE:-false}"

if command -v psql >/dev/null 2>&1; then
  USE_HOST_TOOLS=true
else
  USE_HOST_TOOLS=false
fi

run_sql() {
  local sql="$1"
  if $USE_HOST_TOOLS; then
    : "${DATABASE_URL:?DATABASE_URL is required when host psql is used}"
    psql "$DATABASE_URL" -Atc "$sql"
  else
    docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$sql"
  fi
}

fail() {
  echo "FAIL $1" >&2
  exit 1
}

echo "Checking workspace-table RLS coverage..."
bad="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname not in ('typeorm_migrations') and exists(select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=c.relname and col.column_name='workspace_id') and (not c.relrowsecurity or not c.relforcerowsecurity or not exists(select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname));" | tr -d '\r')"
[ "$bad" = "0" ] || fail "workspace tables missing RLS/force/policy count=$bad"
echo "OK workspace RLS coverage"

echo "Checking app role flags..."
role_info="$(run_sql "select rolname, rolsuper, rolbypassrls from pg_roles where rolname=current_user;" | tr -d '\r')"
echo "ROLE $role_info"
role_super="$(echo "$role_info" | awk -F'|' '{print $2}')"
role_bypass="$(echo "$role_info" | awk -F'|' '{print $3}')"
if [ "$role_super" = "t" ] || [ "$role_bypass" = "t" ]; then
  if [ "$STRICT_ROLE" = "true" ]; then
    fail "current role is superuser or bypassrls: $role_info"
  fi
  echo "WARN current role is superuser/bypassrls (acceptable for local dev only)"
else
  echo "OK role is least-privilege"
fi

echo "Tables without workspace_id (review expected):"
run_sql "select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname not in ('typeorm_migrations') and not exists(select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=c.relname and col.column_name='workspace_id') order by c.relname;" | tr -d '\r'

echo "DB security verification passed."
