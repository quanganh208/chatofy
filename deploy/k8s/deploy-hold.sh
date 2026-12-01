#!/usr/bin/env bash
# Per-release deploy holds: a release that is held is skipped by every
# automatic run of .github/workflows/deploy-k8s.yml, so a rollback stays rolled
# back instead of being rolled forward again by the next green push to main.
#
#   deploy/k8s/deploy-hold.sh list               # "<svc><TAB><record>" lines
#   deploy/k8s/deploy-hold.sh get <svc>          # the record, or nothing
#   deploy/k8s/deploy-hold.sh set <svc> <note>   # hold it, with a note
#   deploy/k8s/deploy-hold.sh clear <svc>        # release it
#
# Holds are keys of the ConfigMap `deploy-holds` in the namespace (one key per
# release, the value a one-line record of who held it, when and why). What
# sets one: deploy/k8s/rollback-service.sh, and a by-hand dispatch of a commit
# other than main's tip. What clears one: a dispatch with release_hold=true,
# or `clear` here. The deployer kubeconfig is enough for all four commands.
#
# Environment: KUBECONFIG, NAMESPACE [chatofy]. Needs kubectl and jq.
set -euo pipefail

readonly CONFIGMAP=deploy-holds
namespace=${NAMESPACE:-chatofy}

usage() { echo "usage: $0 list | get <svc> | set <svc> <note> | clear <svc>" >&2; exit 2; }
valid_service() {
  case $1 in
    identity | workspace | billing | conference | realtime-translate | web | local-stt | local-tts) ;;
    *) echo "unknown service '$1'" >&2; exit 2 ;;
  esac
}
for cmd in kubectl jq; do
  command -v "$cmd" >/dev/null || { echo "$cmd is not installed" >&2; exit 2; }
done
k() { kubectl --request-timeout=20s -n "$namespace" "$@"; }

# The ConfigMap's data as JSON, {} when it does not exist yet. Any other
# error (no access, cluster unreachable) fails: an unreadable hold must never
# read as "not held".
holds_json() {
  local out
  if out=$(k get configmap "$CONFIGMAP" -o json 2>&1); then
    jq -c '.data // {}' <<<"$out"
  elif grep -q 'NotFound' <<<"$out"; then
    echo '{}'
  else
    echo "cannot read ConfigMap $namespace/$CONFIGMAP: $out" >&2
    exit 1
  fi
}

patch_key() {
  local svc=$1 value_json=$2
  k patch configmap "$CONFIGMAP" --type merge \
    -p "$(jq -nc --arg k "$svc" --argjson v "$value_json" '{data: {($k): $v}}')" >/dev/null
}

cmd=${1:-}
case $cmd in
  list)
    [[ $# -eq 1 ]] || usage
    holds_json | jq -r 'to_entries[] | "\(.key)\t\(.value)"'
    ;;
  get)
    [[ $# -eq 2 ]] || usage
    valid_service "$2"
    holds_json | jq -r --arg s "$2" '.[$s] // empty'
    ;;
  set)
    [[ $# -eq 3 ]] || usage
    valid_service "$2"
    # One line, printable, bounded: it is shown in workflow notices.
    note=$(printf '%s' "$3" | tr -c '[:print:]' ' ' | tr -s ' ' | cut -c1-300)
    record="$note (at $(date -u +%Y-%m-%dT%H:%MZ))"
    # Created on first use. If the get failed for another reason, the create
    # fails too, loudly.
    if ! k get configmap "$CONFIGMAP" -o name >/dev/null 2>&1; then
      k create configmap "$CONFIGMAP" >/dev/null
      k label configmap "$CONFIGMAP" app.kubernetes.io/part-of=chatofy app.kubernetes.io/name=deploy-holds >/dev/null
    fi
    patch_key "$2" "$(jq -nc --arg v "$record" '$v')"
    echo "held $2: $record"
    ;;
  clear)
    [[ $# -eq 2 ]] || usage
    valid_service "$2"
    if [[ $(holds_json | jq -r --arg s "$2" 'has($s)') == true ]]; then
      patch_key "$2" null
      echo "released $2"
    else
      echo "$2 was not held"
    fi
    ;;
  *) usage ;;
esac
