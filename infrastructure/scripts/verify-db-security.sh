#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infrastructure/compose/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-adverse}"
POSTGRES_DB="${POSTGRES_DB:-adverse}"
STRICT_ROLE="${STRICT_ROLE:-false}"
APP_ROLE="${APP_ROLE:-}"

if command -v psql >/dev/null 2>&1; then
  USE_HOST_TOOLS=true
else
  USE_HOST_TOOLS=false
fi

run_sql() {
  local sql="$1"
  if $USE_HOST_TOOLS; then
    : "${DATABASE_URL:?DATABASE_URL is required when host psql is used}"
    psql "$DATABASE_URL" -Atq -c "$sql"
  else
    docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atq -c "$sql"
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

echo "Checking current role flags..."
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
  echo "OK current role is least-privilege"
fi

if [ -n "$APP_ROLE" ]; then
  if [[ ! "$APP_ROLE" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
    fail "invalid APP_ROLE: $APP_ROLE"
  fi
  echo "Checking app role flags..."
  app_role_info="$(run_sql "select rolname, rolsuper, rolbypassrls from pg_roles where rolname='${APP_ROLE}';" | tr -d '\r')"
  [ -n "$app_role_info" ] || fail "app role missing: $APP_ROLE"
  echo "APP_ROLE $app_role_info"
  app_role_super="$(echo "$app_role_info" | awk -F'|' '{print $2}')"
  app_role_bypass="$(echo "$app_role_info" | awk -F'|' '{print $3}')"
  [ "$app_role_super" = "f" ] || fail "app role is superuser: $app_role_info"
  [ "$app_role_bypass" = "f" ] || fail "app role has BYPASSRLS: $app_role_info"
  echo "OK app role is least-privilege"
fi

echo "Tables without workspace_id (review expected):"
run_sql "select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname not in ('typeorm_migrations') and not exists(select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=c.relname and col.column_name='workspace_id') order by c.relname;" | tr -d '\r'

echo "DB security verification passed."
