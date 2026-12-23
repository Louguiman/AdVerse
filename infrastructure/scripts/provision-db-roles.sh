#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infrastructure/compose/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-adverse}"
POSTGRES_DB="${POSTGRES_DB:-adverse}"
APP_ROLE="${APP_ROLE:-adverse_app}"
APP_ROLE_PASSWORD="${APP_ROLE_PASSWORD:-}"
MIGRATOR_ROLE="${MIGRATOR_ROLE:-adverse_migrator}"
MIGRATOR_ROLE_PASSWORD="${MIGRATOR_ROLE_PASSWORD:-}"
WORKER_ROLE="${WORKER_ROLE:-adverse_worker}"
WORKER_ROLE_PASSWORD="${WORKER_ROLE_PASSWORD:-}"
READONLY_ROLE="${READONLY_ROLE:-adverse_readonly}"
READONLY_ROLE_PASSWORD="${READONLY_ROLE_PASSWORD:-}"
PUBLISHER_ROLE="${PUBLISHER_ROLE:-adverse_publisher_resolver}"
PUBLISHER_ROLE_PASSWORD="${PUBLISHER_ROLE_PASSWORD:-}"
ROLE_SET="${ROLE_SET:-all}"

validate_role_name() {
  local role_name="$1"
  if [[ ! "$role_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
    echo "FAIL invalid role name: $role_name" >&2
    exit 1
  fi
}

validate_password() {
  local label="$1"
  local value="$2"
  if [[ "$value" == *$'\n'* || "$value" == *$'\r'* ]]; then
    echo "FAIL $label must be a single line" >&2
    exit 1
  fi
}

if [[ ! "$POSTGRES_DB" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
  echo "FAIL invalid POSTGRES_DB: $POSTGRES_DB" >&2
  exit 1
fi

for role_name in "$APP_ROLE" "$MIGRATOR_ROLE" "$WORKER_ROLE" "$READONLY_ROLE" "$PUBLISHER_ROLE"; do
  validate_role_name "$role_name"
done

validate_password APP_ROLE_PASSWORD "$APP_ROLE_PASSWORD"
validate_password MIGRATOR_ROLE_PASSWORD "$MIGRATOR_ROLE_PASSWORD"
validate_password WORKER_ROLE_PASSWORD "$WORKER_ROLE_PASSWORD"
validate_password READONLY_ROLE_PASSWORD "$READONLY_ROLE_PASSWORD"
validate_password PUBLISHER_ROLE_PASSWORD "$PUBLISHER_ROLE_PASSWORD"

if [[ ! "$ROLE_SET" =~ ^(all|app)$ ]]; then
  echo "FAIL ROLE_SET must be 'all' or 'app'" >&2
  exit 1
fi

if command -v psql >/dev/null 2>&1; then
  USE_HOST_TOOLS=true
else
  USE_HOST_TOOLS=false
fi

PSQL_ARGS=(-v ON_ERROR_STOP=1 -Atq)

run_sql() {
  if $USE_HOST_TOOLS; then
    : "${DATABASE_URL:?DATABASE_URL is required when host psql is used}"
    if [ "$#" -gt 0 ]; then
      psql "$DATABASE_URL" "${PSQL_ARGS[@]}" -c "$1"
    else
      psql "$DATABASE_URL" "${PSQL_ARGS[@]}"
    fi
  else
    if [ "$#" -gt 0 ]; then
      docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "${PSQL_ARGS[@]}" -c "$1"
    else
      docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "${PSQL_ARGS[@]}"
    fi
  fi
}

run_sql_stdin() {
  if $USE_HOST_TOOLS; then
    : "${DATABASE_URL:?DATABASE_URL is required when host psql is used}"
    psql "$DATABASE_URL" "${PSQL_ARGS[@]}"
  else
    docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "${PSQL_ARGS[@]}"
  fi
}

fail() {
  echo "FAIL $1" >&2
  exit 1
}

password_sql() {
  local role_name="$1"
  local password="$2"
  if [ -z "$password" ]; then
    return 0
  fi
  local pw_tag="adverse_pw_$$_$RANDOM"
  while [[ "$password" == *"$pw_tag"* ]]; do
    pw_tag="adverse_pw_$$_$RANDOM"
  done
  printf "ALTER ROLE %s WITH LOGIN PASSWORD \$%s\$%s\$%s\$;" "$role_name" "$pw_tag" "$password" "$pw_tag"
}

ensure_role() {
  local role_name="$1"
  run_sql <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role_name}') THEN
    CREATE ROLE ${role_name} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
\$\$;
ALTER ROLE ${role_name} WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
SQL
}

revoke_common() {
  local role_name="$1"
  run_sql <<SQL
REVOKE ALL PRIVILEGES ON DATABASE ${POSTGRES_DB} FROM ${role_name};
REVOKE ALL PRIVILEGES ON SCHEMA public FROM ${role_name};
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM ${role_name};
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM ${role_name};
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM ${role_name};
SQL
}

grant_app_like() {
  local role_name="$1"
  run_sql <<SQL
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${role_name};
GRANT USAGE ON SCHEMA public TO ${role_name};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role_name};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role_name};
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${role_name};
SQL
}

grant_migrator() {
  local role_name="$1"
  run_sql <<SQL
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${role_name};
GRANT USAGE, CREATE ON SCHEMA public TO ${role_name};
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ${role_name};
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO ${role_name};
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON TABLES TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON SEQUENCES TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${role_name};
SQL
}

grant_readonly() {
  local role_name="$1"
  run_sql <<SQL
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${role_name};
GRANT USAGE ON SCHEMA public TO ${role_name};
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${role_name};
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ${role_name};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO ${role_name};
SQL
}

grant_publisher() {
  local role_name="$1"
  run_sql <<SQL
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${role_name};
GRANT USAGE ON SCHEMA public TO ${role_name};
DO \$\$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'resolve_published_asset'
      AND pg_get_function_identity_arguments(p.oid) = 'p_hostname text'
  ) THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.resolve_published_asset(text) TO ${role_name}';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'resolve_affiliate_link'
      AND pg_get_function_identity_arguments(p.oid) = 'p_token text'
  ) THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.resolve_affiliate_link(text) TO ${role_name}';
  END IF;
