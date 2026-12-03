# shellcheck shell=bash disable=SC2034 # sourced: the variables are the callers'
# Shared logging and kube context for the cutover scripts that remain
# (resolve-baselines.sh). Sourced, never run.
#
# Environment: KUBECONFIG [~/.kube/chatofy-k3s.yaml], NAMESPACE [chatofy].

export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/chatofy-k3s.yaml}"
readonly CUTOVER_NAMESPACE="${NAMESPACE:-chatofy}"

log() { printf '%s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}
