#!/usr/bin/env bash
# Keeps automatic OS upgrades on a k3s node from taking the cluster's network
# down in the middle of the day. Run as root on each node; idempotent.
#
# Usage: sudo deploy/k3s/set-node-upgrade-policy.sh [--dry-run]
#
# What it sets, and why:
#   - Unattended upgrades run at 03:00 Asia/Ho_Chi_Minh (20:00 UTC), not the
#     Ubuntu default of 06:00 UTC, which is 13:00 here and in use.
#   - needrestart never restarts tailscaled, k3s, k3s-agent or containerd.
#     On 2026-12-01 a libc upgrade restarted tailscaled at 13:12, which
#     recreated flannel.1 and cut the pod network between the two sites. Those
#     services pick up new libraries at their next planned restart instead.
#   - Tailscale does not update itself (an update restarts tailscaled).
#   - Unattended upgrades never reboot the node; a pending kernel is applied
#     by a planned reboot.
# Security-only origins are Ubuntu's default and are left as they are.
#
# The cost: deferred restarts and Tailscale updates wait for a person. Once a
# month (within a week for a critical CVE), on each node: `needrestart -r l`,
# upgrade tailscale, restart tailscaled (k3s follows it), and reboot if
# /var/run/reboot-required exists.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=deploy/k3s/k3s-node-common.sh
. "$here/k3s-node-common.sh"

dry_run=false
[[ ${1:-} == --dry-run ]] && dry_run=true

# Perl, read by needrestart: the $ must stay literal.
# shellcheck disable=SC2016
needrestart_conf='# Written by deploy/k3s/set-node-upgrade-policy.sh: these restart only when planned.
$nrconf{override_rc}{qr(^tailscaled\.service$)} = 0;
$nrconf{override_rc}{qr(^k3s(-agent)?\.service$)} = 0;
$nrconf{override_rc}{qr(^containerd\.service$)} = 0;'

timer_conf='[Timer]
OnCalendar=
OnCalendar=*-*-* 20:00 UTC
RandomizedDelaySec=15m'

reboot_conf='Unattended-Upgrade::Automatic-Reboot "false";'

if $dry_run; then
  printf '%s\n\n' "/etc/needrestart/conf.d/50-chatofy-k3s.conf:" "$needrestart_conf"
  printf '%s\n\n' "/etc/systemd/system/apt-daily-upgrade.timer.d/10-chatofy-night.conf:" "$timer_conf"
  printf '%s\n\n' "/etc/apt/apt.conf.d/52chatofy-no-reboot:" "$reboot_conf"
  echo "tailscale set --auto-update=false"
  exit 0
fi

require_root
require_commands systemctl tailscale

write_if_changed /etc/needrestart/conf.d/50-chatofy-k3s.conf "$needrestart_conf" &&
  log "needrestart: tailscaled, k3s and containerd are never restarted automatically"
if write_if_changed /etc/systemd/system/apt-daily-upgrade.timer.d/10-chatofy-night.conf "$timer_conf"; then
  systemctl daemon-reload
  systemctl restart apt-daily-upgrade.timer
  log "unattended upgrades now run at 20:00 UTC (03:00 ICT)"
fi
write_if_changed /etc/apt/apt.conf.d/52chatofy-no-reboot "$reboot_conf" &&
  log "unattended upgrades never reboot the node"
tailscale set --auto-update=false
log "tailscale auto-update off"

# write_if_changed makes files 0600; apt, systemd and needrestart read these
# as other users too, and none of them holds a secret.
chmod 0644 /etc/needrestart/conf.d/50-chatofy-k3s.conf \
  /etc/systemd/system/apt-daily-upgrade.timer.d/10-chatofy-night.conf \
  /etc/apt/apt.conf.d/52chatofy-no-reboot

log "next upgrade run: $(systemctl show apt-daily-upgrade.timer -p NextElapseUSecRealtime --value)"
