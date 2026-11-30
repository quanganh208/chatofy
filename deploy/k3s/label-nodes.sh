#!/usr/bin/env bash
# Applies and verifies the site labels and the on-prem taint on both nodes.
#
#   cloud node:   site=cloud, no site taint
#   onprem node:  site=onprem, taint site=onprem:NoSchedule
#
# The install scripts set these when each node registers; this script is how
# they are corrected afterwards (k3s does not re-apply them on restart). It
# is idempotent and ends with `kubectl get nodes -L site`.
#
# Usage: deploy/k3s/label-nodes.sh <cloud-node> <onprem-node>
# Uses $KUBECONFIG, default ~/.kube/chatofy-k3s.yaml.
set -euo pipefail

# shellcheck source=deploy/k3s/k3s-node-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/k3s-node-common.sh"

[[ $# -eq 2 ]] || die "usage: $0 <cloud-node> <onprem-node>"
cloud="$1"
onprem="$2"
[[ $cloud != "$onprem" ]] || die "the two nodes must differ"
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
[[ -f $KUBECONFIG ]] || die "no kubeconfig at $KUBECONFIG (run fetch-admin-kubeconfig.sh)"
require_commands kubectl

for node in "$cloud" "$onprem"; do
  kubectl get node "$node" >/dev/null || die "node $node is not in the cluster"
done

kubectl label node "$cloud" site=cloud --overwrite >/dev/null
# A trailing '-' removes the taint; absent already is not an error.
kubectl taint node "$cloud" site- >/dev/null 2>&1 || true
kubectl label node "$onprem" site=onprem --overwrite >/dev/null
kubectl taint node "$onprem" site=onprem:NoSchedule --overwrite >/dev/null

# Verify what the API server now holds, not what the commands claimed.
site_of() { kubectl get node "$1" -o jsonpath='{.metadata.labels.site}'; }
taints_of() {
  kubectl get node "$1" -o jsonpath='{range .spec.taints[*]}{.key}={.value}:{.effect}{"\n"}{end}'
}
ready_of() {
  kubectl get node "$1" -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}'
}

[[ "$(site_of "$cloud")" == cloud ]] || die "$cloud is not labelled site=cloud"
[[ "$(site_of "$onprem")" == onprem ]] || die "$onprem is not labelled site=onprem"
if taints_of "$cloud" | grep -q '^site='; then
  die "$cloud still carries a site taint"
fi
taints_of "$onprem" | grep -qx 'site=onprem:NoSchedule' ||
  die "$onprem lacks the site=onprem:NoSchedule taint"
for node in "$cloud" "$onprem"; do
  [[ "$(ready_of "$node")" == True ]] || die "$node is not Ready"
done

kubectl get nodes -L site
