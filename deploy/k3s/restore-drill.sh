#!/usr/bin/env bash
# Restore drill for the nightly Postgres backup. Run on the operator's desktop,
# the only place the age private key exists.
#
#   1. fails if the newest chatofy-*.dump.age in the bucket is older than
#      26 h (the nightly job has stopped), then picks it (or the one named);
#   2. checks the bucket is not published: no r2.dev access and no custom
#      domain, through the Cloudflare API when a token is given, otherwise it
#      prints the dashboard check to do by hand. The control that actually
#      protects the data is the age encryption: a leaked object is ciphertext
#      to a key that exists only on this desktop;
#   3. starts a throwaway postgres pod on the cloud node: no service, no
#      labels any policy admits, TCP on 127.0.0.1 only, data in an emptyDir;
#   4. creates the four service roles (NOLOGIN), then streams
#      R2 -> age --decrypt -> kubectl exec pg_restore with owners and grants,
#      so the plaintext dump never touches a disk;
#   5. checks each service schema is owned by its role, no role can use
#      another service's schema, and nobody may CREATE in public;
#   6. prints the row count of every restored table and deletes the pod.
#
# Exit 0 only if every step passed and at least one table came back.
#
# Usage: deploy/k3s/restore-drill.sh [--allow-empty] [dump-name]
#   --allow-empty  accept a dump with no tables (the first drill, before any
#                  service has migrated)
# Environment (defaults in brackets):
#   KUBECONFIG              [~/.kube/chatofy-k3s.yaml]
#   CHATOFY_BACKUP_KEY      age identity file   [~/.config/chatofy/backup-age.key]
#   CHATOFY_BACKUP_R2_ENV   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and
#                           R2_SECRET_ACCESS_KEY of a token that can read the
#                           bucket, and optionally CLOUDFLARE_API_TOKEN (Workers
#                           R2 Storage Read) for the publication check, as
#                           KEY=value lines [~/.config/chatofy/backup-r2.env]
# Both files must be mode 0600. Needs kubectl, rclone, age, curl and python3.
set -euo pipefail

readonly NAMESPACE=chatofy
readonly BUCKET=chatofy-db-backups
readonly DATABASE=chatofy
# The same image the chart runs; check-infra-manifests.py keeps them equal.
readonly POSTGRES_IMAGE="postgres:16.16-alpine3.24"
# The nightly job runs at 02:00; 26 h allows for a slow night, not a missed one.
readonly MAX_DUMP_AGE_SECONDS=$((26 * 3600))
# Service schema -> owning role (deploy/db-split/01-roles-and-schemas.sql).
readonly SERVICES=(identity workspace billing conference)

