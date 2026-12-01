#!/usr/bin/env bash
# Cutover step 6: copies compose Redis (refresh-token families, sign-in codes,
# event streams) into the cluster Redis by RDB snapshot, so users stay signed
# in. Expiry travels as an absolute time inside the RDB.
#
#   deploy/k8s/cutover/copy-redis-rdb.sh [--dry-run]
#
#   1. compose Redis: SAVE, record DBSIZE and the TTL of three refresh-token
#      keys (rt:*), then `docker cp` dump.rdb out to $CUTOVER_DIR (mode 0600);
#   2. scale the cluster StatefulSet `redis` to 0;
#   3. start a short-lived pod that meets Pod Security `restricted` (uid 999,
#      no privilege escalation, all capabilities dropped, RuntimeDefault
#      seccomp, no service account token), with the StatefulSet's own image
#      and its PVC at /data;
#   4. stream the RDB in, check its sha256, and run
#      load-rdb-into-redis-data-dir.sh there: load with appendonly off,
#      CONFIG SET appendonly yes (a fresh AOF from the loaded data), clean
#      shutdown;
#   5. delete the pod, scale the StatefulSet back to 1. The chart already
#      starts Redis with --appendonly yes, so it loads that AOF and keeps
#      appending: the flag is persisted by the StatefulSet as it stands;
#   6. DBSIZE must equal compose's exactly (both read right after a full SCAN,
#      which reclaims keys already past their expiry), appendonly must read yes, and each
#      sampled key's TTL must have dropped by no more than the time elapsed.
#
# --dry-run reads both sides (versions, DBSIZE, the PVC) and prints the plan;
# it changes nothing.
#
# Refuses when compose's Redis is newer than the cluster's image: an RDB from a
# newer Redis may use a format the older one cannot read. Pin the chart's
# images.redis.tag to compose's version first. ALLOW_VERSION_SKEW=1 overrides,
# for a pair the rehearsal has proven compatible.
#
# Passwords: compose Redis has none (loopback only). If it ever gets one,
# export REDISCLI_AUTH before running; `docker exec -e REDISCLI_AUTH` passes it
# by name, never on a command line. The cluster side authenticates with the
# REDISCLI_AUTH the chart sets inside the pod from the redis-auth Secret, and
# the loader pod runs an unauthenticated server bound to its own loopback.
#
# Run with the writers stopped on both sides: compose api stopped (step 3 of
# the runbook) and the cluster services at 0 (step 5).
#
# Environment: KUBECONFIG, NAMESPACE [chatofy], COMPOSE_REDIS_CONTAINER
# [chatofy_prod_redis], REDIS_STATEFULSET [redis], REDIS_PVC [data-redis-0],
# CUTOVER_DIR (see cutover-common.sh), ALLOW_VERSION_SKEW [0].
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=deploy/k8s/cutover/cutover-common.sh
. "$here/cutover-common.sh"

dry_run=false
case ${1:-} in
  --dry-run) dry_run=true ;;
  '') ;;
  *) die "usage: $0 [--dry-run]" ;;
esac

readonly SOURCE=${COMPOSE_REDIS_CONTAINER:-chatofy_prod_redis}
readonly STS=${REDIS_STATEFULSET:-redis}
readonly PVC=${REDIS_PVC:-data-redis-0}
readonly NS=$CUTOVER_NAMESPACE
readonly CORE="$here/load-rdb-into-redis-data-dir.sh"
k() { kubectl -n "$NS" "$@"; }

for cmd in docker kubectl sha256sum; do
  command -v "$cmd" >/dev/null || die "$cmd is not installed"
done
[[ -r $CORE ]] || die "missing $CORE"

# Source: compose Redis, through docker exec (redis-cli inside the container).
src_cli() {
  if [[ -n ${REDISCLI_AUTH:-} ]]; then
    docker exec -e REDISCLI_AUTH "$SOURCE" redis-cli "$@"
  else
    docker exec "$SOURCE" redis-cli "$@"
  fi
}
# Target: the running StatefulSet pod; REDISCLI_AUTH is already in its env.
dst_cli() { k exec "$STS-0" -c redis -- redis-cli "$@"; }

# DBSIZE also counts keys whose expiry has passed but which Redis has not
# reclaimed yet (it expires lazily, plus a sampled sweep). An RDB load drops
# them, so a raw DBSIZE would differ for no real reason. A full SCAN expires
# every such key it visits; the count after it is the live keys.
live_keys_src() { src_cli --scan --count 1000 >/dev/null && src_cli DBSIZE | tr -d '\r'; }
live_keys_dst() { dst_cli --scan --count 1000 >/dev/null && dst_cli DBSIZE | tr -d '\r'; }

# newer_than <a> <b>: version a sorts after version b.
newer_than() { [[ $1 != "$2" && "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -n 1)" == "$1" ]]; }

