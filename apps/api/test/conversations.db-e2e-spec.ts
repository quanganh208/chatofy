import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// Conversation history against a REAL Postgres.
//
// There is no fast counterpart: everything worth asserting here is a property of
// the durable store — the compound `(ownerId, clientId)` unique that scopes a
// conversation to its owner, that a re-save REPLACES the turns rather than
// appending, that concurrent saves by one account cannot violate a unique or
// store a transcript neither of them wrote, and that deleting a conversation
// takes its turns with it. An in-memory double would prove only that the double
// agrees with itself.
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  detectConversationLanguages,
  HISTORY_LIMITS,
  isAutoDetectConversation,
  speakerRoleFor,
  conversationListResponseSchema,
  conversationResponseSchema,
  conversationSummaryResponseSchema,
  type Conversation,
} from '@chatofy/types';
import { AppModule } from '../src/app.module';
import type { PrismaClient } from '@prisma/client';
import { requestIdMiddleware } from '../src/libs/common/middleware/request-id.middleware';
import { registerNarrowBodyLimits } from '../src/libs/common/middleware/narrow-body-limits';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import { errorBody, successBody } from './utils/response-body';
import {
  CONVERSATION_AUDIO_STORAGE,
  ConversationAudioUnavailableError,
  type ConversationAudioStorage,
  type ConversationAudioObject,
} from '../src/libs/storage/interfaces/conversation-audio-storage.interface';
import {
  CONVERSATION_STORE,
  type ConversationStore,
} from '../src/services/workspace/conversations/interfaces/conversation-store.interface';
import { openWholeDatabaseClient } from './utils/whole-database-client';

/** Namespaced per run so a reused database does not collide with itself. */
const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/**
 * A save body as a client sends it — `SaveConversationRequest`'s
 * language-keyed shape, typed loosely enough that a case can build a body the
 * schema refuses.
 *
 * `offsetMs` and `audioOffsetMs` are optional for the same reason they always
 * were: a real body may omit either, and two cases below assert exactly that — the
 * cross-process round trip expects `offsetMs: null` on turns whose body never
 * carried one, and "a save that omits audioOffsetMs" deletes the key before it
 * sends.
 */
interface SaveConversationBody {
  languages: string[];
  startedAt: string;
  endedAt: string;
  turns: Array<{
    position: number;
    speakerRole: 'speaker_a' | 'speaker_b';
    speakerLabel: string | null;
    sourceText: string;
    displayText: string | null;
    sourceLanguages: string[];
    translations: Record<string, string>;
    offsetMs?: number | null;
  }>;
  audioOffsetMs?: number | null;
  pausedMs?: number;
}

