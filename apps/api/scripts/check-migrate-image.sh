#!/usr/bin/env bash
# Checks a built chatofy-migrate image on this machine's architecture: what it
# carries, what it refuses, and that it takes a freshly split database over as
# each service's own role.
#
#   PG_ADMIN_URL=postgresql://chatofy:chatofy@localhost:5432 \
#     apps/api/scripts/check-migrate-image.sh chatofy-migrate:check
#
# PG_ADMIN_URL is a superuser on a DISPOSABLE server, with no database in the
# path. The check creates `chatofy_migrate_check` there and the four
# cluster-wide <svc>_svc roles the split creates, with a password generated per
# run, refuses to start if any of them exists already, and drops them on exit.
#
# What it checks:
#   - the image runs as a non-root user and carries no application code;
#   - the Prisma CLI starts and finds its schema engine for this architecture;
#   - the entrypoint refuses a missing or schema-less SERVICE, and a URL
#     without ?schema=<svc>;
#   - the monolith chain (deployed with this checkout's prisma.config.ts
#     mounted in, the image carries no monolith config) is split by
#     deploy/db-split/split-database.sh, as production will be;
#   - for each schema-owning service, as its own role: `migrate status` reports
#     the baseline as pending, `migrate resolve --applied` marks it, then
#     `migrate status` is up to date and the image's default command,
#     `migrate deploy`, applies nothing.
#
# Needs docker, psql (15+, for the split's \getenv) and GNU find on PATH.
# Containers use the host network, so localhost in PG_ADMIN_URL reaches the
# same server from inside them.
set -euo pipefail

IMAGE=${1:?usage: check-migrate-image.sh <image>}
: "${PG_ADMIN_URL:?superuser URL of a disposable Postgres server, no database}"
DB=chatofy_migrate_check
SERVICES=(identity workspace billing conference)
REPO=$(cd "$(dirname "$0")/../../.." && pwd)
CLI=/app/node_modules/prisma/build/index.js

fail() { echo "FAIL (migrate image): $*" >&2; exit 1; }
upper() { echo "$1" | tr '[:lower:]' '[:upper:]'; }

