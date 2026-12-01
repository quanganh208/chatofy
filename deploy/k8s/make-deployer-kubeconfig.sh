#!/usr/bin/env bash
# Mints a time-bound token for the `deployer` ServiceAccount
# (deploy/k8s/deployer-rbac.yaml) and writes a kubeconfig that holds only that
# token, scoped to namespace `chatofy`. Run by the operator with the admin
# kubeconfig; the result is what .github/workflows/deploy-k8s.yml uses, through
# the repository secret K8S_DEPLOYER_KUBECONFIG.
#
# The token is never printed and never passed on a command line: it is read
# from `kubectl create token` into a variable and written into the file (mode
# 0600) with the shell's own printf. Before the file is kept, it is checked to
# be what it claims: it may deploy in `chatofy`, and may not read Secrets,
# create cluster-wide bindings, or see kube-system. Any other answer deletes it.
#
# Usage: deploy/k8s/make-deployer-kubeconfig.sh [--duration <hours>h | --no-expiry] [--out <path>]
#   --duration  token lifetime, whole hours [720h, i.e. 30 days]. Mint a new
#               one and update the secret before it runs out.
#   --no-expiry a token that never expires, held in the Secret
#               chatofy/deployer-token (kubernetes.io/service-account-token).
#               It stays valid until that Secret is deleted, which is how it is
#               revoked: kubectl -n chatofy delete secret deployer-token.
#               Re-running reuses the same Secret, so the token does not change.
#   --out       where to write it [~/.kube/chatofy-deployer.yaml]
# Environment:
#   KUBECONFIG  the ADMIN kubeconfig [~/.kube/chatofy-k3s.yaml]
#
# Then: gh secret set K8S_DEPLOYER_KUBECONFIG < ~/.kube/chatofy-deployer.yaml
set -euo pipefail

# shellcheck source=deploy/k3s/k3s-node-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")/../k3s" && pwd)/k3s-node-common.sh"

readonly NAMESPACE=chatofy
readonly ACCOUNT=deployer
readonly CONTEXT=chatofy-deployer

