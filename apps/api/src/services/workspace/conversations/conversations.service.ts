import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type {
  Conversation,
  ConversationListResponse,
  ConversationSummary,
  RenameConversationRequest,
  SaveConversationRequest,
  SaveConversationTurn,
} from '@chatofy/types';
import {
  CONVERSATION_AUDIO_STORAGE,
  ConversationAudioUnavailableError,
  type ConversationAudioObject,
  type ConversationAudioStorage,
} from '../../../libs/storage/interfaces/conversation-audio-storage.interface';
import {
  buildConversationAudioKey,
  sniffConversationAudio,
} from '../../../libs/storage/conversation-audio';
import {
  CONVERSATION_STORE,
  type ConversationStore,
  type ConversationTurnWrite,
  type ConversationWrite,
  type ListConversationsQuery,
} from './interfaces/conversation-store.interface';
import { MinutesSummarizer } from '../../../libs/minutes-core/minutes-summarizer.service';
import { llmCallScope } from '../../../libs/llm-usage/llm-call-scope';

/** The opening of the transcript a title is drawn from — a topic shows early. */
const TITLE_SOURCE_MAX_CHARS = 2_000;
/**
 * Below this there is nothing to name: a "xin chào" conversation reads better
 * as its own first line than with a guessed topic, and skipping it saves a call.
 */
const TITLE_SOURCE_MIN_CHARS = 40;
/** The stored ceiling, whatever a provider returns. */
const TITLE_MAX_CHARS = 80;
/**
 * How many conversations this process remembers having tried to title. Bounds
 * the memory of {@link ConversationsService.titleAttempted}; past it the oldest
 * is forgotten, which at worst buys that conversation one more attempt.
 */
const TITLE_ATTEMPTS_REMEMBERED = 10_000;
/**
 * The one retry's wait. Measured on dev: three titles at once had two fail —
 * Command Code refused, then Gemini answered 504 DEADLINE_EXCEEDED — so a burst
 * is the likely failure, and a pause outlasts it. One retry, not a loop: the
 * cost ceiling is two calls per conversation.
 */
export const TITLE_RETRY_DELAY_MS = 15_000;

/**
 * The bytes are not a container this API will store.
 *
 * A Nest exception rather than a plain Error translated at the boundary, unlike
 * the storage-outage case below. There is no ambiguity to resolve here: 415 is
 * the answer whatever the caller is doing, and `AllExceptionsFilter` only blanks
 * 5xx messages, so this one survives to tell the client that relabelling the
 * request will not help.
 */
class UnsupportedConversationAudioError extends UnsupportedMediaTypeException {
  constructor() {
    super('Recording must be WebM or MP4 audio');
  }
}

/**
 * The caller's conversation history.
 *
 * `ownerId` is the first argument of every method and is always the verified
 * token's subject — the controller never passes a path or body value into it.
 * A conversation the caller does not own resolves to null in the store and
 * raises the SAME NotFoundException as one that was never written, so the reply
 * says nothing about whether another user holds that id.
 */
