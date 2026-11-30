#!/usr/bin/env bash
# Creates (or finds) the network the chatofy cloud node lives in:
#   compartment "chatofy" -> VCN 10.20.0.0/16 -> internet gateway + default
#   route -> public subnet 10.20.1.0/24 whose security list admits only SSH,
#   and only from SSH_FROM_CIDR (default: this host's current public IP /32).
#
# Idempotent: every resource is looked up by display name first. Prints the
# OCIDs as `KEY=value` lines for create-a1-instance.sh to read.
#
# After Tailscale is up the SSH rule is removed (close-public-ssh.sh); the node
# then has no public inbound port at all.
set -euo pipefail

AUTH=(--auth security_token)
TENANCY=${TENANCY:-$(grep -m1 '^tenancy' "$HOME/.oci/config" | cut -d= -f2)}
NAME=chatofy
SSH_FROM_CIDR=${SSH_FROM_CIDR:-"$(curl -fsS https://ifconfig.me)/32"}

log() { echo "$*" >&2; }

# The ACTIVE resource of this kind whose display name (or name) matches.
find_id() { # <oci args...> -> id or empty
  "$@" "${AUTH[@]}" --all --query "data[?\"lifecycle-state\"=='ACTIVE' || \"lifecycle-state\"=='AVAILABLE'] | [0].id" --raw-output 2>/dev/null | grep '^ocid1' || true
}

COMPARTMENT=$(oci iam compartment list -c "$TENANCY" "${AUTH[@]}" --all \
  --query "data[?name=='$NAME' && \"lifecycle-state\"=='ACTIVE'] | [0].id" --raw-output 2>/dev/null | grep '^ocid1' || true)
if [ -z "$COMPARTMENT" ]; then
  log "creating compartment $NAME"
  COMPARTMENT=$(oci iam compartment create -c "$TENANCY" --name "$NAME" \
    --description "chatofy k3s cloud node" "${AUTH[@]}" \
    --wait-for-state ACTIVE --query 'data.id' --raw-output)
fi

VCN=$(find_id oci network vcn list -c "$COMPARTMENT" --display-name "$NAME-vcn")
if [ -z "$VCN" ]; then
  log "creating VCN"
  VCN=$(oci network vcn create -c "$COMPARTMENT" --display-name "$NAME-vcn" \
    --cidr-blocks '["10.20.0.0/16"]' --dns-label chatofy "${AUTH[@]}" \
    --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

IGW=$(find_id oci network internet-gateway list -c "$COMPARTMENT" --vcn-id "$VCN" --display-name "$NAME-igw")
if [ -z "$IGW" ]; then
  log "creating internet gateway"
  IGW=$(oci network internet-gateway create -c "$COMPARTMENT" --vcn-id "$VCN" \
    --display-name "$NAME-igw" --is-enabled true "${AUTH[@]}" \
    --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

RT=$(find_id oci network route-table list -c "$COMPARTMENT" --vcn-id "$VCN" --display-name "$NAME-rt")
if [ -z "$RT" ]; then
  log "creating route table"
  RT=$(oci network route-table create -c "$COMPARTMENT" --vcn-id "$VCN" \
    --display-name "$NAME-rt" \
    --route-rules "[{\"destination\":\"0.0.0.0/0\",\"destinationType\":\"CIDR_BLOCK\",\"networkEntityId\":\"$IGW\"}]" \
    "${AUTH[@]}" --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

SL=$(find_id oci network security-list list -c "$COMPARTMENT" --vcn-id "$VCN" --display-name "$NAME-sl")
INGRESS="[{\"source\":\"$SSH_FROM_CIDR\",\"protocol\":\"6\",\"isStateless\":false,\"tcpOptions\":{\"destinationPortRange\":{\"min\":22,\"max\":22}}}]"
EGRESS='[{"destination":"0.0.0.0/0","protocol":"all","isStateless":false}]'
if [ -z "$SL" ]; then
  log "creating security list (SSH from $SSH_FROM_CIDR only)"
  SL=$(oci network security-list create -c "$COMPARTMENT" --vcn-id "$VCN" \
    --display-name "$NAME-sl" --ingress-security-rules "$INGRESS" \
    --egress-security-rules "$EGRESS" "${AUTH[@]}" \
    --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

SUBNET=$(find_id oci network subnet list -c "$COMPARTMENT" --vcn-id "$VCN" --display-name "$NAME-public")
if [ -z "$SUBNET" ]; then
  log "creating subnet"
  SUBNET=$(oci network subnet create -c "$COMPARTMENT" --vcn-id "$VCN" \
    --display-name "$NAME-public" --cidr-block 10.20.1.0/24 --dns-label pub \
    --route-table-id "$RT" --security-list-ids "[\"$SL\"]" "${AUTH[@]}" \
    --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

echo "COMPARTMENT=$COMPARTMENT"
echo "SUBNET=$SUBNET"
echo "SECURITY_LIST=$SL"
