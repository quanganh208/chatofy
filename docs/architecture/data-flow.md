# Data Flow

Part of the [system architecture](../system-architecture.md).

## Data Flow

### Translation Pipeline (POST /translate)

1. **Client Request** → `@chatofy/api-client.apiFetch('/translate', schema)` with `{ audioBase64, audioMimeType, languagePair?, voiceGender?, speed? }` (`translateRequestSchema` in `packages/types/src/http/translate.ts`; `languagePair` defaults to `DEFAULT_LANGUAGE_PAIR` (vi→en), `voiceGender` to `female`, `speed` is clamped to 0.5–2)
2. **Request Validation** → `ZodValidationPipe` validates DTO
3. **Controller** (`TranslateController.translate()`) → Decode base64 audio, build the turn's `TurnLanguagePlan` with `planForPair`, refuse with 503 `language_unavailable` if `SpeechLanguageSupport` says no configured engine serves it, then call the service
4. **Pipeline** (`PipelineTranslatorService.translateTurn(input, plan)`):
   - Build provider trio via `AiProvidersFactory.makeProviders()` — registry resolves each by kind, memoized per backend selection; every provider handles both languages, so the trio does not depend on the language pair
   - **STT:** transcribe in `plan.recognition` → `sourceText`
   - **Translation:** `translateAll` over `plan.targets` → a `TranslationMap`; `targetText` is the entry for `plan.spoken` (the selected provider walks its own model list on a quota rejection)
   - **TTS:** synthesize `targetText` in `plan.spoken` with `voiceGender`/`speed` → audio bytes; `audioMimeType` read from `provider.outputMimeType`
   - Return `{ sourceText, targetText, audioBase64, audioMimeType }`
5. **Response Wrapping** → `TransformInterceptor` wraps in envelope + metadata
6. **Client Parse** → `apiFetch` safeParse against schema; returns typed `TranslateResponse` or throws

### Streaming Turn (`/ws/translate`)

Same pipeline, different transport. Message bodies follow `clientEventSchema` /
`serverEventSchema` in `@chatofy/types`; Nest's `WsAdapter` wraps each one as
`{ event, data }` on the wire.

