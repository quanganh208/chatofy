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
#   - the charts themselves refuse the misconfigurations above.
#
# Then the same again for prod: every release rendered with its overlay
# (values/<svc>.yaml, then values/prod/<svc>.yaml) and the routing chart with
# values-prod.yaml, into <output-dir>/prod, checked on the prod API host and
# for no staging hostname, no mail-sink CA, and speech at one Guaranteed
# replica.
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

# Prod: each release with its overlay. Every release must have one, so a new
# release cannot reach prod on staging values by omission.
mkdir -p "$out/prod"
for values in "$here"/values/*.yaml; do
  service="$(basename "$values" .yaml)"
  overlay="$here/values/prod/$service.yaml"
  [[ -f $overlay ]] || { echo "values/prod/$service.yaml is missing"; exit 1; }
  helm template "$service" "$service_chart" --namespace "$namespace" \
    -f "$values" -f "$overlay" --set image.tag="$tag" >"$out/prod/$service.yaml"
done
for overlay in "$here"/values/prod/*.yaml; do
  [[ -f "$here/values/$(basename "$overlay")" ]] || { echo "values/prod/$(basename "$overlay") has no base values file"; exit 1; }
done
helm template chatofy-routing "$routing_chart" --namespace "$namespace" \
  -f "$routing_chart/values-prod.yaml" >"$out/prod/chatofy-routing.yaml"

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
python3 -B "$here/check-rendered-manifests.py" "$out/prod" --environment prod

# The checker's own rules: each of these renders must FAIL the check, with the
# reason. Each swaps one release's render in a copy of the checked set.
mistakes=0
must_fail_check() {
  local why="$1" expected="$2" environment="$3" release="$4"
  shift 4
  local scratch output
  scratch="$(mktemp -d)"
  if [[ $environment == prod ]]; then cp "$out"/prod/*.yaml "$scratch/"; else cp "$out"/*.yaml "$scratch/"; fi
  helm template "$release" "$@" --namespace "$namespace" >"$scratch/$release.yaml"
  if output="$(python3 -B "$here/check-rendered-manifests.py" "$scratch" --environment "$environment" 2>&1)"; then
    echo "check accepted: $why"
    mistakes=$((mistakes + 1))
  elif ! grep -qF -- "$expected" <<<"$output"; then
    echo "check refused for the wrong reason ($why): $output"
    mistakes=$((mistakes + 1))
  fi
  rm -rf "$scratch"
}
must_fail_check "lone CPU limit on a speech sidecar" "without Guaranteed QoS" staging \
  local-stt "$service_chart" -f "$values/local-stt.yaml" --set image.tag="$tag" \
  --set resources.limits.cpu=4000m
must_fail_check "CPU limit equal to the request but memory not" "without Guaranteed QoS" staging \
  local-tts "$service_chart" -f "$values/local-tts.yaml" --set image.tag="$tag" \
  --set resources.limits.cpu=4000m
must_fail_check "no CPU limit on an API service" "no resources.limits.cpu" staging \
  billing "$service_chart" -f "$values/billing.yaml" --set image.tag="$tag" \
  --set resources.limits.cpu=null
must_fail_check "prod release without its overlay" "names a staging host" prod \
  identity "$service_chart" -f "$values/identity.yaml" --set image.tag="$tag"
must_fail_check "prod speech without its overlay" "prod speech runs 1 replica" prod \
  local-stt "$service_chart" -f "$values/local-stt.yaml" --set image.tag="$tag"
must_fail_check "prod routing on staging hosts" "names a staging host" prod \
  chatofy-routing "$routing_chart"
if [[ $mistakes -gt 0 ]]; then
  echo "$mistakes checker rule(s) did not hold"
  exit 1
fi
echo "checker rules OK"
