# Deployment guide

How Chatofy reaches production, and what has to be true for it to work.
Production runs on a two-node k3s cluster: an OCI A1 cloud node and the
maintainer's desktop, joined over Tailscale and published through a Cloudflare
Tunnel whose connector runs in the cluster. `deploy-k8s.yml` deploys it from a
self-hosted runner on the desktop. Start at
[Production on k3s](#production-on-k3s); why it is shaped this way is in
[system-architecture.md](./system-architecture.md#services-and-sites).

Until 2026-12-01 production was a Docker Compose stack on the desktop. That
stack is stopped, not removed: its Postgres and Redis volumes are the rollback
store for 14 days after the cutover, and the compose sections below describe it
for that rollback only. Removing it is a separate change after the window.

- Web — <https://chatofy.quanganh208.dev>
- API — <https://chatofy-api.quanganh208.dev>

Page analytics is **Cloudflare Web Analytics** on the web zone. Cloudflare injects the
beacon at the edge, so it needs no code, but the web CSP must name its two origins
(`static.cloudflareinsights.com` for the script, `cloudflareinsights.com` for reports;
see `CLOUDFLARE_INSIGHTS` in `apps/web/next.config.ts`). The CSP is fixed at build
time, so the beacon starts counting after the next web image deploy. If Web Analytics
is turned off for the zone, remove both origins from the CSP.

## The two compose stacks

Dev and the former production stack run **side by side on one host**, sharing
nothing. Isolation is by compose project name, published port, and volume. Since
the cutover the `chatofy_prod` api, web and speech containers are stopped; its
postgres and redis stay up as the rollback store.

|                | dev (`docker-compose.yml`)       | production (`docker-compose.prod.yml`) |
| -------------- | -------------------------------- | -------------------------------------- |
| project        | `chatofy`                        | `chatofy_prod`                         |
| postgres       | `127.0.0.1:5432`                 | `127.0.0.1:5433`                       |
| redis          | `127.0.0.1:6379`                 | `127.0.0.1:6380`                       |
| api            | host `:3000` (not containerised) | `127.0.0.1:4000`                       |
| web            | host `:3001` (not containerised) | `127.0.0.1:4001`                       |
| local-stt      | `127.0.0.1:8002`                 | `127.0.0.1:8012`                       |
| local-tts      | `127.0.0.1:8003`                 | `127.0.0.1:8013`                       |
| speech threads | 8 each                           | 4 each (both stacks share 16 cores)    |

Every production port binds `127.0.0.1`. The tunnel reaches them over loopback,
so nothing needs to listen on `0.0.0.0`.

## Configuration

**On the cluster**, configuration is one Kubernetes Secret per service, built by
the owner with
[`deploy/k8s/cutover/generate-prod-secrets.sh`](../deploy/k8s/cutover/generate-prod-secrets.sh)
from the compose env file below: shared values are carried over by key name,
and the database passwords, the Redis password and the internal tokens are
generated fresh. Which Secret holds which key is in
[`deploy/helm/README.md`](../deploy/helm/README.md#secrets); non-secret values
are in `deploy/helm/values/` and its `prod/` overlays. A key changed in
`prod.env` reaches the cluster only through a rebuild and `--apply` of the
Secrets, then a rollout of the services that read it.

The rest of this section is the compose configuration. The env file is still
the owner's source for the Secrets.

The production environment file lives **outside the repository** at
`~/.config/chatofy/prod.env`, mode `600`. It is deliberately not in git and
deliberately not in GitHub Actions secrets — the deploy target is the same
machine that runs the workflow, so routing secrets through GitHub would add
exposure and buy nothing. `prod.env.example` in the repo root lists every
key, and [environment-variables.md](./environment-variables.md) explains each
one; read them before changing anything, as several values are forced rather
than chosen.

`prod.env.example` is also the canonical key list: the deploy workflow runs
`scripts/check-prod-env.mjs` first and refuses to continue if `prod.env` lacks a
key the example sets, or sets one the example does not list (a commented
`# KEY=` line counts as listed but optional). The output names keys, never
values. Run it by hand with
`node scripts/check-prod-env.mjs ~/.config/chatofy/prod.env`.

**Every** compose invocation must pass it:

```bash
docker compose -f docker-compose.prod.yml --env-file ~/.config/chatofy/prod.env <cmd>
```

Omit `--env-file` and compose refuses to run at all: `POSTGRES_PASSWORD`,
`NEXT_PUBLIC_API_BASE_URL` and `WEB_BASE_URL` are required interpolations
(`${VAR:?…}`), so every command fails while loading the file. The env file path
read by `env_file:` on api and web (`CHATOFY_ENV_FILE`) and the model
directories (`STT_MODELS_DIR`, `TTS_MODELS_DIR`) default to their places under
`$HOME` in `docker-compose.prod.yml`; set them only to move them, and only as
absolute paths — compose does not expand `~` there.

### Values that are not free choices

| Key                                 | Constraint                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                          | Not in prod.env — both Docker images set `production`. The schema is a strict enum with no `staging`, and any other value also flips the web CSP onto its `unsafe-eval` dev branch.                                                                                                                                                                                       |
| `WEB_BASE_URL`                      | The public origin, written once and read three ways: mailed links, the web's `metadataBase` (and with it every absolute URL crawlers read — canonical, `robots.txt`, `sitemap.xml`, JSON-LD, `/index.md`, `/llms.txt`), and `AUTH_URL` below. The API refuses to boot in production while this is the default. Changing the domain is this key alone.                     |
| `AUTH_URL`                          | **Not set by hand** — `docker-compose.prod.yml` derives it from `WEB_BASE_URL`. It is still required despite `trustHost: true`: without it Auth.js builds OAuth callbacks from the container's bind address (`0.0.0.0:3001`), which Google rejects as a policy violation — the Cloud Console looks correct while sign-in fails.                                           |
| `NEXT_PUBLIC_API_BASE_URL`          | Read at **build** time. It is inlined into the bundle _and_ generates the CSP `connect-src`, including the `wss://` origin. Changing it is a rebuild, never a restart.                                                                                                                                                                                                    |
| `CORS_ORIGIN`                       | Optional and normally unset: unset means the origin of `WEB_BASE_URL`. Set it only to allow extra origins (comma-separated) — never `*` in production, since credentials mode is enabled only when it is not the wildcard.                                                                                                                                                |
| `SMTP_USER` / `SMTP_PASS`           | Both required: production refuses to boot without them (loud); a blank value is treated as absent for the same reason. Host and port default to Gmail SMTPS (`SMTP_HOST`/`SMTP_PORT` are overrides only); From falls back to `SMTP_USER` unless `MAIL_FROM` is set.                                                                                                       |
| `TRUST_PROXY_HOPS`                  | **Not set by hand** — pinned to `1` (measured at the origin) in the api service of `docker-compose.prod.yml`. Wrong values fail silently by collapsing the per-IP auth rate limit into one shared bucket.                                                                                                                                                                 |
| `R2_*`                              | All five (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`) or none. A partial set disables avatars **and conversation recordings** rather than half-working. Unlike `SMTP_*`, this does **not** refuse to boot — it warns, and the two avatar routes plus the two recording routes answer 409. See _Object storage_ below. |
| `R2_PUBLIC_BASE_URL`                | Read by **both** services — at runtime by the API, at **build** time by web, which bakes it into the CSP `img-src`. Changing the origin is therefore a **web rebuild**, not only an API restart.                                                                                                                                                                          |
| `STT_MODELS_DIR` / `TTS_MODELS_DIR` | Optional overrides of the compose defaults; absolute paths only. `services/local-*/models` is gitignored with zero tracked files, so a relative path resolves to an empty directory inside the runner's checkout.                                                                                                                                                         |

## The compose deploy pipeline (stood down)

This section describes the compose path, which no longer deploys production:
`DEPLOY_TARGET` is `prod`, so its job is skipped. It stays documented because the
fast rollback sets `DEPLOY_TARGET` back and runs compose again.

`.github/workflows/deploy.yml`, triggered by `workflow_run` on the **CI**
workflow (`branches: [main]`, gated on `conclusion == 'success'`), plus
`workflow_dispatch` for manual runs and rollback. Its job is skipped, dispatch
included, while the repository variable `DEPLOY_TARGET` is `prod`: prod then
runs on the cluster and deploys through `deploy-k8s.yml`.

`on: push` is deliberately not used: it starts the deploy _in parallel with_ CI,
which reads like a gate and is not one. `pull_request` is deliberately absent and
must stay absent — this executes on a self-hosted runner on a personal machine.

Being a `workflow_run` is not by itself enough, either: that event is reachable
from a pull request, and GitHub's guidance is to avoid it with untrusted code
"including from pull request forks", since the triggered workflow is privileged.
The job therefore also requires the triggering run to have come from a push to
this repository's `main`, and skips the job entirely otherwise — a job-level
`if:`, so that a refused run never even allocates the runner. See the security
notes under _Known gaps_ for what that does and does not cover.

Step order, and why:

```
checkout(head_sha) → check prod.env → build → seed weights → pg_dump → migrate → up -d --wait → smoke(local) → smoke(tunnel) → tag → prune
```

- **checkout `head_sha`** — under `workflow_run` the default checkout is not necessarily the commit CI validated.
- **check prod.env first** — a drifted env file stops the deploy before any image is built or container touched.
- **build every compose profile, one service at a time** — the step refuses a profile it does not build, because a `migrate` or seed image left stale reports success while shipping nothing; serial because concurrent builds saturated the uplink.
- **a build retries only on a transient network error** — each service build goes through `scripts/retry-transient-build.mjs`: up to 3 attempts, 15 s then 45 s apart, and only when the output names a DNS lookup failure, `dial tcp`, `i/o timeout`, `TLS handshake timeout`, `connection reset` or `failed to do request`. The host's resolver occasionally answers `server misbehaving` for a few seconds, and resolving the `# syntax=` frontend image is the first registry lookup a build makes, so that blip failed deploys a plain rerun passed. Any other build error fails on the first attempt.
- **backup before migrate** — the dump must land between the build and the schema change, and is asserted non-empty. A zero-byte dump is worse than none because it invites trusting it.
- **migrate as its own step** — a failed migration aborts before any running container is replaced, so the old stack keeps serving. It runs from the image's `builder` target, because `prisma` is a devDependency and is not in the runtime image.
- **tunnel smoke asserts the CSP** names the production API origin. A 200 on the page is not sufficient evidence: a stale web image serves a healthy-looking page whose policy names the wrong origin, and the browser then blocks every request.

The API build passes no `SERVICE` build argument and no target, so it gets the
monolith image. `.github/workflows/images.yml` builds and publishes the split
stack's images to GHCR on every push to `main`, for amd64 and arm64; nothing
deploys them yet:

- `chatofy-<svc>:<sha>`: one per API service (`--build-arg SERVICE=<svc>`).
- `chatofy-migrate:<sha>`: the Prisma CLI and every service's schema and
  chain (`--target migrate`). Run it as
  `docker run -e SERVICE=<svc> -e <SVC>_DATABASE_URL='postgresql://<svc>_svc:…@host/db?schema=<svc>' ghcr.io/<owner>/chatofy-migrate:<sha>`.
  It runs `migrate deploy` by default. The only other commands it accepts are
  `migrate status` and `migrate resolve --applied|--rolled-back <migration>`.
  It refuses anything else, including `--config`, `--schema` and `--url`.
- `chatofy-web:<env>-<sha>`: `staging` and `prod`, each with its own API
  origin baked in. The origins come from the repository variables
  `STAGING_API_BASE_URL` / `PROD_API_BASE_URL`, and the R2 origins from
  `STAGING_R2_PUBLIC_BASE_URL` / `PROD_R2_PUBLIC_BASE_URL`. Prod falls back to
  the origins above. Until `STAGING_API_BASE_URL` is set
  (`gh variable set STAGING_API_BASE_URL --body https://<host>`), staging web
  is skipped with a notice and not published. Prod builds and publishes on
  its own either way. Once staging is enabled it also needs
  `STAGING_R2_PUBLIC_BASE_URL`, or its legs fail before building: an image
  without the R2 origin blocks every avatar in its CSP `img-src`. Staging's is
  `https://chatofy-next-cdn.quanganh208.dev`, reserved for a staging bucket
  that does not exist yet. It must never be the prod media origin: staging's
  scrubbed data still names prod object keys (see
  [`deploy/helm/README.md`](../deploy/helm/README.md#secrets)).

See [Per-service images](./architecture/modules-extension-ci.md#cicd).

Runs are serialized (`concurrency: deploy-prod`, never cancelling in progress —
a run can be sitting between backup and migrate) and bounded by
`timeout-minutes: 30`.

## Migrations that are not zero-downtime

`deploy.yml` runs `migrate` **before** `up -d --wait`, so a schema change lands
while the previous containers are still serving. That is correct for an additive
migration and unsafe for a destructive one, and the pipeline cannot tell them
apart.

**Nothing in the pipeline waits for a human.** The deploy fires on
`workflow_run` as soon as CI is green on `main`, the job declares no
`environment:`, and GitHub's approval gate lives on the environment — so there is
no protection rule to trip and no step that pauses. A maintenance window is
something an operator does INSTEAD of letting a push deploy, by holding the merge
until they are at the keyboard. Written down here it looks like a gate; in the
pipeline it is not one.

The chain starts from a single baseline, `20261104064523_init`, squashed on 2026-11-04 from the
eleven migrations applied since the previous baseline (`20260917024800_init`,
itself a squash of ten, on 2026-09-17). Every one of them had shipped to
production; the squash reproduces their end state exactly and changes no DDL,
verified by applying both chains to empty databases and diffing
`pg_dump --schema-only`. Production compared the same way matches in every type,
constraint and index, differing only in column order on three tables and in three
unused extensions, all from before the first squash.

What that means operationally:

- **On a fresh database** the baseline is pure creation — tables, indexes and the
  `pg_trgm` extension the trigram index needs. Later destructive migrations act on
  empty tables there, so a fresh database never needs a window.
- **On the production database**, which had the old chain recorded, the baseline
  must never be _applied_. Its ledger row is written with
  `migrate resolve --applied` after deleting the old rows, and the tables are left
  untouched; the README has the exact commands. Production's ledger was replaced
  this way on 2026-11-04, before the deploy that carried the squash reached its
  migrate step. `migrate deploy` does NOT refuse safely against an old ledger: it
  tries to apply the baseline, fails with P3018 on the first `CREATE TABLE`, and
  records a failed row that blocks every later deploy with P3009 until the ledger
  is replaced.
- **Rolling back to a ref from before 2026-11-04** therefore needs the ledger
  swapped back first: restore `_prisma_migrations` from a pre-squash dump in
  `~/chatofy-backups`, or delete its rows and `migrate resolve --applied` each old
  migration name from that ref's `apps/api/prisma/migrations/`.

The rest of this section is the procedure for running one. It is not
hypothetical: two destructive migrations have already shipped this way — see
_The two language-registry migrations_ below.

A destructive migration is run inside a window, since the roll-out is not atomic:

```bash
ENV=~/.config/chatofy/prod.env
docker compose -f docker-compose.prod.yml --env-file "$ENV" stop api web
docker compose -f docker-compose.prod.yml --env-file "$ENV" --profile migrate run --rm migrate
docker compose -f docker-compose.prod.yml --env-file "$ENV" up -d --wait
```

Give it a guard that aborts rather than destroying rows nobody reviewed — the
squashed `rekey_meeting_minutes` raised if `MeetingMinutes` held any row, and
that is the pattern to copy. The reason it matters: `migrate deploy` reports
migration NAMES and not per-statement row counts, and the deploy step checks only
the exit code, so an unguarded destructive statement would take rows with nobody
the wiser. `pg_dump` first regardless; the pipeline already does.

**If such a guard fires, clear the failed attempt before deploying anything
else.** Prisma records the aborted run in `_prisma_migrations` as failed, and
from then on EVERY `prisma migrate deploy` against that database exits
immediately with **P3009** without applying anything — including the migrate step
of a `workflow_dispatch` rollback to an older ref, which is exactly the command
reached for next. When the guard is the migration's first statement and the file
runs in one transaction, nothing was applied and the honest record is
`--rolled-back` (`--applied` would tell Prisma the DDL ran):

```bash
docker compose -f docker-compose.prod.yml --env-file ~/.config/chatofy/prod.env \
  --profile migrate run --rm migrate \
  ./node_modules/.bin/prisma migrate resolve \
  --rolled-back <the-migration-that-aborted>
```

Restoring the pre-deploy dump instead also clears it, since `_prisma_migrations`
is in the dump. Deal with the rows the guard found first, either way.

### The two language-registry migrations

Two destructive migrations, both from the pluggable-languages work, sort in the
order they had to deploy in. Both are applied in production (they shipped with
the pluggable-languages merge on 2026-09-29; the production `_prisma_migrations`
ledger lists both as finished). Both were folded into the 2026-11-04 baseline, so
their files no longer exist on `main`: what follows is a historical rehearsal
record, and its rollback path applies only to a ref from before that squash.

1. `20260928114332_glossary_terms_by_language` — drops `GlossaryTerm.vi`/`.en`,
   replaces them with one `terms` JSONB column (a language-keyed map).
2. `20260928125252_conversation_languages` — drops `Conversation.direction`
   and `ConversationTurn.targetText`, replaces them with `Conversation.languages` (`text[]`) and `ConversationTurn.sourceLanguages` (`text[]`) /
   `translations` (JSONB).

Both were rehearsed against a restore of the actual production dump (not a
synthetic fixture) before release. The phase-04 and phase-06 implementation
reports that recorded it (row counts, before/after snapshots, and the exact
`pg_restore`/`prisma migrate deploy` commands run) were later removed from the
tree; they survive in git history, in the parent of commit `953b93de`.

**Down-SQL, applied in REVERSE order (`conversation_languages` first, then
`glossary_terms_by_language`) if a rollback is needed without restoring the
dump:**

Each block ends by deleting its migration's row from `_prisma_migrations`,
inside the same transaction. That ledger edit is the step that makes the
rollback complete, and it cannot be done with Prisma's CLI:
`prisma migrate resolve --rolled-back` only accepts a migration recorded as
FAILED, and against one that applied cleanly it exits with **P3012** ("cannot be
rolled back because it is not in a failed state") and leaves the ledger alone.
A ledger that still lists both names after the schema is reverted breaks both
directions: `migrate deploy` from the pre-merge ref stops on names missing from
its migrations directory, and `migrate deploy` from head later SKIPS both as
already applied, booting the new API against the old columns. Deleting the row
in the same transaction as the DDL means the ledger and the schema cannot
disagree — either both change or neither does.

`20260928125252_conversation_languages` (apply first). The guard runs FIRST,
before any destructive step, and the whole block is one transaction — a guard
placed after the `ALTER`/`UPDATE` statements below it still ran on already-
mutated state, and a mid-script failure without `BEGIN`/`COMMIT` left the
table half-migrated with no way back but a restore:

```sql
BEGIN;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM "Conversation" WHERE array_length("languages",1) <> 2)
  THEN RAISE EXCEPTION 'conversations with other than two languages exist; restore the dump instead'; END IF; END $$;
ALTER TABLE "Conversation" ADD COLUMN "direction" TEXT;
UPDATE "Conversation" SET "direction" = "languages"[1] || '_to_' || "languages"[2];
ALTER TABLE "ConversationTurn" ADD COLUMN "targetText" TEXT;
UPDATE "ConversationTurn" SET "targetText" = coalesce("translations" ->> (CASE WHEN "sourceLanguages"[1] = 'vi' THEN 'en' ELSE 'vi' END), '');
ALTER TABLE "Conversation" ALTER COLUMN "direction" SET NOT NULL, DROP COLUMN "languages";
ALTER TABLE "ConversationTurn" ALTER COLUMN "targetText" SET NOT NULL, DROP COLUMN "sourceLanguages", DROP COLUMN "translations";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20260928125252_conversation_languages';
COMMIT;
```

`20260928114332_glossary_terms_by_language` (apply second). Same rule, and
the check itself has to change shape to keep it: it used to read the NEW
`vi`/`en` columns for `NULL` after the `UPDATE` populated them, which is
exactly the ordering being fixed here — restored to run first, it instead
reads the JSONB `terms` column directly, checking for the KEYS `UPDATE` is
about to read from rather than the columns it is about to write:

```sql
BEGIN;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM "GlossaryTerm" WHERE NOT ("terms" ? 'vi' AND "terms" ? 'en'))
  THEN RAISE EXCEPTION 'entries without vi/en exist; restore the dump instead'; END IF; END $$;
ALTER TABLE "GlossaryTerm" ADD COLUMN "vi" TEXT, ADD COLUMN "en" TEXT;
UPDATE "GlossaryTerm" SET "vi" = "terms"->>'vi', "en" = "terms"->>'en';
ALTER TABLE "GlossaryTerm" ALTER COLUMN "vi" SET NOT NULL, ALTER COLUMN "en" SET NOT NULL, DROP COLUMN "terms";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20260928114332_glossary_terms_by_language';
COMMIT;
```

Run each block in one `psql` session with `-v ON_ERROR_STOP=1`, so a failed
guard stops the script at the `RAISE` instead of carrying on to the `COMMIT`
(which then only rolls back). Afterwards
`SELECT migration_name FROM "_prisma_migrations"` must list neither name. Do not
also run `migrate resolve` for either migration: there is no failed row for it
to act on.

Rolling forward again later needs nothing extra — with both rows gone,
`migrate deploy` from head sees both migrations as pending and applies them in
folder order, guards included. That whole round trip (deploy at head → both
blocks → deploy from a migrations directory without the two → deploy from head)
was rehearsed on a throwaway Postgres 16 container on 2026-09-29; the
`resolve --rolled-back` step it replaces was confirmed to fail with P3012 in the
same run.

**Two rollback paths exist, and they must never be mixed within one
incident:**

- **Down-SQL (with its ledger deletes) + `workflow_dispatch` to the pre-merge
  ref** — rolls back schema and code by hand, keeping whatever rows were
  written after the window.
- **`pg_restore` of the dump taken immediately before the window** — rolls
  back schema, code AND data together, since `_prisma_migrations` is itself
  part of the dump.

Both leave the ledger reading "these two migrations never ran", but by
different routes, and they do not compose: running the down-SQL after a
`pg_restore` hits columns that are already gone and aborts, and restoring the
dump after the down-SQL throws away the rows the down-SQL was chosen to keep.
Choose one for the whole incident.

## Redis, and the one volume you must not lose

Refresh-token families live in Redis. The API **boots without it** — a stopped
Redis costs new sign-ins and token renewals and answers `503`, never `401`, so an
outage does not sign anybody out — but an EMPTY one is a different thing
entirely.

**`chatofy_prod_redis_data` is load-bearing, not tidiness.** A reachable-but-empty
Redis is neither "up" nor "down": every refresh token reads as not-found, the API
answers a clean `401`, and every client treats a 401 as proof the session is dead.
That is an instant, silent, total logout of every user. Routine ops actions all
produce it — a container recreated against a fresh volume, a restored snapshot,
an AOF rewrite failure, an operator `FLUSHALL`, a failover to a replica that never
synced, or an eviction.

A handful of settings and one volume stand between routine operations and that
outage, and all of them are already in `docker-compose.prod.yml`:

- `--appendonly yes` plus the named volume, so a restart does not start empty;
- `--maxmemory 256mb` **with** `--maxmemory-policy noeviction`, plus
  `mem_limit: 512m` above them. The policy on its own is a no-op: `noeviction` is
  Redis's own default and `maxmemory` defaults to unlimited, so a Redis carrying
  only the policy flag never evicts _and_ never refuses — it grows until the host
  OOM killer picks a victim, which may be postgres or api rather than redis. The
  explicit ceiling is what bounds it; `noeviction` is what makes reaching it a
  loud refusal to write rather than a silent eviction of live session keys. So
  verify the **ceiling**, which is the configured half — the policy answers
  `noeviction` on a completely untouched image and can never fail:

  ```bash
  docker compose -f docker-compose.prod.yml --env-file ~/.config/chatofy/prod.env exec redis redis-cli config get maxmemory
  docker compose -f docker-compose.prod.yml --env-file ~/.config/chatofy/prod.env exec redis redis-cli config get maxmemory-policy
  ```

`REDIS_URL` is **pinned in compose** (`redis://redis:6379`) under the api
service's `environment:`, which outranks `prod.env` — derived from the compose
network so it cannot drift, the same treatment `DATABASE_URL` gets. Set it in
`prod.env` only if Redis ever moves off that network; the URL carries credentials
as `redis://:password@host:port` if it is ever exposed beyond loopback and the
compose network.

Working-set note, so it is sized before it bites: spent token records are
retained for their family's remaining life _because that retention is the reuse
detection_. At roughly 144 rotations per day per active session that is ~4,300
keys per session-month. Fine at current scale, and far under the 256 MB ceiling;
what that ceiling buys is that exhausting it is Redis refusing writes — no
logins, no renewals, loudly — rather than a slow degradation or a host OOM. Size
it before any real growth.

## Deploying the refresh-token change

**Deploy the API and web together.** The pipeline already does: `deploy.yml`
replaces both in a single `docker compose up -d --wait`, so the automated path is
correct as it stands and needs no ordering change. Nothing below is a defect to
fix; it is the reason not to split that step.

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

## Rollback (compose)

On the cluster, rollback is per release; see
[Production on k3s → Rollback](#rollback-on-the-cluster). Returning production
from the cluster to compose is the cutover runbook's fast or full rollback
([`deploy/k8s/cutover/cutover-runbook.md`](../deploy/k8s/cutover/cutover-runbook.md)).
What follows applies to the compose stack.

Two different failures with two different answers:

- **Bad code** — `workflow_dispatch` with an earlier ref. The layer cache makes the rebuild fast.
  A ref older than the env consolidation (`4412b521`) needs the prod.env of its time, and no copy of it is kept. Its deploy refuses any key its `prod.env.example` does not list and any it lists that is missing, so add back every live key of `git show <ref>:prod.env.example` before dispatching. The values that are not secrets are fixed: `NODE_ENV=production`, `CORS_ORIGIN` equal to `WEB_BASE_URL`, `TRUST_PROXY_HOPS=1`, `POSTGRES_USER=chatofy`, `POSTGRES_DB=chatofy`, `GOOGLE_CLIENT_IDS` equal to `AUTH_GOOGLE_ID`, `AI_TRANSLATION_PROVIDER=deepseek`, `CHATOFY_ENV_FILE=$HOME/.config/chatofy/prod.env` and the two model paths under `$HOME/chatofy/models/`, all spelled out as absolute paths. Optional lines that keep production as it was: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `CONFERENCE_ENABLED=true`, `NEXT_PUBLIC_CONFERENCE_ENABLED=true` and `PROD_LOCAL_STT_LID=on` — without the last three, meetings and language identification switch off. Forgetting a required key fails safely at config time, before any container moves.
  A ref older than the change that made `commandcode` the default translation host needs `AI_TRANSLATION_PROVIDER=commandcode` added to prod.env first, or it translates on that ref's default (`deepseek`).
- **Bad migration** — `pg_restore` from the dump taken immediately before it. `prisma migrate deploy` is forward-only, so re-deploying older code rolls back _code_ and never _schema_; when a migration is destructive this is the only path.
- **Rollback floor** — once `SELECT count(*) FROM "Team"` is above 0, never dispatch a ref unless `git ls-tree -r <ref> --name-only | grep -c '_add_teams/migration.sql'` prints 1. Code older than the team migration matches personal library routes on `ownerId` alone, so an author would list, rename and delete team rows, even after leaving the team. Fix forward instead. The floor is `8ad036c86be6d86e3ffbcfb1afc172a1a453eb09`, the teams migration merge.

Backups live in `~/chatofy-backups` (14 retained).

**Language identification** is always on in the STT sidecar (its own
`LOCAL_STT_LID` defaults to on). The production switch `PROD_LOCAL_STT_LID`, whose
off/on rollback was rehearsed on 2026-10-23, has since been removed; turning LID
off now means setting `LOCAL_STT_LID=off` on the local-stt service in
`docker-compose.prod.yml` and deploying. Without it two-way starts run declared (the
web says so) and Auto-detect is refused. The STT sidecar needs `mem_limit: 5120m` and the Docker VM was raised to 10 GiB
(`MemoryMiB` in `~/.docker/desktop/settings-store.json`, then `docker desktop
restart`, which restarts every container).

## Object storage (R2): avatars and conversation recordings

Avatar bytes live in a Cloudflare R2 bucket served through a public custom
domain. Nothing is written to the API's filesystem — the prod `api` service has
no volume — and R2 needs no service in `docker-compose.prod.yml`, only
credentials, one build arg, and the deploy assertion below.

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
4. Put all five `R2_*` values in `prod.env`. Do this _before_ deploying, since
   `R2_PUBLIC_BASE_URL` is also a build arg for web.
5. **Rebuild the web image.** The origin is compiled in; `up -d` alone does not
   pick it up.

### One origin variable, read two ways

`R2_PUBLIC_BASE_URL` is a single value in `prod.env` that **both** services read,
which is what makes it impossible for them to disagree:

- the **API** reads it at runtime through `env_file` and composes every avatar
  URL from it;
- **web** takes it as a **build arg**, because `next.config.ts` bakes the CSP into
  the routes manifest at build time. (Measured, not assumed: a build made without
  the value and started with it set still serves the old header.)

It carries no `NEXT_PUBLIC_` prefix deliberately. That prefix exists to inline a
value into the _client_ bundle, and no client code reads this one — only
`next.config.ts`, which runs in plain Node at build time.

The practical consequence: **changing the origin is a web rebuild**, not only an
API restart. An operator who edits `prod.env` and restarts just the API will see
it mint new URLs immediately while the deployed CSP still forbids them, and every
avatar silently fails. The deploy smoke is the guard — it greps the served
`img-src` from the tunnel and fails the deploy unless it names the configured
origin, exactly as it already does for `connect-src`. That is the only check that
survives a missing Dockerfile `ARG`, a typo'd domain, or a stale web image.

The build arg is **defaulted, not required**, in `docker-compose.prod.yml`.
`deploy.yml` runs `compose config` before it builds anything and compose expands
every interpolation at config time, so a `:?` here would abort the entire
pipeline — api, migrate and the seed jobs included — over a profile picture.
Unset means avatars are off and everything else deploys; the smoke skips its
assertion and says so.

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

## Host prerequisites

What the desktop needs for the compose stack and its runner. The cluster's own
requirements (k3s, Tailscale, the speech model volumes) are under
[Production on k3s](#production-on-k3s) and in `deploy/k3s/README.md`.

- **Postgres `pg_trgm`** — history search uses one trigram GIN index over
  `ConversationTurn.searchText`, and `gin_trgm_ops` cannot be resolved without
  the extension. The baseline migration creates it with
  `CREATE EXTENSION IF NOT EXISTS` as its first statement, before the index that
  names it. `postgres:16-alpine` — what both compose files and the CI service run
  — ships contrib, so it succeeds there. A managed Postgres that forbids the
  extension fails on the baseline, loudly, before any table exists.

  **`unaccent` is no longer required.** It was created by a migration of its own
  and used by exactly one statement: a backfill that folded rows written before
  `searchText` existed. The squash removed both, so a database created from the
  baseline does not have the extension and does not need it — databases that
  predate the squash still carry it harmlessly. Nothing queries through it either
  way: the write path and the query path both fold text with `normalizeForSearch`
  from `@chatofy/types`, which is what makes the match diacritic-insensitive in
  both directions. That the two search suites pass against a database holding
  only `pg_trgm` and `plpgsql` is what verifies this, not the reasoning above.

- **Database collation** — no longer load-bearing for search, and worth stating
  because it once was. Matching folds case in the application before it reaches
  SQL, and compares with `LIKE` rather than `ILIKE`, so how a given collation
  folds accented uppercase (`Ộ` vs `ộ`) no longer decides whether a search works.
  A deployment initialised with `C` collation is fine for this feature.
- **Runner** — `actions.runner.quanganh208-chatofy.chatofy-local.service`, a systemd _system_ service. Labelled `[self-hosted, linux, chatofy]`; the custom label is the isolation mechanism, since bare `self-hosted` matches any runner.
- **Docker** — Docker Desktop, context `desktop-linux`, over a per-user socket. There is no `/var/run/docker.sock` on this host.
- **Docker must survive a reboot unattended**, and that takes _two_ things, not one. Docker Desktop is a systemd _user_ service, so (a) **linger must stay enabled** (`loginctl enable-linger quanganh208`) or the user manager never starts at boot, and (b) `~/.config/systemd/user/docker-desktop.service` must stay in place. That file is a local replacement for the packaged unit, which requires `graphical-session.target` and is enabled only into `graphical-session.target.wants/`. Under lightdm + Cinnamon that target is never activated — measured, while logged into the desktop — so the packaged unit starts neither at boot nor at login, and Docker only ever came up when someone launched the app by hand. The replacement depends on `basic.target` and is wanted by `default.target`. Neither half is optional: the runner is a _system_ service and is always online after a reboot, so a missing daemon means a deploy that fails at the first `docker` call, and `restart: unless-stopped` cannot help either — it is honoured by a daemon that is not running. Re-check the unit after a Docker Desktop upgrade; it no longer tracks the packaged one.
- **Model weights** — `~/chatofy/models/{stt,tts}`, mounted read-only into the sidecars. Because that mount is read-only, a sidecar can never fetch a model it does not already have; the deploy's `Seed speech model weights` step is what puts weights on the host, running each sidecar's own `scripts/download_models.py` through the `seed` profile with the same directory mounted writable. Renaming or replacing a model directory is therefore a normal deploy, but a slow one — the new weights download before anything is rolled out. This gap was invisible until the first rename: the in-container download had only ever run as a cached no-op, and its first real write crash-looped the container on `EROFS`. CI cannot catch it, since CI never mounts these volumes. The STT seed also quantizes the Dewpoint display tagger in place (`fetch_dewpoint`, through `scripts/quantize_embedding.py`), downloading a 1.2 GB graph. That runs inside the Docker VM beside the live sidecars, with about 3.4 GB free: onnxruntime's own `quantize_dynamic` peaked at 5.8 GB and was OOM-killed there (exit 137), and so was a version that loaded the graph with `onnx.load` (about 3 GB). The quantizer therefore never parses the graph whole — it memory-maps the file and rewrites it at the protobuf wire level — and completes under a 600 MB container limit. It runs as a child process, so a kill there would skip the restorer instead of failing the deploy. Until that step has run, `/healthz` reports `"restore": false` and the Vietnamese display falls back to numerals only.

  **The vi display's second recognizer is one more STT download, optional.** hynt ZipFormer-150M (`hynt/ZipFormer-150M-CR-CTC-RNNT-6000h`, pinned revision `8c3d474d`, int8 encoder/decoder/joiner and `bpe.model`, ~158 MB) lands in `zipformer-vi-150m/`. A failed fetch warns and the seed exits 0. Until it is seeded, `/healthz` reports `"alternates": []` and the display is corrected by the homophone repair alone. Loaded, it costs the sidecar +87 MiB at rest and +411 MiB at the peak of four concurrent finals, which is why the prod `local_stt` limit is `4608m` rather than `4g`.

  **Mandarin (zh) adds two STT downloads, both pinned and verified before a byte is extracted.** Paraformer-zh int8 (`sherpa-onnx-paraformer-zh-2023-09-14`, 234,051,698 B tarball, sha256 `9c49fd9c…9f03` from the first fetch because GitHub publishes no digest for it; only `model.int8.onnx` and `tokens.txt` are kept, ~243 MB) is required. The CT-Transformer punctuation model (`sherpa-onnx-punct-ct-transformer-zh-en-vocab272727-2024-04-12-int8`, 64,717,756 B, sha256 `c0d5aa5f…a6e1` as GitHub publishes it; only `model.int8.onnx`, ~75 MB) is optional like Dewpoint — a failed fetch warns, the seed exits 0, and zh shows the plain transcript. Both extract streamed, one member at a time: the seed's peak for the Paraformer step measured 42 MiB under a 600 MB cap. The TTS side needs no download: zh speaks from the Kokoro v1_0 package already on disk, through the same instance as en.

  **Memory, measured 2026-10-13 with zh in.** The STT sidecar's peak under four concurrent decodes rose by about 270 MiB with Paraformer and 80 MiB more with the zh punctuation model (2,981 MiB against 2,606 MiB before, capped at 4 GiB with no swap; 0 OOM kills). The TTS sidecar rose by 6 MiB. With every zh engine loaded and four zh decodes plus four syntheses running against prod, the Docker VM's available memory bottomed at 2,754 MiB. That is above the 2.5 GiB the rollout required, with less room than the "about 3.4 GB" above: the VM's 1 GiB swap was already full before the zh work, and a sidecar that has sat idle for hours reports less than it holds (prod STT read 1.35 GiB idle and 2.26 GiB freshly restarted). Raising the VM's memory is the lever if more engines arrive.

- **Tunnel** — the ingress in `/etc/cloudflared/config.yml` is root-owned and also carries the operator's SSH ingress. **CD never touches it.** Adding a hostname is a manual, one-time change: back the file up, `cloudflared tunnel ingress validate`, then restart, keeping the catch-all rule last.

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

All four are live keys in `prod.env.example`, so `scripts/check-prod-env.mjs` refuses a
prod.env that lacks any of them.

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

**The migrations are additive.** `20261109112943_add_llm_call_record` and
`20261109114047_add_credits_ledger` only create tables and indexes, seed the `Plan` rows
and add a CHECK on the new `CreditGrant` table. They touch no existing table, so the
ordinary pipeline order is safe, and the pipeline's `pg_dump` runs before them as for
every deploy.

**Nothing new is required to boot.** Every billing key is optional in
`prod.env.example`. Until the keys are set in the host's env file, both rails report
`unavailable`, and translation is still metered against the free grant. The keys and
their sandbox and live values are in
[environment-variables.md → Billing rails](./environment-variables.md#billing-rails).

**Webhook URLs** to register with the providers:

- Polar: `https://chatofy-api.quanganh208.dev/billing/webhooks/polar`
- SePay: `https://chatofy-api.quanganh208.dev/billing/webhooks/sepay`

Both go through the tunnel like every other API route. Cloudflare Bot Fight Mode must not
challenge them, because a provider cannot answer a challenge.

**Running the credits CLI in production.** Since the k3s cutover (2026-12-01) this has
no prod path: the CLI runs only against the monolith database, the billing image leaves
it out, and `chatofy_prod_api` is stopped. The command below applies only inside the
rollback window, after a rollback to compose. See
[credits-and-billing.md](architecture/credits-and-billing.md).

The runtime image has no pnpm, so run the built file with `node` inside the API container. A command that writes asks you to type
the email or id back, so it needs `-it`:

```bash
docker exec -it chatofy_prod_api node dist/services/billing/cli/credits-grant.js <email> <credits> <reason> --prod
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
(`deploy/helm/values/prod/<svc>.yaml`) and smoked on the prod hosts, and
`deploy.yml` (compose) skips its deploy job, so only one path ever deploys
prod. The fast rollback to compose is the only reason to change it.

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
`chatofy-k8s`, never on deploy.yml's `chatofy` runner, so a long rollout
never holds up a prod deploy. Register exactly one runner with that label,
under a user that cannot read `prod.env`. One runner runs one job at a time,
and that serializes automatic and by-hand rollouts. Automatic runs share a
concurrency group, in which a newer pending run replaces an older one. That
loses nothing, because each run diffs against what runs. Each dispatch has a
group of its own, so an automatic run never cancels a queued dispatch.

**Settings.**

| Name                                           | Kind      | What                                                                                                                                                    |
| ---------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `K8S_DEPLOYER_KUBECONFIG`                      | secret    | The namespace-scoped deployer kubeconfig. Unset means the workflow is off.                                                                              |
| `DEPLOY_TARGET`                                | variable  | `staging` or `prod`. Picks the values overlay, the web image tag and the smoke origins. `prod` stops `deploy.yml`.                                      |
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
`[--duration 720h]`:

- It refuses a namespace without `restricted`.
- It mints a token with `kubectl create token --duration`.
- It writes `~/.kube/chatofy-deployer.yaml` (0600) without ever printing the
  token.
- It keeps the file only if it can deploy in `chatofy` and cannot read
  Secrets, bind cluster roles or see kube-system.

Store it with
`gh secret set K8S_DEPLOYER_KUBECONFIG < ~/.kube/chatofy-deployer.yaml`, and
repeat before the token expires. The workflow refuses a kubeconfig that could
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
- Stop all rollouts: `gh workflow disable deploy-k8s.yml`, or delete the
  secret. Prod is unaffected either way.

### Cutover and the way back to compose

[`deploy/k8s/cutover/cutover-runbook.md`](../deploy/k8s/cutover/cutover-runbook.md)
is the record of how production moved and the only procedure for moving it back.
It owns the preflight, the step timings and every command; the tools it calls
sit beside it. The cutover ran on 2026-12-01 from 15:54 to 16:06 ICT, about
12 minutes of downtime.

- **Fast rollback**, inside the window: stop the cluster's writers, export the
  billing rows written since the cutover timestamp, replay them into compose,
  flip DNS back to the host tunnel, start compose and delete `DEPLOY_TARGET`.
  Other writes since the cutover (history, glossaries, teams) are lost; that is
  the accepted trade-off. Rehearsed on staging in under 20 s of script time.
- **Full rollback**: dump the cluster database, reverse the split with
  `deploy/db-split/reverse-split.sql` in a scratch copy, restore it into
  compose, copy Redis back, flip DNS.

**The rollback window is 14 days from the cutover.** Until it closes, keep the
compose volumes, the host tunnel config in `/etc/cloudflared`, the DNS state
file the runbook names, and the cutover dump. After it closes, the compose prod
files, `deploy.yml` and the monolith migration chain are removed from the prod
path in their own changes; dev and the e2e suites keep running
`apps/api/src/app.module.ts`.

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
- **The runner is root-equivalent** through the Docker daemon. **The repository is public**, so the three rules that used to bound this no longer all hold equally, and what is left is worth stating plainly because two of them moved:
  - _The custom label_ still holds: bare `self-hosted` matches any runner, so no workflow lands here by accident.
  - _The absent `pull_request` trigger_ still holds, but it was never the whole guard. `workflow_run` is itself reachable from a pull request, and this job's `if:` now requires the triggering run to have come from a push to this repository's `main` (`head_repository.full_name` and `head_branch`), not merely to have succeeded. Before that test the job only checked `conclusion == 'success'`.
  - _The private repository_ **no longer holds at all** — it is public, which is what the previous wording anticipated: "if this repository is ever made public, that last rule stops being belt-and-braces and becomes the only thing holding."
- **A pull request can still edit workflow files.** For `pull_request`, the workflow that runs is the one _"in the context of the merge commit"_, so a fork PR could point a job at the `chatofy` label and reach this host. The guard above does not cover that path, because it is not a `workflow_run`. The control that does is the repository's fork-PR approval policy, now `all_external_contributors`: no fork PR workflow runs until a maintainer approves it. Reviewing a PR that touches `.github/workflows/**` is therefore a security review, not a style review.
