# syntax=docker/dockerfile:1.7
#
# Production image for the NestJS API.
#
# Node 26, the Active LTS: the root package.json declares `engines.node >=26` and
# `.npmrc` sets `engine-strict=true`, so an older base makes `pnpm install`
# refuse outright.
#
# The `builder` stage below also backs the `migrate` service in
# docker-compose.prod.yml. That is not an optimisation — `prisma` is a
# devDependency, so it does not survive into the runtime tree and
# `migrate deploy` can only run from a stage that still has the dev deps.
#
# `--build-arg SERVICE=<svc>` builds one split service instead (identity,
# workspace, billing, conference, realtime-translate): its own code, libs and
# node modules, run from dist/services/<svc>/main.js. Without the arg this is
# the monolith image, unchanged. .github/workflows/images.yml builds the
# services for amd64 and arm64.
#
# `--target migrate` builds the chatofy-migrate image instead: the Prisma CLI
# and the per-service schemas and chains, no application code.
ARG SERVICE=monolith

# ── Stage 1: builder ──────────────────────────────────────────────────────────
# Source is copied BEFORE install, not after, and that ordering is forced rather
# than chosen. Three workspace projects run `prepare` on install — root (husky),
# packages/types (tsup) and packages/ui (tsup) — and the two tsup ones build from
# source. A manifests-only layer, the usual trick for caching installs against
# the lockfile, therefore fails outright: tsup finds no input files and the whole
# install exits non-zero.
#
# `--ignore-scripts` would be the wrong escape hatch here: pnpm-workspace.yaml's
# allowBuilds list deliberately permits argon2, @prisma/engines, prisma and
# esbuild to build, and those are exactly the native pieces this musl image needs.
#
# The pnpm store cache mount is what keeps this fast — package downloads survive
# across builds even though this layer re-runs on any source change.
FROM node:26-alpine AS builder
WORKDIR /app

# Node 25 stopped shipping Corepack with the runtime, so it is installed from npm
# first. Pinned, because this layer is what turns `packageManager` into the pnpm
# that installs everything after it.
RUN npm install -g corepack@0.36.0 && corepack enable

COPY . .

# No `--config.*` flags on this install, and that is deliberate. Three were
# added here to spare the install pnpm's release-age gate, and they broke the
# deploy in two different places.
#
# `fetchTimeout` deadlocks the install outright. pnpm reaches
# `resolved 1805, reused 0, downloaded 0`, never opens a socket, and parks in its
# event loop burning no CPU — three deploys hung there, one for 22 minutes, until
# the job timeout killed them. The value is irrelevant: 300000, 120000 and 60000
# (pnpm's own default) all hang, while passing nothing installs in ~34s.
#
# The other two fail the NEXT layer instead, and only in company with the
# `--store-dir` above. pnpm records an install's settings in
# node_modules/.modules.yaml alongside the store path, and that store is a cache
# mount, gone the moment this RUN ends. The freshness check pnpm runs before
# `prisma:generate` then calls node_modules stale and aborts with
# ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY. Measured: the flags with a
# default store are fine, and the store alone is fine — it is the pair that
# breaks. Same check the migrate service steps around in
# docker-compose.prod.yml, for the same reason.
#
# The gate this was meant to skip costs about a minute (92s with it, 34s
# without), not the nine the flags were added to avoid. The plain line is what
# shipped successfully for weeks; keep it plain.
RUN --mount=type=cache,id=chatofy-pnpm-store,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store

# Through turbo so the workspace packages are built first: the API resolves
# @chatofy/* from their `dist`, which is not committed. `--filter=api...` is api
# plus its dependencies (CI's `api^...` is dependencies only, deliberately
# excluding api itself — a different job, a different filter).
RUN pnpm --filter api prisma:generate && \
    pnpm turbo run build --filter=api...

# A self-contained tree with the workspace @chatofy/* packages copied in rather
# than symlinked, so the runner stage needs no part of the monorepo layout.
#
# Two things deploy leaves behind, and each kills the container on startup while
# the build itself stays green:
#
#   1. `dist`. Deploy follows npm-pack semantics and `dist` is gitignored, so the
#      one directory the runtime actually executes is the one it omits.
#   2. The GENERATED Prisma client. `prisma generate` writes into the virtual
#      store at .pnpm/@prisma+client@<hash>/node_modules/.prisma, and deploy
#      re-links every package from the global store — which has no generated
#      output. Without it @prisma/client throws MODULE_NOT_FOUND at first import.
#      The <hash> directory name is identical in both trees, so the path is
#      derived rather than hardcoded.
RUN pnpm --filter api deploy --prod --legacy /prod/api && \
    cp -r apps/api/dist /prod/api/dist && \
    PRISMA_GEN="$(find node_modules/.pnpm -maxdepth 4 -type d -name .prisma | head -1)" && \
    test -n "$PRISMA_GEN" && \
    cp -r "$PRISMA_GEN" "/prod/api/$(dirname "$PRISMA_GEN")/"

