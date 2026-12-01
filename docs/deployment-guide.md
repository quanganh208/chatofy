# Deployment guide

How Chatofy reaches production, and what has to be true for it to work.
Production runs on a two-node k3s cluster: an OCI A1 cloud node and the
maintainer's desktop, joined over Tailscale and published through a Cloudflare
Tunnel whose connector runs in the cluster. `deploy-k8s.yml` deploys it from a
self-hosted runner on the desktop. Start at
[Production on k3s](#production-on-k3s); why it is shaped this way is in
[system-architecture.md](./system-architecture.md#services-and-sites).

Until 2026-12-01 production was a Docker Compose stack on the desktop. The
rollback window back to it closed that day, and the stack left the repository:
`docker-compose.prod.yml` and its workflow `deploy.yml` were removed, and
`deploy-k8s.yml` is the only deploy path. The compose stack's Postgres and Redis
volumes (`chatofy_prod_postgres_data`, `chatofy_prod_redis_data`) are kept 30
more days as cold history, not as a way back. Development still runs on
`docker-compose.yml`; see the [README](../README.md#quick-start).

- Web — <https://chatofy.quanganh208.dev>
- API — <https://chatofy-api.quanganh208.dev>

Page analytics is **Cloudflare Web Analytics** on the web zone. Cloudflare injects the
beacon at the edge, so it needs no code, but the web CSP must name its two origins
(`static.cloudflareinsights.com` for the script, `cloudflareinsights.com` for reports;
see `CLOUDFLARE_INSIGHTS` in `apps/web/next.config.ts`). The CSP is fixed at build
time, so the beacon starts counting after the next web image deploy. If Web Analytics
is turned off for the zone, remove both origins from the CSP.

## Configuration

Production configuration is one Kubernetes Secret per service plus chart values.
The owner builds the Secrets with
[`deploy/k8s/cutover/generate-prod-secrets.sh`](../deploy/k8s/cutover/generate-prod-secrets.sh)
from the production env file: shared values are carried over by key name, and
the database passwords, the Redis password and the internal tokens are
generated fresh (and reused by later builds). Which Secret holds which key is in
[`deploy/helm/README.md`](../deploy/helm/README.md#secrets); non-secret values
are in `deploy/helm/values/` and its `prod/` overlays.

The env file lives **outside the repository** at `~/.config/chatofy/prod.env`,
mode `600`. It is deliberately not in git and deliberately not in GitHub Actions
secrets: no workflow needs a secret value, and the deployer credential CD runs
with cannot read Secrets at all. `prod.env.example` in the repo root lists every
key, and [environment-variables.md](./environment-variables.md) explains each
one; read them before changing anything, as several values are forced rather
than chosen.

`prod.env.example` is also the canonical key list. `scripts/check-prod-env.mjs`
reports a `prod.env` that lacks a key the example sets, or sets one the example
does not list (a commented `# KEY=` line counts as listed but optional). The
output names keys, never values. Nothing runs it automatically any more; run it
before building the Secrets:
`node scripts/check-prod-env.mjs ~/.config/chatofy/prod.env`.

A key changed in `prod.env` reaches the cluster only through a rebuild of the
Secrets and `--apply`, then a rollout of the services that read it. `--apply`
deletes and recreates all nine Secrets the script owns, and its header still
restricts it to a window with the services, Postgres and Redis scaled to 0, as
at the cutover. There is no single-key update path yet.

### Values that are not free choices

| Key                        | Constraint                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                 | Not in prod.env — the images and the chart values set `production`. The schema is a strict enum with no `staging`, and any other value also flips the web CSP onto its `unsafe-eval` dev branch.                                                                                                                                                                                                                                                                    |
| `WEB_BASE_URL`             | The public origin, read three ways: mailed links, the web's `metadataBase` (and with it every absolute URL crawlers read — canonical, `robots.txt`, `sitemap.xml`, JSON-LD, `/index.md`, `/llms.txt`), and `AUTH_URL` below. The API refuses to boot in production while this is the default. On the cluster it is a chart value in each `deploy/helm/values/prod/<svc>.yaml` (the five API services and web); the Secret builder does not carry the prod.env line. |
| `AUTH_URL`                 | Web only, in `deploy/helm/values/prod/web.yaml`, equal to `WEB_BASE_URL`; changing the domain means changing both. It is still required despite `trustHost: true`: without it Auth.js builds OAuth callbacks from the container's bind address (`0.0.0.0:3001`), which Google rejects as a policy violation — the Cloud Console looks correct while sign-in fails.                                                                                                  |
| `NEXT_PUBLIC_API_BASE_URL` | Read at **build** time. It is inlined into the bundle _and_ generates the CSP `connect-src`, including the `wss://` origin. The prod web image takes it from the repository variable `PROD_API_BASE_URL` (`.github/workflows/images.yml`). Changing it is a new web image, never a restart.                                                                                                                                                                         |
| `CORS_ORIGIN`              | Optional and normally unset: unset means the origin of `WEB_BASE_URL`. Set it only to allow extra origins (comma-separated) — never `*` in production, since credentials mode is enabled only when it is not the wildcard.                                                                                                                                                                                                                                          |
| `SMTP_USER` / `SMTP_PASS`  | Both required: production refuses to boot without them (loud); a blank value is treated as absent for the same reason. Host and port default to Gmail SMTPS (`SMTP_HOST`/`SMTP_PORT` are overrides only); From falls back to `SMTP_USER` unless `MAIL_FROM` is set.                                                                                                                                                                                                 |
| `TRUST_PROXY_HOPS`         | **Not set by hand** — `2` in every API service's chart values: cloudflared, then Traefik. Wrong values fail silently by collapsing the per-IP auth rate limit into one shared bucket.                                                                                                                                                                                                                                                                               |
| `R2_*`                     | All five (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`) or none. A partial set disables avatars **and conversation recordings** rather than half-working. Unlike `SMTP_*`, this does **not** refuse to boot — it warns, and the two avatar routes plus the two recording routes answer 409. See _Object storage_ below.                                                                                           |
| `R2_PUBLIC_BASE_URL`       | Read by **both** services — at runtime by the API (from its Secret), at **build** time by web, which bakes it into the CSP `img-src` from the repository variable `PROD_R2_PUBLIC_BASE_URL`. Changing the origin is therefore a **web rebuild**, not only an API rollout.                                                                                                                                                                                           |
| Speech model directories   | Fixed in `deploy/k8s/speech-model-volumes.yaml` as local PersistentVolumes on the desktop (`~/chatofy/models/{stt,tts}`), mounted read-only. Only a cluster admin can point them elsewhere. See _Model weights_ below.                                                                                                                                                                                                                                              |

## Migrations that are not zero-downtime

Each schema owner (identity, workspace, billing, conference) has its own chain
under `apps/api/prisma/<svc>/migrations/`, starting from one baseline,
`0_init_<svc>`. The `chatofy-migrate` hook Job applies it as a Helm
`pre-install,pre-upgrade` hook, so a schema change lands while the previous
pods are still serving. That is correct for an additive migration and unsafe for
a destructive one, and the rollout cannot tell them apart.

**Nothing in the pipeline waits for a human.** `deploy-k8s.yml` fires as soon as
CI and Images are green on `main`, the job declares no `environment:`, and
GitHub's approval gate lives on the environment — so there is no protection rule
to trip and no step that pauses. A maintenance window is something an operator
does INSTEAD of letting a push deploy, by holding the merge until they are at the
keyboard. Written down here it looks like a gate; in the pipeline it is not one.
No destructive migration has shipped on the cluster yet, so there is no
rehearsed window procedure for one.

Give a destructive migration a guard that aborts rather than destroying rows
nobody reviewed — raise if the table holds any row the migration would lose.
The reason it matters: `migrate deploy` reports migration NAMES and not
per-statement row counts, and the rollout checks only the hook's exit code, so
an unguarded destructive statement would take rows with nobody the wiser. The
schema's pre-deploy backup runs first regardless (`deploy/k8s/backup-schema.sh`).

**If such a guard fires, clear the failed attempt before deploying anything
else.** Prisma records the aborted run in that schema's `_prisma_migrations` as
failed, and from then on EVERY `prisma migrate deploy` against it exits
immediately with **P3009** without applying anything — including the hook of a
rollback to an older commit, which is exactly what is reached for next. When the
guard is the migration's first statement and the file runs in one transaction,
nothing was applied and the honest record is `--rolled-back` (`--applied` would
tell Prisma the DDL ran). The migrate image accepts
`migrate resolve --rolled-back <migration>` with that service's
`<SVC>_DATABASE_URL`; see
[Migrate image](./architecture/modules-extension-ci.md#cicd). Restoring the
schema's pre-deploy dump instead also clears it, since `_prisma_migrations` is
in the dump. Deal with the rows the guard found first, either way.

The history before the split (the single-schema chain, its squashes and the
language-registry down-SQL) left the repository with that chain; it survives in
git history before the commit that deleted `apps/api/prisma/schema.prisma`.

## Redis, and the one volume you must not lose

Refresh-token families live in Redis, and so do the event streams the services
publish LLM usage and session revokes on. The API **boots without it** — a
stopped Redis costs new sign-ins and token renewals and answers `503`, never
`401`, so an outage does not sign anybody out — but an EMPTY one is a different
thing entirely.

**Redis's data volume is load-bearing, not tidiness.** A reachable-but-empty
Redis is neither "up" nor "down": every refresh token reads as not-found, the API
answers a clean `401`, and every client treats a 401 as proof the session is dead.
That is an instant, silent, total logout of every user. Routine ops actions all
produce it — a pod recreated against a fresh volume, a restored snapshot, an AOF
rewrite failure, an operator `FLUSHALL`, a failover to a replica that never
synced, or an eviction.

The `redis` StatefulSet in `deploy/helm/chatofy-infra` carries the settings that
stand between routine operations and that outage (values in
`chatofy-infra/values.yaml`):

- `--appendonly yes` on a persistent volume claim (`data`, 2 GiB on the cloud
  node's `local-path`), so a restart does not start empty;
- `--maxmemory 256mb` **with** `--maxmemory-policy noeviction`, under a 512 MiB
  memory limit. The policy on its own is a no-op: `noeviction` is Redis's own
  default and `maxmemory` defaults to unlimited, so a Redis carrying only the
  policy flag never evicts _and_ never refuses — it grows until the node's OOM
  killer picks a victim. The explicit ceiling is what bounds it; `noeviction` is
  what makes reaching it a loud refusal to write rather than a silent eviction of
  live session keys. So verify the **ceiling**, which is the configured half —
  the policy answers `noeviction` on a completely untouched image and can never
  fail:

  ```bash
  kubectl -n chatofy exec redis-0 -- redis-cli config get maxmemory
  kubectl -n chatofy exec redis-0 -- redis-cli config get maxmemory-policy
  ```

  `deploy/helm/check-infra-manifests.sh` holds the rendered chart to both.

`REDIS_URL` is generated with the Redis password into each service's `<svc>-env`
Secret by `generate-prod-secrets.sh`; nobody writes it by hand.

Working-set note, so it is sized before it bites: spent token records are
retained for their family's remaining life _because that retention is the reuse
detection_. At roughly 144 rotations per day per active session that is ~4,300
keys per session-month. Fine at current scale, and far under the 256 MB ceiling;
what that ceiling buys is that exhausting it is Redis refusing writes — no
logins, no renewals, loudly — rather than a slow degradation or a node OOM. Size
it before any real growth.

## Deploying the refresh-token change

**Identity and web must move together, API first.** `deploy-k8s.yml` rolls
releases out one at a time in the release order of
[`deploy/helm/README.md`](../deploy/helm/README.md), which puts identity before
web, so an ordinary deploy is the safe order. Every revision on the cluster
postdates this change; the rules below bind any by-hand rollout or rollback that
would cross it.

**Web-first is the dangerous ordering — it locks everyone out.** The old API omits
`refreshToken` from the session it returns while still sending `expiresAt`, so a
new web build signs a user in and stores no refresh token. The `jwt` callback then
flags the session `RefreshTokenError` on its first writable pass, and it does so
_before any request is made_ — the transient-404 rule never comes into it, because
no fetch is issued. The route guard bounces the user to `/login`, where signing in
again reproduces exactly the same state. Nobody can enter the app for the whole
window, and the symptom is a redirect loop rather than an error anybody reports as
one.

**If a staged deploy is genuinely unavoidable, deploy the API first** and accept
the documented degradation: the API starts signing fifteen-minute access tokens
while the old web build has no renewal logic, so users are signed out roughly every
fifteen minutes until web lands. Sign-in keeps working throughout, which is the
whole difference. Never web-first.

**Everyone signs in once at this deploy, by design.** A session cookie minted
before this change carries no refresh token; it is refused at its first renewal
and the user lands on `/login` once. Grandfathering was considered and rejected:
the legacy branch it needs is exactly what strands users on an app where every
request 401s when it is written wrong. Expect a login spike, not a support
incident.

**Rolling back: roll the API and web back TOGETHER, never the API alone.** An API
rolled back under a live new web build is the web-first window again from the
other end — new sign-ins get no refresh token and land in the same redirect loop,
while sessions that already exist are stranded on an app whose every request
eventually 401s. The transient-404 rule does help here, and only here: it stops the
missing route from being read as a dead session, so those existing sessions are not
signed out. It buys quiet, not correctness, and it does nothing for the ordering
above, where no request is ever sent.

The same rule applies within the API's own commits: **never pull
`POST /auth/refresh` while `ACCESS_TOKEN_TTL_SECONDS` is still fifteen minutes.**
That removes the only way to renew a fifteen-minute token, so revert the TTL first
or in the same commit as the route.

## Object storage (R2): avatars and conversation recordings

Avatar bytes live in a Cloudflare R2 bucket served through a public custom
domain. Nothing is written to the API's filesystem — no API pod has a writable
volume — and R2 needs no service in the cluster, only credentials and one build
arg.

**The same bucket also holds conversation recordings, under `conversations/`.**
No new environment variable and no second token: `getR2Config` serves both, so a
deployment that already has avatars working has recordings working too. Read
_Conversation recordings_ below before deciding that is what you want — the bucket
is public-read, and a prefix is not an access boundary.

### One-time setup

1. **Cloudflare → R2 → create bucket** `chatofy` (location APAC). One bucket
   serves the whole project and both environments, with keys namespaced per
   feature (`avatars/…`, `conversations/…`). Everything in it is world-readable
   by URL — read _Bucket layout_ in
   [Authentication → Avatar storage](./architecture/authentication.md#bucket-layout-and-the-one-rule-that-governs-it)
   before putting anything new in it.
2. **Bucket → Settings → Public access → connect a custom domain**, e.g.
   `chatofy-cdn.quanganh208.dev` — a **sibling** hostname, not `cdn.chatofy.…`.
   On the free plan Cloudflare Universal SSL covers the apex plus one label, so a
   two-label name has no certificate and every avatar fails TLS in the browser.
   This is the same constraint that made the API `chatofy-api.…`. Wait for the
   DNS record to go active, then
   verify **before wiring anything else**:

   ```bash
   curl -I https://chatofy-cdn.quanganh208.dev/
   ```

   Do this first on purpose. A bucket that is not actually public produces the
   same symptom in a browser as a missing CSP entry — an image that does not
   load — and separating the two failures in time is the only cheap way to tell
   them apart later.

3. **R2 → Manage API Tokens** → a token with **Object Read & Write scoped to
   this bucket only**. The API never reads objects back; the browser fetches them
   from the public domain. Nothing here justifies an account-wide key.
4. Put all five `R2_*` values in `prod.env` and rebuild the Secrets from it
   (see [Configuration](#configuration)); identity and workspace read them.
5. **Build a new web image** with the origin in `PROD_R2_PUBLIC_BASE_URL`. The
   origin is compiled in; restarting web does not pick it up.

### One origin variable, read two ways

`R2_PUBLIC_BASE_URL` is read by **both** sides, from two places that must agree:

- the **API** (identity and workspace) reads it at runtime from its Secret,
  built from `prod.env`, and composes every avatar URL from it;
- **web** takes it as a **build arg**, because `next.config.ts` bakes the CSP into
  the routes manifest at build time. (Measured, not assumed: a build made without
  the value and started with it set still serves the old header.) The prod web
  image gets it from the repository variable `PROD_R2_PUBLIC_BASE_URL`, falling
  back to `https://chatofy-cdn.quanganh208.dev` (`.github/workflows/images.yml`).

It carries no `NEXT_PUBLIC_` prefix deliberately. That prefix exists to inline a
value into the _client_ bundle, and no client code reads this one — only
`next.config.ts`, which runs in plain Node at build time.

The practical consequence: **changing the origin is a web rebuild**, not only an
API rollout. An operator who changes the Secret and rolls out just the API will
see it mint new URLs immediately while the deployed CSP still forbids them, and
every avatar silently fails. Images refuses a web build whose R2 origin is unset
or not an origin, before it builds; nothing compares the two values after
deploy, so change both together.

### Conversation recordings

Every conversation on web `/translate` is recorded in the browser and uploaded
when it ends, on by default for every user, kept until the user deletes the
conversation.

**What to know before enabling R2 on a deployment that has real users:**

- Recordings share the `chatofy` bucket under `conversations/`, and that bucket is
  **public-read**. R2 scopes tokens and public access to a bucket, never to a
  prefix, so every recording is fetchable by URL with no authentication and no
  revocation. The object key carries 64 bits of entropy and the app only ever
  reaches the bytes through an owner-scoped API route, but the URL exists.
- This was chosen deliberately over a second private bucket. To change it later:
  create a private bucket, add its name as a second variable, and bind a second
  config in `storage.module.ts`. It is **not** a data migration — the column
  stores a key, not a URL — but existing objects would need moving.
- The landing copy is this product's only privacy notice and states all of the
  above in both languages. Changing the recording behaviour means changing that
  copy in the same release.

Operationally there is nothing to configure. Deleting a conversation deletes its
object first and the row second, so a failed delete answers 409 and leaves both
in place rather than orphaning bytes. To clear everything by hand, delete the
`conversations/` prefix in the R2 dashboard.

### Running without R2

Supported, and the normal state in development. The API boots — in production it
logs one warning, worded for avatars only although recordings are refused too —
and `PUT`/`DELETE /auth/me/avatar` answer **409**
with a message saying storage is not configured. The two recording routes
(`PUT`/`GET /conversations/:id/audio`) answer 409 the same way, and the
transcript half of history is unaffected — conversations save, read back and
search exactly as they do with R2 configured, simply with no player. The
per-turn timestamps still render, and they still read correctly: a turn's
`offsetMs` is stored on the turn by the transcript save and owes nothing to R2,
and `audioOffsetMs` — the shift that shifts those times into media position —
now rides that same save rather than only the upload. So the gutter shows the
same numbers `/translate` showed while the conversation was being spoken; they
are simply plain text, with nothing to seek. `mediaOffset` still treats a null
shift as a zero one, which is what a conversation recorded by no microphone at
all gets.
409 rather than 503 because the
shared error contract has no 5xx code but `INTERNAL_ERROR` and the exception
filter replaces every 5xx message — a 503 would be indistinguishable from a
crash. Every avatar surface falls back to initials.

### Removal, and the one-hour cache window

Removing an avatar deletes the **object first** and only then clears the
columns. If the delete fails the request fails with a retryable 409 and the row
is untouched: on a public-read bucket, clearing the column while the object
survives would leave a photograph published after its owner asked for it to be
taken down, having told them it succeeded.

Objects are stored with `Cache-Control: public, max-age=3600` and deliberately
**no `immutable`**. Content-hashed keys already make replacement safe at any TTL,
so deletion is what governs the number.

**Measured on the deployed custom domain, the effective window is four hours,
not one.** Cloudflare's zone Browser Cache TTL overrides the origin header —
an object written by the API with `max-age=3600` is served through
`chatofy-cdn.<apex>` as `public, max-age=14400`, and a `GET` still returns 200
after the origin object has been deleted. So a removed photo can stay reachable
from the edge for up to **four hours**.

Deletion at the origin remains authoritative and immediate; this is the edge
window on top of it. To bring it back to the hour the application asks for, add
a Cache Rule scoped to the `chatofy-cdn` hostname that respects origin
cache-control — do **not** change the zone-wide Browser Cache TTL, which also
governs the app itself. Closing the window entirely needs a cache-purge call on
deletion, which requires a second API token and is out of scope.

## Prerequisites outside the charts

What production needs that no chart installs. The cluster's own requirements
(k3s, Tailscale, the speech model volumes) are under
[Production on k3s](#production-on-k3s) and in `deploy/k3s/README.md`.

- **Postgres `pg_trgm`** — history search uses one trigram GIN index over
  `ConversationTurn.searchText`, and `gin_trgm_ops` cannot be resolved without
  the extension. The workspace baseline needs it in `public` and does not create
  it, because no service role may create there: on the cluster
  `deploy/db-split/01-roles-and-schemas.sql` creates it as the admin, and in dev
  `pnpm --filter api prisma:migrate` does before applying the chains. Postgres 16
  Alpine — what the infra chart, dev compose and the CI service run — ships
  contrib, so it succeeds there. A managed Postgres that forbids the extension
  fails on the workspace baseline, loudly.

  **`unaccent` is not required.** Nothing queries through it: the write path and
  the query path both fold text with `normalizeForSearch` from `@chatofy/types`,
  which is what makes the match diacritic-insensitive in both directions. That
  the search suites pass against a database holding only `pg_trgm` and `plpgsql`
  is what verifies this. Databases from before the 2026-09-17 squash still carry
  it harmlessly.

- **Database collation** — no longer load-bearing for search, and worth stating
  because it once was. Matching folds case in the application before it reaches
  SQL, and compares with `LIKE` rather than `ILIKE`, so how a given collation
  folds accented uppercase (`Ộ` vs `ộ`) no longer decides whether a search works.
  A deployment initialised with `C` collation is fine for this feature.
- **Model weights** — `~/chatofy/models/{stt,tts}` on the desktop, bound to the
  sidecars as local PersistentVolumes (`deploy/k8s/speech-model-volumes.yaml`)
  and mounted read-only, so a sidecar can never fetch a model it does not already
  have. The retired compose deploy seeded them on every run; **nothing seeds them
  now**. Before rolling out a sidecar that needs a new or renamed model, run what
  that seed ran: the sidecar image's `python scripts/download_models.py` with the
  host directory mounted writable at `/app/models`. Both scripts are idempotent:
  a model already present is a no-op. CI cannot catch a missing model, since it
  never mounts these volumes; a sidecar started without one crash-loops on
  `EROFS` when it tries to write.

  The STT seed also quantizes the Dewpoint display tagger in place
  (`fetch_dewpoint`, through `scripts/quantize_embedding.py`), downloading a
  1.2 GB graph. onnxruntime's own `quantize_dynamic` peaked at 5.8 GB and was
  OOM-killed beside the live sidecars (exit 137), and so was a version that
  loaded the graph with `onnx.load` (about 3 GB). The quantizer therefore never
  parses the graph whole — it memory-maps the file and rewrites it at the
  protobuf wire level — and completes under a 600 MB container limit. It runs as
  a child process, so a kill there skips the restorer instead of failing the
  seed. Until it has run, `/healthz` reports `"restore": false` and the
  Vietnamese display falls back to numerals only.

  **The vi display's second recognizer is one more STT download, optional.** hynt ZipFormer-150M (`hynt/ZipFormer-150M-CR-CTC-RNNT-6000h`, pinned revision `8c3d474d`, int8 encoder/decoder/joiner and `bpe.model`, ~158 MB) lands in `zipformer-vi-150m/`. A failed fetch warns and the seed exits 0. Until it is seeded, `/healthz` reports `"alternates": []` and the display is corrected by the homophone repair alone. Loaded, it costs the sidecar +87 MiB at rest and +411 MiB at the peak of four concurrent finals.

  **Mandarin (zh) adds two STT downloads, both pinned and verified before a byte is extracted.** Paraformer-zh int8 (`sherpa-onnx-paraformer-zh-2023-09-14`, 234,051,698 B tarball, sha256 `9c49fd9c…9f03` from the first fetch because GitHub publishes no digest for it; only `model.int8.onnx` and `tokens.txt` are kept, ~243 MB) is required. The CT-Transformer punctuation model (`sherpa-onnx-punct-ct-transformer-zh-en-vocab272727-2024-04-12-int8`, 64,717,756 B, sha256 `c0d5aa5f…a6e1` as GitHub publishes it; only `model.int8.onnx`, ~75 MB) is optional like Dewpoint — a failed fetch warns, the seed exits 0, and zh shows the plain transcript. Both extract streamed, one member at a time: the seed's peak for the Paraformer step measured 42 MiB under a 600 MB cap. The TTS side needs no download: zh speaks from the Kokoro v1_0 package already on disk, through the same instance as en.

  **Memory, measured 2026-10-13 with zh in.** The STT sidecar's peak under four concurrent decodes rose by about 270 MiB with Paraformer and 80 MiB more with the zh punctuation model (2,981 MiB against 2,606 MiB before; 0 OOM kills). The TTS sidecar rose by 6 MiB. The prod memory limits on the cluster (5120 MiB for STT, 4 GiB for TTS) and how they fit the desktop node are in [`deploy/helm/README.md`](../deploy/helm/README.md) ("Speech QoS in prod").

- **Language identification** is always on in the STT sidecar (its own
  `LOCAL_STT_LID` defaults to on). Turning it off means setting
  `LOCAL_STT_LID: 'off'` in the local-stt chart values and rolling local-stt
  out. Without it two-way starts run declared (the web says so) and Auto-detect
  is refused.
- **Tunnel** — the cluster's tunnel is remotely managed: its public hostnames
  and their origin (Traefik) are set in the Cloudflare dashboard, not in the
  repo (`cloudflared` in `deploy/helm/chatofy-infra/values.yaml`). The routes
  behind Traefik are `deploy/helm/chatofy-routing`. **CD never touches either.**

## Video conferencing

Video meetings always load: there is no flag, and the API refuses to boot without the
Realtime SFU app keys. Meeting media goes
from each browser or phone straight to Cloudflare Realtime SFU; the API drives the SFU over
outbound HTTPS and signaling stays on `/ws/conference` through the tunnel. **The host opens
no port for it**, and there is no media container or relay to run. Why this path, and what
is measured: [video-network-path.md](./architecture/video-network-path.md) and
[Decision 7](./video-conferencing-architecture.md#7-network-path-for-meeting-media--resolved-cloudflare-realtime-sfu-issue-208-2026-10-25).

| Variable                                                       | Read by | Effect                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_REALTIME_APP_ID`, `CLOUDFLARE_REALTIME_APP_SECRET` | api     | The Realtime SFU app (Cloudflare dashboard, Realtime → Serverless SFU). Required: the API refuses to boot without both. The secret is the API's bearer token for the SFU and never reaches a client.                                                                                                  |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_API_TOKEN`      | api     | Optional, recommended in production. TURN is on only when both are set: each join then gets short-lived TURN credentials beside Cloudflare's STUN, for networks that block UDP. Free when used with the SFU ([TURN](https://developers.cloudflare.com/realtime/turn/)). Unset, clients get STUN only. |

All four are live keys in `prod.env.example`, so `scripts/check-prod-env.mjs` reports a
prod.env that lacks any of them. The Secret builder carries them into `conference-env`.

Cloudflare egress is free up to 1,000 GB/month, shared between the SFU and TURN, then
$0.05/GB on the account bill
([pricing](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)).

To check that TURN relays, use the
[Trickle ICE page](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/)
with credentials from a join reply (a `relay` candidate means the relay works). `curl` tests
nothing: TURN is not HTTP. How to run a meeting locally is in
[conference-demo-runbook.md](./conference-demo-runbook.md).

## Deploying meetings on the cascade

This repository keeps no changelog; a change that needs something from whoever deploys or
uses it gets a section here, like the refresh-token one above.

**What changes.** Meeting speakers translate through the same `/ws/translate` cascade as
/translate (local STT, the translation provider, local TTS), in vi, en and zh rooms. Why
and what was measured: [video-translation-audio-path.md](./architecture/video-translation-audio-path.md).
Production needs nothing new: the sidecars and the translation key are already there.

**Old clients must update.** An Android build or a web tab from before this change still
starts meeting translation on the live mode, which the server no longer answers: its
`client.live.*` messages get no reply. The call itself keeps working; that participant
just gets no translation. A web tab recovers on reload. A phone
needs a new build (`./gradlew installDebug`, see
[conference-demo-runbook.md § 4](./conference-demo-runbook.md#4-mobile-android-dev-client)),
which also carries the recorder's native echo patch.

**Live mode is retired from the app**, in every environment, so no env key or
`NODE_ENV` turns it on; Gemini Live is measured only in `benchmarks/live-translate`. The
gateway has no handler for `client.live.*`. Bringing live mode back means restoring the
removed code, not a config change.

**Capacity to expect.** Meeting legs share at most 4 of the server's 6 concurrent turns,
so /translate keeps 2. A single continuous en→vi speaker saturates the Vietnamese TTS
engine, which /translate's vi users share; that is a known limit, not fixed here.

## Deploying credits and billing

**What changes.** Live translation and minutes now spend credits, and every account gets
120 free a month. Checkout opens for the allowlisted accounts only. Why and how:
[credits-and-billing.md](./architecture/credits-and-billing.md).

**The migrations were additive.** They only created tables and indexes, seeded the
`Plan` rows and added a CHECK on the new `CreditGrant` table, and shipped on the retired
compose path. Their end state is part of the billing baseline,
`apps/api/prisma/billing/migrations/0_init_billing`.

**Nothing new is required to boot.** Every billing key is optional in
`prod.env.example`. Until the keys are set in prod.env and carried into `billing-env`,
both rails report `unavailable`, and translation is still metered against the free grant. The keys and
their sandbox and live values are in
[environment-variables.md → Billing rails](./environment-variables.md#billing-rails).

**Webhook URLs** to register with the providers:

- Polar: `https://chatofy-api.quanganh208.dev/billing/webhooks/polar`
- SePay: `https://chatofy-api.quanganh208.dev/billing/webhooks/sepay`

Both go through the tunnel like every other API route. Cloudflare Bot Fight Mode must not
challenge them, because a provider cannot answer a challenge.

**Running the credits CLI in production.** The CLI ships in the billing image and runs
in the billing pod, with billing's own environment: billing's database role and schema
(`BILLING_DATABASE_URL`), and identity's internal API to turn an email into an account.
The pod has no pnpm, so run the built file with `node`. Any database that is not local
needs `--prod`, and a command that writes asks you to type the email or id back, so it
needs `-it`:

```bash
kubectl -n chatofy exec -it deploy/billing -- \
  node dist/services/billing/cli/credits-grant.js <email> <credits> <reason> --prod
```

The other commands (`credits-void`, `credits-resolve-payment`, `credits-cost-report`)
take the same form. They are listed in
[credits-and-billing.md → Owner CLI](./architecture/credits-and-billing.md#owner-cli).

**Old clients keep working.** A client from before this change sends no
`conversationId`, so its usage rows carry no conversation link.

## Releasing the extension

The Chrome extension ships as a load-unpacked zip on GitHub Releases, tagged
`extension-v<version>`. There is no CRX and no store listing: Chrome on Windows
and macOS refuses to install a self-hosted CRX, so nothing updates on its own and
the popup's "new version" notice is the update path.

1. Bump `version` in `apps/extension/package.json` (the manifest takes it from there).
2. Write what changed for people who already have it in `apps/extension/whats-new.txt`:
   the first line is the new version exactly, the rest is the notes. The workflow puts
   them between `<!-- whats-new -->` and `<!-- /whats-new -->` at the top of the
   release body; a file naming another version, or none, gives the release no
   what's-new section, and the update page then shows no notes.
3. Merge to `main`.
4. Once CI passes, `.github/workflows/extension-release.yml` builds the extension
   against the production API and web URLs, zips it, runs `verify:build`, and
   creates the release with `chatofy-extension.zip` attached: one top-level
   `chatofy-extension/` folder with `manifest.json` inside, under the same name
   every version, so unzipping a new release lands on the old folder. A version
   that already has a release is skipped, so ordinary merges pass through. It can
   also be run by hand (`workflow_dispatch`).

The web app reads the newest `extension-v*` release to serve
`/extension/latest.json` and the download page. The popup fetches that JSON at
most once a day and shows the notice when the installed version is older, with
Update and How to update (restarting after a by-hand unzip is in Settings › About).
`latest.json` also carries `notes`: only the release body's what's-new section
(`releaseNotesText` in `apps/web/src/lib/extension-release.ts`), shown on the update
page as plain text. Update opens the extension's own update page at `#start`, which
starts at once when a folder is saved and Chrome still grants it; otherwise the
reader picks the extension's folder once (File System Access; the folder is
accepted only when its `manifest.json` carries the same `key` and the running
version), the page fetches `/extension/latest.zip` (the web streams the release
asset with CORS `*`, so no host permission is needed, and holds the bytes per
asset URL so GitHub is asked once per build), checks the new manifest, writes the
files with `manifest.json` last and then the new `build-files.json`, and calls
`chrome.runtime.reload()`. Every build ships `build-files.json`, the sorted list of
the files it emitted (written by the `build:done` hook in `wxt.config.ts`, so
`wxt zip` and the release repack carry it; the release workflow fails without it).
The updater deletes only files the running build's list names and the new build
lacks, one file at a time, then any directory that list implied, the new build does
not, and that is now empty; it never removes a directory with anything in it.
Anything else in the folder — the person's own files, whatever their name, or a
Chrome `.crswap` leftover — is left alone, and a folder without the list loses
nothing. Every refusal happens before the first write. Chrome reads unpacked files
lazily, so a write that fails part way leaves old and new files mixed in the running
extension; the page retries the install once at once before reporting it. Builds
before 0.4.0 have no Update button and are updated by hand once: unzip somewhere other than the old folder, then **Load
unpacked** on the new `chatofy-extension` folder. The manifest carries a fixed
public `key`, so the extension id (`enpjmmejnkgfekgcbohgjcbbhckngham`) does not
depend on the folder it was loaded from; loading a new folder replaces the old
copy and keeps sign-in and settings, as does unzipping over the loaded folder and
reloading. The matching private key was discarded: it
only signs a CRX.

## Production on k3s

Production runs from the Helm charts under `deploy/helm/`, on a k3s cluster
with a cloud node (`site=cloud`) and the on-prem desktop (`site=onprem`,
tainted `NoSchedule`). Which pod runs where, and why, is in
[system-architecture.md](./system-architecture.md#services-and-sites). Staging
ran on the same cluster under its own hostnames until the cutover, which reused
its releases with the prod overlays.

**What is live, any day:**

```bash
export KUBECONFIG=~/.kube/chatofy-k3s.yaml HELM_DRIVER=configmap
kubectl get nodes -L site               # 2 Ready: cloud, onprem
kubectl -n chatofy get pods -o wide     # every pod on its site
helm -n chatofy list                    # 8 service releases, chatofy-infra, chatofy-routing
gh variable get DEPLOY_TARGET           # prod
```

**Migrations.** Each schema owner has its own chain under
`apps/api/prisma/<svc>/`, applied by the `chatofy-migrate` hook on every
upgrade. At the cutover each chain was a single baseline marked applied; on
2026-12-01 every schema's `_prisma_migrations` held exactly that baseline,
finished and not rolled back. To check it again, run the migrate image's
`migrate status` for a service (see [Migrate image](./architecture/modules-extension-ci.md#cicd)),
or read the table directly:

```bash
kubectl -n chatofy exec postgres-0 -- psql -U postgres -d chatofy \
  -c 'select migration_name, finished_at, rolled_back_at from identity._prisma_migrations'
```

- `chatofy-service` is one release per service, configured by
  `deploy/helm/values/<svc>.yaml`. The image is pinned by SHA. Each pod gets
  its own `<svc>-env` Secret, and only identity reads the signing key. The four
  schema owners run a `chatofy-migrate` hook before each install and upgrade.
  Conference and realtime-translate each run one pod with `Recreate`.
- `chatofy-routing` holds the Traefik routes and the NetworkPolicies (default-deny
  ingress, per-caller allows). It also makes Traefik ClusterIP-only, trusting
  forwarded headers from cloudflared's node alone. Each
  public path is listed explicitly, and the root route is an exact `Path('/')`.
  There is no catch-all, and `/internal` in any spelling answers 404.
- `chatofy-infra` is the cloud side the services run on: Postgres 16, Redis 8,
  the cloudflared connector of the cluster tunnel (which now carries the prod
  hostnames), and a scheduled `pg_dump -Fc` encrypted with `age` on the way out
  and uploaded to the private R2 bucket `chatofy-db-backups` (never the public
  media bucket). Prod (`values-prod.yaml`) dumps every 6 hours and keeps 56;
  the chart default is nightly. On staging (`values-staging.yaml`) it also runs
  a Mailpit mail sink with no relay, so registration mail is caught; prod turns
  it off. Every pod is pinned to the cloud node, and the chart renders no
  Secret but that sink's TLS pair.
- `.github/workflows/helm.yml` lints, renders and validates the three charts
  on every change, runs `deploy/helm/check-rendered-manifests.sh` and
  `check-infra-manifests.sh` without a cluster, and shellchecks
  `deploy/k3s/*.sh`.

### Cluster bootstrap

The cluster is bootstrapped by the scripts in `deploy/k3s/`: a pinned
k3s server on the cloud node and an agent on the desktop, joined over
Tailscale (`flannel-iface: tailscale0`, pod MTU 1230 under Tailscale's 1280),
with `--disable servicelb` and secrets encryption on. The desktop agent runs
natively under systemd beside Docker Desktop. The admin kubeconfig is the
operator's alone. Both k3s units follow `tailscaled`: they stop, start and
restart with it, because a restarted `tailscaled` recreates `flannel.1`, and
flannel did not restore the route to the other site's pod subnet on its own.
The cloudflared connector is pinned to http2: QUIC dials did not fit the
1230 pod MTU and timed out.

[`deploy/helm/README.md`](../deploy/helm/README.md) covers install order,
the Secret layout, and what must be true before the first install;
[`deploy/k3s/README.md`](../deploy/k3s/README.md) is the bootstrap runbook,
the restore drill and the rollback.

### Per-service rollouts (`deploy-k8s.yml`)

`.github/workflows/deploy-k8s.yml` rolls out only the releases whose inputs
changed. It does nothing while the repository secret `K8S_DEPLOYER_KUBECONFIG`
is absent: each run stops on a GitHub-hosted runner with a notice, and the
self-hosted runner is never allocated. The variable `DEPLOY_TARGET` picks the
environment, and is `prod`: every release is rendered with its prod overlay
(`deploy/helm/values/prod/<svc>.yaml`) and smoked on the prod hosts. This is
the only path that deploys prod; the compose deploy (`deploy.yml`) was removed
when the rollback window closed.

A docs-only merge deploys nothing: no release's change filter reaches `docs/`.

**When it runs.** It fires when CI or Images completes on a push to `main`,
from this repository. The triggering run's success comes from the event; the
workflow then looks up only the other one for that exact SHA. If the other is
still running, this run stops cleanly, and the other's completion triggers the
run that deploys. By hand:
`gh workflow run deploy-k8s.yml -f service=<svc|auto> -f ref=<main SHA> [-f release_hold=true]`.
A `ref` that is not on `main`, or lacks a green CI and Images run, is refused
before any runner holding cluster credentials starts.

**What it rolls out.** The guard first checks that all six images for the SHA
are published on both platforms: the five services and `chatofy-migrate`.
Images can publish part of a set. Web (`chatofy-web:<env>-<sha>`) and the
speech sidecars are required only when they roll out. For each release, the
deployed image tag is read from the release itself (`helm get values`) and
diffed against the target SHA with the path map in
[`deploy/k8s/service-changed.sh`](../deploy/k8s/service-changed.sh). A
service's own source and Prisma chain reach only that service. Shared API
code, the API Dockerfile and the lockfile reach all five API services. The
chart reaches every release, and a values file reaches only its own. The diff
is against what runs, not `HEAD^1`, so a commit whose run was cancelled is
carried by the next one that deploys.

An automatic run skips a release that is:

- held (see Rollback);
- not installed yet (the operator does each first install);
- unchanged, or older than the target;
- missing its image (a warning).

If a release's latest revision is `failed`, it is retried, because its
recorded tag never ran. If it is `pending-install`, `pending-upgrade` or
`pending-rollback`, the run fails: Helm refuses to upgrade over it, and only a
person can tell a killed rollout from one still running.

**Per release, in the README's release order**, by
[`DEPLOY_TARGET=<staging|prod> deploy/k8s/roll-out-release.sh <svc> <tag> <origin>`](../deploy/k8s/roll-out-release.sh),
stopping at the first failure. The target is required. A by-hand prod rollout
(the cutover) uses the same command under the admin kubeconfig; prod web takes
only a `prod-<sha>` tag. Before DNS points the prod hostnames at the cluster,
the cutover passes `SMOKE=in-cluster` and `-` as the origin: the same smoke
checks run through `kubectl port-forward` to the new pods, skipping Traefik and
the tunnel, so the external smoke still runs after the DNS flip. CD never sets
it, and its deployer cannot port-forward.

1. Schema owners (identity, workspace, billing, conference):
   [`deploy/k8s/backup-schema.sh <svc>`](../deploy/k8s/backup-schema.sh). It
   runs a one-shot Job built from the nightly `pg-backup` CronJob, so the
   backup runs in the cluster with no Postgres client on-prem.
   `pg_dump -Fc --schema=<svc>` goes through `age` to
   `chatofy-db-backups/pre-deploy/<svc>/`, and the newest 14 per schema are
   kept. The nightly prune and the restore drill never touch that prefix.
2. `helm upgrade --install <svc> ... --set image.tag=<sha> --timeout 10m --rollback-on-failure --wait=watcher`.
   Web uses the tag `<env>-<sha>`. `--rollback-on-failure` is Helm 4's name
   for `--atomic`. The migrate hook runs inside the upgrade. A failed
   migration or rollout puts the previous revision back.
3. `kubectl rollout status`, then
   [`deploy/k8s/smoke-service.sh <svc> <origin>`](../deploy/k8s/smoke-service.sh)
   through the public host: identity's `/health` is 200, each API service's
   protected route is 401 without a token, and web's `/login` is 200. The
   speech sidecars have no public route, so their readiness probe is the
   check. **A failed smoke test rolls the release back** to its previous
   revision and fails the run, so the failed tag never looks deployed and the
   next run retries it.

The job's timeout, 260 minutes, sits above the sum of every step's own bound:
four schema owners at about 35 minutes each, four other releases at about 24,
and one rollback. A job killed in the middle of `helm upgrade` would leave the
release `pending-upgrade`.

**Runner.** The deploy job runs on its own self-hosted runner, labelled
`chatofy-k8s`. The older `chatofy` runner served only the retired compose
deploy; no workflow targets its label now. Register exactly one runner with
the `chatofy-k8s` label,
under a user that cannot read `prod.env`. One runner runs one job at a time,
and that serializes automatic and by-hand rollouts. Automatic runs share a
concurrency group, in which a newer pending run replaces an older one. That
loses nothing, because each run diffs against what runs. Each dispatch has a
group of its own, so an automatic run never cancels a queued dispatch.

**Settings.**

| Name                                           | Kind      | What                                                                                                                                                    |
| ---------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `K8S_DEPLOYER_KUBECONFIG`                      | secret    | The namespace-scoped deployer kubeconfig. Unset means the workflow is off.                                                                              |
| `DEPLOY_TARGET`                                | variable  | `staging` or `prod`. Picks the values overlay, the web image tag and the smoke origins.                                                                 |
| `STAGING_API_BASE_URL`, `STAGING_WEB_BASE_URL` | variables | Staging origins, both required. Refused if either is a prod host, so a staging smoke test never reaches prod. Prod's origins are fixed in the workflow. |

**Namespace, Pod Security and the deployer credential.** In this order, with
the admin kubeconfig:

1. Apply [`deploy/k8s/namespace.yaml`](../deploy/k8s/namespace.yaml). It
   creates `chatofy` with Pod Security `restricted` enforced.
2. Apply [`deploy/k8s/speech-model-volumes.yaml`](../deploy/k8s/speech-model-volumes.yaml).
   This holds the local PVs for the speech model directories. `restricted`
   refuses hostPath, so the sidecars mount PVCs bound to these instead.
3. Apply [`deploy/k8s/deployer-rbac.yaml`](../deploy/k8s/deployer-rbac.yaml).
   It creates a ServiceAccount and a Role in `chatofy` only. The Role has no
   cluster-wide rights and no access to Secrets.

The deployer's bounds depend on the Pod Security label. It may create
Deployments and Jobs, and without `restricted`, one of those could run a
privileged or host-mounting pod on the server node. `helm.yml` checks every
rendered chart pod against `restricted` with
[`deploy/k8s/check-pod-security.py`](../deploy/k8s/check-pod-security.py).

Then run
[`deploy/k8s/make-deployer-kubeconfig.sh`](../deploy/k8s/make-deployer-kubeconfig.sh)
`[--duration 720h | --no-expiry]`:

- It refuses a namespace without `restricted`.
- It mints a token with `kubectl create token --duration`, or with
  `--no-expiry` reads a token that never expires from the Secret
  `deployer-token` (type `kubernetes.io/service-account-token`), creating it
  if needed.
- It writes `~/.kube/chatofy-deployer.yaml` (0600) without ever printing the
  token.
- It keeps the file only if it can deploy in `chatofy` and cannot read
  Secrets, bind cluster roles or see kube-system.

Store it with
`gh secret set K8S_DEPLOYER_KUBECONFIG < ~/.kube/chatofy-deployer.yaml`, and
repeat before the token expires. Prod uses `--no-expiry`, so nothing has to be
renewed; revoke it with `kubectl -n chatofy delete secret deployer-token`,
then mint and store a new one. The workflow refuses a kubeconfig that could
do more, such as the admin one.

**Helm's release records live in ConfigMaps.** Run every `helm` command
against `chatofy` with `HELM_DRIVER=configmap`, the first install and
rollbacks included. A release installed with the default driver is invisible
to the workflow, and the workflow cannot read it.

### Rollback on the cluster

A rollback must stick: otherwise the next green push to `main`
rolls the release forward again. Rollbacks therefore set a **deploy hold**,
stored as a key of the ConfigMap `deploy-holds`
([`deploy/k8s/deploy-hold.sh`](../deploy/k8s/deploy-hold.sh)
`list | get | set | clear`), and automatic runs skip a held release with a
notice.

- One service:
  [`deploy/k8s/rollback-service.sh <svc> [revision] [reason]`](../deploy/k8s/rollback-service.sh).
  It holds the release, then runs `helm rollback`; without a revision it goes
  to the previous one (`helm history <svc> -n chatofy` lists them). Do not run
  a bare `helm rollback`. If you did, follow it with
  `deploy/k8s/deploy-hold.sh set <svc> "<why>"`.
- A dispatch of a commit other than main's tip
  (`-f service=<svc> -f ref=<sha>`) also holds the release at that commit, and
  runs the backup and smoke test on the way.
- To release a hold: fix forward on `main`, then dispatch
  `-f service=<svc> -f release_hold=true`. That deploys main's tip and clears
  the hold. `deploy/k8s/deploy-hold.sh clear <svc>` releases it without
  deploying; the next automatic run then rolls the release forward.
- **A release stuck in `pending-upgrade` or `pending-install`** blocks every
  later run, which fails and names it. This happens when a run is killed
  mid-upgrade. First make sure no rollout is still running, then run
  `deploy/k8s/rollback-service.sh <svc>`.
- A migration that must be undone: restore that schema's pre-deploy dump
  (`pre-deploy/<svc>/`) with `pg_restore -n <svc> --clean` from the operator's
  desktop, the only place the age key exists. Do this only after confirming
  that no later writes matter. A code rollback does not undo a migration.
- **Rollback floor:** once `SELECT count(*) FROM workspace."Team"` is above 0,
  never deploy a commit that is not a descendant of the teams merge,
  `8ad036c86be6d86e3ffbcfb1afc172a1a453eb09`
  (`git merge-base --is-ancestor 8ad036c8 <ref>` must succeed). Code older than
  teams matches personal library routes on `ownerId` alone, so an author would
  list, rename and delete team rows, even after leaving the team. Fix forward
  instead.
- Stop all rollouts: `gh workflow disable deploy-k8s.yml`, or delete the
  secret. Prod is unaffected either way.

### Cutover

[`deploy/k8s/cutover/cutover-runbook.md`](../deploy/k8s/cutover/cutover-runbook.md)
is the record of how production moved. It owns the preflight, the step timings
and every command; the tools it calls sit beside it. The cutover ran on
2026-12-01 from 15:54 to 16:06 ICT, about 12 minutes of downtime.

**The rollback window closed on 2026-12-01.** Compose prod, `deploy.yml` and the
single-schema migration chain were removed, so the runbook's fast and full
rollbacks to compose no longer apply. Its rollback scripts were removed; git
history has them. The compose Postgres and Redis volumes are kept 30 more days
as cold history only. Dev and
the e2e suites keep running all five services in one process through
`apps/api/src/app.module.ts`, each on its own schema.

### Backups and the restore drill

- **Scheduled:** the `pg-backup` CronJob in `chatofy-infra`, every 6 hours on
  prod, `age`-encrypted to a public key and uploaded to `chatofy-db-backups`.
  The private key is only on the operator's desktop, so nothing in the cluster
  can read a backup back.
- **Before each rollout:** `deploy/k8s/backup-schema.sh <svc>`, one schema, kept
  under `pre-deploy/<svc>/`.
- **Drill:** [`deploy/k3s/restore-drill.sh`](../deploy/k3s/restore-drill.sh) on
  the desktop. It refuses a newest dump older than 26 h or a bucket that is
  published, restores into a throwaway pod, and checks roles and grants. Health
  checks for the CronJob are in
  [`deploy/k3s/README.md`](../deploy/k3s/README.md#verification).

### OCI cost gate

The cloud node is OCI A1 at 4 OCPU / 24 GB on a pay-as-you-go account, so a
change in what Oracle meters would bill. The check on 2026-12-01 found both A1
lines (OCPU and memory) metered at $0. It is watched three ways:

- the budget `zero-spend-guard` ($1), alerting on 1% actual and 100% forecast;
- a compartment quota capping A1 at 4 cores and 24 GB, so a second instance is
  refused rather than billed;
- [`deploy/oci/check-a1-cost.sh --since <date>`](../deploy/oci/check-a1-cost.sh),
  which exits 1 if any A1 SKU has billed more than $0. It needs a live OCI CLI
  session (`oci session authenticate --region ap-singapore-1`).

If it ever fails, [`deploy/oci/resize-a1-to-2-12.sh`](../deploy/oci/resize-a1-to-2-12.sh)
shrinks the node to 2 / 12; see
[the 2/12 fallback](./architecture/microservices-and-k3s.md#the-212-fallback).

### Tailscale check

The two sites reach each other only over Tailscale, and only a direct path is
fast enough. When translate misbehaves while everything else works, check the
WAN first:

```bash
tailscale status                     # both nodes online
tailscale ping <cloud node name>     # "via <ip>:<port>" is direct; "via DERP" is the slow relay
kubectl get nodes -L site            # both Ready
```

A DERP path, or a route to the other site's pod subnet missing after a
`tailscaled` restart, shows as translate refusing while the cloud services
answer. The k3s units restart with `tailscaled` for that reason (see
[Cluster bootstrap](#cluster-bootstrap)); the MTU and route notes are in
[`deploy/k3s/README.md`](../deploy/k3s/README.md#mtu).

## Known gaps

- **Chinese speech has limits that are known and not fixed.** Kokoro spells Latin acronyms letter by letter ("ChatGPT"); `℃` and `¥` are not verbalized before synthesis; nobody has yet listened to the zh voices (47 `zf_xiaoxiao`, 51 `zm_yunxia`) for naturalness — they were chosen by round-trip intelligibility. Traditional-script output and Cantonese are out of scope.
- **Rebuild the extension after a registry change.** A build from before zh drops its whole saved-context list once any glossary entry has a zh side; builds since read the list entry by entry. Every published release (`extension-v0.2.0` on) already reads it entry by entry, so only an older local build needs a rebuild-and-reload.

- **No WebSocket keepalive.** Cloudflare drops idle sockets after roughly 100 seconds, and a user pausing mid-conversation is ordinary. Localhost development never exercises this. The minimal fix is server-side (`ws.ping()` in the gateway); client reconnect is a larger follow-up.
- **The deploy runner lives on the desktop and the repository is public.** What bounds it:
  - _The custom label_: bare `self-hosted` matches any runner, so only a job asking for `chatofy-k8s` lands there.
  - _No `pull_request` trigger_, and that was never the whole guard. `workflow_run` is itself reachable from a pull request, so the guard job's `if:` requires the triggering run to have come from a push to this repository's `main` (`head_repository.full_name` and `head_branch`), not merely to have succeeded.
  - _The credential it holds_: the deployer kubeconfig is namespace-scoped, cannot read Secrets, and is refused by the workflow if it could do more.
- **A pull request can still edit workflow files.** For `pull_request`, the workflow that runs is the one _"in the context of the merge commit"_, so a fork PR could point a job at the `chatofy-k8s` label and reach this host. The guard above does not cover that path, because it is not a `workflow_run`. The control that does is the repository's fork-PR approval policy, now `all_external_contributors`: no fork PR workflow runs until a maintainer approves it. Reviewing a PR that touches `.github/workflows/**` is therefore a security review, not a style review.
- **No single-key Secret update.** `generate-prod-secrets.sh --apply` replaces all nine Secrets and is written for a window with everything scaled to 0; see [Configuration](#configuration).
- **Nothing seeds the speech models.** A new or renamed model is a by-hand download before the sidecar rolls out; see _Model weights_ under [Prerequisites outside the charts](#prerequisites-outside-the-charts).
