#!/usr/bin/env bash
# Fast rollback, step 3: writes the billing rows exported by
# export-billing-since-cutover.sh into the compose database, then proves both
# sides agree.
#
#   deploy/k8s/cutover/replay-billing-into-compose.sh <ts>
#   deploy/k8s/cutover/replay-billing-into-compose.sh --verify-only <ts>
#
# Replay:
#   1. backs up the compose database to
#      $BACKUP_DIR/prod-pre-billing-replay-<now>.dump and refuses an
#      empty dump;
#   2. in ONE transaction, per table in foreign-key order (User, CreditGrant,
#      CreditLease, CreditEntry, Subscription, PaymentOrder, WebhookEvent):
#      loads the CSV into a temporary table, checks its row count against the
#      export manifest, and upserts it into public with
#      INSERT ... ON CONFLICT (id) DO UPDATE. Any error leaves compose as it was;
#   3. runs the verification below.
#
# The export decides the scope: rows since <ts>, or every billing row when it
# was taken with --all (the repair for a whole-table DIFFERENT; move the first
# export aside, export again with --all, replay again). The replay is the
# same either way: a re-written unchanged row is a no-op.
#
# Verification (alone with --verify-only; exit 1 on any difference):
#   - per billing table, the rows dated since <ts>: count and content hash
#     equal on the cluster and in compose;
#   - per billing table, the whole table: count and content hash equal (compose
#     was restored from the cutover dump, so after the replay nothing may
#     differ);
#   - the users created since <ts> who hold billing rows: same set;
#   - per user, the active unexpired grant balance, the ledger sum and the open
#     lease hold: equal for every user.
#
# Needs compose's api stopped (it writes to the same tables), and the cluster
# reachable for the verification. Environment: see cutover-common.sh.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=deploy/k8s/cutover/cutover-common.sh
. "$here/cutover-common.sh"

verify_only=false
if [[ ${1:-} == --verify-only ]]; then
  verify_only=true
  shift
