#!/usr/bin/env bash
# Splits a monolith database into the four per-service schemas, then verifies
# the result. Run once, with the application stopped, against a database the
# monolith chain has migrated to its head:
#
#   IDENTITY_SVC_PASSWORD=... WORKSPACE_SVC_PASSWORD=... \
#   BILLING_SVC_PASSWORD=... CONFERENCE_SVC_PASSWORD=... \
#     deploy/db-split/split-database.sh "$ADMIN_URL"
#
# ADMIN_URL logs in as a superuser. 01-04 run in ONE transaction, the checks
# in 04 included: any error or failed check leaves the database exactly as it
# was. A second run stops at 02 (the database is already split).
#
# The database must be at the head of the retired monolith chain, which is
# what the service baselines describe; 02 refuses otherwise. That chain left
# the repository once production ran split, so its last migration is pinned
# here; this script remains for a dev database still in `public`.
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
# The last migration of the retired monolith chain.
head=20261130120309_add_user_sessions_revoked_at

psql "$url" --no-psqlrc -v ON_ERROR_STOP=1 -v expected_head="$head" \
  --single-transaction \
  -f "$dir/01-roles-and-schemas.sql" \
  -f "$dir/02-move-tables.sql" \
  -f "$dir/03-grants.sql" \
  -f "$dir/04-verify.sql"
