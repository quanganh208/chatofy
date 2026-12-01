# shellcheck shell=bash
# Shared by the staging acceptance drills; sourced, never run.
#
# Every drill talks to the STAGING cluster and hostnames only. The two
# hostnames below are the only ones accepted; a production host
# (chatofy-api.*, chatofy.*) or anything else is refused before a request is
# made. Override with STAGING_API / STAGING_WEB only to the same values.
#
# Environment (defaults in brackets):
#   KUBECONFIG   [~/.kube/chatofy-k3s.yaml]  the k3s cluster, never compose prod
#   STAGING_API  [https://chatofy-next-api.quanganh208.dev]
#   STAGING_WEB  [https://chatofy-next.quanganh208.dev]
#   DRILL_DIR    [a fresh mktemp dir]  scratch for account files and outputs

set -euo pipefail

readonly DRILL_NS=chatofy
DRILLS_HOME=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$DRILLS_HOME/../../.." && pwd)
readonly DRILLS_HOME REPO_ROOT
readonly ALLOWED_API=https://chatofy-next-api.quanganh208.dev
readonly ALLOWED_WEB=https://chatofy-next.quanganh208.dev

# Under sudo the kubeconfig is still the invoking user's.
drill_home=$HOME
if [[ -n ${SUDO_USER:-} && $SUDO_USER != root ]]; then
  drill_home=$(getent passwd "$SUDO_USER" | cut -d: -f6)
fi
export KUBECONFIG=${KUBECONFIG:-$drill_home/.kube/chatofy-k3s.yaml}

