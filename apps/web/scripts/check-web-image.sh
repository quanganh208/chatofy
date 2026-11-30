#!/usr/bin/env bash
# Checks a built web image baked the origins it was built for:
#
#   apps/web/scripts/check-web-image.sh chatofy-web:check \
#     https://chatofy-api.example.dev https://chatofy-cdn.example.dev
#
#   - the API origin (NEXT_PUBLIC_API_BASE_URL) in the client bundle under
#     .next/static, where Next inlines it;
#   - the CSP next.config.ts bakes into the server output: connect-src must
#     name the API origin and its ws(s):// twin, and img-src the R2 public
#     origin (R2_PUBLIC_BASE_URL). Without that one every avatar is blocked
#     while the page still renders, so the R2 origin is required here.
#
# Then it starts the image's own CMD and asks /login for that header, so the
# check covers what a browser would receive, not just the files.
#
# Needs only docker; the container is removed on exit.
set -euo pipefail

USAGE="usage: check-web-image.sh <image> <api-origin> <r2-public-origin>"
IMAGE=${1:?$USAGE}
API=${2:?$USAGE}
R2=${3:?$USAGE}
SOCKET=${API/#http/ws}
NEXT_DIR=/app/apps/web/.next
CSP_SOURCES="connect-src 'self' $API $SOCKET"

fail() { echo "FAIL (web image): $*" >&2; exit 1; }

# Arguments reach the inner shell as $1.., never spliced into its source, so
# the single-quoted scripts below are meant not to expand here (SC2016).
in_image() { docker run --rm --entrypoint sh "$IMAGE" -c "$1" sh "${@:2}"; }

# Passes when img-src's own source list (not another directive's) names $R2
# as a whole word. Reads the CSP text on stdin.
img_src_names_r2() {
  local directive
  directive=$(grep -o "img-src [^;\"]*" | head -1) || return 1
  [[ " $directive " == *" $R2 "* ]]
}

[[ $(in_image 'id -u') != 0 ]] || fail "runs as root"

# shellcheck disable=SC2016
in_image 'grep -rqF -e "$1" "$2/static"' "$API" "$NEXT_DIR" ||
  fail "no client chunk under .next/static carries $API"
echo "ok: the client bundle carries $API"

# shellcheck disable=SC2016
in_image 'grep -rqF -e "$1" "$2"' "$CSP_SOURCES" "$NEXT_DIR" ||
  fail "the baked CSP does not read: $CSP_SOURCES"
echo "ok: the baked CSP reads: $CSP_SOURCES"

# shellcheck disable=SC2016
baked=$(in_image 'grep -rho -e "img-src [^;\"]*" "$1"' "$NEXT_DIR") ||
  fail "the baked CSP has no img-src"
img_src_names_r2 <<<"$baked" || fail "the baked img-src does not name $R2: $(head -1 <<<"$baked")"
echo "ok: the baked img-src names $R2"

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
csp=$(grep -iF "content-security-policy: " <<<"$header") || fail "/login sent no CSP"
grep -qF -- "$CSP_SOURCES" <<<"$csp" || fail "/login's CSP does not read: $CSP_SOURCES"
img_src_names_r2 <<<"$csp" || fail "/login's img-src does not name $R2"
echo "ok: /login answers with the baked CSP, img-src naming $R2"
