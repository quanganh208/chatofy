#!/usr/bin/env bash
# Splits a monolith database into the four per-service schemas, then verifies
# the result. Run once, with the application stopped, against a database the
# monolith chain has migrated to its head:
#
#   IDENTITY_SVC_PASSWORD=... WORKSPACE_SVC_PASSWORD=... \
#   BILLING_SVC_PASSWORD=... CONFERENCE_SVC_PASSWORD=... \
#     deploy/db-split/split-database.sh "$ADMIN_URL"
#
# ADMIN_URL logs in as a superuser. 01-03 run in ONE transaction: any error
# leaves the database exactly as it was. 04 runs after the commit and only
# reads. A second run stops at 02 (the database is already split).
#
# Afterwards each service marks its baseline as applied, as its own role:
#   prisma migrate resolve --applied 0_init_<svc> --config prisma/<svc>/prisma.config.ts
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <admin-database-url>" >&2
  exit 2
fi
url=$1
dir=$(cd "$(dirname "$0")" && pwd)

psql "$url" --no-psqlrc -v ON_ERROR_STOP=1 --single-transaction \
  -f "$dir/01-roles-and-schemas.sql" \
  -f "$dir/02-move-tables.sql" \
  -f "$dir/03-grants.sql"

psql "$url" --no-psqlrc -v ON_ERROR_STOP=1 -f "$dir/04-verify.sql"
