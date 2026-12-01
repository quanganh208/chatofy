# Environment variables

Every env key in Chatofy: where it lives, which process reads it, and the
reasoning that does not fit in a template comment. The templates themselves
(`.env.example`, `prod.env.example`) stay short and link here.

## Where env lives

| Environment       | File                                                                                    | Read by                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Development       | `.env` at the repo root (template `.env.example`)                                       | Docker Compose, the api, the web, prisma, benchmarks, `apps/api/scripts/create-bench-user.cjs`, VS Code's api launch config                      |
| Production        | one Kubernetes Secret per service, plus `deploy/helm/values/` and its `prod/` overlays  | each service's pod; the Secret layout is in `deploy/helm/README.md`, built from prod.env by `deploy/k8s/cutover/generate-prod-secrets.sh`        |
| Production source | `~/.config/chatofy/prod.env`, chmod 600, outside the repo (template `prod.env.example`) | `deploy/k8s/cutover/generate-prod-secrets.sh`, which builds the cluster Secrets from it; `scripts/check-prod-env.mjs` checks its key set by hand |
| Mobile            | `apps/mobile/.env`                                                                      | Expo, which reads only its own directory                                                                                                         |
| Extension         | `apps/extension/.env`                                                                   | WXT, which reads only its own directory                                                                                                          |

A variable already set in the real environment always wins over the file, in
every loader. How each dev reader finds the root file:

- api: `ConfigModule.forRoot({ envFilePath })` in `apps/api/src/libs/common/config/app-config.module.ts`, resolved from the module's own directory, so `src/` and `dist/` agree and the cwd does not matter. Absent in the images, where the module skips the missing file.
- prisma: each `apps/api/prisma/<svc>/prisma.config.ts` goes through `apps/api/prisma/service-prisma-config.ts`, which calls dotenv with the root path.
- web: `apps/web/load-root-env.ts`, imported first by `next.config.ts`. Next has already loaded `apps/web` and caches that result, so the loader passes `forceReload`.
- benchmarks: each key helper reads the environment first, then the root `.env` (`readApiKey` in `benchmarks/translation-providers.mjs`).

**Never create `apps/api/.env` or `apps/web/.env*`.** Nothing reads the first.
The second is worse: Next watches `apps/web/.env*`, and a change there reloads
env from that directory and drops every root key until the next restart.

A git worktree needs its own root `.env`: copy the main checkout's. If its stack
runs at the same time, give it different host ports (see Compose below).

## Line forms

Both templates use two line forms, and the specs check them:

- `KEY=` or `KEY=value` — a live line. Blank means unset: the api schema reads
  an empty value as absent, so the feature behind it stays off.
- `# KEY=value` — the default already applied elsewhere (the zod schema, or
  `${KEY:-value}` in a compose file), shown for reference. Uncomment it only to
  override. A copied default is a second place to keep in step, and the api
  schema and its template drifted apart once already.

`apps/api/src/libs/common/config/env.schema.spec.ts` checks the root template against the
api schema, the web keys, the tooling keys and the Compose defaults: every key
the schema reads is documented, nothing documented goes unread, and each
commented default still equals the real one. It does the same for
`prod.env.example`. `apps/web/src/config/env-example.spec.ts` checks the web's
own keys. `ConfigService.get()` returns `''` for a blank `KEY=` line, so code
falls back with `||` or an empty check, never `??`.

## All keys

D = dev root `.env`, P = prod.env, the source of the cluster Secrets.
"values" means the cluster sets it in `deploy/helm/values/` (and its `prod/`
overlays), so a prod.env line does nothing; "generated" means
`generate-prod-secrets.sh` creates it. "Read by api" means the services that
need the key; which Secret carries it is in `deploy/helm/README.md`. "retired"
marks a key only the compose prod stack read; it stays in prod.env.example
while that stack's volumes are kept.

