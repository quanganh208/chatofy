-- Moves the monolith's 27 tables out of `public` into their services' schemas.
-- Run by split-database.sh after 01 and before 03, all in one transaction, as
-- a superuser, with the application stopped.
--
-- ALTER TABLE ... SET SCHEMA only rewrites catalog rows: the data stays where it
-- is, and indexes, CHECKs and the foreign keys (none crosses a service, which
-- 04-verify.sql proves) move with their table.
--
-- Before moving anything it records each table's row count and destination in
-- `db_split.row_counts`, an admin-only schema no service can read. 03 reads the
-- destinations from there and 04 checks the counts against it.

\set ON_ERROR_STOP on

-- The move needs an ACCESS EXCLUSIVE lock on every table. A forgotten
-- connection holding one should fail the run, not stall it indefinitely while
-- every new query queues behind the waiting ALTER.
SET LOCAL lock_timeout = '10s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'db_split') THEN
    RAISE EXCEPTION 'schema db_split exists: this database was already split';
  END IF;
END $$;

CREATE SCHEMA db_split;
REVOKE ALL ON SCHEMA db_split FROM PUBLIC;

CREATE TABLE db_split.row_counts (
  table_name text PRIMARY KEY,
  target_schema text NOT NULL,
  row_count bigint
);

-- Which service owns each table. The per-service Prisma schemas say the same,
-- and check-service-schemas-match-monolith.mts keeps them in step with the
-- monolith's; 04 fails if a table here is missing from its schema afterwards.
INSERT INTO db_split.row_counts (table_name, target_schema) VALUES
  ('User', 'identity'),
  ('UserPreferences', 'identity'),
  ('Conversation', 'workspace'),
  ('ConversationTurn', 'workspace'),
  ('MeetingMinutes', 'workspace'),
  ('MinutesActionItem', 'workspace'),
  ('TranslationContext', 'workspace'),
  ('Glossary', 'workspace'),
  ('GlossaryItem', 'workspace'),
  ('GlossaryTerm', 'workspace'),
  ('Team', 'workspace'),
  ('TeamMember', 'workspace'),
  ('TeamInvite', 'workspace'),
  ('LlmCallRecord', 'billing'),
  ('Plan', 'billing'),
  ('CreditGrant', 'billing'),
  ('CreditLease', 'billing'),
  ('CreditEntry', 'billing'),
  ('Subscription', 'billing'),
  ('PaymentOrder', 'billing'),
  ('WebhookEvent', 'billing'),
  ('Conference', 'conference'),
  ('ConferenceParticipant', 'conference'),
  ('ConferenceTurn', 'conference'),
  ('ConferenceMessage', 'conference'),
  ('ConferenceMinutes', 'conference'),
  ('ConferenceMinutesActionItem', 'conference');

DO $$
DECLARE
  stray text;
  missing text;
  unfinished int;
  t record;
BEGIN
  -- A table in `public` that no service owns would be left behind, readable
  -- by nobody once the monolith is gone. Stop and name it instead.
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO stray
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relkind IN ('r', 'p')
    AND c.relname <> '_prisma_migrations'
    AND c.relname NOT IN (SELECT table_name FROM db_split.row_counts);
  IF stray IS NOT NULL THEN
    RAISE EXCEPTION 'tables in public that no service owns: %', stray;
  END IF;

  SELECT string_agg(r.table_name, ', ' ORDER BY r.table_name) INTO missing
  FROM db_split.row_counts r
  WHERE to_regclass(format('public.%I', r.table_name)) IS NULL;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'tables missing from public: %', missing;
  END IF;

  -- The service baselines describe the monolith at the head of its chain. A
  -- half-applied migration means the tables are in some other shape.
  SELECT count(*) INTO unfinished FROM public._prisma_migrations
  WHERE finished_at IS NULL AND rolled_back_at IS NULL;
  IF unfinished > 0 THEN
    RAISE EXCEPTION '% monolith migration(s) started but never finished', unfinished;
  END IF;

  -- Counted under the same lock that moves the table, so no write can land
  -- between the count and the move.
  FOR t IN SELECT table_name, target_schema FROM db_split.row_counts LOOP
    EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE', t.table_name);
    EXECUTE format(
      'UPDATE db_split.row_counts SET row_count = (SELECT count(*) FROM public.%I) WHERE table_name = %L',
      t.table_name, t.table_name);
    EXECUTE format('ALTER TABLE public.%I SET SCHEMA %I', t.table_name, t.target_schema);
  END LOOP;
END $$;
