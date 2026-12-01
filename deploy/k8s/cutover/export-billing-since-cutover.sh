#!/usr/bin/env bash
# Fast rollback, step 2: exports from the cluster database every billing row
# written since the cutover, for replay-billing-into-compose.sh.
#
#   deploy/k8s/cutover/export-billing-since-cutover.sh <ts>
#   deploy/k8s/cutover/export-billing-since-cutover.sh --all <ts>
#
# <ts> is the cutover timestamp recorded at the final backup, UTC
# (2026-12-03T14:00:00Z or 20261203T140000Z). Run it with the cluster services
# scaled to 0, so nothing writes while it reads.
#
# What it takes, by table (billing schema unless noted):
#   CreditEntry    created since <ts> (the ledger is append-only);
#   CreditGrant    created since <ts>, expiring after <ts> (a sweep may have
#                  marked it expired), referenced by an entry since <ts>, or
#                  held by a user with billing activity since <ts>: a debit
#                  moves `remaining` on a grant that may be older than <ts>;
#   CreditLease    the same, plus closed since <ts> (`held`/`consumed` move);
#   Subscription   updated since <ts>;
#   PaymentOrder   every row. The table has no updatedAt, and the credits
#                  reaper flips an order pending at <ts> but already past its
#                  expiry to `expired` without stamping anything: no column
#                  dates that change. Orders are few, so all of them go;
#   WebhookEvent   received since <ts>;
#   identity.User  created since <ts> and named by any row above, so a person
#                  who signed up and paid after the cutover keeps an account.
# Rewriting an unchanged row on replay is harmless; missing a changed one is
# not, hence the generous grant and lease selection.
#
# --all exports every row of the six billing tables (identity.User as above,
# for any user holding a billing row), for when the replay's verification
# says DIFFERENT on a whole table: a row changed by a path the selection
# above does not foresee. The tables are small. Upserts never delete, so a row
# deleted on the cluster still shows DIFFERENT; that one is fixed by hand.
#
# Writes one CSV per table, manifest.tsv (table, rows) and scope (since|all)
# to $CUTOVER_DIR/billing-since-<stamp>/ (mode 0700; the User rows hold
# emails). Refuses to overwrite an earlier export of the same <ts>: move it
# aside to redo it, for example with --all.
#
# Environment: see cutover-common.sh (CLUSTER_DATABASE_URL for a rehearsal,
# ALLOW_LIVE_SOURCE=1 to skip the stopped-services check).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=deploy/k8s/cutover/cutover-common.sh
. "$here/cutover-common.sh"

scope=since
if [[ ${1:-} == --all ]]; then
  scope=all
  shift
