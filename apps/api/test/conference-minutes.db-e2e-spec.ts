import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// Conference minutes against a REAL Postgres.
//
// The unit spec beside `ConferenceMinutesService` proves the access rule and the
// failure semantics on doubles. What it cannot prove is the durable half: that
// the routes answer exactly 404 to somebody who was not in the room even when
// minutes exist, that a regenerate REPLACES the action-item rows rather than
// appending, and that the minutes go when their conference does.
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import request, { type Response } from 'supertest';
import { App } from 'supertest/types';
import {
  conferenceDetailResponseSchema,
  conferenceMinutesResponseSchema,
  conferenceResponseSchema,
  storedConferenceMinutesResponseSchema,
} from '@chatofy/types';
import {
  ProviderConnectionError,
  ProviderRegistry,
  type MeetingMinutesDraft,
} from '@chatofy/ai-providers';
import { AppModule } from '../src/app.module';
import type { PrismaClient } from '@prisma/client';
import { ConferencePrismaService } from '../src/services/conference/prisma/conference-prisma.service';
import { PrismaConferenceMinutesStore } from '../src/services/conference/conference/stores/prisma-conference-minutes.store';
import { requestIdMiddleware } from '../src/libs/common/middleware/request-id.middleware';
import { registerAndLogin, type Identity } from './utils/auth-fixture';
import { successBody } from './utils/response-body';
import { openWholeDatabaseClient } from './utils/whole-database-client';

/** Namespaced per run so a reused database does not collide with itself. */
const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

