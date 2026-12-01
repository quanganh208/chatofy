# shellcheck shell=bash disable=SC2034 # sourced: the variables are the callers'
# Shared by the cutover scripts in this directory. Sourced, never run.
#
# Where each side's database is reached. The defaults are the real targets;
# the URL overrides exist for the rehearsal against throwaway databases.
#
#   cluster  kubectl exec into the Postgres pod as the superuser, over its
#            local socket (no password leaves the pod). Override with
#            CLUSTER_DATABASE_URL, an admin URL of a split database.
#   compose  docker exec into chatofy_prod_postgres as POSTGRES_USER, over its
#            local socket. Override with COMPOSE_DATABASE_URL, an admin URL of
#            a database in the monolith shape (tables in `public`).
#
# A URL override should take its password from ~/.pgpass (PGPASSFILE), not
# from the URL: a URL is visible in the process list.
#
# Environment: KUBECONFIG [~/.kube/chatofy-k3s.yaml], NAMESPACE [chatofy],
# CLUSTER_PG_POD [postgres-0], COMPOSE_PG_CONTAINER [chatofy_prod_postgres],
# BACKUP_DIR [~/chatofy-backups], CUTOVER_DIR [$BACKUP_DIR/cutover].

export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
readonly CUTOVER_NAMESPACE="${NAMESPACE:-chatofy}"
readonly CLUSTER_PG_POD="${CLUSTER_PG_POD:-postgres-0}"
readonly COMPOSE_PG_CONTAINER="${COMPOSE_PG_CONTAINER:-chatofy_prod_postgres}"
readonly BACKUP_DIR="${BACKUP_DIR:-$HOME/chatofy-backups}"
readonly CUTOVER_DIR="${CUTOVER_DIR:-$BACKUP_DIR/cutover}"
# The five Deployments that write to the cluster database.
readonly CLUSTER_WRITERS=(identity workspace billing conference realtime-translate)