# sudo's secure_path drops the owner's nvm Node, which the TypeScript helpers
# need. Put the owner's newest nvm Node back on PATH (DRILL_NODE_BIN overrides).
if [[ $drill_home != "$HOME" || -z $(command -v npx) ]]; then
  drill_node_bin=${DRILL_NODE_BIN:-}
  if [[ -z $drill_node_bin ]]; then
    for d in "$drill_home"/.nvm/versions/node/*/bin; do
      [[ -x $d/npx ]] && drill_node_bin=$d
    done
  fi
  [[ -n $drill_node_bin ]] && PATH=$drill_node_bin:$PATH && export PATH
fi
export HELM_DRIVER=${HELM_DRIVER:-configmap}

drill_log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
drill_die() { printf 'error: %s\n' "$*" >&2; exit 2; }

# Refuses anything but the two staging origins. Production hosts are named in
# the message so a mistaken override is obvious.
drill_require_staging_url() {
  local url=${1%/}
  case $url in
    *://chatofy-api.* | *://chatofy.*)
      drill_die "refusing production host '$url'; drills run against staging only" ;;
    "$ALLOWED_API" | "$ALLOWED_WEB") ;;
    *) drill_die "refusing '$url'; only $ALLOWED_API and $ALLOWED_WEB are allowed" ;;
  esac
}

STAGING_API=${STAGING_API:-$ALLOWED_API}
STAGING_WEB=${STAGING_WEB:-$ALLOWED_WEB}
STAGING_API=${STAGING_API%/}
STAGING_WEB=${STAGING_WEB%/}
drill_require_staging_url "$STAGING_API"
drill_require_staging_url "$STAGING_WEB"
[[ $STAGING_API == "$ALLOWED_API" && $STAGING_WEB == "$ALLOWED_WEB" ]] \
  || drill_die "STAGING_API must be the API origin and STAGING_WEB the web origin"
export STAGING_API STAGING_WEB

# The cluster must be the staging k3s one: its cloud node is named
# chatofy-cloud. Compose prod has no Kubernetes API, so this also stops a
# KUBECONFIG pointed somewhere unexpected.
drill_require_cluster() {
  command -v kubectl >/dev/null || drill_die "kubectl is not installed"
  kubectl get node chatofy-cloud >/dev/null 2>&1 \
    || drill_die "KUBECONFIG=$KUBECONFIG does not reach the staging cluster (no node chatofy-cloud)"
}

k() { kubectl -n "$DRILL_NS" "$@"; }

# Only a directory this script created is deleted at the end; a DRILL_DIR the
# caller supplies (sudo -E carries it over) is kept, so cleanup as root can
# never remove a directory it did not make.
drill_dir_owned=
if [[ -z ${DRILL_DIR:-} ]]; then
  DRILL_DIR=$(mktemp -d -t chatofy-drill.XXXXXX)
  drill_dir_owned=1
fi
chmod 700 "$DRILL_DIR"
export DRILL_DIR

# Pass/fail bookkeeping. A drill ends with drill_finish, which exits 1 if any
# check failed.
DRILL_FAILS=0
drill_pass() { printf 'PASS  %s\n' "$*"; }
drill_fail() { printf 'FAIL  %s\n' "$*"; DRILL_FAILS=$((DRILL_FAILS + 1)); }
drill_note() { printf 'NOTE  %s\n' "$*"; }
drill_expect() { # <name> <want> <got>
  if [[ $3 == "$2" ]]; then drill_pass "$1: $3"; else drill_fail "$1: got '$3', want '$2'"; fi
}
drill_finish() {
  if ((DRILL_FAILS > 0)); then
    echo "$DRILL_FAILS check(s) failed"
    exit 1
  fi
  echo "all checks passed"
}

# Runs a drill TypeScript helper with tsx from the repo root.
drill_tsx() { (cd "$REPO_ROOT" && npx --no-install tsx "$@"); }

# Creates a verified throwaway account and writes its credentials (mode 0600)
# to <file>: register -> mail in Mailpit -> verify -> login.
drill_throwaway_account() {
  drill_tsx "$DRILLS_HOME/drill-account.mts" --api "$STAGING_API" --out "$1"
}

# json_field <file> <jq-path>: one field of the account file, never echoed.
json_field() { jq -er "$2" "$1"; }

# Writes a curl header file carrying the bearer token, so the token never
# appears in argv.
drill_auth_header_file() { # <account-file> <out-file>
  (umask 077 && printf 'Authorization: Bearer %s\n' "$(json_field "$1" .accessToken)" >"$2")
}

# Status of a WebSocket upgrade, offering the token as the subprotocol the
# clients use. 101 means upgraded; curl then waits out --max-time, which is
# fine for a status probe.
drill_ws_upgrade_status() { # <path> <account-file>
  local hdr="$DRILL_DIR/ws-upgrade-headers"
  (umask 077 && {
    printf 'Connection: Upgrade\nUpgrade: websocket\nSec-WebSocket-Version: 13\n'
    printf 'Sec-WebSocket-Key: %s\n' "$(head -c 16 /dev/urandom | base64)"
    printf 'Sec-WebSocket-Protocol: chatofy-v1, %s\n' "$(json_field "$2" .accessToken)"
  } >"$hdr")
  curl -s -o /dev/null --http1.1 --max-time 5 -w '%{http_code}' -H "@$hdr" "$STAGING_API$1" || true
}

# Remembers a deployment's replica count and restores it on exit, failure
# included, then waits for it to be Ready again.
DRILL_RESTORE=()
drill_restore_all() {
  local entry name replicas
  for entry in "${DRILL_RESTORE[@]}"; do
    name=${entry%%=*}
    replicas=${entry#*=}
    drill_log "restoring deploy/$name to $replicas replica(s)"
    k scale "deploy/$name" --replicas="$replicas" >/dev/null || drill_log "could not scale deploy/$name back"
    k rollout status "deploy/$name" --timeout=300s >/dev/null || drill_log "deploy/$name is not Ready after 300 s"
  done
  DRILL_RESTORE=()
}
drill_scale_to_zero() { # <deployment>
  local replicas
  replicas=$(k get "deploy/$1" -o jsonpath='{.spec.replicas}')
  [[ $replicas =~ ^[1-9][0-9]*$ ]] || drill_die "deploy/$1 has $replicas replicas; expected at least 1 before a drill"
  DRILL_RESTORE+=("$1=$replicas")
  drill_log "scaling deploy/$1 from $replicas to 0"
  k scale "deploy/$1" --replicas=0 >/dev/null
  k wait --for=delete pod -l "app.kubernetes.io/name=$1" --timeout=120s >/dev/null 2>&1 || true
}

# The EXIT trap every drill installs: put scaled deployments back first, then
# delete the scratch dir, which holds the throwaway account's tokens.
drill_cleanup() {
  drill_restore_all
  [[ -n ${DRILL_KEEP:-} || -z $drill_dir_owned ]] || rm -rf "$DRILL_DIR"
}

# For the drills that act on the desktop node itself: they must run as root
# (sudo) and print what they will do before doing it.
drill_require_root() {
  if [[ $(id -u) -ne 0 ]]; then
    echo "This drill must run as root. Re-run it with: sudo -E $0" >&2
    exit 2
  fi
}
