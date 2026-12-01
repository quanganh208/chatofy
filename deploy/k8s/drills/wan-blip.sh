#!/usr/bin/env bash
# WAN-blip drill: cut the desktop's Tailscale path for 10 s during a live
# /ws/translate session. RUN ON THE DESKTOP, AS ROOT:
#
#   sudo -E deploy/k8s/drills/wan-blip.sh [--blip-seconds 10]
#
# Drops ALL of the desktop's Tailscale traffic for the blip, so run it outside
# working sessions. Steps, printed again before anything happens:
#   1. as the invoking user: a throwaway account and a live /ws/translate turn
#      streaming silence (realtime-translate runs on this desktop);
#   2. as root: `tailscale down`, sleep, `tailscale up` (also run by the trap,
#      so the path always comes back);
#   3. the live socket must NOT close with 1008 (that would sign the user
#      out): it either rides out the blip or closes 1011/1013/1006 (transient);
#   4. after the path is back and realtime-translate is Ready, the same access
#      token opens a new turn, and GET /auth/me answers 200 — the user is
#      still signed in and the client can reconnect on its own.
set -euo pipefail
# shellcheck source=deploy/k8s/drills/drill-common.sh
source "$(dirname "$0")/drill-common.sh"

blip=10
while [[ $# -gt 0 ]]; do
  case $1 in
    --blip-seconds) blip=${2:?}; shift 2 ;;
    *) drill_die "unknown argument: $1" ;;
  esac
done
[[ $blip =~ ^[1-9][0-9]?$ ]] || drill_die "--blip-seconds must be 1..99"

drill_require_root
[[ -n ${SUDO_USER:-} && $SUDO_USER != root ]] || drill_die "run through sudo from the owner's account, so the API checks run as that user"
command -v tailscale >/dev/null || drill_die "tailscale is not installed"
as_user() { runuser -u "$SUDO_USER" -- env "PATH=$PATH" "KUBECONFIG=$KUBECONFIG" "DRILL_DIR=$DRILL_DIR" "$@"; }
chown "$SUDO_USER" "$DRILL_DIR"

cat <<PLAN
WAN-blip drill will now:
  - create a throwaway staging account and open a live /ws/translate turn as $SUDO_USER
  - run: tailscale down; sleep $blip; tailscale up      (as root, on this desktop)
  - check the socket did not close with 1008, then reconnect and GET /auth/me
Tailscale is brought back up on every exit path.
PLAN

tailscale_back() { tailscale up >/dev/null 2>&1 || drill_log "tailscale up failed; run it by hand"; }
probe_pid=""
trap '[[ -z $probe_pid ]] || kill "$probe_pid" 2>/dev/null || true; tailscale_back; drill_cleanup' EXIT

as_user kubectl get node chatofy-cloud >/dev/null || drill_die "KUBECONFIG=$KUBECONFIG does not reach the staging cluster"
account="$DRILL_DIR/account.json"
as_user bash -c "cd '$REPO_ROOT' && npx --no-install tsx '$DRILLS_HOME/drill-account.mts' --api '$STAGING_API' --out '$account'"
mark="$DRILL_DIR/blip-start"
probe_out="$DRILL_DIR/hold.out"
as_user bash -c "cd '$REPO_ROOT' && exec npx --no-install tsx '$DRILLS_HOME/ws-probe.mts' hold --api '$STAGING_API' --account '$account' --mark-file '$mark' --max-seconds $((blip + 90))" >"$probe_out" 2>&1 &
probe_pid=$!
for _ in $(seq 60); do grep -q '^READY' "$probe_out" && break; sleep 1; done
grep -q '^READY' "$probe_out" || { cat "$probe_out" >&2; drill_die "the live turn never became ready"; }

drill_log "tailscale down for $blip s"
touch "$mark"
tailscale down
sleep "$blip"
tailscale up
drill_log "tailscale is up again"

wait "$probe_pid" || true
probe_pid=""
result=$(tail -1 "$probe_out")
drill_log "live turn: $result"
close=$(jq -r '.closeCode // empty' <<<"$result")
stopped=$(jq -r '.stoppedBy // empty' <<<"$result")
case $close in
  1008) drill_fail "live socket closed 1008 (signed out) after the blip" ;;
  1011 | 1013 | 1006) drill_pass "live socket closed $close (transient, reconnectable)" ;;
  "") drill_pass "live socket rode out the blip ($stopped)" ;;
  *) drill_note "live socket closed $close" ;;
esac

as_user kubectl -n "$DRILL_NS" rollout status deploy/realtime-translate --timeout=180s >/dev/null \
  || drill_fail "realtime-translate is not Ready after the blip"
got=$(as_user bash -c "cd '$REPO_ROOT' && npx --no-install tsx '$DRILLS_HOME/ws-probe.mts' start --api '$STAGING_API' --account '$account'" | tail -1)
drill_expect "reconnect: new turn on the same token" server.session.ready "$(jq -r .event <<<"$got")"
auth="$DRILL_DIR/auth-header"
drill_auth_header_file "$account" "$auth"
drill_expect "still signed in: GET /auth/me" 200 \
  "$(curl -s -o /dev/null --max-time 20 -H "@$auth" -w '%{http_code}' "$STAGING_API/auth/me")"

drill_finish
