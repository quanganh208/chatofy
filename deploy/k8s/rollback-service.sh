#!/usr/bin/env bash
# Rolls one release back and holds it there, so the next automatic run of
# .github/workflows/deploy-k8s.yml does not roll it forward again:
#
#   deploy/k8s/rollback-service.sh <svc> [revision] [reason]
#
# Without a revision Helm returns to the previous one; `helm history <svc>`
# lists them. The same command recovers a release stuck in pending-upgrade or
# pending-install (a deploy killed mid-upgrade), which blocks every later
# upgrade until it is rolled back.
#
# Then: fix forward on main and dispatch the workflow for <svc> with
# release_hold=true, which deploys and releases the hold in one go.
#
# A rollback returns the code, not the database: a migration the newer
# revision applied stays applied. Restoring a schema is a separate step
# (docs/deployment-guide.md, "Rollback").
#
# Environment: KUBECONFIG (the deployer kubeconfig is enough), NAMESPACE
# [chatofy]. Needs helm 4, kubectl and jq. HELM_DRIVER is set to configmap
# here, the driver every release in this namespace uses.
set -euo pipefail

usage() { echo "usage: $0 <svc> [revision] [reason]" >&2; exit 2; }
[[ $# -ge 1 && $# -le 3 ]] || usage
svc=$1
revision=${2:-}
reason=${3:-rolled back by hand}
case $svc in
  identity | workspace | billing | conference | realtime-translate | web | local-stt | local-tts) ;;
  *) usage ;;
esac
[[ -z $revision || $revision =~ ^[1-9][0-9]*$ ]] || { echo "revision must be a positive integer" >&2; exit 2; }
for cmd in helm kubectl jq; do
  command -v "$cmd" >/dev/null || { echo "$cmd is not installed" >&2; exit 2; }
done

export HELM_DRIVER=configmap
namespace=${NAMESPACE:-chatofy}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Held first: if the rollback itself fails halfway, an automatic run must
# still keep its hands off this release.
NAMESPACE=$namespace "$here/deploy-hold.sh" set "$svc" "$reason; rollback by ${USER:-unknown}"

# shellcheck disable=SC2086 # an empty revision means "the previous one"
helm rollback "$svc" $revision -n "$namespace" --wait=watcher --timeout 10m

tag=$(helm get values "$svc" -n "$namespace" -o json | jq -r '.image.tag // "unknown"')
NAMESPACE=$namespace "$here/deploy-hold.sh" set "$svc" "$reason; rolled back to $tag by ${USER:-unknown}"
echo "$svc is at $tag and held; dispatch deploy-k8s.yml with service=$svc release_hold=true to release it"
