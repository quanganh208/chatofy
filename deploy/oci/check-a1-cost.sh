#!/usr/bin/env bash
# Fails when any Ampere A1 SKU has billed more than $0 since a date.
#
#   deploy/oci/check-a1-cost.sh --since 2026-11-30T11:30:00Z
#
# Asks the usage API for DAILY COST grouped by skuName from the day of
# --since (the API takes whole days) to tomorrow, prints every SKU with a
# non-zero amount, and exits 1 if one of them is an A1 SKU, 2 if no A1 row is
# reported at all (no evidence either way). Exit 0 means the
# free allowance covered the node. The usage API can lag by up to about a
# day, which is why this runs at +24 h and again at +48 h.
set -euo pipefail

since=""
while [ $# -gt 0 ]; do
  case $1 in
    --since) since=$2; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 64 ;;
  esac
done
: "${since:?--since is required}"

TENANCY=$(grep -m1 '^tenancy' "$HOME/.oci/config" | cut -d= -f2)
start="$(date -u -d "$since" +%Y-%m-%d)T00:00:00Z"
end="$(date -u -d tomorrow +%Y-%m-%d)T00:00:00Z"

oci usage-api usage-summary request-summarized-usages --auth security_token \
  --tenant-id "$TENANCY" --time-usage-started "$start" --time-usage-ended "$end" \
  --granularity DAILY --query-type COST --group-by '["skuName"]' \
  --output json | python3 -c '
import json, sys
items = json.load(sys.stdin)["data"]["items"]
billed = {}
for item in items:
    amount = float(item.get("computed-amount") or 0)
    if amount > 0:
        sku = item.get("sku-name") or "(unnamed)"
        billed[sku] = billed.get(sku, 0) + amount
print(f"{len(items)} usage rows; SKUs with cost > 0: {len(billed)}")
for sku, amount in sorted(billed.items()):
    print(f"  {amount:.4f}  {sku}")
a1 = [sku for sku in billed if "A1" in sku]
if a1:
    print("A1 COST FOUND: " + ", ".join(a1))
    sys.exit(1)
# Zero is only evidence if A1 was metered at all: list the A1 rows seen.
seen = sorted({item.get("sku-name") or "" for item in items if "A1" in (item.get("sku-name") or "")})
if not seen:
    print("NO A1 ROWS: usage for the A1 instance is not reported yet; this is not a $0 result")
    sys.exit(2)
print("A1 metered at $0: " + ", ".join(seen))
'
