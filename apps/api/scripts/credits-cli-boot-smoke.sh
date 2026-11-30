#!/usr/bin/env bash
# Boots the owner credits CLI from its compiled entrypoint and proves its root
# still wires up, then that it refuses to run in a split billing deployment:
#
#   DATABASE_URL=postgresql://...@localhost:5432/chatofy REDIS_URL=redis://localhost:6379 \
#     apps/api/scripts/credits-cli-boot-smoke.sh
#
# Needs `pnpm --filter api build` first, and a LOCAL database the monolith
# chain has migrated: the CLI's production guard refuses any other without
# --prod, and this script never passes it.
#
# What it checks:
#   - `credits-cost-report.js`, which only reads, boots the CLI's module (the
#     monolith database mode, both Prisma clients, the ledger) and exits 0;
#   - with BILLING_DATABASE_URL set, the same command exits non-zero and says
#     why, before connecting anywhere;
#   - with DATABASE_URL blank, it refuses too: the env schema lets a split
#     service go without one, but the CLI works only on the monolith's database.
#
# Each run gets a clean environment (`env -i`), so nothing the caller exports
# leaks in. The CLI still loads the repo's root .env itself, so a local run
# whose .env sets BILLING_DATABASE_URL fails the first check, as it should.
# The signing secret is generated per run and never printed.
set -euo pipefail

: "${DATABASE_URL:?a local database the monolith chain has migrated}"
: "${REDIS_URL:?the Redis the env schema requires}"

cd "$(dirname "$0")/.."
CLI=dist/services/billing/cli/credits-cost-report.js
[[ -f $CLI ]] || { echo "missing $CLI: build the api first" >&2; exit 2; }

SECRET=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')

# Runs the read-only command; extra KEY=value arguments are added to its env.
cost_report() {
  env -i PATH="$PATH" HOME="$HOME" \
    DATABASE_URL="$DATABASE_URL" REDIS_URL="$REDIS_URL" AUTH_JWT_SECRET="$SECRET" \
    "$@" node "$CLI"
}

if ! out=$(cost_report 2>&1); then
  echo "credits:cost-report failed against the monolith database:" >&2
  echo "$out" >&2
  exit 1
fi
echo "credits:cost-report booted and exited 0:"
echo "$out"

# An address nothing listens on: the refusal must come before any connection.
split_url='postgresql://billing_svc:unused@127.0.0.1:9/chatofy?schema=billing'
# The monolith URL is dead too, so a refusal that came after connecting would
# surface as a connection error instead of the message checked below.
dead_url='postgresql://postgres:unused@127.0.0.1:9/chatofy'
if out=$(cost_report BILLING_DATABASE_URL="$split_url" DATABASE_URL="$dead_url" 2>&1); then
  echo "credits:cost-report ran with BILLING_DATABASE_URL set:" >&2
  echo "$out" >&2
  exit 1
fi
if ! grep -q 'BILLING_DATABASE_URL is set' <<<"$out"; then
  echo "credits:cost-report failed with BILLING_DATABASE_URL set, but not with the split refusal:" >&2
  echo "$out" >&2
  exit 1
fi
echo "credits:cost-report refused a split billing deployment:"
echo "$out"

# Blank rather than absent, so the root .env the CLI loads cannot fill it in.
if out=$(cost_report DATABASE_URL= 2>&1); then
  echo "credits:cost-report ran with no DATABASE_URL:" >&2
  echo "$out" >&2
  exit 1
fi
if ! grep -q 'DATABASE_URL is not set' <<<"$out"; then
  echo "credits:cost-report failed with no DATABASE_URL, but not naming it:" >&2
  echo "$out" >&2
  exit 1
fi
echo "credits:cost-report refused to run without DATABASE_URL:"
echo "$out"
