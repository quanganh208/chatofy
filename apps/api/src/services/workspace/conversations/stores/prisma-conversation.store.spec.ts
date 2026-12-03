import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { WorkspacePrismaService } from '../../prisma/workspace-prisma.service';
import { PrismaConversationStore } from './prisma-conversation.store';
import type { ConversationWrite } from '../interfaces/conversation-store.interface';

/**
 * The per-owner lock the replace takes, and the bounded retry around it.
 *
 * The retry is asserted on the ATTEMPT COUNT rather than on the outcome, because
 * a retry that fires once and a retry that fires three times both end in a saved
 * conversation, and only one of them is the policy this loop is written to. The
 * errors thrown at it are copied from own-property dumps of the real ones: the
 * conflict arrives in two shapes depending on where Postgres notices it, and a
 * predicate that handles only the first looks correct in every log.
 */

/** A save body shaped as the store's own parameter type asks for it. */
const conversation: ConversationWrite = {
  languages: ['vi', 'en'],
  startedAt: '2026-09-17T00:00:00.000Z',
  endedAt: '2026-09-17T00:01:00.000Z',
  audioOffsetMs: null,
  pausedMs: 0,
  turns: [
    {
      position: 0,
      speakerRole: 'speaker_a',
      speakerLabel: null,
      sourceText: 'xin chào',
      displayText: null,
      sourceLanguages: ['vi'],
      translations: { en: 'hello' },
      offsetMs: 0,
    },
  ],
};

/**
 * Aborted on a STATEMENT inside the transaction, which is what a route usually
 * hits: Prisma's own error, with a `code` and no cause at all.
 */
function statementConflict(): Error {
  return Object.assign(
    new Error('Transaction failed due to a write conflict'),
    {
      code: 'P2034',
    },
  );
}

/**
 * Aborted at COMMIT: `@prisma/adapter-pg` throws a `DriverAdapterError` carrying
 * no `code` whatever, whose `cause` is a PLAIN OBJECT — not an `Error` — holding
 * the SQLSTATE under `originalCode`.
 *
 * Every one of those details is load-bearing, and {@link assertRealCommitShape}
 * holds this double to them. A double written with an `Error` cause, or with the
 * code under `cause.code`, passes the naive guard that let this conflict through
 * in the first place — it would certify the bug rather than catch it.
 */
function commitConflict(): Error {
  return Object.assign(new Error('TransactionWriteConflict'), {
    cause: {
      originalCode: '40001',
      originalMessage:
        'could not serialize access due to read/write dependencies among transactions',
      kind: 'TransactionWriteConflict',
    },
  });
}

function assertRealCommitShape(err: Error & { cause?: unknown }): void {
  expect(err).not.toHaveProperty('code');
  expect(err.cause).not.toBeInstanceOf(Error);
  expect(err.cause).not.toHaveProperty('code');
  expect(Object.getPrototypeOf(err.cause)).toBe(Object.prototype);
}

/**
 * A fake Prisma whose `$transaction` can be made to fail a given number of times
 * before it runs the store's body.
 *
 * `failures` defaults to "every time" when an error is supplied, which is what
 * proves the budget is bounded rather than merely that a retry happens.
 */
function fakePrisma(
  options: {
    failWith?: unknown;
    failures?: number;
    /** The paused total the row already holds, as the upsert reads it back. */
    storedPausedMs?: number;
  } = {},
) {
  // The order the transaction issues its statements in, which is what the lock
  // assertions below are really about.
  const calls: string[] = [];
  const upsert = vi.fn(async () => {
    calls.push('conversation.upsert');
    return {
      id: 'cuid-1',
      pausedMs: options.storedPausedMs ?? 0,
      title: null,
      mode: null,
      audioDurationMs: null,
      minutes: null,
    };
  });
  const update = vi.fn(async () => {
    calls.push('conversation.update');
    return {};
  });
  const deleteMany = vi.fn(async () => {
    calls.push('turn.deleteMany');
    return { count: 0 };
  });
  const createMany = vi.fn(async () => {
    calls.push('turn.createMany');
    return { count: 1 };
  });
  const locks: { sql: string; values: unknown[] }[] = [];
  const executeRaw = vi.fn(
    async (template: TemplateStringsArray, ...values: unknown[]) => {
      calls.push('advisoryLock');
      locks.push({ sql: template.join('?'), values });
      return 1;
    },
  );

  const tx = {
    $executeRaw: executeRaw,
    conversation: { upsert, update },
    conversationTurn: { deleteMany, createMany },
  };

  const budget =
    options.failures ?? (options.failWith === undefined ? 0 : Infinity);
  let failed = 0;
  const settings: unknown[] = [];
  const transaction = vi.fn(
    async (run: (client: typeof tx) => unknown, txOptions?: unknown) => {
      settings.push(txOptions);
      if (failed < budget) {
        failed += 1;
        throw options.failWith;
      }
      return run(tx);
    },
  );

  const prisma = {
    $transaction: transaction,
  } as unknown as WorkspacePrismaService;

  return {
    store: new PrismaConversationStore(prisma),
    calls,
    locks,
    settings,
    executeRaw,
    upsert,
    update,
    deleteMany,
    createMany,
    transaction: transaction as Mock,
  };
}

