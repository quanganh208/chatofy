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
# It also checks the routing chart's one networking assumption: Traefik
# trusts X-Forwarded-For only from `traefik.trustedIPs`, which must be exactly
# the cloud node's pod CIDR (where cloudflared runs). k3s gives the first node
# 10.42.0.0/24, the chart's default, but nothing guarantees it; a mismatch
# would put every client in one rate-limit bucket, so it fails loudly here.
#
# Usage: deploy/k3s/label-nodes.sh <cloud-node> <onprem-node> [routing-values.yaml]
#   routing-values.yaml  the values file the routing release is installed
#                        with, if it overrides traefik.trustedIPs
# Uses $KUBECONFIG, default ~/.kube/chatofy-k3s.yaml. Needs python3 + PyYAML.
set -euo pipefail

# shellcheck source=deploy/k3s/k3s-node-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/k3s-node-common.sh"

[[ $# -eq 2 || $# -eq 3 ]] || die "usage: $0 <cloud-node> <onprem-node> [routing-values.yaml]"
cloud="$1"
onprem="$2"
routing_override="${3:-}"
routing_defaults="$(cd "$(dirname "${BASH_SOURCE[0]}")/../helm/chatofy-routing" && pwd)/values.yaml"
[[ -z $routing_override || -f $routing_override ]] || die "$routing_override does not exist"
[[ $cloud != "$onprem" ]] || die "the two nodes must differ"
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
[[ -f $KUBECONFIG ]] || die "no kubeconfig at $KUBECONFIG (run fetch-admin-kubeconfig.sh)"
require_commands kubectl python3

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

# The cloud node's pod CIDR must be exactly what Traefik trusts.
pod_cidr="$(kubectl get node "$cloud" -o jsonpath='{.spec.podCIDR}')"
[[ -n $pod_cidr ]] || die "$cloud has no podCIDR yet"
trusted="$(python3 -I -c '
import sys, yaml
ips = None
for path in sys.argv[1:]:
    if path:
        values = yaml.safe_load(open(path)) or {}
        found = (values.get("traefik") or {}).get("trustedIPs")
        if found is not None:
            ips = found
print(" ".join(ips or []))
' "$routing_defaults" "$routing_override")"
if [[ $trusted != "$pod_cidr" ]]; then
  die "the routing chart trusts X-Forwarded-For from '$trusted', but $cloud's pod CIDR is $pod_cidr.
Install chatofy-routing with --set 'traefik.trustedIPs={$pod_cidr}' (and keep it in its values file)."
fi
log "Traefik trustedIPs $trusted = $cloud podCIDR: OK"

# A LoadBalancer or NodePort Traefik would take node-port traffic that kube-proxy
# masquerades into the trusted range; the render check cannot see the live type.
if kubectl -n kube-system get svc traefik >/dev/null 2>&1; then
  svc_type="$(kubectl -n kube-system get svc traefik -o jsonpath='{.spec.type}')"
  node_ports="$(kubectl -n kube-system get svc traefik -o jsonpath='{.spec.ports[*].nodePort}')"
  [[ $svc_type == ClusterIP && -z $node_ports ]] ||
    die "Traefik's Service is $svc_type${node_ports:+ with node ports $node_ports}; install chatofy-routing so it is ClusterIP"
  log "Traefik Service is ClusterIP with no node ports: OK"
else
  log "Traefik Service not found yet; rerun after installing chatofy-routing"
fi

kubectl get nodes -L site