# ── Stage 2: one service's tree ──────────────────────────────────────────────
# Built only when SERVICE names a split service; the monolith never reaches it.
# A service image carries its own compiled directory, the shared libs, the
# deployed node modules and package.json (libs/common/app-info.ts reads it from
# /app). It carries no other service's code, no monolith root module, no legacy
# src/prisma and no monolith `.prisma` client:
# src/services/service-image-import-closure.spec.ts proves nothing a service
# loads lives outside `services/<svc>` and `libs`, and
# scripts/check-image-contents.sh boots the built image's entrypoint.
#
# A schema-owning service's Prisma client is compiled into
# dist/services/<svc>/generated/prisma, so copying the service's directory
# brings its own client and no other. realtime-translate owns no schema.
#
# The owner credits CLI (services/billing/cli) binds the monolith's database
# mode and PrismaService, so it is removed here and runs from the monolith
# image; the closure spec lists the same directory as monolith-only.
FROM builder AS service-tree
ARG SERVICE
RUN set -eu; \
    test -f "apps/api/dist/services/$SERVICE/main.js" || \
      { echo "SERVICE=$SERVICE: no apps/api/dist/services/$SERVICE/main.js" >&2; exit 1; }; \
    mkdir -p /svc/dist/services; \
    cp -a /prod/api/package.json /prod/api/node_modules /svc/; \
    cp -a apps/api/dist/libs /svc/dist/libs; \
    cp -a "apps/api/dist/services/$SERVICE" "/svc/dist/services/$SERVICE"; \
    rm -rf /svc/dist/services/billing/cli; \
    find /svc/node_modules/.pnpm -maxdepth 4 -type d -name .prisma -prune -exec rm -rf {} +

# ── Stage 3: runtime base, shared by every image ──────────────────────────────
FROM node:26-alpine AS runner-base
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs nestjs

# ── Stage 4a: the monolith, as deploy.yml and docker-compose.prod.yml run it ──
FROM runner-base AS runner-monolith

COPY --from=builder --chown=nestjs:nodejs /prod/api ./

# Schema and migration history, for an operator running prisma against this
# image. The RUNTIME never reads them: Prisma 7 here goes through a driver
# adapter (PrismaPg over node-postgres) and the datasource declares no url, so no
# query-engine binary is involved at all.
COPY --from=builder --chown=nestjs:nodejs /app/apps/api/prisma ./prisma

USER nestjs

EXPOSE 3000

# Node's own fetch, so the check needs no extra package in the image — and a
# HEALTHCHECK whose own command is missing marks the container unhealthy forever.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "dist/main"]

# ── Stage 4b: one split service ───────────────────────────────────────────────
FROM runner-base AS runner-service
ARG SERVICE

COPY --from=service-tree --chown=nestjs:nodejs /svc ./

# The entrypoint this image runs; check-image-contents.sh reads it too. `exec`
# replaces the shell, so node is PID 1 and receives SIGTERM directly.
ENV SERVICE_MAIN=dist/services/${SERVICE}/main.js

USER nestjs

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["sh", "-c", "exec node \"$SERVICE_MAIN\""]

# ── Migrate image: `--target migrate` ─────────────────────────────────────────
# The Prisma CLI and every chain under apps/api/prisma, and no application
# code, for running one split service's migrations as that service's own role
# (scripts/migrate-image-entrypoint.sh takes SERVICE and <SVC>_DATABASE_URL).
# Only `--target migrate` reaches these two stages: the default build ends at
# the last stage below and depends on neither.
#
# The packages are copied out of the builder's frozen-lockfile install, not
# installed again, so the CLI here is the one the lockfile pins. `prisma` is a
# devDependency, which is why the service images cannot run it; the configs
# also import dotenv and @prisma/adapter-pg.
FROM builder AS migrate-tree
RUN set -eu; \
    cd apps/api; \
    node scripts/collect-migrate-image-packages.mjs /migrate prisma dotenv @prisma/adapter-pg; \
    cp -a prisma /migrate/prisma; \
    cp scripts/migrate-image-entrypoint.sh /migrate/migrate-image-entrypoint.sh; \
    chmod 0755 /migrate/migrate-image-entrypoint.sh

FROM runner-base AS migrate
# No update check or telemetry call from a migration job, which may have no
# egress beyond the database.
ENV CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1

# Owned by root and read-only to the runtime user: nothing here writes into
# its own tree.
COPY --from=migrate-tree /migrate ./

USER nestjs

ENTRYPOINT ["/app/migrate-image-entrypoint.sh"]
CMD ["migrate", "deploy"]

# One name per split service, so the final stage can pick one by SERVICE.
FROM runner-service AS runner-identity
FROM runner-service AS runner-workspace
FROM runner-service AS runner-billing
FROM runner-service AS runner-conference
FROM runner-service AS runner-realtime-translate

# ── Final: the image SERVICE names ────────────────────────────────────────────
# A plain `docker build` (deploy.yml, docker-compose.prod.yml, CI's API image)
# passes no SERVICE and gets the monolith, layer for layer as before. BuildKit
# builds only the stages the chosen one depends on.
FROM runner-${SERVICE}
