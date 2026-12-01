#!/usr/bin/env bash
# Boots every split service from its own compiled entrypoint against a split
# database, each as its own Postgres role, and proves each one answers:
#
#   SPLIT_DB_ADDRESS=localhost:5432/chatofy_services SPLIT_ROLE_PASSWORD=... \
#   REDIS_URL=redis://localhost:6379 \
#     apps/api/scripts/boot-split-services-smoke.sh
#
# Needs `pnpm --filter api build` first, plus psql, curl and jq on PATH.
#
# What it checks:
#   - every main refuses to start without its split configuration, and says why;
#   - all five boot together, each reaching only its own schema, and /health
#     answers 200;
#   - identity logs in a user seeded into its schema; workspace, billing and
#     conference each answer one authenticated route that reads their own
#     tables; realtime-translate, which owns none, accepts the same token;
#   - the owner credits CLI, run with billing's environment as the billing
#     pod runs it, reads the ledger, grants that user credits (looking the
#     email up through identity's internal API) and voids the grant, and
#     billing's balance follows each step.
#
# Each process gets a clean environment (`env -i`), so nothing the caller
# exports leaks in. No DATABASE_URL at all: a split service needs only its own
# `<SVC>_DATABASE_URL`, and one that reached for a whole-database URL instead
# would fail to boot here rather than quietly answer from another database.
# (A repo-root .env is still read by every service; run this from a checkout
# without one to prove that last point.)
# Secrets are generated per run and never printed.
#
# It writes one throwaway login into identity's schema and deletes it on exit,
# and leaves one voided promo grant in billing's. Point it only at a rehearsal
# database, never at one anyone keeps.
set -euo pipefail

: "${SPLIT_DB_ADDRESS:?host:port/database of the split database}"
: "${SPLIT_ROLE_PASSWORD:?password of the <svc>_svc roles}"
: "${REDIS_URL:?the Redis the services share}"
BASE_PORT=${BASE_PORT:-4101}
HEALTH_TIMEOUT_S=${HEALTH_TIMEOUT_S:-60}

cd "$(dirname "$0")/.."
OUT=dist/services
SERVICES=(identity workspace billing conference realtime-translate)
for s in "${SERVICES[@]}"; do
  [[ -f $OUT/$s/main.js ]] || { echo "missing $OUT/$s/main.js: build the api first" >&2; exit 2; }
done

LOG_DIR=$(mktemp -d)
declare -A PORT PID
for i in "${!SERVICES[@]}"; do PORT[${SERVICES[$i]}]=$((BASE_PORT + i)); done

dump_logs() {
  for s in "${SERVICES[@]}"; do
    [[ -f $LOG_DIR/$s.log ]] || continue
    echo "----- $s log -----" >&2
    cat "$LOG_DIR/$s.log" >&2
  done
}

stop_all() {
  local status=$?
  for s in "${!PID[@]}"; do kill -TERM "${PID[$s]}" 2>/dev/null || true; done
  for s in "${!PID[@]}"; do
    for _ in $(seq 1 50); do kill -0 "${PID[$s]}" 2>/dev/null || break; sleep 0.2; done
    kill -KILL "${PID[$s]}" 2>/dev/null || true
  done
  if [[ -n ${email:-} ]]; then
    # Through stdin: psql interpolates :'email' there, never in -c.
    echo 'DELETE FROM identity."User" WHERE email = :'"'"'email'"'"';' |
      PGCONNECT_TIMEOUT=10 psql "$(db_admin_url identity)" --no-psqlrc -q \
        -v email="$email" >/dev/null 2>&1 || true
  fi
  if [[ $status -ne 0 ]]; then dump_logs; fi
  rm -rf "$LOG_DIR"
  exit "$status"
}
trap stop_all EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

random_token() { node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('hex'))"; }
upper() { echo "$1" | tr 'a-z-' 'A-Z_'; }

declare -A TOKEN
for s in "${SERVICES[@]:1}"; do TOKEN[$s]=$(random_token); done
JWT_SECRET=$(random_token)
JWT_PRIVATE_KEY=$(node -e "process.stdout.write(require('node:crypto').generateKeyPairSync('ed25519').privateKey.export({format:'der',type:'pkcs8'}).toString('base64'))")
url_of() { echo "http://127.0.0.1:${PORT[$1]}"; }
# Percent-encoded, so a password holding @, / or : still forms a valid URL.
ROLE_PASSWORD_IN_URL=$(node -e "process.stdout.write(encodeURIComponent(process.argv[1]))" "$SPLIT_ROLE_PASSWORD")
db_admin_url() { echo "postgresql://${1}_svc:${ROLE_PASSWORD_IN_URL}@${SPLIT_DB_ADDRESS}"; }
db_url_of() { echo "$(db_admin_url "$1")?schema=$1"; }