| Key                                                                                | Read by                                                                                 | Required                                           | Default                          | D                | P                   |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------- | ---------------- | ------------------- |
| `IDENTITY_DATABASE_URL`, `WORKSPACE_`, `BILLING_`, `CONFERENCE_`                   | api (each service its own), prisma, bench-user script (identity), credits CLI (billing) | yes (each service refuses to boot without its own) | —                                | ✓                | generated           |
| `DATABASE_URL`                                                                     | db-e2e setup only (a throwaway admin URL); no service reads it                          | for `test:e2e:db`                                  | —                                | —                | —                   |
| `AUTH_JWT_SECRET`                                                                  | api (identity)                                                                          | yes there (≥32 chars); never elsewhere             | —                                | ✓                | ✓                   |
| `AUTH_JWT_PRIVATE_KEY`                                                             | api (identity)                                                                          | yes there (Ed25519); never elsewhere               | —                                | ✓                | ✓                   |
| `AUTH_JWT_SIGN_ALG`                                                                | api                                                                                     | retired: `EdDSA` tolerated, else boot fails        | —                                | —                | —                   |
| `CLOUDFLARE_REALTIME_APP_ID`, `_SECRET`                                            | api                                                                                     | yes (boot refuses)                                 | —                                | ✓                | ✓                   |
| `CLOUDFLARE_TURN_KEY_ID`, `_API_TOKEN`                                             | api                                                                                     | no; TURN on when both set                          | —                                | ✓                | ✓                   |
| `WEB_BASE_URL`                                                                     | api, web                                                                                | prod yes                                           | `http://localhost:3001`          | default          | values              |
| `CORS_ORIGIN`                                                                      | api                                                                                     | no                                                 | `WEB_BASE_URL`                   | —                | —                   |
| `TRUST_PROXY_HOPS`                                                                 | api                                                                                     | prod yes                                           | `0`                              | default          | values `2`          |
| `REDIS_URL`                                                                        | api                                                                                     | no                                                 | `redis://localhost:6379`         | default          | generated           |
| `AI_TRANSLATION_PROVIDER`                                                          | api                                                                                     | no                                                 | `commandcode`                    | default          | default             |
| `COMMAND_CODE_API_KEY`                                                             | api                                                                                     | for `commandcode`                                  | —                                | ✓                | ✓                   |
| `OPENAI_COMPATIBLE_API_KEY`                                                        | api, benchmarks                                                                         | for `commandcode`, `deepseek`, `openai`            | —                                | ✓                | ✓                   |
| `GEMINI_API_KEY`                                                                   | api, benchmarks                                                                         | for `gemini`, minutes fallback                     | —                                | ✓                | ✓                   |
| `AI_SUMMARIZATION_PROVIDER`                                                        | api                                                                                     | no                                                 | follows translation              | —                | —                   |
| `ELEVENLABS_API_KEY`                                                               | benchmarks only (Scribe reference)                                                      | no                                                 | —                                | ✓                | —                   |
| `LOCAL_STT_URL`, `LOCAL_TTS_URL`                                                   | api                                                                                     | no                                                 | `http://localhost:8002` / `8003` | default          | values              |
| `TRANSLATE_SPECULATION_OVERLAP`, `_HOMOPHONES`                                     | api                                                                                     | no                                                 | `off`                            | default          | default             |
| `TRANSLATE_LIVE_COMMIT_SCALE`                                                      | api                                                                                     | no                                                 | `3`                              | default          | default             |
| `AUTH_SECRET`                                                                      | web                                                                                     | yes                                                | —                                | ✓                | ✓                   |
| `AUTH_GOOGLE_ID`                                                                   | web, api                                                                                | no; both halves or neither                         | —                                | ✓                | ✓                   |
| `AUTH_GOOGLE_SECRET`                                                               | web                                                                                     | no                                                 | —                                | ✓                | ✓                   |
| `AUTH_GOOGLE_MOBILE_IDS`                                                           | api                                                                                     | no                                                 | —                                | —                | —                   |
| `NEXT_PUBLIC_API_BASE_URL`                                                         | web (build time)                                                                        | prod yes                                           | `http://localhost:3000`          | default          | ✓                   |
| `SMTP_USER`, `SMTP_PASS`                                                           | api                                                                                     | prod yes                                           | —                                | ignored          | ✓                   |
| `SMTP_HOST`, `SMTP_PORT`                                                           | api                                                                                     | no                                                 | `smtp.gmail.com`, `465`          | —                | —                   |
| `MAIL_FROM`                                                                        | api                                                                                     | no                                                 | `SMTP_USER`                      | —                | —                   |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`           | api                                                                                     | no; all or none                                    | —                                | ✓                | ✓                   |
| `R2_PUBLIC_BASE_URL`                                                               | api, web (build time)                                                                   | with the other four                                | —                                | ✓                | ✓                   |
| `BILLING_CHECKOUT_ALLOWLIST`                                                       | api                                                                                     | no; unset means no one may buy                     | —                                | —                | for checkout        |
| `POLAR_MODE`, `SEPAY_MODE`                                                         | api                                                                                     | no                                                 | `sandbox`                        | —                | `sandbox` or `live` |
| `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `POLAR_PRODUCT_IDS`                  | api                                                                                     | no; Polar rail unavailable without both secrets    | —                                | —                | for Polar           |
| `SEPAY_WEBHOOK_SECRET`, `SEPAY_BANK_ACCOUNT`, `SEPAY_BANK`                         | api                                                                                     | no; SePay rail unavailable without all three       | —                                | —                | for SePay           |
| `SEPAY_ORDER_PREFIX`                                                               | api                                                                                     | no                                                 | `CHF`                            | —                | —                   |
| `NODE_ENV`, `PORT`                                                                 | api                                                                                     | no                                                 | `development`, `3000`            | default          | images/values       |
| `POSTGRES_USER`, `POSTGRES_DB`                                                     | dev compose                                                                             | no                                                 | `chatofy`                        | default          | —                   |
| `POSTGRES_PASSWORD`                                                                | dev compose                                                                             | no                                                 | `chatofy` (dev)                  | default          | retired             |
| `POSTGRES_PORT`, `REDIS_PORT`, `LOCAL_STT_PORT`, `LOCAL_TTS_PORT`                  | dev compose                                                                             | no                                                 | `5432`, `6379`, `8002`, `8003`   | default          | —                   |
| `LOCAL_STT_THREADS`, `LOCAL_TTS_THREADS`, `LOCAL_STT_CONCURRENCY`, `LOCAL_STT_LID` | dev compose → sidecars                                                                  | no                                                 | `8`, `8`, `4`, `on`              | default          | —                   |
| `PROD_LOCAL_STT_THREADS`, `PROD_LOCAL_TTS_THREADS`, `PROD_LOCAL_STT_CONCURRENCY`   | nothing (compose prod read them)                                                        | no                                                 | `4`                              | —                | retired             |
| `CHATOFY_ENV_FILE`                                                                 | `generate-prod-secrets.sh`, from the shell                                              | no                                                 | `~/.config/chatofy/prod.env`     | —                | —                   |
| `SHADOW_DATABASE_URL`                                                              | prisma `migrate diff`                                                                   | no                                                 | —                                | ✓                | never               |
| `HF_TOKEN`                                                                         | model download scripts (from the shell)                                                 | no                                                 | —                                | ✓                | —                   |
| `ANTHROPIC_API_KEY`                                                                | `benchmarks/translation-judge`                                                          | no                                                 | —                                | ✓                | —                   |
| `EXPO_PUBLIC_API_BASE_URL`                                                         | mobile                                                                                  | yes                                                | —                                | mobile `.env`    | —                   |
| `EXPO_PUBLIC_WEB_BASE_URL`                                                         | mobile (bundle time)                                                                    | release yes                                        | `http://10.0.2.2:3001`           | mobile `.env`    | —                   |
| `WXT_API_BASE_URL`                                                                 | extension (bundle + manifest host)                                                      | release yes                                        | `http://localhost:3000`          | extension `.env` | —                   |
| `WXT_WEB_BASE_URL`                                                                 | extension (bundle: update notice)                                                       | release yes                                        | `http://localhost:3001`          | extension `.env` | —                   |