@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);
  /**
   * Conversations this process has already tried to title — in flight or
   * done, succeeded or failed. ONE attempt each: a save re-fires on every
   * rename, so without this a conversation whose title keeps failing would
   * spend a summarizer call per save, at the save throttle rather than the
   * minutes one, out of the same quota and failover circuit minutes use.
   * Insertion-ordered, so the oldest is evicted first.
   */
  private readonly titleAttempted = new Set<string>();
  /** Whether "no summarizer configured" has been said once already. */
  private titleUnavailableLogged = false;

  constructor(
    @Inject(CONVERSATION_STORE) private readonly store: ConversationStore,
    @Inject(CONVERSATION_AUDIO_STORAGE)
    private readonly audio: ConversationAudioStorage,
    private readonly summarizer: MinutesSummarizer,
  ) {}

  /** Create or fully replace the caller's conversation under this id. */
  async save(
    ownerId: string,
    conversationId: string,
    body: SaveConversationRequest,
  ): Promise<ConversationSummary> {
    // `audioOffsetMs` is carried through untouched: it is the shift every
    // stored timestamp is read through, and a conversation whose audio is
    // refused — no storage configured, a body over the cap — still has to
    // read the way it read while it was being spoken. Everything else goes
    // through `toConversationWrite`, the one narrowing to stored columns.
    const summary = await this.store.save(
      ownerId,
      conversationId,
      toConversationWrite(body),
    );
    if (summary.title === null) {
      this.titleInBackground(ownerId, conversationId, body);
    }
    return summary;
  }

  /**
   * Name the conversation's topic, after the save has answered.
   *
   * Fire-and-forget by design: the save is what the reader is waiting on, and a
   * title is a nicety the list falls back from (to the first line). So nothing
   * here can delay, fail or change the save's response, and every failure ends
   * in a warn.
   *
   * `setTitleIfEmpty` is the real guard — it writes only where no title is
   * stored, which covers re-saves and two API instances racing. The in-memory
   * set caps the COST: one attempt per conversation per process, so a failing
   * title is not retried on every rename. A restart forgets it, which is one
   * more attempt for a conversation still being edited, and that is fine.
   *
   * Neither the transcript nor the title is logged: both are what someone said.
   */
  private titleInBackground(
    ownerId: string,
    conversationId: string,
    body: SaveConversationRequest,
  ): void {
    const key = `${ownerId}:${conversationId}`;
    if (this.titleAttempted.has(key)) return;

    // Measured on what was SAID, not on the labelled source: a `Speaker A: `
    // prefix per line would let three "xin chào" turns clear the bar.
    const spoken = body.turns.reduce(
      (sum, turn) => sum + (turn.displayText ?? turn.sourceText).trim().length,
      0,
    );
    if (spoken < TITLE_SOURCE_MIN_CHARS) return;
    const transcript = titleSource(body.turns);

    this.titleAttempted.add(key);
    if (this.titleAttempted.size > TITLE_ATTEMPTS_REMEMBERED) {
      const oldest = this.titleAttempted.values().next().value;
      if (oldest !== undefined) this.titleAttempted.delete(oldest);
    }
    try {
      const provider = this.summarizer.get();
      const request = { transcript, language: body.titleLanguage };
      // Run in the owner's scope so the title calls, the delayed retry
      // included, are attributed to them.
      void llmCallScope
        .run({ userId: ownerId }, () =>
          provider.title(request).catch(async () => {
            await new Promise((resolve) =>
              setTimeout(resolve, TITLE_RETRY_DELAY_MS),
            );
            return provider.title(request);
          }),
        )
        .then((title) =>
          this.store.setTitleIfEmpty(
            ownerId,
            conversationId,
            title.slice(0, TITLE_MAX_CHARS),
          ),
        )
        // Load-bearing: nothing else catches this chain, and the process has no
        // unhandled-rejection handler to fall back on.
        .catch((err: unknown) => {
          this.logger.warn(
            `title for conversation ${conversationId} failed: ${errorName(err)}`,
          );
        });
    } catch (err) {
      // `get()` resolves the provider and throws when none is configured. Said
      // once per process: an unkeyed deployment would otherwise warn per save.
      if (!this.titleUnavailableLogged) {
        this.titleUnavailableLogged = true;
        this.logger.warn(
          `conversation titles are off: no summarizer (${errorName(err)})`,
        );
      }
    }
  }

  /**
   * Give the conversation the title its owner chose.
   *
   * The background pass never undoes this: it writes only where no title is
   * stored, so a rename that lands before or after it is the one that stays.
   * The title arrives trimmed and bounded by `renameConversationRequestSchema`.
   */
  async rename(
    ownerId: string,
    conversationId: string,
    body: RenameConversationRequest,
  ): Promise<ConversationSummary> {
    const summary = await this.store.rename(
      ownerId,
      conversationId,
      body.title,
    );
    if (!summary) throw notFound(conversationId);
    return summary;
  }

  async get(ownerId: string, conversationId: string): Promise<Conversation> {
    const conversation = await this.store.get(ownerId, conversationId);
    if (!conversation) throw notFound(conversationId);
    return conversation;
  }

  list(
    ownerId: string,
    query: ListConversationsQuery,
  ): Promise<ConversationListResponse> {
    return this.store.list(ownerId, query);
  }

  /**
   * Store this conversation's recording and point the row at it.
   *
   * The ORDER is: sniff, then CLAIM the key, then write the object, then write
   * the timing columns. A row that names an object which was never stored would
   * render a player that 404s; the reverse — bytes with no row — is invisible
   * and collectable by prefix.
   *
   * The key is claimed ATOMICALLY rather than read-then-written. Two
   * overlapping FIRST uploads for one conversation each mint their own
   * candidate key, but only one `claimAudioKey` call can win the conditional
   * update behind it; the loser reads back the winner's key instead, so both
   * requests store the SAME object. A read-then-write pair — the shape this
   * used before — left a window where both requests could read "no key yet"
   * and each proceed to store its own object, stranding one of them with
   * nothing pointing at it on a PUBLIC-READ bucket that no later delete would
   * ever find.
   *
   * A retry after the key is claimed overwrites the same object for a related
   * reason: a fresh random key per attempt would leave the first attempt's
   * bytes in the bucket with nothing pointing at them.
   */
  async setAudio(
    ownerId: string,
    conversationId: string,
    bytes: Buffer,
    timing: { offsetMs: number; durationMs: number },
  ): Promise<void> {
    // Before anything is sniffed or stored: an unconfigured deployment should
    // refuse without doing the work, and `enabled` is the cheap question.
    if (!this.audio.enabled) {
      throw new ConflictException('Recording storage is not configured');
    }

    // A Content-Type the raw parser does not claim — `application/octet-stream`
    // is the realistic client mistake — leaves `req.body` UNDEFINED rather than
    // empty: body-parser does not pre-initialise it, and the global validation
    // pipe passes a non-Zod metatype through untouched. Without this guard the
    // sniff dereferences `undefined.length` and the caller gets a 500 whose
    // message the exception filter then blanks. 415 is the documented answer and
    // it is the true one: those bytes are not a container this API stores.
    if (!Buffer.isBuffer(bytes)) throw new UnsupportedConversationAudioError();

    const type = sniffConversationAudio(bytes);
    if (!type) throw new UnsupportedConversationAudioError();

    // Claiming the key doubles as the ownership check, and it runs BEFORE the
    // object is written: a foreign id must not be able to put bytes in the
    // bucket even though it could never read the row back. Null means the
    // caller has no such row — the candidate is discarded unused in that case.
    const key = await this.store.claimAudioKey(
      ownerId,
      conversationId,
      buildConversationAudioKey(ownerId, type),
    );
    if (key === null) throw notFound(conversationId);

    await this.storeAudio(key, bytes, type.mime);

    if (
      !(await this.store.setAudio(ownerId, conversationId, {
        key,
        offsetMs: timing.offsetMs,
        durationMs: timing.durationMs,
      }))
    ) {
      // The row went away between the claim and this write — the user deleted
      // the conversation from another tab while the upload was in flight. The
      // object is already in the bucket with nothing pointing at it, and on a
      // PUBLIC-READ bucket that is not merely untidy: it is a recording of a
      // private conversation, reachable by URL, that survives the delete the
      // user asked for and that no later delete will ever find.
      //
      // Best-effort because the 404 is the honest answer either way; a failure
      // to clean up must not be reported as "your conversation exists". A
      // failure IS logged, though — the storage interface's own docblock names
      // a silently vanished cleanup as the one thing this route must not do,
      // and an orphan nobody can see is one nobody can remove by hand either.
      await this.audio.delete(key).catch((err) => {
        this.logger.error(
          `failed to clean up an orphaned conversation recording after its ` +
            `row was deleted mid-upload; remove it by hand: ${key} (${String(err)})`,
        );
      });
      throw notFound(conversationId);
    }
  }

  /** Open this conversation's recording for streaming, for its owner only. */
  async getAudio(
    ownerId: string,
    conversationId: string,
  ): Promise<ConversationAudioObject> {
    // Checked BEFORE the key lookup, unlike `setAudio`'s ownership-first order,
    // because this check does not depend on ownership at all: it answers 409
    // for every id — owned, foreign or absent alike — the moment storage is
    // unconfigured, so moving it first costs no distinction the caller could
    // use to learn whether an id exists. Checking it after the key lookup
    // would 404 for a row with no key even while storage is unconfigured,
    // which is what let this route drift from the documented "409 when
    // storage is unconfigured" contract.
    if (!this.audio.enabled) {
      throw new ConflictException('Recording storage is not configured');
    }

    const key = await this.store.findAudioKey(ownerId, conversationId);
    // A foreign id, an absent conversation and one with no recording all answer
    // identically — the same rule the rest of this service follows, and here it
    // also keeps "that conversation exists but has no audio" from being a signal.
    if (!key) throw notFound(conversationId);

    let object: ConversationAudioObject | null;
    try {
      object = await this.audio.get(key);
    } catch (err) {
      throw asConflict(err);
    }
    if (!object) throw notFound(conversationId);
    return object;
  }

  /**
   * Remove the conversation, and its recording.
   *
   * The object still goes FIRST, on the avatar route's reasoning: if storage
   * refuses, the row survives and still names the key, so the 409 this raises
   * means nothing was deleted and a retry can finish the job. Both the history
   * screen's delete control and the deployment guide read the status that way,
   * and inverting the order would have made a 409 mean "the conversation is
   * gone but its recording leaked" — a failure the caller cannot act on and a
   * retry can only answer 404.
   *
   * What the old order could NOT do was close the race, because reading the
   * key and deleting the row were two statements: an upload's claim and PUT
   * could land between them, leaving an object on a PUBLIC-READ bucket with no
   * row pointing at it and both requests reporting success.
   * `removeReturningAudioKey` closes exactly that window by deleting the row
   * and reporting the key it had as ONE statement, after which the object is
   * removed a second time if the row named one at all.
   *
   * That second delete is unconditional rather than "only when the key changed",
   * and the difference is the whole correctness of this method: because a key is
   * claimed BEFORE its bytes are written, the first delete can fire against a
   * key already on the row whose object does not exist yet, with the upload's
   * PUT landing immediately after. Both reads see the SAME key there, so a
   * comparison would skip the cleanup in precisely the interleaving that needs
   * it. The cost of always deleting is one idempotent request; the cost of
   * comparing is a private recording left on a public-read bucket.
   */
  async remove(ownerId: string, conversationId: string): Promise<void> {
    // Object first, so a storage failure leaves BOTH in place and the 409 is
    // honest about nothing having been deleted.
    const known = await this.store.findAudioKey(ownerId, conversationId);
    if (known) {
      try {
        await this.audio.delete(known);
      } catch (err) {
        throw asConflict(err);
      }
    }

    const { removed, audioKey } = await this.store.removeReturningAudioKey(
      ownerId,
      conversationId,
    );
    if (!removed) throw notFound(conversationId);

    // Unconditional, and NOT "only if this key differs from the one above".
    //
    // A key is claimed BEFORE its bytes are written, so the delete above can
    // run against a key that is already on the row while the object it names
    // does not exist yet — a no-op — and the upload's PUT then lands after it.
    // The two keys are identical in that interleaving, so comparing them skips
    // the one cleanup that was needed and leaves a recording of a private
    // conversation on a public-read bucket with no row pointing at it.
    //
    // Deleting again whenever the row named a key costs one idempotent request
    // on a path that already made one, and it closes the window from both
    // sides: a PUT that lands before this removes the object here, and one that
    // lands after finds the row gone and is cleaned up by `setAudio`'s own
    // compensating delete.
    //
    // The row is gone either way by this point, so a failure here cannot be
    // reported as "your conversation still exists" — it is an orphan, which is
    // worth a loud log and nothing else.
    if (audioKey) {
      await this.audio.delete(audioKey).catch((err) => {
        this.logger.error(
          `orphaned conversation recording after an upload raced its own ` +
            `conversation's deletion; remove it by hand: ${audioKey} (${String(err)})`,
        );
      });
    }
  }

  private async storeAudio(
    key: string,
    bytes: Buffer,
    contentType: string,
  ): Promise<void> {
    try {
      await this.audio.put(key, bytes, contentType);
    } catch (err) {
      throw asConflict(err);
    }
  }
}

