#!/usr/bin/env bash
# shellcheck disable=SC2034 # the constants are read by the scripts that source this file
# Shared by the deploy/k3s scripts; sourced, not run.
#
# Both nodes join over Tailscale: the node IP is the tailscale0 address and
# flannel's VXLAN runs over that interface. The k3s version and its install
# script are pinned here, once, so the two nodes can never drift apart.

# The k3s release both nodes run. Bump both here and in the kubeconform
# KUBERNETES_VERSION of .github/workflows/helm.yml together.
readonly K3S_VERSION="v1.37.2+k3s1"
# install.sh from that release's tag, not get.k3s.io (which serves master).
# The installer itself verifies the k3s binary against the release's sha256sum.
readonly K3S_INSTALL_URL="https://raw.githubusercontent.com/k3s-io/k3s/v1.37.2%2Bk3s1/install.sh"
readonly K3S_INSTALL_SHA256="ed01f89fd977bf20ac1516bbebf8370bf3ddbaa55dac8aba610956a4c78cc00b"

readonly TS_IFACE=tailscale0
readonly K3S_CONFIG_DIR=/etc/rancher/k3s
readonly K3S_CONFIG="$K3S_CONFIG_DIR/config.yaml"
# VXLAN adds 50 bytes; flannel derives its MTU from the interface's.
readonly VXLAN_OVERHEAD=50

log() { printf '%s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

require_root() {
  [[ $EUID -eq 0 ]] || die "run as root (sudo $0 ...)"
}

require_commands() {
  local cmd
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || die "$cmd is not installed"
  done
}

# A Tailscale (CGNAT 100.64.0.0/10) IPv4 address, nothing else.
is_tailscale_ip() {
  [[ $1 =~ ^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.([0-9]{1,3})\.([0-9]{1,3})$ ]] &&
    ((BASH_REMATCH[2] <= 255 && BASH_REMATCH[3] <= 255))
}

# This host's tailscale0 IPv4, checked against the interface itself so a
# stale `tailscale ip` answer cannot put the node on the wrong address.
tailscale_ipv4() {
  local ip
  ip="$(tailscale ip -4 2>/dev/null | head -n 1)" || true
  [[ -n $ip ]] || die "tailscale has no IPv4 address; is this host logged in to the tailnet?"
  is_tailscale_ip "$ip" || die "tailscale reported '$ip', which is not a 100.64.0.0/10 address"
  ip -4 -o addr show dev "$TS_IFACE" 2>/dev/null | grep -qF " $ip/" ||
    die "$ip is not on $TS_IFACE"
  printf '%s\n' "$ip"
}

# The version of the installed k3s binary, or nothing.
installed_k3s_version() {
  command -v k3s >/dev/null 2>&1 || return 0
  k3s --version 2>/dev/null | awk 'NR == 1 { print $3 }'
}

# Writes $2 to $1 (mode 0600) when it differs. Exit 0 if it changed.
write_if_changed() {
  local path="$1" content="$2" tmp
  if [[ -f $path ]] && [[ "$(cat "$path")" == "$content" ]]; then
    return 1
  fi
  install -d -m 0755 "$(dirname "$path")"
  tmp="$(mktemp "$path.XXXXXX")"
  printf '%s\n' "$content" >"$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$path"
  return 0
}

# Makes the k3s unit ($1: k3s or k3s-agent) restart whenever tailscaled does.
# Flannel's VXLAN device sits on tailscale0. When tailscaled restarts (an
# unattended upgrade of libc runs needrestart, which restarts it), tailscale0
# and flannel.1 are recreated, and flannel does not put back the route to the
# other site's pod subnet until k3s itself restarts. Pods on one site then
# cannot reach the other: realtime-translate on the desktop loses Redis and
# Postgres on the cloud. Restarting k3s leaves running pods alone.
# PartOf carries a stop and a restart, but not a start: after
# `systemctl stop tailscaled` and a later start, k3s would stay down. The
# second drop-in makes starting tailscaled start k3s too.
follow_tailscaled() {
  local unit="$1" changed=false
  write_if_changed "/etc/systemd/system/$unit.service.d/10-follow-tailscaled.conf" \
"[Unit]
After=tailscaled.service
Wants=tailscaled.service
PartOf=tailscaled.service" && changed=true
  write_if_changed "/etc/systemd/system/tailscaled.service.d/10-start-$unit.conf" \
"[Unit]
Wants=$unit.service" && changed=true
  if $changed; then
    systemctl daemon-reload
    log "$unit now stops, starts and restarts with tailscaled"
  fi
}

# Downloads the pinned install.sh and runs it with the given INSTALL_K3S_EXEC.
# The installer reads $K3S_CONFIG itself; no flags are passed on its command
# line, so none end up in the systemd unit or the process list.
run_k3s_installer() {
  local exec="$1" dir status=0
  dir="$(mktemp -d)"
  if ! curl -fsSL --retry 3 -o "$dir/install.sh" "$K3S_INSTALL_URL"; then
    rm -rf "$dir"
    die "could not download $K3S_INSTALL_URL"
  fi
  if ! echo "$K3S_INSTALL_SHA256  $dir/install.sh" | sha256sum -c --quiet -; then
    rm -rf "$dir"
    die "install.sh does not match the pinned digest"
  fi
  INSTALL_K3S_VERSION="$K3S_VERSION" INSTALL_K3S_EXEC="$exec" sh "$dir/install.sh" || status=$?
  rm -rf "$dir"
  ((status == 0)) || die "the k3s installer failed (exit $status)"
}

# Flannel takes its MTU from $TS_IFACE. Tailscale's is 1280 (measured on the
# path between the two nodes), so pods should get 1230. A larger pod MTU
# black-holes big packets across the sites, which shows up as WebSocket
# frames that stall rather than as errors.
check_flannel_mtu() {
  local env_file=/run/flannel/subnet.env iface_mtu flannel_mtu i
  iface_mtu="$(cat "/sys/class/net/$TS_IFACE/mtu")"
  for i in $(seq 1 60); do
    [[ -s $env_file ]] && break
    [[ $i -eq 60 ]] && die "$env_file did not appear within 120 s; is flannel running?"
    sleep 2
  done
  flannel_mtu="$(sed -n 's/^FLANNEL_MTU=//p' "$env_file")"
  [[ $flannel_mtu =~ ^[0-9]+$ ]] || die "no FLANNEL_MTU in $env_file"
  if ((flannel_mtu > iface_mtu - VXLAN_OVERHEAD)); then
    die "flannel MTU $flannel_mtu exceeds $TS_IFACE MTU $iface_mtu minus $VXLAN_OVERHEAD; see deploy/k3s/README.md (MTU)"
  fi
  log "flannel MTU $flannel_mtu over $TS_IFACE MTU $iface_mtu: OK"
}

# k3s-killall.sh (which k3s-uninstall.sh and k3s-agent-uninstall.sh also run)
# calls `tailscale set --advertise-routes=` unconditionally, wiping any
# subnet routes this host advertises. Warn up front if there are some, so they
# can be re-applied after a stop or an uninstall.
warn_advertised_routes() {
  local routes
  routes="$(tailscale debug prefs 2>/dev/null | python3 -I -c '
import json, sys
print(",".join(json.load(sys.stdin).get("AdvertiseRoutes") or []))' 2>/dev/null)" || return 0
  if [[ -n $routes ]]; then
    log "warning: this host advertises Tailscale routes $routes; k3s-killall.sh and the"
    log "  uninstall scripts clear them. Re-apply afterwards: tailscale set --advertise-routes=$routes"
  fi
}
