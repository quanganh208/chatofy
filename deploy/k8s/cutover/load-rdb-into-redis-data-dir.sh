#!/bin/sh
# The in-pod half of copy-redis-rdb.sh. Runs INSIDE a short-lived pod (or, in
# the rehearsal, a container) that uses the cluster Redis's own image and
# mounts its data volume at /data, with that Redis stopped. POSIX sh: the
# alpine image has busybox, not bash. Fed on stdin:
#
#   kubectl exec -i <pod> -- env MAXMEMORY=256mb MAXMEMORY_POLICY=noeviction sh -s \
#     < load-rdb-into-redis-data-dir.sh
#
# Expects /data/incoming.rdb. It:
#   1. moves whatever /data held (an AOF, an old dump.rdb) into
#      /data/replaced-<stamp>/ rather than deleting it;
#   2. starts redis-server on 127.0.0.1 with --appendonly no, so the RDB is
#      what loads (with appendonly yes and an AOF directory present, Redis
#      would load the AOF and ignore the RDB);
#   3. waits for the load, then CONFIG SET appendonly yes, which rewrites a
#      fresh AOF from the loaded data, and waits for that rewrite to succeed;
#   4. shuts the server down cleanly and prints `keys=<n>`.
# The StatefulSet then starts with --appendonly yes (the chart's fixed flag)
# and loads that AOF. Expiry is stored as an absolute time in both formats,
# so TTLs carry over.
set -eu

MAXMEMORY=${MAXMEMORY:-256mb}
MAXMEMORY_POLICY=${MAXMEMORY_POLICY:-noeviction}
PORT=6390
cd /data

fail() {
  echo "load: $*" >&2
  if [ -f /data/rdb-load.log ]; then tail -n 20 /data/rdb-load.log >&2; fi
  exit 1
}
cli() { redis-cli -h 127.0.0.1 -p "$PORT" "$@"; }
info_field() { cli INFO persistence | tr -d '\r' | sed -n "s/^$1://p"; }

[ -s incoming.rdb ] || fail "/data/incoming.rdb is missing or empty"
head -c 5 incoming.rdb | grep -q '^REDIS' || fail "/data/incoming.rdb is not an RDB file"
echo "load: $(redis-server --version | cut -d' ' -f1-3)"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
if [ -e appendonlydir ] || [ -e dump.rdb ]; then
  mkdir "replaced-$stamp"
  for f in appendonlydir dump.rdb; do
    if [ -e "$f" ]; then mv "$f" "replaced-$stamp/"; fi
  done
  echo "load: earlier data moved to /data/replaced-$stamp"
fi
mv incoming.rdb dump.rdb

rm -f rdb-load.log
redis-server --port "$PORT" --bind 127.0.0.1 --dir /data --dbfilename dump.rdb \
  --appendonly no --save '' --maxmemory "$MAXMEMORY" --maxmemory-policy "$MAXMEMORY_POLICY" \
  --logfile /data/rdb-load.log &
pid=$!

i=0
until cli PING 2>/dev/null | grep -q PONG; do
  kill -0 "$pid" 2>/dev/null || fail "redis-server exited while loading the RDB"
  i=$((i + 1))
  [ "$i" -le 240 ] || fail "redis-server did not answer within 120 s"
  sleep 0.5
done
i=0
while [ "$(info_field loading)" != 0 ]; do
  i=$((i + 1))
  [ "$i" -le 240 ] || fail "the RDB was still loading after 120 s"
  sleep 0.5
done
keys=$(cli DBSIZE)
echo "load: RDB loaded, $keys keys"

[ "$(cli CONFIG SET appendonly yes)" = OK ] || fail "CONFIG SET appendonly yes refused"
i=0
while :; do
  if [ "$(info_field aof_enabled)" = 1 ] && [ "$(info_field aof_rewrite_in_progress)" = 0 ] &&
    [ "$(info_field aof_rewrite_scheduled)" = 0 ] && [ -f appendonlydir/appendonly.aof.manifest ]; then
    break
  fi
  i=$((i + 1))
  [ "$i" -le 600 ] || fail "the AOF rewrite did not finish within 300 s"
  sleep 0.5
done
[ "$(info_field aof_last_bgrewrite_status)" = ok ] || fail "the AOF rewrite failed"
[ "$(cli DBSIZE)" = "$keys" ] || fail "the key count moved during the AOF rewrite"
echo "load: AOF rewritten from the loaded data"

# No save points (--save ''), so SHUTDOWN only flushes the AOF; dump.rdb stays
# the file that was copied in.
cli SHUTDOWN >/dev/null 2>&1 || true
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1))
  [ "$i" -le 60 ] || fail "redis-server did not shut down within 30 s"
  sleep 0.5
done
rm -f rdb-load.log
echo "keys=$keys"
