#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infrastructure/compose/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-adverse}"
POSTGRES_DB="${POSTGRES_DB:-adverse}"
STRICT_ROLE="${STRICT_ROLE:-false}"
APP_ROLE="${APP_ROLE:-}"
ROLE_SET="${ROLE_SET:-app}"
MIGRATOR_ROLE="${MIGRATOR_ROLE:-adverse_migrator}"
WORKER_ROLE="${WORKER_ROLE:-adverse_worker}"
READONLY_ROLE="${READONLY_ROLE:-adverse_readonly}"
PUBLISHER_ROLE="${PUBLISHER_ROLE:-adverse_publisher_resolver}"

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

echo "Checking workspace-table leading indexes..."
missing_indexes="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname not in ('typeorm_migrations') and exists(select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=c.relname and col.column_name='workspace_id') and not exists(select 1 from pg_index i where i.indrelid=c.oid and i.indkey[0]=(select attnum from pg_attribute a where a.attrelid=c.oid and a.attname='workspace_id'));" | tr -d '\r')"
[ "$missing_indexes" = "0" ] || fail "workspace tables missing leading workspace_id index count=$missing_indexes"
echo "OK workspace leading indexes"

echo "Checking workspace-scoped composite foreign keys..."
unpaired_fks="$(run_sql "select count(*) from pg_constraint fk join pg_class c on c.oid=fk.conrelid join pg_namespace n on n.oid=c.relnamespace join pg_class r on r.oid=fk.confrelid where n.nspname='public' and fk.contype='f' and exists(select 1 from information_schema.columns where table_schema='public' and table_name=c.relname and column_name='workspace_id') and exists(select 1 from information_schema.columns where table_schema='public' and table_name=r.relname and column_name='workspace_id') and (array_position(fk.conkey, (select attnum from pg_attribute where attrelid=c.oid and attname='workspace_id')) is null or array_position(fk.confkey, (select attnum from pg_attribute where attrelid=r.oid and attname='workspace_id')) is null) and not exists(select 1 from pg_constraint cfk where cfk.conrelid=fk.conrelid and cfk.confrelid=fk.confrelid and cfk.contype='f' and array_position(cfk.conkey, (select attnum from pg_attribute where attrelid=c.oid and attname='workspace_id')) is not null and array_position(cfk.confkey, (select attnum from pg_attribute where attrelid=r.oid and attname='workspace_id')) is not null and fk.conkey[1]=any(cfk.conkey[2:]) and fk.confkey[1]=any(cfk.confkey[2:]));" | tr -d '\r')"
[ "$unpaired_fks" = "0" ] || fail "workspace-scoped foreign keys without composite counterpart count=$unpaired_fks"
echo "OK workspace-scoped composite foreign keys"