log() { printf '%s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

# parse_cutover_ts <ts>: accepts 2026-12-03T14:00:00Z or 20261203T140000Z (the
# backup file's own stamp), UTC only. Sets CUTOVER_SQL_TS ('2026-12-03
# 14:00:00', the form Prisma's timestamp(3) columns compare against, since they
# hold UTC without a zone) and CUTOVER_STAMP (20261203T140000Z, for paths).
parse_cutover_ts() {
  local raw=$1 y mo d h mi s
  if [[ $raw =~ ^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})Z$ ]] ||
    [[ $raw =~ ^([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z$ ]]; then
    y=${BASH_REMATCH[1]} mo=${BASH_REMATCH[2]} d=${BASH_REMATCH[3]}
    h=${BASH_REMATCH[4]} mi=${BASH_REMATCH[5]} s=${BASH_REMATCH[6]}
  else
    die "'$raw' is not a UTC timestamp (2026-12-03T14:00:00Z or 20261203T140000Z)"
  fi
  # date normalises 2026-02-30 into March; a round trip catches it.
  local check
  check=$(date -u -d "$y-$mo-$d $h:$mi:$s" +%Y%m%dT%H%M%SZ 2>/dev/null) ||
    die "'$raw' is not a valid date"
  [[ $check == "${y}${mo}${d}T${h}${mi}${s}Z" ]] || die "'$raw' is not a valid date"
  (($(date -u -d "$y-$mo-$d $h:$mi:$s" +%s) <= $(date -u +%s))) ||
    die "'$raw' is in the future"
  CUTOVER_SQL_TS="$y-$mo-$d $h:$mi:$s"
  CUTOVER_STAMP="$check"
}

export_dir_for() { printf '%s/billing-since-%s\n' "$CUTOVER_DIR" "$1"; }

# cluster_psql [psql args...]: psql against the cluster database, queries
# given with -c only. No stdin: with `exec -i` and an stdin already at EOF,
# kubectl closes its half early and the API server resets the stream; the
# rehearsal saw a 370 KB COPY arrive cut at 153 KB, and the export fail three
# times in a row. Without -i the same COPY came back whole every time.
cluster_psql() {
  if [[ -n ${CLUSTER_DATABASE_URL:-} ]]; then
    psql "$CLUSTER_DATABASE_URL" --no-psqlrc -v ON_ERROR_STOP=1 "$@"
  else
    kubectl -n "$CUTOVER_NAMESPACE" exec "$CLUSTER_PG_POD" -c postgres -- \
      psql -U postgres -d chatofy --no-psqlrc -v ON_ERROR_STOP=1 "$@"
  fi
}

# compose_psql [psql args...]: psql against the compose database, stdin passed.
compose_psql() {
  if [[ -n ${COMPOSE_DATABASE_URL:-} ]]; then
    psql "$COMPOSE_DATABASE_URL" --no-psqlrc -v ON_ERROR_STOP=1 "$@"
  else
    # shellcheck disable=SC2016 # expanded by the container's shell, not here
    docker exec -i "$COMPOSE_PG_CONTAINER" sh -c \
      'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-psqlrc -v ON_ERROR_STOP=1 "$@"' psql "$@"
  fi
}

# compose_pg_dump: a custom-format dump of the compose database on stdout.
compose_pg_dump() {
  if [[ -n ${COMPOSE_DATABASE_URL:-} ]]; then
    pg_dump --format=custom "$COMPOSE_DATABASE_URL"
  else
    # shellcheck disable=SC2016 # expanded by the container's shell, not here
    docker exec "$COMPOSE_PG_CONTAINER" sh -c 'exec pg_dump --format=custom -U "$POSTGRES_USER" "$POSTGRES_DB"'
  fi
}

# require_cluster_writers_stopped: refuses while any cluster writer has a pod.
# Skipped for a URL override (no cluster behind it). ALLOW_LIVE_SOURCE=1
# overrides, for a rehearsal on a staging cluster that keeps serving.
require_cluster_writers_stopped() {
  [[ -z ${CLUSTER_DATABASE_URL:-} ]] || return 0
  [[ ${ALLOW_LIVE_SOURCE:-0} != 1 ]] || {
    log "ALLOW_LIVE_SOURCE=1: not checking that the cluster services are stopped"
    return 0
  }
  local svc replicas
  for svc in "${CLUSTER_WRITERS[@]}"; do
    replicas=$(kubectl -n "$CUTOVER_NAMESPACE" get deploy "$svc" -o jsonpath='{.status.replicas}' 2>/dev/null) ||
      die "cannot read deploy/$svc (is KUBECONFIG the cluster admin config?)"
    [[ -z $replicas || $replicas == 0 ]] ||
      die "deploy/$svc still has $replicas pod(s): scale the cluster services to 0 first"
  done
}

# require_compose_api_stopped: refuses while compose's api container runs.
require_compose_api_stopped() {
  [[ -z ${COMPOSE_DATABASE_URL:-} ]] || return 0
  local state
  state=$(docker inspect chatofy_prod_api --format '{{.State.Running}}' 2>/dev/null || echo false)
  [[ $state != true ]] || die "chatofy_prod_api is running: the replay needs compose's writers stopped"
}

# The billing tables the fast rollback carries back, in foreign-key order
# (User first: the rows below may name a user created after the cutover).
readonly BILLING_REPLAY_TABLES=(User CreditGrant CreditLease CreditEntry Subscription PaymentOrder WebhookEvent)

# The column that dates a row, per table: what --verify-only counts "since <ts>".
since_column() {
  case $1 in
    User | CreditGrant | CreditLease | CreditEntry | PaymentOrder) echo createdAt ;;
    Subscription) echo updatedAt ;;
    WebhookEvent) echo receivedAt ;;
    *) die "no since-column for $1" ;;
  esac
}

# cluster_schema_of <table>: the schema the table lives in on the cluster.
cluster_schema_of() {
  if [[ $1 == User ]]; then echo identity; else echo billing; fi
}
