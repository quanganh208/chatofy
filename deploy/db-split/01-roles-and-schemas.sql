-- Admin bootstrap for the per-service schemas: one login role and one schema
-- per service, each schema owned by its role. Idempotent; run as a superuser
-- (or the database owner with CREATEROLE):
--
--   IDENTITY_SVC_PASSWORD=... WORKSPACE_SVC_PASSWORD=... \
--   BILLING_SVC_PASSWORD=... CONFERENCE_SVC_PASSWORD=... \
--   psql "$ADMIN_URL" -f deploy/db-split/01-roles-and-schemas.sql
--
-- The passwords come from the environment (\getenv, psql 15+), so they never
-- live in this file or show in `ps` the way `-v name=value` would. A role that
-- already exists keeps its password; rotate with ALTER ROLE.
--
-- What the services can do afterwards:
--   - each role owns its schema, so its `migrate deploy` creates the tables
--     there; the baselines carry no CREATE SCHEMA, which a role cannot run;
--   - no role gets USAGE on another service's schema;
--   - nobody may CREATE in `public`, which keeps only pg_trgm for workspace.

-- Stop at the first error even when the caller forgets -v ON_ERROR_STOP=1:
-- a half-run bootstrap would leave roles without their schemas.
\set ON_ERROR_STOP on

\getenv identity_password IDENTITY_SVC_PASSWORD
\getenv workspace_password WORKSPACE_SVC_PASSWORD
\getenv billing_password BILLING_SVC_PASSWORD
\getenv conference_password CONFERENCE_SVC_PASSWORD
\if :{?identity_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'IDENTITY_SVC_PASSWORD is not set'; END $$;
\endif
\if :{?workspace_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'WORKSPACE_SVC_PASSWORD is not set'; END $$;
\endif
\if :{?billing_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'BILLING_SVC_PASSWORD is not set'; END $$;
\endif
\if :{?conference_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'CONFERENCE_SVC_PASSWORD is not set'; END $$;
\endif

CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', r.name, r.pw)
FROM (VALUES ('identity_svc', :'identity_password'),
             ('workspace_svc', :'workspace_password'),
             ('billing_svc', :'billing_password'),
             ('conference_svc', :'conference_password')) AS r(name, pw)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r.name)
\gexec

CREATE SCHEMA IF NOT EXISTS identity AUTHORIZATION identity_svc;
CREATE SCHEMA IF NOT EXISTS workspace AUTHORIZATION workspace_svc;
CREATE SCHEMA IF NOT EXISTS billing AUTHORIZATION billing_svc;
CREATE SCHEMA IF NOT EXISTS conference AUTHORIZATION conference_svc;

-- Raw SQL in the services uses unqualified table names, which resolve through
-- the role's search_path. Workspace also needs `public` for pg_trgm. Scoped to
-- this database, since a plain ALTER ROLE ... SET is cluster-wide.
ALTER ROLE identity_svc IN DATABASE :"DBNAME" SET search_path = identity;
ALTER ROLE workspace_svc IN DATABASE :"DBNAME" SET search_path = workspace, public;
ALTER ROLE billing_svc IN DATABASE :"DBNAME" SET search_path = billing;
ALTER ROLE conference_svc IN DATABASE :"DBNAME" SET search_path = conference;
