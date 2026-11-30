#!/bin/sh
# Entrypoint of the chatofy-migrate image: runs the Prisma CLI against ONE
# service's own schema and migration chain, as that service's own role.
#
#   docker run --rm -e SERVICE=identity \
#     -e IDENTITY_DATABASE_URL='postgresql://identity_svc:...@host:5432/chatofy?schema=identity' \
#     ghcr.io/<owner>/chatofy-migrate:<sha>                 # migrate deploy
#   docker run ... chatofy-migrate:<sha> migrate status      # any prisma command
#
# SERVICE picks prisma/<svc>/prisma.config.ts, which reads <SVC>_DATABASE_URL
# and refuses a URL without ?schema=<svc>. There is no DATABASE_URL fallback
# and no monolith mode: this image never migrates the `public` schema.
set -eu

case "${SERVICE:-}" in
  identity | workspace | billing | conference) ;;
  *)
    echo "SERVICE must name a schema-owning service (identity, workspace, billing, conference); got '${SERVICE:-}'" >&2
    exit 2
    ;;
esac

if [ "$#" -eq 0 ]; then
  set -- migrate deploy
fi

exec node /app/node_modules/prisma/build/index.js "$@" --config "/app/prisma/$SERVICE/prisma.config.ts"
