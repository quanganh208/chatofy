#!/usr/bin/env bash
# Removes the public SSH rule from the chatofy security list, leaving the node
# with no public inbound port. Run only after `ssh ubuntu@chatofy-cloud` works
# over Tailscale SSH: the script checks that first and refuses otherwise, since
# losing both paths means a console-only recovery.
#
# Tailscale needs no inbound rule: the security list is stateful, so replies to
# the node's own outbound UDP pass, and the path stays direct (checked after).
set -euo pipefail

AUTH=(--auth security_token)
TENANCY=${TENANCY:-$(grep -m1 '^tenancy' "$HOME/.oci/config" | cut -d= -f2)}
NAME=chatofy
TS_HOST=${TS_HOST:-chatofy-cloud}

timeout 30 ssh -o BatchMode=yes -o ConnectTimeout=10 "ubuntu@$TS_HOST" true \
  || { echo "Tailscale SSH to $TS_HOST does not work; keeping the public rule" >&2; exit 1; }

COMPARTMENT=$(oci iam compartment list -c "$TENANCY" "${AUTH[@]}" --all \
  --query "data[?name=='$NAME' && \"lifecycle-state\"=='ACTIVE'] | [0].id" --raw-output)
VCN=$(oci network vcn list -c "$COMPARTMENT" --display-name "$NAME-vcn" "${AUTH[@]}" \
  --query 'data[0].id' --raw-output)
SL=$(oci network security-list list -c "$COMPARTMENT" --vcn-id "$VCN" \
  --display-name "$NAME-sl" "${AUTH[@]}" --query 'data[0].id' --raw-output)

oci network security-list update --security-list-id "$SL" \
  --ingress-security-rules '[]' --force "${AUTH[@]}" \
  --wait-for-state AVAILABLE --query 'data."ingress-security-rules" | length(@)' --raw-output \
  | sed 's/^/ingress rules now: /'

timeout 30 ssh -o BatchMode=yes -o ConnectTimeout=10 "ubuntu@$TS_HOST" 'echo tailscale ssh still ok'
tailscale ping -c 3 "$TS_HOST" | tail -1
