#!/usr/bin/env bash
# Restore drill for the nightly Postgres backup. Run on the operator's desktop,
# the only place the age private key exists.
#
#   1. picks the newest chatofy-*.dump.age in the private R2 bucket (or the
#      one named), and checks that an anonymous GET of it is refused;
#   2. starts a throwaway postgres pod on the cloud node: no service, no
#      labels any policy admits, TCP on 127.0.0.1 only, data in an emptyDir;
#   3. streams R2 -> age --decrypt -> kubectl exec pg_restore, so the
#      plaintext dump never touches a disk;
#   4. prints the row count of every restored table and deletes the pod.
#
# Exit 0 only if the restore completed and at least one table came back.
#
# Usage: deploy/k3s/restore-drill.sh [dump-name]
# Environment (defaults in brackets):
#   KUBECONFIG              [~/.kube/chatofy-k3s.yaml]
#   CHATOFY_BACKUP_KEY      age identity file   [~/.config/chatofy/backup-age.key]
#   CHATOFY_BACKUP_R2_ENV   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and
#                           R2_SECRET_ACCESS_KEY of a token that can read the
#                           bucket, as KEY=value lines [~/.config/chatofy/backup-r2.env]
# Both files must be mode 0600. Needs kubectl, rclone, age and curl.
set -euo pipefail

readonly NAMESPACE=chatofy
readonly BUCKET=chatofy-db-backups
readonly DATABASE=chatofy
# The same image the chart runs; check-infra-manifests.py keeps them equal.
readonly POSTGRES_IMAGE="postgres:16.16-alpine3.24"

