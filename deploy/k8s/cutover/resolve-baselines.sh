#!/usr/bin/env bash
# Cutover step 5: after split-database.sh has moved the restored tables into
# the service schemas, marks each service's baseline migration (0_init_<svc>)
# applied, so the migrate hook of the step 7 rollouts finds a history that
# matches the schema instead of trying to create tables that already exist.
#
#   deploy/k8s/cutover/resolve-baselines.sh <sha> [<svc>...]
#   deploy/k8s/cutover/resolve-baselines.sh --render <sha> [<svc>...]
#
# <svc> defaults to all four schema owners (identity workspace billing
# conference). Each one runs as a one-shot Job in the cluster, built from the
# chart's own migrate hook Job (`helm template --show-only
# templates/migrate-job.yaml` with values/<svc>.yaml and values/prod/<svc>.yaml),
# so it uses the same chatofy-migrate:<sha> image, the same <SVC>_DATABASE_URL
# from the service's Secret (its own role, its own ?schema=), the same
# placement, hardening and chatofy.db-client label. Only these differ: the
# arguments are `migrate resolve --applied 0_init_<svc>` (the image's
# entrypoint accepts exactly that shape), the Job is not a Helm hook, it is
# never retried, and it deletes itself a day after it finishes. No database
# URL or password passes through this machine.
#
# --render prints the Jobs as YAML and touches no cluster (for review and for
# deploy/k8s/check-pod-security.py).
#
# The Jobs run one after another, and the first failure stops the script with
# that Job's logs. Prisma refuses to resolve a migration already recorded
# (P3008), so after a partial run, pass only the services still to do.
#
# Environment: KUBECONFIG and NAMESPACE (see cutover-common.sh),
# RESOLVE_TIMEOUT_S [600]. Needs helm, kubectl and python3 + PyYAML.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=deploy/k8s/cutover/cutover-common.sh
. "$here/cutover-common.sh"

usage() { die "usage: $0 [--render] <sha> [identity|workspace|billing|conference ...]"; }

render_only=false
if [[ ${1:-} == --render ]]; then
  render_only=true
  shift
fi
[[ $# -ge 1 ]] || usage
sha=$1
shift
[[ $sha =~ ^[0-9a-f]{40}$ ]] || die "<sha> must be the 40-hex cutover commit, got '$sha'"
services=("$@")
[[ ${#services[@]} -gt 0 ]] || services=(identity workspace billing conference)
for svc in "${services[@]}"; do
  case $svc in identity | workspace | billing | conference) ;; *) usage ;; esac
done

readonly NS=$CUTOVER_NAMESPACE
readonly CHART="$here/../../helm/chatofy-service"
readonly VALUES="$here/../../helm/values"
timeout_s=${RESOLVE_TIMEOUT_S:-600}
[[ $timeout_s =~ ^[1-9][0-9]*$ ]] || die "RESOLVE_TIMEOUT_S must be a positive integer"
for cmd in helm python3; do
  command -v "$cmd" >/dev/null || die "$cmd is not installed"
done
$render_only || command -v kubectl >/dev/null || die "kubectl is not installed"

# The chart's migrate hook Job (YAML on stdin) turned into a plain one-shot
# Job that resolves the baseline. Refuses a render that is not the shape this
# expects, rather than running something else against the database.
# shellcheck disable=SC2016 # Python source, nothing for the shell to expand
transform='
import sys, yaml
name, svc, deadline = sys.argv[1], sys.argv[2], int(sys.argv[3])
docs = [d for d in yaml.safe_load_all(sys.stdin) if d]
if len(docs) != 1 or docs[0].get("kind") != "Job":
    sys.exit("the chart did not render exactly one migrate Job")
job = docs[0]
spec = job["spec"]
containers = spec["template"]["spec"]["containers"]
if [c["name"] for c in containers] != ["migrate"]:
    sys.exit("the migrate Job does not have exactly one container named migrate")
c = containers[0]
if "command" in c or "args" in c:
    sys.exit("the migrate container already sets a command; refusing to override it")
env = {e["name"]: e for e in c.get("env", [])}
if env.get("SERVICE", {}).get("value") != svc:
    sys.exit(f"the migrate Job is not for {svc}")
if "secretKeyRef" not in env.get(f"{svc.upper()}_DATABASE_URL", {}).get("valueFrom", {}):
    sys.exit(f"{svc.upper()}_DATABASE_URL is not read from a Secret")
c["args"] = ["migrate", "resolve", "--applied", f"0_init_{svc}"]
meta = job["metadata"]
meta["name"] = name
meta.pop("annotations", None)
labels = meta.setdefault("labels", {})
for k in ("app.kubernetes.io/managed-by", "helm.sh/chart"):
    labels.pop(k, None)
labels["app.kubernetes.io/component"] = "resolve-baseline"
labels["chatofy.resolve-baseline"] = svc
spec["backoffLimit"] = 0
spec["activeDeadlineSeconds"] = deadline
spec["ttlSecondsAfterFinished"] = 86400
yaml.safe_dump(job, sys.stdout, sort_keys=False)
'

render_job() {
  local svc=$1 name=$2
  local -a values=(-f "$VALUES/$svc.yaml")
  [[ -f $VALUES/prod/$svc.yaml ]] || die "missing prod overlay $VALUES/prod/$svc.yaml"
  values+=(-f "$VALUES/prod/$svc.yaml")
  helm template "$svc" "$CHART" -n "$NS" "${values[@]}" --set "image.tag=$sha" \
    --show-only templates/migrate-job.yaml |
    python3 -c "$transform" "$name" "$svc" "$timeout_s"
}

k() { kubectl --request-timeout=30s -n "$NS" "$@"; }

run_job() {
  local svc=$1 name=$2 manifest=$3 status deadline
  k create -f - <<<"$manifest" >/dev/null || die "could not create job $name"
  log "started job $name"
  deadline=$((SECONDS + timeout_s + 60))
  while :; do
    status=$(k get job "$name" -o jsonpath='{range .status.conditions[?(@.status=="True")]}{.type},{end}') || status=''
    case ",$status" in
      *,Complete,*)
        k logs "job/$name" --tail=20 >&2 || true
        log "$svc: 0_init_$svc marked applied"
        return 0
        ;;
      *,Failed,*)
        k logs "job/$name" --tail=100 >&2 || true
        die "job $name failed; the services after $svc were not resolved"
        ;;
    esac
    ((SECONDS < deadline)) || {
      k logs "job/$name" --tail=100 >&2 || true
      die "job $name did not finish within ${timeout_s}s"
    }
    sleep 3
  done
}

stamp=$(date -u +%Y%m%d%H%M%S)
for svc in "${services[@]}"; do
  name="resolve-baseline-$svc-$stamp"
  manifest=$(render_job "$svc" "$name") || die "could not render the resolve Job for $svc"
  if $render_only; then
    printf -- '---\n%s\n' "$manifest"
  else
    run_job "$svc" "$name" "$manifest"
  fi
done
$render_only || log "baselines resolved: ${services[*]}"
