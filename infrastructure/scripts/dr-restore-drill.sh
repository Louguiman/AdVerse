#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infrastructure/compose/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-adverse}"
POSTGRES_DB="${POSTGRES_DB:-adverse}"
DRILL_DB="${RESTORE_DRILL_DB:-adverse_restore_drill_$(date +%s)}"
DUMP_FILE="$(mktemp "${TMPDIR:-/tmp}/adverse-restore-drill.XXXXXX.dump")"
DRILL_CREATED=false
USE_HOST_TOOLS=false

if command -v pg_dump >/dev/null 2>&1 && command -v pg_restore >/dev/null 2>&1 && command -v psql >/dev/null 2>&1; then
  USE_HOST_TOOLS=true
fi

if ! $USE_HOST_TOOLS; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "PostgreSQL client tools are missing and docker is unavailable." >&2
    exit 2
  fi
  if ! docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" true >/dev/null 2>&1; then
    echo "PostgreSQL client tools are missing and the compose service '$POSTGRES_SERVICE' is unavailable." >&2
    exit 2
  fi
fi

if $USE_HOST_TOOLS; then
  : "${DATABASE_URL:?DATABASE_URL is required when host PostgreSQL tools are used}"
  DRILL_URL="$(node -e "const u=new URL(process.env.DATABASE_URL); u.pathname='/${DRILL_DB}'; console.log(u.toString())")"
fi

cleanup() {
  rm -f "$DUMP_FILE"
  if [ "$DRILL_CREATED" = true ]; then
    if $USE_HOST_TOOLS; then
      psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$DRILL_DB\" WITH (FORCE)" >/dev/null 2>&1 || true
    else
      docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$DRILL_DB\" WITH (FORCE)" >/dev/null 2>&1 || true
    fi
  fi
}
trap cleanup EXIT

source_query() {
  local sql="$1"
  if $USE_HOST_TOOLS; then
    psql "$DATABASE_URL" -Atc "$sql"
  else
    docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$sql"
  fi
}

drill_query() {
  local sql="$1"
  if $USE_HOST_TOOLS; then
    psql "$DRILL_URL" -Atc "$sql"
  else
    docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$DRILL_DB" -Atc "$sql"
  fi
}

compare() {
  local label="$1"
  local sql="$2"
  local source_value restored_value
  source_value="$(source_query "$sql" | tr -d '\r')"
  restored_value="$(drill_query "$sql" | tr -d '\r')"
  if [ "$source_value" != "$restored_value" ]; then
    echo "FAIL $label source=$source_value restored=$restored_value" >&2
    exit 1
  fi
  echo "OK $label=$source_value"
}

echo "Dumping source database..."
if $USE_HOST_TOOLS; then
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$DUMP_FILE"
else
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges > "$DUMP_FILE"
fi

echo "Creating restore database $DRILL_DB..."
if $USE_HOST_TOOLS; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$DRILL_DB\"" >/dev/null
else
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$DRILL_DB\"" >/dev/null
fi
DRILL_CREATED=true

echo "Restoring dump..."
if $USE_HOST_TOOLS; then
  pg_restore --dbname="$DRILL_URL" --no-owner --no-privileges "$DUMP_FILE"
else
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" pg_restore -U "$POSTGRES_USER" -d "$DRILL_DB" --no-owner --no-privileges < "$DUMP_FILE"
fi

echo "Comparing restored database..."
compare migrations "SELECT count(*) FROM typeorm_migrations"
compare workspaces "SELECT count(*) FROM workspaces"
compare rls_tables "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity"

echo "Restore drill passed."
