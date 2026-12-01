#!/usr/bin/env bash
# Builds the prod cluster Secrets from scratch. THE OWNER RUNS THIS: it reads
# the compose prod env file, which no agent may read.
#
#   deploy/k8s/cutover/generate-prod-secrets.sh            # build the files
#   DRY_RUN=1 deploy/k8s/cutover/generate-prod-secrets.sh  # report set/missing only
#   deploy/k8s/cutover/generate-prod-secrets.sh --check-live  # built values == compose's
#   deploy/k8s/cutover/generate-prod-secrets.sh --apply    # replace them in the cluster
#
# Build (the default) writes, into $PROD_SECRETS_DIR (mode 0700, files 0600):
#   <secret>.env      one per Secret: identity-jwt-signing, identity-env,
#                     workspace-env, billing-env, conference-env,
#                     realtime-translate-env, web-env, postgres-superuser,
#                     redis-auth
#   db-roles.env      IDENTITY/WORKSPACE/BILLING/CONFERENCE_SVC_PASSWORD, for
#                     split-database.sh (source it in a subshell, not a script)
#   pgpass            for a port-forward to the cluster Postgres on 15432
#   generated.env     every generated value, reused by a later build so it
#                     never rotates a password a database was built with
#
# Carried over unchanged, read from the env file by key name only (never
# sourced): the signing pair (AUTH_JWT_PRIVATE_KEY, AUTH_JWT_SECRET, into
# identity-jwt-signing only), AUTH_SECRET, Google OAuth, Polar, SePay and the
# checkout allowlist, SMTP and MAIL_FROM, R2, Cloudflare Realtime/TURN and the
# AI provider keys, each only into the Secrets whose service reads it
# (deploy/helm/README.md, "Secrets").
#
# Generated fresh: the Postgres superuser, the four service role passwords
# (inside each <SVC>_DATABASE_URL), the Redis password (inside each REDIS_URL)
# and the four INTERNAL_TOKEN_*; each service gets the tokens
# SPLIT_REQUIREMENTS gives it. The build refuses when a key the chart marks
# required (secretEnv in deploy/helm/values/<svc>.yaml, and in
# values/prod/<svc>.yaml once it exists) is not produced, when a key prod
# cannot run without is missing, or when SMTP_HOST names an in-cluster sink.
#
# The env file is parsed by name, not by compose, so a value compose rewrites
# (`$` outside single quotes, an escape inside double quotes) is reported
# unreadable rather than guessed, and every key no Secret carries is listed
# by name. --check-live then proves the carried values: the sha256 of each one
# must equal the sha256 of `docker exec <container> printenv <KEY>` in the
# running compose api (web for web-env). Read-only; it prints same/DIFFERENT
# per key name. Run it after the build, while compose still runs.
#
# Left alone: cloudflared-tunnel, pg-backup-r2 (and the age recipient in the
# infra values) are the same Secrets prod keeps using.
#
# --apply deletes and recreates those nine Secrets from the files (from
# scratch: no staging key survives). Run it only in the cutover window, with
# the cluster services, Postgres and Redis scaled to 0 (runbook step 5).
#
# Output is key names with set/missing/generated, never a value.
#
# Environment: CHATOFY_ENV_FILE [~/.config/chatofy/prod.env], PROD_SECRETS_DIR
# [~/.config/chatofy/k8s-prod], KUBECONFIG [~/.kube/chatofy-k3s.yaml],
# NAMESPACE [chatofy], DRY_RUN [0], COMPOSE_API_CONTAINER [chatofy_prod_api],
# COMPOSE_WEB_CONTAINER [chatofy_prod_web].
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
env_file="${CHATOFY_ENV_FILE:-$HOME/.config/chatofy/prod.env}"
out_dir="${PROD_SECRETS_DIR:-$HOME/.config/chatofy/k8s-prod}"
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
namespace="${NAMESPACE:-chatofy}"
builder="$here/prod-secret-builder.py"
values_dir="$here/../../helm/values"

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}
command -v python3 >/dev/null || die "python3 is not installed"
[[ -r $builder ]] || die "missing $builder"

case ${1:-} in
  '')
    [[ -r $env_file ]] || die "cannot read the prod env file at the compose path"
    [[ -d $values_dir ]] || die "missing the chart values at $values_dir"
    args=(build "$env_file" "$out_dir" "$values_dir")
    [[ ${DRY_RUN:-0} == 1 ]] && args+=(--dry-run)
    python3 -I "$builder" "${args[@]}"
    ;;
  --check-live)
    command -v docker >/dev/null || die "docker is not installed"
    [[ -d $out_dir ]] || die "no $out_dir: build the files first"
    python3 -I "$builder" check-live "$out_dir" \
      "${COMPOSE_API_CONTAINER:-chatofy_prod_api}" "${COMPOSE_WEB_CONTAINER:-chatofy_prod_web}"
    ;;
  --apply)
    [[ ${DRY_RUN:-0} != 1 ]] || die "--apply has no dry run; run without --apply to check the keys"
    command -v kubectl >/dev/null || die "kubectl is not installed"
    [[ -d $out_dir ]] || die "no $out_dir: build the files first"
    [[ "$(stat -c '%a' "$out_dir")" == 700 ]] || die "$out_dir must be mode 0700"
    for svc in identity workspace billing conference realtime-translate; do
      replicas=$(kubectl -n "$namespace" get deploy "$svc" -o jsonpath='{.status.replicas}' 2>/dev/null || true)
      [[ -z $replicas || $replicas == 0 ]] || die "deploy/$svc still runs $replicas pod(s): scale the services to 0 first"
    done
    manifest=$(python3 -I "$builder" manifest "$out_dir" "$namespace") || die "could not build the manifest"
    names=$(python3 -I -c 'import json,sys; print(" ".join(i["metadata"]["name"] for i in json.load(sys.stdin)["items"]))' <<<"$manifest")
    # shellcheck disable=SC2086 # the names are a word list on purpose
    kubectl -n "$namespace" delete secret --ignore-not-found $names >/dev/null
    kubectl create -f - >/dev/null <<<"$manifest"
    unset manifest
    for name in $names; do
      printf '  %-24s %s keys\n' "$name" "$(kubectl -n "$namespace" get secret "$name" -o go-template='{{len .data}}')"
    done
    echo "applied from scratch: $names"
    ;;
  *) die "usage: $0 [--check-live|--apply]   (DRY_RUN=1 to check the keys only)" ;;
esac
