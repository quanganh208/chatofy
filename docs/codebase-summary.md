# Codebase Summary

Monorepo for **Chatofy** — realtime multilingual voice translator. The supported
languages live in one registry (`packages/types/src/domain/languages.ts`); today
they are Vietnamese and English.

## Stack

- **Monorepo:** Turborepo + pnpm workspaces
- **Mobile:** Expo SDK 58 (React Native) + expo-router — sign-in and registration, live translate, History and video meetings (dev builds)
- **API:** NestJS 12 + Express + Prisma + WebSocket (`ws`)
- **Web:** Next.js 16 App Router + Auth.js
- **Extension:** WXT, Chrome MV3
- **DB:** Postgres 16 (via Prisma); Redis (node-redis v6) for rotating refresh-token families
- **Speech:** two Python sidecars in `services/` (local STT, local TTS), run in Docker for dev and as pods on the on-prem node in production
- **Production:** five API services plus web and the sidecars on a two-node k3s cluster (OCI A1 cloud node, on-prem desktop) joined over Tailscale; see [system-architecture.md](./system-architecture.md#services-and-sites)
- **Language:** TypeScript strict + zod runtime validation

## Layout

```
chatofy/
├── apps/
│   ├── api/       # NestJS: src/services/<svc> (identity, workspace, billing, conference, realtime-translate), src/libs (shared), src/app.module.ts (all in one process for dev and e2e)
│   ├── mobile/    # Expo RN (MVP surface)
│   ├── web/       # Next.js app (:3001) — marketing landing, translator, history, settings
│   └── extension/ # Chrome MV3 meeting translator (WXT; load unpacked)
├── packages/
│   ├── config/    # tsconfig/eslint/prettier presets (@chatofy/config)
│   ├── types/     # SINGLE source: zod schemas (domain + HTTP contracts) (@chatofy/types)
│   ├── api-client/    # framework-agnostic API client w/ runtime contract validation (@chatofy/api-client)
│   ├── ai-providers/  # STT/MT/TTS/Realtime interfaces + registry (@chatofy/ai-providers)
│   ├── realtime-client/ # audio capture, turn policy, ordering, /ws/translate client, meeting speaker leg (@chatofy/realtime-client)
│   ├── i18n/      # every user-facing string, en + vi, parity enforced by tsc (@chatofy/i18n)
│   └── ui/        # shadcn primitives + this product's compositions, tokens (@chatofy/ui)
├── services/
│   ├── local-stt/ # speech-to-text sidecar (vi, en, zh) — :8002
│   └── local-tts/ # speech synthesis sidecar (vi, en, zh) — :8003
├── benchmarks/    # measurement harnesses, one directory per question
├── deploy/        # k3s bootstrap, Helm charts, rollout and cutover scripts, DB split SQL, OCI scripts
├── docker-compose.yml  # postgres + redis + both speech sidecars, local dev
├── .github/workflows/  # CI, images, deploy-k8s (prod), helm checks, main-failure alert
└── docs/               # this directory
```

## Interface-First Design Points

All external integrations are hidden behind interfaces so impls can swap without code churn:

| Interface                                               | Location                                                                                                 | Default/Concrete impl                                                                                                                    |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `SttProvider`                                           | `packages/ai-providers/src/interfaces/stt-provider.ts`                                                   | `LocalSpeechSttProvider` (vi+en+zh), the only recognizer                                                                                 |
| `TranslationProvider`                                   | `packages/ai-providers/src/interfaces/translation-provider.ts`                                           | `GeminiTranslationProvider` (3.5-flash-lite → 3.1-flash-lite); `OpenAiCompatibleTranslationProvider` per host row (`deepseek`, `openai`) |
| `SpeakerEmbeddingProvider`                              | `packages/ai-providers/src/interfaces/speaker-embedding-provider.ts`                                     | `LocalSpeechEmbeddingProvider` — voice vectors from the local-stt sidecar for per-turn speaker attribution                               |
| `DisplayRestorer`                                       | `packages/ai-providers/src/interfaces/display-restorer.ts`                                               | `LocalSpeechDisplayRestorer` — punctuation and case for the Vietnamese display, from the local-stt sidecar                               |
| `TtsProvider`                                           | `packages/ai-providers/src/interfaces/tts-provider.ts`                                                   | `LocalSpeechTtsProvider` (vi+en+zh), the only synthesizer                                                                                |
| `SummarizationProvider`                                 | `packages/ai-providers/src/interfaces/summarization-provider.ts`                                         | `GeminiSummarizationProvider` (3.5-flash → 3.5-flash-lite) — one JSON pass for meeting minutes over a finished conversation              |
| `MinutesStore` (`MINUTES_STORE`)                        | `apps/api/src/services/workspace/minutes/interfaces/minutes-store.interface.ts`                          | `PrismaMinutesStore`, bound unconditionally — the env switch that used to default this to an in-memory store is gone                     |
| `ConversationStore` (`CONVERSATION_STORE`)              | `apps/api/src/services/workspace/conversations/interfaces/conversation-store.interface.ts`               | `PrismaConversationStore` — the stored transcript; exported so the minutes module can generate from it                                   |
| `TranslationContextStore` (`TRANSLATION_CONTEXT_STORE`) | `apps/api/src/services/workspace/translation-contexts/interfaces/translation-context-store.interface.ts` | `PrismaTranslationContextStore` — the saved AI Context library; NOT exported, because the client resolves a context into hints itself    |
| `AuthAdapter` (`AUTH_ADAPTER` symbol)                   | `apps/api/src/libs/auth-guard/auth-adapter.interface.ts`                                                 | `JwtAuthAdapter` — the API signs and verifies its own access tokens                                                                      |
| `RedisClient` (`REDIS_CLIENT` symbol)                   | `apps/api/src/libs/redis/redis-client.provider.ts`                                                       | node-redis v6, non-blocking connect and `disableOfflineQueue` so the API boots without Redis; imported by `AuthModule` alone             |
| `UserRepository` (`USER_REPOSITORY`)                    | `apps/api/src/services/identity/users/interfaces/user-repository.interface.ts`                           | `PrismaUserRepository`                                                                                                                   |
| `AvatarStorage` / `ConversationAudioStorage`            | `apps/api/src/libs/storage/interfaces/*.interface.ts`                                                    | R2 implementations when all `R2_*` keys are set, disabled ones otherwise                                                                 |
| `StreamSocket`                                          | `apps/api/src/services/realtime-translate/translate/session/stream-socket.ts`                            | any `ws` connection (structural — the state machine only pushes events); the session service re-exports it for existing importers        |
| `CreditLedgerPort` (`CREDIT_LEDGER`)                    | `apps/api/src/services/billing/credits/credit-ledger.port.ts`                                            | the Prisma ledger (`CreditsLedger` + `CreditLeases`); the fast e2e suites bind `test/utils/in-memory-credit-ledger.ts` instead           |
| `PaymentProvider`                                       | `apps/api/src/services/billing/credits/payments/payment-provider.ts`                                     | `PolarProvider` and `SepayProvider` — see [credits and billing](./architecture/credits-and-billing.md#payments)                          |
| `IAudioRecorder` / `IAudioPlayer`                       | `apps/mobile/src/audio/*.interface.ts`                                                                   | (impl deferred)                                                                                                                          |

**Error Hierarchy:** `@chatofy/ai-providers` exports typed error classes from `packages/ai-providers/src/errors/provider-errors.ts`, under an abstract `ProviderError` base. All providers throw these; consume via `instanceof` checks.

**Registry & Factory:** `ProviderRegistry` (typed via `ProviderKindMap` mapped type) holds provider implementations by kind (the keys of `ProviderKindMap`) and name. `AiProvidersFactory` resolves from registry by name; no provider-name construction conditionals. Default providers wired at composition root (`apps/api/src/libs/ai-provider-registry/register-default-providers.ts`).

**TtsProvider Output Format:** Each `TtsProvider` declares readonly `outputMimeType` (local → `audio/wav`). Pipeline reads it; per-language MIME maps deleted.

**Retired:** Per-app `IApiClient` / `FetchApiClient` (mobile, web) replaced by unified `@chatofy/api-client` package.

**V1 Translation Pipeline:**

- **STT:** `LocalSpeechSttProvider`, always (no selector) — one backend for every language; the `services/local-stt` sidecar picks Zipformer-30M for vi, Parakeet-TDT-0.6b-v2 for en and Paraformer-zh for zh.
- **Translation:** `OpenAiCompatibleTranslationProvider` on the `deepseek` row by default; `GeminiTranslationProvider` when `AI_TRANSLATION_PROVIDER=gemini`, via `@google/genai` SDK; walks an ordered model list (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`), advancing only on a quota rejection since the free tier meters requests per model. No thinking config is sent — the 3.x models reject it. Returns the model that answered so the pipeline logs it. Any other `AI_TRANSLATION_PROVIDER` value picks a row of the OpenAI-compatible host table (`deepseek`, `openai`). **The only cloud call left in a turn.**
- **TTS:** `LocalSpeechTtsProvider`, always (no selector) — one backend for every language; the `services/local-tts` sidecar picks VieNeu for vi and Kokoro-82M for en and zh (one shared instance), and resolves the requested `voiceGender` against that engine's own female/male pair.
- **Model selection:** owned by each provider, with no selection layer above them — Gemini holds the quota-ordered list, and the local sidecars take no model argument at all
- **Provider reuse:** `AiProvidersFactory` memoizes the provider trio per backend selection so clients/connections persist across requests

## Entry Points

| App    | Dev command                  | URL / Entry                                                      |
| ------ | ---------------------------- | ---------------------------------------------------------------- |
| api    | `pnpm --filter api dev`      | http://localhost:3000 (REST: POST /translate, WS: /ws/translate) |
| web    | `pnpm --filter web dev`      | http://localhost:3001 — see the route table below                |
| mobile | `pnpm --filter mobile start` | Expo dev client / simulator                                      |

**Web routes.** Three route groups, absent from the URLs and each carrying its own chrome
(`apps/web/app/`):

| Route                                                                                                                                                                                                                                                                          | Group         | Session  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | -------- |
| `/`, `/pricing`                                                                                                                                                                                                                                                                | `(marketing)` | public   |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/invite`                                                                                                                                                                                       | `(auth)`      | public   |
| `/locale`                                                                                                                                                                                                                                                                      | route handler | public   |
| `/api/auth/*` (Auth.js)                                                                                                                                                                                                                                                        | route handler | public   |
| `/translate/one-way`, `/translate/two-way` (`/translate` redirects to one-way), `/history`, `/history/[conversationId]`, `/glossary`, `/conference`; Settings is a dialog over any of them, `?settings=<tab>`, and `/settings/*`, `/preferences` and `/account` redirect to it | `(app)`       | required |

Every route the app serves is in a group; there is no unlisted one. Two used to be —
`/translate/live`, the continuous-mode experiment, and `/translate/baseline`, the
single-shot REST page — reachable by URL and linked from nothing. Both are deleted, along
with the plain frame that existed only to give them a way back. What they measured
survives where it is actually measured: `POST /translate` in the API, and
`benchmarks/realtime` for the continuous path. Which routes are public is decided in one
place, `apps/web/proxy.ts`; everything else redirects to `/login` carrying where it was
turned away from.

Every route is server-rendered on demand, including `/`. That is the locale cookie read in
the root layout, and it is the accepted price of one URL serving two languages — see
`apps/web/src/i18n/server.ts`.

**API Endpoints:** the full route set is the `*.controller.ts` files under `apps/api/src/services/`; Swagger at `/docs` lists them in dev. Not described below: `GET /` (service descriptor), `GET /translate/voices`, the rest of `/auth/*` (register, verify, password reset, login, Google, avatar), `/conversations/*` (history and recordings) and `/conversations/:conversationId/minutes`.

- `POST /translate` — Turn-based audio translation between registered languages (request: `{ audioBase64, audioMimeType, languagePair?, voiceGender?, speed? }`, response: `{ sourceText, targetText, audioBase64, audioMimeType }`)
- `POST /translate/voices/preview` — a short sample of one voice: `{ language, voice?, gender, speed? }` → `{ audioBase64, audioMimeType }` (`voicePreviewRequestSchema` in `packages/types/src/http/translate.ts`). The sentence is fixed per language on the server and the body is strict, so a caller cannot send its own text and it is not a free TTS route. Guarded, throttled per user (6/min), not charged; a stale voice token falls back to the gender voice as in a call, and a language the speech backend cannot speak is a `503` worded like the streaming path. Used by the extension's Settings › Audio sample button
- `WS /ws/translate` — The turn-based cascade (STT → translate → TTS), opened by `client.session.start`, contract `clientEventSchema` / `serverEventSchema`. Continuous speech-to-speech is removed from the app; the gateway has no handler for `client.live.*`.
- `POST /auth/refresh` — trades a rotating refresh token for a fresh pair. Public by
  necessity, like login: the access token it renews may already be expired. One-time-use —
  the response carries the successor, and replaying a spent one outside the rotation grace
  window revokes the whole family and closes that user's live sockets. Answers **503, never
  401**, when the token store is unreachable, because every client reads a 401 as proof the
  session is dead
- `POST /auth/revoke` — ends this browser's refresh family on sign-out. Public, `204`
  **whether or not the token matched**, so it is not an oracle for "is this token live" and
  a person leaving is never blocked. Closes no sockets: that is the difference between a
  voluntary sign-out and detected theft
- `POST /auth/change-password` — the signed-in caller replaces their password with
  the current one plus a new one. Guarded, throttled **per user** (5/min), and it names no
  user id. Revokes every token, refresh family and socket issued before it, like a reset,
  and answers `200` with a **replacement session** for the calling device. A wrong current
  password is `403`, never `401`, and an account with no password is `409`. See
  [authentication](architecture/authentication.md#changing-a-password-while-signed-in)
- `GET /auth/me` — the caller's own profile (`userSchema` in `packages/types/src/domain/user.ts`). Guarded
- `PATCH /auth/me` — changes the language this account's MAIL is written in. Guarded, and it names
  no user id: which row changes is decided by the verified token. Strict about the value,
  unlike `POST /auth/register` and `POST /auth/forgot-password`, which coerce an
  unsupported `locale` — those two answer identically for every address, and a schema
  error on one request and a 202 on another is a difference an attacker can read
- `GET /translation-contexts` — the caller's saved AI Context library, newest first. Guarded, throttled, and **unpaged**: bounded at `CONTEXT_LIMITS.MAX_CONTEXTS_PER_OWNER`, so a cursor would be machinery for a page that can never exist. Personal only: team rows never appear in it. Read by the web editor in the personal workspace and by the extension popup; the web translate picker reads `/available` instead
- `GET /translation-contexts/available` — every context the caller may translate under: `{ personal, teams: [{ teamId, name, contexts }] }`, one group per membership. The web translate picker's source; see [teams and shared libraries](./architecture/teams-and-shared-libraries.md#workspace-on-web)
- `PUT /translation-contexts/:contextId` — create or replace one context. Guarded, throttled, idempotent, and a FULL replacement including the glossary, so a shorter re-save cannot leave a stale tail of pairs. `409` when the account is already at the ceiling and this id is not one it holds; a replace of an existing context is always allowed, or a full library would be uneditable. The owner is the verified token subject and the body carries no user id
- `DELETE /translation-contexts/:contextId` — `204` whether a row went or not, so an id that never existed and one belonging to another account are indistinguishable. The glossary goes with it through the relation cascade
- `/teams` — `POST` creates a team with the caller as owner, `GET` lists the caller's teams with their own role. `/teams/:teamId` — `PATCH` renames and `DELETE` deletes, owner only. Owners: the controllers under `apps/api/src/services/workspace/teams/`
- `/teams/:teamId/members/*` — list, change a role, remove or leave; addressed by the `TeamMember` id, never a user id
- `/teams/:teamId/invites/*` — create, list and withdraw invites, admin and owner only
- `POST /team-invites/preview` and `POST /team-invites/accept` — the invitee's side, by token; preview spends nothing, accept is single-use and bound to the invited address
- `/teams/:teamId/glossaries/*` and `/teams/:teamId/translation-contexts/*` — a team's shared library, the same shapes as the personal routes. A non-member gets `404`, a member below the required role `403`. Rules in [teams and shared libraries](./architecture/teams-and-shared-libraries.md)
- `/billing/*` — plans (public), the caller's balance and usage, checkout, order status, the Polar portal, and the two payment webhooks. Owners: the controllers under `apps/api/src/services/billing/credits/`; rules in [credits and billing](./architecture/credits-and-billing.md)
- `GET /docs` — OpenAPI/Swagger (non-production only)
- `GET /health` — Liveness probe (raw, no envelope). Liveness only: it answers from process state and touches no dependency, so it never reports on the database.

## Env Files

Development uses ONE `.env` at the repo root (template `.env.example`), read by Docker Compose, the api, the web, prisma and the benchmarks; mobile and extension keep their own `.env`. Production reads one Kubernetes Secret per service plus chart values; the Secrets are built from `~/.config/chatofy/prod.env` (template `prod.env.example`) by `deploy/k8s/cutover/generate-prod-secrets.sh`. Every key — who reads it, whether it is required, its default and the reasoning behind it — is in [environment-variables.md](./environment-variables.md). The authorities for types and defaults are `apps/api/src/libs/common/config/env.schema.ts` and `apps/web/src/config/{env,server-env}.ts`; `env.schema.spec.ts` and `env-example.spec.ts` hold the templates to them.

### Cascade only

Continuous speech-to-speech (Gemini Live) is retired from the app; it is measured only in `benchmarks/live-translate`, which dials it directly. There is no mode type: the cascade is the only path, and the extension drops a `mode` key an older build stored. No client offers a choice:

| Client                 | Where the choice lives                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| web                    | No choice: `cascade-panel.tsx` is the only path, and the live route that used to sit beside it is deleted                                                         |
| extension              | No choice either: neither the popup nor the Settings page offers one, and `loadSettings` (`apps/extension/src/settings.ts`) reads any stored mode back as cascade |
| meetings (web, mobile) | No choice: the speaker leg (`packages/realtime-client/src/conference/`) runs the cascade                                                                          |

The client live code is deleted: the realtime-client live session, live socket and `MicrophoneGraph`, the extension's `LiveLanguagePairSession`, and the meeting clients' own live wiring (web `conference-translate-wiring.ts` and `subtitle-turn-accumulator.ts`, mobile `translate-bridge-native.ts` and `conference-turn-accumulator.ts`). `createLanguagePairSession` in the extension returns a `ConversationSession` only.

**Meeting translation, where it lives.** The leg is written once in `packages/realtime-client/src/conference/` (`conference-cascade-leg.ts`, with the subtitle relay, restart policy and per-language sequence beside it) and shares `CASCADE_RUNTIME_OPTIONS` (`src/conversation/cascade-runtime-options.ts`) with /translate. Web wires it in `apps/web/src/conference/conference-cascade-leg-web.ts`; mobile in `apps/mobile/src/conference/conference-cascade-leg-native.ts`, feeding PCM through `native-pcm-recorder.ts` and the package's `pushed-pcm-capture.ts`. The relayed-audio sink moved from the extension to `packages/realtime-client/src/audio/relay-playback-sink.ts`. Server side: `apps/api/src/services/conference/conference/services/` (relay and router) and `apps/api/src/services/realtime-translate/translate/session/multi-language-speech.ts`. The flow is in [data-flow.md](./architecture/data-flow.md#meeting-speaker-legs-the-same-cascade-relayed-into-a-room).

## CI

GitHub Actions — the jobs are defined in `.github/workflows/ci.yml` (PR + push to `main`); deploy and the main-failure alert sit beside it. See [modules, extension and CI](./architecture/modules-extension-ci.md).

**Dead-code gate (manual):** `pnpm knip` (config: root `knip.json`) reports unused files/exports/dependencies across all workspaces. A clean run exits 0 with no findings.

The script pins `KNIP_DISABLE_RAW_TRANSFER=1` (via `cross-env`, since Windows `cmd` rejects POSIX env prefixes). Without it, knip parses through oxc-parser's raw-transfer fast path, which reserves a single 6 GiB `ArrayBuffer`. That reservation is free on Linux but charges against the Windows commit limit, so on a machine with less than ~6 GiB of commit headroom knip aborts with `RangeError: Array buffer allocation failed` before reporting anything — and `--max-old-space-size` cannot help, because the buffer lives outside the V8 heap. oxc-parser's own `rawTransferSupported()` probe only checks CPU architecture and Node version, never whether the allocation can actually succeed, so the fast path has to be switched off explicitly. Parsing is slower without it; for a manual gate that runs occasionally, running everywhere beats running fast.

Intentional exclusions are `ignore`/`ignoreDependencies` entries in `knip.json`, plus `@public` JSDoc tags on scaffold exports. `knip.json` carries most rationales as comments beside the entry; the ones it does not:

| Exclusion                                   | Why knip can't see the usage                                                                                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swagger-ui-express` (api)                  | `@nestjs/swagger` requires it dynamically at runtime on the Express platform                                                                               |
| `@chatofy/config` (api, web)                | the tsconfig extends the preset by relative path (package-specifier extends breaks knip's symlink resolution); the dep stays to express the workspace edge |
| `next`, `eslint-config-*` (packages/config) | preset files are data, not source — nothing imports them inside the workspace                                                                              |
| `expo-updates` (mobile)                     | Expo plugin quirk; `app.json` declares no updates config                                                                                                   |
| `audio-player.interface.ts` (mobile)        | scaffold interface awaiting a native implementation                                                                                                        |

Husky hooks must stay LF-terminated (`.gitattributes` enforces it) — CRLF made knip read the binary as `lint-staged\r` and report the root devDependency as unused.

## HTTP Contract

### Types & Schemas

All types live in `@chatofy/types` (dual CJS+ESM build via tsup):

- `src/http/translate.ts` — `translateRequestSchema`, `TranslateRequest`, `translateResponseSchema`, `TranslateResponse`
- `src/http/response.ts` — `ApiResponse<T>`, `apiSuccessSchema()`, `apiResponseSchema()` factory helpers

### Response Envelope

All HTTP responses (except `/health*` probes) follow a standard envelope:

**Success (2xx)**

```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "requestId": "req_<uuid>|custom",
    "timestamp": "2026-06-05T...",
    "pagination": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 }
  }
}
```

**Error (4xx/5xx)**

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_FAILED|UNAUTHORIZED|...  (errorCodeSchema)",
    "message": "Human-readable message",
    "details": [{ "path": "field.nested", "message": "error reason" }]
  },
  "meta": { "requestId": "...", "timestamp": "..." }
}
```

**Example: POST /translate**

Request: `{ "audioBase64": "...", "audioMimeType": "audio/webm" }`

Success (201 — Nest's default for POST):

```json
{
  "success": true,
  "data": {
    "sourceText": "Xin chào",
    "targetText": "Hello",
    "audioBase64": "//NExAAqQA0gAACAA==",
    "audioMimeType": "audio/mpeg"
  },
  "meta": { "requestId": "req_abc123", "timestamp": "2026-06-06T10:00:00Z" }
}
```

### Implementation

- **Envelope type**: `ApiResponse<T>` (packages/types/src/http/response.ts)
- **Success wrapping**: `TransformInterceptor` (apps/api/src/common/interceptors/transform.interceptor.ts)
  - Wraps raw controller returns in `{ success: true, data, meta }`
  - Skips WebSocket contexts and `/health*` routes
- **Error handling**: `AllExceptionsFilter` (apps/api/src/common/filters/all-exceptions.filter.ts)
  - Maps HTTP status → stable `ErrorCode` (401→UNAUTHORIZED, 404→NOT_FOUND, etc.)
  - Extracts field-level validation errors from `ZodValidationException`
  - Returns real HTTP status codes (not 200 with success:false)
- **Validation**: Global `ZodValidationPipe` (registered in common.module.ts)
  - Request DTOs created via `createZodDto` from zod schemas
  - Validation failures → `error.code=VALIDATION_FAILED` with details array
- **Registration**: All via DI providers in `CommonModule` (apps/api/src/common/common.module.ts)
  - APP_INTERCEPTOR, APP_FILTER, APP_PIPE ensure consistent pipeline

### Request Tracing

`requestIdMiddleware` (apps/api/src/common/middleware/request-id.middleware.ts) assigns per-request correlation id:

- Honors inbound `x-request-id` header ONLY if it matches `^[A-Za-z0-9_-]{1,64}$` (prevents injection)
- Generates `req_<uuid>` otherwise
- Echoed in response `x-request-id` header and `meta.requestId`

## Swagger / OpenAPI

API documentation available at `/docs` (non-production only):

- **Setup**: `setupSwagger()` (apps/api/src/common/swagger/setup-swagger.ts)
- **Mounted when**: `NODE_ENV !== 'production'` (prod/docker set `NODE_ENV=production` → `/docs` not mounted)
- **URL**: http://localhost:3000/docs
- **Auth docs**: Bearer token example provided in OpenAPI config
- **Schema cleanup**: nestjs-zod `cleanupOpenApiDoc` plugin ensures `createZodDto` schemas render correctly

### Documenting Endpoints

Use the `ApiEnvelopeResponse(DataDto)` decorator helper (apps/api/src/common/swagger/api-envelope-response.helper.ts):

```typescript
import { ApiEnvelopeResponse } from '../../common/swagger/api-envelope-response.helper';

@Get('/users/:id')
@ApiEnvelopeResponse(UserResponseDto)
getUser(@Param('id') id: string): Promise<UserResponse> { ... }
```

This documents the response as the standard success envelope with the given data type.

## Status

- **Shipped:** web (translator, history, minutes, AI Contexts, preferences, account, teams with shared AI Contexts and glossaries, in English and Vietnamese) and the browser extension, over `POST /translate` and the streaming `/ws/translate`; email + Google auth with rotating refresh tokens; Postgres persistence; local STT/TTS sidecars, with cloud translation the only remote call in a turn
- **Mobile (development builds):** sign-in, live translate, History, video meetings and Settings against the same API; styled with NativeWind over `@chatofy/ui` tokens, older screens still on `StyleSheet` and listed in `apps/mobile/src/design/style-gate.test.ts`; the audio-player interface is still a stub
- **Infrastructure:** response envelope, validation and tracing; Swagger at `/docs` (non-prod); all contracts in `@chatofy/types`; production on k3s as five services since 2026-12-01 ([microservices-and-k3s.md](./architecture/microservices-and-k3s.md))
