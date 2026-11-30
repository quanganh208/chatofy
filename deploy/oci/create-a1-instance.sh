#!/usr/bin/env bash
# Creates the chatofy cloud node: VM.Standard.A1.Flex, Ubuntu 24.04 aarch64.
#
#   COMPARTMENT=... SUBNET=... deploy/oci/create-a1-instance.sh
#
# Env:
#   COMPARTMENT, SUBNET   required (create-network.sh prints both)
#   IMAGE                 optional; newest Canonical Ubuntu 24.04 aarch64 otherwise
#   OCPUS / MEMORY_GB     default 4 / 24 (the fallback is 2 / 12)
#   SSH_PUBLIC_KEY_FILE   default ~/.ssh/id_ed25519.pub
#   RETRY_FOR_SECONDS     default 86400; RETRY_EVERY_SECONDS default 600
#
# Idempotent: a non-terminated instance named chatofy-cloud is reused, not
# duplicated. "Out of host capacity" is retried across every AD of the region
# until RETRY_FOR_SECONDS runs out; any other error stops at once. Prints the
# instance OCID on stdout, progress on stderr.
set -euo pipefail

AUTH=(--auth security_token)
NAME=chatofy-cloud
: "${COMPARTMENT:?COMPARTMENT is required}" "${SUBNET:?SUBNET is required}"
OCPUS=${OCPUS:-4}
MEMORY_GB=${MEMORY_GB:-24}
SSH_PUBLIC_KEY_FILE=${SSH_PUBLIC_KEY_FILE:-$HOME/.ssh/id_ed25519.pub}
RETRY_FOR_SECONDS=${RETRY_FOR_SECONDS:-86400}
RETRY_EVERY_SECONDS=${RETRY_EVERY_SECONDS:-600}

log() { echo "$(date -u +%FT%TZ) $*" >&2; }

existing=$(oci compute instance list -c "$COMPARTMENT" --display-name "$NAME" "${AUTH[@]}" --all \
  --query "data[?\"lifecycle-state\"!='TERMINATED' && \"lifecycle-state\"!='TERMINATING'] | [0].id" \
  --raw-output 2>/dev/null | grep '^ocid1' || true)
if [ -n "$existing" ]; then
  log "reusing $NAME"
  echo "$existing"
  exit 0
fi

if [ -z "${IMAGE:-}" ]; then
  IMAGE=$(oci compute image list -c "$COMPARTMENT" "${AUTH[@]}" --all \
    --operating-system "Canonical Ubuntu" --operating-system-version "24.04" \
    --shape VM.Standard.A1.Flex --sort-by TIMECREATED --sort-order DESC \
    --query 'data[0].id' --raw-output)
fi

TENANCY=$(grep -m1 '^tenancy' "$HOME/.oci/config" | cut -d= -f2)
mapfile -t ADS < <(oci iam availability-domain list -c "$TENANCY" "${AUTH[@]}" \
  --query 'data[].name' --output json | python3 -c 'import json,sys;print("\n".join(json.load(sys.stdin)))')

deadline=$(( $(date +%s) + RETRY_FOR_SECONDS ))
attempt=0
while :; do
  for ad in "${ADS[@]}"; do
    attempt=$((attempt + 1))
    log "attempt $attempt: ${OCPUS} OCPU / ${MEMORY_GB} GB in ${ad##*:}"
    set +e
    out=$(oci compute instance launch "${AUTH[@]}" \
      --compartment-id "$COMPARTMENT" --availability-domain "$ad" \
      --display-name "$NAME" --shape VM.Standard.A1.Flex \
      --shape-config "{\"ocpus\":$OCPUS,\"memoryInGBs\":$MEMORY_GB}" \
      --image-id "$IMAGE" --boot-volume-size-in-gbs 50 \
      --subnet-id "$SUBNET" --assign-public-ip true \
      --ssh-authorized-keys-file "$SSH_PUBLIC_KEY_FILE" \
      --wait-for-state RUNNING --max-wait-seconds 900 \
      --query 'data.id' --raw-output 2>&1)
    rc=$?
    set -e
    id=$(printf '%s\n' "$out" | grep -m1 '^ocid1\.instance' || true)
    if [ $rc -eq 0 ] && [ -n "$id" ]; then
      log "RUNNING"
      echo "$id"
      exit 0
    fi
    if ! printf '%s' "$out" | grep -qi 'out of host capacity'; then
      log "launch failed, not a capacity error:"
      printf '%s\n' "$out" | grep -v '^ocid1' | head -20 >&2
      exit 1
    fi
    log "out of host capacity"
  done
  if [ "$(date +%s)" -ge "$deadline" ]; then
    log "gave up after ${RETRY_FOR_SECONDS}s of capacity errors"
    exit 2
  fi
  sleep "$RETRY_EVERY_SECONDS"
done
