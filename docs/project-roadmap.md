# Project Roadmap

Where Chatofy stands and what comes next. Dates are merge dates on `main`; nothing here
is a promise of a date that has not happened.

## Shipped

Grouped by area; the PR numbers are the merges that delivered each piece.

| Area                 | What exists today                                                                                                                                                                                                                    | PRs                   | Where it is described                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Contracts            | One zod contract per endpoint in `packages/types`, shared by api, web, extension and mobile                                                                                                                                          | #38                   | [Contracts, Envelope and Languages](./architecture/contracts-and-languages.md)                                                        |
| Translation pipeline | `POST /translate` and the streamed `/ws/translate` turn: STT → MT → TTS, streaming commit, clause-level synthesis, streamed TTS                                                                                                      | #41, #140, #167       | [Data Flow](./architecture/data-flow.md)                                                                                              |
| Local speech         | STT and TTS on CPU in two sidecars, vi, en, zh; the only speech path, no cloud provider                                                                                                                                              | #93, #164             | [README](../README.md#local-speech-stack), [AI Provider Abstraction](./architecture/ai-providers.md)                                  |
| Display text         | Deterministic Vietnamese ITN and punctuation/case restoration for the transcript                                                                                                                                                     | #110, #192–#197       | [AI Provider Abstraction](./architecture/ai-providers.md)                                                                             |
| Speaker attribution  | Per-turn speaker attribution, split turn on speaker change, deferred speaker minting                                                                                                                                                 | #99, #173, #179, #181 | [AI Provider Abstraction](./architecture/ai-providers.md#per-turn-speaker-attribution)                                                |
| Languages            | Language registry: every language pair derived from one list (vi, en, zh today)                                                                                                                                                      | #180                  | [checklist](./architecture/contracts-and-languages.md#checklist-adding-a-language-to-the-registry)                                    |
| Accounts             | Own identity provider in NestJS: email/password, verification, reset, revocation, rotating refresh tokens, Google linking, avatars on R2                                                                                             | #85, #87, #106        | [Authentication](./architecture/authentication.md)                                                                                    |
| History              | Stored conversations, search, recordings, turn timestamps                                                                                                                                                                            | #135, #143            | [AI Provider Abstraction](./architecture/ai-providers.md#history-search)                                                              |
| AI Context           | Saved per-user translation contexts (glossary + hints) applied to the prompt                                                                                                                                                         | #145                  | [Data Flow](./architecture/data-flow.md)                                                                                              |
| Meeting minutes      | LLM summary, key points, decisions and action items over a stored conversation                                                                                                                                                       | #112                  | [AI Provider Abstraction](./architecture/ai-providers.md#meeting-minutes-llm)                                                         |
| Video meetings       | Rooms by link, Cloudflare Realtime SFU, vi↔en subtitles and spoken translation per listener, translated chat, end screen with minutes, mobile meeting screens (dev builds)                                                           | #207–#212, #255–#258  | [video-conferencing-architecture.md](./video-conferencing-architecture.md)                                                            |
| Browser extension    | Chrome MV3 translator for Google Meet, Zoom web and Facebook calls, both directions                                                                                                                                                  | outbound merge, #74   | [README](../README.md#browser-extension), [extension path](./architecture/modules-extension-ci.md#browser-extension-path)             |
| Web UI and brand     | Production UI, translate page revamp, lotus brand identity, design-rule specs                                                                                                                                                        | #83, #97, #168        | [design-guidelines.md](./design-guidelines.md), [brand-mark.md](./brand-mark.md)                                                      |
| Credits and billing  | A credit ledger metering `/ws/translate` and minutes, Free 120/month, Polar and SePay checkout for allowlisted accounts only, public `/pricing`                                                                                      | —                     | [credits-and-billing.md](./architecture/credits-and-billing.md)                                                                       |
| Teams                | Since 2026-11-15, on web: teams with owner, admin and member roles, email invites, and shared AI Contexts and glossaries used in each member's own sessions; history, meetings and credits stay personal                             | #366–#368, #370–#376  | [Teams and Shared Libraries](./architecture/teams-and-shared-libraries.md)                                                            |
| Delivery             | Since 2026-12-01: five services on k3s across an OCI A1 node and the desktop, per-service multi-arch images, deploy of only the changed releases from `main`, encrypted backups every 6 h; CI gate and an alert when `main` goes red | —                     | [system-architecture.md](./system-architecture.md#services-and-sites), [deployment-guide.md](./deployment-guide.md#production-on-k3s) |

The measurements and the dead ends behind these are in
[development-journey.md](./development-journey.md).

## In production since 2026-10-23: two-way and auto-detect

Two-way vi↔en conversations and auto-detected source language on `/translate`:
one source picker, a language identifier in the STT sidecar, the turn's
language decided while it is spoken. Enabled on production with
`PROD_LOCAL_STT_LID=on` after an isolated load run, a production replay and a
rehearsed rollback (the switch has since been removed; LID is always on); the
language label shows by 3.3 s at p95 from the start of speech (bar 3.5 s). Chinese is not identified and its pairs
stay one-way.

The mobile translate screen speaks the same contract: one source picker, two-way,
auto-detect, spoken translations, and a saved conversation that appears in History.
Device runs are the owner's gate (see [apps/mobile/README.md](../apps/mobile/README.md)).

Described in [Contracts and Languages](./architecture/contracts-and-languages.md#lid-and-audio-based-detection);
measured in [development-journey.md](./development-journey.md).

## Video meetings

**Live on production behind sign-in; media on Cloudflare Realtime SFU since
2026-10-25.** There is no feature flag: the API refuses to boot without the Cloudflare
Realtime app keys and the web always shows the Conference entry. What exists: rooms
created by `POST /conference` (the link is the access), meeting media on Cloudflare
Realtime SFU driven by the API, a web lobby and call screen, client-side vi↔en
translation fanned out to the room, translated chat, persistence of participants,
turns and messages, and an end screen with minutes on web and mobile. How to run it:
[conference-demo-runbook.md](./conference-demo-runbook.md).

Design and evidence:

- [video-conferencing-architecture.md](./video-conferencing-architecture.md) — target,
  reuse, and the Open decisions
- [architecture/video-conferencing-v2-synthesis.md](./architecture/video-conferencing-v2-synthesis.md) —
  what was decided and measured (#207–#212)
- [database-schema-conference.md](./database-schema-conference.md) — tables
- [technical-risks-mitigation.md](./technical-risks-mitigation.md) — risks

### Still open

| Gate                                                | Issue | Status                                                                                                                  |
| --------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------- |
| Network path for media                              | #208  | Done: Cloudflare Realtime SFU (2026-10-25)                                                                              |
| Connectivity from ≥ 2 networks (Wi-Fi, 4G)          | #208  | Pending: owner run on production                                                                                        |
| Translation load with several simultaneous speakers | —     | Measured on the dev stack; meeting legs capped at 4 of 6 turns                                                          |
| Mobile sign-in through the real auth client         | #210  | Done: PR #255 (2026-10-26)                                                                                              |
| End screen with minutes                             | #210  | Done: PR #256 (2026-10-26)                                                                                              |
| Mobile device run on Cloudflare                     | #210  | Pending: owner run on a dev build                                                                                       |
| Mobile register, Google sign-in, translate, History | —     | Built; pending: owner run on a dev build (needs Google client ids)                                                      |
| Billing                                             | #212  | Built owner-only: [credits and billing](./architecture/credits-and-billing.md); conference billing tables stay deferred |
| Recording access                                    | #212  | Deferred out of thesis scope                                                                                            |

## Microservices on k3s

**In production since 2026-12-01.** The API runs as five services (identity,
workspace, billing, conference, realtime-translate) beside web and the speech
sidecars, in one k3s cluster across the OCI cloud node and the desktop. The
cutover took about 12 minutes of downtime. Back to back against the monolith,
first audio was faster: p50 2410 against 2522 ms, p95 4367 against 5293 ms.

| What remains                                    | Status                                                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Rollback window                                 | Open for 14 days from the cutover; the compose stack is the rollback store                          |
| Remove the compose prod path and monolith chain | After the window, each in its own change; dev and e2e keep the monolith composition                 |
| Owner credits CLI on the split deployment       | Not built: the CLI runs only against the monolith database                                          |
| Translated copy to a second meeting participant | Not checked on production yet: needs a second real account                                          |
| Occasional 503 at the translate socket upgrade  | Seen once in three attempts after the cutover; the identity call's timeout is the suspect, unproven |

Design: [system-architecture.md](./system-architecture.md#services-and-sites) and
[microservices-and-k3s.md](./architecture/microservices-and-k3s.md). Operations:
[deployment-guide.md](./deployment-guide.md#production-on-k3s). Measurements:
[development-journey.md](./development-journey.md).

## Known gaps

Found by the 2026-10-05 docs audit and left open because each needs a decision or a
code change, not a doc edit.

- **Code comments that still carry old facts.** Docs were corrected, the comments were
  not (a docs-only pass): contrast figures in `packages/ui/src/tokens.ts` and
  `apps/web/src/design/contrast-floors.spec.ts`; the 1 MB limit in
  `narrow-body-limits.ts`; "three of four" mail purposes in `mail-sender.interface.ts`;
  the 0.38–0.58 "entirely below 0.50" line in `auto-attribution.ts`; the
  `docker-compose.prod.yml` header saying missing values expand to empty; the R2 boot
  warning in `apps/api/src/libs/common/bootstrap/create-service-app.ts` naming avatars only.
- **Speaker-attribution seed-perturbation minimum** — the architecture doc says 96/94
  exact, `auto-attribution.ts` says 90/89. Needs a re-run to settle.
- **Video meetings** — live without a flag; the two-network run (#208) and a
  multi-speaker load run are still open, see [Still open](#still-open).
