#!/usr/bin/env bash
# Internal-exposure drill on staging: /internal is unreachable from outside,
# refused inside without the right caller token, and the signing keys live in
# identity only.
#
#   deploy/k8s/drills/internal-exposure.sh
#
# Outside: the probe set (mixed case, %2F, double slash, trailing %2F) against
# the public API host must all answer 404, and an unrouted prefix too.
# Inside, from short-lived curl pods that meet the restricted Pod Security
# Standard (non-root, no privilege escalation, all capabilities dropped,
# RuntimeDefault seccomp) on the cloud node:
#   - a pod no NetworkPolicy admits cannot connect to identity or billing;
#   - a pod labelled as the conference caller (admitted by policy, held out of
#     the Service by a readiness probe that always fails) gets 404 with no
#     token, 404 with workspace's token, 404 claiming to be workspace with
#     conference's token, and 403 with its own token on a route conference
#     may not call.
# The tokens reach the pods through secretKeyRef and are never printed.
# Finally no secret but identity's may hold AUTH_JWT_PRIVATE_KEY or
# AUTH_JWT_SECRET. The pods are deleted on every exit path.
set -euo pipefail
# shellcheck source=deploy/k8s/drills/drill-common.sh
source "$(dirname "$0")/drill-common.sh"
[[ $# -eq 0 ]] || drill_die "usage: $0"
drill_require_cluster

readonly CURL_IMAGE=curlimages/curl:8.17.0
stamp=$(date +%s)
readonly OUTSIDER="drill-outsider-$stamp" CALLER="drill-caller-$stamp"
cleanup_pods() {
  k delete pod "$OUTSIDER" "$CALLER" --ignore-not-found --wait=false >/dev/null 2>&1 || true
  drill_cleanup
}
trap cleanup_pods EXIT

# --- outside ---------------------------------------------------------------
for p in /internal /Internal /INTERNAL /%2Finternal //internal /internal%2F /%2finternal /iNtErNaL; do
  for target in identity/jwks billing/ledger/x; do
    got=$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$STAGING_API$p/$target")
    drill_expect "outside: GET $p/$target" 404 "$got"
  done
done
drill_expect "outside: GET /no-such-prefix" 404 \
  "$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$STAGING_API/no-such-prefix")"

# --- inside ----------------------------------------------------------------
# run_probe_pod <name> <labels-json> <script>: one restricted curl pod that
# runs <script> and exits; prints its log.
run_probe_pod() {
  local name=$1 labels=$2 script=$3
  k apply -f - >/dev/null <<YAML
apiVersion: v1
kind: Pod
metadata:
  name: $name
  labels: $labels
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  nodeSelector: { site: cloud }
  securityContext:
    runAsNonRoot: true
    runAsUser: 100
    runAsGroup: 101
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: curl
      image: $CURL_IMAGE
      command: ["sh", "-c", $(jq -Rn --arg s "$script" '$s')]
      readinessProbe:
        exec: { command: ["false"] }
        periodSeconds: 60
      resources:
        requests: { cpu: 10m, memory: 16Mi }
        limits: { cpu: 100m, memory: 32Mi }
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities: { drop: ["ALL"] }
      env:
        - name: TOKEN_CONFERENCE
          valueFrom: { secretKeyRef: { name: conference-env, key: INTERNAL_TOKEN_CONFERENCE } }
        - name: TOKEN_WORKSPACE
          valueFrom: { secretKeyRef: { name: workspace-env, key: INTERNAL_TOKEN_WORKSPACE } }
YAML
  k wait --for=jsonpath='{.status.phase}'=Succeeded "pod/$name" --timeout=180s >/dev/null \
    || { k describe "pod/$name" | tail -20 >&2; drill_die "probe pod $name did not complete"; }
  k logs "pod/$name"
}

# Each line: <label> <status>. 000 means no connection (a policy drop shows
# as a timeout).
read -r -d '' OUTSIDER_SCRIPT <<'SH' || true
for t in identity:/internal/identity/jwks billing:/internal/billing/ledger/x; do
  code=$(curl -s -o /dev/null --connect-timeout 5 --max-time 8 -w '%{http_code}' "http://${t%%:*}.chatofy.svc:3000${t#*:}")
  echo "unadmitted-${t%%:*} $code"
done
SH
read -r -d '' CALLER_SCRIPT <<'SH' || true
probe() { # <label> <method> <url> [caller] [token]
  if [ -n "$4" ]; then
    code=$(curl -s -o /dev/null --max-time 8 -X "$2" -H 'content-type: application/json' --data-binary '{}' \
      -H "x-internal-caller: $4" -H "x-internal-token: $5" -w '%{http_code}' "$3")
  else
    code=$(curl -s -o /dev/null --max-time 8 -X "$2" -w '%{http_code}' "$3")
  fi
  echo "$1 $code"
}
ID=http://identity.chatofy.svc:3000
BI=http://billing.chatofy.svc:3000
# A new pod's address reaches the NetworkPolicy a moment after it starts;
# wait until the admitted path is open before probing.
for _ in $(seq 30); do
  curl -s -o /dev/null --max-time 2 "$ID/health" && curl -s -o /dev/null --max-time 2 "$BI/health" && break
  sleep 1
done
probe identity-no-token GET "$ID/internal/identity/jwks"
probe billing-no-token GET "$BI/internal/billing/ledger/x"
probe identity-caller-header-no-token GET "$ID/internal/identity/jwks" conference ""
probe identity-workspace-token-as-conference GET "$ID/internal/identity/jwks" conference "$TOKEN_WORKSPACE"
probe identity-conference-token-as-workspace POST "$ID/internal/identity/users/lookup" workspace "$TOKEN_CONFERENCE"
probe billing-workspace-token-as-conference GET "$BI/internal/billing/ledger/x" conference "$TOKEN_WORKSPACE"
probe identity-conference-on-lookup POST "$ID/internal/identity/users/lookup" conference "$TOKEN_CONFERENCE"
probe identity-conference-own-route GET "$ID/internal/identity/jwks" conference "$TOKEN_CONFERENCE"
SH

out=$(run_probe_pod "$OUTSIDER" '{ drill: acceptance }' "$OUTSIDER_SCRIPT")
want_outsider() { awk -v k="$1" '$1 == k { print $2 }' <<<"$out"; }
for svc in identity billing; do
  got=$(want_outsider "unadmitted-$svc")
  if [[ $got == 000 ]]; then drill_pass "inside: unlabelled pod cannot connect to $svc (policy drop)"
  else drill_fail "inside: unlabelled pod reached $svc, answered $got"; fi
done

out=$(run_probe_pod "$CALLER" \
  '{ app.kubernetes.io/name: conference, app.kubernetes.io/part-of: chatofy, drill: acceptance }' \
  "$CALLER_SCRIPT")
got() { awk -v k="$1" '$1 == k { print $2 }' <<<"$out"; }
drill_expect "inside: identity, no token" 404 "$(got identity-no-token)"
drill_expect "inside: billing, no token" 404 "$(got billing-no-token)"
drill_expect "inside: identity, caller header without token" 404 "$(got identity-caller-header-no-token)"
drill_expect "inside: identity, workspace's token claimed by conference" 404 "$(got identity-workspace-token-as-conference)"
drill_expect "inside: identity, conference's token claimed by workspace" 404 "$(got identity-conference-token-as-workspace)"
drill_expect "inside: billing, workspace's token claimed by conference" 404 "$(got billing-workspace-token-as-conference)"
# 404, not 403: the edge middleware answers every refused /internal request
# with 404, so a caller cannot even learn which routes exist.
drill_expect "inside: identity lookup, conference's own token (route not allowed)" 404 "$(got identity-conference-on-lookup)"
drill_expect "inside: identity jwks, conference's own token (allowed; proves the pod is admitted)" 200 "$(got identity-conference-own-route)"

# --- signing keys ----------------------------------------------------------
for svc in workspace billing conference realtime-translate web; do
  held=$(k get secret "$svc-env" -o json | jq -r '.data // {} | keys[] | select(. == "AUTH_JWT_PRIVATE_KEY" or . == "AUTH_JWT_SECRET")' | tr '\n' ' ')
  if [[ -z $held ]]; then drill_pass "secret $svc-env holds no signing key"
  else drill_fail "secret $svc-env holds $held"; fi
done

drill_finish