## Secrets

`AUTH_JWT_SECRET` (at least 32 characters) derives the keys for verification
and reset links, and nothing else: it signs no access token. Identity refuses
to boot without it. No other split service reads it; one that
is given it boots and logs a warning to remove it, and the Helm check refuses a
release other than identity that sets it. Rotating it voids every outstanding
verification and reset link.

`AUTH_JWT_PRIVATE_KEY` is the Ed25519 key access tokens are signed with
(EdDSA, the only algorithm). Only identity holds it, and
refuses to boot without it; a split service verifies with the public half from
identity's internal JWKS, so it never holds anything that could sign.
Generate it straight into the env file and prove the line before rebuilding
the Secrets from it:

```bash
node apps/api/scripts/generate-jwt-keypair.mts >> prod.env
node apps/api/scripts/generate-jwt-keypair.mts --check prod.env
```

Run it with plain Node 26, which strips the types itself. Never run it through
`pnpm exec`: pnpm prints its own errors to stdout, and `>>` would append them
to the env file.

`--check` reads the key line from the file you name and prints only its `kid`,
so the key never passes through a terminal or shell history.

The key is one line of base64 PKCS8 DER; a PEM also reads. The api loads and
self-tests it at boot and refuses to start on a key it cannot use. HS256 access
tokens are no longer signed or accepted anywhere, so there is no algorithm
rollback: `AUTH_JWT_SIGN_ALG` is retired, a leftover `AUTH_JWT_SIGN_ALG=EdDSA`
is tolerated, and `HS256` stops the boot with a message saying so. Rolling
back to an image that predates EdDSA turns every live access token into a 401,
which clients recover from by refreshing. There is one key and no rotation
scheme: replacing it signs every access token out, and refresh tokens mint new
ones. That is the only blanket revocation; a password reset only invalidates
that user's earlier tokens and closes their open sockets.