log() { printf '%s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

allow_empty=false
if [[ ${1:-} == --allow-empty ]]; then
  allow_empty=true
  shift
fi
[[ $# -le 1 ]] || die "usage: $0 [--allow-empty] [dump-name]"
wanted="${1:-}"
if [[ -n $wanted && ! $wanted =~ ^chatofy-[0-9]{8}T[0-9]{6}Z\.dump\.age$ ]]; then
  die "'$wanted' is not a backup name (chatofy-YYYYMMDDTHHMMSSZ.dump.age)"
fi

export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
key="${CHATOFY_BACKUP_KEY:-$HOME/.config/chatofy/backup-age.key}"
r2_env="${CHATOFY_BACKUP_R2_ENV:-$HOME/.config/chatofy/backup-r2.env}"

for cmd in kubectl rclone age curl python3; do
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
    R2_ACCOUNT_ID | R2_ACCESS_KEY_ID | R2_SECRET_ACCESS_KEY | CLOUDFLARE_API_TOKEN) r2[$name]="$value" ;;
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

# 1. Freshness, then the dump to restore.
newest="$(rclone lsf "r2:$BUCKET" --files-only --include 'chatofy-*.dump.age' | sort | tail -n 1)"
[[ -n $newest ]] || die "no chatofy-*.dump.age in $BUCKET"
[[ $newest =~ ^chatofy-([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.dump\.age$ ]] ||
  die "unexpected object name $newest"
taken="$(date -u -d "${BASH_REMATCH[1]}-${BASH_REMATCH[2]}-${BASH_REMATCH[3]} ${BASH_REMATCH[4]}:${BASH_REMATCH[5]}:${BASH_REMATCH[6]}" +%s)"
age_seconds=$(($(date -u +%s) - taken))
((age_seconds <= MAX_DUMP_AGE_SECONDS)) ||
  die "the newest dump $newest is $((age_seconds / 3600)) h old: the nightly backup is failing (kubectl -n $NAMESPACE get jobs -l app.kubernetes.io/name=pg-backup)"
log "newest dump: $newest, $((age_seconds / 3600)) h old"
dump="${wanted:-$newest}"
rclone lsf "r2:$BUCKET/$dump" >/dev/null 2>&1 || die "$dump is not in $BUCKET"

# 2. Not published. R2 refuses anonymous S3 API reads whatever the bucket's
# settings, so a GET there proves nothing; what publishes a bucket is r2.dev
# access or a custom domain.
cf_api() {
  curl -fsS --max-time 15 -H "Authorization: Bearer ${r2[CLOUDFLARE_API_TOKEN]}" \
    "https://api.cloudflare.com/client/v4/accounts/${r2[R2_ACCOUNT_ID]}/r2/buckets/$BUCKET/$1"
}
if [[ -n ${r2[CLOUDFLARE_API_TOKEN]:-} ]]; then
  managed="$(cf_api domains/managed)" || die "the Cloudflare API refused domains/managed"
  custom="$(cf_api domains/custom)" || die "the Cloudflare API refused domains/custom"
  python3 -I -c '
import json, sys
managed, custom = json.loads(sys.argv[1]), json.loads(sys.argv[2])
if not (managed.get("success") and custom.get("success")):
    sys.exit("the Cloudflare API reported an error")
if managed["result"].get("enabled"):
    sys.exit("r2.dev public access is ENABLED on the backup bucket")
domains = [d.get("domain") for d in custom["result"].get("domains", [])]
if domains:
    sys.exit(f"the backup bucket has custom domains: {domains}")
' "$managed" "$custom" || die "the backup bucket is published; turn it off in the dashboard now"
  log "bucket not published: r2.dev access off, no custom domain"
else
  log "no CLOUDFLARE_API_TOKEN: check by hand in the dashboard, R2 > $BUCKET > Settings:"
  log "  'Public Development URL' disabled and 'Custom Domains' empty"
fi
log "dump: $dump ($(rclone size "r2:$BUCKET/$dump" --json | grep -o '"bytes":[0-9]*' | cut -d: -f2) bytes)"

# 3. The throwaway Postgres.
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

psql_drill() { pg psql -h 127.0.0.1 -U postgres -d "$DATABASE" -v ON_ERROR_STOP=1 -At "$@"; }

# 4. Restore, streamed, with owners and grants. Roles are cluster-wide and not
# in a pg_dump, so the service roles are created first (NOLOGIN: nothing logs
# in here). A dump naming any other role fails the restore, which is the point.
pg createdb -h 127.0.0.1 -U postgres "$DATABASE"
for svc in "${SERVICES[@]}"; do
  psql_drill -c "CREATE ROLE ${svc}_svc NOLOGIN" >/dev/null
done
log "restoring"
rclone cat "r2:$BUCKET/$dump" |
  age --decrypt --identity "$key" |
  pg pg_restore -h 127.0.0.1 -U postgres -d "$DATABASE" --exit-on-error --single-transaction

# 5. Ownership and isolation came back with the data.
present=0
for svc in "${SERVICES[@]}"; do
  owner="$(psql_drill -c "SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = '$svc'")"
  [[ -n $owner ]] || continue
  present=$((present + 1))
  [[ $owner == "${svc}_svc" ]] || die "schema $svc is owned by $owner, not ${svc}_svc"
  for other in "${SERVICES[@]}"; do
    [[ $other == "$svc" ]] && continue
    leak="$(psql_drill -c "SELECT has_schema_privilege('${other}_svc', '$svc', 'USAGE')")"
    [[ $leak == f ]] || die "${other}_svc can use schema $svc"
  done
done
psql_drill -c "CREATE ROLE drill_probe NOLOGIN" >/dev/null
[[ "$(psql_drill -c "SELECT has_schema_privilege('drill_probe', 'public', 'CREATE')")" == f ]] ||
  die "any role may CREATE in public"
[[ "$(psql_drill -c "SELECT count(*) FROM pg_extension WHERE extname = 'pg_trgm'")" == 1 ]] ||
  die "pg_trgm did not come back"
log "grants: $present service schema(s) owned by their roles, isolated; public closed; pg_trgm present"

# 6. Exact row counts per table.
counts="$(pg psql -h 127.0.0.1 -U postgres -d "$DATABASE" -v ON_ERROR_STOP=1 -At -F $'\t' -c "
  SELECT table_schema || '.' || table_name,
         (xpath('/row/c/text()', query_to_xml(
            format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name),
            false, true, '')))[1]::text
  FROM information_schema.tables
  WHERE table_type = 'BASE TABLE'
    AND table_schema NOT IN ('pg_catalog', 'information_schema')
  ORDER BY 1")"
if [[ -z $counts ]]; then
  $allow_empty || die "the restore produced no tables (pass --allow-empty for a drill before any migration)"
  log "restore drill passed with no tables (--allow-empty): $dump"
  exit 0
fi
((present > 0)) || die "tables came back but no service schema did"
printf 'table\trows\n%s\n' "$counts" | column -t -s $'\t'
log "restore drill passed: $(wc -l <<<"$counts") tables from $dump"
