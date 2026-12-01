#!/usr/bin/env bash
# Live database roles on staging, read through each service's OWN Prisma client.
#
#   deploy/k8s/drills/live-db-roles.sh
#
# For identity, workspace, billing and conference: kubectl exec into the
# running pod and run `SELECT current_user` through the generated client and
# adapter the service itself uses. It must print <svc>_svc, never postgres.
# The pod must also carry no shared DATABASE_URL, only its own
# <SVC>_DATABASE_URL. Then lists every database client by address: all must
# be cloud pods (10.42.0.0/24 on chatofy-cloud), never the desktop's pod CIDR
# or a Tailscale address. Read-only.
set -euo pipefail
# shellcheck source=deploy/k8s/drills/drill-common.sh
source "$(dirname "$0")/drill-common.sh"
[[ $# -eq 0 ]] || drill_die "usage: $0"
drill_require_cluster
trap drill_cleanup EXIT

# Run inside the pod by node, from the image's working directory. Prints the
# role and search_path as JSON; the URL never leaves the pod.
read -r -d '' ROLE_PROBE <<'JS' || true
const svc = require('fs').readFileSync(0, 'utf8').trim();
const { PrismaClient } = require(`./dist/services/${svc}/generated/prisma/client.js`);
const { servicePrismaAdapter } = require('./dist/libs/common/prisma/service-prisma-adapter.js');
const db = new PrismaClient({ adapter: servicePrismaAdapter(svc, 'split', undefined) });
db.$queryRawUnsafe("SELECT current_user::text AS role, current_setting('search_path') AS path")
  .then((rows) => { console.log(JSON.stringify(rows[0])); return db.$disconnect(); })
  .catch((err) => { console.error(String(err && err.message || err)); process.exit(1); });
JS

for svc in identity workspace billing conference; do
  if [[ $(k get "deploy/$svc" -o jsonpath='{.status.readyReplicas}') != 1 ]]; then
    drill_fail "$svc: no Ready pod to exec into"
    continue
  fi
  keys=$(k exec "deploy/$svc" -- sh -c 'env | cut -d= -f1 | grep DATABASE_URL | sort | tr "\n" " "')
  upper=$(tr '[:lower:]-' '[:upper:]_' <<<"$svc")
  drill_expect "$svc: database URL keys" "${upper}_DATABASE_URL " "$keys"
  out=$(printf '%s' "$svc" | k exec -i "deploy/$svc" -- node -e "$ROLE_PROBE" 2>&1) || true
  drill_expect "$svc: current_user through its Prisma client" "${svc}_svc" "$(jq -r '.role // empty' <<<"$out" 2>/dev/null || echo "$out")"
done

# Database clients by address. The desktop's pods are 10.42.1.0/24 and its
# Tailscale address is the onprem node's InternalIP.
desktop_ip=$(kubectl get nodes -l site=onprem -o jsonpath='{.items[0].status.addresses[?(@.type=="InternalIP")].address}')
desktop_cidr=$(kubectl get nodes -l site=onprem -o jsonpath='{.items[0].spec.podCIDR}')
cloud_cidr=$(kubectl get nodes -l site=cloud -o jsonpath='{.items[0].spec.podCIDR}')
# The services' pools close idle connections, so one snapshot can be empty:
# sample for SAMPLE_SECONDS while a few failed logins make identity read.
sample_seconds=${SAMPLE_SECONDS:-30}
clients_file="$DRILL_DIR/db-clients"
: >"$clients_file"
login_body="$DRILL_DIR/bad-login.json"
printf '{"email":"no-such-drill-user@example.com","password":"not-the-password"}' >"$login_body"
for ((i = 0; i < sample_seconds; i++)); do
  if ((i % 10 == 0)); then
    curl -s -o /dev/null --max-time 10 -H 'content-type: application/json' --data "@$login_body" "$STAGING_API/auth/login" || true
  fi
  k exec postgres-0 -- psql -U postgres -d chatofy -At -F ' ' -c \
    "SELECT host(client_addr), usename, coalesce(nullif(application_name, ''), '-') FROM pg_stat_activity WHERE client_addr IS NOT NULL" >>"$clients_file"
  sleep 1
done
clients=$(sort -u "$clients_file" | sed '/^$/d')
echo "database clients over ${sample_seconds}s (address role application):"
while IFS= read -r line; do [[ -n $line ]] && echo "  $line"; done <<<"$clients"
bad=$(python3 -c '
import ipaddress, sys
cloud = ipaddress.ip_network(sys.argv[1])
for line in sys.stdin.read().splitlines():
    if line.strip() and ipaddress.ip_address(line.split()[0]) not in cloud:
        print(line)
' "$cloud_cidr" <<<"$clients")
if [[ -z $clients ]]; then
  drill_note "no database client connected during the sample; rerun during a live translate session"
elif [[ -z $bad ]]; then
  drill_pass "every database client is a cloud pod ($cloud_cidr); none from $desktop_cidr or $desktop_ip"
else
  drill_fail "database clients outside the cloud pod CIDR $cloud_cidr: $bad"
fi
if [[ -z $(k get pods -l app.kubernetes.io/name=realtime-translate --field-selector=status.phase=Running -o name) ]]; then
  drill_note "realtime-translate has no running pod; run this again during a live translate session"
fi

drill_finish
