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
#   - the speech sidecars carry a CPU limit only as Guaranteed QoS (requests
#     equal limits), never a lone one;
#   - the charts themselves refuse the misconfigurations above;
#   - the values are prod's: routing is checked on the prod API host, and no
#     release names a staging hostname or mounts a mail sink CA, and speech
#     runs at one Guaranteed replica.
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

# The checker's own rules: each of these renders must FAIL the check, with the
# reason. Each swaps one release's render in a copy of the checked set.
mistakes=0
must_fail_check() {
  local why="$1" expected="$2" release="$3"
  shift 3
  local scratch output
  scratch="$(mktemp -d)"
  cp "$out"/*.yaml "$scratch/"
  helm template "$release" "$@" --namespace "$namespace" >"$scratch/$release.yaml"
  if output="$(python3 -B "$here/check-rendered-manifests.py" "$scratch" 2>&1)"; then
    echo "check accepted: $why"
    mistakes=$((mistakes + 1))
  elif ! grep -qF -- "$expected" <<<"$output"; then
    echo "check refused for the wrong reason ($why): $output"
    mistakes=$((mistakes + 1))
  fi
  rm -rf "$scratch"
}
must_fail_check "CPU limit below the request on a speech sidecar" "without Guaranteed QoS" \
  local-stt "$service_chart" -f "$values/local-stt.yaml" --set image.tag="$tag" \
  --set resources.limits.cpu=4000m
must_fail_check "CPU limit without matching requests" "without Guaranteed QoS" \
  local-tts "$service_chart" -f "$values/local-tts.yaml" --set image.tag="$tag" \
  --set resources.limits.cpu=4000m --set resources.requests.cpu=2000m
must_fail_check "no CPU limit on an API service" "no resources.limits.cpu" \
  billing "$service_chart" -f "$values/billing.yaml" --set image.tag="$tag" \
  --set resources.limits.cpu=null
must_fail_check "release on a staging host" "names a staging host" \
  identity "$service_chart" -f "$values/identity.yaml" --set image.tag="$tag" \
  --set env.WEB_BASE_URL=https://chatofy-next.quanganh208.dev
must_fail_check "speech scaled to 0" "prod speech runs 1 replica" \
  local-stt "$service_chart" -f "$values/local-stt.yaml" --set image.tag="$tag" \
  --set replicas=0
must_fail_check "routing on a staging host" "names a staging host" \
  chatofy-routing "$routing_chart" --set hosts.web=chatofy-next.quanganh208.dev
if [[ $mistakes -gt 0 ]]; then
  echo "$mistakes checker rule(s) did not hold"
  exit 1
fi
echo "checker rules OK"