/**
 * A storage outage, as a status whose MESSAGE survives.
 *
 * `AllExceptionsFilter` replaces every 5xx message with 'Internal server error',
 * so an outage reported as a 5xx is byte-identical to a crash and tells the
 * caller nothing they can act on. 409 is what the avatar routes already use for
 * exactly this, and the client reads it as terminal rather than retrying forever.
 */
function asConflict(err: unknown): Error {
  if (err instanceof ConversationAudioUnavailableError) {
    return new ConflictException(err.message);
  }
  return err instanceof Error ? err : new Error(String(err));
}

/**
 * One message for both causes. A distinct "not yours" would confirm the id
 * exists somewhere, which is exactly what the owner scoping is preventing.
 */
function notFound(conversationId: string): NotFoundException {
  return new NotFoundException(`no conversation ${conversationId}`);
}

/**
 * The store's write shape, from the HTTP contract's — the one place a body's
 * `SaveConversationRequest` fields are narrowed to what Postgres actually has
 * columns for.
 *
 * `body.languages` and a turn's `sourceLanguages`/`translations` are read AS
 * SENT and never re-derived here: `saveConversationRequestSchema` requires
 * them, and every `body` this function sees was validated against it before it
 * could reach the service.
 */
function toConversationWrite(body: SaveConversationRequest): ConversationWrite {
  return {
    languages: body.languages,
    startedAt: body.startedAt,
    endedAt: body.endedAt,
    audioOffsetMs: body.audioOffsetMs,
    pausedMs: body.pausedMs,
    turns: body.turns.map(toTurnWrite),
    ...(body.mode === undefined ? {} : { mode: body.mode }),
  };
}

