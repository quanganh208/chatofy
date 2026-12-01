#!/usr/bin/env bash
# Rolls one release out to an image tag, the way .github/workflows/deploy-k8s.yml
# does for each release it selects:
#
#   deploy/k8s/roll-out-release.sh <svc> <tag> <smoke-origin|->
#
#   1. a schema owner (identity, workspace, billing, conference) is backed up
#      first, in the cluster (backup-schema.sh); a failed backup stops here;
#   2. helm upgrade --install with --rollback-on-failure: a failed migrate hook
#      or a rollout that never goes ready puts the previous revision back;
#   3. kubectl rollout status, then smoke-service.sh against <smoke-origin>
#      ("-" for a release with no public route: the speech sidecars, whose
#      readiness probe is the check);
#   4. a failed smoke test rolls the release back to its previous revision and
#      fails, so the tag that failed is never left looking deployed and the
#      next run retries it. A first install has no previous revision; it is
#      left as it is and the failure says so.
#
# Bounds, so a caller can size its own timeout: backup <= BACKUP_TIMEOUT_S + 60 s
# (600 s here), each helm call <= 3 x 10 min (hook, rollout, rollback on
# failure), rollout status <= 2 min, smoke <= SMOKE_TIMEOUT_S (120 s).
#
# Values: values/<svc>.yaml always; for DEPLOY_TARGET=prod, values/prod/<svc>.yaml
# after it (prod hostnames, no mail-sink CA, speech at 1 replica with
# Guaranteed QoS). The target is required, never defaulted: a prod release
# upgraded with staging values alone would switch to the staging hostnames
# and scale prod speech to 0.
#
# Smoke: SMOKE=external (the default, what CD runs) smokes <smoke-origin> as
# above. SMOKE=in-cluster is for an operator at the prod cutover, before DNS
# points the prod hostnames at the cluster: <smoke-origin> must be "-", and
# the same smoke-service.sh checks run through `kubectl port-forward` to the
# new pods (an API service's 401 still proves its own auth guard answered).
# It skips Traefik and the tunnel, so it is not the external smoke: run that
# against the prod origins once DNS is flipped. Port-forward needs
# pods/portforward, which the CD deployer is deliberately not granted; the
# mode checks for it before anything is changed. The speech sidecars stay
# readiness-only in both modes.
#
# Environment: DEPLOY_TARGET (staging or prod, required), SMOKE
# [external|in-cluster], KUBECONFIG, NAMESPACE [chatofy]. HELM_DRIVER is set to
# configmap here. Needs helm 4, kubectl, jq and curl. Run from the repo root.
set -euo pipefail

usage() { echo "usage: DEPLOY_TARGET=<staging|prod> [SMOKE=<external|in-cluster>] $0 <svc> <tag> <smoke-origin|->" >&2; exit 2; }
[[ $# -eq 3 ]] || usage
svc=$1 tag=$2 origin=$3
target=${DEPLOY_TARGET:-}
smoke=${SMOKE:-external}
case $svc in
  identity | workspace | billing | conference | realtime-translate | web | local-stt | local-tts) ;;
  *) usage ;;
esac
case $target in
  staging | prod) ;;
  *) echo "DEPLOY_TARGET must be staging or prod, got '$target'" >&2; usage ;;
esac
case $smoke in
  external) ;;
  in-cluster)
    [[ $origin == - ]] || { echo "SMOKE=in-cluster smokes through a port-forward; pass '-' as the origin, got '$origin'" >&2; exit 2; }
    ;;
  *) echo "SMOKE must be external or in-cluster, got '$smoke'" >&2; usage ;;
esac
[[ $tag =~ ^([a-z]+-)?[0-9a-f]{40}$ ]] || { echo "tag must be <sha> or <env>-<sha>, got '$tag'" >&2; exit 2; }
# Web's API and media origins are baked into its image per environment, so
# prod must run a prod-<sha> image: a staging one would call the staging API.
if [[ $target == prod && $svc == web && $tag != prod-* ]]; then
  echo "prod web must run a prod-<sha> image, got '$tag'" >&2
  exit 2
fi

