# Chatofy — Voice Translator Monorepo

Real-time multilingual voice translation and video meetings with live translation. Turborepo + pnpm workspace.
Languages are entries in one registry (`packages/types/src/domain/languages.ts`),
and every language pair between them is derived from it. Today it holds Vietnamese,
English and Simplified Chinese, so every ordered pair of the three can be
translated (vi↔en, vi↔zh, en↔zh). Adding a language:
[checklist](./docs/architecture/contracts-and-languages.md#checklist-adding-a-language-to-the-registry).

On `/translate` one source picker sets how a conversation runs. A named source
makes a vi↔en conversation two-way: each turn is identified as one of the two
languages, labelled, and translated into the other. **Auto-detect** identifies
each turn as Vietnamese or English and translates it into the chosen target; a
turn already in the target is shown as transcript only. Pairs with Chinese stay
one-way, because Chinese is not identified. Both modes need the STT sidecar's
language identifier (`LOCAL_STT_LID`, on by default everywhere; setting it to `off` turns both modes
off, and two-way then runs one-way and says so).
[How it works](./docs/architecture/contracts-and-languages.md#lid-and-audio-based-detection).

Speech runs **locally on CPU by default** — speech-to-text and text-to-speech
need no API key and make no cloud call. Machine translation is still a cloud
call, so the app is not fully offline. See
[Local speech stack](#local-speech-stack).

## Quick Start

```bash
# Install dependencies (also generates the Prisma client via api postinstall)
pnpm install

# Configure the environment: ONE .env at the repo root, read by Compose, the
# api, the web, prisma and the benchmarks (see docs/environment-variables.md)
cp .env.example .env
# The default DATABASE_URL already matches the Postgres in docker-compose.yml.
# Set AUTH_JWT_SECRET and AUTH_JWT_PRIVATE_KEY (the api refuses to start
# without either — no auth-off mode), AUTH_SECRET (signs the web's session
# cookie) and the two CLOUDFLARE_REALTIME_APP_* keys (meetings always load):
#   openssl rand -base64 32                       # each secret
#   node apps/api/scripts/generate-jwt-keypair.mts  # the access-token key line
# No SMTP setup is needed in dev: verification and password reset links are
# printed to the api's console instead of emailed, so the whole
# register → verify → reset flow works without a Gmail account.

# Apply the schema (starts Postgres if it is not already up)
docker compose up -d --wait postgres

# Redis holds the rotating refresh tokens. `pnpm dev` does NOT start it — it
# brings up Postgres only; `pnpm dev:all` starts it with everything else. The api
# BOOTS without it — renewals then answer 503 rather than signing anyone out — but
# signing in needs it, and so does `pnpm --filter api test:e2e`.
docker compose up -d --wait redis
pnpm --filter api exec prisma migrate deploy

# Brings up the database, waits for it to be healthy, then starts every app
# that has a dev task: api, web, and the extension's WXT watcher.
pnpm dev

# Or start one app (it expects `docker compose up -d` beforehand)
pnpm --filter api dev
pnpm --filter web dev
```

> Everything that is not a Node app runs in Docker — see `docker-compose.yml`.
> Nothing needs to be installed on the host for it: no Postgres, no Python, no
> `uv`. `web` needs only `AUTH_SECRET` in the root `.env`.

### If `migrate deploy` fails on a database you already had

The migration history is a single baseline, `20261104064523_init`, squashed on 2026-11-04 from
the eleven migrations that had built the schema since the previous baseline. A
database created before that squash still has the old names recorded in
`_prisma_migrations`, and `migrate deploy` then tries to APPLY the baseline over
tables that already exist. It fails with P3018 (`42P07`, relation already
exists) and records a failed row:

```
Error: P3018
A migration failed to apply. New migrations cannot be applied before the error is recovered from.
```

A fresh checkout never sees this. On a database you already had, the schema is
already what the baseline builds — the squash changed no end state, verified by
applying both chains to empty databases and diffing `pg_dump --schema-only` — so
the quickest fix is to recreate it:

```bash
docker compose down -v postgres && docker compose up -d --wait postgres
pnpm --filter api exec prisma migrate deploy
```

To keep the rows instead, replace the ledger and leave the tables alone. No DDL
is needed: `migrate resolve --applied` records the baseline _without_ running
its SQL. Deleting every row also clears the failed one from an earlier attempt:

```bash
pg_dump "$DATABASE_URL" > before-rebaseline.sql   # the ledger lives in here too
psql "$DATABASE_URL" -c 'DELETE FROM "_prisma_migrations";'
pnpm --filter api exec prisma migrate resolve --applied 20261104064523_init
pnpm --filter api exec prisma migrate deploy   # prints "No pending migrations to apply."
```

A database older than the 2026-09-17 squash may also carry `unaccent`,
`pgcrypto` and `uuid-ossp`. The baseline creates only `pg_trgm`; nothing reads
the others, because both the write path and the query path fold text through
`normalizeForSearch` in `@chatofy/types` rather than in SQL.

## Structure

```
chatofy/
├── apps/
│   ├── api/        # NestJS REST + WebSocket API
│   ├── mobile/     # Expo React Native app
│   ├── web/        # Next.js web app: translator, video meetings, history
│   └── extension/  # Chrome MV3 meeting translator (see below)
├── packages/
│   ├── ui/           # Design tokens + the shadcn component set (@chatofy/ui,
│   │                 #   components behind @chatofy/ui/react)
│   ├── config/       # Shared config (ESLint, TS, etc.)
│   ├── types/        # Shared TypeScript types (zod contracts)
│   ├── api-client/   # Framework-agnostic API client
│   ├── i18n/         # Every user-facing string, en + vi (@chatofy/i18n)
│   ├── ai-providers/ # STT/MT/TTS provider interfaces + registry
│   └── realtime-client/ # Audio capture, turn-taking policy, ordered playback,
│                        # and the /ws/translate client — shared by web + extension
├── services/
│   ├── local-stt/  # local speech-to-text sidecar (vi, en, zh) — port 8002
│   └── local-tts/  # local speech synthesis sidecar (vi, en, zh) — port 8003
├── benchmarks/     # Measurement harnesses (STT, TTS, translation, punctuation,
│                   #   speaker id, turn-taking) — one directory per question
└── docs/           # Project documentation
```

## Video meetings

`/conference` on the web app creates a room. The room link is the access: anyone
who is signed in and has the link can join.

Each participant picks the language they speak. Everyone else sees subtitles and
hears the translation in their own language. Meetings translate between
Vietnamese, English and Chinese. Chat messages are translated for each recipient.
When the meeting ends, the end screen offers minutes generated from what was said.

Meeting media goes through Cloudflare Realtime SFU, driven by the API. The API
needs the Cloudflare Realtime app keys (`CLOUDFLARE_REALTIME_APP_ID`,
`CLOUDFLARE_REALTIME_APP_SECRET`) to boot; see
[deployment guide](./docs/deployment-guide.md#video-conferencing). The mobile
meeting screens exist in development builds only.

How to run a local demo: [conference-demo-runbook.md](./docs/conference-demo-runbook.md).
How it is built: [video-conferencing-architecture.md](./docs/video-conferencing-architecture.md).

## Browser extension

`apps/extension` translates a browser meeting — Google Meet, Zoom's web client, or a
Facebook call — in **both directions**, and unlike the mobile and web paths its capture
never stops.

Inbound is what the other people say, translated into the user's language and played
to them. That difference from the phone is acoustic rather than clever: on one phone
with one loudspeaker the microphone hears the translation and the app translates
itself, so capture has to pause while a turn plays. An extension captures the tab and
plays back through an offscreen document that is not in the tab's audio graph, so that
loop does not exist.

Outbound is the user's own speech, translated the other way and spoken **into the
meeting**, so the other participants hear it. It is off by default and has a cost worth
knowing before switching it on — see below.

A Facebook call opens in a window with no toolbar, so there is no extension icon to
click there. Start it with the keyboard shortcut (`Alt+Shift+C` by default, rebindable
at `chrome://extensions/shortcuts`) or by right-clicking the call and choosing Chatofy;
after that the overlay's own Start/Stop button works for the rest of the call.

```bash
# Needs the api and both speech sidecars running — see `pnpm dev:all` below.
pnpm --filter extension build

# Then in Chrome: chrome://extensions → Developer mode → Load unpacked
#   → apps/extension/.output/chrome-mv3
```

Open a meeting tab, click the Chatofy icon, say what you speak and what the others
speak (**You speak** / **They speak**; theirs may be Auto-detect) and press Start. The
overlay shows the transcript and an indicator saying the meeting is being captured;
that indicator cannot be dismissed while capture is running, because the other
participants are not told by their own client.

Languages chosen in the popup or the panel belong to that call room: the room opens
on them next time, on this computer, and other rooms keep the default set in
Settings › Translation (`apps/extension/src/room-language-memory.ts`).

Until you start, the overlay is a small pill in the corner — click it to open the
panel, and the panel's own ▾ to put it back. Starting a capture opens the panel
for you; collapsing it again while the capture runs leaves a red pill that pulses
and reads **Recording**, so getting the transcript out of the way is never a way
to make a recording look like it is not happening.

### Turning it off

The extension's Settings page (the popup's **Settings** button) has a **Sites**
section that lists all three platforms with a switch each. Turning one off means
Chatofy does nothing there:

- no pill and no panel — the overlay is removed from the page, not hidden
- no context-menu entry on that platform
- the icon, `Alt+Shift+C` and right-click → Chatofy will not start a capture

**Except that it cannot hide a recording in progress.** Switching off a platform
that is currently being captured stops that capture; the indicator goes away
because the recording ended, never because a setting hid it.

To revoke the extension's access to a site outright — beyond anything Chatofy
itself controls — use Chrome's own **Site access** under
`chrome://extensions` → Chatofy → Details.

> Zoom's **desktop app** is not a browser tab and cannot be captured. Join from
> "Join from your browser" instead — the popup says so rather than appearing to do
> nothing.

### Translating what you say

Turn on **"Translate what you say into the call"** in the popup, under the languages in
Settings › Translation, or in the in-call panel's footer. Then:

- While a capture is running the other participants hear a **synthetic voice** speaking
  the translation, and **only** that. The user's own voice is held out of the meeting
  for the length of the session rather than mixed underneath — the two are the same
  person several seconds apart, and one under the other is not something anyone can
  follow. Stop the capture and their real voice goes straight back.
  - So the meeting hears **nothing while the user is speaking**, then the translation.
    That is the trade this makes: it costs the cue of who is talking, which mixing the
    two was there to keep.
  - The hold is a **lease the extension renews**, not a switch it sets. If the
    extension is reloaded, crashes, or is killed by Chrome, the page gives the
    microphone back on its own within a few seconds — a held-shut microphone in a live
    meeting must never be able to outlive whatever was holding it.
- **The meeting page has to be reloaded** the first time it is switched on. The patch
  that carries the voice is installed only while the feature is on, and a page already
  open cannot be given it retroactively. Reloading also revokes the `activeTab` grant
  that `tabCapture` needs, so capture has to be started again with the keyboard
  shortcut or the context menu — the overlay says both steps.
- **Muting in the meeting client stops the translation too**, and stops the microphone
  being captured at all. That is deliberate: a user who mutes to say something private
  must not have it translated and handed to the page.
- Until the page carries the patch, the overlay says the translation is **for the user
  only**. On a loudspeaker their open microphone still carries it to the meeting, which
  is the same caveat the inbound leg has always had. Headphones avoid it.

It needs two things the inbound leg does not:

- **A microphone grant, given once.** No manifest permission grants an extension the
  microphone (`audioCapture` is a Chrome App permission and is refused), and the
  offscreen document that opens it has no window to show Chrome's prompt. So the
  popup's **Allow microphone** opens a tab that asks, and every later meeting reuses
  that grant — see `apps/extension/src/microphone-permission.ts`.
- **The `scripting` permission.** It registers the page-world patch, and **only while
  the feature is on**. Declaring the patch in the manifest instead would need no
  permission — and would replace the microphone of everyone who installs the
  extension, on every meeting they open, whether or not they use this.

The patch runs in the meeting page's own world, because the outgoing microphone belongs
to the page and cannot be reached from anywhere else. That world **cannot hold a
secret** — measured, not assumed: `apps/extension/e2e/run.mjs` shows a script in the
page's own `<head>` receiving anything sent there. So nothing confidential is sent, the
extension trusts nothing the page reports, and turn order is decided in the offscreen
document, which asks the page nothing.

```bash
pnpm --filter extension test        # unit
pnpm --filter extension test:e2e    # loads the built extension into Chromium
```

The end-to-end run checks the things fakes cannot: that the composed track carries
audio rather than silence, that a translated sentence comes out of the track the
meeting transmits, that muting is reported, and that a user who never enables the
feature is not detectable as a Chatofy user. It prints what it still cannot answer.

## Local speech stack

Speech-to-text and text-to-speech run on the CPU of the machine hosting the API.
Two sidecars, split by function — each serves every language and picks its
engine from the language it is given:

| Service                                                | Port | Job | Models                                                 |
| ------------------------------------------------------ | ---- | --- | ------------------------------------------------------ |
| [`services/local-stt`](./services/local-stt/README.md) | 8002 | STT | Zipformer-30M (vi), Parakeet-TDT (en), Paraformer (zh) |
| [`services/local-tts`](./services/local-tts/README.md) | 8003 | TTS | VieNeu v3 Turbo (vi), Kokoro-82M (en, zh)              |

Speech is always self-hosted: the API has no cloud STT or TTS provider and no
variable to select one. There is no per-language exception either: the language
travels with each call and the sidecar resolves the engine.

**Translation is still cloud** — it is the only remaining network dependency in
a translation turn. `AI_TRANSLATION_PROVIDER` chooses the backend: `deepseek` by
default (needs `OPENAI_COMPATIBLE_API_KEY`), `gemini`, or another of the
OpenAI-compatible hosts named in
`apps/api/src/libs/ai-provider-registry/register-default-providers.ts`, which
reach the same prompt through the same interface for the thesis comparison.

**Why `deepseek` is the default.** The deployment was switched to it on
2026-09-22 because deepseek-flash answered at p50 720ms against 1114ms for
`gemini-3.5-flash-lite` on the same corpus and the same prompt, and because the
sovereignty corpus found no refusal, no softening and no hedging across 84
translations. The cost is not latency: conversation content now reaches servers
operated in China, which is a data-governance decision and belongs in the thesis
separately from the quality numbers. A Gemini key is still required either way —
it also authenticates the realtime and summarization providers. Setting
`AI_TRANSLATION_PROVIDER=gemini` returns translation to Gemini.

> The free tier meters requests **per project per model**, both per minute and
> per day, so the translate path walks an ordered list of models, moving down
> only when the current one is out of quota under every key:
> `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` — 15/min and 500/day each,
> and a tie in speed, which is why the order is a quality choice. There is no
> slower last-resort entry: the one that used to sit here existed to absorb
> display repairs, and the display is now typeset in process by a pure function.
>
> **The latency this section used to quote has expired.** It read p50 553ms and
> 557ms per short sentence. Re-measured 2026-09-22 on
> `benchmarks/error-analysis/rows.jsonl`, `gemini-3.5-flash-lite` answered at
> p50 **1114ms** (n=39, 905ms to the first token), and
> `benchmarks/prompt-injection` recorded 1115ms the same day on a different
> corpus. On that same run `deepseek-flash` answered at p50 **720ms** — so the
> cloud alternative is now the faster one, not the slower one the older notes
> here assumed. `gemini-3.1-flash-lite` has not been re-measured. What changed
> is unknown; no code on this path did.
>
> Because the meter counts the **project** and not the key, `GEMINI_API_KEY`
> also accepts several keys separated by commas, and the provider rotates
> across them with one warm client each — multiplying the ceiling when (and
> only when) the keys come from different Google Cloud projects. See
> `docs/environment-variables.md` for the conditions that make extra keys worth having.
>
> The request is **streamed** (`generateContentStream`). Not for incremental
> delivery — a one-sentence turn arrives in very few chunks — but for the
> round-trip: 553ms streamed against 820ms blocking on `gemini-3.5-flash-lite`,
> a 267ms gap measured when the absolute figures above still held and not
> re-measured since. It is also what makes the two flash models a tie, so the
> leader is a quality choice rather than a latency one.
>
> How much incremental delivery is worth was measured on 2026-09-22 and the
> answer is: less than it looks. Of a translation's wall time, the part arriving
> after the first token is p50 200ms on Gemini and 124ms on DeepSeek — and on
> real utterances 63% of outputs are a single clause, so a consumer that
> forwards pieces to speech saves **0ms at the median**. See
> `benchmarks/error-analysis/streaming-headroom.mjs`.
>
> The **per-minute** ceiling is the one a live conversation hits. A 429 carries
> a `retryDelay`, and the provider remembers it: a throttled model is skipped
> until it heals rather than costing every later turn a round-trip that can only
> 429 again. The two flash-lite models together give ~30 turns/minute before
> the list is spent.
>
> `/translate` returns 503 only once the whole list is spent; speech keeps
> working, and the API log carries the underlying 429. The log line names the
> model that answered.

### Running them

Both sidecars are containers, so there is no setup step — `pnpm dev:all` brings
them up along with Postgres and Redis, then starts every app with a `dev` task:

```bash
pnpm dev:all
```

The first run builds two images and downloads ~1.7GB of weights — most into
`services/local-*/models/`, the Vietnamese voice into a named volume, since it
comes from Hugging Face rather than a release tarball. That takes a while, and
`--wait` holds until both `/healthz` endpoints answer 200 rather than letting
anything talk to a sidecar whose engines are still loading. Later runs reuse the
images and every weight.

Plain `pnpm dev` brings up only the database, which is not enough for
`POST /translate` now that speech defaults to local. It does not stop sidecars a
previous `pnpm dev:all` left running, so translation can keep working after it
until the next time the containers go down — `pnpm dev:stop` stops everything.

The weights live on the host and are bind-mounted in, rather than baked into the
images: they are gitignored, they dwarf the code, and an image carrying them
would be rebuilt for every source edit.

To work on a sidecar's Python directly, `cd services/local-stt && uv sync` still
works — see its README. That path needs a symlink the images already carry:
`sherpa-onnx`'s wheel omits `libonnxruntime.so`, so `import sherpa_onnx` fails
until it is linked to the versioned file `onnxruntime` ships.

### Cloud speech is for grading only

ElevenLabs Scribe appears only in `benchmarks/`, as the reference transcript a
conversation's quality is graded against (`benchmarks/translation-judge`,
`benchmarks/stt`). Those scripts read `ELEVENLABS_API_KEY` themselves; the API
never does.

### Model licences

| Model              | Licence             | Note                                                                              |
| ------------------ | ------------------- | --------------------------------------------------------------------------------- |
| Zipformer-30M vi   | **CC-BY-NC-ND-4.0** | **Academic / thesis use only.** No commercial use, no distribution of derivatives |
| Parakeet-TDT en    | CC-BY-4.0           | Attribution required; commercial use permitted                                    |
| Kokoro-82M en      | Apache-2.0          | —                                                                                 |
| VieNeu-TTS v3 (vi) | **Apache-2.0**      | Weights too. The model card permits commercial use of preset-voice audio          |

If this project is ever commercialized, the Vietnamese STT model must be
replaced — PhoWhisper fits the same `SttProvider` contract, at roughly ~1.3s per
utterance instead of ~0.1s. Measurement details:
[`docs/development-journey.md`](./docs/development-journey.md).

## Commands

| Command          | Description                                         |
| ---------------- | --------------------------------------------------- |
| `pnpm dev`       | Database, then every app with a `dev` task          |
| `pnpm dev:all`   | The above plus Redis and both speech sidecars       |
| `pnpm logs`      | Follow the container logs                           |
| `pnpm dev:stop`  | Stop the containers (`down -v` also wipes the data) |
| `pnpm build`     | Build all packages and apps                         |
| `pnpm lint`      | Lint all workspaces                                 |
| `pnpm typecheck` | Type-check all workspaces                           |
| `pnpm knip`      | Report unused files/exports/deps                    |
| `pnpm format`    | Format all files with Prettier                      |
| `pnpm clean`     | Remove all build artifacts                          |

## Requirements

- Node >= 26 (`.nvmrc` pins 26; run `nvm use`)
- pnpm 11 via Corepack, which Node 26 no longer bundles: `npm install -g corepack`,
  then `corepack enable` (the version is pinned by `packageManager`)
- Docker with Compose v2, for Postgres, Redis and the two speech sidecars

Ports 5432, 6379, 8002 and 8003 have to be free: the compose file binds them, so a
Postgres already installed on the host has to be stopped
(`sudo systemctl disable --now postgresql`) rather than left running alongside.

### Running a second checkout

A git worktree can run its own stack beside the main one, but every port the
two share has to move, and they are not all configured in the same place —
Compose reads a root `.env`, pnpm and turbo read no `.env` at all.

| Port      | Default | Set in                                            |
| --------- | ------- | ------------------------------------------------- |
| Postgres  | 5432    | `POSTGRES_PORT` — root `.env`                     |
| Redis     | 6379    | `REDIS_PORT` — root `.env`                        |
| local-stt | 8002    | `LOCAL_STT_PORT` — root `.env`                    |
| local-tts | 8003    | `LOCAL_TTS_PORT` — root `.env`                    |
| api       | 3000    | `PORT` — root `.env`                              |
| web       | 3001    | `WEB_PORT` — the shell (`WEB_PORT=3003 pnpm dev`) |

Then point the clients at the moved ports, or the worktree will talk to the
other stack: `DATABASE_URL`, `REDIS_URL`, `LOCAL_STT_URL` and `LOCAL_TTS_URL` in
the worktree's root `.env`, along with `NEXT_PUBLIC_API_BASE_URL`. A new
worktree has no `.env` (it is gitignored): copy the main checkout's.

Containers and volumes need no attention — Compose scopes those by project
name, which defaults to the directory the worktree lives in.

## Docs

See [`docs/`](./docs/) for architecture, code standards, and deployment guides.

Colour, type, spacing, elevation, motion and the meaning of each state colour live
in [`docs/design-guidelines.md`](./docs/design-guidelines.md); the values themselves
are in `packages/ui/src/tokens.ts`, shared by web, the extension and mobile.

Components live behind `@chatofy/ui/react` and are shadcn throughout — generated by
the CLI, then re-skinned to those tokens. Web and the extension popup render them.
The meeting overlay does not, and cannot: it draws into a closed shadow root where
a Tailwind class would hand the meeting page the ability to repaint it. That, and
the reason mobile is also excluded, are in the design guidelines.
