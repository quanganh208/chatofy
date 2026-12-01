#!/usr/bin/env bash
# Fast rollback, step 2: exports from the cluster database every billing row
# written since the cutover, for replay-billing-into-compose.sh.
#
#   deploy/k8s/cutover/export-billing-since-cutover.sh <ts>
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
#   PaymentOrder   created, paid, resolved or expiring since <ts>;
#   WebhookEvent   received since <ts>;
#   identity.User  created since <ts> and named by any row above, so a person
#                  who signed up and paid after the cutover keeps an account.
# Rewriting an unchanged row on replay is harmless; missing a changed one is
# not, hence the generous grant and lease selection.
#
# Writes one CSV per table and manifest.tsv (table, rows) to
# $CUTOVER_DIR/billing-since-<stamp>/ (mode 0700; the User rows hold emails).
# Refuses to overwrite an earlier export of the same <ts>.
#
# Environment: see cutover-common.sh (CLUSTER_DATABASE_URL for a rehearsal,
# ALLOW_LIVE_SOURCE=1 to skip the stopped-services check).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=deploy/k8s/cutover/cutover-common.sh
. "$here/cutover-common.sh"

[[ $# -eq 1 ]] || die "usage: $0 <cutover-ts>"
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

select_for() {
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
      echo "SELECT * FROM billing.\"PaymentOrder\" WHERE \"createdAt\" >= $ts OR \"paidAt\" >= $ts
              OR \"resolvedAt\" >= $ts OR \"expiresAt\" >= $ts" ;;
    WebhookEvent)
      echo "SELECT * FROM billing.\"WebhookEvent\" WHERE \"receivedAt\" >= $ts" ;;
  esac
}

tmp="$out.partial"
rm -rf "$tmp"
(umask 077 && mkdir -p "$tmp")
trap 'rm -rf "$tmp"' EXIT

log "exporting billing rows since $CUTOVER_SQL_TS UTC"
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
chmod 600 "$tmp"/*
mv "$tmp" "$out"
trap - EXIT
log "export: $out"
log "next: deploy/k8s/cutover/replay-billing-into-compose.sh $CUTOVER_STAMP"
