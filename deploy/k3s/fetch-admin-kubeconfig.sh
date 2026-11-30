#!/usr/bin/env bash
# Copies the cluster's admin kubeconfig from the cloud node to this desktop as
# ~/.kube/chatofy-k3s.yaml (mode 0600), pointed at the server's Tailscale
# address and renamed from k3s's "default" to "chatofy-k3s" so it cannot be
# mistaken for another cluster's context.
#
# This is cluster-admin, for the operator only. Nothing automated gets it: the
# CD runner gets its own namespace-scoped ServiceAccount kubeconfig. The file
# is never printed; only its path is.
#
# Usage: deploy/k3s/fetch-admin-kubeconfig.sh <ssh-destination> <server-tailscale-ip>
#   <ssh-destination>      how to reach the cloud node over SSH (Tailscale SSH
#                          works), e.g. ubuntu@chatofy-cloud
#   <server-tailscale-ip>  the address the kubeconfig should point at
set -euo pipefail

# shellcheck source=deploy/k3s/k3s-node-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/k3s-node-common.sh"

[[ $# -eq 2 ]] || die "usage: $0 <ssh-destination> <server-tailscale-ip>"
ssh_dest="$1"
server_ip="$2"
is_tailscale_ip "$server_ip" || die "'$server_ip' is not a Tailscale address"
[[ $EUID -ne 0 ]] || die "run as the operator, not root: the file goes in your ~/.kube"
require_commands ssh sed grep

dest="$HOME/.kube/chatofy-k3s.yaml"
umask 077
install -d -m 0700 "$HOME/.kube"
tmp="$(mktemp "$dest.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

ssh "$ssh_dest" sudo cat /etc/rancher/k3s/k3s.yaml >"$tmp" ||
  die "could not read /etc/rancher/k3s/k3s.yaml on $ssh_dest"

grep -q '^    server: https://127.0.0.1:6443$' "$tmp" ||
  die "the fetched file is not k3s's local admin kubeconfig (no 127.0.0.1 server line)"
grep -q 'client-key-data:' "$tmp" || die "the fetched file holds no client credentials"

sed -i \
  -e "s#^    server: https://127.0.0.1:6443\$#    server: https://$server_ip:6443#" \
  -e 's/^  name: default$/  name: chatofy-k3s/' \
  -e 's/^- name: default$/- name: chatofy-k3s/' \
  -e 's/^    cluster: default$/    cluster: chatofy-k3s/' \
  -e 's/^    user: default$/    user: chatofy-k3s/' \
  -e 's/^current-context: default$/current-context: chatofy-k3s/' \
  "$tmp"
# cluster name, context name, its cluster and user, current-context, user name.
[[ "$(grep -c 'chatofy-k3s' "$tmp")" -eq 6 ]] ||
  die "the kubeconfig layout changed; rename the context by hand"

chmod 0600 "$tmp"
mv -f "$tmp" "$dest"
trap - EXIT
log "wrote $dest (0600). Use it with: export KUBECONFIG=$dest"