describe('Conference minutes (db-e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  // Conference rows go through conference's own client, as the code under test does.
  let conferenceDb: ConferencePrismaService;
  let owner: Identity;
  let guest: Identity;
  let stranger: Identity;

  /** What the fake summarizer does next: a draft to return, or an error. */
  const next: { result: () => MeetingMinutesDraft } = {
    result: () => draft('first'),
  };

  // Registered under both entry names: the summarizer follows
  // AI_TRANSLATION_PROVIDER (default commandcode) unless the developer's env
  // names one, and this suite is about the routes, not that choice.
  const fakeRegistry = new ProviderRegistry();
  for (const name of ['gemini', 'commandcode']) {
    fakeRegistry.register('summarization', {
      name,
      create: () => ({
        name,
        summarize: () => Promise.resolve().then(next.result),
        title: async () => 'Test title',
      }),
    });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ProviderRegistry)
      .useValue(fakeRegistry)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.use(requestIdMiddleware);
    await app.init();

    prisma = openWholeDatabaseClient();
    conferenceDb = app.get(ConferencePrismaService);
    owner = await registerAndLogin(app, {
      email: `owner-${run}@db-e2e.example.com`,
    });
    guest = await registerAndLogin(app, {
      email: `guest-${run}@db-e2e.example.com`,
    });
    stranger = await registerAndLogin(app, {
      email: `stranger-${run}@db-e2e.example.com`,
    });
  });

  afterAll(async () => {
    // Participants, turns and minutes all cascade with their conference.
    await conferenceDb.conference.deleteMany({
      where: { ownerId: owner.userId },
    });
    await prisma.user.deleteMany({ where: { email: { contains: run } } });
    await app.close();
    await prisma.$disconnect();
  });

  beforeEach(() => {
    next.result = () => draft('first');
    // The generate route's ten-per-minute throttle is per address and every
    // case calls from one; see `minutes.db-e2e-spec.ts` on why this reset.
    app.get<ThrottlerStorageService>(ThrottlerStorage).onApplicationShutdown();
  });

  it('lets a participant who is not the owner generate, and everyone in the room read it', async () => {
    const id = await room();

    const empty = await request(app.getHttpServer())
      .get(`/conference/${id}/minutes`)
      .set('authorization', guest.bearer)
      .expect(200);
    expect(storedMinutesOf(empty)).toBeNull();

    const post = await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', guest.bearer)
      .send({ language: 'vi' })
      .expect(201);
    expect(
      successBody(post, conferenceMinutesResponseSchema).data.minutes,
    ).toMatchObject({
      conferenceId: id,
      status: 'ready',
      summary: 'first',
    });

    const get = await request(app.getHttpServer())
      .get(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .expect(200);
    expect(storedMinutesOf(get)).toEqual(
      successBody(post, conferenceMinutesResponseSchema).data.minutes,
    );
  });

  it('answers exactly 404 to somebody who was not in the room, on both routes', async () => {
    const id = await room();
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .get(`/conference/${id}/minutes`)
      .set('authorization', stranger.bearer)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', stranger.bearer)
      .send({})
      .expect(404);
  });

  it('keeps a turn translated into several languages, and still writes minutes from it', async () => {
    const id = await room();
    const speaker = await conferenceDb.conferenceParticipant.findFirstOrThrow({
      where: { conferenceId: id, sourceLanguage: 'vi' },
      select: { id: true },
    });
    const turn = await conferenceDb.conferenceTurn.create({
      data: {
        conferenceId: id,
        participantId: speaker.id,
        sourceLanguage: 'vi',
        sourceText: 'chốt thứ sáu',
        translations: { en: 'settle Friday', zh: '周五定' },
      },
      select: { id: true },
    });

    const stored = await conferenceDb.conferenceTurn.findUniqueOrThrow({
      where: { id: turn.id },
      select: { translations: true },
    });
    expect(stored.translations).toEqual({
      en: 'settle Friday',
      zh: '周五定',
    });
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);
  });

  it('refuses a room where nothing was said with 400', async () => {
    const id = await room({ said: [] });

    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(400);
  });

  it('replaces the action items on regenerate rather than appending them', async () => {
    const id = await room();
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);

    next.result = () => ({
      ...draft('second'),
      actionItems: [{ description: 'only one', owner: null, dueDate: null }],
    });
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', guest.bearer)
      .send({})
      .expect(201);

    const stored = await conferenceDb.conferenceMinutes.findUniqueOrThrow({
      where: { conferenceId: id },
      include: { actionItems: true },
    });
    expect(stored.summary).toBe('second');
    expect(stored.actionItems.map((a) => a.description)).toEqual(['only one']);
  });

  it('keeps the readable copy when a regenerate fails, and answers 503', async () => {
    const id = await room();
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);

    next.result = () => {
      throw new ProviderConnectionError('cooling down');
    };
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', guest.bearer)
      .send({})
      .expect(503);

    const get = await request(app.getHttpServer())
      .get(`/conference/${id}/minutes`)
      .set('authorization', guest.bearer)
      .expect(200);
    expect(storedMinutesOf(get)).toMatchObject({
      status: 'ready',
      summary: 'first',
    });
  });

  it('records a failed pass when nothing readable was stored', async () => {
    const id = await room();
    next.result = () => {
      throw new ProviderConnectionError('cooling down');
    };

    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(503);

    const get = await request(app.getHttpServer())
      .get(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .expect(200);
    expect(storedMinutesOf(get)).toMatchObject({ status: 'failed' });
  });

  it('never lets a failed record replace a ready copy, even written at the same moment', async () => {
    const store = app.get(PrismaConferenceMinutesStore);
    const failed = (conferenceId: string) => ({
      conferenceId,
      status: 'failed' as const,
      summary: '',
      keyPoints: [],
      decisions: [],
      actionItems: [],
      generatedAt: null,
      model: null,
    });

    // No row: the failure is recorded. A failed row: it is replaced.
    const empty = await room();
    await expect(store.putFailedUnlessReady(failed(empty))).resolves.toBe(
      'saved',
    );
    await expect(store.putFailedUnlessReady(failed(empty))).resolves.toBe(
      'saved',
    );

    // A ready row stands, and so does one written concurrently with the failure.
    const ready = await room();
    await request(app.getHttpServer())
      .post(`/conference/${ready}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);
    const fresh = await room();
    const original = (await store.get(ready))!;
    const readyCopy = {
      ...original,
      conferenceId: fresh,
      // Action-item ids are primary keys; the copy needs its own.
      actionItems: original.actionItems.map((item) => ({
        ...item,
        id: randomUUID(),
      })),
    };
    const [, outcome] = await Promise.all([
      store.put(readyCopy),
      store.putFailedUnlessReady(failed(fresh)),
    ]);
    await expect(store.putFailedUnlessReady(failed(ready))).resolves.toBe(
      'kept',
    );
    expect((await store.get(ready))?.status).toBe('ready');
    // Whichever landed first, the room ends ready: a failure written first is
    // replaced by the ready put; one arriving second is kept out.
    expect(['saved', 'kept']).toContain(outcome);
    expect((await store.get(fresh))?.status).toBe('ready');
  });

  it('reports when the room started and ended on the detail route', async () => {
    const id = await room();

    const detail = await request(app.getHttpServer())
      .get(`/conference/${id}`)
      .set('authorization', guest.bearer)
      .expect(200);

    const conference = successBody(detail, conferenceDetailResponseSchema).data;
    expect(conference.startedAt).toEqual(expect.any(String));
    expect(conference.endedAt).toEqual(expect.any(String));
  });

  it('deletes the minutes with their conference', async () => {
    const id = await room();
    await request(app.getHttpServer())
      .post(`/conference/${id}/minutes`)
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);

    await conferenceDb.conference.delete({ where: { id } });

    await expect(
      conferenceDb.conferenceMinutes.count({ where: { conferenceId: id } }),
    ).resolves.toBe(0);
  });

  /**
   * An ended room the owner created over HTTP, with the guest as a
   * participant and one turn from each of them unless `said` overrides it.
   */
  async function room(
    { said }: { said: string[] } = { said: ['ship friday?', 'yes'] },
  ): Promise<string> {
    const created = await request(app.getHttpServer())
      .post('/conference')
      .set('authorization', owner.bearer)
      .send({})
      .expect(201);
    const { id } = successBody(created, conferenceResponseSchema).data;

    const speakers = await Promise.all(
      [owner, guest].map((who, i) =>
        conferenceDb.conferenceParticipant.create({
          data: {
            conferenceId: id,
            userId: who.userId,
            displayName: i === 0 ? 'Owner' : 'Guest',
            sourceLanguage: i === 0 ? 'en' : 'vi',
            status: 'left',
          },
          select: { id: true },
        }),
      ),
    );
    for (const [i, text] of said.entries()) {
      await conferenceDb.conferenceTurn.create({
        data: {
          conferenceId: id,
          participantId: speakers[i % 2]!.id,
          sourceLanguage: i % 2 === 0 ? 'en' : 'vi',
          sourceText: text,
        },
      });
    }
    await conferenceDb.conference.update({
      where: { id },
      data: {
        status: 'ended',
        startedAt: new Date(Date.now() - 60_000),
        endedAt: new Date(),
      },
    });
    return id;
  }
});

function draft(summary: string): MeetingMinutesDraft {
  return {
    summary,
    keyPoints: ['scope'],
    decisions: ['ship friday'],
    actionItems: [
      { description: 'cut branch', owner: 'Owner', dueDate: 'Friday' },
      { description: 'notify team', owner: null, dueDate: null },
    ],
    model: 'gemini-3.5-flash',
  };
}

/** What `GET /conference/:id/minutes` answered: the stored copy, or null. */
function storedMinutesOf(res: Response) {
  return successBody(res, storedConferenceMinutesResponseSchema).data.minutes;
}