# --- Preflight (read-only) ---------------------------------------------------
[[ "$(docker inspect "$SOURCE" --format '{{.State.Running}}' 2>/dev/null)" == true ]] ||
  die "$SOURCE is not running"
src_version=$(src_cli INFO server | tr -d '\r' | sed -n 's/^redis_version://p')
[[ -n $src_version ]] || die "cannot read $SOURCE's version (password? export REDISCLI_AUTH)"
src_keys=$(src_cli DBSIZE | tr -d '\r')
[[ $src_keys =~ ^[0-9]+$ ]] || die "cannot read $SOURCE's DBSIZE"

image=$(k get sts "$STS" -o jsonpath='{.spec.template.spec.containers[?(@.name=="redis")].image}') ||
  die "cannot read statefulset/$STS in $NS"
[[ -n $image ]] || die "statefulset/$STS has no redis container"
[[ $image =~ :([0-9]+\.[0-9]+\.[0-9]+) ]] || die "cannot read a version from the image tag $image"
dst_version=${BASH_REMATCH[1]}
pvc_phase=$(k get pvc "$PVC" -o jsonpath='{.status.phase}') || die "PVC $PVC not found in $NS"
[[ $pvc_phase == Bound ]] || die "PVC $PVC is $pvc_phase, not Bound"
replicas=$(k get sts "$STS" -o jsonpath='{.spec.replicas}')
maxmemory=$(k get sts "$STS" -o jsonpath='{.spec.template.spec.containers[?(@.name=="redis")].command}' |
  grep -o -- '--maxmemory [0-9a-z]*' | head -n 1 | cut -d' ' -f2 || true)
maxmemory=${maxmemory:-256mb}

log "source  $SOURCE: redis $src_version, $src_keys keys"
log "target  statefulset/$STS: $image (redis $dst_version), replicas $replicas, PVC $PVC Bound, maxmemory $maxmemory"
if newer_than "$src_version" "$dst_version"; then
  if [[ ${ALLOW_VERSION_SKEW:-0} == 1 ]]; then
    log "WARNING: compose runs redis $src_version, newer than the cluster's $dst_version (ALLOW_VERSION_SKEW=1)"
  else
    die "compose runs redis $src_version, newer than the cluster's $dst_version: pin images.redis.tag to $src_version first"
  fi
fi

if $dry_run; then
  if [[ $replicas != 0 ]]; then
    log "target  DBSIZE now: $(dst_cli DBSIZE 2>/dev/null || echo unreadable)"
  fi
  cat >&2 <<EOF
dry run, would:
  1. SAVE on $SOURCE and copy /data/dump.rdb to $CUTOVER_DIR/redis-<stamp>.rdb
  2. scale statefulset/$STS from $replicas to 0
  3. start pod redis-rdb-load-<stamp> ($image, uid 999, restricted) on PVC $PVC
  4. load the RDB with appendonly off, CONFIG SET appendonly yes, shut down
  5. delete the pod, scale statefulset/$STS to 1
  6. require live keys equal on both sides ($src_keys now) and TTLs carried over
EOF
  exit 0
fi

# --- 1. Snapshot compose Redis ----------------------------------------------
(umask 077 && mkdir -p "$CUTOVER_DIR")
stamp=$(date -u +%Y%m%dT%H%M%SZ)
rdb="$CUTOVER_DIR/redis-$stamp.rdb"
src_keys=$(live_keys_src)
[[ "$(src_cli SAVE | tr -d '\r')" == OK ]] || die "SAVE failed on $SOURCE"
saved_at=$(date -u +%s)
log "compose: SAVE ok, $src_keys keys"
mapfile -t sample < <(src_cli --scan --pattern 'rt:*' --count 1000 | head -n 3)
declare -A src_ttl=()
for key in "${sample[@]}"; do
  src_ttl[$key]=$(src_cli TTL "$key")
done
dir=$(src_cli CONFIG GET dir | tr -d '\r' | sed -n 2p)
file=$(src_cli CONFIG GET dbfilename | tr -d '\r' | sed -n 2p)
(umask 077 && docker cp "$SOURCE:$dir/$file" "$rdb") >/dev/null
chmod 600 "$rdb"
if [[ ! -s $rdb ]] || ! head -c 5 "$rdb" | grep -q '^REDIS'; then die "$rdb is not an RDB file"; fi
sum=$(sha256sum "$rdb" | cut -d' ' -f1)
log "compose: $rdb ($(du -h "$rdb" | cut -f1), RDB format $(head -c 9 "$rdb" | tail -c 4))"

# --- 2. Stop the cluster Redis ----------------------------------------------
log "cluster: scaling statefulset/$STS to 0"
k scale sts "$STS" --replicas=0 >/dev/null
k wait --for=delete "pod/$STS-0" --timeout=120s >/dev/null 2>&1 || true
[[ -z "$(k get pod "$STS-0" --ignore-not-found -o name)" ]] || die "pod $STS-0 is still there after 120 s"

