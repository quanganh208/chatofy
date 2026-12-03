# System Architecture

The architecture is split by topic into [`docs/architecture/`](./architecture/). This
page is the index: code comments and other docs cite `docs/system-architecture.md` by
name, so every section they mention is listed below with the file it now lives in.

| Topic                                                                          | Sections                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Contracts, Envelope and Languages](./architecture/contracts-and-languages.md) | Type Contract Standard · Response Envelope Architecture · Languages (what a turn decides, LID and audio-based detection, sidecar language reporting, legacy wire fields, several targets in one turn, deferred seams, the add-a-language checklist) |
| [AI Provider Abstraction](./architecture/ai-providers.md)                      | Speech backend routing · Speech gate · Per-turn speaker attribution · Meeting minutes · History search · Where conversation text lives · Conversation recordings                                                                                    |
| [Authentication](./architecture/authentication.md)                             | Tokens (access/refresh lifetimes, cookie session) · Guard registration · WebSocket auth · Google account linking · Registration · Mail · Test substrate · Avatar storage (and the R2 bucket layout)                                                 |
| [Data Flow](./architecture/data-flow.md)                                       | `POST /translate` pipeline · Streaming turn (`/ws/translate`) · Meeting speaker legs · Live mode on the same socket (retired) · AI context and hints · Account preferences · Standard request/response                                              |
| [Modules, Browser Extension and CI/CD](./architecture/modules-extension-ci.md) | API module organization · Browser extension path · CI/CD                                                                                                                                                                                            |
| [Teams and Shared Libraries](./architecture/teams-and-shared-libraries.md)     | Data model · Scoping invariant · Roles · Limits and locks · Invites · Workspace on web · Clients                                                                                                                                                    |
| [Credits and Billing](./architecture/credits-and-billing.md)                   | The unit and multipliers · Ledger, spend order and lease lifecycle · Payment rails and webhook rules · Owner CLI · Go-live checklist · Owner setup · Demo runbook                                                                                   |
| [Microservices on k3s](./architecture/microservices-and-k3s.md)                | Layout (`src/services`, `src/libs`) · The import rule · Internal contracts · Events · Database roles · The 2/12 fallback                                                                                                                            |

## Services and sites

Production runs as five API services plus web and the two speech sidecars, in one k3s
cluster across two sites joined over Tailscale. The diagram for the defence is
[architecture/microservices-defence-diagram.html](./architecture/microservices-defence-diagram.html).

| Service              | Site    | Owns                                                                  | Schema       |
| -------------------- | ------- | --------------------------------------------------------------------- | ------------ |
| identity             | cloud   | accounts, sign-in, tokens and their signing key, preferences, avatars | `identity`   |
| workspace            | cloud   | history, minutes, glossaries, AI Contexts, teams                      | `workspace`  |
| billing              | cloud   | the credit ledger, payments, webhooks, LLM usage rows                 | `billing`    |
| conference           | cloud   | meeting rooms and `/ws/conference`                                    | `conference` |
| realtime-translate   | on-prem | `POST /translate` and `/ws/translate`                                 | none         |
| web                  | cloud   | the Next.js app                                                       | none         |
| local-stt, local-tts | on-prem | speech recognition and synthesis                                      | none         |

- **Cloud** is an OCI A1 node (arm64, Singapore), the control plane. It also runs
  Postgres, Redis and the cloudflared connector.
- **On-prem** is the desktop (amd64), tainted so only the three speech-path pods land
  there. Speech stays on-prem because it needs the desktop's CPU, and realtime-translate
  sits beside it so audio never crosses the WAN twice.

**Ingress hairpin.** Every public request enters through Cloudflare and the cloud
node's connector, then Traefik. A `/ws/translate` socket therefore goes Cloudflare →
Singapore → desktop over Tailscale. Measured back to back against the single-process compose stack it replaced, this
path adds about 35 ms, and first audio was no slower overall.

## Channels

- **Sync: REST** with zod contracts, for the calls a request has to wait on: token
  keys and user lookups at identity, ledger leases at billing.
- **Async: Redis streams**, for what may arrive late: LLM usage rows to billing and
  session revokes to the socket services.

Where each is defined: [Microservices on k3s](./architecture/microservices-and-k3s.md).

**Why REST, and what was rejected.** Each option rests on an assumption and has a first
place it would break:

| Option | Assumes                                | Fails first on                                    |
| ------ | -------------------------------------- | ------------------------------------------------- |
| REST   | about ten low-volume internal calls    | chattiness inside a turn                          |
| gRPC   | a need for streaming or schema codegen | HTTP/2 through Traefik, and the upkeep of codegen |
| NATS   | many topics                            | one more stateful piece on a 4 OCPU / 24 GB node  |

REST's weak point is kept off the hot path: a turn takes a credit lease and settles it,
and does not call another service per frame. The two async flows reuse Redis, which
already holds the refresh tokens.

## Failure modes

| What fails                        | What users see                                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| WAN (Tailscale between the sites) | New translate sessions are refused. A running one ends after one more credit lease. A revoke reaches the desktop late. Everything on the cloud node keeps working. |
| Cloud node                        | Total outage. Accepted: it holds the database, the ingress and the control plane.                                                                                  |
| Desktop                           | `/ws/translate` is refused; sign-in, history, glossaries, teams, meetings and the web keep working.                                                                |

The desktop-off and WAN-blip cases were drilled on staging before the cutover. A 10 s
Tailscale drop did not end a live turn. The drill scripts were removed with staging; they
are at commit `31043529`.

Video meetings are on `main` and always loaded; the design and its open decisions are in
[`video-conferencing-architecture.md`](./video-conferencing-architecture.md), meeting
translation as built in
[`architecture/video-translation-audio-path.md`](./architecture/video-translation-audio-path.md),
and progress in [`project-roadmap.md`](./project-roadmap.md).

## Browser extension path

Moved to [Modules, Browser Extension and CI/CD → Browser extension path](./architecture/modules-extension-ci.md#browser-extension-path).

### Checklist: adding a language to the registry

Moved to [Contracts, Envelope and Languages → Checklist](./architecture/contracts-and-languages.md#checklist-adding-a-language-to-the-registry).
