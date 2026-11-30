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
-- kept beside the row counts for the record, out of every service's reach, and
-- out of `public` so the monolith chain can no longer deploy over the split
-- database by mistake: it would find no history and try to create every table.
ALTER TABLE public._prisma_migrations SET SCHEMA db_split;
