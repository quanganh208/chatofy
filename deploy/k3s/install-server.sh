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
#   disable servicelb            no klipper-lb pods; Traefik's Service is made
#                                ClusterIP by the routing chart (a LoadBalancer
#                                Service would still get node ports)
#   secrets-encryption           Secrets are encrypted at rest in the datastore
#   write-kubeconfig-mode 0600   the admin kubeconfig is root's alone
#   egress-selector-mode disabled
#                                the API server dials each kubelet at its node
#                                IP (Tailscale) instead of through the agent
#                                tunnel, which dials 127.0.0.1:10250 on the agent;
#                                the desktop kubelet listens on its Tailscale IP
#                                only, so the tunnel broke `kubectl logs`/`exec`
#
# Traefik and local-path stay enabled (the routing and infra charts use them).
#
# Oracle's Ubuntu images ship iptables rules ending in `-j REJECT` on INPUT and
# FORWARD, which silently breaks pod networking and the agent's join. When such
# a rule is present, the script inserts ACCEPT rules above it, tagged
# `chatofy-k3s`: 6443, 10250 and flannel's 8472/udp from tailscale0 only, and
# the pod and service CIDRs. Everything else stays rejected, so the API server
# is not reachable from the internet even if the security list were opened.
# They are persisted into /etc/iptables/rules.v4 (what netfilter-persistent
# restores at boot) by editing that file, not by `netfilter-persistent save`,
# which would also freeze k3s's own KUBE-* chains into it.
#
# Usage: sudo deploy/k3s/install-server.sh [--dry-run]
#   --dry-run  print the config and firewall rules it would write and exit;
#              needs no root.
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

# k3s's default cluster and service CIDRs.
readonly POD_CIDR=10.42.0.0/16
readonly SERVICE_CIDR=10.43.0.0/16
readonly RULES_V4=/etc/iptables/rules.v4
# "<chain> <match...>"; each gets `-m comment --comment chatofy-k3s -j ACCEPT`.
readonly FIREWALL_RULES=(
  "INPUT -i $TS_IFACE -p tcp --dport 6443"
  "INPUT -i $TS_IFACE -p tcp --dport 10250"
  "INPUT -i $TS_IFACE -p udp --dport 8472"
  "INPUT -s $POD_CIDR"
  "INPUT -d $SERVICE_CIDR"
  "FORWARD -s $POD_CIDR"
  "FORWARD -d $POD_CIDR"
)
rule_args() { printf '%s -m comment --comment chatofy-k3s -j ACCEPT' "$1"; }

# Inserts the rules live (top of the chain, so above the REJECT) and into
# rules.v4 just above that chain's REJECT line. Idempotent both ways.
open_firewall_for_k3s() {
  if ! iptables -S INPUT | grep -q -- '-j REJECT' && ! iptables -S FORWARD | grep -q -- '-j REJECT'; then
    log "no REJECT rule in INPUT or FORWARD; leaving iptables as it is"
    return 0
  fi
  local rule chain args line tmp
  local -a argv
  for rule in "${FIREWALL_RULES[@]}"; do
    chain="${rule%% *}"
    args="$(rule_args "${rule#* }")"
    read -ra argv <<<"$args"
    if ! iptables -C "$chain" "${argv[@]}" 2>/dev/null; then
      iptables -I "$chain" 1 "${argv[@]}"
      log "iptables: inserted $chain $args"
    fi
    [[ -f $RULES_V4 ]] || continue
    line="-A $chain $args"
    grep -qxF -- "$line" "$RULES_V4" && continue
    tmp="$(mktemp "$RULES_V4.XXXXXX")"
    if awk -v chain="$chain" -v line="$line" '
      !done && index($0, "-A " chain " ") == 1 && $0 ~ / -j REJECT/ { print line; done = 1 }
      { print }
      END { if (!done) exit 3 }' "$RULES_V4" >"$tmp"; then
      chmod 0640 "$tmp"
      mv -f "$tmp" "$RULES_V4"
      log "$RULES_V4: added $line"
    else
      rm -f "$tmp"
      log "warning: $RULES_V4 has no $chain REJECT line; $chain rule not persisted"
    fi
  done
  [[ -f $RULES_V4 ]] || log "warning: no $RULES_V4; the rules last until reboot"
}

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
write-kubeconfig-mode: \"0600\"
egress-selector-mode: disabled"

if $dry_run; then
  printf '%s\n' "$config"
  printf '\n# iptables ACCEPT rules, inserted only if INPUT/FORWARD end in REJECT:\n'
  for rule in "${FIREWALL_RULES[@]}"; do
    printf -- '-A %s %s\n' "${rule%% *}" "$(rule_args "${rule#* }")"
  done
  exit 0
fi

require_root
require_commands systemctl install

if systemctl list-unit-files k3s-agent.service >/dev/null 2>&1 &&
  systemctl is-enabled --quiet k3s-agent.service 2>/dev/null; then
  die "this host runs a k3s agent; the server belongs on the cloud node"
fi

require_commands iptables awk
warn_advertised_routes
open_firewall_for_k3s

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
follow_tailscaled k3s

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
