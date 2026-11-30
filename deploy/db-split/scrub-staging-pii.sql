-- Scrubs personal data out of a restored copy of the production database, so
-- the copy can back staging. Run by scrub-staging-pii.sh, in one transaction,
-- as a superuser, on the MONOLITH-shaped restore (everything still in `public`)
-- before split-database.sh and before any service starts:
--
--   deploy/db-split/scrub-staging-pii.sh "$ADMIN_URL"
--
-- It is its own transaction, run right after the restore finishes: a
-- pg_restore cannot carry another file into its transaction, and nothing reads
-- the restore until the services start, after the scrub.
--
-- What it does, table by table:
--   - User: email becomes `user-<id>@scrubbed.invalid`; name, googleSub and
--     avatarKey become null; every passwordHash becomes NO_PASSWORD (below),
--     so no restored account can sign in. Testers register fresh accounts.
--   - TeamInvite: email becomes `invite-<id>@scrubbed.invalid`, and the hash of
--     the mailed token becomes a value no token hashes to.
--   - Everything people wrote or said (transcripts, translations, minutes,
--     conference turns and chat, glossaries, AI Contexts, titles, team names,
--     speaker and participant names, owner notes on payments) becomes lorem
--     ipsum of the same length. JSON keeps its keys and shape; only its strings
--     change. Arrays keep their length.
--   - Conversation recordings: audioKey and its two timings become null, so no
--     staging row points at a recording in the production bucket.
--   - Payment rails: Subscription.externalId, Polar/SePay grant references,
--     the ledger keys derived from them and webhook ids become
--     `scrubbed:<row id>`; PaymentOrder.orderCode and externalRef become null.
--     Free-month and promo references stay: they hold no provider id, and the
--     free one is what stops a second grant for the same month.
-- Ids, timestamps, languages, statuses, settings and credit amounts are kept,
-- so the row counts, the history screens and the ledger still add up.
--
-- Every write is a pure function of the row, so a second run changes nothing.
-- The checks at the end raise if any value is still unscrubbed, and every text
-- or JSON column in `public` must be listed below as scrubbed or kept on
-- purpose: a column added later fails the run until someone decides which.

\set ON_ERROR_STOP on

-- Outside a transaction SET LOCAL does nothing, which is how this file tells
-- it was run on its own: then a failed check would leave half a scrub behind.
SET LOCAL scrub.in_transaction = 'on';
SET LOCAL lock_timeout = '10s';

\if :{?scrub_database}
\else
  DO $$ BEGIN RAISE EXCEPTION 'scrub_database is not set (psql -v scrub_database=<the database to scrub>)'; END $$;
\endif
-- The password hash every restored account gets. Not an argon2 string, so
-- argon2.verify rejects it before hashing anything; PasswordHasher.verify turns
-- that into "no match", and login answers its usual 401. It is deliberately
-- not null: a null hash reads as a Google-first account, which Google sign-in
-- would link to; a non-null one is never auto-linked.
SET LOCAL scrub.no_password = 'scrubbed:no-password';
-- psql variables do not reach inside a DO body; a custom setting does.
SET LOCAL scrub.database = :'scrub_database';

DO $$
DECLARE
  unreviewed text;
