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
# It refuses, BEFORE connecting, any URL that could reach the production
# database: port 5433 (where the deploy host publishes it), the production
# container's name, or the bare `postgres` host the production compose network
# resolves. A URL that leaves its host or port to libpq's environment
# defaults, or overrides them in its query string, is refused too, since then
# the URL alone does not say where it connects.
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

case $url in
  postgres://* | postgresql://*) ;;
  *) refuse "give a postgresql:// URL, so its target can be checked before connecting" ;;
esac
rest=${url#*://}
authority=${rest%%/*}
hostport=${authority##*@}
after=${rest#"$authority"}
path=${after%%\?*}
query=
[[ $after == *\?* ]] && query=${after#*\?}
query_lower=$(printf '%s' "$query" | tr '[:upper:]' '[:lower:]')

[[ $hostport != *,* ]] || refuse "the URL lists more than one host"
if [[ "&$query_lower" =~ \&(host|hostaddr|port|service|dbname)= ]]; then
  refuse "the URL overrides ${BASH_REMATCH[1]} in its query string"
fi
if [[ $hostport =~ ^(\[[^]]+\]|[^:]+):([0-9]+)$ ]]; then
  host=${BASH_REMATCH[1]}
  port=${BASH_REMATCH[2]}
else
  refuse "the URL must name its host and port (host:port)"
fi
db=${path#/}
[[ -n $db ]] || refuse "the URL must name its database"

host_lower=$(printf '%s' "$host" | tr '[:upper:]' '[:lower:]')
[[ $port != 5433 ]] || refuse "port 5433 is the production database on the deploy host"
case $host_lower in
  chatofy_prod_postgres | postgres)
    refuse "host $host is the production database on the production compose network" ;;
esac

dir=$(cd "$(dirname "$0")" && pwd)
psql "$url" --no-psqlrc -v ON_ERROR_STOP=1 -v scrub_database="$db" \
  --single-transaction -f "$dir/scrub-staging-pii.sql"
