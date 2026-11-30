-- First-boot bootstrap of the cluster's Postgres. The postgres image runs this
-- once, through psql, when it initialises an empty data directory; it is
-- mounted into /docker-entrypoint-initdb.d by the chart.
--
-- It creates the application database and the one extension the schema needs.
-- Per-service roles and schemas are created separately by
-- deploy/db-split/01-roles-and-schemas.sql and 03-grants.sql.

\set ON_ERROR_STOP on

-- CREATE DATABASE has no IF NOT EXISTS; \gexec runs it only when missing.
SELECT 'CREATE DATABASE chatofy'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'chatofy')
\gexec

\connect chatofy

-- History search's trigram GIN index needs gin_trgm_ops (see the baseline
-- migration). Created in public, where the migrations resolve it.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- No role creates objects in public by default. Each service owns its own
-- schema; public holds only the extension.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