BEGIN
  IF current_setting('scrub.in_transaction', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'run through scrub-staging-pii.sh: the scrub needs one transaction';
  END IF;
  -- The production Postgres is published on the deploy host at 5433. The
  -- runner refuses that URL before connecting; this catches a direct psql run.
  IF inet_server_port() = 5433 THEN
    RAISE EXCEPTION 'refusing to scrub a server on port 5433: that is the production database';
  END IF;
  -- Naming the database is the confirmation that this copy is the one to scrub.
  IF current_setting('scrub.database') <> current_database() THEN
    RAISE EXCEPTION 'scrub_database is %, but this is database %',
      current_setting('scrub.database'), current_database();
  END IF;
  IF to_regclass('public."User"') IS NULL
     OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'db_split') THEN
    RAISE EXCEPTION 'no monolith tables in public: scrub the restore before splitting it';
  END IF;

  -- Every text, JSON and array column in public, scrubbed below or kept because
  -- it holds no personal data. Kept columns are ids, enums, language codes,
  -- model names, statuses and hashes the application derives itself.
  SELECT string_agg(c.table_name || '.' || c.column_name, ', ' ORDER BY 1) INTO unreviewed
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name <> '_prisma_migrations'
    AND c.data_type IN ('text', 'character varying', 'character', 'json', 'jsonb', 'ARRAY')
    AND c.column_name NOT IN ('id')
    AND (c.table_name || '.' || c.column_name) NOT IN (
      -- scrubbed
      'User.email', 'User.name', 'User.passwordHash', 'User.googleSub', 'User.avatarKey',
      'TeamInvite.email', 'TeamInvite.tokenHash', 'Team.name',
      'Conversation.title', 'Conversation.searchTitle', 'Conversation.audioKey',
      'ConversationTurn.speakerLabel', 'ConversationTurn.sourceText',
      'ConversationTurn.displayText', 'ConversationTurn.translations',
      'ConversationTurn.searchText',
      'MeetingMinutes.summary', 'MeetingMinutes.keyPoints', 'MeetingMinutes.decisions',
      'MinutesActionItem.description', 'MinutesActionItem.owner',
      'TranslationContext.name', 'TranslationContext.topic', 'TranslationContext.hotwords',
      'GlossaryTerm.terms',
      'Glossary.name', 'Glossary.description',
      'GlossaryItem.original', 'GlossaryItem.translation', 'GlossaryItem.notes',
      'Conference.title', 'ConferenceParticipant.displayName',
      'ConferenceTurn.sourceText', 'ConferenceTurn.translations', 'ConferenceMessage.text',
      'ConferenceMinutes.summary', 'ConferenceMinutes.keyPoints', 'ConferenceMinutes.decisions',
      'ConferenceMinutesActionItem.description', 'ConferenceMinutesActionItem.owner',
      'Subscription.externalId', 'CreditGrant.externalRef', 'CreditEntry.idempotencyKey',
      'CreditEntry.reason', 'PaymentOrder.orderCode', 'PaymentOrder.externalRef',
      'PaymentOrder.resolvedNote', 'WebhookEvent.eventId', 'WebhookEvent.objectId',
      -- kept
      'User.locale', 'UserPreferences.userId', 'UserPreferences.data',
      'Conversation.ownerId', 'Conversation.clientId', 'Conversation.languages',
      'Conversation.mode',
      'ConversationTurn.conversationId', 'ConversationTurn.speakerRole',
      'ConversationTurn.sourceLanguages',
      'MeetingMinutes.conversationId', 'MeetingMinutes.status', 'MeetingMinutes.model',
      'MinutesActionItem.minutesId', 'MinutesActionItem.dueDate',
      'TranslationContext.ownerId', 'TranslationContext.clientId', 'TranslationContext.style',
      'TranslationContext.glossaryId', 'TranslationContext.teamId',
      'GlossaryTerm.contextId',
      'Glossary.clientId', 'Glossary.ownerId', 'Glossary.sourceLang', 'Glossary.teamId',
      'GlossaryItem.clientId', 'GlossaryItem.glossaryId', 'GlossaryItem.targetLang',
      'TeamMember.teamId', 'TeamMember.userId', 'TeamMember.role',
      'TeamInvite.teamId', 'TeamInvite.role', 'TeamInvite.invitedById',
      'Conference.ownerId', 'Conference.status',
      'ConferenceParticipant.conferenceId', 'ConferenceParticipant.userId',
      'ConferenceParticipant.sourceLanguage', 'ConferenceParticipant.status',
      'ConferenceTurn.conferenceId', 'ConferenceTurn.participantId',
      'ConferenceTurn.sourceLanguage',
      'ConferenceMessage.conferenceId', 'ConferenceMessage.participantId',
      'ConferenceMessage.sourceLanguage',
      'ConferenceMinutes.conferenceId', 'ConferenceMinutes.status', 'ConferenceMinutes.model',
      'ConferenceMinutesActionItem.minutesId', 'ConferenceMinutesActionItem.dueDate',
      'LlmCallRecord.userId', 'LlmCallRecord.sessionId', 'LlmCallRecord.kind',
      'LlmCallRecord.purpose', 'LlmCallRecord.host', 'LlmCallRecord.model',
      'LlmCallRecord.promptHash',
      'Plan.code', 'Plan.kind',
      'CreditGrant.userId', 'CreditGrant.source', 'CreditGrant.planCode',
      'CreditGrant.currency', 'CreditGrant.status',
      'CreditLease.userId', 'CreditLease.status',
      'CreditEntry.userId', 'CreditEntry.grantId', 'CreditEntry.leaseId', 'CreditEntry.kind',
      'CreditEntry.sessionId', 'CreditEntry.conversationId',
      'Subscription.userId', 'Subscription.provider', 'Subscription.status',
      'PaymentOrder.userId', 'PaymentOrder.provider', 'PaymentOrder.planCode',
      'PaymentOrder.currency', 'PaymentOrder.status', 'PaymentOrder.reviewReason',
      'WebhookEvent.provider', 'WebhookEvent.type', 'WebhookEvent.outcome'
    );
  IF unreviewed IS NOT NULL THEN
    RAISE EXCEPTION 'columns this scrub has not reviewed: % (scrub them or list them as kept)',
      unreviewed;
  END IF;
