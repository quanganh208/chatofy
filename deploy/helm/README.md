# Helm charts for the split services

Charts for running the split API on k3s. Nothing here is deployed yet: prod
still runs the monolith on compose, and CI (`.github/workflows/helm.yml`) only
lints, renders and validates these charts.

| Path                          | What it is                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `chatofy-service/`            | One service: a Deployment, its ClusterIP Service and, for a schema owner, a migrate hook Job. Installed once per service.       |
| `values/<svc>.yaml`           | Per-service values: identity, workspace, billing, conference, realtime-translate, web, local-stt, local-tts.                    |
| `chatofy-routing/`            | Traefik IngressRoutes and Middleware, the ingress NetworkPolicies, and the HelmChartConfig that sets Traefik's trusted proxies. |
| `check-rendered-manifests.sh` | Renders everything and asserts the invariants below; also proves the charts' own guards refuse bad values.                      |

## Install

The image tag is a commit SHA from `images.yml` (`ghcr.io/quanganh208/chatofy-<svc>:<sha>`);
`latest` and an empty tag are refused.

```bash
helm upgrade --install identity deploy/helm/chatofy-service -n chatofy \
  -f deploy/helm/values/identity.yaml --set image.tag=<sha>
helm upgrade --install chatofy-routing deploy/helm/chatofy-routing -n chatofy
```

Release order: billing, identity, workspace, conference, web, then local-stt,
local-tts and realtime-translate. The routing chart writes
`kube-system/traefik`'s HelmChartConfig, so it needs cluster-admin; set
`traefik.manageConfig=false` for a namespace-scoped install.

## What the charts enforce

