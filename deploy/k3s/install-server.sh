#!/usr/bin/env bash
# Installs or reconciles the k3s server on the cloud node (the OCI VM).
#
# Idempotent: it writes /etc/rancher/k3s/config.yaml, installs the pinned k3s
# only when the installed version differs, restarts only when the config
# changed, and then checks the result (node Ready, secrets encryption on,
# flannel MTU below the Tailscale MTU).
#
#   node-ip / advertise-address  this host's tailscale0 address
#   flannel-iface tailscale0     pod traffic between the sites rides Tailscale
#   node-label site=cloud        cloud workloads select it
#   disable servicelb            nothing is published on a node port; the only
#                                way in is the cloudflared tunnel
#   secrets-encryption           Secrets are encrypted at rest in the datastore
#   write-kubeconfig-mode 0600   the admin kubeconfig is root's alone
#
# Traefik and local-path stay enabled (the routing and infra charts use them).
#
# Usage: sudo deploy/k3s/install-server.sh [--dry-run]
#   --dry-run  print the config it would write and exit; needs no root.
set -euo pipefail

# shellcheck source=deploy/k3s/k3s-node-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/k3s-node-common.sh"

usage() { sed -n '2,/^set -euo/{/^set -euo/d;s/^# \{0,1\}//;p}' "$0"; }

dry_run=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) dry_run=true ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) die "unknown argument: $1 (see --help)" ;;
  esac
  shift
done

require_commands tailscale ip curl sha256sum
ts_ip="$(tailscale_ipv4)"
node_name="$(hostname -s | tr '[:upper:]' '[:lower:]')"

config="# Written by deploy/k3s/install-server.sh. Edit the script, not this file.
node-name: \"$node_name\"
node-ip: \"$ts_ip\"
advertise-address: \"$ts_ip\"
tls-san:
  - \"$ts_ip\"
flannel-iface: $TS_IFACE
node-label:
  - site=cloud
disable:
  - servicelb
secrets-encryption: true
write-kubeconfig-mode: \"0600\""

if $dry_run; then
  printf '%s\n' "$config"
  exit 0
fi

require_root
require_commands systemctl install

if systemctl list-unit-files k3s-agent.service >/dev/null 2>&1 &&
  systemctl is-enabled --quiet k3s-agent.service 2>/dev/null; then
  die "this host runs a k3s agent; the server belongs on the cloud node"
fi

config_changed=false
if write_if_changed "$K3S_CONFIG" "$config"; then
  config_changed=true
  log "wrote $K3S_CONFIG"
fi

current="$(installed_k3s_version)"
if [[ $current != "$K3S_VERSION" ]]; then
  log "installing k3s $K3S_VERSION (installed: ${current:-none})"
  run_k3s_installer server
elif $config_changed || ! systemctl is-active --quiet k3s; then
  log "k3s $K3S_VERSION already installed; restarting with the current config"
  systemctl restart k3s
else
  log "k3s $K3S_VERSION already installed with this config"
fi

log "waiting for node $node_name to be Ready"
for i in $(seq 1 60); do
  k3s kubectl get node "$node_name" >/dev/null 2>&1 && break
  [[ $i -eq 60 ]] && die "node $node_name did not register within 300 s"
  sleep 5
done
k3s kubectl wait --for=condition=Ready "node/$node_name" --timeout=300s >/dev/null ||
  die "node $node_name is not Ready"

k3s secrets-encrypt status | grep -qi 'Encryption Status: Enabled' ||
  die "secrets encryption is not enabled"
log "secrets encryption: enabled"

check_flannel_mtu

[[ "$(stat -c '%a' /etc/rancher/k3s/k3s.yaml)" == 600 ]] ||
  die "/etc/rancher/k3s/k3s.yaml is not mode 0600"

cat >&2 <<EOF

k3s server $K3S_VERSION is up on $ts_ip ($node_name).
Next, from the desktop:
  1. deploy/k3s/fetch-admin-kubeconfig.sh <ssh-host> $ts_ip
  2. On this node, mint a short-lived join token for the agent and copy it to
     the desktop through a 0600 file (never paste it into a command line):
       sudo k3s token create --ttl 2h --description onprem-agent
  3. sudo deploy/k3s/install-agent.sh --server-ip $ts_ip --token-file <file>
EOF
