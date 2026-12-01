#!/usr/bin/env bash
# Scrubs personal data out of a restored production dump before it backs
# staging. Run it on the monolith-shaped restore, with no service started,
# before split-database.sh:
#
#   deploy/db-split/scrub-staging-pii.sh "$ADMIN_URL"
#
# ADMIN_URL logs in as a superuser and must be a postgresql:// URL that names
# its host, port and database. The whole scrub, its checks included, runs in
# ONE transaction: a failed check leaves the restore exactly as it was. A second
# run changes nothing and passes the same checks.
#
# The authoritative guard is in the SQL: it refuses any database that is not
# marked `COMMENT ON DATABASE <db> IS 'chatofy-staging-restore'`, which the
# restore procedure sets on the empty database before restoring into it, and
# production's never has. Afterwards this runs VACUUM (FULL, ANALYZE) on the
# scrubbed tables, outside the transaction, so dead row versions and the
# planner's statistics keep no original value.
#
# What this script checks before connecting is a convenience, not the guard. It
# drops every PG* variable except PGPASSWORD, so neither the environment nor a
# service file can redirect libpq, and it accepts only a plain URL that names
# one host, a decimal port and a database, with no query string. It refuses
# port 5433, where the deploy host publishes production, and host names that
# point at production's compose network (`postgres`, `postgres.<network>`,
# anything with `prod`).
set -euo pipefail

refuse() {
  echo "refusing to scrub: $1" >&2
  exit 2
}

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <admin-database-url>" >&2
  exit 2
fi
url=$1

while IFS= read -r name; do
  [[ $name == PGPASSWORD ]] || unset "$name"
done < <(compgen -e | grep '^PG' || true)

[[ $url =~ ^postgres(ql)?://([^@/?#]+@)?([A-Za-z0-9._-]+):([0-9]{1,5})/([A-Za-z0-9_-]+)$ ]] ||
  refuse "give postgresql://[user[:password]@]host:port/database, with no query string"
host=${BASH_REMATCH[3]}
# libpq reads the port as a number, so `05433` is 5433: compare it as one.
port=$((10#${BASH_REMATCH[4]}))
db=${BASH_REMATCH[5]}

host_lower=$(printf '%s' "$host" | tr '[:upper:]' '[:lower:]')
(( port != 5433 )) || refuse "port 5433 is the production database on the deploy host"
if [[ $host_lower == postgres || $host_lower == postgres.* || $host_lower == *prod* ]]; then
  refuse "host $host is the production database on the production compose network"
fi

dir=$(cd "$(dirname "$0")" && pwd)
psql "$url" --no-psqlrc -v ON_ERROR_STOP=1 -v scrub_database="$db" \
  --single-transaction -f "$dir/scrub-staging-pii.sql"
# Only reached when the scrub committed, so the marker check has passed.
scrubbed_tables='"User", "TeamInvite", "Team", "Conversation", "ConversationTurn",
  "MeetingMinutes", "MinutesActionItem", "TranslationContext", "GlossaryTerm",
  "Glossary", "GlossaryItem", "Conference", "ConferenceParticipant",
  "ConferenceTurn", "ConferenceMessage", "ConferenceMinutes",
  "ConferenceMinutesActionItem", "Subscription", "CreditGrant", "CreditEntry",
  "PaymentOrder", "WebhookEvent"'
psql "$url" --no-psqlrc -v ON_ERROR_STOP=1 -c "VACUUM (FULL, ANALYZE) $scrubbed_tables"
