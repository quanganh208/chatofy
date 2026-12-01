#!/usr/bin/env bash
# Desktop-off drill: stop the on-prem k3s agent and check the cloud half
# keeps serving. RUN ON THE DESKTOP, AS ROOT:
#
#   sudo -E deploy/k8s/drills/desktop-off.sh
#
# Steps, printed again before anything happens:
#   1. as the invoking user: a throwaway account, signed in;
#   2. as root: `systemctl stop k3s-agent` (the trap runs
#      `systemctl start k3s-agent` on every exit path);
#   3. wait until the onprem node reports NotReady (up to 120 s);
#   4. login, history (/conversations), glossaries, teams, the conference
#      list and the web sign-in page all answer 200, and a new /ws/translate
#      upgrade is refused within 10 s instead of hanging;
#   5. start the agent, wait for the node and realtime-translate to be Ready.
# Conference text-chat translation needs a browser in a room; it is listed as
# a manual check at the end.
set -euo pipefail
# shellcheck source=deploy/k8s/drills/drill-common.sh
source "$(dirname "$0")/drill-common.sh"
[[ $# -eq 0 ]] || drill_die "usage: sudo -E $0"

drill_require_root
[[ -n ${SUDO_USER:-} && $SUDO_USER != root ]] || drill_die "run through sudo from the owner's account, so the API checks run as that user"
systemctl cat k3s-agent >/dev/null 2>&1 || drill_die "no k3s-agent unit on this machine; run it on the desktop"
as_user() { runuser -u "$SUDO_USER" -- env "PATH=$PATH" "KUBECONFIG=$KUBECONFIG" "DRILL_DIR=$DRILL_DIR" "$@"; }
chown "$SUDO_USER" "$DRILL_DIR"

cat <<'PLAN'
Desktop-off drill will now:
  - create a throwaway staging account (as the invoking user)
  - run: systemctl stop k3s-agent      (as root, on this desktop)
  - wait for the onprem node to be NotReady, then check the cloud services
  - run: systemctl start k3s-agent, and wait for the node and realtime-translate
The agent is started again on every exit path.
PLAN

onprem=$(as_user kubectl get nodes -l site=onprem -o jsonpath='{.items[0].metadata.name}')
[[ -n $onprem ]] || drill_die "no node labelled site=onprem"
agent_back() {
  systemctl start k3s-agent || drill_log "systemctl start k3s-agent failed; start it by hand"
  as_user kubectl wait --for=condition=Ready "node/$onprem" --timeout=300s >/dev/null || drill_log "node $onprem is not Ready after 300 s"
  # `rollout status` returns at once here: the rollout finished long ago, and
  # the pod is the same one. Wait for the pod itself to report Ready again.
  as_user kubectl -n "$DRILL_NS" wait --for=condition=Ready pod -l app.kubernetes.io/name=realtime-translate --timeout=300s >/dev/null || drill_log "realtime-translate is not Ready after 300 s"
}
# shellcheck disable=SC2034 # read by the EXIT trap
stopped=0
trap '((stopped == 0)) || agent_back; drill_cleanup' EXIT

account="$DRILL_DIR/account.json"
as_user bash -c "cd '$REPO_ROOT' && npx --no-install tsx '$DRILLS_HOME/drill-account.mts' --api '$STAGING_API' --out '$account'"
auth="$DRILL_DIR/auth-header"
drill_auth_header_file "$account" "$auth"

drill_log "stopping k3s-agent"
stopped=1
systemctl stop k3s-agent
for _ in $(seq 40); do
  ready=$(as_user kubectl get node "$onprem" -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}')
  [[ $ready != True ]] && break
  sleep 3
done
drill_expect "node $onprem Ready condition after the stop" Unknown "$ready"

status() { curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$@"; }
login_form="$DRILL_DIR/login.json"
(umask 077 && jq -n --arg e "$(json_field "$account" .email)" --arg p "$(json_field "$account" .password)" \
  '{email: $e, password: $p}' >"$login_form")
drill_expect "desktop off: POST /auth/login" 200 \
  "$(status -H 'content-type: application/json' --data "@$login_form" "$STAGING_API/auth/login")"
drill_expect "desktop off: GET /conversations (history)" 200 "$(status -H "@$auth" "$STAGING_API/conversations")"
drill_expect "desktop off: GET /glossaries" 200 "$(status -H "@$auth" "$STAGING_API/glossaries")"
drill_expect "desktop off: GET /teams" 200 "$(status -H "@$auth" "$STAGING_API/teams")"
drill_expect "desktop off: GET /conference" 200 "$(status -H "@$auth" "$STAGING_API/conference")"
drill_expect "desktop off: web /login" 200 "$(status "$STAGING_WEB/login")"

start=$SECONDS
ws=$(drill_ws_upgrade_status /ws/translate "$account")
took=$((SECONDS - start))
if [[ $ws != 101 && $took -le 10 ]]; then
  drill_pass "desktop off: /ws/translate refused with $ws in ${took}s"
else
  drill_fail "desktop off: /ws/translate answered '$ws' after ${took}s (want a refusal within 10 s)"
fi

drill_log "starting k3s-agent"
agent_back
# shellcheck disable=SC2034 # read by the EXIT trap
stopped=0
# Traefik picks the endpoint up a few seconds after the pod turns Ready.
got=
for _ in $(seq 1 12); do
  got=$(drill_ws_upgrade_status /ws/translate "$account")
  [[ $got == 101 ]] && break
  sleep 5
done
drill_expect "after: /ws/translate upgrade (within 60 s)" 101 "$got"
drill_note "manual: a conference with text-chat translation, in two browsers, while the agent is stopped"

drill_finish
