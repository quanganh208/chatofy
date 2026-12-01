# Database Schema: Video Conferencing

> **Status: Six models built, the rest deferred.** `Conference`, `ConferenceParticipant`,
> `ConferenceTurn` and `ConferenceMessage` are in `apps/api/prisma/conference/schema.prisma` (first added
> by `20261012144353_add_conference_models`, now part of the conference baseline `0_init_conference`), used by the always-loaded conference module. A
> `Conference` row is created only by `POST /conference`; joining upserts the participant.
> Minutes followed as `ConferenceMinutes` + `ConferenceMinutesActionItem` (first added by
> `20261026033912_add_conference_minutes`, now part of that baseline): one copy per room, cascade-deleted with it,
> mirroring `MeetingMinutes` — see
> [video-client-support.md §4.4](./architecture/video-client-support.md#44-end-screen).
> It supersedes the `ConferenceMeetingMinutes` sketch in
> [video-conferencing-architecture.md](./video-conferencing-architecture.md).
> Recording, speakers and billing stay deferred. Progress:
> [project-roadmap.md](./project-roadmap.md); deferred choices:
> [Open decisions](./video-conferencing-architecture.md#open-decisions).

**Date:** 2026-09-29 | **Updated:** 2026-10-07 (reconciled with Prisma conventions for #212)  
**Scope:** Proposed schema for Conference, Participants, Messages, Turns, Recording  
**SFU:** Cloudflare Realtime SFU (2026-10-25; replaced the in-process mediasoup of #207). Billing deferred (resolved #212).

**Schema conventions (`apps/api/prisma/conference/schema.prisma`):**

- IDs: `String @id @default(cuid())` — the SQL blocks below that use UUID are historical
  sketches; §9 contains the canonical Prisma fragment following the actual conventions.
- Ownership: `ownerId String` plain column, no `User` relation (same pattern as
  `Conversation`, `MeetingMinutes`, `TranslationContext` today).
- Status: `String` validated at the application boundary, not a Postgres enum.
- Speaker embeddings: **deferred** — see Open decision 5 in
  [`video-conferencing-architecture.md`](./video-conferencing-architecture.md#open-decisions).
- Billing tables: **deferred out of thesis scope** — see Open decision 3.

---

## 1. Core Tables

### `Conference`

Represents a meeting/call room.

```sql
CREATE TABLE "Conference" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ownerId UUID NOT NULL,

  -- Metadata
  title VARCHAR(256),
  description TEXT,
  startedAt TIMESTAMPTZ,
  endedAt TIMESTAMPTZ,
  createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Recording
  recordingKey VARCHAR(512), -- R2 path: recordings/{conferenceId}/{timestamp}.mp4
  recordingStatus ENUM('not_requested', 'pending', 'completed', 'failed') DEFAULT 'not_requested',
  recordingSize BIGINT, -- bytes
  recordingDurationMs INT,

  -- AI Context (optional, per-meeting)
  translationContextId UUID, -- FK to TranslationContext (optional)

  -- Billing (optional, out of thesis scope — see Open decisions)
  participantCount INT DEFAULT 0,
  durationSeconds INT,
  costEstimateCents INT, -- Calculated: durationSeconds * participantCount * COST_PER_PARTICIPANT_SECOND
  billingStatus ENUM('unpaid', 'paid', 'waived') DEFAULT 'unpaid',

  -- Uniqueness
  @@unique([ownerId, createdAt]) -- Owner can't create 2 meetings in same second (not enforced, just safety)
);

-- Indexes
CREATE INDEX ON "Conference"(ownerId, startedAt DESC);
CREATE INDEX ON "Conference"(ownerId, createdAt DESC);
CREATE INDEX ON "Conference"(recordingStatus) WHERE recordingStatus != 'completed';
```

**Notes:**

- `translationContextId` is optional; if set, all participants share it (per design)
- **Built schema:** `translationContextId` was dropped 2026-11-04 — nothing read or wrote it; per-conference AI context is not stored
- `costEstimateCents` would be calculated post-meeting by the billing job (optional; see Open decisions)
- `recordingKey` format: `recordings/{conferenceId}/{ISO_TIMESTAMP}.mp4`
- No `participantInvites` column; participants join via room link or code

---

### `ConferenceParticipant`

Each user in a conference.

```sql
CREATE TABLE "ConferenceParticipant" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL,
  userId UUID NOT NULL,

  -- Presence
  joinedAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  leftAt TIMESTAMPTZ,

  -- Identity
  displayName VARCHAR(256), -- Can differ from User.name (nickname in room)
  avatarUrl VARCHAR(512), -- Snapshot at join time (User stores avatarKey, an R2 key; the URL is composed from config)

  -- Language & Voice
  sourceLanguage VARCHAR(2) NOT NULL, -- What language they speak (vi, en)
  targetLanguages VARCHAR(2)[], -- What languages they want to hear (derived from conversation.languages)
  voiceGender VARCHAR(16) DEFAULT 'female', -- female | male | neutral (for synthesis)
  voicePresetId VARCHAR(64), -- Voice id as returned by GET /translate/voices (examples illustrative, not real ids)

  -- Audio Quality
  audioLevel FLOAT DEFAULT 1.0, -- [0.0, 1.0] gain adjustment (user's output volume)
  isMuted BOOLEAN DEFAULT FALSE,

  -- Video Quality (SFU: client side bitrate control)
  videoEnabledAtJoin BOOLEAN DEFAULT TRUE,
  preferredBitrateKbps INT DEFAULT 2500, -- Client preference (SFU adapts)

  -- Speaker Attribution
  speakerId UUID, -- Links to speaker ordinal in auto-attribution (see ConferenceSpeaker)
  manualSpeakerOverride BOOLEAN DEFAULT FALSE, -- User corrected auto-attribution

  -- Metrics
  turnCount INT DEFAULT 0, -- Turns spoken by this participant
  messageCount INT DEFAULT 0, -- Chat messages

  -- Uniqueness
  @@unique([conferenceId, userId]) -- One user per room
  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id) ON DELETE CASCADE,
  FOREIGN KEY (userId) REFERENCES "User"(id)
);

-- Indexes
CREATE INDEX ON "ConferenceParticipant"(conferenceId, joinedAt);
CREATE INDEX ON "ConferenceParticipant"(userId); -- Find user's meetings
CREATE INDEX ON "ConferenceParticipant"(speakerId) WHERE speakerId IS NOT NULL;
```

**Notes:**

- `sourceLanguage` is what THEY speak; `targetLanguages` is what they want to hear
- `targetLanguages` is a copy at join time (conference.languages); doesn't update mid-meeting
- `speakerId` would be auto-populated by a speaker attribution engine (today's attribution is browser-side, capped at two voices, and persists no ordinals)
- `voicePresetId` is opaque token from `/translate/voices` (never hardcoded)

---

### `ConferenceSpeaker`

Auto-attributed speaker identities (ordinal-based, per-room).

```sql
CREATE TABLE "ConferenceSpeaker" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL,

  -- Identity
  ordinal INT NOT NULL, -- 0, 1, 2, ... (rendered as "Speaker 1", "Speaker 2")
  primaryParticipantId UUID, -- FK (may be null if speaker never confirmed)

  -- Attribution Confidence
  embedding BYTEA, -- CAM++ vector (dimension per services/local-stt/speaker/embedder.py; not verified as 512) for speaker clustering
  embeddingConfidence FLOAT, -- [0.0, 1.0] how confident is this cluster

  -- History
  firstSeenAt TIMESTAMPTZ DEFAULT NOW(),
  lastSeenAt TIMESTAMPTZ,
  turnCount INT DEFAULT 0,

  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id) ON DELETE CASCADE,
  FOREIGN KEY (primaryParticipantId) REFERENCES "ConferenceParticipant"(id) ON DELETE SET NULL
);

-- Indexes
CREATE INDEX ON "ConferenceSpeaker"(conferenceId, ordinal);
CREATE UNIQUE INDEX ON "ConferenceSpeaker"(conferenceId, ordinal); -- One ordinal per room
CREATE INDEX ON "ConferenceSpeaker"(primaryParticipantId);
```

**Notes:**

- `ordinal` is the public label ("Speaker 1", "Speaker 2")
- `primaryParticipantId` null if speaker never joined or was unidentified
- `embedding` would be the CAM++ vector used for clustering new turns. Today no voice vector is persisted anywhere, by design — see [Open decisions](./video-conferencing-architecture.md#open-decisions)
- Auto-attribution updates `embeddingConfidence` on each turn

---

## 2. Translation/Transcript Tables

### `ConferenceTurn`

Each utterance in the conference (parallel to ConversationTurn, never merged).

```sql
CREATE TABLE "ConferenceTurn" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL,
  speakerId UUID NOT NULL, -- FK to ConferenceSpeaker

  -- Audio
  audioStartMs INT NOT NULL, -- Millisecond offset from conference start
  audioDurationMs INT NOT NULL,
  audioOffsetInRecordingMs INT, -- Offset in final recording (set post-compositing)

  -- Transcription
  sourceLanguage VARCHAR(2) NOT NULL, -- What was spoken
  sourceText TEXT NOT NULL, -- Raw recognizer output (as ConversationTurn.sourceText)
  sourceTextNormalized TEXT, -- normalizeForSearch() output

  -- Translation
  translations JSONB, -- {vi: "...", en: "...", ...} partial map (keyed by language)
  translationModelUsed VARCHAR(64), -- e.g. gemini-3.5-flash-lite (a model id from translation-model-policy.ts)
  translationCostMicros INT, -- Estimated API cost (for billing; optional)

  -- Speaker Attribution
  embedding BYTEA, -- CAM++ vector of this turn (persisting it is an open decision)
  embeddingConfidence FLOAT, -- Cosine similarity to cluster

  -- Display
  displayText TEXT, -- what the user saw (merges multi-turn); ConversationTurn keeps this separate from searchText
  isMergedDisplay BOOLEAN DEFAULT FALSE, -- Part of a display group (turns 1-3 show as turn 1)

  -- Metadata
  createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id) ON DELETE CASCADE,
  FOREIGN KEY (speakerId) REFERENCES "ConferenceSpeaker"(id) ON DELETE RESTRICT
);

-- Indexes
CREATE INDEX ON "ConferenceTurn"(conferenceId, audioStartMs); -- Query by time
CREATE INDEX ON "ConferenceTurn"(speakerId); -- Query by speaker
CREATE INDEX ON "ConferenceTurn"(createdAt DESC); -- Recent turns
CREATE INDEX ON "ConferenceTurn"(sourceTextNormalized) USING GIN (pg_trgm); -- Trigram search (today: gin_trgm_ops on ConversationTurn.searchText)
CREATE INDEX ON "ConferenceTurn"(translations) USING GIN; -- Search translations
```

**Notes:**

- **NO MERGE across participants.** Each turn is independent; route to all others.
- `translations` is a partial map; only keys actually translated are present
- `sourceTextNormalized` for search (diacritic-insensitive, lowercase), the role `ConversationTurn.searchText` plays today via `normalizeForSearch`; that column also folds `displayText` and every translation, not only the source
- `audioStartMs` is relative to conference start, NOT to participant join
- **Built schema:** `audioStartMs`, `audioDurationMs`, `searchText` and the `(conferenceId, audioStartMs)` index were dropped 2026-11-04; turns are ordered by `createdAt` through a `(conferenceId, createdAt)` index, and conference turns have no search column
- `displayText` would be kept in sync by client-side display-group merge (as `ConversationTurn` rows are written after the client merges blocks). In the current schema search reads `searchText`, not `displayText`

---

### `ConferenceSubtitle` (Optional, for rendering performance)

Cache of rendered subtitles (if real-time rendering is slow).

```sql
CREATE TABLE "ConferenceSubtitle" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL,
  turnId UUID NOT NULL,

  -- Target participant
  participantId UUID NOT NULL,

  -- Content
  targetLanguage VARCHAR(2) NOT NULL,
  translatedText TEXT NOT NULL, -- The subtitle to show

  -- Timing
  startMs INT NOT NULL,
  endMs INT NOT NULL,

  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id) ON DELETE CASCADE,
  FOREIGN KEY (turnId) REFERENCES "ConferenceTurn"(id) ON DELETE CASCADE,
  FOREIGN KEY (participantId) REFERENCES "ConferenceParticipant"(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX ON "ConferenceSubtitle"(conferenceId, startMs, endMs); -- Render query
```

**Notes:**

- Optional table; omit if rendering in real-time is fast enough
- Useful for pre-computing subtitles for recording playback

---

## 3. Messaging Tables

### `ConferenceMessage`

Chat messages during the conference.

```sql
CREATE TABLE "ConferenceMessage" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL,
  participantId UUID NOT NULL,

  -- Content
  text TEXT NOT NULL,
  sourceLanguage VARCHAR(2) NOT NULL,

  -- Attachments (optional)
  attachments JSONB, -- [{type: "image", url: "...", size: ...}, ...]

  -- Metadata
  createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id) ON DELETE CASCADE,
  FOREIGN KEY (participantId) REFERENCES "ConferenceParticipant"(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX ON "ConferenceMessage"(conferenceId, createdAt DESC);
CREATE INDEX ON "ConferenceMessage"(participantId);
```

**Notes:**

- No edit/delete; messages are immutable (set createdAt, no updatedAt)
- `sourceLanguage` is the author's language (for auto-translation opt-in)
- Search is optional; use `text` directly without `pg_trgm` unless high volume

---

### `ConferenceMessageTranslation` (Optional, cached)

Auto-translated versions of messages.

```sql
CREATE TABLE "ConferenceMessageTranslation" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  messageId UUID NOT NULL,

  -- Translation
  targetLanguage VARCHAR(2) NOT NULL,
  translatedText TEXT NOT NULL,

  FOREIGN KEY (messageId) REFERENCES "ConferenceMessage"(id) ON DELETE CASCADE,
  @@unique([messageId, targetLanguage])
);
```

**Notes:**

- Only created if message translation is opt-in and user requests
- Cached; re-translation only on explicit user action

---

## 4. Recording & Metadata

### `ConferenceRecording`

Metadata for a completed recording.

```sql
CREATE TABLE "ConferenceRecording" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL UNIQUE,

  -- Storage (R2 is S3-compatible; today's bucket comes from R2_BUCKET and is public-read)
  s3Key VARCHAR(512), -- recordings/{conferenceId}/{timestamp}.mp4
  s3Bucket VARCHAR(64) DEFAULT 'chatofy-prod', -- assumption: no such bucket is configured today

  -- Video Properties
  videoCodec VARCHAR(32), -- vp8, h264
  widthPx INT DEFAULT 1280,
  heightPx INT DEFAULT 720,
  fpsNum INT DEFAULT 60,
  bitrateMbps FLOAT DEFAULT 2.5,

  -- Audio Tracks
  audioTracks JSONB, -- [{lang: "vi", speakerId: UUID, codec: "opus"}, {lang: "en", ...}]
  audioSampleRate INT DEFAULT 16000,

  -- Duration
  videoLengthMs INT,

  -- Status & Errors
  status ENUM('pending', 'compositing', 'completed', 'failed') DEFAULT 'pending',
  errorMessage TEXT,

  -- Metadata
  createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  startedAt TIMESTAMPTZ,
  completedAt TIMESTAMPTZ,

  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX ON "ConferenceRecording"(status) WHERE status != 'completed';
CREATE INDEX ON "ConferenceRecording"(createdAt DESC);
```

**Notes:**

- An async job would populate this after the conference ends
- Recording access is an open decision: the current bucket is public-read and a prefix is not an access boundary ([Bucket layout](./architecture/authentication.md#bucket-layout-and-the-one-rule-that-governs-it))
- `audioTracks` is JSONB for flexibility (future: multiple TTS languages)
- `s3Key` is the source of truth (not URL); URL composed at response time

---

## 5. Billing & Analytics (optional, out of thesis scope)

> Kept as designed, pending a decision: Chatofy is a non-commercial graduation thesis and
> its default Vietnamese STT model is licensed for academic use only. See
> [Open decisions](./video-conferencing-architecture.md#open-decisions).

### `ConferenceBillingLine`

Per-conference billing record.

```sql
CREATE TABLE "ConferenceBillingLine" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conferenceId UUID NOT NULL UNIQUE,
  ownerId UUID NOT NULL,

  -- Metrics
  participantCount INT,
  durationSeconds INT,

  -- Costs (all in cents USD)
  sttCostCents INT, -- STT API cost (STT is always the self-hosted sidecar, so 0 today)
  translationCostCents INT, -- Gemini API cost
  ttsCostCents INT, -- TTS API cost (if using cloud)
  recordingStorageCostCents INT, -- R2 storage

  -- Rate Card
  costPerParticipantMinute INT, -- Your rate (cents)
  baseChargeCents INT, -- Calculated: costPerParticipantMinute * participantCount * durationSeconds / 60

  -- Payment
  status ENUM('unbilled', 'billed', 'paid', 'waived') DEFAULT 'unbilled',
  invoiceId VARCHAR(256), -- Link to payment processor

  createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  billedAt TIMESTAMPTZ,

  FOREIGN KEY (conferenceId) REFERENCES "Conference"(id),
  FOREIGN KEY (ownerId) REFERENCES "User"(id)
);

-- Indexes
CREATE INDEX ON "ConferenceBillingLine"(ownerId, billedAt DESC);
CREATE INDEX ON "ConferenceBillingLine"(status) WHERE status != 'paid';
```

**Notes:**

- `baseChargeCents` = cost per participant-minute × participants × duration
- Additional costs (STT, TTS) summed separately for analytics
- Create a billing endpoint in `apps/api` to list a user's charges (PostgREST is not part of the stack)

---

## 6. AI Context (Reuse from Conversation)

### Extend `TranslationContext`

Exists today; the proposal reuses it for per-meeting context. The owning definition is
`model TranslationContext` in `apps/api/prisma/workspace/schema.prisma`: a `cuid()` id, a plain
`ownerId`, a browser-minted `clientId` unique per owner, `name`, `topic`, `hotwords`,
`style`, and `GlossaryTerm` children. It deliberately has no relation to
`Conversation` today.

```sql
-- Reference it in Conference (proposed):
ALTER TABLE "Conference"
ADD COLUMN translationContextId UUID,
ADD FOREIGN KEY (translationContextId) REFERENCES "TranslationContext"(id);
```

**Usage:** Conference.translationContextId → shared by all participants

---

## 7. Constraints & Uniqueness

### Enforced Constraints

```sql
-- One user per conference
@@unique([conferenceId, userId]) ON ConferenceParticipant

-- One translation per message per language
@@unique([messageId, targetLanguage]) ON ConferenceMessageTranslation

-- One recording per conference
@@unique([conferenceId]) ON ConferenceRecording

-- One billing line per conference (optional billing tables)
@@unique([conferenceId]) ON ConferenceBillingLine
```

### Business Rules (App Logic)

```
1. ConferenceParticipant.sourceLanguage must be in Conference.languages
2. ConferenceParticipant.targetLanguages ⊆ Conference.languages
3. ConferenceTurn.sourceLanguage must match ConferenceParticipant.sourceLanguage
4. ConferenceSpeaker.ordinal < 6 (assumed max participants; unverified)
5. Recording.status='completed' ⟹ Conference.recordingKey IS NOT NULL
6. ConferenceBillingLine.status='billed' ⟹ Conference.endedAt IS NOT NULL
```

---

## 8. Data Retention & Cleanup

### Archive Policy

```
Retention Period:
├─ Active conference:       7 days (keep live subtitles in memory)
├─ Ended, pre-summary:      30 days (generate minutes async)
├─ Completed + summary:     90 days (archive to cold storage)
└─ Deleted by user:         0 days (hard delete immediately)

Cleanup Query (monthly):
DELETE FROM "ConferenceMessage" WHERE conferenceId IN (
  SELECT id FROM "Conference"
  WHERE endedAt < NOW() - INTERVAL '90 days'
  AND recordingStatus = 'completed'
);

Archive Recording:
├─ Move `recordings/{id}.mp4` from R2 → Glacier (AWS)
├─ Keep metadata in DB, update s3Key → glacier://...
├─ User retrieves via presigned URL (48hr validity)
```

---

## 9. Migration Strategy

### Initial Migration (Week 1)

```sql
-- Phase 1: Create all new tables (no FK yet)
CREATE TABLE "Conference" (...);
CREATE TABLE "ConferenceParticipant" (...);
... etc

-- Phase 2: Add FKs
ALTER TABLE "ConferenceParticipant" ADD CONSTRAINT fk_conference FOREIGN KEY (...);
... etc

-- Phase 3: Create indexes
CREATE INDEX ON "Conference"(ownerId, startedAt DESC);
... etc

-- Phase 4: Add GIN index for full-text search (may take time)
CREATE INDEX ON "ConferenceTurn"(sourceTextNormalized) USING GIN (pg_trgm);
```

### Prisma Schema Fragment

This is the canonical representation following `apps/api/prisma/conference/schema.prisma` conventions.
The SQL DDL blocks in §§1–5 are historical sketches; use these models when writing the
migration.

```prisma
// Meeting room. ownerId is the creator's JWT subject — no User relation
// (same pattern as Conversation, MeetingMinutes, TranslationContext).
// 'status' validated as 'waiting'|'active'|'ended' at the app boundary.
model Conference {
  id                   String   @id @default(cuid())
  ownerId              String
  title                String?
  startedAt            DateTime?
  endedAt              DateTime?
  // 'waiting' | 'active' | 'ended'
  status               String   @default("waiting")
  // Optional: links to a TranslationContext row (same owner)
  translationContextId String?
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt

  participants ConferenceParticipant[]
  turns        ConferenceTurn[]
  messages     ConferenceMessage[]

  @@index([ownerId, createdAt(sort: Desc)])
}

// One participant slot per room. userId is the JWT subject; no User relation.
// sourceLanguage / targetLanguages use LanguageCode values ('vi', 'en').
// 'status' validated as 'joined'|'left' at the boundary.
model ConferenceParticipant {
  id              String    @id @default(cuid())
  conferenceId    String
  userId          String
  displayName     String?
  sourceLanguage  String
  // 'joined' | 'left'
  status          String    @default("joined")
  joinedAt        DateTime  @default(now())
  leftAt          DateTime?

  conference Conference     @relation(fields: [conferenceId], references: [id], onDelete: Cascade)
  turns      ConferenceTurn[]
  messages   ConferenceMessage[]

  @@unique([conferenceId, userId])
  @@index([conferenceId])
  @@index([userId])
}

// One utterance per participant turn. Mirrors ConversationTurn but is never merged.
// translations is a partial map {vi: "...", en: "..."} — only translated keys present.
// Speaker embeddings deferred (Open decision 5).
model ConferenceTurn {
  id             String   @id @default(cuid())
  conferenceId   String
  participantId  String
  sourceLanguage String
  sourceText     String
  // Diacritic-insensitive lowercase copy for search (normalizeForSearch)
  searchText     String?
  // {vi: "...", en: "..."} partial map
  translations   Json?
  audioStartMs   Int?
  audioDurationMs Int?
  createdAt      DateTime @default(now())

  conference   Conference           @relation(fields: [conferenceId], references: [id], onDelete: Cascade)
  participant  ConferenceParticipant @relation(fields: [participantId], references: [id], onDelete: Cascade)

  @@index([conferenceId, audioStartMs])
  @@index([participantId])
}

// Chat messages. Immutable — no updatedAt.
model ConferenceMessage {
  id             String   @id @default(cuid())
  conferenceId   String
  participantId  String
  text           String
  sourceLanguage String
  createdAt      DateTime @default(now())

  conference  Conference           @relation(fields: [conferenceId], references: [id], onDelete: Cascade)
  participant ConferenceParticipant @relation(fields: [participantId], references: [id], onDelete: Cascade)

  @@index([conferenceId, createdAt(sort: Desc)])
}
```

**Deferred models (not in initial migration):**

- `ConferenceSpeaker` / `ConferenceTurn.embedding` — acoustic speaker attribution via CAM++
  embeddings is deferred (Open decision 5). With one audio track per participant the speaker
  identity is available from the WebRTC track without acoustic clustering.
- `ConferenceRecording` — deferred until recording access policy is settled (Open decision 6).
- `ConferenceBillingLine` — deferred out of thesis scope (Open decision 3).

---

## 10. Query Examples

### Get conference transcript for summary

```sql
SELECT
  t.id,
  s.ordinal AS speaker_ordinal,
  t.sourceText,
  t.translations->>'en' AS translatedToEnglish,
  t.audioStartMs,
  t.audioDurationMs
FROM "ConferenceTurn" t
JOIN "ConferenceSpeaker" s ON t.speakerId = s.id
WHERE t.conferenceId = $1
ORDER BY t.audioStartMs;
```

### Find user's past meetings

```sql
SELECT DISTINCT c.*
FROM "Conference" c
JOIN "ConferenceParticipant" cp ON c.id = cp.conferenceId
WHERE cp.userId = $1 AND c.endedAt IS NOT NULL
ORDER BY c.endedAt DESC
LIMIT 20;
```

### Search transcript for a keyword

```sql
SELECT DISTINCT c.id, c.title
FROM "ConferenceTurn" t
JOIN "Conference" c ON t.conferenceId = c.id
WHERE c.ownerId = $1
AND t.sourceTextNormalized % $2 -- pg_trgm similarity
ORDER BY t.audioStartMs;
```

### Calculate costs for a meeting (optional billing)

```sql
SELECT
  c.id,
  COUNT(DISTINCT cp.id) AS participant_count,
  EXTRACT(EPOCH FROM (c.endedAt - c.startedAt)) / 60 AS duration_minutes,
  (EXTRACT(EPOCH FROM (c.endedAt - c.startedAt)) / 60) * COUNT(DISTINCT cp.id) * $1 AS estimated_cost_cents
FROM "Conference" c
LEFT JOIN "ConferenceParticipant" cp ON c.id = cp.conferenceId
WHERE c.id = $2
GROUP BY c.id;
```

---

## 11. Normalization & Dependencies

| Table                        | Depends On                                        | Key FK                                        |
| ---------------------------- | ------------------------------------------------- | --------------------------------------------- |
| Conference                   | User                                              | ownerId                                       |
| ConferenceParticipant        | Conference, User, TranslationContext              | conferenceId, userId                          |
| ConferenceSpeaker            | Conference, ConferenceParticipant                 | conferenceId, primaryParticipantId (nullable) |
| ConferenceTurn               | Conference, ConferenceSpeaker                     | conferenceId, speakerId                       |
| ConferenceMessage            | Conference, ConferenceParticipant                 | conferenceId, participantId                   |
| ConferenceMessageTranslation | ConferenceMessage                                 | messageId                                     |
| ConferenceSubtitle           | Conference, ConferenceTurn, ConferenceParticipant | conferenceId, turnId, participantId           |
| ConferenceRecording          | Conference                                        | conferenceId (unique)                         |
| ConferenceBillingLine        | Conference, User                                  | conferenceId, ownerId                         |

**Circular dependencies:** None (clean DAG)

---

## 12. Performance Considerations

### Indexes for Common Queries

| Query Pattern            | Index                                                      |
| ------------------------ | ---------------------------------------------------------- |
| "Get recent conferences" | `Conference(ownerId, startedAt DESC)`                      |
| "Get participant list"   | `ConferenceParticipant(conferenceId, joinedAt)`            |
| "Search transcript"      | `ConferenceTurn(sourceTextNormalized) USING GIN (pg_trgm)` |
| "Get speaker's turns"    | `ConferenceTurn(speakerId)`                                |
| "Get messages in order"  | `ConferenceMessage(conferenceId, createdAt DESC)`          |
| "Find failed recordings" | `ConferenceRecording(status)` WHERE status != 'completed'  |

### Partition Strategy (Optional, for scale)

```sql
-- If conference table grows > 100M rows, partition by ownerId
CREATE TABLE "Conference_Partitioned" (
  ...
) PARTITION BY HASH (ownerId) PARTITIONS 256;
```

---

## Appendix: Comparison to ConversationTurn

| Field               | ConversationTurn                                                              | ConferenceTurn                     | Reason                             |
| ------------------- | ----------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------- |
| Merge strategy      | One row per displayed block (client merges before save)                       | No merge (one per speaker)         | Multi-participant, no merge        |
| Participant         | One account; `speakerRole` speaker_a/speaker_b                                | Multi-participant (6 max, assumed) | Routing change                     |
| Speaker attribution | Shipped, browser-side, ≤2 voices; only the confirmed `speakerLabel` is stored | Mandatory + embedding              | Conference identifies all speakers |
| Audio offset        | `offsetMs` from conversation `startedAt`                                      | Relative to conference start       | Recording sync                     |
| Translation targets | `translations` JSON map, one key per destination language                     | Multiple (each listener's lang)    | Fan-out architecture               |

---

**Document Version:** 1.0  
**Last Updated:** 2026-09-29 (reconciled with the current system 2026-10-05)
