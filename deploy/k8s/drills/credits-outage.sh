#!/usr/bin/env bash
# Credits-outage drill on staging: billing scaled to 0 while translation runs.
#
#   deploy/k8s/drills/credits-outage.sh [--skip-live]
#
#   (a) with billing at 0, a NEW /ws/translate turn is refused with
#       server.error credits_unavailable;
#   (b) a conversation already running when billing goes (20 s turns of
#       silence, one after another) keeps going on its lease and is stopped
#       with credits_unavailable once its real lease and then ONE virtual
#       lease are spent. In AUDIO after the outage that is at most the real
#       headroom (under 120 + 30 s, the extend threshold) plus 120 s virtual,
#       times the multiplier (1: the probe speaks nothing), so 270 s, plus a
#       second of frames in flight. Not cut at once (more than 5 s), and
#       never left running unbilled. --skip-live leaves (b) out;
#   (c) billing comes back, then the ledger for the drill account holds no
#       duplicate settle for one session, no lease consuming more than it held,
#       and no lease left open once its socket is gone.
#
# Billing is restored on every exit path (trap), and waited on until Ready.
# Uses a throwaway account; touches nothing but the staging cluster and host.
set -euo pipefail
# shellcheck source=deploy/k8s/drills/drill-common.sh
source "$(dirname "$0")/drill-common.sh"

live=1
for arg in "$@"; do
  case $arg in
    --skip-live) live=0 ;;
    *) drill_die "unknown argument: $arg" ;;
  esac
done

readonly LEASE_SECONDS=120
# Real headroom can be up to one lease plus the extend threshold when billing
# goes, and the outage grants one more virtual lease (credit-pricing.ts,
# meter-running-checks.ts). One second covers frames in flight.
readonly EXTEND_HEADROOM_SECONDS=30
readonly MARGIN_SECONDS=$((LEASE_SECONDS + EXTEND_HEADROOM_SECONDS + 1))

drill_require_cluster
probe_pid=""
trap '[[ -z $probe_pid ]] || kill "$probe_pid" 2>/dev/null || true; drill_cleanup' EXIT

account="$DRILL_DIR/account.json"
drill_throwaway_account "$account"
user_id=$(json_field "$account" .userId)

if ((live)); then
  mark="$DRILL_DIR/billing-down"
  probe_out="$DRILL_DIR/hold.out"
  drill_tsx "$DRILLS_HOME/ws-probe.mts" hold --api "$STAGING_API" --account "$account" \
    --mark-file "$mark" --max-seconds $((LEASE_SECONDS * 2 + EXTEND_HEADROOM_SECONDS + 180)) >"$probe_out" 2>&1 &
  probe_pid=$!
  for _ in $(seq 60); do grep -q '^READY' "$probe_out" && break; sleep 1; done
  grep -q '^READY' "$probe_out" || { cat "$probe_out" >&2; drill_die "the live turn never became ready"; }
  drill_log "live turn is streaming; taking billing down"
fi

drill_scale_to_zero billing
[[ -n $probe_pid ]] && touch "$mark"

# (a) A new turn while billing is down.
got=$(drill_tsx "$DRILLS_HOME/ws-probe.mts" start --api "$STAGING_API" --account "$account" | tail -1)
drill_expect "(a) new turn with billing down" credits_unavailable "$(jq -r '.code // .event' <<<"$got")"

# (b) The running turn ends within one lease.
if [[ -n $probe_pid ]]; then
  wait "$probe_pid" || true
  probe_pid=""
  result=$(tail -1 "$probe_out")
  drill_log "live turn: $result"
  audio=$(jq -r '.audioSecondsAfterMark // empty' <<<"$result")
  code=$(jq -r '.code // empty' <<<"$result")
  if [[ $code == credits_unavailable && -n $audio ]] \
    && awk -v a="$audio" -v max=$((LEASE_SECONDS + MARGIN_SECONDS)) 'BEGIN { exit !(a > 5 && a <= max) }'; then
    drill_pass "(b) running conversation stopped with $code after ${audio}s of audio ($(jq -r .secondsAfterMark <<<"$result")s wall) past the outage"
  else
    drill_fail "(b) running conversation: $result (want credits_unavailable after 5..$((LEASE_SECONDS + MARGIN_SECONDS)) s of audio)"
  fi
else
  drill_note "(b) skipped (--skip-live)"
fi

# (c) Restore billing, then read the ledger.
drill_restore_all
# Give the reaper and the closing socket's release a moment to land.
sleep 10
ledger=$(k exec -i postgres-0 -- psql -U postgres -d chatofy -At -F '|' -v uid="$user_id" -f - <<'SQL'
SELECT 'dup_settle', count(*) FROM (
  SELECT "sessionId" FROM billing."CreditEntry"
  WHERE "userId" = :'uid' AND kind = 'settle' AND "sessionId" IS NOT NULL
  GROUP BY "sessionId" HAVING count(*) > 1) d;
SELECT 'over_consumed', count(*) FROM billing."CreditLease"
  WHERE "userId" = :'uid' AND consumed > held;
SELECT 'still_open', count(*) FROM billing."CreditLease"
  WHERE "userId" = :'uid' AND status = 'open';
SELECT 'leases', count(*) FROM billing."CreditLease" WHERE "userId" = :'uid';
SELECT 'settles', count(*) FROM billing."CreditEntry" WHERE "userId" = :'uid' AND kind = 'settle';
SQL
)
row() { awk -F'|' -v k="$1" '$1 == k { print $2 }' <<<"$ledger"; }
drill_expect "(c) sessions settled more than once" 0 "$(row dup_settle)"
drill_expect "(c) leases consuming more than they held" 0 "$(row over_consumed)"
drill_expect "(c) leases still open after the sockets closed" 0 "$(row still_open)"
drill_note "(c) drill account: $(row leases) lease(s), $(row settles) settle entr(ies)"

drill_finish
