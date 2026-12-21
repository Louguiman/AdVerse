#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infrastructure/compose/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-adverse}"
POSTGRES_DB="${POSTGRES_DB:-adverse}"
APP_ROLE="${APP_ROLE:-adverse_app}"
APP_ROLE_PASSWORD="${APP_ROLE_PASSWORD:-}"

if [[ ! "$APP_ROLE" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
  echo "FAIL invalid APP_ROLE: $APP_ROLE" >&2
  exit 1
fi

if [[ "$APP_ROLE_PASSWORD" == *$'\n'* || "$APP_ROLE_PASSWORD" == *$'\r'* ]]; then
  echo "FAIL APP_ROLE_PASSWORD must be a single line" >&2
  exit 1
fi

password_sql=""
if [ -n "$APP_ROLE_PASSWORD" ]; then
  pw_tag="adverse_pw_$$_$RANDOM"
  while [[ "$APP_ROLE_PASSWORD" == *"$pw_tag"* ]]; do
    pw_tag="adverse_pw_$$_$RANDOM"
  done
  password_sql="ALTER ROLE ${APP_ROLE} WITH LOGIN PASSWORD \$${pw_tag}\$${APP_ROLE_PASSWORD}\$${pw_tag}\$;"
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

fail() {
  echo "FAIL $1" >&2
  exit 1
}

echo "Provisioning least-privilege application role ${APP_ROLE}..."
run_sql <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
    CREATE ROLE ${APP_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
\$\$;

ALTER ROLE ${APP_ROLE} WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
${password_sql}

GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${APP_ROLE};
GRANT USAGE ON SCHEMA public TO ${APP_ROLE};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE};
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${APP_ROLE};

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${APP_ROLE};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${APP_ROLE};
SQL

role_info="$(run_sql "select rolname, rolsuper, rolbypassrls from pg_roles where rolname='${APP_ROLE}';" | tr -d '\r')"
[ -n "$role_info" ] || fail "application role missing: $APP_ROLE"
role_super="$(echo "$role_info" | awk -F'|' '{print $2}')"
role_bypass="$(echo "$role_info" | awk -F'|' '{print $3}')"
[ "$role_super" = "f" ] || fail "application role is superuser: $role_info"
[ "$role_bypass" = "f" ] || fail "application role has BYPASSRLS: $role_info"

missing_grants="$(run_sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname <> 'typeorm_migrations' and not (has_table_privilege('${APP_ROLE}', c.oid, 'SELECT') and has_table_privilege('${APP_ROLE}', c.oid, 'INSERT') and has_table_privilege('${APP_ROLE}', c.oid, 'UPDATE') and has_table_privilege('${APP_ROLE}', c.oid, 'DELETE'));" | tr -d '\r')"
[ "$missing_grants" = "0" ] || fail "application role missing CRUD grants on $missing_grants tables"

echo "OK application role $role_info"
echo "DB role provisioning passed."
