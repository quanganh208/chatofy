-- Proves the split database is what the services expect. Run by
-- split-database.sh as the last part of the split's one transaction, so a
-- failed check undoes the whole split. It only reads, so it can also be rerun
-- alone, until the services start writing (then the row counts move on).
-- Raises (exit 3 under ON_ERROR_STOP) on the first failed check, otherwise
-- prints one NOTICE per check.
--
--   1. every table is in its schema, owned by its role, and holds exactly the
--      rows counted before the move, read AS that role;
--   2. `public` holds no table but the monolith's tombstone history;
--   3. no foreign key crosses from one schema to another;
--   4. every role is refused every other service's schema (12 pairs), by its
--      privileges and by a live read; nobody else may use any of the four.

\set ON_ERROR_STOP on

DO $$
DECLARE
  t record;
  owner text;
  rows_now bigint;
  checked int := 0;
BEGIN
  FOR t IN SELECT table_name, target_schema, row_count FROM db_split.row_counts
           ORDER BY target_schema, table_name LOOP
    SELECT c.relowner::regrole::text INTO owner FROM pg_class c
    WHERE c.relnamespace = t.target_schema::regnamespace AND c.relname = t.table_name;
    IF owner IS NULL THEN
      RAISE EXCEPTION '%.% does not exist', t.target_schema, t.table_name;
    END IF;
    IF owner <> t.target_schema || '_svc' THEN
      RAISE EXCEPTION '%.% is owned by %, not %_svc',
        t.target_schema, t.table_name, owner, t.target_schema;
    END IF;
    EXECUTE format('SET LOCAL ROLE %I', t.target_schema || '_svc');
    EXECUTE format('SELECT count(*) FROM %I.%I', t.target_schema, t.table_name)
      INTO rows_now;
    RESET ROLE;
    IF rows_now IS DISTINCT FROM t.row_count THEN
      RAISE EXCEPTION '%.% holds % rows, % before the move',
        t.target_schema, t.table_name, rows_now, t.row_count;
    END IF;
    checked := checked + 1;
  END LOOP;
  RAISE NOTICE 'tables: % in place, owned by their roles, row counts unchanged', checked;
END $$;

DO $$
DECLARE
  left_behind text;
BEGIN
  SELECT string_agg(relname, ', ') INTO left_behind FROM pg_class
  WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
    AND relname <> '_prisma_migrations';
  IF left_behind IS NOT NULL THEN
    RAISE EXCEPTION 'tables still in public: %', left_behind;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public._prisma_migrations
                 WHERE migration_name = 'database_split_into_service_schemas'
                   AND finished_at IS NULL AND rolled_back_at IS NULL) THEN
    RAISE EXCEPTION 'public._prisma_migrations lacks the unfinished row that stops a monolith deploy';
  END IF;
  RAISE NOTICE 'public: no tables left; the monolith chain is blocked';
END $$;

DO $$
DECLARE
  crossing text;
  total int;
BEGIN
  SELECT count(*),
         string_agg(format('%s.%s -> %s', from_t.relnamespace::regnamespace,
                           co.conname, to_t.relnamespace::regnamespace), ', ')
    INTO total, crossing
  FROM pg_constraint co
  JOIN pg_class from_t ON from_t.oid = co.conrelid
  JOIN pg_class to_t ON to_t.oid = co.confrelid
  WHERE co.contype = 'f'
    AND from_t.relnamespace <> to_t.relnamespace
    AND (from_t.relnamespace::regnamespace::text IN ('identity', 'workspace', 'billing', 'conference')
      OR to_t.relnamespace::regnamespace::text IN ('identity', 'workspace', 'billing', 'conference'));
  IF total > 0 THEN
    RAISE EXCEPTION '% cross-schema foreign key(s): %', total, crossing;
  END IF;
  RAISE NOTICE 'foreign keys: 0 cross a schema';
END $$;

-- First by privilege: each schema owned by its role, and no other role (nor
-- PUBLIC) with USAGE or CREATE on it. Without USAGE no table in the schema is
-- reachable, whatever its own grants.
DO $$
DECLARE
  svc text;
  grantee text;
  owner text;
BEGIN
  FOREACH svc IN ARRAY ARRAY['identity', 'workspace', 'billing', 'conference'] LOOP
    SELECT nspowner::regrole::text INTO owner FROM pg_namespace WHERE nspname = svc;
    IF owner IS DISTINCT FROM svc || '_svc' THEN
      RAISE EXCEPTION 'schema % is owned by %, not %_svc', svc, owner, svc;
    END IF;
    SELECT string_agg(a.grantee::regrole::text, ', ') INTO grantee
    FROM pg_namespace n, aclexplode(n.nspacl) a
    WHERE n.nspname = svc AND a.grantee <> n.nspowner AND a.grantee <> 0;
    IF grantee IS NOT NULL THEN
      RAISE EXCEPTION 'schema % is also granted to %', svc, grantee;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_namespace n, aclexplode(n.nspacl) a
               WHERE n.nspname = svc AND a.grantee = 0) THEN
      RAISE EXCEPTION 'schema % is granted to PUBLIC', svc;
    END IF;
  END LOOP;
  RAISE NOTICE 'schemas: each owned by its role, granted to no one else';
END $$;

-- Then by a live read, one table per schema, in case a path the catalog check
-- does not model (a superuser role, a membership) lets a role through.
DO $$
DECLARE
  reader text;
  target record;
  denied int := 0;
BEGIN
  FOREACH reader IN ARRAY ARRAY['identity', 'workspace', 'billing', 'conference'] LOOP
    -- A role that cannot be assumed would raise insufficient_privilege too,
    -- and be counted as a refusal below.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = reader || '_svc'
                   AND NOT rolsuper AND NOT rolbypassrls) THEN
      RAISE EXCEPTION '%_svc is missing or a superuser', reader;
    END IF;
  END LOOP;

  FOREACH reader IN ARRAY ARRAY['identity', 'workspace', 'billing', 'conference'] LOOP
    FOR target IN
      SELECT DISTINCT ON (target_schema) target_schema, table_name
      FROM db_split.row_counts WHERE target_schema <> reader
      ORDER BY target_schema, table_name
    LOOP
      BEGIN
        EXECUTE format('SET LOCAL ROLE %I', reader || '_svc');
        EXECUTE format('SELECT 1 FROM %I.%I LIMIT 1', target.target_schema, target.table_name);
        RESET ROLE;
        RAISE EXCEPTION USING
          ERRCODE = 'P0001',
          MESSAGE = format('%s_svc can read %s.%s', reader, target.target_schema, target.table_name);
      EXCEPTION WHEN insufficient_privilege THEN
        -- Leaving the block rolls the SET LOCAL ROLE back with it.
        denied := denied + 1;
      END;
    END LOOP;
  END LOOP;
  IF denied <> 12 THEN
    RAISE EXCEPTION '% cross-role reads refused, expected 12', denied;
  END IF;
  RAISE NOTICE 'cross-role reads: 12 of 12 refused';
END $$;