# The environment one service runs with: what requireSplitEnv asks of it, the
# keys the env schema requires, and nothing else. Only identity gets the
# signing key and the purpose-token secret; the others verify EdDSA access
# tokens through identity's JWKS and boot without either.
service_env() {
  local s=$1
  local -a vars=(
    "PATH=$PATH" "HOME=$HOME"
    "PORT=${PORT[$s]}" "SERVICE_NAME=$s" "EVENT_TRANSPORT=redis-stream"
    "REDIS_URL=$REDIS_URL"
    "CLOUDFLARE_REALTIME_APP_ID=placeholder" "CLOUDFLARE_REALTIME_APP_SECRET=placeholder"
  )
  case $s in
    identity)
      vars+=("AUTH_JWT_PRIVATE_KEY=$JWT_PRIVATE_KEY" "AUTH_JWT_SECRET=$JWT_SECRET")
      for c in "${SERVICES[@]:1}"; do vars+=("INTERNAL_TOKEN_$(upper "$c")=${TOKEN[$c]}"); done
      ;;
    billing)
      vars+=("IDENTITY_CLIENT=http" "IDENTITY_SERVICE_URL=$(url_of identity)")
      for c in "${SERVICES[@]:1}"; do vars+=("INTERNAL_TOKEN_$(upper "$c")=${TOKEN[$c]}"); done
      ;;
    *)
      vars+=("IDENTITY_CLIENT=http" "IDENTITY_SERVICE_URL=$(url_of identity)")
      vars+=("CREDIT_LEDGER=http" "BILLING_SERVICE_URL=$(url_of billing)")
      vars+=("INTERNAL_TOKEN_$(upper "$s")=${TOKEN[$s]}")
      ;;
  esac
  if [[ $s != realtime-translate ]]; then
    vars+=("$(upper "$s")_DATABASE_URL=$(db_url_of "$s")")
  fi
  printf '%s\n' "${vars[@]}"
}

# Replaces the calling shell with the service, so a background `$!` is the
# node process itself and stopping it leaves nothing behind. Call it in a
# subshell or in the background.
run_service() {
  local s=$1; shift
  local -a vars
  mapfile -t vars < <(service_env "$s")
  # Later assignments win, so a caller can unset one key by passing KEY=.
  exec "${RUN_PREFIX[@]}" env -i "${vars[@]}" "$@" node "$OUT/$s/main.js"
}

