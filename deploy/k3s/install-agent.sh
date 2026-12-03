#!/usr/bin/env bash
# Installs or reconciles the k3s agent on the on-prem desktop, natively under
# systemd (k3s brings its own containerd; Docker Desktop runs in its own VM
# and is not involved).
#
#   node-ip                         this host's tailscale0 address
#   flannel-iface tailscale0        pod traffic between the sites rides Tailscale
#   node-label site=onprem          on-prem workloads select it
#   node-taint site=onprem:NoSchedule
#                                   only pods that tolerate it land here: the
#                                   speech sidecars and realtime-translate
#   kubelet address                 the Tailscale IP, so 10250 is not on the LAN
#   kubelet reservations            allocatable memory leaves room for the
#                                   Docker Desktop VM and the host; see
#                                   deploy/k3s/README.md (Desktop memory)
#
# Usage: sudo deploy/k3s/install-agent.sh --server-ip <100.x.y.z> [--token-file <path>] [--dry-run]
#   --server-ip   the cloud node's Tailscale address
#   --token-file  a file holding the join token (from `k3s token create` on
#                 the server). Needed on the first run; it is copied to
#                 /etc/rancher/k3s/agent-token (0600) and reused afterwards.
#   --dry-run     print the config it would write and exit; needs no root.
set -euo pipefail

# shellcheck source=deploy/k3s/k3s-node-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/k3s-node-common.sh"

readonly AGENT_TOKEN="$K3S_CONFIG_DIR/agent-token"
# The Docker Desktop VM (9.7 GiB) plus what the host itself uses beside it
# (about 7 GiB measured with the desktop session open). Reasoning and the
# resulting allocatable are in deploy/k3s/README.md (Desktop memory).
readonly DESKTOP_SYSTEM_RESERVED_MEMORY=17Gi
# CPU held back from the scheduler. A reservation only shapes allocatable; it
# is not enforced on the Docker VM, while every on-prem pod that matters is
# capped by its own limit (Guaranteed QoS in prod). One CPU keeps the host
# responsive and leaves 14.5 for the speech pods, which throttled at 11.5.
readonly DESKTOP_SYSTEM_RESERVED_CPU=1

usage() { sed -n '2,/^set -euo/{/^set -euo/d;s/^# \{0,1\}//;p}' "$0"; }

server_ip=""
token_file=""
dry_run=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --server-ip)
      [[ $# -ge 2 ]] || die "--server-ip needs a value"
      server_ip="$2"
      shift
      ;;
    --token-file)
      [[ $# -ge 2 ]] || die "--token-file needs a value"
      token_file="$2"
      shift
      ;;
    --dry-run) dry_run=true ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) die "unknown argument: $1 (see --help)" ;;
  esac
  shift
done

[[ -n $server_ip ]] || die "--server-ip is required (see --help)"
is_tailscale_ip "$server_ip" || die "--server-ip '$server_ip' is not a Tailscale address"

require_commands tailscale ip curl sha256sum
ts_ip="$(tailscale_ipv4)"
[[ $ts_ip != "$server_ip" ]] || die "--server-ip is this host; the server runs on the cloud node"
node_name="$(hostname -s | tr '[:upper:]' '[:lower:]')"

config="# Written by deploy/k3s/install-agent.sh. Edit the script, not this file.
server: \"https://$server_ip:6443\"
token-file: \"$AGENT_TOKEN\"
node-name: \"$node_name\"
node-ip: \"$ts_ip\"
flannel-iface: $TS_IFACE
node-label:
  - site=onprem
node-taint:
  - site=onprem:NoSchedule
kubelet-arg:
  - \"address=$ts_ip\"
  - \"system-reserved=cpu=$DESKTOP_SYSTEM_RESERVED_CPU,memory=$DESKTOP_SYSTEM_RESERVED_MEMORY\"
  - \"kube-reserved=cpu=500m,memory=1Gi\"
  - \"eviction-hard=memory.available<1Gi,nodefs.available<10%,imagefs.available<15%\"
  - \"eviction-soft=memory.available<2Gi\"
  - \"eviction-soft-grace-period=memory.available=1m30s\"
  - \"max-pods=30\""

if $dry_run; then
  printf '%s\n' "$config"
  exit 0
fi

require_root
require_commands systemctl install

if systemctl is-enabled --quiet k3s.service 2>/dev/null; then
  die "this host runs a k3s server; the desktop joins as an agent only"
fi

warn_advertised_routes

if [[ -n $token_file ]]; then
  [[ -f $token_file && -s $token_file ]] || die "$token_file is missing or empty"
  [[ "$(stat -c '%a' "$token_file")" == 600 ]] || die "$token_file must be mode 0600"
  # A trailing newline would make the file differ on every run.
  if write_if_changed "$AGENT_TOKEN" "$(tr -d '[:space:]' <"$token_file")"; then
    log "stored the join token in $AGENT_TOKEN"
  fi
elif [[ ! -s $AGENT_TOKEN ]]; then
  die "no join token: pass --token-file on the first run"
fi

config_changed=false
if write_if_changed "$K3S_CONFIG" "$config"; then
  config_changed=true
  log "wrote $K3S_CONFIG"
fi

current="$(installed_k3s_version)"
if [[ $current != "$K3S_VERSION" ]]; then
  log "installing k3s agent $K3S_VERSION (installed: ${current:-none})"
  run_k3s_installer agent
elif $config_changed || ! systemctl is-active --quiet k3s-agent; then
  log "k3s agent $K3S_VERSION already installed; restarting with the current config"
  systemctl restart k3s-agent
else
  log "k3s agent $K3S_VERSION already installed with this config"
fi
follow_tailscaled k3s-agent

check_flannel_mtu

# Labels and the taint apply when the node registers. Changing them later
# needs the admin kubeconfig: deploy/k3s/label-nodes.sh.
cat >&2 <<EOF

k3s agent $K3S_VERSION is up on $ts_ip ($node_name), joined to $server_ip.
Next, from the desktop with the admin kubeconfig:
  deploy/k3s/label-nodes.sh <cloud-node-name> $node_name
EOF
