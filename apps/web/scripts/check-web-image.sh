#!/usr/bin/env bash
# Checks a built web image baked the API origin it was built for, in both
# places the build reads NEXT_PUBLIC_API_BASE_URL:
#
#   apps/web/scripts/check-web-image.sh chatofy-web:check https://chatofy-api.example.dev
#
#   - the client bundle under .next/static, where Next inlines it;
#   - the CSP next.config.ts bakes into the server output, whose connect-src
#     must name the origin and its ws(s):// twin.
#
# Then it starts the image's own CMD and asks /login for that header, so the
# check covers what a browser would receive, not just the files.
#
# Needs only docker; the container is removed on exit.
set -euo pipefail

IMAGE=${1:?usage: check-web-image.sh <image> <api-origin>}
API=${2:?usage: check-web-image.sh <image> <api-origin>}
SOCKET=${API/#http/ws}
NEXT_DIR=/app/apps/web/.next
CSP_SOURCES="connect-src 'self' $API $SOCKET"

fail() { echo "FAIL (web image): $*" >&2; exit 1; }

# Arguments reach the inner shell as $1.., never spliced into its source, so
# the single-quoted scripts below are meant not to expand here (SC2016).
in_image() { docker run --rm --entrypoint sh "$IMAGE" -c "$1" sh "${@:2}"; }

[[ $(in_image 'id -u') != 0 ]] || fail "runs as root"

# shellcheck disable=SC2016
in_image 'grep -rqF -e "$1" "$2/static"' "$API" "$NEXT_DIR" ||
  fail "no client chunk under .next/static carries $API"
echo "ok: the client bundle carries $API"

# shellcheck disable=SC2016
in_image 'grep -rqF -e "$1" "$2"' "$CSP_SOURCES" "$NEXT_DIR" ||
  fail "the baked CSP does not read: $CSP_SOURCES"
echo "ok: the baked CSP reads: $CSP_SOURCES"

name="check-web-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# The server-only config is validated at startup as at build, so it needs a
# value; nothing is signed during this check.
docker run -d --name "$name" -e AUTH_SECRET=check-only-never-signs-anything "$IMAGE" >/dev/null

header=""
for _ in $(seq 1 30); do
  if header=$(docker exec "$name" wget -qS -O /dev/null http://127.0.0.1:3001/login 2>&1); then
    break
  fi
  header=""
  sleep 1
done
if [[ -z $header ]]; then
  docker logs "$name" >&2 || true
  fail "/login did not answer within 30s"
fi
grep -qiF "content-security-policy: " <<<"$header" || fail "/login sent no CSP"
grep -iF "content-security-policy: " <<<"$header" | grep -qF -- "$CSP_SOURCES" ||
  fail "/login's CSP does not read: $CSP_SOURCES"
echo "ok: /login answers with the baked CSP"