# --- 3. The loader pod -------------------------------------------------------
pod="redis-rdb-load-$(tr '[:upper:]' '[:lower:]' <<<"$stamp")"
cleanup() { k delete pod "$pod" --ignore-not-found --wait=false >/dev/null 2>&1 || true; }
trap cleanup EXIT
k apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: $pod
  labels:
    app.kubernetes.io/name: redis-rdb-load
    app.kubernetes.io/part-of: chatofy
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  enableServiceLinks: false
  nodeSelector:
    site: cloud
  securityContext:
    runAsNonRoot: true
    runAsUser: 999
    runAsGroup: 999
    fsGroup: 999
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: loader
      image: $image
      command: ["sleep", "1800"]
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
      resources:
        requests:
          cpu: 50m
          memory: 128Mi
        limits:
          cpu: 500m
          memory: 512Mi
      volumeMounts:
        - name: data
          mountPath: /data
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: $PVC
EOF
k wait --for=condition=Ready "pod/$pod" --timeout=180s >/dev/null || die "$pod did not become Ready"

# --- 4. Load -----------------------------------------------------------------
# kubectl cp, not `kubectl exec -i ... cat > file`: on this cluster an exec
# whose own process is the cat (or dd) that reads stdin receives 0 bytes,
# every time, over WebSocket and SPDY alike; the rehearsal caught it. cp
# keeps the file's 0600 mode, and the sha256 below is still the guard.
k cp "$rdb" "$pod:/data/incoming.rdb" >/dev/null
remote_sum=$(k exec "$pod" -- sha256sum /data/incoming.rdb | cut -d' ' -f1)
[[ $remote_sum == "$sum" ]] || die "the RDB arrived corrupted (sha256 differs)"
out=$(k exec -i "$pod" -- env MAXMEMORY="$maxmemory" MAXMEMORY_POLICY=noeviction sh -s <"$CORE") ||
  die "loading the RDB failed: $out"
printf '%s\n' "$out" | grep '^load:' >&2 || true
loaded=$(sed -n 's/^keys=//p' <<<"$out")
[[ $loaded =~ ^[0-9]+$ ]] || die "the loader reported no key count: $out"
# Keys may expire between the SAVE and the load, on both sides alike; the
# exact comparison is the live one in step 6.
log "loader: $loaded keys loaded; compose had $src_keys live at the SAVE"

# --- 5. Back to the StatefulSet ---------------------------------------------
cleanup
k wait --for=delete "pod/$pod" --timeout=60s >/dev/null 2>&1 || true
trap - EXIT
log "cluster: scaling statefulset/$STS to 1"
k scale sts "$STS" --replicas=1 >/dev/null
k rollout status "sts/$STS" --timeout=180s >/dev/null || die "statefulset/$STS did not become ready"

# --- 6. Checks ---------------------------------------------------------------
# Live keys on both sides, taken back to back. A key expiring between the two
# reads would differ by one for a reason that is not a loss; retry such a race
# twice before calling it a difference.
for attempt in 1 2 3; do
  src_keys=$(live_keys_src)
  dst_keys=$(live_keys_dst)
  [[ $src_keys != "$dst_keys" ]] || break
  ((attempt == 3)) || sleep 1
done
aof=$(dst_cli CONFIG GET appendonly | sed -n 2p)
elapsed=$(($(date -u +%s) - saved_at))
printf '%-28s %s\n' "live keys compose / cluster" "$src_keys / $dst_keys"
printf '%-28s %s\n' "cluster appendonly" "$aof"
failed=0
[[ $dst_keys == "$src_keys" ]] || failed=1
[[ $aof == yes ]] || failed=1
for key in "${sample[@]}"; do
  before=${src_ttl[$key]}
  after=$(dst_cli TTL "$key")
  # Key names are hashes of refresh tokens: show a prefix only.
  [[ $before =~ ^-?[0-9]+$ && $after =~ ^-?[0-9]+$ ]] || die "TTL of ${key:0:11}... unreadable"
  if ((before == -1 && after == -1)) ||
    ((before > 0 && after > 0 && after <= before && before - after <= elapsed + 5)); then
    printf '%-28s %s\n' "TTL ${key:0:11}..." "$before s -> $after s (${elapsed} s elapsed) ok"
  else
    printf '%-28s %s\n' "TTL ${key:0:11}..." "$before s -> $after s (${elapsed} s elapsed) WRONG"
    failed=1
  fi
done
((${#sample[@]} > 0)) || log "no rt:* keys in compose: TTL spot-check skipped"
((failed == 0)) || die "the copy does not match; the RDB is kept at $rdb"
log "redis copied: $dst_keys keys, AOF on; RDB kept at $rdb"