# 1. Fail closed: with its HTTP identity client (identity: its signing key)
#    taken away, each main exits non-zero naming the gap, before Nest starts.
#    A main that boots anyway would listen forever, so each try is bounded:
#    exit 0, or still running at the limit (124), both mean it started.
RUN_PREFIX=(timeout "$HEALTH_TIMEOUT_S")
# Identity is tried twice: without its signing key, and without the secret
# its purpose tokens derive from.
for try in "${SERVICES[@]}" identity:AUTH_JWT_SECRET; do
  s=${try%%:*}
  if [[ $try == *:* ]]; then missing=${try#*:}
  elif [[ $s == identity ]]; then missing=AUTH_JWT_PRIVATE_KEY
  else missing=IDENTITY_CLIENT; fi
  code=0
  (run_service "$s" "$missing=") >"$LOG_DIR/$s.log" 2>&1 || code=$?
  if [[ $code -eq 0 || $code -eq 124 ]]; then
    fail "$s started without $missing"
  fi
  grep -q "$s cannot start split" "$LOG_DIR/$s.log" ||
    fail "$s exited without requireSplitEnv's message"
  grep -q "$missing must" "$LOG_DIR/$s.log" || fail "$s did not name $missing"
  echo "ok: $s refuses to boot without $missing"
done
RUN_PREFIX=()

# 2. Boot all five. Identity first is not required: the others reach it per
#    request, not at boot.
for s in "${SERVICES[@]}"; do
  # Something already answering here would pass every check below for us.
  if [[ $(curl -s -o /dev/null --max-time 2 -w '%{http_code}' "$(url_of "$s")/health") != 000 ]]; then
    fail "port ${PORT[$s]} is already taken: stop whatever holds it first"
  fi
done
for s in "${SERVICES[@]}"; do
  run_service "$s" >"$LOG_DIR/$s.log" 2>&1 &
  PID[$s]=$!
done

for s in "${SERVICES[@]}"; do
  deadline=$((SECONDS + HEALTH_TIMEOUT_S))
  until [[ $(curl -s -o /dev/null -w '%{http_code}' "$(url_of "$s")/health") == 200 ]]; do
    kill -0 "${PID[$s]}" 2>/dev/null || fail "$s exited during boot"
    ((SECONDS < deadline)) || fail "$s /health not 200 within ${HEALTH_TIMEOUT_S}s"
    sleep 0.5
  done
  echo "ok: $s /health 200 on port ${PORT[$s]}"
done
for s in "${SERVICES[@]}"; do
  # requireSplitEnv warns when DATABASE_URL is present; none was passed.
  if grep -q 'DATABASE_URL is set' "$LOG_DIR/$s.log"; then
    fail "$s saw a DATABASE_URL nobody passed it"
  fi
  if grep -q 'AUTH_JWT_SECRET is set' "$LOG_DIR/$s.log"; then
    fail "$s warned about an AUTH_JWT_SECRET it should hold"
  fi
done
echo 'ok: every split service booted with no DATABASE_URL, and only identity with AUTH_JWT_SECRET'

# A deployment that still carries a whole-database URL keeps booting and says
# to remove it. The URL is dead, so a service that read it would fail instead.
warned_port=$((BASE_PORT + ${#SERVICES[@]}))
run_service identity "PORT=$warned_port" \
  'DATABASE_URL=postgresql://nobody:unused@127.0.0.1:9/nothing' \
  >"$LOG_DIR/identity-with-database-url.log" 2>&1 &
PID[identity-with-database-url]=$!
deadline=$((SECONDS + HEALTH_TIMEOUT_S))
until [[ $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$warned_port/health") == 200 ]]; do
  kill -0 "${PID[identity-with-database-url]}" 2>/dev/null ||
    fail "identity with a DATABASE_URL set exited during boot"
  ((SECONDS < deadline)) || fail "identity with a DATABASE_URL set: /health not 200 within ${HEALTH_TIMEOUT_S}s"
  sleep 0.5
done
grep -q 'DATABASE_URL is set' "$LOG_DIR/identity-with-database-url.log" ||
  fail "identity booted with a DATABASE_URL set but did not warn"
kill -TERM "${PID[identity-with-database-url]}" 2>/dev/null || true
echo 'ok: a split service with DATABASE_URL set boots and warns'

# Likewise a non-identity service still handed the purpose-token secret: it
# never reads it, so it boots, and says to remove it.
warned_port=$((BASE_PORT + ${#SERVICES[@]} + 1))
run_service billing "PORT=$warned_port" "AUTH_JWT_SECRET=$JWT_SECRET" \
  >"$LOG_DIR/billing-with-jwt-secret.log" 2>&1 &
PID[billing-with-jwt-secret]=$!
deadline=$((SECONDS + HEALTH_TIMEOUT_S))
until [[ $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$warned_port/health") == 200 ]]; do
  kill -0 "${PID[billing-with-jwt-secret]}" 2>/dev/null ||
    fail "billing with AUTH_JWT_SECRET set exited during boot"
  ((SECONDS < deadline)) || fail "billing with AUTH_JWT_SECRET set: /health not 200 within ${HEALTH_TIMEOUT_S}s"
  sleep 0.5
done
grep -q 'AUTH_JWT_SECRET is set' "$LOG_DIR/billing-with-jwt-secret.log" ||
  fail "billing booted with AUTH_JWT_SECRET set but did not warn"
kill -TERM "${PID[billing-with-jwt-secret]}" 2>/dev/null || true
echo 'ok: a non-identity service with AUTH_JWT_SECRET set boots and warns'

# 3. A user in identity's schema, written as identity's role.
email="split-smoke-$(random_token | cut -c1-12)@smoke.test"
password=$(random_token)
hash=$(node -e "require('argon2').hash(process.argv[1]).then((h) => process.stdout.write(h))" "$password")
PGCONNECT_TIMEOUT=10 psql "$(db_admin_url identity)" \
  --no-psqlrc -v ON_ERROR_STOP=1 -q \
  -v email="$email" -v hash="$hash" <<'SQL'
INSERT INTO identity."User" (id, email, "passwordHash", "updatedAt")
VALUES ('smoke-' || md5(random()::text), :'email', :'hash', now());
SQL

login=$(curl -s -w '\n%{http_code}' -X POST "$(url_of identity)/auth/login" \
  -H 'content-type: application/json' \
  -d "$(jq -n --arg e "$email" --arg p "$password" '{email: $e, password: $p}')")
[[ ${login##*$'\n'} == 200 ]] || fail "identity login answered ${login##*$'\n'}"
token=$(jq -r '.data.token.accessToken' <<<"${login%$'\n'*}")
[[ -n $token && $token != null ]] || fail 'identity login returned no access token'
echo 'ok: identity logs in a user read from its own schema'

# 4. One authenticated request per service, through identity's published key.
expect() {
  local s=$1 method=$2 path=$3 want=$4 body=${5:-}
  local -a args=(-s -o "$LOG_DIR/body.json" -w '%{http_code}' -X "$method" -H "authorization: Bearer $token")
  if [[ -n $body ]]; then args+=(-H 'content-type: application/json' -d "$body"); fi
  local got
  got=$(curl "${args[@]}" "$(url_of "$s")$path")
  if [[ $got != "$want" ]]; then
    cat "$LOG_DIR/body.json" >&2 || true
    fail "$s $method $path answered $got, expected $want"
  fi
  echo "ok: $s $method $path $got"
}
expect workspace GET /conversations 200
expect billing GET /billing/me 200
expect conference GET /conference 200
# No tables of its own: an accepted token reaches validation (400), where a
# refused one would stop at the guard (401).
expect realtime-translate POST /translate 400 '{}'

# 5. The owner credits CLI, with exactly billing's environment: billing's own
#    role and schema, and identity over its internal API for the email.
# CLI_ENV entries are added after billing's, so one can blank a key (KEY=).
CLI_ENV=()
cli() {
  local cmd=$1; shift
  local -a vars
  mapfile -t vars < <(service_env billing)
  env -i "${vars[@]}" "${CLI_ENV[@]}" node "$OUT/billing/cli/$cmd.js" "$@"
}
total_credits() {
  curl -s -H "authorization: Bearer $token" "$(url_of billing)/billing/me" |
    jq -er '[.. | .totalCredits? // empty][0]'
}

cli credits-cost-report >"$LOG_DIR/cli.log" 2>&1 ||
  { cat "$LOG_DIR/cli.log" >&2; fail 'credits:cost-report did not exit 0'; }
echo 'ok: credits:cost-report reads the billing schema'

before=$(total_credits) || fail 'billing /billing/me returned no totalCredits'
grant_id=$(cli credits-grant "$email" 3 'split smoke' 2>"$LOG_DIR/cli.log") ||
  { cat "$LOG_DIR/cli.log" >&2; fail 'credits:grant did not exit 0'; }
[[ -n $grant_id ]] || fail 'credits:grant printed no grant id'
after=$(total_credits)
[[ $(node -p "$after - $before") == 3 ]] ||
  fail "balance went from $before to $after after granting 3 credits"
echo "ok: credits:grant $email 3 -> $grant_id; balance $before -> $after"

cli credits-void "$grant_id" --note 'split smoke' >"$LOG_DIR/cli.log" 2>&1 ||
  { cat "$LOG_DIR/cli.log" >&2; fail 'credits:void did not exit 0'; }
grep -q "Voided grant $grant_id" "$LOG_DIR/cli.log" || fail 'credits:void did not report the void'
voided=$(total_credits)
[[ $voided == "$before" ]] || fail "balance is $voided after the void, expected $before"
echo "ok: credits:void $grant_id; balance back to $voided"

CLI_ENV=(BILLING_DATABASE_URL=)
if cli credits-cost-report >"$LOG_DIR/cli.log" 2>&1; then
  fail 'the credits CLI ran with no BILLING_DATABASE_URL'
fi
grep -q 'BILLING_DATABASE_URL is not set' "$LOG_DIR/cli.log" ||
  { cat "$LOG_DIR/cli.log" >&2; fail 'the credits CLI did not name BILLING_DATABASE_URL'; }
echo 'ok: the credits CLI refuses to run without BILLING_DATABASE_URL'

echo "all ${#SERVICES[@]} split services booted and answered, and the credits CLI ran against billing"