END
\$\$;
SQL
}

provision_role() {
  local role_name="$1"
  local password="$2"
  local grant_fn="$3"
  echo "Provisioning ${role_name}..."
  ensure_role "$role_name"
  revoke_common "$role_name"
  "$grant_fn" "$role_name"
  local pw_sql
  pw_sql="$(password_sql "$role_name" "$password")"
  if [ -n "$pw_sql" ]; then
    printf '%s\n' "$pw_sql" | run_sql_stdin
  fi

  local role_info role_super role_bypass
  role_info="$(run_sql "select rolname, rolsuper, rolbypassrls from pg_roles where rolname='${role_name}';" | tr -d '\r')"
  [ -n "$role_info" ] || fail "application role missing: $role_name"
  role_super="$(echo "$role_info" | awk -F'|' '{print $2}')"
  role_bypass="$(echo "$role_info" | awk -F'|' '{print $3}')"
  [ "$role_super" = "f" ] || fail "role is superuser: $role_info"
  [ "$role_bypass" = "f" ] || fail "role has BYPASSRLS: $role_info"
  echo "OK role $role_info"
}

provision_role "$APP_ROLE" "$APP_ROLE_PASSWORD" grant_app_like

if [ "$ROLE_SET" = "all" ]; then
  provision_role "$MIGRATOR_ROLE" "$MIGRATOR_ROLE_PASSWORD" grant_migrator
  provision_role "$WORKER_ROLE" "$WORKER_ROLE_PASSWORD" grant_app_like
  provision_role "$READONLY_ROLE" "$READONLY_ROLE_PASSWORD" grant_readonly
  provision_role "$PUBLISHER_ROLE" "$PUBLISHER_ROLE_PASSWORD" grant_publisher
fi

missing_grants="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and not (has_table_privilege('${APP_ROLE}', c.oid, 'SELECT') and has_table_privilege('${APP_ROLE}', c.oid, 'INSERT') and has_table_privilege('${APP_ROLE}', c.oid, 'UPDATE') and has_table_privilege('${APP_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
[ "$missing_grants" = "0" ] || fail "application role missing CRUD grants on $missing_grants tables"

if [ "$ROLE_SET" = "all" ]; then
  missing_readonly="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and not has_table_privilege('${READONLY_ROLE}', c.oid, 'SELECT');" | tr -d '\r')"
  [ "$missing_readonly" = "0" ] || fail "readonly role missing SELECT grants on $missing_readonly tables"
  readonly_writes="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and (has_table_privilege('${READONLY_ROLE}', c.oid, 'INSERT') or has_table_privilege('${READONLY_ROLE}', c.oid, 'UPDATE') or has_table_privilege('${READONLY_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
  [ "$readonly_writes" = "0" ] || fail "readonly role has write grants on $readonly_writes tables"
  publisher_exec="$(run_sql "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('resolve_published_asset','resolve_affiliate_link') and not has_function_privilege('${PUBLISHER_ROLE}', p.oid, 'EXECUTE');" | tr -d '\r')"
  [ "$publisher_exec" = "0" ] || fail "publisher resolver role missing resolver execute grants count=$publisher_exec"
  publisher_tables="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and (has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'SELECT') or has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'INSERT') or has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'UPDATE') or has_table_privilege('${PUBLISHER_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
  [ "$publisher_tables" = "0" ] || fail "publisher resolver role has table grants on $publisher_tables tables"
fi

echo "DB role provisioning passed."