/**
 * The opening of the conversation as `Label: text` lines, in the order spoken,
 * cut at {@link TITLE_SOURCE_MAX_CHARS}. The first line is always kept (cut to
 * the ceiling itself), so a conversation of one long turn still has a source.
 */
function titleSource(turns: readonly SaveConversationTurn[]): string {
  const lines = [...turns]
    .sort((a, b) => a.position - b.position)
    .map(
      (turn) =>
        `${turn.speakerLabel ?? (turn.speakerRole === 'speaker_a' ? 'Speaker A' : 'Speaker B')}: ${turn.displayText ?? turn.sourceText}`,
    );
  let source = '';
  for (const line of lines) {
    const next = source ? `${source}\n${line}` : line;
    if (next.length > TITLE_SOURCE_MAX_CHARS) {
      return source || line.slice(0, TITLE_SOURCE_MAX_CHARS);
    }
    source = next;
  }
  return source;
}

/** An error's class name only — a provider message can quote the transcript. */
function errorName(err: unknown): string {
  return err instanceof Error ? err.name : 'error';
}

/** One turn's write shape: the turn columns Postgres stores. */
function toTurnWrite(turn: SaveConversationTurn): ConversationTurnWrite {
  return {
    position: turn.position,
    speakerRole: turn.speakerRole,
    speakerLabel: turn.speakerLabel,
    sourceText: turn.sourceText,
    displayText: turn.displayText,
    sourceLanguages: turn.sourceLanguages,
    translations: turn.translations,
    offsetMs: turn.offsetMs,
  };
}