admin_db_url="${PG_ADMIN_URL%/}/$DB"
server=${PG_ADMIN_URL#*@}
server=${server%/}
psql_admin() { psql "${PG_ADMIN_URL%/}/postgres" --no-psqlrc -v ON_ERROR_STOP=1 -Atq "$@"; }

created=0
cleanup() {
  local status=$?
  if [[ $created -eq 1 ]]; then
    psql_admin -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null 2>&1 || true
    for s in "${SERVICES[@]}"; do
      psql_admin -c "DROP ROLE IF EXISTS ${s}_svc" >/dev/null 2>&1 || true
    done
  fi
  exit "$status"
}
trap cleanup EXIT

in_image() { docker run --rm --entrypoint sh "$IMAGE" -c "$1"; }

# Runs the image's own entrypoint for one service, as its own role.
migrate() {
  local s=$1; shift
  docker run --rm --network host \
    -e SERVICE="$s" \
    -e "$(upper "$s")_DATABASE_URL=postgresql://${s}_svc:${PASSWORD}@${server}/${DB}?schema=$s" \
    "$IMAGE" "$@"
}

# 1. What the image is.
[[ $(in_image 'id -u') != 0 ]] || fail "runs as root"
in_image 'test ! -e /app/dist && test ! -e /app/src' || fail "carries application code"
in_image 'test -f /app/prisma/schema.prisma && test -d /app/prisma/migrations' ||
  fail "no monolith schema and chain under /app/prisma"
for s in "${SERVICES[@]}"; do
  in_image "test -f /app/prisma/$s/prisma.config.ts && test -d /app/prisma/$s/migrations" ||
    fail "no prisma/$s config and chain"
done
version=$(docker run --rm --entrypoint node "$IMAGE" "$CLI" --version) || fail "prisma --version failed"
echo "$version"
grep -q '^Schema Engine *: schema-engine-cli' <<<"$version" || fail "the CLI found no schema engine"
echo "ok: non-root, no application code, prisma CLI and schema engine present"

# 2. What the entrypoint refuses.
expect_refusal() {
  local why=$1 pattern=$2; shift 2
  local out code=0
  out=$("$@" 2>&1) || code=$?
  [[ $code -ne 0 ]] || fail "accepted $why"
  grep -q -- "$pattern" <<<"$out" || { echo "$out" >&2; fail "refused $why without naming it"; }
  echo "ok: refuses $why"
}

# A command the entrypoint must turn away before Prisma starts: exit 2, its
# own message, and no line Prisma prints once it has loaded a config. The URL
# is valid but unreachable, so even a command that slipped through could not
# touch a database.
expect_entrypoint_refusal() {
  local out code=0
  out=$(docker run --rm -e SERVICE=identity \
    -e IDENTITY_DATABASE_URL='postgresql://u:p@127.0.0.1:1/db?schema=identity' \
    "$IMAGE" "$@" 2>&1) || code=$?
  [[ $code -eq 2 ]] || { echo "$out" >&2; fail "'$*' exited $code, not the entrypoint's refusal (2)"; }
  grep -q "^migrate image: " <<<"$out" || { echo "$out" >&2; fail "'$*' refused without the entrypoint's message"; }
  if grep -qi "prisma" <<<"$(grep -v '^migrate image: \|^accepted: ' <<<"$out")"; then
    echo "$out" >&2; fail "'$*' reached the Prisma CLI"
  fi
  echo "ok: the entrypoint refuses '$*' before Prisma starts"
}
expect_refusal "no SERVICE" "SERVICE must name" docker run --rm "$IMAGE"
expect_refusal "SERVICE=realtime-translate" "SERVICE must name" \
  docker run --rm -e SERVICE=realtime-translate "$IMAGE"
expect_refusal "a URL without ?schema" "must carry exactly one ?schema=identity" \
  docker run --rm -e SERVICE=identity \
  -e IDENTITY_DATABASE_URL=postgresql://u:p@127.0.0.1:1/db "$IMAGE" migrate status
expect_refusal "a URL with two schema parameters" "must carry exactly one ?schema=identity" \
  docker run --rm -e SERVICE=identity \
  -e 'IDENTITY_DATABASE_URL=postgresql://u:p@127.0.0.1:1/db?schema=identity&schema=public' \
  "$IMAGE" migrate status
expect_entrypoint_refusal migrate reset --force
expect_entrypoint_refusal db push
expect_entrypoint_refusal db execute --stdin
expect_entrypoint_refusal migrate dev
expect_entrypoint_refusal studio
expect_entrypoint_refusal migrate status -- --config x
expect_entrypoint_refusal migrate deploy --schema x
expect_entrypoint_refusal migrate deploy --config=/tmp/x.ts
expect_entrypoint_refusal migrate status --url postgresql://u:p@127.0.0.1:1/db
expect_entrypoint_refusal migrate deploy extra
expect_entrypoint_refusal migrate resolve --applied
expect_entrypoint_refusal migrate resolve --applied '0_init;rm'
expect_entrypoint_refusal 'migrate deploy'

# 3. A monolith database at the head of this checkout's chain, then split.
[[ -z $(psql_admin -c "SELECT 1 FROM pg_database WHERE datname = '$DB'") ]] ||
  fail "$DB already exists; point PG_ADMIN_URL at a disposable server"
# An existing role keeps its own password through the split, so this run could
# not log in as it, and dropping it on exit would not be this run's to do.
existing=$(psql_admin -c "SELECT string_agg(rolname, ', ') FROM pg_roles WHERE rolname IN ('identity_svc', 'workspace_svc', 'billing_svc', 'conference_svc')")
[[ -z $existing ]] || fail "roles already exist ($existing); point PG_ADMIN_URL at a disposable server"
psql_admin -c "CREATE DATABASE $DB"
created=1
docker run --rm --network host \
  -e DATABASE_URL="$admin_db_url" \
  -v "$REPO/apps/api/prisma.config.ts:/app/prisma.config.ts:ro" \
  --entrypoint node "$IMAGE" "$CLI" migrate deploy --config /app/prisma.config.ts

# Hex, so the password needs no escaping in a URL.
PASSWORD=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
for s in "${SERVICES[@]}"; do export "$(upper "$s")_SVC_PASSWORD=$PASSWORD"; done
"$REPO/deploy/db-split/split-database.sh" "$admin_db_url"

# 4. Each service takes its schema over, as its own role.
for s in "${SERVICES[@]}"; do
  if out=$(migrate "$s" migrate status 2>&1); then
    echo "$out" >&2; fail "$s: status before the baseline was resolved reported nothing pending"
  fi
  grep -q "0_init_$s" <<<"$out" || { echo "$out" >&2; fail "$s: status did not list 0_init_$s as pending"; }

  migrate "$s" migrate resolve --applied "0_init_$s"

  out=$(migrate "$s" migrate status 2>&1) || { echo "$out" >&2; fail "$s: status failed after resolve"; }
  grep -q "Database schema is up to date" <<<"$out" || { echo "$out" >&2; fail "$s: status is not up to date"; }

  # No arguments: the image's default command.
  out=$(migrate "$s" 2>&1) || { echo "$out" >&2; fail "$s: migrate deploy failed"; }
  grep -q "No pending migrations to apply" <<<"$out" || { echo "$out" >&2; fail "$s: migrate deploy applied something"; }
  echo "ok: $s resolves its baseline, is up to date and deploys nothing, as ${s}_svc"
done