fi
[[ $# -eq 1 ]] || die "usage: $0 [--all] <cutover-ts>"
parse_cutover_ts "$1"
command -v psql >/dev/null || [[ -z ${CLUSTER_DATABASE_URL:-} ]] || die "psql is not installed"
[[ -n ${CLUSTER_DATABASE_URL:-} ]] || command -v kubectl >/dev/null || die "kubectl is not installed"

out=$(export_dir_for "$CUTOVER_STAMP")
[[ ! -e $out ]] || die "$out exists: an export of this cutover was already taken (move it aside to redo)"

require_cluster_writers_stopped

ts="TIMESTAMP '$CUTOVER_SQL_TS'"
# Users with any billing activity since <ts>. Repeated in each query below:
# each COPY is its own psql call, and with the writers stopped they all see
# the same data.
active_users="(
  SELECT \"userId\" FROM billing.\"CreditEntry\" WHERE \"createdAt\" >= $ts
  UNION SELECT \"userId\" FROM billing.\"CreditLease\" WHERE \"createdAt\" >= $ts OR \"closedAt\" >= $ts
  UNION SELECT \"userId\" FROM billing.\"CreditGrant\" WHERE \"createdAt\" >= $ts
  UNION SELECT \"userId\" FROM billing.\"PaymentOrder\"
        WHERE (\"createdAt\" >= $ts OR \"paidAt\" >= $ts OR \"resolvedAt\" >= $ts) AND \"userId\" IS NOT NULL
  UNION SELECT \"userId\" FROM billing.\"Subscription\" WHERE \"updatedAt\" >= $ts
)"

# Users holding any billing row at all, for --all.
billing_holders="(
  SELECT \"userId\" FROM billing.\"CreditGrant\" UNION SELECT \"userId\" FROM billing.\"CreditEntry\"
  UNION SELECT \"userId\" FROM billing.\"CreditLease\" UNION SELECT \"userId\" FROM billing.\"Subscription\"
  UNION SELECT \"userId\" FROM billing.\"PaymentOrder\" WHERE \"userId\" IS NOT NULL
)"

select_for() {
  if [[ $scope == all ]]; then
    if [[ $1 == User ]]; then
      echo "SELECT * FROM identity.\"User\" WHERE \"createdAt\" >= $ts AND id IN $billing_holders"
    else
      echo "SELECT * FROM billing.\"$1\""
    fi
    return
  fi
  case $1 in
    User)
      echo "SELECT * FROM identity.\"User\" WHERE \"createdAt\" >= $ts AND id IN $active_users" ;;
    CreditGrant)
      echo "SELECT * FROM billing.\"CreditGrant\" WHERE \"createdAt\" >= $ts OR \"expiresAt\" >= $ts
              OR id IN (SELECT \"grantId\" FROM billing.\"CreditEntry\" WHERE \"createdAt\" >= $ts AND \"grantId\" IS NOT NULL)
              OR \"userId\" IN $active_users" ;;
    CreditLease)
      echo "SELECT * FROM billing.\"CreditLease\" WHERE \"createdAt\" >= $ts OR \"closedAt\" >= $ts OR \"expiresAt\" >= $ts
              OR id IN (SELECT \"leaseId\" FROM billing.\"CreditEntry\" WHERE \"createdAt\" >= $ts AND \"leaseId\" IS NOT NULL)
              OR \"userId\" IN $active_users" ;;
    CreditEntry)
      echo "SELECT * FROM billing.\"CreditEntry\" WHERE \"createdAt\" >= $ts" ;;
    Subscription)
      echo "SELECT * FROM billing.\"Subscription\" WHERE \"updatedAt\" >= $ts" ;;
    PaymentOrder)
      echo "SELECT * FROM billing.\"PaymentOrder\"" ;;
    WebhookEvent)
      echo "SELECT * FROM billing.\"WebhookEvent\" WHERE \"receivedAt\" >= $ts" ;;
  esac
}

tmp="$out.partial"
rm -rf "$tmp"
(umask 077 && mkdir -p "$tmp")
trap 'rm -rf "$tmp"' EXIT

if [[ $scope == all ]]; then
  log "exporting every billing row (--all); users created since $CUTOVER_SQL_TS UTC"
else
  log "exporting billing rows since $CUTOVER_SQL_TS UTC"
fi
for table in "${BILLING_REPLAY_TABLES[@]}"; do
  query=$(select_for "$table")
  # ORDER BY id: a stable file, so two exports of the same data diff clean.
  cluster_psql -q -c "COPY ($query ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER)" >"$tmp/$table.csv"
  [[ -s $tmp/$table.csv ]] || die "$table: the export is empty, not even a header"
  rows=$(cluster_psql -At -c "SELECT count(*) FROM ($query) s")
  [[ $rows =~ ^[0-9]+$ ]] || die "$table: could not count the exported rows"
  printf '%s\t%s\n' "$table" "$rows" >>"$tmp/manifest.tsv"
  printf '  %-14s %6s rows\n' "$table" "$rows"
done
printf '%s\n' "$CUTOVER_SQL_TS" >"$tmp/cutover-ts"
printf '%s\n' "$scope" >"$tmp/scope"
chmod 600 "$tmp"/*
mv "$tmp" "$out"
trap - EXIT
log "export: $out"
log "next: deploy/k8s/cutover/replay-billing-into-compose.sh $CUTOVER_STAMP"