describe('PrismaConversationStore', () => {
  it('saves in one transaction when nothing conflicts', async () => {
    const { store, transaction, createMany } = fakePrisma();

    const saved = await store.save('owner-1', 'conv-1', conversation);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(saved).toEqual({
      conversationId: 'conv-1',
      languages: ['vi', 'en'],
      startedAt: '2026-09-17T00:00:00.000Z',
      endedAt: '2026-09-17T00:01:00.000Z',
      turnCount: 1,
      preview: 'xin chào',
      hasMinutes: false,
      pausedMs: 0,
      title: null,
      kind: 'one-way',
      hasRecording: false,
      speakerCount: 1,
      speakers: [],
    });
  });

  describe('mode', () => {
    it('writes the page mode on create and update when the client sent it', async () => {
      const { store, upsert } = fakePrisma();

      await store.save('owner-1', 'conv-1', {
        ...conversation,
        mode: 'two-way',
      });

      const [args] = upsert.mock.calls[0] as unknown as [
        { create: Record<string, unknown>; update: Record<string, unknown> },
      ];
      expect(args.create.mode).toBe('two-way');
      expect(args.update.mode).toBe('two-way');
    });

    it('leaves the stored mode alone when an older bundle sends none', async () => {
      const { store, upsert } = fakePrisma();

      await store.save('owner-1', 'conv-1', conversation);

      const [args] = upsert.mock.calls[0] as unknown as [
        { update: Record<string, unknown> },
      ];
      expect(args.update).not.toHaveProperty('mode');
      expect(args.update).not.toHaveProperty('title');
    });
  });

  describe('setTitleIfEmpty', () => {
    function storeTitling(count: number) {
      const updateMany = vi.fn().mockResolvedValue({ count });
      const prisma = {
        conversation: { updateMany },
      } as unknown as WorkspacePrismaService;
      return { store: new PrismaConversationStore(prisma), updateMany };
    }

    it('writes the title and its folded search form only where none is stored', async () => {
      const { store, updateMany } = storeTitling(1);

      await expect(
        store.setTitleIfEmpty('owner-1', 'conv-1', 'Thuê Căn Hộ'),
      ).resolves.toBe(true);

      expect(updateMany).toHaveBeenCalledWith({
        where: { ownerId: 'owner-1', clientId: 'conv-1', title: null },
        data: { title: 'Thuê Căn Hộ', searchTitle: 'thue can ho' },
      });
    });

    it('answers false when the row is gone or already titled', async () => {
      const { store } = storeTitling(0);
      await expect(
        store.setTitleIfEmpty('owner-1', 'conv-1', 'x'),
      ).resolves.toBe(false);
    });
  });

  describe('rename', () => {
    const renamed = {
      id: 'cuid-1',
      clientId: 'conv-1',
      languages: ['vi', 'en'],
      startedAt: new Date('2026-09-17T00:00:00.000Z'),
      endedAt: new Date('2026-09-17T00:01:00.000Z'),
      pausedMs: 0,
      title: 'Thuê Căn Hộ',
      mode: 'one-way',
      audioDurationMs: null,
      minutes: null,
      _count: { turns: 1 },
      turns: [{ sourceText: 'xin chào', displayText: null }],
    };

    function storeRenaming(update: Mock) {
      const groupBy = vi.fn().mockResolvedValue([
        {
          conversationId: 'cuid-1',
          speakerRole: 'speaker_a',
          speakerLabel: 'Lan',
          _min: { position: 0 },
        },
      ]);
      const prisma = {
        conversation: { update },
        conversationTurn: { groupBy },
      } as unknown as WorkspacePrismaService;
      return { store: new PrismaConversationStore(prisma), update, groupBy };
    }

    it('writes the title and its folded search form, scoped to the owner in the same statement', async () => {
      const { store, update } = storeRenaming(
        vi.fn().mockResolvedValue(renamed),
      );

      const summary = await store.rename('owner-1', 'conv-1', 'Thuê Căn Hộ');

      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            ownerId_clientId: { ownerId: 'owner-1', clientId: 'conv-1' },
          },
          data: { title: 'Thuê Căn Hộ', searchTitle: 'thue can ho' },
        }),
      );
      expect(summary).toMatchObject({
        conversationId: 'conv-1',
        title: 'Thuê Căn Hộ',
        preview: 'xin chào',
        turnCount: 1,
        kind: 'one-way',
        speakers: ['Lan'],
      });
    });

    it('answers null when the caller owns no such row', async () => {
      const { store, groupBy } = storeRenaming(
        vi.fn().mockRejectedValue(
          Object.assign(new Error('Record to update not found'), {
            code: 'P2025',
          }),
        ),
      );

      await expect(store.rename('owner-2', 'conv-1', 'x')).resolves.toBeNull();
      expect(groupBy).not.toHaveBeenCalled();
    });

    it('surfaces any other failure', async () => {
      const failure = new Error('connection reset');
      const { store } = storeRenaming(vi.fn().mockRejectedValue(failure));

      await expect(store.rename('owner-1', 'conv-1', 'x')).rejects.toBe(
        failure,
      );
    });

    it('answers null for a languages column the list would drop', async () => {
      const { store } = storeRenaming(
        vi.fn().mockResolvedValue({ ...renamed, languages: ['vi'] }),
      );

      await expect(store.rename('owner-1', 'conv-1', 'x')).resolves.toBeNull();
    });
  });

  describe('paused time', () => {
    it('writes the paused total on create', async () => {
      const { store, upsert } = fakePrisma();

      await store.save('owner-1', 'conv-1', {
        ...conversation,
        pausedMs: 5_000,
      });

      const [args] = upsert.mock.calls[0] as unknown as [
        { create: Record<string, unknown> },
      ];
      expect(args.create.pausedMs).toBe(5_000);
    });

    it('never lists it in the update, which re-fires on every rename', async () => {
      const { store, upsert } = fakePrisma();

      await store.save('owner-1', 'conv-1', {
        ...conversation,
        pausedMs: 5_000,
      });

      const [args] = upsert.mock.calls[0] as unknown as [
        { update: Record<string, unknown> },
      ];
      expect(args.update).not.toHaveProperty('pausedMs');
    });

    it('raises a stored total that a later save exceeds', async () => {
      const { store, update } = fakePrisma({ storedPausedMs: 2_000 });

      const saved = await store.save('owner-1', 'conv-1', {
        ...conversation,
        pausedMs: 5_000,
      });

      expect(update).toHaveBeenCalledWith({
        where: { id: 'cuid-1' },
        data: { pausedMs: 5_000 },
      });
      expect(saved.pausedMs).toBe(5_000);
    });

    it('keeps a stored total against a save that sends less', async () => {
      // A tab on a bundle from before pausing stopped the clock re-saves a
      // rename with no field at all, which parses as 0.
      const { store, update } = fakePrisma({ storedPausedMs: 5_000 });

      const saved = await store.save('owner-1', 'conv-1', {
        ...conversation,
        pausedMs: 0,
      });

      expect(update).not.toHaveBeenCalled();
      expect(saved.pausedMs).toBe(5_000);
    });
  });

  it('addresses the row by ownerId_clientId on save', async () => {
    const { store, upsert } = fakePrisma();

    await store.save('owner-1', 'conv-1', conversation);

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerId_clientId: { ownerId: 'owner-1', clientId: 'conv-1' } },
      }),
    );
  });

  it('locks the owner before the upsert probes for the row', async () => {
    // Asserted on the ORDER, because a lock taken after the upsert would satisfy
    // any assertion that it was taken at all and would still leave open the
    // window it exists to close: Prisma compiles this upsert to a probe SELECT
    // followed by an INSERT, so two saves of a conversation that does not exist
    // yet both probe, both insert, and the loser gets a unique violation on
    // `@@unique([ownerId, clientId])` that no retry can resolve.
    const { store, calls, executeRaw } = fakePrisma();

    await store.save('owner-1', 'conv-1', conversation);

    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([
      'advisoryLock',
      'conversation.upsert',
      'turn.deleteMany',
      'turn.createMany',
    ]);
  });

  it('runs the replace at READ COMMITTED, not SERIALIZABLE', async () => {
    // Load-bearing and invisible from the call site. SERIALIZABLE conflicts
    // table-wide on this transaction — it was cancelling saves that shared no
    // row and no owner — and the lock above only orders saves that share an
    // OWNER, so restoring the level here would restore the aborts the lock
    // cannot absorb.
    const { store, settings } = fakePrisma();

    await store.save('owner-1', 'conv-1', conversation);

    expect(settings[0]).toEqual(
      expect.objectContaining({ isolationLevel: 'ReadCommitted' }),
    );
  });

  it('keys the lock on the owner, under this module own class', async () => {
    // Transaction-scoped, because Prisma returns connections to a pool and a
    // session-scoped lock could be released on a different connection than took
    // it. Two ints rather than one bigint: the first names this module, so
    // another feature's lock cannot collide with one taken here. Postgres does
    // the hashing, so the key cannot drift from the owner id.
    const { store, locks } = fakePrisma();

    await store.save('owner-1', 'conv-1', conversation);

    expect(locks[0]?.sql).toContain('pg_advisory_xact_lock');
    expect(locks[0]?.sql).not.toContain('pg_advisory_lock(');
    expect(locks[0]?.sql).toContain('hashtext');
    expect(locks[0]?.values[1]).toBe('owner-1');
  });

  describe('the retry around a transient conflict', () => {
    it('re-runs a conflict Postgres reported on a statement, then surfaces it', async () => {
      const conflict = statementConflict();
      const { store, transaction } = fakePrisma({ failWith: conflict });

      await expect(store.save('owner-1', 'conv-1', conversation)).rejects.toBe(
        conflict,
      );
      // Bounded: three attempts and then the caller hears about it, rather than
      // a loop that never ends against a conflict re-running cannot resolve.
      expect(transaction).toHaveBeenCalledTimes(3);
    });

    it('re-runs a conflict the driver adapter wrapped at commit', async () => {
      // The shape that reaches this store with no `code` at all. Matching on
      // `err.code` alone read it as permanent, so the retry beside the replace
      // never fired and a transient abort reached the client as a 500.
      const conflict = commitConflict();
      assertRealCommitShape(conflict);
      const { store, transaction } = fakePrisma({ failWith: conflict });

      await expect(store.save('owner-1', 'conv-1', conversation)).rejects.toBe(
        conflict,
      );
      expect(transaction).toHaveBeenCalledTimes(3);
    });

    it('writes on the attempt after a conflict clears, and only that attempt', async () => {
      // A retry is worth nothing if the re-attempt does not carry the write. The
      // failed attempt threw before the body ran, so exactly one createMany is
      // the proof that the conversation was saved once rather than twice.
      const conflict = commitConflict();
      const { store, transaction, createMany } = fakePrisma({
        failWith: conflict,
        failures: 1,
      });

      const saved = await store.save('owner-1', 'conv-1', conversation);

      expect(transaction).toHaveBeenCalledTimes(2);
      expect(createMany).toHaveBeenCalledTimes(1);
      expect(saved.conversationId).toBe('conv-1');
    });

    it('does not re-run a unique violation', async () => {
      // Not transient: re-running the identical body hits the identical
      // constraint, so the retry would only spend two more transactions, and log
      // two misleading conflict warnings, before failing exactly as it did the
      // first time.
      const permanent = Object.assign(new Error('unique constraint'), {
        code: 'P2002',
      });
      const { store, transaction } = fakePrisma({ failWith: permanent });

      await expect(store.save('owner-1', 'conv-1', conversation)).rejects.toBe(
        permanent,
      );
      expect(transaction).toHaveBeenCalledTimes(1);
    });

    it('does not re-run a failure carrying no conflict code at all', async () => {
      const unrelated = new Error('connection terminated unexpectedly');
      const { store, transaction } = fakePrisma({ failWith: unrelated });

      await expect(store.save('owner-1', 'conv-1', conversation)).rejects.toBe(
        unrelated,
      );
      expect(transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('list', () => {
    /** A row shaped the way `list`'s own `select` asks for it. */
    const row = (over: Record<string, unknown> = {}) => ({
      id: 'cuid-1',
      clientId: 'conv-1',
      languages: ['vi', 'en'],
      startedAt: new Date('2026-09-17T00:00:00.000Z'),
      endedAt: new Date('2026-09-17T00:01:00.000Z'),
      pausedMs: 0,
      title: null,
      mode: null,
      audioDurationMs: null,
      minutes: null,
      _count: { turns: 1 },
      turns: [{ sourceText: 'xin chào', displayText: null }],
      ...over,
    });

    function storeListing(rows: unknown[], groups: unknown[] = []) {
      const findMany = vi.fn().mockResolvedValue(rows);
      const groupBy = vi.fn().mockResolvedValue(groups);
      const prisma = {
        conversation: { findMany },
        conversationTurn: { groupBy },
      } as unknown as WorkspacePrismaService;
      return Object.assign(new PrismaConversationStore(prisma), {
        findMany,
        groupBy,
      });
    }

    const group = (
      speakerRole: string,
      speakerLabel: string | null,
      position: number,
      conversationId = 'cuid-1',
    ) => ({
      conversationId,
      speakerRole,
      speakerLabel,
      _min: { position },
    });

    it('reads who spoke from one grouped query for the page', async () => {
      const store = storeListing(
        [row()],
        [group('speaker_b', 'John', 2), group('speaker_a', 'Lan', 0)],
      );

      const page = await store.list('owner-1', { limit: 30 });

      expect(store.groupBy).toHaveBeenCalledTimes(1);
      expect(page.conversations[0]).toMatchObject({
        speakerCount: 2,
        speakers: ['Lan', 'John'],
        // A legacy row: no stored mode, and both roles spoke.
        kind: 'two-way',
      });
    });

    it('reads a legacy row whose turns are all speaker_b as one-way', async () => {
      const store = storeListing(
        [row({ languages: ['en', 'vi'] })],
        [group('speaker_b', null, 0)],
      );

      const page = await store.list('owner-1', { limit: 30 });

      expect(page.conversations[0]?.kind).toBe('one-way');
    });

    it('carries the title and the recording marker', async () => {
      const store = storeListing([
        row({ title: 'Thuê căn hộ', mode: 'one-way', audioDurationMs: 1_200 }),
      ]);

      const page = await store.list('owner-1', { limit: 30 });

      expect(page.conversations[0]).toMatchObject({
        title: 'Thuê căn hộ',
        kind: 'one-way',
        hasRecording: true,
      });
    });

    it('matches a search term against the title as well as the turns', async () => {
      const store = storeListing([]);

      await store.list('owner-1', { limit: 30, q: 'Căn hộ' });

      const [args] = store.findMany.mock.calls[0] as [
        { where: Record<string, unknown> },
      ];
      expect(args.where).toEqual({
        ownerId: 'owner-1',
        OR: [
          { turns: { some: { searchText: { contains: 'can ho' } } } },
          { searchTitle: { contains: 'can ho' } },
        ],
      });
      // No page, no grouped query.
      expect(store.groupBy).not.toHaveBeenCalled();
    });

    it('drops a row whose languages column cannot yield a language pair, keeping the rest', async () => {
      // `conversationLanguagesSchema` refuses fewer than two codes — a shape the write
      // side never stores, so reaching it here means the row is corrupt, not
      // that the request is wrong. One such row must cost its own card, not
      // the whole list.
      const store = storeListing([
        row({
          id: 'cuid-corrupt',
          clientId: 'conv-corrupt',
          languages: ['vi'],
        }),
        row(),
      ]);

      const page = await store.list('owner-1', { limit: 30 });

      expect(page.conversations).toHaveLength(1);
      expect(page.conversations[0]?.conversationId).toBe('conv-1');
    });

    it('drops a row naming a language this registry does not know, keeping the rest', async () => {
      // A code added, written under, then rolled back: two codes, so the
      // pair would read happily, but the client's page schema
      // rejects the whole page over one unknown enum value.
      const store = storeListing([
        row({
          id: 'cuid-orphan',
          clientId: 'conv-orphan',
          languages: ['ja', 'en'],
        }),
        row(),
      ]);

      const page = await store.list('owner-1', { limit: 30 });

      expect(page.conversations.map((c) => c.conversationId)).toEqual([
        'conv-1',
      ]);
    });

    it('lists every row when none are corrupt', async () => {
      const store = storeListing([
        row(),
        row({ id: 'cuid-2', clientId: 'conv-2' }),
      ]);

      const page = await store.list('owner-1', { limit: 30 });

      expect(page.conversations).toHaveLength(2);
    });
  });

  describe('get', () => {
    /** A turn row shaped the way `get`'s own `select` asks for it. */
    const turn = (over: Record<string, unknown> = {}) => ({
      position: 0,
      speakerRole: 'speaker_a',
      speakerLabel: null,
      sourceText: 'xin chào',
      displayText: null,
      sourceLanguages: ['vi'],
      translations: { en: 'hello' },
      offsetMs: 0,
      ...over,
    });

    const row = (over: Record<string, unknown> = {}) => ({
      clientId: 'conv-1',
      languages: ['vi', 'en'],
      startedAt: new Date('2026-09-17T00:00:00.000Z'),
      endedAt: new Date('2026-09-17T00:01:00.000Z'),
      pausedMs: 0,
      title: null,
      mode: null,
      audioOffsetMs: null,
      audioDurationMs: null,
      minutes: null,
      turns: [turn()],
      ...over,
    });

    function storeGetting(found: unknown) {
      const findUnique = vi.fn().mockResolvedValue(found);
      const prisma = {
        conversation: { findUnique },
      } as unknown as WorkspacePrismaService;
      return new PrismaConversationStore(prisma);
    }

    it('answers not-found for a languages column the list would drop', async () => {
      // The same corrupt row must not be a dropped card on one route and a
      // 500 on the other.
      await expect(
        storeGetting(row({ languages: ['vi'] })).get('owner-1', 'conv-1'),
      ).resolves.toBeNull();
    });

    it('answers not-found for a conversation naming an unknown language', async () => {
      await expect(
        storeGetting(row({ languages: ['ja', 'en'] })).get('owner-1', 'conv-1'),
      ).resolves.toBeNull();
    });

    it('drops translation keys this registry does not know, keeping the rest', async () => {
      const conversation = await storeGetting(
        row({
          turns: [turn({ translations: { en: 'hello', ja: 'こんにちは' } })],
        }),
      ).get('owner-1', 'conv-1');

      expect(conversation?.turns[0]?.translations).toEqual({ en: 'hello' });
    });

    it('drops only the turn whose source language cannot be read', async () => {
      const conversation = await storeGetting(
        row({
          turns: [
            turn({ position: 0, sourceLanguages: ['ja'], translations: {} }),
            turn({ position: 1 }),
          ],
        }),
      ).get('owner-1', 'conv-1');

      expect(conversation?.turns.map((t) => t.position)).toEqual([1]);
      expect(conversation?.turnCount).toBe(1);
    });

    it('reads the stored paused total back', async () => {
      const conversation = await storeGetting(row({ pausedMs: 7_000 })).get(
        'owner-1',
        'conv-1',
      );

      expect(conversation?.pausedMs).toBe(7_000);
    });

    it('reads a well-formed conversation through unchanged', async () => {
      const conversation = await storeGetting(row()).get('owner-1', 'conv-1');

      expect(conversation?.languages).toEqual(['vi', 'en']);
      expect(conversation?.turns[0]).toMatchObject({
        sourceLanguages: ['vi'],
        translations: { en: 'hello' },
      });
      // Stored columns only: nothing derives a legacy field back on read.
      expect(conversation).not.toHaveProperty('direction');
      expect(conversation?.turns[0]).not.toHaveProperty('targetText');
    });
  });
});