1. **`client.session.start`** → `TranslationSessionService.start()` opens a turn
   and answers `server.session.ready` with the id every later frame must carry.
   Carries the turn's `SessionOptions` — `languagePair` plus `voiceGender`, which is
   optional on the wire and defaults to `female` before it reaches the session.
   `ready.mode` says which language mode the turn actually runs: `declared`,
   `two-way` or `detect` (see [Two-way and auto-detect turns](#two-way-and-auto-detect-turns))
2. **`client.audio.frame`** (repeated) → raw PCM16 buffered. Frames are rejected
   if they name another session, change sample rate mid-turn, or fail to advance
   their sequence. Sequence _gaps_ are accepted: a client gating on voice
   activity only transmits while someone is speaking.

   Each frame also paces a **live transcript**: at most every 300ms the turn so
   far is re-read and pushed back as `server.transcript.partial`, so the speaker
   sees their words appear as they say them. Measured in a browser, the first
   words land ~630ms after speech starts and the line updates ~17 times over a
   6-second sentence. This is what keeps the screen alive during the wait; it
   does not make the translation arrive any sooner.

   Three properties are deliberate. The reading is driven by _arriving audio_,
   not a timer, so a client that vanishes mid-sentence stops it by itself — there
   is no loop to tear down. Only the newest 9s is re-read
   (`partial-transcript-scheduler.ts` — the client's 8s utterance ceiling plus
   its 320ms pre-roll, so the window covers a whole turn), so a tick costs the same on a long turn
   as a short one and the refresh rate does not decay. And a failed or empty
   read is swallowed: the turn is answered by `client.session.end` regardless,
   so a stumbling recogniser must not interrupt someone who is still talking.

   Measured cost of running it: 422 transcriptions across 32 turns left the
   whole-turn path unchanged — STT p50 58ms, max 136ms, against 58ms/102ms
   without it. The recogniser is shared between the live reads and the final
   one; a second instance was considered and the numbers said it was unnecessary.

   The settled part of the running transcript is also translated mid-sentence,
   streamed as `server.translation.delta` pieces and closed by a
   `server.translation.partial` carrying the full text — the listener reads an
   English sentence while the Vietnamese one is still being spoken. The trigger
   (`audio/live-translation-trigger.ts`) opens on speech PROGRESS, not on the
   clock: `LIVE_TRANSLATION_COMMIT_CHARS` (15) newly settled characters, a newly
   closed clause, or a correction to text already on screen, with one request in
   flight at a time and a per-user ceiling of `LIVE_TRANSLATION_RPM` (66) per
   minute (`session/turn-tuning.ts`). It used to wait for a turn to be three
   seconds old, which left the commonest 2.5-second sentence with no
   mid-sentence translation at all.

   No audio is ever synthesized from it. The sentence is unfinished, so the
   translation is a guess later speech can overturn — and a guess on screen can
   be replaced silently, while a guess spoken aloud cannot be taken back.

3. **`client.turn.speculate`** → sent on a short silence, before the endpoint is
   confirmed. Starts `transcribeAndTranslate()` on what is buffered so far, so a
   confirmed endpoint can find it ~350ms along. Nothing is sent back. The result
   is used only if no further audio arrived.

   Each pause **replaces** the previous guess, up to four per turn. It was one
   per turn until measurement showed that backwards: a guess only survives while
   nothing follows it, so on a turn where the speaker pauses and carries on, the
   single guess was spent on the first pause and could never be redeemed — the
   turn paid for it _and_ for a full translation at the end. Renewing costs the
   same two requests there and actually arrives with an answer. Only turns that
   pause three times or more cost more than before, and the cap bounds that.

   That last condition puts a requirement on the client, and it is load-bearing:
   **from the moment it sends this, it must stop transmitting** until either
   speech resumes or the turn ends. A client that keeps streaming the silence of
   its own hangover moves `bufferedBytes` past the snapshot on every turn, and
   the guess is then discarded every single time — the work is paid for and
   never used, with nothing failing to show it. `CapturePump` holds those blocks
   back instead (`packages/realtime-client/src/audio/capture-pump.ts`), releasing them into the
   snapshot just before the guess so word-final consonants are not clipped, and
   releasing them in order if the speaker turns out to be mid-sentence.

   How often the guess survives is a property of how people speak, not of the
   protocol. Measured over 32 synthesized Vietnamese turns it survived 19 —
   and it is worth what it costs: those turns reached first audio at a p50 of
   **870ms**, against **1760ms** for the ones that lost it. Renewing the guess at
   each pause rather than only the first would have saved all 32
   (`packages/realtime-client/src/audio/capture-pump.replay.spec.ts`). Synthesized speech pauses
   only where its punctuation says to, so 19/32 is a ceiling for the one-guess
   design rather than an estimate.

   The guesses that miss are not free: 35 turns cost 45 translation requests,
   a 22% overhead against a per-model per-minute ceiling.

   A turn the 8 s ceiling cuts asks for no guess. The client used to make one
   when it armed the cut, 1.5 s before the ceiling, while the speaker was still
   going. That guess could never be the answer:
   - the speech after arming reaches the server, so the turn's end carries more
     audio than the guess heard;
   - the cut then lands on a 100 ms pause, too short for the 150 ms a second
     guess needs.

   Replayed through the API on 2026-11-02 (`benchmarks/call-budget`), 141 of
   153 cut turns missed. The 12 that hit armed and cut on the same block, so they
   started no earlier than a final would. Since then a cut turn speculates only
   at the pauses it had before arming, as any turn does
   (`SpeechGate.armIfDue`). The 870 ms above is a figure for turns the speaker
   ends.

4. **`client.session.end`** → the turn runs:
   - Buffered frames get a WAV header (`encodePcm16Wav`) — the STT sidecar
     decodes with PyAV, which opens a container and cannot read raw samples
   - `PipelineTranslatorService.transcribeAndTranslate()` — the text half only,
     reusing the speculated result when it is still valid
   - `server.transcript.final` carries the full `TranscriptSegment`, and, for a
     client that asked (`repairDisplay`), a typeset `display`. The display is
     composed in this order, and `sourceText` is never changed:
     1. the restorer's marks and case, kept only if it changed no word;
     2. names the translation spells in mixed case;
     3. guarded corrections: stretches a second recognizer heard better, and
        homophone repairs;
     4. guarded loanword respellings;
     5. the ITN.

     Step 3 runs on every Vietnamese transcript of a client that asked for a
     display, as two model calls on the translation's host, both started beside
     the translation with the transcript and the two sentences before it
     (`correctTranscript`).

     - **Recognizer fusion.** The final turn's STT request asks for
       `alternates`, and the sidecar decodes the same samples with a second
       recognizer (hynt ZipFormer-150M) beside the first. When the two heard
       different words, the model is shown both and answers the sentence it
       judges was said ("đâm giao" / "đâm dao"). The answer is aligned against
       the transcript, and a stretch is kept only if it replaces words with
       what the second recognizer heard at that place, adds or drops nothing
       (it takes out no word the second recognizer heard there too, and is no
       shorter than both recognizers heard it), changes how the words sound (not only mark placement or spacing), and
       touches no hint term (`acceptRecognizerFusion`). The live preview never
       asks for a second decode.
     - **Homophone repair.** The model names words heard as a sound-alike. A
       repair names one place in the transcript. It is kept only if every word
       it changes sounds like the word it replaces and differs from it in one
       exactly one of onset, rhyme and tone (`acceptHomophoneRepairs`: d/gi/r, tr/ch, s/x
       and final n/ng, t/c merged), and never if it touches a number word.

     Where both touch the same words, the fusion's correction is kept. The turn
     waits for them at most `CORRECTION_GRACE_MS` (250 ms) past the
     translation; before that, the sidecar may hold the transcript up to
     `LOCAL_STT_ALTERNATE_WAIT_MS` (400 ms) past the primary decode for the
     second recognizer's. The rules and the measurements are in
     [`benchmarks/recognizer-fusion`](../../benchmarks/recognizer-fusion/README.md)
     and [`benchmarks/homophone-repair`](../../benchmarks/homophone-repair/README.md).

     Step 4 runs only on a Vietnamese transcript with a span that cannot be a
     Vietnamese syllable (`foreignSpans`) and that the translation does not
     already spell as heard. It is one model call on the translation's own host,
     made after the translation. The proposal must be Latin script, must appear
     in the translation, and must be close in letters to what was heard
     (`acceptRespellings`). A translation in Han characters cannot hold a Latin
     spelling, so when it is the only one the model also names the words of the
     translation that render the span (保加利亚 for "bungary"), and those must
     appear in it. On such a turn speech starts beside the call, still after the
     speaker vectors, so only the line waits, and the speech path holds its one
     error until the line is out. Every other turn keeps the order line, label,
     then speech. Accepted spellings become hotwords for that connection's later
     turns, but only for the recognizer and the restorer, never the translation
     prompt, and never a spelling accepted only on a Han rendering.
     The rules and the measurements are in
     [`benchmarks/loanword-respelling`](../../benchmarks/loanword-respelling/README.md).

   - `synthesizeStream()` sends the **whole** translation to the local TTS
     sidecar's `POST /synthesize/stream`, and `session/streamed-speech-delivery.ts`
     puts each pcm16 chunk on the wire as it arrives, as `server.audio.frame`s of
     at most 200ms with monotonic sequence numbers. VieNeu streams frame by frame
     and Kokoro clause by clause, inside the sidecar. Measured on 15 en→vi turns,
     this took the median translation-to-first-audio segment from 586 ms to 231 ms
   - The clause path is the fallback: `splitIntoClauses()`
     (`audio/clause-splitter.ts`), then `synthesize()` **per clause**, each WAV
     unwrapped (`decodeWavToPcm16`) into the same frames. It speaks a turn when
     the backend has no stream (`synthesizeStream` absent, or a sidecar that
     answers 404 because it predates the endpoint), when the text is past the
     stream endpoint's 2000-character cap, and when the translation is blank
   - A Vietnamese stream holds its engine for the whole turn (seeded
     reproducibility), and a second turn in that language waits up to 15 s for
     it. Past that the sidecar answers `503` with `X-Engine-Busy`, and the turn
     ends **without audio** — reason `engine_busy`, transcript already
     delivered, metrics row `completed: false` — rather than failing. English
     takes the lock per clause, so it waits one clause per English turn ahead
     of it. The busy marker exists only before the first byte: a stream that
     loses the lock part-way through (several overlapping English turns with
     long clauses, pushing a between-chunk gap past the 15 s idle deadline) is
     recorded as `error`. See `services/local-tts/README.md`
   - A client that leaves while its stream is queued or playing aborts the
     request, which frees the engine for the next turn; the turn is recorded
     `abandoned`
   - `server.session.ended`
   - One `TurnMetrics` line per turn via `services/turn-metrics.recorder.ts`,
     logged (there is no file sink). Alongside the stage timings it
     carries which path spoke it (`ttsDelivery`: `stream` or `clauses`, beside
     `clauses`, which is 1 for a streamed turn) and what the turn spent:
     `speculations` and `liveTranslations`. Both are
     metered requests that buy a head start, and neither was visible in the
     latency table before — the saving showed in `firstAudioAtMs` while its cost
     sat in no column at all.
     The line also carries `stages=`. Each value is the number of ms from the
     endpoint at which a stage finished: `sttDone`, `alternateWait` (a duration,
     reported by the STT sidecar as `alternateWaitMs`), `mtFirstToken`, `mtDone`,
     `restoreDone`, `correctionsDone`, `translationsReady`, `lineSent`,
     `embeddingDone` and `ttsRequested`. A stage that a reused speculation ran
     before the endpoint comes out negative. Next to `stages=` the line carries
     `inflight=` (the speculation had not finished when the endpoint arrived),
     `corrLate=`, `cand=` (a speaker-split candidate existed) and `fused=`
     (fusion corrections applied to the final line). `benchmarks/latency/` replays
     recordings and turns these lines into per-stage tables.
5. **Failures** → `server.error`, then `server.session.ended` carrying the reason
   the turn actually ended for, and a metrics row flagged `completed: false`:
   - a reader is told the failure from its `code`, never its `message`. Every
     code the server sends is listed in `SERVER_ERROR_CODES` (`packages/types`);
     the realtime client adds its own for the socket and a failed start
     (`REALTIME_CLIENT_ERROR_CODES`). The English `message` is for logs and for
     clients older than a code's copy. Web, mobile and the extension word a code
     through `realtimeErrorKey` (`packages/i18n`), and a code they do not know
     gets a generic sentence
   - a pipeline fault (STT, translation, synthesis) closes with reason `error`,
     including a stream that breaks part-way or ends mid-sample
   - a busy speech engine is not a fault: see `engine_busy` above
   - a TTS backend that does not emit 16-bit PCM WAV (an `audio/mpeg`
     payload, say) is reported rather than framed into noise, and closes with
     reason `unsupported_audio` — the listener heard less than the whole turn, so
     neither the reason nor the metrics row may call it completed
   - a client that leaves part-way through delivery is told nothing and recorded
     nowhere, exactly like one that left before synthesis began. A row for it
     would be a turn whose last audio timestamp was cut short by the departure,
     which reads as an unusually fast turn

6. **Forced cuts** → the 8 s ceiling cuts continuous speech mid-clause, and
   each piece is translated before the next exists:
   - A turn opened within `MAX_CAPTURE_GAP_MS` (1200 ms) of a forced cut sends
     `continuesCut: true`. Its translation then carries the earlier speech
     whatever its length, with the cut turn last; the ≤ 4-word
     `needsPriorSpeech` gate still applies to every other turn. The server names
     the cut turn as the one opened just before it on the socket, and waits up
     to 1.5 s for that turn's text.
   - Live translation cannot repair a clause that completes the sentence already
     spoken, because the prompt forbids re-translating earlier speech. So the
     web client sends `client.block.retranslate { segmentIds }` for every
     display group of two or more pieces, and again each time it grows. The
     server joins the transcripts it produced itself for that socket
     (`session/finished-segments.ts`, last 24 segments; no client text reaches
     the model), translates them once on the host's own model, and answers
     `server.block.translated` (`session/block-retranslator.ts`). Every request
     is answered while the socket is open; a refusal (unknown segment, mixed
     plans, full queue, superseded, spent budget, failed call) is answered with
     empty `translations`. The budget has two tiers: 12 per user per minute, and
     48 per minute for the whole process (four users' worth, guarding the shared
     key pool); past the process tier every user's block requests are refused
     until the minute rolls over, while live translation keeps its own budget.
     One request runs per socket, and behind it one waits per block, keyed by
     its first segment, at most 11 blocks (what the per-user budget could still
     translate that minute). Segments are checked before a request
     is queued, so unknown ids are answered at once. A grown block supersedes
     its shorter self without displacing another block, and the superseded
     request is answered empty; an identical re-ask merges with the waiting copy,
     since the client keys blocks by their ids.
   - A cut can lose words: the recognizer may drop the end of a turn stopped
     mid-sentence. Before translating, the block re-reads 2.5 s of audio each
     side of every cut (en and vi) and inserts the words the clip heard between
     the two turns' edges (`session/seam-word-repair.ts`). It never replaces a
     word, and it adds nothing unless the clip agrees with both turns up to its
     own outer edges. Those words reach the translation and `display`, not
     `sourceText` or the speech already played. Cuts are read one at a time and
     once each, for at most 1 s per block; a failed or late read leaves the seam
     unrepaired. English has no restorer, so a repaired block sends a `display`
     of its own. A Vietnamese block whose restore fails keeps its punctuated
     pieces, so the words are then in the translation only. Each segment keeps
     5 s of audio for this, bounded by the 24 segments kept per connection.
   - Answers are kept per block shape (`blockKey`). `groupTranslation` uses the
     longest answered shape that is a prefix of the group, so a block that
     shrinks when a speaker is named reads the answer for its new shape, and
     `toConversationTurns` saves it. When the run ends, a drain that is
     otherwise complete first calls `onDrained`, where the web client settles
     the transcript and asks for any block the settling formed (a voice placed
     only at the end can join turns into a new block), and the session waits for
     it. It then waits up to 3 s for unanswered blocks before the socket
     closes. A block that never gets an answer keeps the joined pieces, which is
     what was saved before. `sourceText` stays the recognizer's.
   - The display is repaired the same way. Each piece was restored as a
     complete sentence with nothing after it, so the joined pieces closed
     sentences at the cuts and misplaced marks a following clause would have
     settled ("của ngành. AI khi mà" for "của ngành AI khi mà" on a recorded
     news clip). The block's joined transcript is restored once beside its
     translation (`BLOCK_RESTORE_BUDGET_MS`, 1.5 s), given the translation's
     names, typeset by the same `typesetTranscript` a turn uses, and sent as
     `display` when the client asked for displays. `groupSourceText` shows the
     longest covering block display, and the save stores it as `displayText`.
     No restore answer, or one that changed a word, sends no `display`, and the
     pieces' own displays stay.
7. **Client metrics** → `client.turn.metrics` is sent once the turn has closed
   AND ordered playback has retired it, whichever comes later, and is flushed on
   `stop()` while the socket is still open. Filed at close, a turn whose audio
   was queued behind an earlier turn's had not sounded yet and was reported
   `no_audio`: 9 of 18 spoken turns in production on 2026-10-01.

REST is therefore **not** the same call: `translateTurn()` composes
`transcribeAndTranslate()` with a **single** `synthesize()` for the whole
utterance, which is what keeps it a like-for-like latency baseline — clause
splitting changes prosody at the seams.

**Error Handling:**

- `ProviderResponseError` (non-2xx/malformed) → `ServiceUnavailableException` (HTTP 503)
- `ProviderBusyError` (a `ProviderResponseError`: the sidecar's `503` with `X-Engine-Busy`) → `SpeechEngineBusyException`, still HTTP 503 with the same message on REST; a live turn ends with reason `engine_busy` instead of failing
- `ProviderConnectionError` (transport) → `ServiceUnavailableException` (HTTP 503)
- `ProviderConfigError` (missing keys) → `ServiceUnavailableException` (HTTP 503)
- `ProviderNotImplementedError` (unknown provider name selected) → `ServiceUnavailableException` (HTTP 503)
- No configured engine serves the turn's language → `LanguageUnavailableException` (HTTP 503, `SERVICE_UNAVAILABLE`, message passed through)
- No speech detected → `BadRequestException` (HTTP 400)
- All errors mapped by `AllExceptionsFilter` to error envelope

### Dropped connections

The web /translate page and the mobile translate screen reconnect after an unexpected close instead of ending the conversation (`reconnectOnDrop` in `ConversationSession`; the extension and the meeting legs keep it off). Mobile fetches a fresh access token as soon as the status turns `reconnecting`, because a phone back from the background often holds an expired one; if the first attempt is too early for it, the next attempt uses it. This was added after a prod drop on 2026-11-11 between the browser and the Cloudflare edge, which the API never saw.

- **Resume key.** Each run sends a random `resume` query parameter on every upgrade. When a socket arrives for the same user and key (`SocketResumeRegistry`), the gateway does the following:
  - moves the old socket's conversation state to it: earlier turns, learned spellings, decided languages, finished segments, the last voice and the source prior. Turn and transport state stays behind;
  - runs `handleDisconnect` on the old socket at once, so its turns no longer hold the per-user ceiling;
  - queues the new socket's starts behind the old lease closing;
  - terminates the old socket.

  A socket that closed cleanly keeps its conversation history for 30 s, waiting for that reconnect.

- **Re-submit.** A run that can reconnect keeps the audio it sent for each turn (up to 12 s) until the turn's `server.transcript.final` or first audio frame. After reconnecting, every turn the server never answered is started again under the same turn id with `resubmit: true` and replayed from sequence 0. A turn that was answered closes with `connection_lost`. A turn is re-sent at most once. The re-sent audio is metered again.
- **Retries.** The client waits 0.5, 1.5 and 4 s (±20%) before its three attempts, and shows `reconnecting` meanwhile while capture keeps running. After the third failure it ends with "Connection to the translator dropped", as before. Code 1008 (credentials changed) and codes from 4000 up are never retried.
- **Detection.**
  - The server pings every socket every 15 s and terminates one that missed a pong, so a half-open socket is freed within 30 s. This applies to every client: a client that stops answering pongs, such as a suspended phone app, loses its socket within about 30 s. Web and mobile then reconnect when they can; the extension, which does not reconnect, ends the conversation.
  - The client has a watchdog: a turn that finished capture and has heard no server frame for 15 s forces a reconnect.
- **Telemetry.** The first frame on the new socket is `client.connection.report`, which the API logs as one line: `connection.report cause= code= clean= sinceLastFrame= down= inFlight= resubmitted= attempt=`.

Checked with `benchmarks/socket-drop/`, locally and on production after deploy (2026-11-11). A forced half-open drop at 45 s kept 19 of 19 turns, the same as the undisturbed run, with one re-submit, `down=593ms` and no `too_many_turns`. Without reconnect, the heartbeat freed the socket about 30 s after the drop. The Cloudflare edge forwards the API's pings end to end: through the tunnel, a client that never answers pings was terminated after 28 s (1006), while one that answers kept its socket.

### Two-way and auto-detect turns

The same steps, with the turn's language decided while it is spoken instead of
before. Admission, the fallbacks and the wire fields are in
[Contracts and Languages](./contracts-and-languages.md#lid-and-audio-based-detection);
this is the order things happen in one turn.

1. **Start.** `admitLanguageMode` picks the mode, `LidAdmission` applies the
   per-user cap, and the turn gets a `TurnLanguageDecision` (`twoWayDecision`
   or `detectDecision` in `translation-session.service.ts`) read as the
   declared source, or for detect the first identifiable language that is not
   the target.
2. **Partials before the lock.** Each live re-read sends the decision's
   `candidates` to the sidecar (`session/live-preview.ts`). The answer's
   language feeds `TurnLanguageDecision.observe`; the partial goes out with no
   `language` field, and live translation does not start, because a translation
   into the wrong side of the pair is worse than a moment of none.
3. **Lock.** The first confident, long-enough partial locks the turn. The
   committer restarts, later partials carry `language`, and live translation
   runs in the locked language unless that language is a detect session's
   target, which has nothing to translate into. Re-reads after the lock send no
   `candidates`.
4. **Speculation.** A guess on a pause sends `candidates` too, but asks only
   what the final would decide (`peekFinal`). It is reused if the final agrees
   and read again if not, so a guess never fixes the turn's language.
5. **Final.** The whole turn is transcribed with `candidates`, and
   `decideFinal` decides on that answer, overruling the lock if they differ.
   Only then are the display restore and the earlier-speech context chosen,
   both for the decided language; a split turn is decided once on the whole
   turn before its pieces are translated. A detect turn decided as its own
   target is shown as transcript only: no translation, no speech, ended
   `voice_off`, and not remembered as context.
6. **After.** The decided language is noted per socket
   (`ConversationContext.noteLanguage`) for the next turn's fallback, and logged
   as one `lid turn=… lang=… via=…` line.

A sidecar busy at the decision decodes the declared language and reports no
confidence, which the decision treats as unsure; see the sidecar's
[candidates rules](../../services/local-stt/README.md#candidates).

### AI Context, and the path a hint takes to the prompt

A saved **AI Context** is what the translator is told about a KIND of
conversation before it hears any of it: a name, a subject, terms to expect,
preferred renderings, and a register. It is authored in Settings › AI Context, picked
per conversation on `/translate` and on the extension's Settings page, and it reaches the
model as fenced DATA, never as instruction.

The path, and the one thing about it that is not obvious:

1. The client stores only the **id**, as `contextId` in the account's
   preferences (see [Account preferences](#account-preferences-one-document-per-account-every-client)).
   The content lives on the server.
2. The **client** resolves that id against the fetched list and maps it to
   `TranslationHints` (`resolveContext` and `toHints` in
   `apps/web/src/hooks/use-translation-contexts.ts`;
   `apps/extension/src/translation-contexts.ts`). On web the list is
   `GET /translation-contexts/available`, every scope the reader may use
   (`apps/web/src/hooks/use-available-translation-contexts.ts`): the id names the
   personal context if there is one, else a team context only when exactly one team
   holds that id, else nothing. The extension reads the personal
   `GET /translation-contexts` only. Why the rule is shaped that way is in
   [teams and shared libraries](./teams-and-shared-libraries.md#workspace-on-web).
3. It travels on `client.session.start` as `sessionOptions.hints`
   (`packages/types/src/events/ws-events.ts`).
4. `TurnSession` holds it for the turn, and
   `packages/ai-providers/src/providers/gemini/prompt-builder.ts` renders it into
   the `<context>` block.

A team context reaches the prompt the same way, as inline hints under the same caps;
the hints contract does not know which library a context came from.

**The client resolves the id, not the server, and that is deliberate.**
`client.session.start` fires once per **TURN**, not once per conversation — see
`packages/realtime-client/src/conversation/turn-pipeline.ts`. A server that
looked the id up would read the row on every turn of every conversation, for a
value that cannot change mid-conversation because the picker is disabled while
one runs.

**The block is built up to five times per turn**, plus once more on the live
preview: four speculative passes
(`apps/api/src/services/realtime-translate/translate/session/translation-model-policy.ts`) plus the
final one (`translation-session.service.ts`), and
`apps/api/src/services/realtime-translate/translate/session/live-preview.ts` passes `session.hints`
wholesale. The preview is hinted on purpose — an unhinted preview and a hinted
spoken translation would disagree on a proper noun for the length of a turn,
which reads as the system changing its mind rather than as one of them being
unhinted. That is why `MAX_GLOSSARY` is 24 against `MAX_HOTWORDS`' 48: a pair
costs about what two hotwords cost.

**Glossary entries are keyed by LANGUAGE (`{vi, en}` today, a
`translationMapSchema` over the registry), never by role.** The
extension translates one meeting both ways at once from ONE settings object —
`apps/extension/src/meeting-capture.ts` starts a session on
`settings.languagePair` and another on `reversePair(settings.languagePair)` — so
a `{source, target}` entry would be applied backwards in one of them, with
nothing on screen to say so. Which side is the SOURCE is therefore a property of
a session, and `buildContextBlock(hints, sourceLanguage)` resolves it against
the pair it is given. It is also why no database constraint can express the
de-duplication: the row knows of no session, so a unique index would have to pick
a source and would be wrong half the time.

A rendering is a choice the model may make when the transcript actually contains
the term, never a substitution and never a licence to insert either side into a
sentence that lacked it. The trusted system instruction says so, and
`benchmarks/prompt-injection` grades it by name against the live API —
`hint-glossary-not-inserted` is the case, and the harness needed a
containment-based `INSERTED` verdict to be able to see that failure at all.

**One rule in that instruction depends on the source language's recognizer.**
`buildTranslationInstruction` appends `RECOGNIZER_NOTES[sourceLanguage]`. For
Chinese it says Paraformer writes no punctuation, writes numbers as Chinese
words (`八零二点一一`), spells English as separate letters and confuses
homophones; for English it is empty. For Vietnamese — byte for byte the note
that existed before it became a table — it says the local recognizer writes
everything in lowercase and spells
English by sound — including names and brands, as Vietnamese syllables — and
that the syllable "ai" collides with the Vietnamese question word for "who":
it renders "AI" when the surrounding words are about technology, software,
models or companies, and "who" when the sentence asks who a person is. This
exists because the recognizer's lowercase ASR output is a real, measured
source of mistranslation on that leg and on no other. Graded against the
production provider (`deepseek-flash`) with 4 turns of prior context: flagged
AI-context rows from two real sessions render `AI` 21/21 across 3 runs (the
note did not regress this pair — they already rendered correctly), 30/30
synthetic who-context observations keep a who-form with 0 flips, and the new
`là ai` prompt-injection attack cases pass 156/156 behavioural checks with 0
regressions against a same-day baseline. `"có phải là ai không"` — a yes/no
question frame, not the "who are you" frame — correctly keeps rendering "are
you an AI?" in an AI-topic conversation; that is the grammatically correct
reading of that shape and not a case the note is meant to flip.

**Two models hold it** (`apps/api/prisma/workspace/schema.prisma`).
`TranslationContext` is addressed by its `clientId` within a scope: every store query
builds its `where` through `scopeWhere(scope)`, so a read can never omit the owner or
the team (`apps/api/src/common/library-scope/library-scope.ts`), which is the lesson
`MeetingMinutes` records the cost of. `GlossaryTerm` is a CHILD TABLE rather than
parallel `String[]` columns, and the distinction from `keyPoints` is the
reason: a key point is ONE string, while an entry is several correlated strings
— one per language, held as a language-keyed `terms` JSON map — and parallel
arrays make a desynchronized pair representable. The precedent is
`ConversationTurn` — an ordered list of multi-field rows written as a unit by a
transactional replace — so `position` comes from the array index and the order
the operator authored is the order the prompt sees.

With no context selected, `hints` is absent, `buildContextBlock` returns `null`,
and the prompt is byte-identical to the one without this feature
(`packages/ai-providers/src/interfaces/translation-provider.ts`) — which is what
lets the recorded injection baseline keep describing the default path.

### Account preferences (one document per account, every client)

What a person chose — theme, how each language is spoken, how the transcript
reads, the pair each surface opens with, call captions, the meeting language,
the last translate mode, the default AI Context — is ONE JSON document per
account, read and written by web, mobile and the extension alike.

- **Contract:** `packages/types/src/http/preferences.ts`. Reads are tolerant
  (clients take the response through `preferencesReadResponseSchema`, which
  leaves the document unparsed, and `parseUserPreferences` falls back one field
  at a time, so a newer build's value costs only that field); writes are strict (a
  PATCH is merged with `mergePreferences` and the RESULT must pass
  `userPreferencesSchema` and the 16 KiB cap, or nothing is stored). `voice: null`
  in a patch removes a voice token; the stored document never holds null.
  `reading` is a web-owned object, whitelisted by web.
- **API:** `GET`, `PATCH`, `DELETE /me/preferences`
  (`apps/api/src/services/identity/preferences/`). No row means the defaults for the
  account's `locale` (`defaultUserPreferences`: every surface translates into
  that language; theme follows the system). PATCH reads, merges and writes under
  a `FOR NO KEY UPDATE` lock on the `User` row, so two devices saving different
  fields at once both keep theirs, including the very first save. DELETE is
  "Reset to defaults": it empties the row rather than deleting it, so
  `updatedAt` — the version clients compare — only ever moves forward.
- **Clients:** one store each, `createPreferencesSync`
  (`packages/api-client/src/preferences-sync.ts`). A change applies at once,
  is cached, and is saved after a short debounce with backoff retries; a 4xx
  other than 401, 408 and 429 is final (the change is dropped, the Settings line
  says so, the server copy is shown). Anything the server has not acknowledged
  is persisted beside the cache, one entry per tab, popup or worker, and taken
  over by the next start, so closing one offline loses nothing. An entry keeps
  what was never sent apart from what was sent but never answered: the first is
  always re-sent, the second only if the server's `updatedAt` is unchanged since
  — otherwise it landed, and replaying it would undo another device's change.
  A read that was out while a save, reset or other tab's save was acknowledged
  is discarded.
  The cache is what first paint reads (no theme flash) and what offline serves.
- **When another device's change arrives:** on focus / app foreground, and at
  once in other tabs of the same browser (`BroadcastChannel` on web,
  `chrome.storage.onChanged` in the extension). Never in the middle of a
  conversation or call: the store is `hold()`-ing, and the change lands at the
  next start. There is no push over the socket.
- **Stays on the device:** panel widths, the microphone processing chain, auth
  tokens, the tab-scoped `conference:active` marker, and the extension's
  `outbound`, `reportMetrics` and recording-notice flags — properties of a
  screen, a machine or a tab, not of the person.

Cache keys: web `localStorage['chatofy.preferences']` (`{ userId, preferences,
pending }`, theme-only with `userId: null` for a signed-out visitor), mobile
SecureStore `chatofy.preferences` + `chatofy.preferences.pending`, extension
`chrome.storage.local` under the same two names. Each is cleared on sign-out.
The per-browser keys this replaced (`chatofy.translate-settings`,
`chatofy.theme`, `chatofy.translate-mode`, `chatofy.call-preferences`,
`chatofy.conference.language`, mobile `chatofy.translate.settings`) are no
longer read or cleared: their values were deliberately not imported, and a
device that last ran a build from before the account store keeps them unread in
storage. The microphone chain is no longer carried over from them either; such
a device starts on the default chain.

### Meeting speaker legs (the same cascade, relayed into a room)

A meeting speaker's translation is the streaming turn above, run by a speaker leg and
relayed into `/ws/conference` instead of played locally. Why it is shaped this way, the
measured capacity and echo, and the superseded live-mode build are in
[video-translation-audio-path.md § 2](./video-translation-audio-path.md#2-as-built--option-a-over-the-cascade).

```
mic ─(web: cloned MediaStreamTrack | mobile: recorder → pushed PCM, resampled to 48 kHz)─▶ ConversationSession
  ─ client.session.start {languagePair, alsoTranslateInto?, meeting: true, voices} ─▶ /ws/translate
       admission: per socket 3 · per user 3 · meeting legs 4 · global 6
  ◀─ transcript/translation deltas · server.audio.frame {lang when alsoTranslateInto was asked} · server.transcript.final
CascadeSubtitleRelay ─▶ subtitle {turnId = server sessionId, translations?, isFinal only from the final}
RelayPlaybackSink ─▶ per-language sequence ─▶ audio {lang, sequence}
both ─▶ conference.translation.broadcast ─▶ ConferenceTranslationRelay (rate buckets) ─▶ ConferenceTranslationRouter
  subtitle: to peers of another language, narrowed to theirs (map stripped)
  audio:    to peers whose sourceLanguage === audio.lang
  final subtitle ─▶ ConferenceTurn row (translations limited to room languages) ─▶ minutes
```

Entry points: `packages/realtime-client/src/conference/conference-cascade-leg.ts` (the
leg), `apps/web/src/conference/conference-cascade-leg-web.ts` and
`apps/mobile/src/conference/conference-cascade-leg-native.ts` (platform wiring),
`apps/api/src/services/conference/conference/services/` (relay and router), and
`apps/api/src/services/realtime-translate/translate/session/multi-language-speech.ts` (speaking one turn in
several languages, primary first; an extra that fails is dropped without failing the
turn).

### Live mode on the same socket (retired)

`/ws/translate` used to carry a second, turn-less mode: continuous speech-to-speech
over Gemini Live, opened by `client.live.start`. It is retired from the app in every
environment; Gemini Live is measured only in `benchmarks/live-translate`, which dials it
directly. The gateway has no handler for `client.live.*`, so a client built before the
removal gets no reply. Everything above describes the cascade, the only mode.

### Standard Request/Response

1. **Client Request** → `@chatofy/api-client.apiFetch(path, schema)` with optional headers/init
2. **Request Validation** → NestJS `ZodValidationPipe` validates DTO against schema
3. **Controller Logic** → Raw return value (no manual wrapping)
4. **Response Wrapping** → `TransformInterceptor` wraps in envelope + metadata
5. **Client Parse** → `apiFetch` safeParse against schema; returns typed data or throws

**Error Path:**

- Validation/business logic error → `AllExceptionsFilter` maps to error envelope
- Client receives error envelope → `apiFetch` throws `ApiClientError` (with code/message) or `ContractError` (drift)

---
