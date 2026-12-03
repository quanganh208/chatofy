#!/usr/bin/env bash
# Smoke-tests one service after a rollout, through the route its users take:
#
#   deploy/k8s/smoke-service.sh <svc> <base-url>
#
# <base-url> is an origin (https://host[:port], no path). For the API services
# it is the public API host, for web the web host. The speech sidecars have no
# public route; pass a URL that reaches them directly (a port-forward).
#
# Each service gets the checks deploy/helm/chatofy-routing routes to it, and
# the answers apps/api/scripts/boot-split-services-smoke.sh expects of it:
#   identity            GET /health 200, GET /me/preferences 401 (no token)
#   workspace           GET /conversations 401
#   billing             GET /billing/me 401
#   conference          GET /conference 401
#   realtime-translate  POST /translate 401
#   web                 GET /login 200, served as HTML
#   local-stt/local-tts GET /healthz 200
# A 401 proves more than "something answered": an unrouted path is Traefik's
# 404 and a dead upstream is a 5xx, so only the service's own auth guard gives
# 401. Only identity's /health is public; the others' /health is their
# readiness probe, which the rollout already waited on.
#
# Each check retries until it gets its answer or SMOKE_TIMEOUT_S (default 120)
# runs out, since the edge can lag a fresh pod by a few seconds. Every request
# is bounded by --max-time.
set -euo pipefail

usage() { echo "usage: $0 <identity|workspace|billing|conference|realtime-translate|web|local-stt|local-tts> <base-url>" >&2; exit 2; }
[[ $# -eq 2 ]] || usage
svc=$1
base=${2%/}
[[ $base =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || { echo "base URL must look like https://host[:port], got '$2'" >&2; exit 2; }
command -v curl >/dev/null || { echo "curl is not installed" >&2; exit 2; }

timeout_s=${SMOKE_TIMEOUT_S:-120}
[[ $timeout_s =~ ^[1-9][0-9]*$ ]] || { echo "SMOKE_TIMEOUT_S must be a positive integer" >&2; exit 2; }
deadline=$((SECONDS + timeout_s))
body=$(mktemp)
trap 'rm -f "$body"' EXIT

# check <method> <path> <want-status> [<content-type-prefix>]
check() {
  local method=$1 path=$2 want=$3 type=${4:-} got='' ctype=''
  local -a args=(-s -o "$body" --max-time 15 -X "$method" -w '%{http_code} %{content_type}')
  if [[ $method == POST ]]; then args+=(-H 'content-type: application/json' --data '{}'); fi
  while :; do
    read -r got ctype < <(curl "${args[@]}" "$base$path" || true) || true
    if [[ $got == "$want" && ( -z $type || $ctype == "$type"* ) ]]; then
      echo "ok: $svc $method $path $got${type:+ $ctype}"
      return 0
    fi
    if ((SECONDS >= deadline)); then
      echo "FAIL: $svc $method $base$path answered '${got:-no response}' (${ctype:-no content type}), expected $want${type:+ $type}" >&2
      head -c 500 "$body" >&2 || true
      echo >&2
      exit 1
    fi
    sleep 3
  done
}

case $svc in
  identity)
    check GET /health 200
    check GET /me/preferences 401
    ;;
  workspace) check GET /conversations 401 ;;
  billing) check GET /billing/me 401 ;;
  conference) check GET /conference 401 ;;
  realtime-translate) check POST /translate 401 ;;
  web) check GET /login 200 text/html ;;
  local-stt | local-tts) check GET /healthz 200 ;;
  *) usage ;;
esac
echo "smoke passed: $svc at $base"
