#!/usr/bin/env bash
# Measures the Tailscale path from this host to a peer:
#   - path type: direct (ip:port) or relayed (DERP region)
#   - RTT p50 / p95 over 200 pings
#   - the largest payload a don't-fragment ping carries (MTU = payload + 28)
#
#   deploy/network/measure-tailscale-path.sh chatofy-cloud
#
# Run it at different days and times; a path can be direct at noon and DERP at
# night. Output is plain text, meant to be appended to a log.
set -euo pipefail
peer=${1:?usage: measure-tailscale-path.sh <tailscale peer>}

# The log is committed to a public repository: mask public IPv4 addresses (and
# their ports) and this host's name. Tailnet (100.64.0.0/10) and private
# addresses stay, since they are what the measurement is about.
exec > >(MASK_HOST=$(hostname) perl -pe '
  s/\b(?!100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)(?!10\.)(?!127\.)(?!192\.168\.)(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/<public-ip>/g;
  s/\Q$ENV{MASK_HOST}\E/<desktop>/g') 2>&1

echo "== $(date -u +%FT%TZ) $(hostname) -> $peer"

echo "-- netcheck"
tailscale netcheck 2>&1 | grep -E 'UDP|IPv4|Nearest DERP|MappingVariesByDestIP|PortMapping' || true

echo "-- path (tailscale ping)"
tailscale ping --c 10 --until-direct=false "$peer" 2>&1 | tail -3 || true

peer_ip=$(tailscale ip -4 "$peer")

echo "-- RTT over 200 pings (ICMP over the tailnet)"
ping -n -c 200 -i 0.2 "$peer_ip" 2>/dev/null | python3 -c '
import re, sys
rtts = sorted(float(m.group(1)) for m in map(re.compile(r"time=([\d.]+)").search, sys.stdin) if m)
if not rtts:
    print("no replies"); sys.exit(0)
pct = lambda p: rtts[min(len(rtts) - 1, int(p * len(rtts)))]
print(f"replies {len(rtts)}/200  p50 {pct(0.50):.1f} ms  p95 {pct(0.95):.1f} ms  max {rtts[-1]:.1f} ms")
'

echo "-- largest don't-fragment payload"
lo=500 hi=1472 best=0
while [ $lo -le $hi ]; do
  mid=$(( (lo + hi) / 2 ))
  if ping -n -c 2 -W 2 -M do -s "$mid" "$peer_ip" >/dev/null 2>&1; then
    best=$mid; lo=$((mid + 1))
  else
    hi=$((mid - 1))
  fi
done
echo "payload $best bytes -> path MTU $((best + 28))"
