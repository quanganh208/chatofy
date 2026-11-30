-- Proves the split database is what the services expect. Run by
-- split-database.sh after 01-03 commit, as a superuser; read-only, so it can
-- be rerun any time. Raises (exit 3 under ON_ERROR_STOP) on the first failed
-- check, otherwise prints one NOTICE per check.
--
--   1. every table is in its schema, owned by its role, and holds exactly the
--      rows counted before the move, read AS that role;
--   2. `public` holds no table any more;
--   3. no foreign key crosses from one schema to another;
--   4. every role is refused every other service's schema (12 pairs).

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
  WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p');
  IF left_behind IS NOT NULL THEN
    RAISE EXCEPTION 'tables still in public: %', left_behind;
  END IF;
  RAISE NOTICE 'public: no tables left';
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

-- One table per schema is enough: without USAGE on the schema, no name in it
-- resolves for the role, whatever the table.
DO $$
DECLARE
  reader text;
  target record;
  denied int := 0;
BEGIN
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