fi
[[ $# -eq 1 ]] || die "usage: $0 [--verify-only] <cutover-ts>"
parse_cutover_ts "$1"
ts="TIMESTAMP '$CUTOVER_SQL_TS'"

replay() {
  local dir manifest table csv header cols set n stream backup
  dir=$(export_dir_for "$CUTOVER_STAMP")
  manifest="$dir/manifest.tsv"
  [[ -f $manifest ]] || die "no export at $dir: run export-billing-since-cutover.sh $CUTOVER_STAMP first"
  [[ "$(cat "$dir/cutover-ts")" == "$CUTOVER_SQL_TS" ]] || die "$dir was exported for another timestamp"
  # An export older than the scope file was a since-<ts> export.
  log "export scope: $(cat "$dir/scope" 2>/dev/null || echo since)"
  require_compose_api_stopped

  backup="$BACKUP_DIR/prod-pre-billing-replay-$(date -u +%Y%m%dT%H%M%SZ).dump"
  (umask 077 && mkdir -p "$(dirname "$backup")")
  log "backing up the compose database to $backup"
  (umask 077 && compose_pg_dump >"$backup")
  [[ -s $backup ]] || {
    rm -f "$backup"
    die "the compose backup is empty; nothing was replayed"
  }
  log "backup: $(du -h "$backup" | cut -f1)"

  stream=$(mktemp)
  chmod 600 "$stream"
  # shellcheck disable=SC2064 # the path is fixed now
  trap "rm -f '$stream'" EXIT
  for table in "${BILLING_REPLAY_TABLES[@]}"; do
    csv="$dir/$table.csv"
    n=$(awk -F'\t' -v t="$table" '$1 == t { print $2 }' "$manifest")
    [[ $n =~ ^[0-9]+$ && -f $csv ]] || die "$table: missing from the export"
    header=$(head -n 1 "$csv")
    # Prisma column names are plain identifiers; anything else in the header
    # means the file is not what the export wrote.
    [[ $header =~ ^[A-Za-z_][A-Za-z0-9_]*(,[A-Za-z_][A-Za-z0-9_]*)*$ ]] || die "$table: unexpected CSV header"
    [[ ,$header, == *,id,* ]] || die "$table: the export has no id column"
    # COPY ... FROM STDIN ends at a line holding only \. ; refuse data that
    # contains one instead of letting it cut the load short.
    ! grep -qx '\\\.' "$csv" || die "$table: a data line reads '\\.'; replay it by hand"
    cols="\"${header//,/\",\"}\""
    set=$(tr ',' '\n' <<<"$header" | grep -vx id | sed 's/.*/"&" = EXCLUDED."&"/' | paste -sd, -)
    {
      printf 'CREATE TEMP TABLE "replay_%s" (LIKE public."%s") ON COMMIT DROP;\n' "$table" "$table"
      printf 'COPY "replay_%s" (%s) FROM STDIN WITH (FORMAT csv, HEADER);\n' "$table" "$cols"
      cat "$csv"
      printf '\\.\n'
      printf "DO \$\$ BEGIN IF (SELECT count(*) FROM \"replay_%s\") <> %s THEN RAISE EXCEPTION '%s: loaded rows differ from the manifest (%s)'; END IF; END \$\$;\n" \
        "$table" "$n" "$table" "$n"
      # Compose must not have written since the cutover: a row there dated
      # after it that the export does not carry means compose came back and
      # took writes, which this cluster-wins upsert would silently revert.
      # (A row an earlier replay put there is in the export, so a rerun passes.)
      printf "DO \$\$ BEGIN IF EXISTS (SELECT 1 FROM public.\"%s\" c WHERE c.\"%s\" > %s AND NOT EXISTS (SELECT 1 FROM \"replay_%s\" r WHERE r.id = c.id)) THEN RAISE EXCEPTION '%s: compose holds rows written after the cutover; it took writes, so nothing was replayed'; END IF; END \$\$;\n" \
        "$table" "$(since_column "$table")" "$ts" "$table" "$table"
      printf 'WITH up AS (INSERT INTO public."%s" (%s) SELECT %s FROM "replay_%s" ON CONFLICT (id) DO %s RETURNING (xmax = 0) AS inserted)\n' \
        "$table" "$cols" "$cols" "$table" "$([[ -n $set ]] && echo "UPDATE SET $set" || echo NOTHING)"
      printf "SELECT format('  %%-14s %%6s inserted %%6s updated', '%s', count(*) FILTER (WHERE inserted), count(*) FILTER (WHERE NOT inserted)) FROM up;\n" "$table"
    } >>"$stream"
  done
  log "replaying into compose public, one transaction"
  compose_psql -q -At --single-transaction -f - <"$stream"
  rm -f "$stream"
  trap - EXIT
}

# side_report <cluster|compose> <now>: one `check|value` line per check, sorted.
side_report() {
  local side=$1 now=$2 table col billing users
  if [[ $side == cluster ]]; then billing=billing users=identity; else billing=public users=public; fi
  local -a sql=()
  for table in "${BILLING_REPLAY_TABLES[@]}"; do
    [[ $table == User ]] && continue
    col=$(since_column "$table")
    sql+=("SELECT 'since $table', count(*) || ' rows ' || coalesce(md5(string_agg(t::text, '|' ORDER BY t.id)), '-')
           FROM $billing.\"$table\" t WHERE t.\"$col\" >= $ts")
    sql+=("SELECT 'whole $table', count(*) || ' rows ' || coalesce(md5(string_agg(t::text, '|' ORDER BY t.id)), '-')
           FROM $billing.\"$table\" t")
  done
  sql+=("SELECT 'since User (billing holders)', count(*) || ' rows ' || coalesce(md5(string_agg(u::text, '|' ORDER BY u.id)), '-')
         FROM $users.\"User\" u WHERE u.\"createdAt\" >= $ts AND u.id IN (
           SELECT \"userId\" FROM $billing.\"CreditGrant\" UNION SELECT \"userId\" FROM $billing.\"CreditEntry\"
           UNION SELECT \"userId\" FROM $billing.\"CreditLease\" UNION SELECT \"userId\" FROM $billing.\"PaymentOrder\"
           UNION SELECT \"userId\" FROM $billing.\"Subscription\")")
  # Per-user money: what readBalance sums (active, unexpired grants), the
  # ledger total, and what open leases hold.
  sql+=("SELECT 'balance ' || u.id, coalesce(g.remaining, 0) || ' ' || coalesce(e.amount, 0) || ' ' || coalesce(l.held, 0)
         FROM (SELECT \"userId\" AS id FROM $billing.\"CreditGrant\" UNION SELECT \"userId\" FROM $billing.\"CreditEntry\"
               UNION SELECT \"userId\" FROM $billing.\"CreditLease\") u
         LEFT JOIN (SELECT \"userId\", sum(remaining) AS remaining FROM $billing.\"CreditGrant\"
                    WHERE status = 'active' AND (\"expiresAt\" IS NULL OR \"expiresAt\" > TIMESTAMP '$now')
                    GROUP BY 1) g ON g.\"userId\" = u.id
         LEFT JOIN (SELECT \"userId\", sum(amount) AS amount FROM $billing.\"CreditEntry\" GROUP BY 1) e ON e.\"userId\" = u.id
         LEFT JOIN (SELECT \"userId\", sum(held - consumed) AS held FROM $billing.\"CreditLease\"
                    WHERE status = 'open' GROUP BY 1) l ON l.\"userId\" = u.id")
  local query=${sql[0]} part
  for part in "${sql[@]:1}"; do query+=$'\nUNION ALL\n'"$part"; done
  if [[ $side == cluster ]]; then
    cluster_psql -At -F '|' -c "$query" | LC_ALL=C sort
  else
    compose_psql -At -F '|' -c "$query" | LC_ALL=C sort
  fi
}

verify() {
  local now cluster compose
  now=$(date -u '+%Y-%m-%d %H:%M:%S')
  cluster=$(mktemp) compose=$(mktemp)
  # shellcheck disable=SC2064 # the paths are fixed now
  trap "rm -f '$cluster' '$compose'" EXIT
  side_report cluster "$now" >"$cluster"
  side_report compose "$now" >"$compose"
  [[ -s $cluster && -s $compose ]] || die "a side returned nothing"

  printf '%-30s %-12s %-12s %s\n' check cluster compose result
  local key c k result failed=0
  while IFS='|' read -r key c; do
    [[ $key == balance\ * ]] && continue
    k=$(awk -F'|' -v k="$key" '$1 == k { print $2 }' "$compose")
    if [[ $c == "$k" ]]; then
      result=equal
    else
      result=DIFFERENT failed=1
    fi
    # Counts only on screen; the hashes decide equal or not.
    printf '%-30s %-12s %-12s %s\n' "$key" "${c%% rows*}" "${k%% rows*}" "$result"
  done <"$cluster"

  local users mismatched
  users=$(grep -c '^balance ' "$cluster" || true)
  mismatched=$(diff <(grep '^balance ' "$cluster") <(grep '^balance ' "$compose") |
    sed -n 's/^[<>] balance \([^|]*\)|.*/\1/p' | sort -u)
  if [[ -z $mismatched ]]; then
    printf '%-30s %-12s %-12s %s\n' "per-user balances" "$users users" "" equal
  else
    printf '%-30s %-12s %-12s %s\n' "per-user balances" "$users users" "" DIFFERENT
    log "users whose balance differs (first 5 of $(wc -l <<<"$mismatched")):"
    head -n 5 <<<"$mismatched" | sed 's/^/  /' >&2
    failed=1
  fi
  rm -f "$cluster" "$compose"
  trap - EXIT
  ((failed == 0)) || die "the cluster and compose disagree since $CUTOVER_SQL_TS UTC"
  log "verified: billing since $CUTOVER_SQL_TS UTC is identical on both sides"
}

if ! $verify_only; then
  replay
fi
verify