`AUTH_SECRET` signs the web's session cookie. `next build` needs it too, because
`/login` is prerendered. It and the two Google keys are server-only: they live in
`apps/web/src/config/server-env.ts` behind `import 'server-only'`, never in
`src/config/env.ts`. That module parses at import time and is imported by
`'use client'` hooks, so a required key there would throw in the browser.

## WEB_BASE_URL

The web's canonical public origin, written once. Three consumers: the api builds
every mailed link from it (verification, password reset, the "you already have
an account" notice); the web resolves `og:image` and its icons against it; and
web's `AUTH_URL` is the same value. On the cluster both are chart values in
`deploy/helm/values/prod/<svc>.yaml`, not prod.env lines: the Secret builder
does not carry `WEB_BASE_URL`. The api allows exactly this origin
for CORS unless `CORS_ORIGIN` names more.

It is **never** derived from a request's `Host` header. That would turn an
attacker-supplied host into a poisoned link inside a signed, mailed URL. The api
refuses to boot in production while the value is still the localhost default,
because a plausible-looking wrong origin in a mailed link is worse than an
obviously broken one.

## TRUST_PROXY_HOPS

How many reverse proxies sit in front of the api. A **count**, never `true`.
With 0 behind an ingress or CDN, every request looks like it came from the proxy,
so the per-IP auth rate limit becomes one global bucket and one attacker's login
attempts lock everyone out. `true` makes `X-Forwarded-For` attacker-controlled
and removes the limit altogether. On the cluster
every API service sets `2` in its chart values (`deploy/helm/values/<svc>.yaml`):
cloudflared, then Traefik. That count holds only because nothing but cloudflared
can reach Traefik with a forwarded header; how the routing chart closes the
other ways in is in `deploy/helm/README.md` ("Client address and Traefik").

## Redis

`REDIS_URL` holds the rotating refresh-token families: one keyed SHA-256 hash per
token and one per family, never a plaintext credential. The api boots without
Redis. A stopped Redis costs new sign-ins and token renewals, which answer 503
rather than 401, so nobody is signed out over an outage. `pnpm --filter api
test:e2e` needs Redis running, because the fast e2e suites log in for real. The
request throttle does not use Redis: its counters are per replica.

## Translation providers

`AI_TRANSLATION_PROVIDER` defaults to `commandcode`, the host production runs.
That selection calls two hosts: Command Code first (deepseek-v4-flash-fast, then
gpt-5.6-sol polishing each finished line), and the DeepSeek row whenever Command
Code fails or its plan's usage window is spent. It therefore needs **both**
`COMMAND_CODE_API_KEY` and `OPENAI_COMPATIBLE_API_KEY`. A missing key is not
failed over: each host is built eagerly and throws a configuration error on
first use. A machine holding only the OpenAI-compatible key sets
`AI_TRANSLATION_PROVIDER=deepseek`. Before switching a deployment to
`commandcode`, deploy the web, extension and mobile builds that know
`server.translation.polished`: an older client reads that event as a broken
connection.

`OPENAI_COMPATIBLE_API_KEY` is one key for the whole OpenAI-compatible family,
because exactly one such host is ever selected. The endpoint, model and per-host
flags are not env: they live beside the host's name in
`apps/api/src/libs/ai-provider-registry/register-default-providers.ts`. A
model id only means anything against the endpoint that serves it, and a model
override once sent `gpt-5-nano` to api.deepseek.com, which answered 400 on every
turn. To try a host that is not in that table, use
`benchmarks/error-analysis/translate-rows.mjs` with `--provider
openai-compatible --base-url … --api-key-env …`.

DeepSeek replaced Gemini for translation after a measurement on 2026-09-22
(`benchmarks/error-analysis/rows.jsonl`): p50 720 ms against 1114 ms for
gemini-3.5-flash-lite, with no refusal, softening or hedging across the
sovereignty corpus. The cost is data governance rather than latency:
conversation content reaches servers operated in China.

`GEMINI_API_KEY` is not the production translation key. It authenticates the
minutes fallback, which is selected independently of translation, the `gemini`
translation provider, and the benchmarks, whose `live-translate` arm dials
Gemini Live directly. It takes several keys, comma-separated, and the
translator rotates turns across them.
Gemini meters quota per **project** per model, so keys from the same Google
Cloud project share one bucket and rotation buys nothing. Enabling billing on a
project removes its free tier.

`AI_SUMMARIZATION_PROVIDER` picks the minutes host: `commandcode`
(gemini-3.7-flash, with Gemini direct as fallback) or `gemini`. Unset, it follows
translation: `commandcode` there means `commandcode` here, anything else
`gemini`. With the defaults, minutes therefore also run on Command Code; set
`gemini` to keep them on Gemini direct.

The cost knobs default to the cheaper turn measured in `benchmarks/call-budget`:
about 54% of the calls and 59% of the billed tokens, the same final translations,
p50 within 5%. `on`, `on` and `1` restore the earlier turn. What each knob trades
is documented in `apps/api/src/services/realtime-translate/translate/session/translation-cost-policy.ts`.

## Google sign-in

`AUTH_GOOGLE_ID` is the web's OAuth client id, the name Auth.js reads, and the
only audience `POST /auth/google` accepts. Both web halves or neither: the button
is offered only when `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set. Unset on
the api, the route answers 501 rather than blocking the boot.

`AUTH_GOOGLE_MOBILE_IDS` adds the phone app's clients to the accepted audiences: a
comma-separated list of OAuth client ids (iOS and Android), each
named, never a wildcard. The route accepts an id_token issued to any id in
`AUTH_GOOGLE_ID` plus this list. With only mobile ids set the route still works.

Creating the mobile clients (Google Cloud Console → APIs & Services → Credentials):

1. iOS: a client of type iOS with bundle id `dev.quanganh208.chatofy`.
2. Android: a client of type Android with package `dev.quanganh208.chatofy` and the SHA-1
   of the keystore that signs the build (a debug build uses the debug keystore's).
3. Put the ids in `apps/mobile/.env` as `EXPO_PUBLIC_GOOGLE_CLIENT_ID_IOS` and
   `EXPO_PUBLIC_GOOGLE_CLIENT_ID_ANDROID`, and the same ids in the api's
   `AUTH_GOOGLE_MOBILE_IDS`. The mobile ids are inlined at build time, so rebuild the
   dev client after a change. A platform with no id does not show "Continue with Google".

`apps/mobile/app.config.ts` derives the iOS redirect scheme from the iOS client id,
so no URL scheme is copied by hand.

Production reuses the dev client on purpose: one Google client carries several
redirect URIs. The redirect URI must be registered exactly:
`https://chatofy.quanganh208.dev/api/auth/callback/google`. The accepted
trade-off is that a leaked dev client secret is also a leaked prod one. Set
these before the web image is built.

## AUTH_URL derivation

Auth.js reads `AUTH_URL` from the environment. On the cluster it is a web chart
value (`deploy/helm/values/prod/web.yaml`) equal to `WEB_BASE_URL`, so changing
the domain means changing both there. It is required even
with `trustHost: true`. The web container binds `HOSTNAME=0.0.0.0` and
`PORT=3001`, and without `AUTH_URL` Auth.js derived its callback from those,
sending Google `redirect_uri=https://0.0.0.0:3001/...`. Google rejects that as an
OAuth policy violation (400 `invalid_request`), not as a redirect mismatch. That
is what makes it confusing: the Cloud Console shows the correct URIs and sign-in
still fails. It is a runtime value: changing `WEB_BASE_URL` needs a web restart,
not a rebuild: a web rollout.

## Mail

Real mail is sent only when `NODE_ENV` is neither `development` nor `test`, and
`SMTP_USER` and `SMTP_PASS` are set. In dev and test the console sender always
wins and prints links to stdout, so register, verify and reset work without a
Gmail account. It also means a stray SMTP password in a dev `.env` can never
mail a live account-takeover link. `SMTP_PASS` is a Gmail **app** password, which
requires 2FA on that account. Production refuses to boot without both. Blank and
missing are the same: a blank pair once started a sender that failed every mail
at Gmail (fixed in `apps/api/src/libs/mail/mail.module.ts`). `MAIL_FROM` sets
only the display name. Gmail rewrites the address to `SMTP_USER` regardless.

## R2 storage

One bucket, `chatofy`, shared by every feature and by both environments. Keys
are namespaced per feature (`avatars/…`, `conversations/…`). The bucket is
**public-read**: R2 publishes a bucket as a unit and scopes tokens per bucket, so
a prefix is a namespace, not an access boundary. Conversation recordings stored
there are world-readable by URL, with no authentication and no revocation. The
mitigation is 64 bits of entropy in the object key, plus an owner-scoped api route
as the only way the app reaches the bytes (`conversation-audio.ts`). A private
bucket later would be a second bucket variable and one factory in
`storage.module.ts`, not a data migration, because the column stores a key.

All five keys or none. With any one missing, `PUT` and `DELETE /auth/me/avatar`
answer 409 with a message naming the cause (409, because the exception filter
replaces every 5xx message), and everything else works. Scope the token to this
one bucket with Object Read & Write: the api never reads objects back.

`R2_PUBLIC_BASE_URL` is the bucket's custom domain, not the
`r2.cloudflarestorage.com` S3 endpoint, which is not publicly readable. It must
be a sibling hostname (`chatofy-cdn.<apex>`), because Cloudflare's free Universal
SSL covers the apex plus one label only. The same variable is read twice: the api
mints avatar URLs from it at runtime, and the web bakes it into the CSP `img-src`
at build time. Changing it is therefore a web **rebuild**. A restart alone looks
like it worked while the deployed CSP still forbids every URL the api mints. The
prod web image takes it from the repository variable `PROD_R2_PUBLIC_BASE_URL`
(`.github/workflows/images.yml`), which refuses a value that is not an origin
before it builds.

## Billing rails

Checkout is open only to the accounts in `BILLING_CHECKOUT_ALLOWLIST`, each
compared through `normalizeEmail`; unset means no one. The allowlist is checked
again when a payment is granted, so a checkout link made outside the api credits
no one. Every key is optional, so a deployment without billing boots.

Each rail reports `sandbox`, `live` or `unavailable` in `GET /billing/me`
(`apps/api/src/services/billing/credits/payments/rail-status.ts`). It is `unavailable`
while any of its secrets is missing; otherwise it reports its mode.

- Polar: `POLAR_MODE` picks `https://sandbox-api.polar.sh/v1` or
  `https://api.polar.sh/v1`; the access token (scopes `checkouts:write`,
  `customer_sessions:write`) and the webhook secret must come from that same
  environment. `POLAR_PRODUCT_IDS` maps plan codes to product ids
  (`pro_monthly=<id>,topup_250=<id>,...`); a plan without one is not offered on
  Polar, and the webhook reads an order's plan from its product through the same
  list. The webhook verifies both secret schemes Polar uses (Standard Webhooks
  and the legacy UTF-8 key), so a secret from either era works.
- SePay: `SEPAY_MODE=sandbox` is SePay's Test mode. `SEPAY_BANK_ACCOUNT` and
  `SEPAY_BANK` (SePay's short bank name, e.g. `MBBank`) go into the VietQR.
  `SEPAY_WEBHOOK_SECRET` is the webhook's HMAC-SHA256 secret.
  `SEPAY_ORDER_PREFIX` must equal the prefix of the payment-code structure set
  in SePay, with an 8-character alphanumeric suffix; a mismatch makes SePay's
  `code` arrive null, and matching then falls back to the memo text.

**Sandbox and live values are not interchangeable.** A rail's secrets must come from
the environment its mode names: Polar's sandbox organization (sandbox.polar.sh) or its
live one, and SePay's Test-mode or Live-mode webhook. Switching a mode means replacing
the token, the secret and, for Polar, the product ids together.

**Production reads them from prod.env.** `prod.env.example` lists every billing key as
optional (`# KEY=`), so `scripts/check-prod-env.mjs` accepts a prod.env with or without
them, and `generate-prod-secrets.sh` carries them into `billing-env`. Billing works on
production only once they are set there and the Secret is rebuilt; without them both
rails report `unavailable`. Owner setup
for each rail:
[credits-and-billing.md → Owner setup](./architecture/credits-and-billing.md#owner-setup-polar-sandbox-and-sepay).

`EXPO_PUBLIC_WEB_BASE_URL` is the web origin the mobile app opens for "Buy credits on
the web" (`apps/mobile/src/config/web-base-url.ts`). Like the API origin beside it,
Expo inlines it at bundle time, so a change needs a new build.

Webhook endpoints: `https://<api>/billing/webhooks/polar` and
`https://<api>/billing/webhooks/sepay`. The web shows the QR from `vietqr.app`,
which its CSP `img-src` must allow.

## Build-time keys

`NEXT_PUBLIC_API_BASE_URL` and `R2_PUBLIC_BASE_URL` are read when the web image
is built (Next inlines the first; `next.config.ts` derives the CSP from both), so
changing either is a rebuild. The api hostname is a sibling
(`chatofy-api.<apex>`) for the same certificate reason as the CDN. The prod web
image gets both as build args from `.github/workflows/images.yml`
(`PROD_API_BASE_URL`, `PROD_R2_PUBLIC_BASE_URL`, each falling back to the
production origin). Turbo hashes them into the web build's cache key
only when they are real environment variables (CI, Docker). A local `turbo run
build` that takes them from the root `.env` does not see them in the hash, so
after changing either one, rebuild with `--force` or a stale CSP can be
replayed from cache.

The extension bakes `WXT_API_BASE_URL` and `WXT_WEB_BASE_URL` into its bundle the
same way, and both are in its turbo cache key. `prezip`
(`apps/extension/scripts/require-release-urls.mjs`) refuses to package either one
unset or on localhost; the release workflow
(`.github/workflows/extension-release.yml`) sets the production values. Only the
API URL becomes a manifest host permission: the popup reads the web URL's
`/extension/latest.json`, which answers CORS for any origin.

## Compose

Dev `docker-compose.yml` reads the root `.env` for interpolation only, and passes
no env file to its containers. Postgres reads `POSTGRES_USER`, `POSTGRES_PASSWORD`
and `POSTGRES_DB` only when it initialises an empty data directory. Changing them
against an existing volume silently does nothing and the healthcheck then fails,
so run `docker compose down -v` first. Change the host ports only for a second
checkout running its own stack, and mirror them in the four `<SVC>_DATABASE_URL`,
`REDIS_URL` and `LOCAL_*_URL`. Measured on this machine, 8 sidecar threads (the
physical core count) beat 16. The prod sidecars set their own threads and lanes
(4 each) in `deploy/helm/values/local-stt.yaml` and `local-tts.yaml`.

## Split services

Keys that only a service running as its own process reads. Production runs the
split services on k3s; `AppModule` (dev and e2e) composes all five in one
process, binds every cross-service port in-process and reads none of them, so
they are in neither template. The four `<SVC>_DATABASE_URL` are the exception:
every service reads its own in both shapes, and the dev template carries them. In the cluster the non-secret ones are chart values in
`deploy/helm/values/<svc>.yaml`, and the rest are in the service's Secret. They are read from the raw environment,
not `envSchema`, and `requireSplitEnv(service)` in
`apps/api/src/libs/common/config/require-split-env.ts` refuses to boot a split
service that lacks one or leaves a selection on its in-process value.

No service reads `DATABASE_URL`, and the env schema no longer lists it: every
client takes only its own `<SVC>_DATABASE_URL`
(`apps/api/src/libs/common/prisma/service-database.ts`), with no fallback. A
split service that finds `DATABASE_URL` in its environment still boots and logs
a warning to remove it (`splitEnvWarnings` in `require-split-env.ts`), since it
is a credential to every schema held by a process with no use for it. Only the
database-backed e2e setup reads it, as the throwaway admin URL it migrates the
four chains into.

| Key                                       | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SERVICE_NAME`                            | Which service this process is: `identity`, `workspace`, `billing`, `conference` or `realtime-translate`. It names the caller on every internal request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `IDENTITY_CLIENT`, `IDENTITY_SERVICE_URL` | `http` and identity's base URL (`http://identity.chatofy.svc:3000` in the cluster). Every split service except identity. The call timeout is not env: `IDENTITY_TIMEOUT_MS` in `libs/identity-client/http-identity-client.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `CREDIT_LEDGER`, `BILLING_SERVICE_URL`    | `http` and billing's base URL (`http://billing.chatofy.svc:3000`). Workspace, conference and realtime-translate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `INTERNAL_TOKEN_<CALLER>`                 | One random token of at least 32 characters per calling service (`WORKSPACE`, `BILLING`, `CONFERENCE`, `REALTIME_TRANSLATE`). A caller holds only its own; identity and billing hold the tokens of the callers they answer. Which caller may call which route is `apps/api/src/libs/internal-http/internal-route-allowlist.ts`.                                                                                                                                                                                                                                                                                                                                        |
| `EVENT_TRANSPORT`                         | `redis-stream` in every split service. LLM usage and session revokes travel between services on Redis streams (`REDIS_URL`). `AppModule` ignores it and stays in-process.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `<SVC>_DATABASE_URL`                      | `IDENTITY_`, `WORKSPACE_`, `BILLING_`, `CONFERENCE_`: the service's own database role, with `?schema=<svc>`. `prisma <cmd> --config prisma/<svc>/prisma.config.ts` reads it to apply or diff that service's migration chain. Each service's client connects with it at runtime, split or composed in `AppModule`, and nothing falls back to another URL; `requireSplitEnv` refuses to boot a split service without it. The owner credits CLI connects with `BILLING_DATABASE_URL`. For `migrate diff` the config sets the same schema on `SHADOW_DATABASE_URL`, which must have `pg_trgm` in `public`. Roles and schemas: `deploy/db-split/01-roles-and-schemas.sql`. |

**Pool size is not env.** Each client's pool is fixed in `POOL_SIZE`
(`apps/api/src/libs/common/prisma/pool-budget.ts`), and the boot refuses a sum
past the server's `max_connections` minus 10. There is no `PG_POOL_MAX` key.

**Signing keys on the cluster.** `AUTH_JWT_PRIVATE_KEY` and `AUTH_JWT_SECRET`
live only in the `identity-jwt-signing` Secret, mounted by identity alone; every
other service verifies through identity's JWKS. `AUTH_JWT_SIGN_ALG` is retired
(see [Secrets](#secrets)).

**Backups.** The backup Job reads `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and
`R2_SECRET_ACCESS_KEY` from its own Secret (`backup.r2SecretName` in
`deploy/helm/chatofy-infra/values.yaml`, `pg-backup-r2`). They belong to a
token scoped to the private bucket `chatofy-db-backups` alone, never the media
token above. The `age` public key the dumps are encrypted to is a chart value
kept outside the repo; the private key never enters the cluster.

## Known risks

- **Dev and prod share credentials.** The R2 token, the Cloudflare Realtime and
  TURN secrets, the Google client secret, and the OpenAI-compatible and Command
  Code keys are the same values in the dev `.env` and in prod.env. A leaked dev
  file is a production compromise. Separating them was deferred on 2026-11-03.
  The first step is a second R2 token, scoped to the same bucket, for dev.
