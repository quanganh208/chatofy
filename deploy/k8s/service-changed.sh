#!/usr/bin/env bash
# Decides whether one release must be rolled out to move it from the commit it
# runs to a target commit:
#
#   deploy/k8s/service-changed.sh <svc> <deployed-sha> <target-sha>
#
# Prints one word on stdout and exits 0:
#   changed         an input of <svc>'s image or release differs between the two
#                   commits, or the deployed commit is unknown here;
#   unchanged       nothing <svc> is built or configured from differs;
#   newer-deployed  the target is an ancestor of what runs, so rolling out
#                   would move the service backwards (a later deploy, or a
#                   by-hand rollback, already got there). Never auto-deployed.
# Exits 2 on bad arguments or a target this checkout cannot resolve.
#
# The diff is against the DEPLOYED commit, not the target's parent: a CI or
# Images run that was cancelled or failed never deploys, so the next one to
# succeed must carry every change since what actually runs.
#
# Inputs per release, from what images.yml builds each image from and what the
# chart renders it with. Every release reads deploy/helm/chatofy-service, its
# own deploy/helm/values/<svc>.yaml and its prod overlay
# deploy/helm/values/prod/<svc>.yaml (for either target: a staging rollout of
# a prod-only change is harmless, and a missed prod one is not). Beyond that:
#   API service <svc>  all of apps/api except the other services' own source
#                      (apps/api/src/services/<other>) and Prisma chains
#                      (apps/api/prisma/<other>), so a shared lib, the
#                      Dockerfile, package.json or the monolith schema reaches
#                      all five; the workspace packages apps/api depends on;
#                      the repo-wide build inputs. Not deploy/db-split: images.yml
#                      checks the migrate image against it, but no image
#                      contains it, and the operator applies it by hand.
#   web                apps/web, the workspace packages it depends on, the
#                      repo-wide build inputs.
#   local-stt/-tts     services/<svc> only (built from that directory alone).
# The repo-wide build inputs are images.yml's shared list: the root manifests
# and lockfile, .npmrc, .dockerignore, the manifest-publishing script and
# images.yml itself.
set -euo pipefail

readonly API_SERVICES=(identity workspace billing conference realtime-translate)
readonly SHARED=(package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc .dockerignore
  scripts/publish-image-manifest.sh .github/workflows/images.yml)
# The @chatofy/* packages in apps/api/package.json and apps/web/package.json.
readonly API_PACKAGES=(packages/ai-providers packages/api-client packages/config packages/i18n packages/types)
readonly WEB_PACKAGES=(packages/api-client packages/config packages/i18n packages/realtime-client
  packages/types packages/ui)

usage() {
  echo "usage: $0 <identity|workspace|billing|conference|realtime-translate|web|local-stt|local-tts> <deployed-sha> <target-sha>" >&2
  exit 2
}
[[ $# -eq 3 ]] || usage
svc=$1 deployed=$2 target=$3

common=(deploy/helm/chatofy-service "deploy/helm/values/$svc.yaml" "deploy/helm/values/prod/$svc.yaml")
case $svc in
  identity | workspace | billing | conference | realtime-translate)
    paths=("${common[@]}" "${SHARED[@]}" "${API_PACKAGES[@]}" apps/api)
    for other in "${API_SERVICES[@]}"; do
      [[ $other == "$svc" ]] && continue
      paths+=(":(exclude)apps/api/src/services/$other" ":(exclude)apps/api/prisma/$other")
    done
    ;;
  web) paths=("${common[@]}" "${SHARED[@]}" "${WEB_PACKAGES[@]}" apps/web) ;;
  local-stt | local-tts) paths=("${common[@]}" "services/$svc") ;;
  *) usage ;;
esac

[[ $target =~ ^[0-9a-f]{40}$ ]] || { echo "target must be a full commit SHA, got '$target'" >&2; exit 2; }
git cat-file -e "$target^{commit}" 2>/dev/null || { echo "target $target is not in this checkout" >&2; exit 2; }

if [[ ! $deployed =~ ^[0-9a-f]{7,40}$ ]] || ! git cat-file -e "$deployed^{commit}" 2>/dev/null; then
  echo "$svc: deployed commit '$deployed' is unknown here; rolling out" >&2
  echo changed
  exit 0
fi
deployed=$(git rev-parse "$deployed^{commit}")

if [[ $deployed == "$target" ]]; then
  echo unchanged
elif git merge-base --is-ancestor "$target" "$deployed"; then
  echo newer-deployed
elif git diff --quiet --no-renames "$deployed" "$target" -- "${paths[@]}"; then
  echo unchanged
else
  echo changed
fi
