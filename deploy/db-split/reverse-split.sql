-- Undoes split-database.sh: moves the 27 tables from the four service schemas
-- back into `public` and restores the monolith's migration history, so the
-- database is again what the monolith chain and compose expect. The full
-- rollback runs it on a SCRATCH copy of the cluster database, never on the
-- cluster's own:
--
--   pg_restore --no-owner --no-acl -d <scratch> cluster.dump   # as a superuser
--   psql "$SCRATCH_ADMIN_URL" --no-psqlrc -v ON_ERROR_STOP=1 --single-transaction \
--     -f deploy/db-split/reverse-split.sql
--   pg_dump --format=custom --no-owner --no-acl <scratch> > reversed.dump
--
-- then restore reversed.dump into compose as its own user (--no-owner), which
-- owns everything there, as before the split.
--
-- Everything runs in ONE transaction, the checks included: a failed check
-- leaves the scratch database exactly as it was.
--
-- It refuses when:
--   - db_split (the split's row counts and archived monolith history) is gone;
--   - any service has applied a migration after its 0_init baseline: the
--     tables are then in a shape the monolith chain does not describe;
--   - a service schema holds a table the split did not put there;
--   - `public` holds anything but the split's tombstone history;
--   - a row count changes across the move.

\set ON_ERROR_STOP on

SET LOCAL lock_timeout = '10s';

-- Outside a transaction block SET LOCAL does nothing, which is how this file
-- can tell it was run without --single-transaction.
DO $$
BEGIN
  IF current_setting('lock_timeout') <> '10s' THEN
    RAISE EXCEPTION 'run with psql --single-transaction: the reversal must be all or nothing';
  END IF;
  IF to_regclass('db_split.row_counts') IS NULL THEN
    RAISE EXCEPTION 'db_split.row_counts is missing: this database was never split, or was already reversed';
  END IF;
  IF to_regclass('db_split._prisma_migrations') IS NULL THEN
    RAISE EXCEPTION 'db_split._prisma_migrations (the archived monolith history) is missing';
  END IF;
END $$;

DO $$
DECLARE
  svc text;
  extra text;
  stray text;
  missing text;
BEGIN
  -- 1. No service migrated past its baseline.
  FOREACH svc IN ARRAY ARRAY['identity', 'workspace', 'billing', 'conference'] LOOP
    IF to_regclass(format('%I._prisma_migrations', svc)) IS NOT NULL THEN
      EXECUTE format(
        'SELECT string_agg(migration_name, '', '' ORDER BY migration_name) FROM %I._prisma_migrations
         WHERE migration_name <> %L AND rolled_back_at IS NULL', svc, '0_init_' || svc)
        INTO extra;
      IF extra IS NOT NULL THEN
        RAISE EXCEPTION '% applied migrations after its baseline (%): the monolith chain does not describe its tables',
          svc, extra;
      END IF;
    END IF;
  END LOOP;

  -- 2. The service schemas hold the split's tables and their own history only.
  SELECT string_agg(format('%s.%s', c.relnamespace::regnamespace, c.relname), ', ' ORDER BY 1) INTO stray
  FROM pg_class c
  WHERE c.relnamespace::regnamespace::text IN ('identity', 'workspace', 'billing', 'conference')
    AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    AND c.relname <> '_prisma_migrations'
    AND NOT EXISTS (SELECT 1 FROM db_split.row_counts r
                    WHERE r.table_name = c.relname
                      AND r.target_schema = c.relnamespace::regnamespace::text);
  IF stray IS NOT NULL THEN
    RAISE EXCEPTION 'objects the split did not create: %', stray;
  END IF;

  SELECT string_agg(format('%s.%s', r.target_schema, r.table_name), ', ') INTO missing
  FROM db_split.row_counts r
  WHERE to_regclass(format('%I.%I', r.target_schema, r.table_name)) IS NULL;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'tables missing from their service schema: %', missing;
  END IF;

  -- 3. `public` holds only the tombstone history the split left there (and
  -- pg_trgm's own objects, which belong to the extension).
  SELECT string_agg(c.relname, ', ') INTO stray FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    AND c.relname <> '_prisma_migrations'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
                    AND d.objid = c.oid AND d.deptype = 'e');
  IF stray IS NOT NULL THEN
    RAISE EXCEPTION 'public already holds tables: %', stray;
  END IF;
  IF (SELECT count(*) FROM public._prisma_migrations) <> 1
     OR NOT EXISTS (SELECT 1 FROM public._prisma_migrations
                    WHERE migration_name = 'database_split_into_service_schemas') THEN
    RAISE EXCEPTION 'public._prisma_migrations is not the split''s one-row tombstone';
  END IF;
END $$;

-- The move, counted before and after under the same lock.
CREATE TEMP TABLE reverse_counts (table_name text PRIMARY KEY, from_schema text, before bigint, after bigint)
  ON COMMIT DROP;

DO $$
DECLARE
  t record;
  n bigint;
BEGIN
  FOR t IN SELECT table_name, target_schema FROM db_split.row_counts ORDER BY table_name LOOP
    EXECUTE format('LOCK TABLE %I.%I IN ACCESS EXCLUSIVE MODE', t.target_schema, t.table_name);
    EXECUTE format('SELECT count(*) FROM %I.%I', t.target_schema, t.table_name) INTO n;
    INSERT INTO reverse_counts VALUES (t.table_name, t.target_schema, n, NULL);
    EXECUTE format('ALTER TABLE %I.%I SET SCHEMA public', t.target_schema, t.table_name);
  END LOOP;
END $$;

-- The monolith history comes back; the tombstone and the services' own
-- histories go (each held one baseline row, checked above).
DROP TABLE public._prisma_migrations;
ALTER TABLE db_split._prisma_migrations SET SCHEMA public;
DROP TABLE IF EXISTS identity._prisma_migrations, workspace._prisma_migrations,
  billing._prisma_migrations, conference._prisma_migrations;

-- RESTRICT (the default): a schema that still holds anything stops the run.
DROP SCHEMA identity;
DROP SCHEMA workspace;
DROP SCHEMA billing;
DROP SCHEMA conference;

DO $$
DECLARE
  t record;
  n bigint;
  moved int := 0;
  head text;
BEGIN
  FOR t IN SELECT table_name, before FROM reverse_counts ORDER BY table_name LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t.table_name) INTO n;
    IF n IS DISTINCT FROM t.before THEN
      RAISE EXCEPTION 'public.% holds % rows, % before the move', t.table_name, n, t.before;
    END IF;
    RAISE NOTICE '%: % rows', rpad(t.table_name, 28), n;
    moved := moved + 1;
  END LOOP;
  IF moved <> (SELECT count(*) FROM db_split.row_counts) THEN
    RAISE EXCEPTION 'moved % tables, the split recorded %', moved, (SELECT count(*) FROM db_split.row_counts);
  END IF;
  IF EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL) THEN
    RAISE EXCEPTION 'the restored monolith history has an unfinished migration';
  END IF;
  SELECT max(migration_name) INTO head FROM public._prisma_migrations WHERE finished_at IS NOT NULL;
  RAISE NOTICE 'tables: % back in public, row counts unchanged; monolith history head: %', moved, head;
END $$;

-- The split's bookkeeping goes last: kept, it would make a later split of this
-- database refuse as "already split".
DROP TABLE db_split.row_counts;
DROP SCHEMA db_split;
