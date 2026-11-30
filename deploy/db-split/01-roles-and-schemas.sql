-- Admin bootstrap for the per-service schemas: one login role and one schema
-- per service, each schema owned by its role. Idempotent; run as a superuser
-- (or the database owner with CREATEROLE):
--
--   psql "$ADMIN_URL" -v ON_ERROR_STOP=1 \
--     -v identity_password=... -v workspace_password=... \
--     -v billing_password=... -v conference_password=... \
--     -f deploy/db-split/01-roles-and-schemas.sql
--
-- The passwords arrive as psql variables, so they never live in this file. A
-- role that already exists keeps its password; rotate with ALTER ROLE.
--
-- What the services can do afterwards:
--   - each role owns its schema, so its `migrate deploy` creates the tables
--     there; the baselines carry no CREATE SCHEMA, which a role cannot run;
--   - no role gets USAGE on another service's schema;
--   - nobody may CREATE in `public`, which keeps only pg_trgm for workspace.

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
-- the role's search_path. Workspace also needs `public` for pg_trgm.
ALTER ROLE identity_svc SET search_path = identity;
ALTER ROLE workspace_svc SET search_path = workspace, public;
ALTER ROLE billing_svc SET search_path = billing;
ALTER ROLE conference_svc SET search_path = conference;