echo "Checking resolver function privileges..."
resolver_bad="$(run_sql "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('resolve_published_asset','resolve_affiliate_link') and (not p.prosecdef or coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=public%' or has_function_privilege('public', p.oid, 'EXECUTE'));" | tr -d '\r')"
[ "$resolver_bad" = "0" ] || fail "resolver functions missing security-definer/search_path hardening or exposed to PUBLIC count=$resolver_bad"
echo "OK resolver function privileges"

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

if [[ ! "$ROLE_SET" =~ ^(all|app)$ ]]; then
  fail "invalid ROLE_SET: $ROLE_SET"
fi

validate_role_name() {
  local role_name="$1"
  if [[ ! "$role_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
    fail "invalid role name: $role_name"
  fi
}

check_role_flags() {
  local role_name="$1"
  local label="$2"
  local info super bypass
  info="$(run_sql "select rolname, rolsuper, rolbypassrls from pg_roles where rolname='${role_name}';" | tr -d '\r')"
  [ -n "$info" ] || fail "$label role missing: $role_name"
  echo "$label $info"
  super="$(echo "$info" | awk -F'|' '{print $2}')"
  bypass="$(echo "$info" | awk -F'|' '{print $3}')"
  [ "$super" = "f" ] || fail "$label role is superuser: $info"
  [ "$bypass" = "f" ] || fail "$label role has BYPASSRLS: $info"
}

if [ -n "$APP_ROLE" ]; then
  validate_role_name "$APP_ROLE"
  echo "Checking app role flags..."
  check_role_flags "$APP_ROLE" "APP_ROLE"
  resolver_grants="$(run_sql "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('resolve_published_asset','resolve_affiliate_link') and not has_function_privilege('${APP_ROLE}', p.oid, 'EXECUTE');" | tr -d '\r')"
  [ "$resolver_grants" = "0" ] || fail "app role missing resolver execute grants count=$resolver_grants"
  echo "OK app role is least-privilege with resolver execute grants"
fi

if [ "$ROLE_SET" = "all" ]; then
  for role_name in "$MIGRATOR_ROLE" "$WORKER_ROLE" "$READONLY_ROLE" "$PUBLISHER_ROLE"; do
    validate_role_name "$role_name"
  done
  echo "Checking full DB role suite..."
  check_role_flags "$MIGRATOR_ROLE" "MIGRATOR_ROLE"
  check_role_flags "$WORKER_ROLE" "WORKER_ROLE"
  check_role_flags "$READONLY_ROLE" "READONLY_ROLE"
  check_role_flags "$PUBLISHER_ROLE" "PUBLISHER_ROLE"

  migrator_schema="$(run_sql "select has_schema_privilege('${MIGRATOR_ROLE}', 'public', 'CREATE');" | tr -d '\r')"
  [ "$migrator_schema" = "t" ] || fail "migrator role missing CREATE on public schema"
  migrator_crud="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and not (has_table_privilege('${MIGRATOR_ROLE}', c.oid, 'SELECT') and has_table_privilege('${MIGRATOR_ROLE}', c.oid, 'INSERT') and has_table_privilege('${MIGRATOR_ROLE}', c.oid, 'UPDATE') and has_table_privilege('${MIGRATOR_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
  [ "$migrator_crud" = "0" ] || fail "migrator role missing CRUD grants on $migrator_crud tables"
  worker_crud="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and not (has_table_privilege('${WORKER_ROLE}', c.oid, 'SELECT') and has_table_privilege('${WORKER_ROLE}', c.oid, 'INSERT') and has_table_privilege('${WORKER_ROLE}', c.oid, 'UPDATE') and has_table_privilege('${WORKER_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
  [ "$worker_crud" = "0" ] || fail "worker role missing CRUD grants on $worker_crud tables"
  readonly_select="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and not has_table_privilege('${READONLY_ROLE}', c.oid, 'SELECT');" | tr -d '\r')"
  [ "$readonly_select" = "0" ] || fail "readonly role missing SELECT grants on $readonly_select tables"
  readonly_writes="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and (has_table_privilege('${READONLY_ROLE}', c.oid, 'INSERT') or has_table_privilege('${READONLY_ROLE}', c.oid, 'UPDATE') or has_table_privilege('${READONLY_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
  [ "$readonly_writes" = "0" ] || fail "readonly role has write grants on $readonly_writes tables"
  publisher_resolvers="$(run_sql "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('resolve_published_asset','resolve_affiliate_link') and not has_function_privilege('${PUBLISHER_ROLE}', p.oid, 'EXECUTE');" | tr -d '\r')"
  [ "$publisher_resolvers" = "0" ] || fail "publisher resolver role missing resolver execute grants count=$publisher_resolvers"
  publisher_tables="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and (has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'SELECT') or has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'INSERT') or has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'UPDATE') or has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
  [ "$publisher_tables" = "0" ] || fail "publisher resolver role has table grants on $publisher_tables tables"
  echo "OK full DB role suite grants"
fi

echo "Tables without workspace_id (review expected):"
run_sql "select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname not in ('typeorm_migrations') and not exists(select 1 from information_schema.columns col where col.table_schema='public' and col.table_name=c.relname and col.column_name='workspace_id') order by c.relname;" | tr -d '\r'

echo "DB security verification passed."