log() { printf '%s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

[[ $# -le 1 ]] || die "usage: $0 [dump-name]"
wanted="${1:-}"
if [[ -n $wanted && ! $wanted =~ ^chatofy-[0-9]{8}T[0-9]{6}Z\.dump\.age$ ]]; then
  die "'$wanted' is not a backup name (chatofy-YYYYMMDDTHHMMSSZ.dump.age)"
fi

export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
key="${CHATOFY_BACKUP_KEY:-$HOME/.config/chatofy/backup-age.key}"
r2_env="${CHATOFY_BACKUP_R2_ENV:-$HOME/.config/chatofy/backup-r2.env}"

for cmd in kubectl rclone age curl; do
  command -v "$cmd" >/dev/null 2>&1 || die "$cmd is not installed"
done
for file in "$KUBECONFIG" "$key" "$r2_env"; do
  [[ -f $file ]] || die "$file is missing"
  [[ "$(stat -c '%a' "$file")" == 600 ]] || die "$file must be mode 0600"
done
grep -q '^AGE-SECRET-KEY-1' "$key" || die "$key holds no age identity"

# Read only the three expected keys; the file is data, not a script to source.
declare -A r2=()
while IFS='=' read -r name value || [[ -n $name ]]; do
  case "$name" in
    R2_ACCOUNT_ID | R2_ACCESS_KEY_ID | R2_SECRET_ACCESS_KEY) r2[$name]="$value" ;;
    '' | \#*) ;;
    *) die "$r2_env: unexpected key '$name'" ;;
  esac
done <"$r2_env"
for name in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do
  [[ -n ${r2[$name]:-} ]] || die "$r2_env lacks $name"
done
[[ ${r2[R2_ACCOUNT_ID]} =~ ^[0-9a-f]{32}$ ]] || die "R2_ACCOUNT_ID is not a 32-hex account id"
endpoint="https://${r2[R2_ACCOUNT_ID]}.r2.cloudflarestorage.com"
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare RCLONE_CONFIG_R2_ENV_AUTH=false
export RCLONE_CONFIG_R2_ENDPOINT="$endpoint"
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="${r2[R2_ACCESS_KEY_ID]}"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="${r2[R2_SECRET_ACCESS_KEY]}"

# 1. The dump, and proof that it is not public.
if [[ -n $wanted ]]; then
  dump="$wanted"
else
  dump="$(rclone lsf "r2:$BUCKET" --files-only --include 'chatofy-*.dump.age' | sort | tail -n 1)"
  [[ -n $dump ]] || die "no chatofy-*.dump.age in $BUCKET"
fi
log "dump: $dump ($(rclone size "r2:$BUCKET/$dump" --json | grep -o '"bytes":[0-9]*' | cut -d: -f2) bytes)"
anonymous="$(curl -s -o /dev/null -w '%{http_code}' "$endpoint/$BUCKET/$dump")"
[[ $anonymous =~ ^4[0-9][0-9]$ ]] || die "an anonymous GET of the dump answered $anonymous, not 4xx"
log "anonymous GET refused: HTTP $anonymous"

# 2. The throwaway Postgres.
pod="pg-restore-drill-$(date -u +%Y%m%d%H%M%S)"
cleanup() { kubectl -n "$NAMESPACE" delete pod "$pod" --ignore-not-found --wait=false >/dev/null 2>&1 || true; }
trap cleanup EXIT

kubectl apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: $pod
  namespace: $NAMESPACE
  labels:
    app.kubernetes.io/name: pg-restore-drill
    app.kubernetes.io/part-of: chatofy
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  enableServiceLinks: false
  nodeSelector:
    site: cloud
  securityContext:
    runAsNonRoot: true
    runAsUser: 70
    runAsGroup: 70
    fsGroup: 70
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: postgres
      image: $POSTGRES_IMAGE
      # TCP on loopback only, so the readiness probe passes once the real
      # server is up (first-boot init runs socket-only) and nothing outside
      # the pod can connect. Trust auth is safe on that basis alone.
      args: ["-c", "listen_addresses=127.0.0.1"]
      env:
        - name: POSTGRES_HOST_AUTH_METHOD
          value: trust
        - name: PGDATA
          value: /var/lib/postgresql/data/pgdata
      readinessProbe:
        exec:
          command: ["pg_isready", "-h", "127.0.0.1", "-U", "postgres"]
        periodSeconds: 3
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
      resources:
        requests:
          cpu: 100m
          memory: 256Mi
        limits:
          cpu: "1"
          memory: 1Gi
      volumeMounts:
        - name: data
          mountPath: /var/lib/postgresql/data
  volumes:
    - name: data
      emptyDir:
        sizeLimit: 20Gi
EOF
log "waiting for $pod"
kubectl -n "$NAMESPACE" wait --for=condition=Ready "pod/$pod" --timeout=300s >/dev/null ||
  die "$pod did not become Ready"

pg() { kubectl -n "$NAMESPACE" exec -i "$pod" -- "$@"; }

# 3. Restore, streamed. --no-owner/--no-acl: the per-service roles do not
# exist in the throwaway server, and the drill is about the data.
pg createdb -h 127.0.0.1 -U postgres "$DATABASE"
log "restoring"
rclone cat "r2:$BUCKET/$dump" |
  age --decrypt --identity "$key" |
  pg pg_restore -h 127.0.0.1 -U postgres -d "$DATABASE" \
    --no-owner --no-acl --exit-on-error --single-transaction

# 4. Exact row counts per table.
counts="$(pg psql -h 127.0.0.1 -U postgres -d "$DATABASE" -v ON_ERROR_STOP=1 -At -F $'\t' -c "
  SELECT table_schema || '.' || table_name,
         (xpath('/row/c/text()', query_to_xml(
            format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name),
            false, true, '')))[1]::text
  FROM information_schema.tables
  WHERE table_type = 'BASE TABLE'
    AND table_schema NOT IN ('pg_catalog', 'information_schema')
  ORDER BY 1")"
[[ -n $counts ]] || die "the restore produced no tables"
printf 'table\trows\n%s\n' "$counts" | column -t -s $'\t'
log "restore drill passed: $(wc -l <<<"$counts") tables from $dump"
