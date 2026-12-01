#!/usr/bin/env bash
# Renders the chatofy-infra chart (with the routing chart it meets at
# cloudflared) and asserts what must hold before it is applied to a cluster:
#
#   - no Secret is rendered, and every credential is a secretKeyRef; the chart
#     never writes Traefik's HelmChartConfig (the routing chart owns it);
#   - every pod is pinned to the cloud node, tolerates nothing, runs non-root,
#     has requests, limits and (long-running ones) probes, and a pinned image;
#   - cloudflared carries the label the routing chart admits to Traefik and
#     runs where Traefik's trustedIPs point;
#   - Postgres 16 with 1 GiB and 20 GiB local-path; Redis with an append-only
#     file and the same maxmemory as the retired compose stack, 512 MiB,
#     password from a Secret and not on its command line;
#   - Postgres admits only chatofy.db-client pods, Redis only
#     chatofy.redis-client ones, and no on-prem service is a db client;
#   - the backup runs every six hours in Asia/Ho_Chi_Minh and keeps 56, pipes
#     pg_dump -Fc into age, checks the age binary's digest, uploads privately
#     to chatofy-db-backups and stays under 256 MiB per container;
#   - no part of a mail sink renders;
#   - the chart itself refuses the misconfigurations below.
#
# Usage: deploy/helm/check-infra-manifests.sh [output-dir]
# With an output dir, the rendered manifests are kept there (for kubeconform);
# otherwise a temp dir is used and removed. Needs helm and python3 + PyYAML.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
infra_chart="$here/chatofy-infra"
routing_chart="$here/chatofy-routing"
render_values="$infra_chart/ci/render-values.yaml"
namespace=chatofy

if [[ $# -ge 1 ]]; then
  out="$1"
  mkdir -p "$out"
else
  out="$(mktemp -d)"
  trap 'rm -rf "$out"' EXIT
fi

helm template chatofy-infra "$infra_chart" --namespace "$namespace" \
  -f "$render_values" >"$out/chatofy-infra.yaml"
helm template chatofy-routing "$routing_chart" --namespace "$namespace" \
  >"$out/chatofy-routing.yaml"

# The chart's own guards: each of these renders must FAIL, with the reason.
refusals=0
must_refuse() {
  local why="$1" expected="$2"
  shift 2
  local output
  if output="$(helm template chatofy-infra "$infra_chart" --namespace "$namespace" "$@" 2>&1)"; then
    echo "chart accepted: $why"
    refusals=$((refusals + 1))
  elif ! grep -qF -- "$expected" <<<"$output"; then
    echo "chart refused for the wrong reason ($why): $output"
    refusals=$((refusals + 1))
  fi
}
# Shaped like an age identity, built here so no key-like literal sits in the repo.
pasted_identity="AGE-SECRET-KEY-1$(printf 'Q%.0s' {1..58})"

must_refuse "latest image tag" "must pin a version, not latest" \
  -f "$render_values" --set images.redis.tag=latest
must_refuse "empty image tag" "images.postgres.tag is required" \
  -f "$render_values" --set images.postgres.tag=
must_refuse "no age recipient" "backup.ageRecipient is required"
must_refuse "private key as the recipient" "is not an age public key" \
  --set backup.ageRecipient="$pasted_identity"
must_refuse "keep no dumps" "backup.keep must be at least 1" \
  -f "$render_values" --set backup.keep=0
must_refuse "unpinned age digest" "must be sha256 hex digests" \
  -f "$render_values" --set backup.age.sha256.arm64=
must_refuse "no tunnel connector" "cloudflared.replicas must be at least 1" \
  -f "$render_values" --set cloudflared.replicas=0
if [[ $refusals -gt 0 ]]; then
  echo "$refusals infra chart guard(s) did not hold"
  exit 1
fi
echo "infra chart guards OK"

# -B: write no bytecode cache into the repo.
python3 -B "$here/check-infra-manifests.py" "$out"