duration=720h
no_expiry=0
out="$HOME/.kube/chatofy-deployer.yaml"
while [[ $# -gt 0 ]]; do
  case $1 in
    --duration) [[ $# -ge 2 ]] || die "--duration needs a value"; duration=$2; shift 2 ;;
    --no-expiry) no_expiry=1; shift ;;
    --out) [[ $# -ge 2 ]] || die "--out needs a value"; out=$2; shift 2 ;;
    *) die "usage: $0 [--duration <hours>h | --no-expiry] [--out <path>]" ;;
  esac
done
# Whole hours, 1 to 2160 (90 days): long enough to be practical, short enough
# that a leaked copy stops working on its own.
if [[ ! $duration =~ ^[1-9][0-9]{0,3}h$ ]] || ((${duration%h} > 2160)); then
  die "--duration must be whole hours between 1h and 2160h, got '$duration'"
fi

export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
[[ -f $KUBECONFIG ]] || die "admin kubeconfig $KUBECONFIG not found (deploy/k3s/fetch-admin-kubeconfig.sh writes it)"
[[ $(realpath -m "$out") != $(realpath -m "$KUBECONFIG") ]] || die "--out must not overwrite the admin kubeconfig"
require_commands kubectl realpath

k() { kubectl --request-timeout=20s "$@"; }

# The account's bounds rest on the namespace's Pod Security (namespace.yaml):
# no credential is minted for a namespace that does not enforce it.
enforce=$(k get namespace "$NAMESPACE" -o 'jsonpath={.metadata.labels.pod-security\.kubernetes\.io/enforce}')
[[ $enforce == restricted ]] ||
  die "namespace $NAMESPACE enforces Pod Security '${enforce:-nothing}', not restricted: kubectl apply -f deploy/k8s/namespace.yaml first"
k -n "$NAMESPACE" get serviceaccount "$ACCOUNT" -o name >/dev/null ||
  die "ServiceAccount $NAMESPACE/$ACCOUNT not found: kubectl apply -f deploy/k8s/deployer-rbac.yaml first"

server=$(k config view --minify --raw -o 'jsonpath={.clusters[0].cluster.server}')
ca_data=$(k config view --minify --raw -o 'jsonpath={.clusters[0].cluster.certificate-authority-data}')
[[ $server =~ ^https:// ]] || die "the admin context's server is not an https URL: '$server'"
[[ -n $ca_data ]] || die "the admin context has no certificate-authority-data to copy"
[[ ! $server =~ ^https://127\. ]] ||
  die "the admin context points at $server, which the CI runner cannot reach; use the server's Tailscale address"

readonly TOKEN_SECRET=deployer-token
if ((no_expiry)); then
  # The token controller fills .data.token in a Secret of this type; it is
  # read into a variable only, never printed.
  k apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Secret
metadata:
  name: $TOKEN_SECRET
  namespace: $NAMESPACE
  labels:
    app.kubernetes.io/name: deployer
    app.kubernetes.io/part-of: chatofy
  annotations:
    kubernetes.io/service-account.name: $ACCOUNT
type: kubernetes.io/service-account-token
EOF
  token=""
  for _ in $(seq 1 30); do
    token=$(k -n "$NAMESPACE" get secret "$TOKEN_SECRET" -o 'jsonpath={.data.token}' | base64 -d)
    [[ -n $token ]] && break
    sleep 1
  done
else
  token=$(k -n "$NAMESPACE" create token "$ACCOUNT" --duration "$duration")
fi
[[ $token =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]] || die "kubectl create token did not return a token"

umask 077
install -d -m 0700 "$(dirname "$out")"
tmp=$(mktemp "$out.XXXXXX")
trap 'rm -f "$tmp"' EXIT

# printf is a builtin: the token reaches the file without appearing in any
# process's argument list.
printf '%s\n' \
  'apiVersion: v1' \
  'kind: Config' \
  'clusters:' \
  "- name: $CONTEXT" \
  '  cluster:' \
  "    server: $server" \
  "    certificate-authority-data: $ca_data" \
  'users:' \
  "- name: $CONTEXT" \
  '  user:' \
  "    token: $token" \
  'contexts:' \
  "- name: $CONTEXT" \
  '  context:' \
  "    cluster: $CONTEXT" \
  "    user: $CONTEXT" \
  "    namespace: $NAMESPACE" \
  "current-context: $CONTEXT" >"$tmp"
unset token
chmod 0600 "$tmp"

# can-i exits 1 for "no"; only the printed answer is compared.
can_i() { KUBECONFIG="$tmp" kubectl --request-timeout=20s auth can-i "$@" 2>/dev/null || true; }
expect() {
  local want=$1; shift
  local got
  got=$(can_i "$@")
  [[ $got == "$want" ]] || die "the new kubeconfig answers '$got' to 'can-i $*', expected '$want'; not kept"
}
expect yes create deployments -n "$NAMESPACE"
expect yes create jobs -n "$NAMESPACE"
expect yes create configmaps -n "$NAMESPACE"
expect no get secrets -n "$NAMESPACE"
expect no list secrets -n "$NAMESPACE"
expect no create clusterrolebindings
expect no create rolebindings -n "$NAMESPACE"
expect no list pods -n kube-system
expect no create deployments -n default

mv -f "$tmp" "$out"
trap - EXIT
if ((no_expiry)); then
  log "wrote $out (0600): namespace $NAMESPACE only, token never expires; revoke with: kubectl -n $NAMESPACE delete secret $TOKEN_SECRET"
else
  expires=$(date -u -d "+${duration%h} hours" +%Y-%m-%dT%H:%MZ)
  log "wrote $out (0600): namespace $NAMESPACE only, token valid until about $expires"
fi
log "store it for the workflow with: gh secret set K8S_DEPLOYER_KUBECONFIG < $out"