END $$;

-- Session-local helpers: pg_temp disappears with the connection, so the split
-- that follows finds nothing in public it does not own.

-- Lorem ipsum of exactly the input's length. A fixed point: scrubbing the
-- output again returns it unchanged, which is what the checks below test.
CREATE FUNCTION pg_temp.scrub_text(t text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT left(repeat('lorem ipsum dolor sit amet ', length(t) / 27 + 1), length(t))
$$;

CREATE FUNCTION pg_temp.scrub_array(a text[]) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN a IS NULL THEN NULL ELSE
    array(SELECT pg_temp.scrub_text(x) FROM unnest(a) WITH ORDINALITY AS u(x, i) ORDER BY i)
  END
$$;

-- Every string in a JSON document, at any depth; keys, numbers and shape stay.
CREATE FUNCTION pg_temp.scrub_json(j jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  CASE jsonb_typeof(j)
    WHEN 'string' THEN RETURN to_jsonb(pg_temp.scrub_text(j #>> '{}'));
    WHEN 'object' THEN
      RETURN coalesce((SELECT jsonb_object_agg(k, pg_temp.scrub_json(v)) FROM jsonb_each(j) AS e(k, v)),
                      '{}'::jsonb);
    WHEN 'array' THEN
      RETURN coalesce((SELECT jsonb_agg(pg_temp.scrub_json(v) ORDER BY i)
                       FROM jsonb_array_elements(j) WITH ORDINALITY AS a(v, i)),
                      '[]'::jsonb);
    ELSE RETURN j;
  END CASE;
END
$$;

-- Accounts and invites.
UPDATE public."User" SET
  email = 'user-' || id || '@scrubbed.invalid',
  name = NULL,
  "passwordHash" = current_setting('scrub.no_password'),
  "googleSub" = NULL,
  "avatarKey" = NULL;

UPDATE public."TeamInvite" SET
  email = 'invite-' || id || '@scrubbed.invalid',
  "tokenHash" = 'scrubbed:' || id;

UPDATE public."Team" SET name = pg_temp.scrub_text(name);

-- Conversations, their turns and minutes.
UPDATE public."Conversation" SET
  title = pg_temp.scrub_text(title),
  "searchTitle" = pg_temp.scrub_text("searchTitle"),
  "audioKey" = NULL,
  "audioOffsetMs" = NULL,
  "audioDurationMs" = NULL;

UPDATE public."ConversationTurn" SET
  "speakerLabel" = pg_temp.scrub_text("speakerLabel"),
  "sourceText" = pg_temp.scrub_text("sourceText"),
  "displayText" = pg_temp.scrub_text("displayText"),
  translations = pg_temp.scrub_json(translations),
  "searchText" = pg_temp.scrub_text("searchText");

UPDATE public."MeetingMinutes" SET
  summary = pg_temp.scrub_text(summary),
  "keyPoints" = pg_temp.scrub_array("keyPoints"),
  decisions = pg_temp.scrub_array(decisions);

UPDATE public."MinutesActionItem" SET
  description = pg_temp.scrub_text(description),
  owner = pg_temp.scrub_text(owner);

-- AI Contexts and glossaries.
UPDATE public."TranslationContext" SET
  name = pg_temp.scrub_text(name),
  topic = pg_temp.scrub_text(topic),
  hotwords = pg_temp.scrub_array(hotwords);

UPDATE public."GlossaryTerm" SET terms = pg_temp.scrub_json(terms);

UPDATE public."Glossary" SET
  name = pg_temp.scrub_text(name),
  description = pg_temp.scrub_text(description);

UPDATE public."GlossaryItem" SET
  original = pg_temp.scrub_text(original),
  translation = pg_temp.scrub_text(translation),
  notes = pg_temp.scrub_text(notes);

-- Conferences.
UPDATE public."Conference" SET title = pg_temp.scrub_text(title);

UPDATE public."ConferenceParticipant" SET "displayName" = NULL;

UPDATE public."ConferenceTurn" SET
  "sourceText" = pg_temp.scrub_text("sourceText"),
  translations = pg_temp.scrub_json(translations);

UPDATE public."ConferenceMessage" SET text = pg_temp.scrub_text(text);

UPDATE public."ConferenceMinutes" SET
  summary = pg_temp.scrub_text(summary),
  "keyPoints" = pg_temp.scrub_array("keyPoints"),
  decisions = pg_temp.scrub_array(decisions);

UPDATE public."ConferenceMinutesActionItem" SET
  description = pg_temp.scrub_text(description),
  owner = pg_temp.scrub_text(owner);

-- Payment rails. Grant references are `free:<userId>:<month>`, `promo:<uuid>`
-- or a provider's id (`polar:...`, `sepay:...`); only the last kind is scrubbed.
-- A grant's ledger entry is keyed `grant:<externalRef>`, so it follows.
UPDATE public."Subscription" SET "externalId" = 'scrubbed:' || id;

UPDATE public."CreditGrant" SET "externalRef" = 'scrubbed:' || id
WHERE "externalRef" NOT LIKE 'free:%' AND "externalRef" NOT LIKE 'promo:%';

UPDATE public."CreditEntry" SET "idempotencyKey" = 'scrubbed:' || id
WHERE "idempotencyKey" ~ '(polar|sepay):';

-- Free-text reasons can carry an owner's note about a person.
UPDATE public."CreditEntry" SET reason = pg_temp.scrub_text(reason);

UPDATE public."PaymentOrder" SET
  "orderCode" = NULL,
  "externalRef" = NULL,
  "resolvedNote" = pg_temp.scrub_text("resolvedNote");

UPDATE public."WebhookEvent" SET
  "eventId" = 'scrubbed:' || id,
  "objectId" = 'scrubbed:' || id;

-- Each count is the rows still holding an unscrubbed value; all must be 0.
DO $$
DECLARE
  failed text;
BEGIN
  SELECT string_agg(name || ' (' || n || ')', ', ' ORDER BY name) INTO failed FROM (
    SELECT 'User' AS name, count(*) AS n FROM public."User"
    WHERE email <> 'user-' || id || '@scrubbed.invalid' OR name IS NOT NULL
       OR "passwordHash" IS DISTINCT FROM current_setting('scrub.no_password')
       OR "googleSub" IS NOT NULL OR "avatarKey" IS NOT NULL
    UNION ALL SELECT 'TeamInvite', count(*) FROM public."TeamInvite"
    WHERE email <> 'invite-' || id || '@scrubbed.invalid' OR "tokenHash" <> 'scrubbed:' || id
    UNION ALL SELECT 'Team', count(*) FROM public."Team"
    WHERE name IS DISTINCT FROM pg_temp.scrub_text(name)
    UNION ALL SELECT 'Conversation', count(*) FROM public."Conversation"
    WHERE title IS DISTINCT FROM pg_temp.scrub_text(title)
       OR "searchTitle" IS DISTINCT FROM pg_temp.scrub_text("searchTitle")
       OR "audioKey" IS NOT NULL OR "audioOffsetMs" IS NOT NULL OR "audioDurationMs" IS NOT NULL
    UNION ALL SELECT 'ConversationTurn', count(*) FROM public."ConversationTurn"
    WHERE "speakerLabel" IS DISTINCT FROM pg_temp.scrub_text("speakerLabel")
       OR "sourceText" IS DISTINCT FROM pg_temp.scrub_text("sourceText")
       OR "displayText" IS DISTINCT FROM pg_temp.scrub_text("displayText")
       OR translations IS DISTINCT FROM pg_temp.scrub_json(translations)
       OR "searchText" IS DISTINCT FROM pg_temp.scrub_text("searchText")
    UNION ALL SELECT 'MeetingMinutes', count(*) FROM public."MeetingMinutes"
    WHERE summary IS DISTINCT FROM pg_temp.scrub_text(summary)
       OR "keyPoints" IS DISTINCT FROM pg_temp.scrub_array("keyPoints")
       OR decisions IS DISTINCT FROM pg_temp.scrub_array(decisions)
    UNION ALL SELECT 'MinutesActionItem', count(*) FROM public."MinutesActionItem"
    WHERE description IS DISTINCT FROM pg_temp.scrub_text(description)
       OR owner IS DISTINCT FROM pg_temp.scrub_text(owner)
    UNION ALL SELECT 'TranslationContext', count(*) FROM public."TranslationContext"
    WHERE name IS DISTINCT FROM pg_temp.scrub_text(name)
       OR topic IS DISTINCT FROM pg_temp.scrub_text(topic)
       OR hotwords IS DISTINCT FROM pg_temp.scrub_array(hotwords)
    UNION ALL SELECT 'GlossaryTerm', count(*) FROM public."GlossaryTerm"
    WHERE terms IS DISTINCT FROM pg_temp.scrub_json(terms)
    UNION ALL SELECT 'Glossary', count(*) FROM public."Glossary"
    WHERE name IS DISTINCT FROM pg_temp.scrub_text(name)
       OR description IS DISTINCT FROM pg_temp.scrub_text(description)
    UNION ALL SELECT 'GlossaryItem', count(*) FROM public."GlossaryItem"
    WHERE original IS DISTINCT FROM pg_temp.scrub_text(original)
       OR translation IS DISTINCT FROM pg_temp.scrub_text(translation)
       OR notes IS DISTINCT FROM pg_temp.scrub_text(notes)
    UNION ALL SELECT 'Conference', count(*) FROM public."Conference"
    WHERE title IS DISTINCT FROM pg_temp.scrub_text(title)
    UNION ALL SELECT 'ConferenceParticipant', count(*) FROM public."ConferenceParticipant"
    WHERE "displayName" IS NOT NULL
    UNION ALL SELECT 'ConferenceTurn', count(*) FROM public."ConferenceTurn"
    WHERE "sourceText" IS DISTINCT FROM pg_temp.scrub_text("sourceText")
       OR translations IS DISTINCT FROM pg_temp.scrub_json(translations)
    UNION ALL SELECT 'ConferenceMessage', count(*) FROM public."ConferenceMessage"
    WHERE text IS DISTINCT FROM pg_temp.scrub_text(text)
    UNION ALL SELECT 'ConferenceMinutes', count(*) FROM public."ConferenceMinutes"
    WHERE summary IS DISTINCT FROM pg_temp.scrub_text(summary)
       OR "keyPoints" IS DISTINCT FROM pg_temp.scrub_array("keyPoints")
       OR decisions IS DISTINCT FROM pg_temp.scrub_array(decisions)
    UNION ALL SELECT 'ConferenceMinutesActionItem', count(*) FROM public."ConferenceMinutesActionItem"
    WHERE description IS DISTINCT FROM pg_temp.scrub_text(description)
       OR owner IS DISTINCT FROM pg_temp.scrub_text(owner)
    UNION ALL SELECT 'Subscription', count(*) FROM public."Subscription"
    WHERE "externalId" <> 'scrubbed:' || id
    UNION ALL SELECT 'CreditGrant', count(*) FROM public."CreditGrant"
    WHERE "externalRef" NOT LIKE 'free:%' AND "externalRef" NOT LIKE 'promo:%'
      AND "externalRef" <> 'scrubbed:' || id
    UNION ALL SELECT 'CreditEntry', count(*) FROM public."CreditEntry"
    WHERE "idempotencyKey" ~ '(polar|sepay):'
       OR reason IS DISTINCT FROM pg_temp.scrub_text(reason)
    UNION ALL SELECT 'PaymentOrder', count(*) FROM public."PaymentOrder"
    WHERE "orderCode" IS NOT NULL OR "externalRef" IS NOT NULL
       OR "resolvedNote" IS DISTINCT FROM pg_temp.scrub_text("resolvedNote")
    UNION ALL SELECT 'WebhookEvent', count(*) FROM public."WebhookEvent"
    WHERE "eventId" <> 'scrubbed:' || id OR "objectId" <> 'scrubbed:' || id
  ) checks WHERE n > 0;
  IF failed IS NOT NULL THEN
    RAISE EXCEPTION 'unscrubbed rows remain: %', failed;
  END IF;
  RAISE NOTICE 'scrub verified: no unscrubbed value in any scrubbed column';
END $$;

-- Real addresses among the restored accounts: must print 0. After the split
-- the same check reads identity."User".
SELECT count(*) AS unscrubbed_emails FROM public."User"
WHERE email NOT LIKE '%@scrubbed.invalid';