- **Routing.** One explicit rule per public prefix, plus the exact `Path('/')`
  for the root meta route. No `PathPrefix('/')` and no host-wide rule to an API
  service: an unlisted path is Traefik's 404, so `/internal`, `/docs` and any
  future route are unreachable until listed. A highest-priority rule also
  catches `internal` as a path segment in any case, with `/`, `\`, `%2F` or
  `%5C` around it, and rewrites it to a path no service serves (404). The
  chart refuses a `/` prefix or a prefix containing `internal`.
- **Signing key.** Only identity may set `jwtSigning.enabled`; it reads
  `AUTH_JWT_PRIVATE_KEY` and `AUTH_JWT_SECRET` from `identity-jwt-signing`, a
  Secret no other release names. The others verify tokens through identity's JWKS.
- **Secrets stay out of values.** `env` refuses `*DATABASE_URL`,
  `INTERNAL_TOKEN_*`, `AUTH_JWT_*` keys, `AUTH_SECRET` and `REDIS_URL`; those live in
  `<svc>-env`. No release gets `DATABASE_URL`.
- **Socket services.** `socketService: true` (conference, realtime-translate)
  forces one replica and `Recreate`: the revoke consumer group delivers each
  event to one consumer, so a second pod would keep sockets open after a revoke.
- **Probes and limits.** Startup, liveness and readiness probes on `/health`
  (`/login` for web, `/healthz` for speech); Kubernetes ignores the images'
  Docker `HEALTHCHECK`. Every container has CPU and memory requests and limits.
- **Placement.** Nodes carry `site=cloud` or `site=onprem`, and the desktop
  is tainted `site=onprem:NoSchedule`. Cloud services select `site=cloud`.
  realtime-translate and the speech sidecars select `site=onprem` and tolerate
  the taint. That is how the realtime-translate contradiction is resolved: the
  taint stays, and realtime-translate tolerates it like the speech pods do.
- **Migrations.** identity, workspace, billing and conference run
  `chatofy-migrate` (same tag as the service) as a `pre-install,pre-upgrade`
  hook with `SERVICE` and `<SVC>_DATABASE_URL`. A failed migration fails the
  upgrade and leaves the running pods alone.
- **Network.** Each service's port admits Traefik (kube-system) plus the callers its
  internal routes allow: identity gets workspace, billing, conference and
  realtime-translate, and billing gets workspace, conference and
  realtime-translate. `/internal` shares the port, so the token and the
  routing protect the path. The speech sidecars admit realtime-translate only.
  Pods carry `chatofy.db-client` (the four schema owners and their migrate
  jobs) and `chatofy.redis-client` (the five API services) for the infra
  chart's Postgres and Redis policies.

## Secrets

Created out of band from env files outside the repo, one per Secret, then
`kubectl -n chatofy create secret generic <name> --from-env-file=<file>`.
Generate every value per environment and never reuse prod's. Each internal
token must be at least 32 characters, and a caller's token must be the same
value everywhere it appears. Key meanings are in
[`docs/environment-variables.md`](../../docs/environment-variables.md).

| Secret                   | Keys                                                                                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `identity-jwt-signing`   | `AUTH_JWT_PRIVATE_KEY`, `AUTH_JWT_SECRET`                                                                                                                                                                                                                                 |
| `identity-env`           | `IDENTITY_DATABASE_URL`, `REDIS_URL`, `INTERNAL_TOKEN_{WORKSPACE,BILLING,CONFERENCE,REALTIME_TRANSLATE}`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_MOBILE_IDS`, `SMTP_{HOST,PORT,USER,PASS}`, `MAIL_FROM`, `R2_{ACCOUNT_ID,ACCESS_KEY_ID,SECRET_ACCESS_KEY,BUCKET,PUBLIC_BASE_URL}` |
| `workspace-env`          | `WORKSPACE_DATABASE_URL`, `REDIS_URL`, `INTERNAL_TOKEN_WORKSPACE`, `SMTP_*`, `MAIL_FROM`, `R2_*`, `AI_SUMMARIZATION_PROVIDER`, `GEMINI_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `COMMAND_CODE_API_KEY`                                                                      |
| `billing-env`            | `BILLING_DATABASE_URL`, `REDIS_URL`, `INTERNAL_TOKEN_{BILLING,WORKSPACE,CONFERENCE,REALTIME_TRANSLATE}`, `BILLING_CHECKOUT_ALLOWLIST`, `POLAR_*`, `SEPAY_*`                                                                                                               |
| `conference-env`         | `CONFERENCE_DATABASE_URL`, `REDIS_URL`, `INTERNAL_TOKEN_CONFERENCE`, `CLOUDFLARE_REALTIME_APP_{ID,SECRET}`, `CLOUDFLARE_TURN_KEY_{ID,API_TOKEN}`, `AI_TRANSLATION_PROVIDER`, `AI_SUMMARIZATION_PROVIDER` and provider keys                                                |
| `realtime-translate-env` | `REDIS_URL`, `INTERNAL_TOKEN_REALTIME_TRANSLATE`, `AI_TRANSLATION_PROVIDER` and provider keys                                                                                                                                                                             |
| `web-env`                | `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`                                                                                                                                                                                                                     |

Every `<SVC>_DATABASE_URL` carries `?schema=<svc>`. The migrate job's Prisma
config refuses a URL without it.

## Before the first install

- `TRUST_PROXY_HOPS` is `2` in the values (cloudflared, then Traefik). Measure
  it from two distinct source IPs before relying on it. A wrong count puts every
  client in identity's single auth-throttle bucket.
- The env schema still requires `AUTH_JWT_SECRET` (and, until that change
  lands, `DATABASE_URL`) in every split service. A non-identity service cannot
  boot without one until the schema makes them optional for split mains.
- The `chatofy-migrate` and `chatofy-web` images must be published before
  their releases can pull them.
- k3s's network-policy controller has to let kubelet probes reach the pods.
  Confirm this on the cluster before applying the routing chart's policies.

## Checking locally

```bash
deploy/helm/check-rendered-manifests.sh            # needs helm, python3 + PyYAML
```

CI runs the same check, `helm lint --strict` per values file, and kubeconform.
It pins the tool versions and the CRD schema commit in `.github/workflows/helm.yml`.