export HELM_DRIVER=configmap
export BACKUP_TIMEOUT_S=${BACKUP_TIMEOUT_S:-600}
namespace=${NAMESPACE:-chatofy}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
chart="$here/../helm/chatofy-service"
values=(-f "$here/../helm/values/$svc.yaml")
if [[ $target == prod ]]; then
  overlay="$here/../helm/values/prod/$svc.yaml"
  [[ -f $overlay ]] || { echo "missing prod overlay $overlay" >&2; exit 2; }
  values+=(-f "$overlay")
fi

# Refuse before the backup and the upgrade, not after: a smoke that cannot
# start would otherwise roll back a release that may be fine.
if [[ $smoke == in-cluster && $svc != local-* ]]; then
  [[ $(kubectl --request-timeout=30s auth can-i create pods/portforward -n "$namespace" 2>/dev/null) == yes ]] || {
    echo "SMOKE=in-cluster needs pods/portforward in $namespace, which this kubeconfig lacks" >&2
    exit 2
  }
fi

case $svc in
  identity | workspace | billing | conference) NAMESPACE=$namespace "$here/backup-schema.sh" "$svc" ;;
esac

echo "$svc -> $target at $tag"
helm upgrade --install "$svc" "$chart" -n "$namespace" "${values[@]}" \
  --set "image.tag=$tag" --timeout 10m --rollback-on-failure --wait=watcher

kubectl --request-timeout=30s -n "$namespace" rollout status "deployment/$svc" --timeout=2m

# smoke_in_cluster: smoke-service.sh against a port-forward to the new pods,
# on a free local port kubectl picks, stopped before this returns.
forward_pid=''
forward_log=''
stop_forward() {
  if [[ -n $forward_pid ]]; then
    kill "$forward_pid" 2>/dev/null || true
    wait "$forward_pid" 2>/dev/null || true
    forward_pid=''
  fi
  if [[ -n $forward_log ]]; then rm -f "$forward_log"; forward_log=''; fi
}
trap stop_forward EXIT
smoke_in_cluster() {
  local port='' status=0
  forward_log=$(mktemp)
  kubectl -n "$namespace" port-forward --address 127.0.0.1 "deployment/$svc" :http >"$forward_log" 2>&1 &
  forward_pid=$!
  for _ in $(seq 1 40); do
    port=$(sed -n 's/^Forwarding from 127\.0\.0\.1:\([0-9][0-9]*\) .*/\1/p' "$forward_log" | head -n 1)
    [[ -n $port ]] && break
    kill -0 "$forward_pid" 2>/dev/null || break
    sleep 0.5
  done
  if [[ -z $port ]]; then
    echo "::error::could not port-forward to deployment/$svc" >&2
    cat "$forward_log" >&2 || true
    stop_forward
    return 1
  fi
  "$here/smoke-service.sh" "$svc" "http://127.0.0.1:$port" || status=$?
  stop_forward
  if [[ $status -eq 0 ]]; then
    echo "$svc passed the in-cluster smoke; Traefik and the tunnel were not exercised, so run the external smoke after the DNS flip"
  fi
  return "$status"
}

if [[ $origin == - && ( $smoke == external || $svc == local-* ) ]]; then
  echo "$svc has no public route; its readiness probe was the rollout check"
  exit 0
fi
if [[ $smoke == in-cluster ]]; then
  smoke_in_cluster && exit 0
elif "$here/smoke-service.sh" "$svc" "$origin"; then
  exit 0
fi

revision=$(helm history "$svc" -n "$namespace" -o json | jq -r 'map(.revision) | max')
if [[ $revision -le 1 ]]; then
  echo "::error::$svc $tag failed its smoke test on its first install; nothing to roll back to. Fix forward, or helm uninstall $svc -n $namespace"
  exit 1
fi
echo "::warning::$svc $tag failed its smoke test; rolling back to the previous revision"
if helm rollback "$svc" -n "$namespace" --wait=watcher --timeout 10m; then
  echo "::error::$svc $tag failed its smoke test and was rolled back; the next run retries it"
else
  echo "::error::$svc $tag failed its smoke test AND the rollback failed; recover with deploy/k8s/rollback-service.sh $svc"
fi
exit 1
