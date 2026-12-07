# Helm charts for the split services

Charts for running the split API on k3s, which is how production runs since
the cutover on 2026-12-01. `.github/workflows/deploy-k8s.yml` rolls them out;
CI (`.github/workflows/helm.yml`) lints, renders and validates them.

| Path                          | What it is                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chatofy-service/`            | One service: a Deployment, its ClusterIP Service and, for a schema owner, a migrate hook Job. Installed once per service.                          |
| `values/<svc>.yaml`           | Per-service values, which are prod's: identity, workspace, billing, conference, realtime-translate, web, local-stt, local-tts. See "Values" below. |
| `chatofy-routing/`            | Traefik IngressRoutes and Middleware, the ingress NetworkPolicies, and the HelmChartConfig that sets Traefik's trusted proxies.                    |
| `check-rendered-manifests.sh` | Renders everything and asserts the invariants below; also proves the charts' own guards refuse bad values.                                         |
| `chatofy-infra/`              | Postgres, Redis, the cloudflared connector, the six-hourly encrypted backup to R2, and the Postgres/Redis NetworkPolicies.                         |
| `check-infra-manifests.sh`    | Renders the infra chart with the routing chart and asserts the invariants in "The infra chart" below.                                              |
| `*.py`                        | The check's assertions, including the comparison with the API's split-env and internal-route tables.                                               |

## The infra chart

`chatofy-infra` is installed once, before the services, with a values file
kept outside the repo (`backup.ageRecipient` at least). Pass it on every
upgrade; the workflows never upgrade this chart. The k3s bootstrap that comes
before it is in [`../k3s/README.md`](../k3s/README.md).

- **Cloud node only.** Every pod selects `site=cloud` and tolerates nothing.
  This is not a value: Traefik's `trustedIPs` is the cloud node's pod CIDR, so
  cloudflared must run there.
- **cloudflared** carries `app.kubernetes.io/name=cloudflared`, the label the
  routing chart's kube-system policy admits to Traefik. The tunnel is
  remotely managed; its hostnames point at
  `http://traefik.kube-system.svc.cluster.local:80`. The infra chart never
  writes Traefik's HelmChartConfig; the routing chart owns it.
- **Postgres 16** (1 GiB, 20 GiB local-path) admits only `chatofy.db-client`
  pods; **Redis 8** (append-only, the `maxmemory` the retired compose stack ran with,
  512 MiB, password from a Secret) admits only `chatofy.redis-client` pods.
  Redis was pinned to the retired compose stack's version (8.10.1) so the RDB copied at the
  cutover would load.
- **Backup.** Every six hours (Asia/Ho_Chi_Minh), `pg_dump -Fc` streams into
  `age -r` and the ciphertext goes to the private `chatofy-db-backups` bucket
  with a bucket-scoped token; the newest 56 (two weeks) are kept. The decrypting key exists only
  on the operator's desktop (`deploy/k3s/restore-drill.sh`).
- **Secrets by reference.** The chart renders no Secret. Helm stores rendered
  manifests in its release record, and in `chatofy` that record is a ConfigMap
  (`HELM_DRIVER=configmap`), readable by anyone who can read ConfigMaps, the
  deployer included; never render a secret from this chart.
  [`chatofy-infra/secrets.example.yaml`](chatofy-infra/secrets.example.yaml)
  lists the four it reads, keys only.

## Install

The image tag is a commit SHA from `images.yml` (`ghcr.io/quanganh208/chatofy-<svc>:<sha>`);
`latest` and an empty tag are refused.

