#!/usr/bin/env bash
# Tests deploy/k8s/service-changed.sh against a throwaway git repository whose
# commits each touch one kind of input, so every expectation below names the
# exact path that should (or should not) reach a release.
#
#   deploy/k8s/test-service-changed.sh
#
# Needs git only. Exit 0 when every case passes.
set -euo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/service-changed.sh"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"
git init -q -b main
git config user.email test@example.invalid
git config user.name test
git config commit.gpgsign false

# commit <label> <path>...: writes each path and records the commit as $label.
declare -A at
commit() {
  local label=$1 p; shift
  for p in "$@"; do
    mkdir -p "$(dirname "$p")"
    echo "$label" >>"$p"
  done
  git add -A
  git commit -q -m "$label"
  at[$label]=$(git rev-parse HEAD)
}

commit base apps/api/src/main.ts apps/web/app/page.tsx services/local-stt/app.py README.md
commit workspace-src apps/api/src/services/workspace/x.ts
commit billing-prisma apps/api/prisma/billing/schema.prisma
commit api-lib apps/api/src/libs/common/x.ts
commit web-only apps/web/app/page.tsx
commit ui-package packages/ui/src/button.tsx
commit types-package packages/types/src/index.ts
commit lockfile pnpm-lock.yaml
commit docs-only docs/x.md README.md
commit stt-only services/local-stt/app.py
commit chart deploy/helm/chatofy-service/templates/deployment.yaml
commit conference-values deploy/helm/values/conference.yaml
commit stt-prod-values deploy/helm/values/prod/local-stt.yaml
commit db-split deploy/db-split/01.sql
commit deploy-workflow .github/workflows/deploy-k8s.yml deploy/k8s/smoke-service.sh
git checkout -q -b side "${at[base]}"
commit side-branch apps/api/src/services/identity/y.ts
git checkout -q main

failures=0
expect() {
  local want=$1 svc=$2 from=$3 to=$4 got
  got=$("$script" "$svc" "$from" "$to" 2>/dev/null) || got="exit $?"
  if [[ $got == "$want" ]]; then
    echo "ok: $svc ${5:-} -> $got"
  else
    echo "FAIL: $svc ${5:-}: got '$got', expected '$want'" >&2
    failures=$((failures + 1))
  fi
}
# one <label>: the parent of that commit, so "$(one x)" to "${at[x]}" is x alone.
one() { git rev-parse "${at[$1]}~1"; }

all=(identity workspace billing conference realtime-translate web local-stt local-tts)
api=(identity workspace billing conference realtime-translate)

# One service's own source reaches that service only.
for s in "${all[@]}"; do
  want=unchanged; [[ $s == workspace ]] && want=changed
  expect "$want" "$s" "$(one workspace-src)" "${at[workspace-src]}" "workspace source"
done
for s in "${all[@]}"; do
  want=unchanged; [[ $s == billing ]] && want=changed
  expect "$want" "$s" "$(one billing-prisma)" "${at[billing-prisma]}" "billing prisma"
done
# Shared API code reaches every API service and nothing else.
for s in "${all[@]}"; do
  want=unchanged; [[ " ${api[*]} " == *" $s "* ]] && want=changed
  expect "$want" "$s" "$(one api-lib)" "${at[api-lib]}" "api lib"
  # packages/types is a dependency of web as well.
  [[ $s == web ]] && want=changed
  expect "$want" "$s" "$(one types-package)" "${at[types-package]}" "packages/types"
done
# Web inputs reach web only.
for s in "${all[@]}"; do
  want=unchanged; [[ $s == web ]] && want=changed
  expect "$want" "$s" "$(one web-only)" "${at[web-only]}" "apps/web"
  expect "$want" "$s" "$(one ui-package)" "${at[ui-package]}" "packages/ui"
done
# The lockfile reaches every image built with pnpm, not the speech sidecars.
for s in "${all[@]}"; do
  want=changed; [[ $s == local-* ]] && want=unchanged
  expect "$want" "$s" "$(one lockfile)" "${at[lockfile]}" "lockfile"
done
# Docs, the operator's db-split SQL and the deploy tooling itself reach nothing.
for s in "${all[@]}"; do
  expect unchanged "$s" "$(one db-split)" "${at[db-split]}" "deploy/db-split"
  expect unchanged "$s" "$(one docs-only)" "${at[docs-only]}" "docs"
  expect unchanged "$s" "$(one deploy-workflow)" "${at[deploy-workflow]}" "deploy workflow"
done
# A speech sidecar's directory reaches that sidecar only.
for s in "${all[@]}"; do
  want=unchanged; [[ $s == local-stt ]] && want=changed
  expect "$want" "$s" "$(one stt-only)" "${at[stt-only]}" "services/local-stt"
done
# The chart reaches every release; a values file or prod overlay only its own.
for s in "${all[@]}"; do
  expect changed "$s" "$(one chart)" "${at[chart]}" "chart"
  want=unchanged; [[ $s == conference ]] && want=changed
  expect "$want" "$s" "$(one conference-values)" "${at[conference-values]}" "conference values"
  want=unchanged; [[ $s == local-stt ]] && want=changed
  expect "$want" "$s" "$(one stt-prod-values)" "${at[stt-prod-values]}" "local-stt prod overlay"
done
# A range of several commits: the deployed commit, not the target's parent.
head=$(git rev-parse HEAD)
expect changed workspace "${at[base]}" "$head" "base..head"
expect changed local-tts "${at[base]}" "$head" "base..head (chart)"
expect unchanged local-tts "${at[chart]}" "$head" "chart..head"
expect changed web "${at[web-only]}" "${at[ui-package]}" "web-only..ui-package"
expect unchanged web "${at[lockfile]}" "${at[stt-only]}" "lockfile..stt-only"
# Same commit, an older target, an unknown or malformed deployed commit.
expect unchanged identity "$head" "$head" "same commit"
expect newer-deployed identity "$head" "${at[api-lib]}" "target older than deployed"
expect changed identity 0123456789abcdef0123456789abcdef01234567 "$head" "unknown deployed"
expect changed identity '' "$head" "no deployed tag"
# A deployed commit on another line of history: diffed, not refused.
expect changed identity "${at[side-branch]}" "$head" "diverged, identity differs"
# Bad arguments.
expect "exit 2" nosuch "$head" "$head" "unknown service"
expect "exit 2" identity "$head" main "symbolic target"
expect "exit 2" identity "$head" 0123456789abcdef0123456789abcdef01234567 "target not here"

if ((failures > 0)); then
  echo "$failures case(s) failed" >&2
  exit 1
fi
echo "all service-changed cases passed"
