# Modules, Browser Extension and CI/CD

Part of the [system architecture](../system-architecture.md).

## Module Organization

**API:**

The feature modules below live under the service that owns them,
`apps/api/src/services/<svc>/<module>/`, or under `apps/api/src/libs/` when
several services need them: `translate/` in realtime-translate; `conversations/`,
`minutes/`, `translation-contexts/`, `glossaries/` and `teams/` in workspace;
`auth/`, `users/` and `preferences/` in identity; credits in billing;
`conference/` in conference; `mail/`, `storage/`, `redis/`, `health/` and the
provider registry in `libs`. How the services are cut and what keeps them apart:
[Microservices on k3s](./microservices-and-k3s.md).

- `libs/common/` — shared interceptors, filters, middleware, config, bootstrap, exceptions, Swagger setup, types; the global `JwtAuthGuard` and `@Public()` are in `libs/auth-guard/`
- feature modules:
  - `translate/` — `POST /translate` and `/ws/translate` (voice translation between registered languages; REST behind the global `JwtAuthGuard`, WS checked at upgrade by `ws-auth.ts`)
    - `translate.controller.ts` — HTTP handler
    - `translate.gateway.ts` — WebSocket transport: validates against the shared contract, delegates
    - `services/pipeline-translator.service.ts` — `transcribeAndTranslate()` + `synthesize()`; `translateTurn()` composes them for REST
    - `services/translation-session.service.ts` — Per-connection entrypoint for the WS path: opens, feeds, ends and abandons turns
    - `session/` — the objects that entrypoint drives. `turn-session.ts` holds one turn's state and the rules that can refuse a frame, `turn-audio.ts` owns its buffer and everything derived from the sample rate, `event-channel.ts` is the only place an outbound event is serialized. Also `session-registry`, `turn-speculation`, `turn-timeline`, `live-preview`, `outbound-audio-framer`, `translation-model-policy`, `stream-socket`
    - `services/turn-metrics.recorder.ts` — One log line of stage timings per streamed turn (the JSONL file sink, formerly opt-in via `TURN_METRICS_PATH`, was removed)
    - `audio/wav-codec.ts` — PCM16 ↔ WAV, needed at both ends of the WS path (see [Data Flow](./data-flow.md))
    - `audio/clause-splitter.ts` — Splits a translation into clause-level synthesis units
    - `providers/ai-providers.factory.ts` — Resolves provider trio from registry by kind, memoized per backend selection
    - `providers/register-default-providers.ts` — Composition root: registers concrete providers to registry at module init (STT/TTS/translation/realtime/speakerEmbedding **and `summarization`**)
  - `conversations/` — `PUT/GET/PATCH/DELETE /conversations/:conversationId` (PATCH renames: the owner's title, which the background titler never overwrites), `GET /conversations`, and `PUT/GET /conversations/:conversationId/audio` (the stored transcript, owner-scoped, cursor-paged, searchable, plus its recording)
    - `conversations.controller.ts` — HTTP handlers; the write and the list are throttled, and the path param is uuid-validated so an oversized id is a 400 rather than a btree-index 500
    - `stores/prisma-conversation.store.ts` — owner-scoped by `(ownerId, clientId)` on every query; a save replaces the turns under `Serializable` with a bounded retry, because two overlapping saves would otherwise collide on the positional unique
  - `minutes/` — `POST/GET /conversations/:conversationId/minutes` (LLM meeting minutes: summary, key points, decisions, action items over a STORED conversation)
    - `minutes.controller.ts` — HTTP handlers; POST generates + overwrites, GET reads (404 when none). Throttled, because generation is a ~4000:1 cost amplifier
    - `minutes.service.ts` — Loads the stored turns through `CONVERSATION_STORE` (404 before any provider call), builds the `Label: text` transcript from `displayText ?? sourceText`, `resolveOnly('summarization')`, maps the model draft onto the stored `MeetingMinutes` (mints action-item ids + timestamp), persists a `failed` record — in its own try/catch — before rethrowing a provider error
    - `interfaces/minutes-store.interface.ts` + `stores/prisma-minutes.store.ts` — the store seam, now bound unconditionally; the interface is what a test substitutes
  - `translation-contexts/` — `GET /translation-contexts`, `PUT/DELETE /translation-contexts/:contextId` (the saved personal AI Context library, unpaged because it is bounded at `CONTEXT_LIMITS.MAX_CONTEXTS_PER_OWNER`)
    - `translation-contexts.controller.ts` — HTTP handlers, all four throttled (the list, `/available`, the save and the delete); the path param is uuid-validated so an oversized id is a 400 rather than a btree-index 500. The owner is always `req.auth!.userId`, never a path or body field
    - `translation-contexts.service.ts` — the per-owner ceiling, which is the one rule no constraint can express: "at most N rows per owner" is a COUNT. Counts first and refuses a CREATE past the ceiling, never a replace — refusing a replace would make a full library permanently uneditable
    - `team-translation-contexts.controller.ts` — the same routes under `/teams/:teamId/translation-contexts`; `GET /translation-contexts/available` (in `translation-contexts.controller.ts`) returns the personal list and one list per team, for the web picker
    - `stores/prisma-translation-context.store.ts` — every query's `where` comes from `scopeWhere(scope)` (`common/library-scope/library-scope.ts`), whose personal form also requires `teamId: null`; a save replaces the glossary under `Serializable` with a bounded retry, mirroring the conversation-turn replace
    - The store token is deliberately NOT exported: nothing else injects it, because the client resolves a context into hints itself (see [AI Context](./data-flow.md#ai-context-and-the-path-a-hint-takes-to-the-prompt))
  - `teams/` — teams, members and invites (`/teams/*`, `/team-invites/*`). `team-access.service.ts` is the one membership check and the only place a team scope is minted; `glossaries/team-glossaries.controller.ts` and `translation-contexts/team-translation-contexts.controller.ts` serve the shared libraries through it. See [Teams and Shared Libraries](./teams-and-shared-libraries.md)
  - `auth/` — Identity authority: argon2 password hashing, `JwtAuthAdapter` signing and verifying the API's own access tokens, refresh rotation and revocation, register/verify/login/Google/me/avatar, and password reset. See [Authentication](./authentication.md)
  - `mail/` — One transport interface and three senders (SMTP, console, noop), all wrapped by `GuardedMailSender` for cooldown and budget. `mail-sender.interface.ts` is the single place a subject or body is composed, keyed purpose-first and locale-second so a purpose added in one language only fails `tsc`
  - `storage/` — `AVATAR_STORAGE` and `CONVERSATION_AUDIO_STORAGE`, two seams each with an R2 implementation and a disabled one, chosen at module construction from the same configuration. Also the shared image validator (`avatar-image.ts`), the recording sniffer and key builder (`conversation-audio.ts`), and the Google picture importer. See [Avatar storage](./authentication.md#avatar-storage) and [Conversation recordings](./ai-providers.md#conversation-recordings-and-the-access-boundary-they-do-not-have)
  - `users/` — `PrismaUserRepository` and `toUserContract`, which composes `avatarUrl` from the stored key
  - `redis/` — `REDIS_CLIENT` only, imported by `AuthModule` and nowhere else: refresh-token families are its sole consumer
  - `conference/` — Video meetings, always imported; the API refuses to boot without the Cloudflare Realtime app id and secret. Rooms are created only by `POST /conference`; the gateway never creates one. See [video-conferencing-v2-synthesis.md](./video-conferencing-v2-synthesis.md)
    - `conference.controller.ts` / `conference.service.ts` — REST create, list (caller-scoped), get and end; ending a room closes its live call
    - `conference.gateway.ts` — `/ws/conference` signaling: join, media publish/subscribe/renegotiate, translation broadcast, chat. Upgrade auth via `ws-auth.ts`; errors reply `{ error: <code> }` on the same event
    - `cloudflare-realtime.client.ts`, `conference-sfu-signaling.service.ts`, `sfu-session-queue.ts` — meeting media on Cloudflare Realtime SFU: the HTTPS client holding the app secret, one publish and one subscribe SFU session per participant, and one queue per session, since the SFU refuses overlapping changes. ICE servers per join come from `conference-sfu-ice-servers.ts`; room membership stays in `conference-room-registry.service.ts`. See [video-network-path.md](./video-network-path.md)
    - `services/` — translation relay and routing (subtitles to other-language peers, audio to same-language peers), translated chat, and persistence of participants, final turns and messages. See [video-translation-audio-path.md](./video-translation-audio-path.md)
  - `health/`, `meta/` — `GET /health` (the deploy smoke's probe) and `GET /`

**Web:**

Three route groups, absent from the URL and each owning its chrome: `(marketing)` a
public header and footer, `(auth)` a frame with no navigation and no sign-out, `(app)` a
collapsible sidebar and a thin topbar. A layout applies by file-tree ancestry rather than
by URL — which is how the two lab routes under `/translate` took a plain frame of their
own while `/translate` itself took the product chrome, until both were deleted and the
frame with them.

- `src/i18n/` — Locale resolution. `server.ts` reads the cookie, then negotiates from
  `Accept-Language`, then falls back; `provider.tsx` hands the resolved value down. The
  locale is never resolved in the browser: it is the text content of the whole tree, so a
  client resolution means the server renders one language and hydration renders the other
- `src/components/layout/` — the chrome. `app-chrome.tsx` decides sidebar collapse from
  the route; `app-topbar.tsx` holds the breadcrumb, whose last crumb is the page's `<h1>`. A page adds
  to it only through `chrome-slots.tsx`: `TopbarCrumb` appends a crumb (a conversation's or
  glossary's name) and `TopbarActions` portals the page's actions into the bar's right side.
  Locale and theme moved to Settings › General. The Settings dialog
  (`src/components/settings/settings-dialog.tsx`) is mounted once here, in `app-chrome.tsx`
- `app/(app)/translate/one-way/page.tsx` and `two-way/page.tsx` — The translator, under the app chrome. Bare `/translate` is no page: a config redirect in `next.config.ts` (`TRANSLATE_ENTRY_REDIRECT`) sends it, query kept, to one-way before anything renders. Reads the stored settings (`useTranslateSettings`; every consumer on the screen takes them as props — its other caller is the Translation tab of the Settings dialog, which hands one copy to its defaults and audio sections; the owners stay in step through a window event in `src/hooks/use-translate-settings.ts`) and mounts `CascadePanel`
  - `src/hooks/use-streaming-translate.ts` — Binds the streaming conversation to React state and supplies the browser APIs; holds no lifetime of its own
  - `ConversationSession` (`packages/realtime-client/src/conversation/conversation-session.ts`) — Owns one hands-free conversation: microphone, worklet, socket, capture pump and playback, with its dependencies injected so a node test can drive a whole conversation without a browser
  - `packages/realtime-client/src/audio/` — `capture-pump` (the turn-taking policy), `speech-gate`, `ordered-playback`, `pcm-playback-queue`, `pcm-resampler`, `microphone-graph`
  - `src/components/translate/` — Presentational pieces: `cascade-panel` (the screen), `panel-headers`, `transcript-panes`, `conversation-transcript`, and two settings groups that are each a panel plus the popover that opens it — `display-settings-*` from the gear in the dock, `voice-settings-*` from the speaker beside each language picker (in the topbar from `md`, in the pane header below it)
  - `src/hooks/use-available-translation-contexts.ts` — the translate picker's list, every scope grouped, from `GET /translation-contexts/available`; not tied to the active workspace
  - `src/hooks/use-translation-contexts.ts` — the AI Context library of the active workspace, plus `resolveContext` (a stored id against the fetched list) and `toHints` (a context as the wire's hints, `undefined` when nothing is selected). One GET per mount rather than a module cache, because unlike the voice catalog this list is a property of the USER and the editor changes it while they are looking at it
  - `src/components/settings/ai-context-section.tsx` — the library and its editor in Settings › AI Context. The editor stays INLINE rather than in a `Dialog`: it is a long authoring form of up to 100 terms, and `design/surface-count.ts` queries `document.body`, so a portalled editor would count as a surface
  - `src/components/translate/context-picker.tsx` — a `Select`, so it spends no accent; renders nothing at all for an empty library, mirroring `VoicePicker`, which is what leaves every existing accent-budget row unchanged
- The output voice is chosen by gender (`voiceGenderSchema` in `@chatofy/types`), which is the only selector that means the same thing to both backends. A caller may also name a concrete voice, but only with an opaque token discovered at runtime from `GET /translate/voices` — never one a client hardcodes, and an unrecognised token falls back to the gender voice rather than failing the turn

**Clients:**

- Web consumes `@chatofy/api-client`. Mobile does not depend on it yet; when it needs an HTTP client it consumes the same package, not a per-app implementation
- The realtime socket lives in `@chatofy/realtime-client`, shared by `apps/web` and
  `apps/extension`. It was extracted from `apps/web` rather than copied: the reason
  is recorded one level down in `SpeechGate.push()`, which returns `isSpeech` so
  `CapturePump` cannot re-derive the threshold, because "two copies of the threshold
  would drift". Two copies of the whole turn-taking policy drift the same way. When
  mobile needs it, it consumes the same package — not a rebuilt WebSocket
  abstraction. A pair of scaffold files that tried the latter was removed unused.

---

## Browser extension path

`apps/extension` translates a browser meeting in **both directions**, and it is the
one surface where capture never stops.

```
service worker ──getMediaStreamId(tabId)──► offscreen document
      ▲                                          │
      │ chrome.runtime message                   ├─ INBOUND: tab → CapturePump(continuous)
      │                                          │           → TurnPipeline → WS /ws/translate
content script (closed Shadow DOM overlay)       │           → OrderedPlayback → destination
      │                                          ├─ GainNode(original) ── duck
      ├──── transcript ◄────────────────────────┤─ separate mic → EchoMonitor
      │                                          └─ OUTBOUND: gated mic → second session
      │                                                      → PagePlaybackSink
      ▼
page world (registered only while outbound is on)
      └─ getUserMedia patched: mic → duck ─┐
                base64 PCM ─► scheduler ───┴─► MediaStreamDestination ─► the meeting
```

**Two legs, two sessions, one context.** A meeting has two legs — inbound (the meeting's audio, translated for the user) and outbound (the user's microphone, translated for the meeting). Each leg is a
`ConversationSession` differing in four things — its input stream, which way it
translates, how many turns it keeps open, and where its audio goes. Everything else,
which is the whole turn-taking configuration, is shared through
`src/language-pair-session.ts` so the two cannot drift.

**The cascade only, behind one interface.** `createLanguagePairSession` returns a
`ConversationSession`; the live backend it could once return is deleted, and a stored
`live` mode reads back as cascade. `MeetingCapture` drives each leg through `LegRunner`,
so the ducking, the microphone gate, the echo monitor and the teardown ordering are
written once. Every piece of state the two legs touch is
either explicitly shared or explicitly split in two: a single flag written by both is
not a tidier version of two flags, it is the outbound turn draining mid-inbound-sentence
and reopening the microphone into our own loudspeaker.

**One AI Context, both legs, resolved once.** `entrypoints/offscreen/main.ts`
supplies `loadContextHints`, which `MeetingCapture` calls ONCE at the start of a
capture and threads as the SAME object into both `inbound.start` and
`outbound.start`. That is the case language-keyed entries exist for: two
concurrent sessions running on reversed language pairs off one settings object, where
a role-keyed pair would be applied backwards in one of them with nothing on
screen to say so. `src/translation-contexts.ts` never throws — a network failure,
an expired session or an unparseable response all read back as an empty list with
a message — so a context can never prevent a meeting from starting. It reads the personal
`GET /translation-contexts` only, so a team context selected on web resolves to none
here. The extension's Settings page has a picker and no editor
(`src/pages/settings-context-row.tsx`): authoring stays on web, where the editor
already is, rather than becoming a second one to keep in step. The row links to it.

**What the extension shares with the account, and what it keeps on the device.**

- _Interface language_ is the account's `User.locale`. `GET /auth/me` (on token verify
  and after web sign-in) and the Settings › Appearance picker (`PATCH /auth/me`) write it
  to `chrome.storage.local['chatofy.locale']` (`src/account-locale.ts`); sign-out clears it
  and the extension falls back to the browser's language. Every context loads it before its
  first render — pages through `mountPage`, the popup in `main.tsx`, the content script
  before mounting, the worker at start — and the offscreen document, which has no storage,
  is handed it in `begin`. A change reloads open pages and remounts the overlay once it is
  not capturing; the update page never reloads mid-run.
- _Language pair_ is two things. The account's `pairs.extension` is the default — edited
  in Settings › Translation and the welcome page, and on a first run the pair
  `defaultUserPreferences(locale)` gives the interface language (`src/speaker-languages.ts:111`).
  Each call room's own pair is per device, in `chrome.storage.local['chatofy.roomLanguages']`
  (`src/room-language-memory.ts`: keyed by meeting code or call id, never sent to the server,
  entries dropped after 90 days and past 200 rooms). The room's pair wins in that room only:
  a pick in the popup (`roomPair`), the panel or the mismatch hint's Switch (`callPair`) is
  remembered for the room and the panel's reopens a running capture on it, and the account is
  written only when the page names no room. Only a pick is remembered, never a start: a room
  nobody picked for keeps following the account's pair, so a Settings change reaches it. Every
  write goes through the worker's one queue (`rememberRoomPair`), so two rooms picked at once
  both survive. A capture carries its pair with the start (`src/call-language-pair.ts`,
  `startPairOf`); the popup sends one only when it is a pick or the room's memory it has read,
  and otherwise leaves the worker to read the room. The panel reads its room off the page's
  current URL, not the one it mounted on (`followRoomPair`). Only the meeting leg asks for the
  server's `server.language.mismatch` hint (`languageMismatchHint`, `src/meeting-capture.ts:434`);
  the panel offers it as Switch or Dismiss and never acts on it alone.
- _Voice per language_ is `voices[language]` in the account's preferences, edited in
  Settings › Audio (speak, named voice from `GET /translate/voices`, speed, volume, and a
  sample from `POST /translate/voices/preview`) and in the overlay's quick settings panel.
  A change patches only `voices[that language]`. Mid-call it reaches the offscreen document
  as a `voice` message with no reopen: speak, voice and speed apply to the next turn through
  `ConversationSession.reconfigure`; volume ramps a `GainNode` after the local playback
  queue at once. With speak off nothing is synthesized and the meeting is never ducked.
  The outbound leg speaks with `voices[outbound language]` (shown in Settings while
  outbound is on, voice and speed only) and is always relayed at full volume.
- _Display_ (text size, translation only, speaker labels, timestamps, order, background
  opacity) lives only in `chrome.storage.local['chatofy.overlayDisplay']`
  (`src/overlay-display.ts`), set in Settings › Display and by A−/A+ in the overlay; the
  overlay follows `storage.onChanged`. Opacity floors at 0.82, where muted text still
  holds 4.5:1.
- _Web-only features_ (AI Context authoring, glossary, history, team, billing, profile)
  are links, never copies: Settings › On the web, the context row, Top up, and the
  popup's Web app link (`src/web-links.ts`, on `WEB_BASE_URL`).

**The offscreen document reads no storage; the worker answers for it.** An offscreen
document gets `chrome.runtime` and nothing else, so `chrome.storage` is `undefined`
there. The capture's token and its context hints are therefore asked of the worker
(`capture.token`, `capture.hints`; offscreen half `src/offscreen-worker-requests.ts`,
worker half `src/offscreen-request-handler.ts`), which refuses any sender with a tab,
so a content script on a meeting page is never handed the bearer token. A spec fails
if the offscreen entry, or anything it imports directly, reads storage again.

**The manifest grants the API's own host.** The API answers CORS for the web origin
only, and an extension's origin cannot be listed in advance, so the popup, the extension
pages, the worker and the offscreen document reach it through a host permission instead. `wxt.config.ts` derives
it from `WXT_API_BASE_URL` (`src/api-host-permission.ts`) inside the function form of
`manifest`, which WXT evaluates after loading its env files, so the grant always names
the host the bundle was compiled against.

The two are **not symmetric on failure**, deliberately. Losing the outbound leg
costs the ability to be understood; losing the inbound one means the capture is
translating nothing, so it ends the capture rather than leaving a recording indicator
lit over a dead pipeline.

**The outgoing microphone can only be reached from the page.** A `MediaStream` cannot
cross from the offscreen document into a tab, so the user's translated speech travels
as base64 PCM through the worker and into a script running in the meeting page's own
world, which wraps `getUserMedia` and hands the meeting client a track fed by a graph
the extension owns. That script is registered at runtime and only while the feature is
on — declared in the manifest it would replace the microphone of every user who
installs the extension and let all three sites fingerprint them.

**That world cannot hold a secret**, and it is measured rather than assumed. An earlier
design transferred a `MessagePort` there at `document_start`, reasoning that no page
script had run yet; `apps/extension/e2e/run.mjs` showed a script in the page's own
`<head>` receiving both the message and the port, because `window.postMessage` queues a
task rather than delivering synchronously. So: nothing confidential is sent there,
nothing it reports is trusted, turn order and lifetime are decided in the offscreen
document, and whether a tab carries the patch is answered by the worker asking Chrome
through `executeScript` rather than by the page claiming it. The privacy control is not
the channel — it is that capture stops entirely while the meeting client is muted.

**Why listening THROUGH playback is safe here by construction.** On web and mobile
the loop can only be ruled out per device, and the reason is acoustic, not
architectural: one device with one loudspeaker means the microphone can hear the
translation and the app translates itself in a loop. In the extension, input is the tab and output is an
offscreen document that is not in the tab's audio graph, so translated audio cannot be
re-captured. The digital loop is gone by construction.

**Half-duplex is no longer the same thing as capture stopping.** They used to be one
setting and are now three, because fusing them cost both of the things each was for:
`continuous` decides only whether a turn ending returns the pump to listening;
`fullDuplex` decides only whether the microphone is honoured while our own audio is
audible; and the echo count runs in every mode. Web now runs continuous **and** full
duplex: capture does not stop for the turn cycle, and input is not discarded while our
translation sounds either, so someone may talk over the playback and be heard.

Whether that second part is safe is an acoustic question about the machine, not about
the code, and it was answered for the machine this runs on rather than by a build
flag — see [`development-journey.md`](../development-journey.md#10-outstanding-work) item 1 for what that verification did
and did not establish. What remains on screen in place of a flag is the echo counter,
which appears beside the level meter the moment it leaves zero: a device where the
loudspeaker does reach the microphone says so there, and then in a transcript filling
with the app's own voice. Half duplex is still the library default, so a client on an
unverified device can turn it off; web is the one that hard-codes it on.

The signal the microphone gate keys on is `PlaybackSink.isPlaying` — audible now —
and never `OrderedPlayback.isBusy`, which is true from the moment a turn OPENS, i.e.
when someone starts talking. A gate keyed on the latter holds the microphone shut for
as long as any turn is in flight and passes every test in a quiet room; see
`apps/extension/src/sounding-sink.ts` for the same conclusion reached independently.

**What that does not fix, and is measured rather than claimed.** The user's own
microphone is still open and the meeting client is still transmitting it. Meet's echo
canceller takes its reference from Meet's own output inside the tab, and the
offscreen document is a different output that reference knows nothing about. Played
through a loudspeaker, the translation reaches everyone in the meeting, and there is a
second-order path — their speaker plays it, their microphone hears it, it returns to
this tab and is translated again. This is not fixable from an extension.
`src/echo-monitor.ts` counts it so the constraint can be stated with a number beside
it; `benchmarks/realtime/analyze-continuous.mjs` reports the count.

**Ducking is free, and its input is not obvious.** Capturing a tab mutes it for the
user, so the extension must play the original back — which means the original
necessarily passes through an `AudioContext` the extension owns, and a `GainNode`
there is the whole mechanism. It follows `OrderedPlayback.isBusy`, which counts turns
still waiting, rather than "is a sample playing": with a growing backlog the latter is
permanently true and the meeting would stay ducked for the whole call. It engages only while the inbound voice speaks: with speak off a turn opens
with nothing to hear, so ducking on it would lower the meeting for nothing.

**Turn segmentation.** Nobody in a meeting leaves 500ms of silence for tens of
seconds, so silence alone cannot end a turn. `SpeechGate` takes a length ceiling and
cuts by looking forward — it arms `cutLookaheadMs` (1500ms by default) before the
ceiling and ends the turn at the first pause of at least 100ms, falling back to a hard
cut. A single quiet block is not enough: connected speech dips below the threshold
between syllables, and cutting there split words in production. Arming is also when
`onProbableEnd` fires, because a forced cut never reaches the silence that would
otherwise buy the head start. In continuous mode the pause a cut lands in goes with
the turn being cut, and the next turn opens on 40ms of speech instead of the usual
120ms confirmation — the speaker is still talking, and waiting for an unbroken 120ms
of syllables dropped audio after the cut. 40ms rather than one block, because once
the lookahead is armed a speaker who really stops is cut too, and a click right after
that must not open a turn.

The 120ms confirmation itself counts speech across dips shorter than 100ms, and resets
only on a longer quiet. Vietnamese read speech has 85–110ms syllables with 40–85ms dips
between them, so counting only unbroken speech confirmed on the third syllable, past
the 320ms pre-roll. "Hàn Quốc từng…" reached the server as "Quốc từng…". The count must
also contain one unbroken run of at least 70ms. Without it, a train of 20–40ms key clicks
would add up to a turn. For the same reason, in continuous mode what a hangover held
(unsent) becomes the next turn's pre-roll instead of being dropped, so a word begun
softly inside the hangover keeps its onset. An interrupted turn's held audio is
dropped, because the next turn opens only after our playback ends.

**Starting it where there is no toolbar.** Facebook opens a call in a `type: "popup"`
window: no tab strip, no extension icon, so the popup cannot be the way capture starts
there. And `tabCapture.getMediaStreamId` requires the extension to have been invoked on
that specific tab — Chrome grants that for an action click, a context-menu item, a
`commands` shortcut, or an omnibox suggestion, and for nothing else. A button drawn by
the content script is a click on the page, not an invocation. So the extension ships a
shortcut (`Alt+Shift+C` by default) and a context-menu item, both routed to one
`toggleCaptureFor` in the worker. The grant then survives until the tab navigates,
which is what lets the overlay's own Start/Stop button work for the rest of the call.
`desktopCapture` would avoid the grant entirely and was rejected: it leaves the tab
playing its own audio, and ducking depends on that audio passing through the
extension's `AudioContext`.

**Consent surface.** The overlay carries a capture indicator with no dismiss control,
shown for as long as capture runs: a chip with the elapsed time in the panel's title bar,
which never scrolls, and the red pill when collapsed. The recording notice is the first
step of the welcome page, which opens on install (`entrypoints/welcome/`), and the popup
offers no Start until it is acknowledged and there is an account (`canStart`). Both
read one record, `src/setup-progress.ts`, so finishing a step on the page is what
unlocks Start in the popup. The popup withholding Start is not the gate: the worker's
`startCapture` refuses every route — shortcut, context menu, the overlay's Start and a
settings reopen — until the notice is read, failing closed on a storage error, and opens
the welcome page at the notice instead (`src/recording-notice-refusal.ts`). Other participants are not
told by their own client, so the person running the extension is the only one who can
know.

The overlay is a collapsed pill until capture starts; expanded, it is a floating panel
the reader drags and resizes, remembered per site host and clamped back into the viewport
before every draw (`src/overlay-position.ts`), so no saved position can carry the
indicator off screen. `src/site-enablement.ts` lets the user switch Chatofy off
globally or per platform. Off means the extension
does not act there at all: the content script removes the overlay from the page
rather than hiding it, `refreshMenuTitle` withholds the context-menu item by
rebuilding `documentUrlPatterns`, and `startCapture` refuses.

That gate sits in `startCapture` and not in `toggleCaptureFor`, which is the
non-obvious part. `toggleCaptureFor` serves the shortcut and the context menu, but
the popup's `start` message and the settings handler's reopen both call
`startCapture` directly — a check upstream of it left both able to record on a
platform that had been switched off.

**No preference can take down a running indicator.** Switching off a platform
being captured makes the worker STOP that capture, and `mayUnmountOverlay` keeps
the overlay mounted until the render reporting the stop arrives. Unmounting first
would leave a live recording with nothing on screen saying so for as long as the
two contexts took to agree. Both halves are pure functions in
`src/site-enablement.ts`, which is where their tests are.

Not in scope: Zoom's desktop app (not a tab, so not capturable — the popup says so), diarization,
and any language the registry does not hold yet (today it holds vi, en and zh).

---

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`, workflow name `CI`) on pushes and pull
requests to `main`. The workflow file owns the job list and each job's rationale;
in outline:

- Lint (fails when the scripts' `--fix` had to change a tracked file) and typecheck
  (`pnpm turbo run typecheck` catches schema ↔ usage drift)
- Test — `pnpm turbo run test` (unit suites only; see below) plus the root
  `scripts/*.test.mjs`
- Build — `pnpm turbo run build` (mobile has no build script), `verify:build` over
  the artifacts, then a smoke that boots the built web server and requires a 307
  from the route guard on `/translate`. Needs `AUTH_SECRET`: `next build` prerenders
  `/login`, which reads the server-only config. The placeholder there signs nothing —
  the schema stays strict so a real deployment cannot fall back to a default signing
  secret
- API e2e, in two jobs
- Extension e2e (Playwright)
- Display ITN gates, TTS and STT sidecar unit tests (model-free), and realtime replay
  suites over synthesized fixtures that fail rather than skip when absent
- Supply chain (`pnpm audit --audit-level=high`, plus a one-React-per-bundle check)

**Why some jobs show as skipped on a PR.** A `Detect changes` job classifies the PR's
diff and each job above skips, through its own `if:`, when the diff provably cannot
reach it — a docs-only PR runs none of them, a web-only PR does not wait on Chromium.
It is job-level and never a workflow-level `paths` filter: every job name is a required
check, a skipped job satisfies one and a workflow that never starts leaves it pending,
and on `main` `deploy.yml` would never see a run. It fails open — an unmapped path,
a crash, or anything but an explicit `false` runs the job — and every push to `main`
runs every job. A spec that starts reading a file outside its own package must add
that path to the lane it runs in, in `scripts/ci-changed-jobs.mjs`.

**Main going red is watched, not just gated.** Branch protection gates what enters
`main` but cannot see a merge commit that fails afterwards.
`.github/workflows/main-failure-alert.yml` follows CI on `main` via `workflow_run`,
opens (or comments on) one `main CI is red` issue on failure or timeout, and closes
it when `main` is green again. Like `deploy.yml`, it matches CI by its `name:`, so
renaming the CI workflow silently stops both.

**Why supply chain is not simply "zero high advisories".** Two entries in
`pnpm-workspace.yaml`'s `auditConfig.ignoreGhsas` are suppressed, because
neither has a patched version in existence — the newest release is itself the
vulnerable range — so no override floor can answer them and the job would fail
on every branch. Add an entry only for an advisory a human has decided is
acceptable; the list does not prune itself, so each carries the condition that
clears it. The command is unchanged and still fails on the next high that is
not on the list.

**Why the api e2e suites get their own jobs.** `pnpm turbo run test` reaches api's
`test` script, whose vitest config includes only `src/**/*.spec.ts` — so nothing
under `apps/api/test/` had ever run in CI, which is exactly where enforcement is
proved. `api-e2e` runs
the fast suites on an in-memory user repository (with a Redis service, because
login mints a refresh family); `api-e2e-db` brings up Postgres and Redis service
containers, applies migrations, checks the migration chain against
`schema.prisma` for drift, and runs every `*.db-e2e-spec.ts` suite. They are split
so the fast ones are not held behind a database.

`api-e2e-db` also builds the four per-service schemas (`apps/api/prisma/<svc>/`)
the split deployment will migrate:

1. In a second database, `deploy/db-split/01-roles-and-schemas.sql` makes the roles and schemas.
2. Each service's chain applies as its own role, and is diffed against its schema.
3. `scripts/check-service-schemas-match-monolith.mts` proves the four still describe exactly the monolith. It compares the model blocks, then the two databases' columns, indexes, constraints and extensions; column order is ignored.
4. In a third database built by the monolith chain and seeded with a row, it rehearses the cutover's data move (below):
   - a split that fails must leave the database untouched;
   - a second split must refuse;
   - the monolith chain must refuse to deploy over the result;
   - each service marks its baseline applied as its own role, then `migrate status` must be clean and the drift check must pass again.

Production has run on the four per-service chains since the cutover. The monolith chain is kept, with its drift check, until the rollback window closes, because the compose rollback store is built from it.

**Moving the data at cutover.** `deploy/db-split/split-database.sh <admin-url>` (the four `<SVC>_SVC_PASSWORD` variables set, the application stopped) runs `01-roles-and-schemas.sql` through `04-verify.sql` in one transaction. A failed check therefore undoes the whole split.

- **02** records each table's row count and destination in the admin-only `db_split` schema, then moves the 27 tables with `ALTER TABLE ... SET SCHEMA`, a catalog change that copies no data. It stops in these cases:
  - `public` holds an object no service owns: a table, view, sequence, type or function;
  - a table is missing;
  - the database is not at the head of the monolith chain this checkout ships;
  - the database was already split;
  - it was run outside the script's transaction.
- **03** makes each service role the owner of its tables, because one role both migrates and runs. It moves the monolith's `_prisma_migrations` into `db_split` and leaves in `public` a history holding one unfinished migration. Prisma refuses to deploy over that (P3009), so a deploy or rollback that still runs the monolith chain fails, instead of building 27 empty tables in `public`.
- **04** only reads, so it can be rerun alone until the services start writing. It checks:
  - every table is in its schema, owned by its role, and holds the counted rows, read as that role;
  - `public` holds no table except that blocking history;
  - no foreign key crosses schemas;
  - each schema is owned by its role and granted to nobody else;
  - all 12 cross-role reads are refused.

**Scrubbing a staging restore.** Staging runs on a restored production dump, scrubbed before the split and before any service starts. The restore and scrub run in this order:

1. Create the empty database.
2. Mark it: `COMMENT ON DATABASE <db> IS 'chatofy-staging-restore'`.
3. `pg_restore --no-owner -d <db> <dump>`, without `--create`, which would replace the database and its comment.
4. Run `deploy/db-split/scrub-staging-pii.sh <admin-url>`.

The runner runs `scrub-staging-pii.sql` on the monolith-shaped `public` schema as its own transaction, then `VACUUM (FULL, ANALYZE)` on the scrubbed tables outside it, so dead row versions and planner statistics keep no original value. (`pg_restore` cannot carry another file into its transaction, and nothing reads the restore until the services start.)

- **The marker is the authoritative guard.** Production's database carries no such comment and a dump restored without `--create` brings none, so the SQL refuses an unmarked database however the connection was made. It also refuses while another client is connected to the database, outside a transaction, when `-v scrub_database` does not name the connected database, and after a split.
- **The runner's checks come first and are a convenience.** It drops every `PG*` variable except `PGPASSWORD`, so neither the environment nor a service file can redirect libpq. It accepts only `postgresql://[user[:password]@]host:port/db` with a decimal port and no query string, and refuses port 5433 (compared as a number, so `05433` counts), the host `postgres` (bare or as `postgres.<network>`) and any host containing `prod`.
- **Accounts.** Emails become `user-<id>@scrubbed.invalid` (invites `invite-<id>@…`). Names, Google subjects, avatar keys and recording keys become null, and invite token hashes match no token. Every password hash becomes `scrubbed:no-password`. Argon2 cannot parse it, so `PasswordHasher.verify` returns no match and login answers its usual 401. It is not null, so Google sign-in never auto-links a restored row. No restored account can sign in; testers register fresh accounts.
- **Content.** What people wrote or said becomes lorem ipsum of the same length: transcripts, translations, minutes and their action items (due dates included), conference turns and chat, glossaries, AI Contexts, titles, team and speaker names, and payment notes. JSON keeps its shape.
- **Payments.** Provider ids (Polar/SePay subscriptions, orders, webhook events, grant references) become `scrubbed:<row id>`, and SePay order codes become null. Ledger keys built from a provider id become `scrubbed:<id>` with their `#` part suffix kept, because the usage report groups by the part before `#`. Ledger reasons the code wrote (`overshoot_uncovered`, `polar …`, `sepay <plan>`) stay; an owner's free text is scrubbed. Free-month and promo keys stay.
- **What stays.** Ids, timestamps, settings and credit amounts, so row counts and the ledger still add up. A second run changes nothing.
- **Checks.** The run raises if a scrubbed column still holds an unscrubbed value. It also raises if `public` has a column whose type is not a number, boolean, date, timestamp, enum or uuid and that the file neither scrubs nor lists as kept. The last statement prints the real-email count, which must be 0.
- **CI.** CI checks that an unmarked database is refused, then marks the split rehearsal's database and scrubs it twice before splitting it, so a migration that adds an unreviewed column fails there.

Each service then runs `prisma migrate resolve --applied 0_init_<svc>` with its own config. A dump taken after the split restores only after `01-roles-and-schemas.sql` has run, because the tables are owned by the service roles. Rehearsed on a copy of the production dump on 2026-11-30, the split took about 0.1 s, and `04` and `migrate status` passed for all four services. The drift check differed only in three extensions production has always carried and nothing uses (`pgcrypto`, `unaccent`, `uuid-ossp`; see the note in the init migration).

**Prisma clients at runtime.** Services moved off the shared `PrismaService` one at a time; all four have moved, and no server composition root builds it any more, the monolith's `AppModule` included. It survives only for the credits CLI's `User` lookup, which has no billing-owned source. The Postgres e2e suites seed and read rows through a whole-database client of their own (`test/utils/whole-database-client.ts`), opened and closed by each suite and never part of the app.

- A moved service injects its own generated client (`services/<svc>/prisma/<svc>-prisma.service.ts`), which knows only its own models. Each is built on `servicePrismaAdapter` (`libs/common/prisma/service-prisma-adapter.ts`).
- `AppModule` binds `DatabaseModeModule.forRoot('monolith')`, so in the monolith every client uses `DATABASE_URL` and the `public` schema. The env schema leaves `DATABASE_URL` optional, since a split deployment carries none; a monolith client refuses to be built without it (`requireMonolithDatabaseUrl`), which stops the boot.
- Unbound, a client is in split mode: it reads only `<SVC>_DATABASE_URL` and its own schema, and fails closed without it. Its connections also set `search_path` to that schema, because the client qualifies model queries but not raw SQL: an unqualified `"User"` would otherwise reach `public` whenever the role's default was missing. The value matches the role's own default in `deploy/db-split/01-roles-and-schemas.sql` (only workspace adds `public`, for `pg_trgm`; a spec compares the two). A split URL may not carry `?options=`, which pg would let override it. A connection pooler such as PgBouncer refuses or drops the `options` startup parameter, so behind one the role default is the only guard.
- The credits CLI is its own composition root, so it binds the monolith mode itself (`credits-cli.module.ts`): it is an operator tool for the monolith's database.
- The split identity and billing roots (`IdentityAppModule`, `BillingAppModule`) no longer open the shared `PrismaService` pool at all; `test/split-services.db-e2e-spec.ts` boots them on schemas built by each service's own migration chain (`test/utils/service-schema.ts`).
- Pool sizes are fixed per client in `POOL_SIZE` (`libs/common/prisma/pool-budget.ts`). At bootstrap `PoolBudgetCheck` sums the clients the application holds, and refuses to start past `max_connections` minus 10. The monolith holds the four service pools, 56 connections (`database pools: 56 of 90 connections (identity, workspace, conference, billing)` on a server with `max_connections` 100); the 20 of the shared client's `legacy` pool are opened only by the credits CLI.
- Suites without a database replace every client through `test/utils/database-client-stubs.ts`.
- The `api-image` job builds the production image and loads each service's client inside it: the clients are compiled into the build output, not `node_modules`, so a missing one would only fail at boot.

**Per-service images.** `apps/api/Dockerfile` takes `--build-arg SERVICE=<svc>` (identity, workspace, billing, conference, realtime-translate). Without it the build is the monolith image, file for file as before, which only `deploy.yml` and `docker-compose.prod.yml` still build, for the compose rollback store. A service image holds `dist/services/<svc>` (with its own generated client, if it owns a schema), `dist/libs`, the deployed `node_modules` and `package.json`, and runs `node $SERVICE_MAIN` (`dist/services/<svc>/main.js`). It leaves out the other services, `app.module`, the legacy `src/prisma`, the monolith's `.prisma` client and the credits CLI, which binds the monolith's database and runs from the monolith image.

- `src/services/service-image-import-closure.spec.ts` walks each service's runtime imports in source and fails on any that leave `services/<svc>` and `libs`, or that load the monolith's `@prisma/client`. Shared code a service needs therefore lives under `libs`; `serialization-retry` moved to `libs/common/prisma` for this reason.
- `apps/api/scripts/check-image-contents.sh <image> <svc>` checks a built image: only `<svc>` under `dist/services`, only its own generated client, the client loads, and the image's CMD run with no split configuration stops at `requireSplitEnv`'s refusal. `main.js` loads its whole module graph before that check, so the refusal proves every file it imports resolves inside the image. For identity it also hashes and verifies with `argon2`, the native dependency on the auth path.
- `.github/workflows/images.yml` builds each image on native `ubuntu-latest` (amd64) and `ubuntu-24.04-arm` (arm64) runners and checks it on both. A pull request builds without pushing, and only the image families its diff reaches (a `changes` job: API and migrate for `apps/api` and `deploy/db-split`, web for `apps/web`, all of them for the packages, the lockfile and the workflow). Every push to `main` builds everything, pushes each architecture by digest and publishes two-platform manifest lists (`scripts/publish-image-manifest.sh` asserts both platforms are listed). The speech sidecars `local-stt` and `local-tts` are built for amd64 only, tagged `<sha>`; a pull request rebuilds one only when its directory changed. `deploy-k8s.yml` deploys these images to production; see [deployment-guide.md](../deployment-guide.md#per-service-rollouts-deploy-k8syml).

| Image                                                                                          | Tag                           | Built from                                                         | Checked by                                 |
| ---------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------ | ------------------------------------------ |
| `ghcr.io/<owner>/chatofy-<svc>` (identity, workspace, billing, conference, realtime-translate) | `<sha>`                       | `apps/api/Dockerfile`, `--build-arg SERVICE=<svc>`                 | `apps/api/scripts/check-image-contents.sh` |
| `ghcr.io/<owner>/chatofy-migrate`                                                              | `<sha>`                       | `apps/api/Dockerfile`, `--target migrate`                          | `apps/api/scripts/check-migrate-image.sh`  |
| `ghcr.io/<owner>/chatofy-web`                                                                  | `staging-<sha>`, `prod-<sha>` | `apps/web/Dockerfile`, the environment's API origin as a build arg | `apps/web/scripts/check-web-image.sh`      |

**Migrate image.** The Prisma CLI, `dotenv`, `@prisma/adapter-pg` and everything under `apps/api/prisma` (the monolith chain and the four service schemas, chains and configs), with no application code. The packages are copied out of the builder's frozen-lockfile install by `apps/api/scripts/collect-migrate-image-packages.mjs`, which walks pnpm's store from those three packages, so the CLI is the one the lockfile pins. It runs as the non-root `nestjs` user. The interface is `SERVICE` (one of the four schema-owning services) plus that service's `<SVC>_DATABASE_URL`, which must carry exactly one `?schema=<svc>`. The entrypoint (`apps/api/scripts/migrate-image-entrypoint.sh`) accepts only `migrate deploy` (the default), `migrate status` and `migrate resolve --applied|--rolled-back <migration>`, and appends `--config prisma/$SERVICE/prisma.config.ts`. Anything else is refused before Prisma starts: `migrate reset`, `db push`, `db execute`, `studio`, extra arguments, and any `--config`, `--schema`, `--url` or bare `--`. So it cannot migrate the monolith's `public` schema or run a destructive command. CI asserts each refusal. On both architectures, CI deploys the monolith chain into a Postgres service container, splits it with `deploy/db-split/split-database.sh`, and then runs the image once per service as that service's role. Before the baseline is resolved, `migrate status` must report it pending. After it is resolved, `status` must be up to date and `migrate deploy` must apply nothing.

**Web image.** One image per environment, because Next inlines `NEXT_PUBLIC_API_BASE_URL` and `next.config.ts` bakes the CSP at build time. The origins come from repository variables: `STAGING_API_BASE_URL`, `STAGING_R2_PUBLIC_BASE_URL`, `PROD_API_BASE_URL` and `PROD_R2_PUBLIC_BASE_URL`. Prod falls back to `https://chatofy-api.quanganh208.dev` and `https://chatofy-cdn.quanganh208.dev`. Staging has no fallback. Until `STAGING_API_BASE_URL` is set, the staging legs and the staging manifest skip with a notice, on pull requests and on `main`. Each environment's manifest is published only from that environment's own digests, so staging never holds back prod. A built environment must also have its R2 public origin, or the leg fails before building. The check asserts that origin in the CSP's `img-src`, both baked and served. The check finds the origin in a client chunk under `.next/static` and in the baked CSP (`connect-src 'self' <api> <wss twin>`). It then starts the image and reads the same CSP from `/login`'s response header.

Deployed to production with `NODE_ENV=production` (disables Swagger `/docs`).

Production runs these images on a two-node k3s cluster, published through a
Cloudflare Tunnel whose connector runs in the cluster, at
`chatofy.quanganh208.dev` (web) and `chatofy-api.quanganh208.dev` (api).
`deploy-k8s.yml` deploys only the releases a merge changed, from a self-hosted
runner on the desktop, triggered by `workflow_run` on CI and Images, and only
for runs that came from a push to this repository's own `main`. The former
compose stack and its `deploy.yml` stand down as the rollback store. Full
detail: [`deployment-guide.md`](../deployment-guide.md#production-on-k3s).