describe('Conversation history (db-e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let alice: Identity;
  let bob: Identity;
  // Constructed at describe time, not in a hook: the module factory above closes
  // over it, and a `beforeAll` assignment would be too late.
  const audioStorage = new InMemoryConversationAudioStorage();

  beforeAll(async () => {
    // The recording store is the ONE provider this suite substitutes, and it is
    // substituted on the single app rather than on a second one. An earlier draft
    // built a parallel `Test.createTestingModule` for the audio cases; two Nest
    // apps over one Postgres is what made ordinary conversation saves start
    // answering 400 in the second app. One app, one override.
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CONVERSATION_AUDIO_STORAGE)
      .useValue(audioStorage)
      // The throttle is real and deliberately tight on the upload route — 6/min,
      // because a 32 MB body is what it bounds. This suite uploads far more often
      // than any person would, and what it is testing is the ROUTES: ownership,
      // sniffing, the parser ceiling, the delete ordering. Leaving the throttle in
      // would make the suite assert rate limiting by accident and answer 429 for
      // the cases that matter.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.use(requestIdMiddleware);
    // The same two registrations `bootstrap` performs, in the same order — and
    // both are load-bearing. The narrow limits must come first, because
    // body-parser marks a request it has read and every later parser skips it.
    // The global parser must then be registered EXPLICITLY: Nest only installs
    // its own when none is applied yet, so the narrow one above would otherwise
    // silently leave every other route with an unparsed body.
    registerNarrowBodyLimits(app);
    app.useBodyParser('json', { limit: '12mb' });
    await app.init();

    prisma = openWholeDatabaseClient();
    alice = await registerAndLogin(app, {
      email: `alice-${run}@conv-db-e2e.example.com`,
    });
    bob = await registerAndLogin(app, {
      email: `bob-${run}@conv-db-e2e.example.com`,
    });
  });

  afterAll(async () => {
    await prisma.conversation.deleteMany({
      where: { ownerId: { in: [alice.userId, bob.userId] } },
    });
    await prisma.user.deleteMany({ where: { email: { contains: run } } });
    await app.close();
    await prisma.$disconnect();
  });

  it('saves a conversation and reads it back after a fresh app instance', async () => {
    const id = randomUUID();
    await put(id, alice, body()).expect(200);

    // A SECOND Nest instance on the same database: an in-process cache would
    // sail through a same-app read, so the point is that nothing survives in
    // memory between the write and the read.
    const second = await bootSecondApp();
    try {
      const res = await request(second.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);

      expect(conversationOf(res)).toMatchObject({
        conversationId: id,
        languages: ['vi', 'en'],
        turnCount: 2,
        preview: 'xin chào',
      });
      // Exactly the stored columns come back on every turn: no legacy
      // `targetText` is derived on read.
      expect(conversationOf(res).turns).toEqual([
        {
          position: 0,
          speakerRole: 'speaker_a',
          speakerLabel: 'Ana',
          sourceText: 'xin chao',
          displayText: 'xin chào',
          sourceLanguages: ['vi'],
          translations: { en: 'hello' },
          offsetMs: null,
        },
        {
          position: 1,
          speakerRole: 'speaker_b',
          speakerLabel: null,
          sourceText: 'khoẻ không',
          displayText: null,
          sourceLanguages: ['en'],
          translations: { vi: 'how are you' },
          // Null on both turns: this body predates timestamps and omits the
          // field, which the schema defaults rather than refuses — the
          // stale-bundle case, asserted here end to end.
          offsetMs: null,
        },
      ]);
    } finally {
      await second.close();
    }
  });

  it("answers 404 for another user's conversation, identically to an absent one", async () => {
    const id = randomUUID();
    await put(id, alice, body()).expect(200);

    const foreign = await request(app.getHttpServer())
      .get(`/conversations/${id}`)
      .set('authorization', bob.bearer)
      .expect(404);

    const absent = await request(app.getHttpServer())
      .get(`/conversations/${randomUUID()}`)
      .set('authorization', bob.bearer)
      .expect(404);

    // Identical apart from the envelope meta (a fresh requestId and timestamp
    // per request) and the id each message echoes back. Anything else that
    // differed would say whether the conversation exists.
    expect(comparableError(foreign)).toEqual(comparableError(absent));
  });

  it('a re-save replaces the stored turns rather than appending them', async () => {
    const id = randomUUID();
    await put(id, alice, body()).expect(200);

    const shorter = body();
    shorter.turns = [{ ...body().turns[0]!, speakerLabel: 'Renamed' }];
    await put(id, alice, shorter).expect(200);

    const res = await request(app.getHttpServer())
      .get(`/conversations/${id}`)
      .set('authorization', alice.bearer)
      .expect(200);

    // A merge bug would show three turns, or the old label on the first.
    expect(conversationOf(res).turns).toHaveLength(1);
    expect(conversationOf(res).turns[0]!.speakerLabel).toBe('Renamed');
    expect(conversationOf(res).turnCount).toBe(1);
  });

  it('two overlapping CREATES of one conversation both resolve without a unique violation', async () => {
    const id = randomUUID();
    // Fired without awaiting the first, and deliberately on an id that does not
    // exist yet: Prisma compiles the store's upsert to a probe SELECT followed
    // by an INSERT, so with nothing ordering them both saves probe an absent
    // row and both insert, and the loser hits @@unique([ownerId, clientId]) as a
    // P2002 — which is not retryable, and reaches the caller as a 500.
    const [first, second] = await Promise.all([
      put(id, alice, body()),
      put(id, alice, body()),
    ]);

    expect([first.status, second.status]).toEqual([200, 200]);

    const res = await request(app.getHttpServer())
      .get(`/conversations/${id}`)
      .set('authorization', alice.bearer)
      .expect(200);
    expect(conversationOf(res).turns).toHaveLength(2);
  });

  it('two overlapping REPLACES of one conversation store one of them whole', async () => {
    const id = randomUUID();
    await put(id, alice, body()).expect(200);

    // Two saves of DIFFERENT lengths, so a transcript that is the union of both
    // is distinguishable from either one of them. The hazard is that both
    // delete and then both insert: the longer save's tail would survive the
    // shorter one, which is a transcript neither operator wrote.
    const short = body();
    short.turns = [{ ...short.turns[0]!, sourceText: 'chi mot cau' }];
    const long = body();
    long.turns = [
      ...long.turns,
      {
        position: 2,
        speakerRole: 'speaker_a' as const,
        speakerLabel: null,
        sourceText: 'cau thu ba',
        displayText: null,
        sourceLanguages: ['vi'],
        translations: { en: 'a third line' },
      },
    ];

    const [first, second] = await Promise.all([
      put(id, alice, short),
      put(id, alice, long),
    ]);
    expect([first.status, second.status]).toEqual([200, 200]);

    const res = await request(app.getHttpServer())
      .get(`/conversations/${id}`)
      .set('authorization', alice.bearer)
      .expect(200);
    // One save's, whole — one turn or three, never three whose first is the
    // short save's text, and never a count that belongs to neither body.
    const stored = (res.body as { data: { conversation: Conversation } }).data
      .conversation.turns;
    expect([1, 3]).toContain(stored.length);
    expect(stored.map((turn) => turn.sourceText)).toEqual(
      stored.length === 1
        ? ['chi mot cau']
        : long.turns.map((turn) => turn.sourceText),
    );
  });

  it('eight concurrent saves by one owner all answer 200', async () => {
    // The shape that made this route's SERIALIZABLE replace answer 500 roughly
    // 60% of the time: eight replaces fired together by one account. They share
    // no row — the conflict was table-wide, on the turn pages and the trigram
    // index — so nothing about the ids makes this safe. Each save waits for the
    // owner's lock instead of aborting.
    const ids = Array.from({ length: 8 }, () => randomUUID());
    await Promise.all(ids.map((id) => put(id, alice, body())));

    const statuses = await Promise.all(
      ids.map(async (id) => (await put(id, alice, body())).status),
    );
    expect(statuses).toEqual(Array.from({ length: 8 }, () => 200));
  });

  it('deleting a conversation removes its turns', async () => {
    const id = randomUUID();
    await put(id, alice, body()).expect(200);

    const row = await prisma.conversation.findUniqueOrThrow({
      where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
      select: { id: true },
    });

    await request(app.getHttpServer())
      .delete(`/conversations/${id}`)
      .set('authorization', alice.bearer)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/conversations/${id}`)
      .set('authorization', alice.bearer)
      .expect(404);

    // The cascade, asserted directly rather than inferred from the 404 above —
    // a parent delete that orphaned its children would still 404 on the read.
    expect(
      await prisma.conversationTurn.count({
        where: { conversationId: row.id },
      }),
    ).toBe(0);
  });

  it("refuses to delete another user's conversation and leaves it intact", async () => {
    const id = randomUUID();
    await put(id, alice, body()).expect(200);
    const row = await prisma.conversation.findUniqueOrThrow({
      where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
      select: { id: true },
    });

    await request(app.getHttpServer())
      .delete(`/conversations/${id}`)
      .set('authorization', bob.bearer)
      .expect(404);

    // Asserted on the ROWS, not only through Alice's read. Dropping `ownerId`
    // from the delete filter compiles, answers 204, and destroys a conversation
    // the caller does not own — with its turns and its minutes through the
    // cascade. It is the one route in this feature whose damage cannot be
    // undone, so the survival of the data is what is asserted.
    expect(await prisma.conversation.count({ where: { id: row.id } })).toBe(1);
    expect(
      await prisma.conversationTurn.count({
        where: { conversationId: row.id },
      }),
    ).toBe(2);

    const still = await request(app.getHttpServer())
      .get(`/conversations/${id}`)
      .set('authorization', alice.bearer)
      .expect(200);
    expect(conversationOf(still).turns).toHaveLength(2);
  });

  it('refuses a save over HISTORY_LIMITS.MAX_TOTAL_CHARS with 400', async () => {
    const oversized = body();
    // Under the per-field cap, over the total: the sum is what is refused, and
    // a per-field-only check would let this through.
    oversized.turns = Array.from(
      { length: Math.ceil(HISTORY_LIMITS.MAX_TOTAL_CHARS / 3_000) + 1 },
      (_, position) => ({
        position,
        speakerRole: 'speaker_a' as const,
        speakerLabel: null,
        sourceText: 'x'.repeat(3_000),
        displayText: null,
        sourceLanguages: ['vi'],
        translations: { en: '' },
      }),
    );

    await put(randomUUID(), alice, oversized).expect(400);
  });

  it('refuses a body over the parser ceiling with 413, before it is parsed', async () => {
    // Deliberately NOT valid JSON past the first bytes: a 413 here proves the
    // parser refused on length. If the ceiling were only the zod refine, this
    // would have been read, JSON.parsed and answered 400 instead.
    const res = await request(app.getHttpServer())
      .put(`/conversations/${randomUUID()}`)
      .set('authorization', alice.bearer)
      .set('content-type', 'application/json')
      .send(`{"pad":"${'x'.repeat(2 * 1024 * 1024)}"}`)
      .expect(413);

    // And it is the standard envelope, not express's HTML default: a parser
    // refusal is a client error the caller can act on, so it must not surface
    // as an opaque 500.
    expect(res.body).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_FAILED' },
    });
  });

  describe('Conversation audio recording', () => {
    // Per case, not per block: the double is shared with every other case here
    // because the app is.
    beforeEach(() => audioStorage.reset());

    it('accepts a 2 MB audio/webm body on the audio route and rejects it on the conversation route', async () => {
      const id = randomUUID();
      const webmBody = Buffer.concat([
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), // WebM magic
        Buffer.alloc(2 * 1024 * 1024 - 4, 'x'),
      ]);

      // First, create a conversation so we can upload audio to it
      await put(id, alice, body()).expect(200);

      // Audio route accepts the 2 MB WebM body
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBody)
        .expect(204);

      // But the JSON route on the conversation still 413s for 2 MB JSON
      const res = await request(app.getHttpServer())
        .put(`/conversations/${randomUUID()}`)
        .set('authorization', alice.bearer)
        .set('content-type', 'application/json')
        .send(JSON.stringify({ pad: 'x'.repeat(2 * 1024 * 1024) }))
        .expect(413);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    });

    it('upload returns 204 and sets audioKey on the row', async () => {
      const id = randomUUID();
      // Create conversation first using the original app
      await put(id, alice, body()).expect(200);

      const webmBytes = buildWebMBuffer(1024);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(204);

      const row = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { audioKey: true },
      });

      expect(row?.audioKey).toBeDefined();
      expect(row?.audioKey).toMatch(/^conversations\//);
      expect(row?.audioKey).toMatch(/\.webm$/);
    });

    it('a second upload to the same conversation reuses the same key (idempotency)', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const webmBytes1 = buildWebMBuffer(1024);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes1)
        .expect(204);

      const row1 = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { audioKey: true },
      });
      const firstKey = row1?.audioKey;

      const webmBytes2 = buildWebMBuffer(2048);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes2)
        .expect(204);

      const row2 = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { audioKey: true },
      });
      const secondKey = row2?.audioKey;

      expect(secondKey).toBe(firstKey);
      // Verify the storage was called with the same key both times
      expect(audioStorage.putCalls.length).toBe(2);
      expect(audioStorage.putCalls[0]!.key).toBe(audioStorage.putCalls[1]!.key);
    });

    it("returns 404 for another user's conversation, identically to an absent one", async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const webmBytes = buildWebMBuffer(1024);

      // Bob uploading to Alice's conversation
      const foreign = await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', bob.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(404);

      // Bob uploading to a non-existent conversation
      const absent = await request(app.getHttpServer())
        .put(
          `/conversations/${randomUUID()}/audio?offsetMs=1400&durationMs=60000`,
        )
        .set('authorization', bob.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(404);

      expect(comparableError(foreign)).toEqual(comparableError(absent));
    });

    it('refuses a body over MAX_CONVERSATION_AUDIO_BYTES with 413 before the route runs', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      // Build a buffer that exceeds the limit
      const oversized = Buffer.concat([
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), // WebM magic
        Buffer.alloc(HISTORY_LIMITS.MAX_CONVERSATION_AUDIO_BYTES, 'x'),
      ]);

      const res = await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(oversized)
        .expect(413);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    });

    it('non-WebM/MP4 body returns 415', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      // JSON bytes sent as audio/webm
      const jsonBytes = Buffer.from('{"not":"audio"}');
      const res = await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(jsonBytes)
        .expect(415);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    });

    it('empty body returns 415', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const res = await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(Buffer.alloc(0))
        .expect(415);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    });

    it('GET :id/audio returns raw bytes with no success envelope', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const webmBytes = buildWebMBuffer(1024);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(204);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}/audio`)
        .set('authorization', alice.bearer)
        .expect(200);

      // Assert no success envelope
      expect(res.body).not.toHaveProperty('success');
      expect(res.body).not.toHaveProperty('data');
      expect(res.body).not.toHaveProperty('error');

      // Assert correct content type
      expect(res.get('Content-Type')).toBe('audio/webm');

      // Assert the bytes are returned
      expect(res.body).toEqual(webmBytes);
    });

    it('GET :id/audio on a conversation with no recording returns 404', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}/audio`)
        .set('authorization', alice.bearer)
        .expect(404);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'NOT_FOUND' },
      });
    });

    it("GET :id/audio returns 404 for another user's conversation", async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const webmBytes = buildWebMBuffer(1024);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(204);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}/audio`)
        .set('authorization', bob.bearer)
        .expect(404);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'NOT_FOUND' },
      });
    });

    it('DELETE conversation with a recording deletes the object before the row', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const webmBytes = buildWebMBuffer(1024);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(204);

      const row = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { id: true, audioKey: true },
      });

      expect(row?.audioKey).toBeDefined();
      const audioKey = row!.audioKey!;

      // Delete the conversation
      await request(app.getHttpServer())
        .delete(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(204);

      // Verify the delete was called on storage first
      expect(audioStorage.deleteCalls).toContain(audioKey);

      // Verify the row is gone
      const deletedRow = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
      });
      expect(deletedRow).toBeNull();
    });

    it('when storage delete fails, both object and row remain and response is 409', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const webmBytes = buildWebMBuffer(1024);
      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(webmBytes)
        .expect(204);

      const row = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { id: true, audioKey: true },
      });

      expect(row?.audioKey).toBeDefined();

      // Make storage fail on delete
      audioStorage.failDelete = true;

      // Delete the conversation. The object goes first, so refusing to remove
      // it stops the request before the row is touched: the 409 means nothing
      // was deleted, which is what both the history screen's delete control
      // and the deployment guide take it to mean.
      const res = await request(app.getHttpServer())
        .delete(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(409);

      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'CONFLICT' },
      });

      // Both halves survive, so a retry once storage recovers can still finish
      // the job — the recovery the object-before-row order exists to preserve.
      const stillThere = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { audioKey: true },
      });
      expect(stillThere).not.toBeNull();
      expect(stillThere?.audioKey).toBe(row?.audioKey);

      // Clean up for afterAll
      audioStorage.failDelete = false;
    });

    it('valid MP4 bytes are accepted', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      // Build valid MP4 magic: 00 00 00 18 'ftyp' 'M4A '
      const mp4Bytes = Buffer.concat([
        Buffer.from([0x00, 0x00, 0x00, 0x18]), // box size
        Buffer.from('ftyp'), // box type
        Buffer.from('M4A '),
        Buffer.alloc(1024 - 12, 'x'),
      ]);

      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/mp4')
        .send(mp4Bytes)
        .expect(204);

      const row = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { audioKey: true },
      });

      expect(row?.audioKey).toBeDefined();
      expect(row?.audioKey).toMatch(/\.m4a$/);
    });

    it('GET returns MP4 with correct content type', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const mp4Bytes = Buffer.concat([
        Buffer.from([0x00, 0x00, 0x00, 0x18]),
        Buffer.from('ftyp'),
        Buffer.from('M4A '),
        Buffer.alloc(1024 - 12, 'x'),
      ]);

      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/mp4')
        .send(mp4Bytes)
        .expect(204);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}/audio`)
        .set('authorization', alice.bearer)
        .expect(200);

      expect(res.get('Content-Type')).toBe('audio/mp4');
      expect(res.body).toEqual(mp4Bytes);
    });

    it('a non-null offsetMs round trips through GET /conversations/:id', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=2750&durationMs=45000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(buildWebMBuffer(1024))
        .expect(204);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);

      expect(conversationOf(res).audioOffsetMs).toBe(2750);
    });

    it('GET /conversations/:id reports hasRecording, audioOffsetMs and audioDurationMs', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const before = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);
      expect(conversationOf(before)).toMatchObject({
        hasRecording: false,
        audioOffsetMs: null,
        audioDurationMs: null,
      });

      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(buildWebMBuffer(1024))
        .expect(204);

      const after = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);
      expect(conversationOf(after)).toMatchObject({
        hasRecording: true,
        audioOffsetMs: 1400,
        audioDurationMs: 60000,
      });
    });

    it('a recording survives a re-save that renames a speaker', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      await request(app.getHttpServer())
        .put(`/conversations/${id}/audio?offsetMs=1400&durationMs=60000`)
        .set('authorization', alice.bearer)
        .set('Content-Type', 'audio/webm')
        .send(buildWebMBuffer(1024))
        .expect(204);

      // A full replacement that only renames a speaker — the same shape the
      // client sends after an in-app roster edit. `save` never carries the
      // recording fields, so this must not clear what the upload just wrote.
      const renamed = body();
      renamed.turns = [{ ...renamed.turns[0]!, speakerLabel: 'Renamed' }];
      await put(id, alice, renamed).expect(200);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);
      expect(conversationOf(res)).toMatchObject({
        hasRecording: true,
        audioOffsetMs: 1400,
        audioDurationMs: 60000,
      });
      expect(conversationOf(res).turns[0]!.speakerLabel).toBe('Renamed');

      await request(app.getHttpServer())
        .get(`/conversations/${id}/audio`)
        .set('authorization', alice.bearer)
        .expect(200);
    });

    it('the transcript save can carry audioOffsetMs, with no recording stored', async () => {
      // The branch the whole shared-timestamp rule rests on. With no bucket
      // configured — the normal state in development — the upload never runs,
      // so if the save could not carry this the gutter would silently fall back
      // to conversation time while the live screen had been showing media time.
      const id = randomUUID();
      const withOrigin = body();
      withOrigin.audioOffsetMs = 1400;
      await put(id, alice, withOrigin).expect(200);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);

      expect(conversationOf(res)).toMatchObject({
        audioOffsetMs: 1400,
        // Still nothing to play: the origin says where the recording BEGAN, and
        // only a stored object makes a player appear.
        hasRecording: false,
        audioDurationMs: null,
      });
    });

    it('a save that omits audioOffsetMs leaves a stored one alone', async () => {
      // The stale-bundle case, and the reason the column is written only when
      // the body carries one. A tab on the previous bundle re-saves on every
      // speaker rename; if that null reached the column it would shift every
      // timestamp in this conversation by the startup interval, permanently.
      const id = randomUUID();
      const withOrigin = body();
      withOrigin.audioOffsetMs = 1400;
      await put(id, alice, withOrigin).expect(200);

      const older = body();
      delete older.audioOffsetMs;
      await put(id, alice, older).expect(200);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);

      expect(conversationOf(res).audioOffsetMs).toBe(1400);
    });

    it('two overlapping first uploads settle on one key, leaving nothing stranded', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      // Fired without awaiting the first, as the overlapping-saves case above
      // does: two concurrent first uploads must both read "no key yet" and
      // race to claim one, or this proves nothing about the race.
      const [first, second] = await Promise.all([
        request(app.getHttpServer())
          .put(`/conversations/${id}/audio?offsetMs=1000&durationMs=5000`)
          .set('authorization', alice.bearer)
          .set('Content-Type', 'audio/webm')
          .send(buildWebMBuffer(1024)),
        request(app.getHttpServer())
          .put(`/conversations/${id}/audio?offsetMs=2000&durationMs=6000`)
          .set('authorization', alice.bearer)
          .set('Content-Type', 'audio/webm')
          .send(buildWebMBuffer(2048)),
      ]);

      expect(first.status).toBe(204);
      expect(second.status).toBe(204);

      const row = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
        select: { audioKey: true },
      });

      // Two different keys here would mean one attempt's object survives in
      // the bucket with nothing left pointing at it.
      expect(audioStorage.putCalls).toHaveLength(2);
      expect(audioStorage.putCalls[0]!.key).toBe(audioStorage.putCalls[1]!.key);
      expect(row?.audioKey).toBe(audioStorage.putCalls[0]!.key);
    });

    // Fires the two requests together and checks the invariant that must hold
    // whichever way they land. It does NOT reproduce a chosen interleaving —
    // against a warm local Postgres this resolves the same way nearly every
    // time, and it passed against the ordering bug it looks like it covers.
    // `conversations.service.spec.ts` is where each ordering is driven
    // deliberately; this case is the end-to-end floor under it.
    it('leaves no stored object behind whichever way an upload and a delete land', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const [uploadRes, deleteRes] = await Promise.all([
        request(app.getHttpServer())
          .put(`/conversations/${id}/audio?offsetMs=1000&durationMs=5000`)
          .set('authorization', alice.bearer)
          .set('Content-Type', 'audio/webm')
          .send(buildWebMBuffer(1024)),
        request(app.getHttpServer())
          .delete(`/conversations/${id}`)
          .set('authorization', alice.bearer),
      ]);

      // The delete always succeeds — it is the only delete in flight and the
      // row exists when the test starts. The upload either lands before the
      // delete claims the row (204) or finds the row already gone (404); both
      // are honest answers to a real race, not a bug on their own.
      expect(deleteRes.status).toBe(204);
      expect([204, 404]).toContain(uploadRes.status);

      const row = await prisma.conversation.findUnique({
        where: { ownerId_clientId: { ownerId: alice.userId, clientId: id } },
      });
      expect(row).toBeNull();

      // The row is gone, so NOTHING may still be holding bytes — an object left
      // here is reachable by URL on a public-read bucket with nothing pointing
      // at it, which is the whole failure this ordering exists to prevent.
      //
      // Asserted on the surviving contents rather than on `deleteCalls`: a
      // delete IS recorded for the key in the interleaving that strands it,
      // because the delete ran first against a key that was claimed but whose
      // bytes had not landed yet. A `toContain` on the call log passes there
      // while the object survives, which makes it order-blind to the one
      // ordering that matters.
      expect(audioStorage.storedKeys).toEqual([]);
    });
  });

  describe('rename', () => {
    function patch(id: string, who: Identity, payload: unknown): request.Test {
      return request(app.getHttpServer())
        .patch(`/conversations/${id}`)
        .set('authorization', who.bearer)
        .send(payload as object);
    }

    it('renames, trims, re-indexes the title for search, and survives a later generated title', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const res = await patch(id, alice, {
        title: '  Họp ngân sách quý  ',
      }).expect(200);
      expect(
        successBody(res, conversationSummaryResponseSchema).data.conversation,
      ).toMatchObject({
        conversationId: id,
        title: 'Họp ngân sách quý',
        turnCount: 2,
      });

      const row = await prisma.conversation.findFirstOrThrow({
        where: { ownerId: alice.userId, clientId: id },
        select: { title: true, searchTitle: true },
      });
      expect(row).toEqual({
        title: 'Họp ngân sách quý',
        searchTitle: 'hop ngan sach quy',
      });

      // The background pass landing after the rename finds a title and writes
      // nothing — against the real `title IS NULL` filter, not a double.
      const store = app.get<ConversationStore>(CONVERSATION_STORE);
      await expect(
        store.setTitleIfEmpty(alice.userId, id, 'Generated'),
      ).resolves.toBe(false);

      const found = await request(app.getHttpServer())
        .get('/conversations')
        .query({ q: 'ngan sach quy' })
        .set('authorization', alice.bearer)
        .expect(200);
      expect(
        pageOf(found).conversations.map((c) => [c.conversationId, c.title]),
      ).toContainEqual([id, 'Họp ngân sách quý']);
    });

    it("answers 404 for another user's conversation, identically to an absent one, and leaves it untouched", async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      const foreign = await patch(id, bob, { title: 'Mine now' }).expect(404);
      const absent = await patch(randomUUID(), bob, {
        title: 'Mine now',
      }).expect(404);

      expect(comparableError(foreign)).toEqual(comparableError(absent));
      const row = await prisma.conversation.findFirstOrThrow({
        where: { ownerId: alice.userId, clientId: id },
        select: { title: true },
      });
      expect(row.title).toBeNull();
    });

    it('refuses a blank or over-long title with 400', async () => {
      const id = randomUUID();
      await put(id, alice, body()).expect(200);

      await patch(id, alice, { title: '   ' }).expect(400);
      await patch(id, alice, {
        title: 'a'.repeat(HISTORY_LIMITS.MAX_TITLE_CHARS + 1),
      }).expect(400);
    });
  });

  it('refuses a non-uuid conversation id with 400', async () => {
    // An unvalidated id reaches a btree unique index, where Postgres refuses a
    // tuple over ~2704 bytes as a 500 — a 400 is the honest answer.
    await put('not-a-uuid', alice, body()).expect(400);
    await put('x'.repeat(4_000), alice, body()).expect(400);
  });

  it('refuses two turns at the same position with 400', async () => {
    const duplicate = body();
    duplicate.turns = [
      duplicate.turns[0]!,
      { ...duplicate.turns[1]!, position: 0 },
    ];

    // `position` is the row key. A body Postgres can never store is refused
    // here, where the answer is a 400 the client can act on — reaching the
    // store instead produces a unique violation on a body that will fail
    // identically every time, and the caller sees a 500 it reads as "retry".
    await put(randomUUID(), alice, duplicate).expect(400);
  });

  it('refuses endedAt earlier than startedAt with 400', async () => {
    const backwards = body();
    backwards.endedAt = new Date(
      Date.parse(backwards.startedAt) - 1,
    ).toISOString();
    await put(randomUUID(), alice, backwards).expect(400);
  });

  describe('paused time', () => {
    const read = async (id: string) =>
      conversationOf(
        await request(app.getHttpServer())
          .get(`/conversations/${id}`)
          .set('authorization', alice.bearer)
          .expect(200),
      );

    it('round trips pausedMs through the save, the detail and the list', async () => {
      const id = randomUUID();
      const paused = body();
      paused.pausedMs = 15_000;
      const saved = await put(id, alice, paused).expect(200);
      expect(
        successBody(saved, conversationSummaryResponseSchema).data.conversation
          .pausedMs,
      ).toBe(15_000);

      expect((await read(id)).pausedMs).toBe(15_000);

      const list = await request(app.getHttpServer())
        .get('/conversations')
        .set('authorization', alice.bearer)
        .expect(200);
      const card = (
        pageOf(list).conversations as {
          conversationId: string;
          pausedMs: number;
        }[]
      ).find((c) => c.conversationId === id);
      expect(card?.pausedMs).toBe(15_000);
    });

    it('reads 0 for a row written without the column, as every older row was', async () => {
      // Written straight to the table, the way a row from before the column
      // existed looks after the migration: the default is what it reads back.
      const id = randomUUID();
      await prisma.conversation.create({
        data: {
          ownerId: alice.userId,
          clientId: id,
          languages: ['vi', 'en'],
          startedAt: new Date(Date.now() - 60_000),
          endedAt: new Date(),
        },
      });

      expect((await read(id)).pausedMs).toBe(0);
    });

    it('a re-save without pausedMs keeps the stored total', async () => {
      // A tab on the previous bundle re-saves a rename with no such field; it
      // must not put the paused time back into the card's duration.
      const id = randomUUID();
      const paused = body();
      paused.pausedMs = 15_000;
      await put(id, alice, paused).expect(200);

      await put(id, alice, body()).expect(200);

      expect((await read(id)).pausedMs).toBe(15_000);
    });

    it('refuses more paused time than the conversation lasted with 400', async () => {
      const tooLong = body();
      tooLong.pausedMs =
        Date.parse(tooLong.endedAt) - Date.parse(tooLong.startedAt) + 1;
      await put(randomUUID(), alice, tooLong).expect(400);
    });
  });

  it('caps the list page size at MAX_PAGE_SIZE', async () => {
    await request(app.getHttpServer())
      .get(`/conversations?limit=${HISTORY_LIMITS.MAX_PAGE_SIZE + 1}`)
      .set('authorization', alice.bearer)
      .expect(400);

    const ok = await request(app.getHttpServer())
      .get(`/conversations?limit=${HISTORY_LIMITS.MAX_PAGE_SIZE}`)
      .set('authorization', alice.bearer)
      .expect(200);
    expect(Array.isArray(pageOf(ok).conversations)).toBe(true);
    expect(pageOf(ok)).toHaveProperty('nextCursor');
  });

  it('lists the caller conversations newest first and pages by cursor', async () => {
    const carol = await registerAndLogin(app, {
      email: `carol-${run}@conv-db-e2e.example.com`,
    });
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of ids) await put(id, carol, body()).expect(200);

    const first = await request(app.getHttpServer())
      .get('/conversations?limit=2')
      .set('authorization', carol.bearer)
      .expect(200);
    expect(
      pageOf(first).conversations.map(
        (c: { conversationId: string }) => c.conversationId,
      ),
    ).toEqual([ids[2], ids[1]]);
    expect(pageOf(first).nextCursor).not.toBeNull();

    const next = await request(app.getHttpServer())
      .get(`/conversations?limit=2&cursor=${pageOf(first).nextCursor}`)
      .set('authorization', carol.bearer)
      .expect(200);
    expect(
      pageOf(next).conversations.map(
        (c: { conversationId: string }) => c.conversationId,
      ),
    ).toEqual([ids[0]]);
    expect(pageOf(next).nextCursor).toBeNull();

    // Carol's rows are not in Alice's list, and vice versa.
    const alicesList = await request(app.getHttpServer())
      .get('/conversations?limit=100')
      .set('authorization', alice.bearer)
      .expect(200);
    expect(
      pageOf(alicesList).conversations.map(
        (c: { conversationId: string }) => c.conversationId,
      ),
    ).not.toContain(ids[0]);

    await prisma.conversation.deleteMany({ where: { ownerId: carol.userId } });
    await prisma.user.deleteMany({ where: { id: carol.userId } });
  });

  describe('language-keyed persistence', () => {
    // A tab built before the language pair replaced `direction` still sends
    // the old shape. It is refused, not translated: `languages` and a turn's
    // `sourceLanguages`/`translations` are required, and nothing derives them
    // from `direction`/`targetText` any more.
    it('refuses a legacy body that sends direction and targetText instead', async () => {
      const { languages: _languages, turns, ...rest } = body();
      const legacy = {
        ...rest,
        direction: 'vi_to_en',
        turns: turns.map(({ sourceLanguages: _s, translations, ...turn }) => ({
          ...turn,
          targetText: Object.values(translations)[0] ?? '',
        })),
      };

      const id = randomUUID();
      await request(app.getHttpServer())
        .put(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .send(legacy)
        .expect(400);
      await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(404);
    });

    // A turn with two sources (a block that switched languages mid-turn) and a
    // translation for each — the shape `translationTargets` produces for a
    // mixed turn. Exercises the char-cap refine's multi-entry sum end to end,
    // on real data rather than a synthetic string.
    it('stores a mixed turn translated into every conversation language, and indexes every translation for search', async () => {
      const id = randomUUID();
      const mixedTurnBody: SaveConversationBody = {
        languages: ['vi', 'en'],
        startedAt: new Date(Date.now() - 60_000).toISOString(),
        endedAt: new Date().toISOString(),
        turns: [
          {
            position: 0,
            speakerRole: 'speaker_a',
            speakerLabel: null,
            sourceText: 'xin chào, hello',
            displayText: null,
            // Two translations, so a search hit on the Vietnamese one proves
            // `searchTextFor` folds every entry, not only the spoken one.
            sourceLanguages: ['vi', 'en'],
            translations: { vi: 'quả chuối vàng', en: 'yellow banana fruit' },
          },
        ],
      };
      await put(id, alice, mixedTurnBody).expect(200);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);
      expect(conversationOf(res).turns[0]).toMatchObject({
        sourceLanguages: ['vi', 'en'],
        translations: { vi: 'quả chuối vàng', en: 'yellow banana fruit' },
      });

      const foundByEn = await request(app.getHttpServer())
        .get(`/conversations?q=${encodeURIComponent('yellow banana')}`)
        .set('authorization', alice.bearer)
        .expect(200);
      expect(
        pageOf(foundByEn).conversations.map(
          (c: { conversationId: string }) => c.conversationId,
        ),
      ).toContain(id);

      const foundByVi = await request(app.getHttpServer())
        .get(`/conversations?q=${encodeURIComponent('chuoi vang')}`)
        .set('authorization', alice.bearer)
        .expect(200);
      expect(
        pageOf(foundByVi).conversations.map(
          (c: { conversationId: string }) => c.conversationId,
        ),
      ).toContain(id);
    });
  });

  describe('auto-detected conversations', () => {
    // A detect session stores the target first, then the rest of the
    // registry; nothing else marks it. Turns in a language other than the
    // target carry its translation, and a turn in the target is transcript
    // only — so every one of the three shapes is saved and read back here.
    it('stores a detect conversation with turns in every language, the target ones transcript only', async () => {
      const id = randomUUID();
      const languages = detectConversationLanguages('en');
      const turn = (
        position: number,
        source: 'vi' | 'en' | 'zh',
        sourceText: string,
        translations: Record<string, string>,
      ) => ({
        position,
        speakerRole: speakerRoleFor(source, languages),
        speakerLabel: null,
        sourceText,
        displayText: null,
        sourceLanguages: [source],
        translations,
      });
      const detectBody: SaveConversationBody = {
        languages,
        startedAt: new Date(Date.now() - 60_000).toISOString(),
        endedAt: new Date().toISOString(),
        turns: [
          turn(0, 'vi', 'xin chào', { en: 'hello' }),
          turn(1, 'zh', '你好', { en: 'hi there' }),
          turn(2, 'en', 'nice to meet you', {}),
        ],
      };
      await put(id, alice, detectBody).expect(200);

      const res = await request(app.getHttpServer())
        .get(`/conversations/${id}`)
        .set('authorization', alice.bearer)
        .expect(200);
      const conversation = conversationOf(res);
      expect(conversation.languages).toEqual(['en', 'vi', 'zh']);
      expect(isAutoDetectConversation(conversation.languages)).toBe(true);
      expect(
        conversation.turns.map(
          ({ speakerRole, sourceLanguages, translations }) => ({
            speakerRole,
            sourceLanguages,
            translations,
          }),
        ),
      ).toEqual([
        {
          speakerRole: 'speaker_a',
          sourceLanguages: ['vi'],
          translations: { en: 'hello' },
        },
        {
          speakerRole: 'speaker_b',
          sourceLanguages: ['zh'],
          translations: { en: 'hi there' },
        },
        {
          speakerRole: 'speaker_b',
          sourceLanguages: ['en'],
          translations: {},
        },
      ]);
    });
  });

  describe('search', () => {
    // One owner, one searchable conversation, and a second owner holding a
    // conversation that matches the same term — which is what the IDOR case
    // below needs.
    let searchable: string;
    let dave: Identity;

    beforeAll(async () => {
      searchable = randomUUID();
      const payload = body();
      payload.turns = [
        {
          position: 0,
          speakerRole: 'speaker_a',
          speakerLabel: 'Ana',
          // Raw vs repaired differ, so a search for the REPAIRED phrase proves
          // the index and the query cover what the reader actually saw.
          sourceText: 'bao cao ngan sach',
          displayText: 'báo cáo ngân sách',
          sourceLanguages: ['vi'],
          translations: { en: 'the budget report' },
        },
        {
          position: 1,
          speakerRole: 'speaker_b',
          speakerLabel: null,
          // Stored WITHOUT diacritics and never repaired — the half that proves
          // an accented term still finds it.
          sourceText: 'ky hop dong',
          displayText: null,
          sourceLanguages: ['en'],
          translations: { vi: 'sign the contract' },
        },
        {
          position: 2,
          speakerRole: 'speaker_a',
          speakerLabel: null,
          // Stored WITH diacritics, including đ — the half that proves a plain
          // term finds it. Also carries the two LIKE metacharacters.
          sourceText: 'đồng ý 100% rồi',
          displayText: null,
          sourceLanguages: ['vi'],
          translations: { en: 'done, path C:\\Users\\ana' },
        },
      ];
      await put(searchable, alice, payload).expect(200);

      dave = await registerAndLogin(app, {
        email: `dave-${run}@conv-db-e2e.example.com`,
      });
      const daves = body();
      daves.turns = [
        {
          position: 0,
          speakerRole: 'speaker_a',
          speakerLabel: null,
          sourceText: 'bao cao ngan sach',
          displayText: 'báo cáo ngân sách',
          sourceLanguages: ['vi'],
          translations: { en: 'the budget report' },
        },
      ];
      await put(randomUUID(), dave, daves).expect(200);
    });

    afterAll(async () => {
      await prisma.conversation.deleteMany({ where: { ownerId: dave.userId } });
      await prisma.user.deleteMany({ where: { id: dave.userId } });
    });

    const search = (term: string, who: Identity) =>
      request(app.getHttpServer())
        .get(`/conversations?q=${encodeURIComponent(term)}`)
        .set('authorization', who.bearer);

    const ids = (res: request.Response): string[] =>
      pageOf(res).conversations.map(
        (c: { conversationId: string }) => c.conversationId,
      );

    it('finds a conversation by a word in its source text', async () => {
      const res = await search('ngan sach', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it('finds accented text from an unaccented term', async () => {
      // Stored 'đồng ý', typed 'dong y' — the case O1 named, and the one a
      // reader on a keyboard without Vietnamese input actually hits.
      const res = await search('dong y', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it('finds unaccented text from an accented term', async () => {
      // The other direction, which folding only one side would miss: the term
      // carries diacritics and the stored line — a raw recognizer output that
      // was never repaired — does not.
      const res = await search('ký hợp đồng', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it('folds đ, which is a letter rather than a combining mark', async () => {
      // NFD leaves đ alone — it is a distinct letter with a stroke, not a base
      // plus an accent — so it needs its own mapping. `normalizeForSearch` is the
      // only place that mapping exists now: no SQL fold runs against this column.
      const res = await search('đồng', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it('finds a conversation by a word in its repaired display text', async () => {
      // The case that proves search matches what the reader SAW: this phrase
      // exists only in displayText, never in the recognizer's output.
      const res = await search('ngân sách', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it('finds a conversation by a word in its translated text', async () => {
      const res = await search('budget report', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it("does not return another user's conversation that matches the term", async () => {
      // THE IDOR case. An empty list, not a 404: the term matched something, and
      // the honest answer is that the caller has nothing matching it.
      const res = await search('ngân sách', bob).expect(200);
      expect(ids(res)).toEqual([]);
    });

    it('matches case-insensitively', async () => {
      const res = await search('BUDGET Report', alice).expect(200);
      expect(ids(res)).toContain(searchable);
    });

    it('treats a percent sign as a literal', async () => {
      // Unescaped, `%` is a LIKE wildcard and `100%` would match everything.
      const hit = await search('100%', alice).expect(200);
      expect(ids(hit)).toContain(searchable);

      const miss = await search('%zzzz%', alice).expect(200);
      expect(ids(miss)).toEqual([]);
    });

    it('treats a backslash as a literal', async () => {
      // The 500 case. A term ENDING in a backslash is the dangerous shape:
      // escaping `%` and `_` without escaping `\` first leaves a dangling
      // escape, and Postgres answers SQLSTATE 22025 — which the error filter
      // turns into an opaque 500 from one typed character.
      //
      // A backslash on its OWN never reaches SQL: it is one character, under the
      // minimum length, so the boundary refuses it before any query is built.
      await search('\\', alice).expect(400);

      const trailing = await search('x\\', alice);
      expect(trailing.status).toBe(200);
      expect(ids(trailing)).toEqual([]);

      const real = await search('C:\\Users', alice).expect(200);
      expect(ids(real)).toContain(searchable);
    });

    it('refuses a single-character query with 400', async () => {
      // One character matches a large fraction of any transcript, so it returns
      // most of the caller's history rather than answering a question.
      await search('a', alice).expect(400);
      // Whitespace is trimmed first, so a blank term is refused too.
      await search('   ', alice).expect(400);
    });

    it('returns an empty list rather than a 404 when nothing matches', async () => {
      const res = await search('nothing here matches this', alice).expect(200);
      expect(ids(res)).toEqual([]);
      expect(pageOf(res).nextCursor).toBeNull();
    });
  });

  function put(
    id: string,
    who: Identity,
    payload: SaveConversationBody,
  ): request.Test {
    return request(app.getHttpServer())
      .put(`/conversations/${id}`)
      .set('authorization', who.bearer)
      .send(payload);
  }

  async function bootSecondApp(): Promise<INestApplication<App>> {
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const second = fixture.createNestApplication();
    second.useWebSocketAdapter(new WsAdapter(second));
    second.use(requestIdMiddleware);
    await second.init();
    return second;
  }
});

function body(): SaveConversationBody {
  const startedAt = new Date(Date.now() - 60_000).toISOString();
  return {
    languages: ['vi', 'en'],
    startedAt,
    endedAt: new Date().toISOString(),
    turns: [
      {
        position: 0,
        speakerRole: 'speaker_a' as const,
        speakerLabel: 'Ana',
        sourceText: 'xin chao',
        // Present because it differs — the repaired rendering the user read.
        displayText: 'xin chào',
        sourceLanguages: ['vi'],
        translations: { en: 'hello' },
      },
      {
        position: 1,
        speakerRole: 'speaker_b' as const,
        speakerLabel: null,
        sourceText: 'khoẻ không',
        displayText: null,
        sourceLanguages: ['en'],
        translations: { vi: 'how are you' },
      },
    ],
  };
}

/** The conversation, turns included, that `GET /conversations/:id` answered with. */
function conversationOf(res: request.Response) {
  return successBody(res, conversationResponseSchema).data.conversation;
}

/** One page of `GET /conversations`. */
function pageOf(res: request.Response) {
  return successBody(res, conversationListResponseSchema).data;
}

/** An error body with the per-request meta and the echoed id normalized away. */
function comparableError(res: request.Response): unknown {
  const envelope = errorBody(res);
  return {
    success: envelope.success,
    error: {
      ...envelope.error,
      message: envelope.error.message.replace(UUID_ANYWHERE, '<id>'),
    },
  };
}

const UUID_ANYWHERE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * In-memory audio storage double for testing the routes without R2.
 *
 * Tracks all calls and stores audio in memory, allowing assertions about
 * idempotency and storage behavior without real cloud resources.
 */
class InMemoryConversationAudioStorage implements ConversationAudioStorage {
  private storage = new Map<string, { bytes: Buffer; contentType: string }>();
  public putCalls: Array<{ key: string; contentType: string }> = [];
  public deleteCalls: string[] = [];
  public failDelete = false;

  readonly enabled = true;

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    this.putCalls.push({ key, contentType });
    this.storage.set(key, { bytes, contentType });
  }

  async get(key: string): Promise<ConversationAudioObject | null> {
    const stored = this.storage.get(key);
    if (!stored) return null;

    return {
      body: Readable.from([stored.bytes]),
      contentType: stored.contentType,
      contentLength: stored.bytes.length,
    };
  }

  async delete(key: string): Promise<void> {
    if (this.failDelete) {
      // The NAMED error, because that is what `R2ConversationAudioStorage`
      // throws and it is what the service maps to a 409 whose message survives
      // `AllExceptionsFilter`. A double that threw a plain Error here would
      // assert a 500 and quietly disagree with production about the one status
      // the client branches on.
      throw new ConversationAudioUnavailableError(
        'Could not reach recording storage — try again',
      );
    }
    this.deleteCalls.push(key);
    this.storage.delete(key);
  }

  /**
   * The keys still holding bytes, right now.
   *
   * What a race case has to assert, and NOT that a delete was called for the
   * key: a delete recorded in `deleteCalls` may have run before the PUT it was
   * meant to undo, which is exactly the interleaving that strands an object.
   * Only the surviving contents can tell those two apart.
   */
  get storedKeys(): string[] {
    return [...this.storage.keys()];
  }

  /**
   * Forget every call and every object.
   *
   * One double serves the whole block — there is one app — so without this a
   * count assertion reads every upload the suite has ever made rather than the
   * ones its own case produced.
   */
  reset(): void {
    this.storage.clear();
    this.putCalls = [];
    this.deleteCalls = [];
    this.failDelete = false;
  }
}

/**
 * Build a minimal but valid WebM buffer with the required magic bytes.
 */
function buildWebMBuffer(sizeBytes: number): Buffer {
  return Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), // WebM EBML magic
    Buffer.alloc(sizeBytes - 4, 'x'),
  ]);
}
