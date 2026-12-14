#!/usr/bin/env bash
# Applies every migration in internal/store/migrations to an EMPTY
# PostgreSQL database with 'server migrate' and checks the result:
#
#   1. the database starts empty, so every migration applies from scratch;
#   2. the first run applies one migration per file;
#   3. schema_migrations records exactly the versions and names of the files;
#   4. the indexes from 0004_list_filter_indexes.sql exist and are valid;
#   5. a second run applies nothing and exits 0.
#
# Usage (from the repository root):
#
#   DATABASE_URL=postgres://user:pass@127.0.0.1:5432/db?sslmode=disable \
#     .github/scripts/verify-migrations.sh
#
# Environment:
#   DATABASE_URL   required; a throwaway database that has no tables yet.
#   SERVER_BIN     optional; a prebuilt server binary. Built from
#                  ./cmd/server into a temporary directory when unset.
#
# Needs bash, git, go and psql on PATH.
#
# 'server migrate' loads the full service configuration, which requires a
# JWT secret and an encryption key. Neither is used by migrations, so the
# script generates random throwaway values for the run and never prints them.

set -euo pipefail

fail() {
  echo "::error title=Migrations from scratch::$*" >&2
  echo "FAIL: $*" >&2
  exit 1
}

: "${DATABASE_URL:?DATABASE_URL must point at an empty throwaway database}"

repo_root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$repo_root"
migrations_dir="internal/store/migrations"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

command -v psql >/dev/null 2>&1 || fail "psql is not on PATH"

# tr drops the carriage returns psql writes on Windows.
sql() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -At -c "$1" | tr -d '\r'; }

# Expected migrations, derived from the files: "version name" per line in
# version order, using the same NNNN_description.sql rule as the migrator.
expected="$work/expected.txt"
shopt -s nullglob
files=("$migrations_dir"/*.sql)
shopt -u nullglob
[ "${#files[@]}" -gt 0 ] || fail "no migration files found in $migrations_dir"
for f in "${files[@]}"; do
  base="$(basename "$f" .sql)"
  prefix="${base%%_*}"
  name="${base#*_}"
  [[ "$prefix" =~ ^[0-9]+$ ]] || fail "migration $f is not named NNNN_description.sql"
  echo "$((10#$prefix)) $name"
done | sort -n > "$expected"
expected_count="$(wc -l < "$expected" | tr -d ' ')"
echo "Found $expected_count migration file(s) in $migrations_dir"

if [ -z "${SERVER_BIN:-}" ]; then
  SERVER_BIN="$work/server$(go env GOEXE)"
  echo "Building ./cmd/server"
  go build -o "$SERVER_BIN" ./cmd/server
fi

run_migrate() {
  ENVIRONMENT=test \
  LOG_LEVEL=warn \
  DATABASE_URL="$DATABASE_URL" \
  DB_MIN_CONNS=0 \
  DB_MAX_CONNS=2 \
  JWT_SECRET="$throwaway_jwt" \
  ENCRYPTION_KEY="$throwaway_key" \
    "$SERVER_BIN" migrate
}
throwaway_jwt="$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
throwaway_key="$(head -c 32 /dev/urandom | base64 | tr -d '\n')"

echo "Checking the database is empty"
existing="$(sql "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')")"
[ "$existing" = "0" ] || fail "database is not empty ($existing table(s)); point DATABASE_URL at a new database"

echo "Running 'server migrate' (first run)"
first="$(run_migrate)" || fail "first 'server migrate' run failed (error above)"
echo "$first"
[ "$first" = "applied $expected_count migration(s)" ] ||
  fail "first run should apply $expected_count migration(s), got: $first"

echo "Checking schema_migrations against the migration files"
recorded="$work/recorded.txt"
sql "SELECT version || ' ' || name FROM schema_migrations ORDER BY version" > "$recorded"
if ! diff -u "$expected" "$recorded"; then
  fail "schema_migrations does not match the files in $migrations_dir (diff above: - files, + database)"
fi
echo "schema_migrations records all $expected_count migration(s)"

echo "Checking the list filter indexes from 0004"
for idx in observations_status_effective_idx audit_log_resource_type_occurred_idx patients_active_created_idx; do
  state="$(sql "SELECT i.indisvalid AND i.indisready FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = current_schema() AND c.relname = '$idx'")"
  case "$state" in
    t) echo "  $idx: valid" ;;
    f) fail "index $idx exists but is not valid" ;;
    *) fail "index $idx is missing" ;;
  esac
done

echo "Running 'server migrate' again (must apply nothing)"
second="$(run_migrate)" || fail "second 'server migrate' run failed (error above)"
echo "$second"
[ "$second" = "applied 0 migration(s)" ] ||
  fail "second run should apply nothing, got: $second"
after="$(sql "SELECT count(*) FROM schema_migrations")"
[ "$after" = "$expected_count" ] ||
  fail "schema_migrations has $after row(s) after the second run, expected $expected_count"

echo "OK: $expected_count migration(s) applied from scratch, indexes valid, second run applied nothing"

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Migrations from scratch"
    echo
    echo "| Check | Result |"
    echo "| --- | --- |"
    echo "| Migrations applied to an empty database | $expected_count of $expected_count |"
    echo "| schema_migrations matches the files | yes |"
    echo "| 0004 list filter indexes valid | 3 of 3 |"
    echo "| Second run applied | 0 |"
  } >> "$GITHUB_STEP_SUMMARY"
fi
