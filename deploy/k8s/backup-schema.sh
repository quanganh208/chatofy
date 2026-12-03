#!/usr/bin/env bash
# Backs up one service's schema before a rollout migrates it, inside the
# cluster:
#
#   deploy/k8s/backup-schema.sh <identity|workspace|billing|conference>
#
# It starts a one-shot Job from the infra chart's nightly backup (CronJob
# `pg-backup`), so it uses the same pinned images, the same age recipient, the
# same Secrets (`postgres-superuser`, `pg-backup-r2`) and the same placement on
# the cloud node. Only two commands differ:
#
#   dump    pg_dump -Fc --schema=<schema> --strict-names, streamed into
#           `age -r`, so the plaintext never touches a disk. --strict-names
#           fails the job if the schema does not exist.
#   upload  copies the ciphertext to the private bucket as
#           pre-deploy/<schema>/<schema>-<UTC timestamp>.dump.age, refuses an
#           empty file, checks it is listed, then keeps the newest KEEP of that
#           schema (the nightly job's own count).
#
# The objects sit under pre-deploy/, so the nightly job's prune and
# deploy/k3s/restore-drill.sh, which look only at top-level chatofy-*.dump.age,
# never count or delete them. Restore one the way restore-drill.sh does, with
# `pg_restore -n <schema> --clean`.
#
# The job is waited on for at most BACKUP_TIMEOUT_S seconds (default 900); on
# failure or timeout its logs are printed and the script exits 1, so the deploy
# stops before any migration runs. Finished jobs delete themselves after a day.
#
# Environment: KUBECONFIG (the deployer kubeconfig is enough), NAMESPACE
# [chatofy], BACKUP_TIMEOUT_S [900]. Needs kubectl and jq.
set -euo pipefail

usage() { echo "usage: $0 <identity|workspace|billing|conference>" >&2; exit 2; }
[[ $# -eq 1 ]] || usage
schema=$1
case $schema in identity | workspace | billing | conference) ;; *) usage ;; esac

namespace=${NAMESPACE:-chatofy}
timeout_s=${BACKUP_TIMEOUT_S:-900}
[[ $timeout_s =~ ^[1-9][0-9]*$ ]] || { echo "BACKUP_TIMEOUT_S must be a positive integer" >&2; exit 2; }
for cmd in kubectl jq; do
  command -v "$cmd" >/dev/null || { echo "$cmd is not installed" >&2; exit 2; }
done

k() { kubectl --request-timeout=30s -n "$namespace" "$@"; }
fail() { echo "::error::backup of schema $schema: $*" >&2; exit 1; }

# The container scripts read SCHEMA, BUCKET, KEEP and the rest from their env;
# nothing caller-supplied is spliced into them.
# shellcheck disable=SC2016 # expanded in the container, not here
dump_script='set -eu
set -o pipefail
name="${SCHEMA}-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
pg_dump --format=custom --no-password --strict-names --schema="$SCHEMA" \
  | /tools/age --encrypt --recipient "$AGE_RECIPIENT" --output "/work/${name}.partial"
mv "/work/${name}.partial" "/work/${name}"
ls -l "/work/${name}"'

# shellcheck disable=SC2016 # expanded in the container, not here
upload_script='set -eu
set -o pipefail
export RCLONE_CONFIG_R2_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
set -- /work/"${SCHEMA}"-*.dump.age
if [ "$#" -ne 1 ] || [ ! -s "$1" ]; then
  echo "expected exactly one non-empty encrypted dump of ${SCHEMA} in /work" >&2
  exit 1
fi
name="$(basename "$1")"
dir="r2:${BUCKET}/pre-deploy/${SCHEMA}"
rclone copyto "$1" "${dir}/${name}"
rclone lsf "${dir}" --files-only --include "${name}" | grep -qxF "${name}" || {
  echo "uploaded ${name} but it is not listed in ${dir}" >&2
  exit 1
}
echo "uploaded pre-deploy/${SCHEMA}/${name}"
rclone lsf "${dir}" --files-only --include "${SCHEMA}-*.dump.age" \
  | sort -r | tail -n "+$((KEEP + 1))" \
  | while IFS= read -r old; do
      rclone deletefile "${dir}/${old}"
      echo "deleted pre-deploy/${SCHEMA}/${old}"
    done'

cronjob=$(k get cronjob pg-backup -o json) ||
  fail "cannot read CronJob $namespace/pg-backup (is chatofy-infra installed with backup.enabled?)"

job_name="pre-deploy-backup-${schema}-$(date -u +%Y%m%d%H%M%S)"

# The CronJob's job template, with the two commands swapped and SCHEMA added.
# Refuses a template whose containers are not the ones this expects, rather
# than running a job that would back up the wrong thing.
job=$(jq -e \
  --arg name "$job_name" --arg schema "$schema" \
  --arg dump "$dump_script" --arg upload "$upload_script" \
  --argjson deadline "$timeout_s" '
  .spec.jobTemplate.spec as $spec
  | if ([$spec.template.spec.initContainers[]?.name] | index("dump")) == null
       or ([$spec.template.spec.containers[]?.name] | index("upload")) == null
    then error("pg-backup has no dump init container or no upload container")
    else . end
  | {
      apiVersion: "batch/v1",
      kind: "Job",
      metadata: {
        name: $name,
        labels: ((.metadata.labels // {})
          | del(.["app.kubernetes.io/managed-by"], .["helm.sh/chart"])
          | . + {"chatofy.backup": "pre-deploy", "chatofy.backup-schema": $schema})
      },
      spec: ($spec
        | .backoffLimit = 0
        | .activeDeadlineSeconds = $deadline
        | .ttlSecondsAfterFinished = 86400
        | .template.spec.initContainers |= map(
            if .name == "dump"
            then .command = ["sh", "-c", $dump] | .env = ((.env // []) + [{name: "SCHEMA", value: $schema}])
            else . end)
        | .template.spec.containers |= map(
            if .name == "upload"
            then .command = ["sh", "-c", $upload] | .env = ((.env // []) + [{name: "SCHEMA", value: $schema}])
            else . end))
    }' <<<"$cronjob") || fail "could not build the job from CronJob pg-backup"

k create -f - <<<"$job" >/dev/null || fail "could not create job $job_name"
echo "started job $job_name"

print_logs() {
  k logs -l "job-name=$job_name" --all-containers --prefix --tail=200 >&2 || true
}

deadline=$((SECONDS + timeout_s + 60))
while :; do
  status=$(k get job "$job_name" -o json |
    jq -r '[.status.conditions[]? | select(.status == "True") | .type] | join(",")') || status=''
  case ",$status," in
    *,Complete,*)
      k logs -l "job-name=$job_name" -c upload --tail=50 || true
      echo "backup of schema $schema done (job $job_name)"
      exit 0
      ;;
    *,Failed,*)
      print_logs
      fail "job $job_name failed; nothing was migrated"
      ;;
  esac
  if ((SECONDS >= deadline)); then
    print_logs
    fail "job $job_name did not finish within ${timeout_s}s; nothing was migrated"
  fi
  sleep 5
done
