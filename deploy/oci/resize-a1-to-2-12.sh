#!/usr/bin/env bash
# Shrinks the chatofy cloud node to 2 OCPU / 12 GB, the fallback when
# check-a1-cost.sh finds any A1 charge. The update REBOOTS the VM.
#
#   INSTANCE=ocid1.instance... deploy/oci/resize-a1-to-2-12.sh
set -euo pipefail
: "${INSTANCE:?INSTANCE is required}"

oci compute instance update --auth security_token --instance-id "$INSTANCE" \
  --shape-config '{"ocpus":2,"memoryInGBs":12}' --force \
  --wait-for-state RUNNING --max-wait-seconds 900 \
  --query 'data."shape-config".{ocpus:ocpus,memory_gb:"memory-in-gbs"}'
