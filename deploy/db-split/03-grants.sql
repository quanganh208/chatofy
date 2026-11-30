-- Hands each moved table to its service's role, and retires the monolith's
-- migration history. Run by split-database.sh after 02, in the same
-- transaction, as a superuser.
--
-- One role per service both migrates and runs, so the role must OWN its tables:
-- the next migration in its chain alters them, which only the owner may do.
-- Ownership carries every privilege, so nothing is GRANTed, and no default
-- privileges are set: whatever the role creates later is already its own.
-- No role is given anything outside its own schema.

\set ON_ERROR_STOP on

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT table_name, target_schema FROM db_split.row_counts LOOP
    EXECUTE format('ALTER TABLE %I.%I OWNER TO %I',
      t.target_schema, t.table_name, t.target_schema || '_svc');
  END LOOP;
END $$;

-- Each service starts its own history in its own schema (`prisma migrate
-- resolve --applied 0_init_<svc>` after this script). The monolith's rows are
-- kept beside the row counts for the record, out of every service's reach.
ALTER TABLE public._prisma_migrations SET SCHEMA db_split;

-- An empty `public` would let the monolith chain deploy again, successfully:
-- finding no history, it would build all 27 tables there, empty, and a
-- monolith started on them would serve a blank database. A deploy or rollback
-- from a ref that still migrates the monolith must fail instead. Prisma refuses
-- to deploy while any migration is recorded as started and unfinished (P3009),
-- so `public` keeps a history holding just that.
CREATE TABLE public._prisma_migrations (LIKE db_split._prisma_migrations INCLUDING ALL);
INSERT INTO public._prisma_migrations (id, checksum, migration_name, logs, started_at, applied_steps_count)
VALUES (gen_random_uuid()::text, '', 'database_split_into_service_schemas',
        'This database was split into the per-service schemas; the monolith chain must not deploy here.',
        now(), 0);
