#!/bin/sh
# Entrypoint of the chatofy-migrate image: runs the Prisma CLI against ONE
# service's own schema and migration chain, as that service's own role.
#
#   docker run --rm -e SERVICE=identity \
#     -e IDENTITY_DATABASE_URL='postgresql://identity_svc:...@host:5432/chatofy?schema=identity' \
#     ghcr.io/<owner>/chatofy-migrate:<sha>                 # migrate deploy
#   docker run ... chatofy-migrate:<sha> migrate status
#   docker run ... chatofy-migrate:<sha> migrate resolve --applied 0_init_identity
#
# SERVICE picks prisma/<svc>/prisma.config.ts, which reads <SVC>_DATABASE_URL
# and refuses a URL without exactly one ?schema=<svc>. There is no
# DATABASE_URL fallback and no monolith mode: this image never migrates the
# `public` schema.
#
# Only three commands are accepted, in exactly these shapes:
#   migrate deploy
#   migrate status
#   migrate resolve --applied <migration> | --rolled-back <migration>
# Anything else is refused before Prisma starts. That covers the destructive
# commands (migrate reset, db push, db execute, migrate dev) and studio. It
# also covers any argument that could point the CLI at another config,
# schema or database (--config, --schema, --url, or a bare `--`), which would
# step around the guard the service config enforces.
set -eu

refuse() {
  echo "migrate image: $*" >&2
  echo "accepted: 'migrate deploy', 'migrate status', 'migrate resolve --applied|--rolled-back <migration>'" >&2
  exit 2
}

case "${SERVICE:-}" in
  identity | workspace | billing | conference) ;;
  *) refuse "SERVICE must name a schema-owning service (identity, workspace, billing, conference); got '${SERVICE:-}'" ;;
esac

if [ "$#" -eq 0 ]; then
  set -- migrate deploy
fi

for arg in "$@"; do
  case $arg in
    --) refuse "refusing the argument terminator '--'" ;;
    --config | --config=* | --schema | --schema=* | --url | --url=*)
      refuse "refusing '$arg': the config, schema and database come from SERVICE" ;;
  esac
done

# Compared argument by argument, so one argument holding spaces cannot pass
# for several.
if [ "$#" -eq 2 ] && [ "$1" = migrate ] && { [ "$2" = deploy ] || [ "$2" = status ]; }; then
  :
elif [ "$#" -eq 4 ] && [ "$1" = migrate ] && [ "$2" = resolve ] &&
  { [ "$3" = --applied ] || [ "$3" = --rolled-back ]; }; then
  # A migration directory name: letters, digits and underscores only.
  case $4 in
    "" | *[!A-Za-z0-9_]*) refuse "not a migration name: '$4'" ;;
  esac
else
  refuse "refusing command: $*"
fi

exec node /app/node_modules/prisma/build/index.js "$@" --config "/app/prisma/$SERVICE/prisma.config.ts"
