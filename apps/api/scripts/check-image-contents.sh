#!/usr/bin/env bash
# Checks a built split-service API image holds that service and nothing else,
# and that its entrypoint loads inside it:
#
#   docker build -f apps/api/Dockerfile --build-arg SERVICE=identity -t chatofy-identity:local .
#   apps/api/scripts/check-image-contents.sh chatofy-identity:local identity
#
# Run it on every architecture the image is built for: the native pieces
# (argon2) are compiled per arch, and only a run on that arch proves them.
#
# What it checks:
#   - `ls dist/services` prints only <svc>, and SERVICE_MAIN points at its main;
#   - no generated Prisma client other than <svc>'s own, and no default
#     `.prisma` client in node_modules;
#   - the billing image carries the owner credits CLI, and its entrypoints load;
#   - a schema-owning service's client loads with `require`;
#   - the image's own CMD, started with no split configuration, exits non-zero
#     with requireSplitEnv's refusal. main.js imports its whole module graph
#     before that check runs, so reaching the refusal proves every file the
#     service loads resolves inside the image;
#   - identity: argon2 hashes and verifies a password.
#
# Needs only docker. Nothing is published, and every container is removed.
set -euo pipefail

IMAGE=${1:?usage: check-image-contents.sh <image> <service>}
SERVICE=${2:?usage: check-image-contents.sh <image> <service>}

case $SERVICE in
  identity | workspace | billing | conference) OWNS_SCHEMA=1 ;;
  realtime-translate) OWNS_SCHEMA=0 ;;
  *) echo "unknown service: $SERVICE" >&2; exit 2 ;;
esac

fail() { echo "FAIL ($SERVICE): $*" >&2; exit 1; }

# Runs a shell command inside the image, bypassing its CMD.
in_image() { docker run --rm --entrypoint sh "$IMAGE" -c "$1"; }

services=$(in_image 'ls dist/services')
[[ $services == "$SERVICE" ]] || fail "dist/services holds: $(echo "$services" | tr '\n' ' ')"
echo "ok: dist/services holds only $SERVICE"

main=$(in_image 'printf %s "$SERVICE_MAIN"')
[[ $main == "dist/services/$SERVICE/main.js" ]] || fail "SERVICE_MAIN is '$main'"
in_image "test -f '$main'" || fail "$main is missing"
echo "ok: SERVICE_MAIN is $main"

clients=$(in_image 'find dist -type d -path "*/generated/prisma"')
expected=""
[[ $OWNS_SCHEMA == 1 ]] && expected="dist/services/$SERVICE/generated/prisma"
[[ $clients == "$expected" ]] || fail "generated clients: $(echo "$clients" | tr '\n' ' ')"
default_client=$(in_image 'find node_modules -type d -name .prisma')
[[ -z $default_client ]] || fail "default Prisma client present: $default_client"
echo "ok: generated Prisma clients: ${expected:-none}"

# The owner's credits CLI ships in the billing image (run with kubectl exec).
# Each entrypoint must be there, and with no configuration one must refuse by
# naming its database variable rather than crash on a missing module.
if [[ $SERVICE == billing ]]; then
  for cli in credits-grant credits-void credits-resolve-payment credits-cost-report; do
    in_image "test -f dist/services/billing/cli/$cli.js" || fail "the credits CLI $cli.js is missing"
  done
  refusal=$(docker run --rm --entrypoint node "$IMAGE" dist/services/billing/cli/credits-cost-report.js 2>&1) &&
    fail "the credits CLI ran with no configuration"
  grep -q BILLING_DATABASE_URL <<<"$refusal" || fail "the credits CLI did not refuse on BILLING_DATABASE_URL: ${refusal:0:300}"
  echo "ok: credits CLI present and refuses without BILLING_DATABASE_URL"
fi

if [[ $OWNS_SCHEMA == 1 ]]; then
  docker run --rm --entrypoint node "$IMAGE" \
    -e "require('./dist/services/$SERVICE/generated/prisma/client')" ||
    fail "its Prisma client does not load"
  echo "ok: its Prisma client loads"
fi

# The image's own CMD with no split configuration. A missing module would exit
# non-zero too, so the refusal message is what is checked, not just the code.
# Bounded, and named so a run that hangs instead (an entrypoint that got past
# the check and is waiting on a database) is removed rather than left behind.
boot_name="check-image-contents-$$"
trap 'docker rm -f "$boot_name" >/dev/null 2>&1 || true' EXIT
set +e
boot=$(timeout 120 docker run --rm --name "$boot_name" "$IMAGE" 2>&1)
code=$?
set -e
((code != 0)) || fail "the entrypoint started with no split configuration"
grep -q "$SERVICE cannot start split" <<<"$boot" || {
  echo "$boot" | tail -20 >&2
  fail "the entrypoint did not reach requireSplitEnv (exit $code)"
}
echo "ok: the entrypoint loads and refuses to start without its split configuration"

if [[ $SERVICE == identity ]]; then
  docker run --rm --entrypoint node "$IMAGE" -e "
    const argon2 = require('argon2');
    argon2.hash('image-check')
      .then((h) => argon2.verify(h, 'image-check'))
      .then((ok) => process.exit(ok ? 0 : 1), () => process.exit(1));
  " || fail "argon2 does not hash and verify"
  echo "ok: argon2 hashes and verifies on $(docker run --rm --entrypoint uname "$IMAGE" -m)"
fi

echo "PASS: $IMAGE is a complete $SERVICE image"
