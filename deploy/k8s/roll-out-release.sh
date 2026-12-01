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
# Environment: DEPLOY_TARGET (staging or prod, required), KUBECONFIG,
# NAMESPACE [chatofy]. HELM_DRIVER is set to configmap here. Needs helm 4,
# kubectl, jq and curl. Run from the repo root.
set -euo pipefail

usage() { echo "usage: DEPLOY_TARGET=<staging|prod> $0 <svc> <tag> <smoke-origin|->" >&2; exit 2; }
[[ $# -eq 3 ]] || usage
svc=$1 tag=$2 origin=$3
target=${DEPLOY_TARGET:-}
case $svc in
  identity | workspace | billing | conference | realtime-translate | web | local-stt | local-tts) ;;
  *) usage ;;
esac
case $target in
  staging | prod) ;;
  *) echo "DEPLOY_TARGET must be staging or prod, got '$target'" >&2; usage ;;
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

case $svc in
  identity | workspace | billing | conference) NAMESPACE=$namespace "$here/backup-schema.sh" "$svc" ;;
esac

echo "$svc -> $target at $tag"
helm upgrade --install "$svc" "$chart" -n "$namespace" "${values[@]}" \
  --set "image.tag=$tag" --timeout 10m --rollback-on-failure --wait=watcher

kubectl --request-timeout=30s -n "$namespace" rollout status "deployment/$svc" --timeout=2m

if [[ $origin == - ]]; then
  echo "$svc has no public route; its readiness probe was the rollout check"
  exit 0
fi
if "$here/smoke-service.sh" "$svc" "$origin"; then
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
