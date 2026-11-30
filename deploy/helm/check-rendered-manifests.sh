#!/usr/bin/env bash
# Renders every Chatofy chart with every values file and asserts what must
# hold before anything is applied to a cluster:
#
#   - no catch-all route (PathPrefix(`/`), or a host-wide rule to an API
#     service), no route that reaches /internal in any case or encoding, and
#     every public prefix still reaching its service;
#   - the access-token signing Secret is referenced by identity alone, and no
#     release reads another service's Secret or a whole-database DATABASE_URL;
#   - conference and realtime-translate run 1 replica with Recreate;
#   - every container has requests and limits, every service container its
#     startup, liveness and readiness probes, and every image a pinned tag;
#   - each service is placed on its site (and only on-prem ones tolerate the
#     on-prem taint);
#   - each split service is given, by name, exactly the keys requireSplitEnv
#     demands (apps/api/src/libs/common/config/require-split-env.ts), REDIS_URL
#     included, with its secrets read from a Secret;
#   - the namespace denies ingress by default, each service admits Traefik
#     only if it is publicly routed and exactly the callers the internal route
#     allowlist names, and Traefik's web entrypoint admits cloudflared alone;
#   - Traefik's Service is ClusterIP and it trusts X-Forwarded-For only from a
#     single node's pod CIDR;
#   - the charts themselves refuse the misconfigurations above.
#
# Usage: deploy/helm/check-rendered-manifests.sh [output-dir]
# With an output dir, the rendered manifests are kept there (for kubeconform);
# otherwise a temp dir is used and removed. Needs helm and python3 + PyYAML.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
service_chart="$here/chatofy-service"
routing_chart="$here/chatofy-routing"
namespace=chatofy
# Any commit-shaped tag: the image is never pulled, only named.
tag=0123456789abcdef0123456789abcdef01234567

if [[ $# -ge 1 ]]; then
  out="$1"
  mkdir -p "$out"
else
  out="$(mktemp -d)"
  trap 'rm -rf "$out"' EXIT
fi

for values in "$here"/values/*.yaml; do
  service="$(basename "$values" .yaml)"
  helm template "$service" "$service_chart" --namespace "$namespace" \
    -f "$values" --set image.tag="$tag" >"$out/$service.yaml"
done
helm template chatofy-routing "$routing_chart" --namespace "$namespace" \
  >"$out/chatofy-routing.yaml"

# The charts' own guards: each of these renders must FAIL, with the reason.
refusals=0
must_refuse() {
  local why="$1" expected="$2"
  shift 2
  local output
  if output="$(helm template "$@" 2>&1)"; then
    echo "chart accepted: $why"
    refusals=$((refusals + 1))
  elif ! grep -qF -- "$expected" <<<"$output"; then
    echo "chart refused for the wrong reason ($why): $output"
    refusals=$((refusals + 1))
  fi
}
values="$here/values"
must_refuse "signing Secret on workspace" "jwtSigning is identity's alone" \
  workspace "$service_chart" -f "$values/workspace.yaml" --set image.tag="$tag" \
  --set jwtSigning.enabled=true
must_refuse "latest tag" "must pin a commit" \
  identity "$service_chart" -f "$values/identity.yaml" --set image.tag=latest
must_refuse "missing tag" "image.tag is required" \
  identity "$service_chart" -f "$values/identity.yaml"
must_refuse "DATABASE_URL in plain env" "is secret" \
  billing "$service_chart" -f "$values/billing.yaml" --set image.tag="$tag" \
  --set env.DATABASE_URL=postgres://x
must_refuse "internal token in plain env" "is secret" \
  billing "$service_chart" -f "$values/billing.yaml" --set image.tag="$tag" \
  --set env.INTERNAL_TOKEN_BILLING=x
must_refuse "migrate on a service without a schema" "owns none" \
  realtime-translate "$service_chart" -f "$values/realtime-translate.yaml" \
  --set image.tag="$tag" --set migrate.enabled=true
must_refuse "catch-all prefix" "catch-all" \
  chatofy-routing "$routing_chart" --set 'apiRoutes[0].prefixes[0]=/'
must_refuse "internal prefix" "internal API publicly" \
  chatofy-routing "$routing_chart" --set 'apiRoutes[0].prefixes[0]=/Internal'
must_refuse "node-published Traefik" "must be ClusterIP" \
  chatofy-routing "$routing_chart" --set traefik.serviceType=LoadBalancer
must_refuse "secretEnv without a Secret" "envSecretName, which is empty" \
  realtime-translate "$service_chart" -f "$values/realtime-translate.yaml" --set image.tag="$tag" \
  --set envSecretName=
if [[ $refusals -gt 0 ]]; then
  echo "$refusals chart guard(s) did not hold"
  exit 1
fi
echo "chart guards OK"

# -B: write no bytecode cache into the repo.
python3 -B "$here/check-rendered-manifests.py" "$out"