Every `helm` command against `chatofy` runs with `HELM_DRIVER=configmap`, the
first install and any rollback included. That keeps release records in
ConfigMaps, so the CD deployer (`deploy/k8s/deployer-rbac.yaml`) needs no
access to Secrets. A release installed with the default driver is invisible to
`.github/workflows/deploy-k8s.yml`. Rollouts after the first install and the
rollback runbook are in
[`docs/deployment-guide.md`](../../docs/deployment-guide.md#per-service-rollouts-deploy-k8syml).

```bash
export HELM_DRIVER=configmap
helm upgrade --install identity deploy/helm/chatofy-service -n chatofy \
  -f deploy/helm/values/identity.yaml --set image.tag=<sha> --timeout 10m
helm upgrade --install chatofy-routing deploy/helm/chatofy-routing -n chatofy
```

Always pass `--timeout 10m` to a service install or upgrade. Helm waits on the
migrate hook within that timeout (its default is 5m). The Job's own
`activeDeadlineSeconds` is 480 s, image pull included, so a stuck migration
fails as a Job with its logs kept, before Helm stops waiting.

Release order: billing, identity, workspace, conference, web, then local-stt,
local-tts and realtime-translate. The routing chart writes
`kube-system/traefik`'s HelmChartConfig and a NetworkPolicy in `kube-system`,
so it needs cluster-admin. For a namespace-scoped install, set both
`traefik.manageConfig=false` and `traefik.restrictWebEntrypoint=false`.

## What the charts enforce

- **Routing.** One explicit rule per public prefix, plus the exact `Path('/')`
  for the root meta route. No `PathPrefix('/')` and no host-wide rule to an API
  service: an unlisted path is Traefik's 404, so `/internal`, `/docs` and any
  future route are unreachable until listed. A highest-priority rule also
  catches `internal` as a path segment in any case, with `/`, `\`, `%2F` or
  `%5C` around it, and rewrites it to a path no service serves (404). The
  chart refuses a `/` prefix or a prefix containing `internal`.
- **Signing key.** Only identity may set `jwtSigning.enabled`; it reads
  `AUTH_JWT_PRIVATE_KEY` (EdDSA access tokens, the only algorithm) and
  `AUTH_JWT_SECRET` (verification and reset links) from `identity-jwt-signing`,
  a Secret no other release names. The others verify access tokens through
  identity's JWKS and hold neither key; a split service given `AUTH_JWT_SECRET`
  logs a warning, and the check script refuses a release that sets it.
- **Secrets stay out of values.** `env` refuses `*DATABASE_URL`,
  `INTERNAL_TOKEN_*`, `AUTH_JWT_*` keys, `AUTH_SECRET` and `REDIS_URL`; those live in
  `<svc>-env`. No release gets `DATABASE_URL`.
- **Required keys are named, not implied.** The keys a split service cannot
  run without are listed in `secretEnv`: `REDIS_URL`, its `<SVC>_DATABASE_URL`
  and its `INTERNAL_TOKEN_*`. Each is read with a `secretKeyRef`, not
  `envFrom`, so a key missing from the Secret stops the pod
  (`CreateContainerConfigError`). Otherwise it would boot on a default:
  `REDIS_URL` unset means `redis://localhost:6379`, which silently drops
  revokes and events. The check compares each service's env names with
  `SPLIT_REQUIREMENTS` in `apps/api/src/libs/common/config/require-split-env.ts`,
  parsed from the source.
- **Socket services.** `socketService: true` (conference, realtime-translate)
  forces one replica and `Recreate`: the revoke consumer group delivers each
  event to one consumer, so a second pod would keep sockets open after a revoke.
- **Probes and limits.** Startup, liveness and readiness probes on `/health`
  (`/login` for web, `/healthz` for speech); Kubernetes ignores the images'
  Docker `HEALTHCHECK`. Every container has CPU and memory requests and limits,
  except that the speech sidecars (local-stt, local-tts) may carry a CPU limit
  only as Guaranteed QoS, with requests equal to limits for CPU and memory.
  A 4-CPU CFS quota throttled their onnx threads (`values/local-stt.yaml`), so
  the values set the Guaranteed pair (see "Speech QoS in prod"). A lone CPU
  limit is refused, and their memory limit stays.
- **Placement.** Nodes carry `site=cloud` or `site=onprem`, and the desktop
  is tainted `site=onprem:NoSchedule`. Cloud services select `site=cloud`.
  realtime-translate and the speech sidecars select `site=onprem` and tolerate
  the taint. That is how the realtime-translate contradiction is resolved: the
  taint stays, and realtime-translate tolerates it like the speech pods do.
- **Migrations.** identity, workspace, billing and conference run
  `chatofy-migrate` (same tag as the service) as a `pre-install,pre-upgrade`
  hook with `SERVICE` and `<SVC>_DATABASE_URL`. A failed migration fails the
  upgrade and leaves the running pods alone. By default the job uses the
  runtime URL from `<svc>-env`. That works because of how
  `deploy/db-split/01-roles-and-schemas.sql` and `03-grants.sql` set up the
  roles: one role per service (`<svc>_svc`) both migrates and runs. It owns
  its schema and every table in it, so it has the DDL rights the migration
  needs and nothing outside its schema. The trade-off is that the running
  service holds DDL rights on its own schema. To separate them, point
  `migrate.databaseUrlSecretName` at a Secret with an owner role's URL and
  narrow the runtime role.
- **Network.** The namespace denies all ingress by default
  (`defaultDenyIngress`, on). Each service's port admits Traefik (kube-system)
  only if it is publicly routed, plus the callers its internal routes allow: identity gets workspace, billing, conference and
  realtime-translate, and billing gets workspace, conference and
  realtime-translate. `/internal` shares the port, so the token and the
  routing protect the path. The speech sidecars admit realtime-translate only.
  Pods carry `chatofy.db-client` (the four schema owners and their migrate
  jobs) and `chatofy.redis-client` (the five API services) for the infra
  chart's Postgres and Redis policies. Any other pod added to the namespace
  needs its own allow policy. The check compares each
  policy's callers with `INTERNAL_ROUTES` in
  `apps/api/src/libs/internal-http/internal-route-allowlist.ts`.
- **Kubelet probes under default-deny.** k3s enforces NetworkPolicy with
  kube-router, which puts an ACCEPT for traffic from the pod's own node
  (`-m addrtype --src-type LOCAL`) ahead of every pod's policy chain
  (`setupPodNetpolRules` in kube-router's `pkg/controllers/netpol/pod.go`).
  Probes come from that node, so no policy needs to name it. This is read
  from source, not observed. Confirm on the cluster that pods go Ready with
  the policies applied.

## Client address and Traefik

The services rate-limit auth per client IP and trust `TRUST_PROXY_HOPS: 2`
proxies: cloudflared, then Traefik. That count is safe only if nobody but
cloudflared can hand Traefik an `X-Forwarded-For`. The entry path is
Cloudflare to cloudflared (a Deployment in this namespace, on the cloud node)
to `traefik.kube-system:80`. The routing chart closes the other ways in:

- **Traefik's Service is ClusterIP.** A LoadBalancer Service gets node ports
  from kube-proxy even with ServiceLB disabled, and traffic to a node port is
  masqueraded to the node's `10.42.x` address, inside the trusted range, with
  any `X-Forwarded-For` the client liked. The bundled Traefik chart reads the
  type from `service.spec.type`; `deploy/k3s/label-nodes.sh` asserts the live
  Service is ClusterIP with no node ports.
- **trustedIPs is one node's pod CIDR, not `10.42.0.0/16`.** Pod IPs change,
  so the trust is the cloud node's pod CIDR, where cloudflared is pinned. The
  default `10.42.0.0/24` is what k3s gives the first node, the server. Set it
  from `kubectl get node -l site=cloud -o jsonpath='{.items[0].spec.podCIDR}'`.
  The on-prem node's pods fall outside it. The check refuses anything wider
  than a /24.
- **Only cloudflared reaches Traefik's web entrypoint.** Other pods on the
  cloud node share that /24, so a NetworkPolicy in `kube-system`
  (`traefik.restrictWebEntrypoint`) admits only pods labelled
  `app.kubernetes.io/name=cloudflared` in `chatofy` to Traefik's container port 8000. Traefik's other ports stay open as k3s ships them. This fails closed:
  the infra chart's cloudflared must carry that label, or the public site goes
  dark rather than open.

What remains trusted is the cloud node itself, since kube-router accepts
node-local traffic. Whoever is root there already holds the cluster.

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
- The `chatofy-migrate` and `chatofy-web` images must be published before
  their releases can pull them. Install web with
  `--set image.tag=prod-<sha>`: its API and media origins are baked in.
- The namespace comes from `deploy/k8s/namespace.yaml`, which enforces Pod
  Security `restricted`; every chart pod meets it (`helm.yml` checks the
  rendered charts with `deploy/k8s/check-pod-security.py`). For the same
  reason the speech sidecars mount their model directories through PVCs bound
  to the local PVs in `deploy/k8s/speech-model-volumes.yaml`, not hostPath;
  apply that file before installing local-stt or local-tts.
- Confirm that pods pass their probes with the default-deny policy applied
  (see "Kubelet probes under default-deny" above). Confirm that the
  cloud node's `spec.podCIDR` matches `traefik.trustedIPs`, that the
  cloudflared pod carries `app.kubernetes.io/name=cloudflared`, and that
  Traefik's `web` entrypoint listens on container port 8000.

## Values

There is one environment, prod, in the `chatofy` namespace. Staging ran on the
same cluster until the cutover on 2026-12-01, when its releases became prod;
its values and the prod overlays were then folded into one set. A release is
rendered with `-f values/<svc>.yaml` alone, which
[`deploy/k8s/roll-out-release.sh`](../k8s/roll-out-release.sh) does (it still
requires `DEPLOY_TARGET=prod` and refuses anything else). The values hold:

- `WEB_BASE_URL` is `https://chatofy.quanganh208.dev` on the five API services
  and web, and so is web's `AUTH_URL`. CORS, mailed links, checkout return URLs
  and Auth.js redirects all derive from them. The API origin and the media
  origin in web's CSP are baked into the `prod-<sha>` web image, which the
  script requires.
- Mail goes through the real relay, so no service mounts an extra CA.
- local-stt and local-tts run 1 replica with Guaranteed QoS (below).
- Routing: `chatofy-routing/values.yaml` names the two prod hosts.

Nothing secret is in the values. The `<svc>-env` Secrets carry what the
retired compose stack read from `prod.env`, built fresh at the cutover,
including `R2_PUBLIC_BASE_URL` and the other `R2_*` keys in identity-env and
workspace-env.

**Speech QoS in prod.** On the desktop, earlyoom kills by kernel badness, and
a Burstable pod scores above 1000, so prod speech would die before a browser.
A Guaranteed pod scores lowest, at the price of a CPU limit. The values set
local-stt to 8250m and local-tts to 6000m, with memory at the limits measured
before the cutover (5120Mi, 4Gi). The desktop reserves 1 CPU for the
system (`deploy/k3s/install-agent.sh`), so its allocatable is 14500m; with
realtime-translate's 250m request the pair takes all 14500m of it and 9.5 GiB
of its 12.2 GiB. The rows below were measured on staging on 2026-12-01: one
155 s baseline recording, replayed with voice on, with `cpu.stat` read before
and after. The first three ran with 4 CPUs reserved (11500m allocatable), the
last with 1 (14500m).

| CPU limits (STT / TTS) | Throttled periods (STT / TTS) | First audio p50 / p90 |
| ---------------------- | ----------------------------- | --------------------- |
| none (staging shape)   | 0 / 0                         | 2550 / 3544 ms        |
| 6000m / 3000m          | 40% / 71%                     | 3184 / 4904 ms        |
| 7000m / 4250m          | 27% / 7%                      | 2674 / 3833 ms        |
| 10000m / 4250m         | 8% / 9%                       | 2528 / 3122 ms        |

At 11500m the <5% target was out of reach while local-stt runs 4 lanes x 4
onnx threads; 7000m cost about +120 ms p50. The 10000m pair cut STT
throttling from 27% to 8% of periods (14 s of throttled time instead of 76 s,
for the same 624 CPU-seconds of work) and its first audio was no slower than
the unlimited run. It still missed <5%, by 3 points on each side. One run per
row, so read the latency columns as indicative.

8250m / 6000m replaced that pair on 2026-12-07, after a three-language meeting
was found to stutter. Such a turn is spoken in two languages at once, which
needs about 5 CPUs. With the sidecar's thread fix alone, each of two meetings
still had one gap in the Vietnamese voice at 4250m. At 6000m three meetings had
none, and local-tts was not throttled once. local-stt was throttled in 15 of
1657 periods across them, and in 48 of 988 during four web recordings with
one- and two-way conversations. The 155 s replay above was not repeated at
8250m.

## Checking locally

```bash
deploy/helm/check-rendered-manifests.sh            # needs helm, python3 + PyYAML
deploy/helm/check-infra-manifests.sh               # same tools
```

Both scripts also check the prod rules on the render: no staging hostname, no
mail sink CA, speech at one Guaranteed replica, and no part of a mail sink. CI
runs the same checks, `helm lint --strict` per values file, Pod Security and
kubeconform over the renders, and shellcheck over `deploy/k3s/*.sh`.
It pins the tool versions and the CRD schema commit in `.github/workflows/helm.yml`.
