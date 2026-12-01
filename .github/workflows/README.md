# GitHub Actions Workflows

## Current workflows

| File                     | Purpose                                                                        |
| ------------------------ | ------------------------------------------------------------------------------ |
| `ci.yml`                 | Lint, typecheck, test, build and the gate jobs. On every PR and push to `main` |
| `images.yml`             | Builds the service, migrate and web images; publishes them on `main`           |
| `deploy-k8s.yml`         | Rolls changed services out to k3s (`DEPLOY_TARGET`) after CI and Images pass   |
| `helm.yml`               | Lints and renders the Helm charts and checks the rendered manifests            |
| `extension-release.yml`  | Packages and publishes the browser extension after CI succeeds on `main`       |
| `main-failure-alert.yml` | Opens an issue when CI fails on `main`, and closes it when main is green again |

Job lists live in the files themselves, so this table stays a map rather than a
copy that drifts.

## Two triggers worth knowing

`deploy-k8s.yml`, `extension-release.yml` and `main-failure-alert.yml` react to
CI with `workflow_run` instead of `on: push`. A push trigger would start in parallel with CI and could
act on a run that has not finished — which reads like a gate and is not one.
All three match CI by its `name:` field, not its filename, so renaming CI
silently stops them firing with no error anywhere.

## Notes

- `ci.yml` sets `concurrency` with `cancel-in-progress: true`, so a new push to
  the same ref cancels the run it replaces. `deploy-k8s.yml` deliberately does
  the opposite: a rollout never cancels, because it can be sitting between the
  schema backup and the migrate hook, which is exactly when killing it hurts.
- Path selection lives inside `ci.yml`, per job (`Detect changes` plus an `if:` on
  each job; map in `scripts/ci-changed-jobs.mjs`). Never add a workflow-level
  `paths`/`paths-ignore`: every CI job is a required check and would sit pending,
  and on a docs-only merge `deploy-k8s.yml` and `main-failure-alert.yml` would
  never see a run.
- Never add `schedule:` to CI. `deploy-k8s.yml` accepts any successful CI run on
  `main` from this repository, so every scheduled tick would start a rollout.
- Turborepo remote caching is not wired up (CI reports "Remote caching
  disabled"). `TURBO_TOKEN` + `TURBO_TEAM` would turn it on and cut build time.
