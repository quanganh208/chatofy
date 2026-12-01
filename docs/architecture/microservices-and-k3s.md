# Microservices on k3s

Part of the [system architecture](../system-architecture.md). The runtime shape (sites,
channels, failure modes, why REST) is in the index; this page covers how the code is
cut and where each rule is enforced. Operating the cluster is in
[deployment-guide.md](../deployment-guide.md#production-on-k3s).

## Layout

The services stay inside `apps/api`; they are folders, not packages.

- `apps/api/src/services/<svc>/` holds one service: identity, workspace, billing,
  conference or realtime-translate. Each has a root module (`<svc>-app.module.ts`) and
  a `main.ts`, the entry its image runs.
- `apps/api/src/libs/<lib>/` holds code more than one service needs: the auth guard,
  the identity and credit-ledger HTTP clients, the event streams, internal HTTP, mail,
  storage, Redis, and the shared config and bootstrap under `libs/common`.
- `apps/api/prisma/<svc>/` holds each schema owner's Prisma schema, chain and config.
  realtime-translate owns no table.
- `apps/api/src/app.module.ts` composes every service in one process, with the
  cross-service ports bound to in-process adapters. Each service still uses its own
  Prisma client on its own `<SVC>_DATABASE_URL` and schema, exactly as when split.
  Dev and the e2e suites run it; production does not.

**Why folders and not packages.** One lockfile, one Dockerfile and one test run keep
the thesis-sized team fast. The boundary is enforced by two checks instead of a package
graph, and a check that fails is cheaper than a package split that has to be undone.

## The import rule

A service imports its own folder and `libs`, never another service; `libs` imports no
service. Two checks own the rule:

- ESLint `no-restricted-imports`, generated per service in `apps/api/eslint.config.mjs`.
  Its `BOUNDARY_ALLOWLIST` is empty and is meant to stay so.
- `apps/api/src/services/service-image-import-closure.spec.ts` walks each service's
  runtime imports and fails on one that leaves `services/<svc>` and `libs`, or loads the
  default generated Prisma client, which no schema produces any more.

The built image is checked too: `apps/api/scripts/check-image-contents.sh`, described
under [Per-service images](./modules-extension-ci.md#cicd).

## Internal contracts

A service reaches another only through a port with two adapters: in-process for the
composed `AppModule`, HTTP for the split.

- Zod contracts: `packages/types/src/internal/` (identity users and JWKS, identity auth
  state, the billing ledger, service events). The public contracts in `packages/types`
  did not change for the split.
- Who may call which route: `apps/api/src/libs/internal-http/internal-route-allowlist.ts`.
  Each caller holds only its own `INTERNAL_TOKEN_<CALLER>`.
- `/internal` is never public. The routing chart has no route for it, and the services'
  path middleware (`internal-path.middleware.ts`) canonicalises the path first, so a
  mixed-case or encoded spelling cannot slip past. A refusal answers 404, by design, so
  a probe learns nothing.
- The identity client's timeout is `IDENTITY_TIMEOUT_MS` (1.5 s) per attempt, in
  `libs/identity-client/http-identity-client.ts`. Every identity call is a read, so a
  call that gets no answer (a timeout, a reset or a refused connection) is tried once
  more. A desktop pod resolves identity through CoreDNS on the cloud node, over UDP
  across Tailscale. When a packet is lost there, musl resends it only after 2.5 s, and
  the second attempt is what absorbs that. A call that fails both attempts is an outage,
  not a refusal: 503 on HTTP, 1013 on a socket (see
  [Authentication](./authentication.md#websocket-auth-refused-at-the-upgrade)). An
  answer, a 5xx included, is never retried.

## Events

Two events travel on Redis streams, defined in
`packages/types/src/internal/service-events.ts`:

| Event                  | Producer                                  | Consumer                                                 | Why async                                                                                              |
| ---------------------- | ----------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `llm-call.recorded`    | workspace, conference, realtime-translate | billing writes `LlmCallRecord`                           | Usage rows must not slow a turn. The producer sets the row id, so a redelivered entry inserts nothing. |
| `user.sessions.revoke` | identity                                  | realtime-translate and conference, each as its own group | Identity holds no sockets. The stamp closes only sockets opened before it, so a late delivery is safe. |

Publisher and consumer: `apps/api/src/libs/event-streams/`. Each service's root module
names what it publishes and consumes. The composed `AppModule` publishes nothing: it
writes usage rows and closes sockets in-process.

## Database roles

One Postgres, one schema and one login role per schema owner: `identity_svc`,
`workspace_svc`, `billing_svc` and `conference_svc`. A role owns its own tables, reads
nothing else, and no foreign key crosses schemas.

- Roles, schemas and `search_path`: `deploy/db-split/01-roles-and-schemas.sql`.
- The one-time move from the retired single-schema chain's `public` tables:
  `deploy/db-split/split-database.sh`. Production made it at the cutover; it remains for
  a dev database still in `public`. Its reverse, `deploy/db-split/reverse-split.sql`,
  served the full rollback to compose, which closed on 2026-12-01.
- A split service connects with `<SVC>_DATABASE_URL` and no other URL; see
  [environment-variables.md](../environment-variables.md#split-services).
- Only cloud pods may reach Postgres. realtime-translate, on the desktop, has no database
  role and gets everything through identity and billing.

## The 2/12 fallback

The cloud node is OCI `VM.Standard.A1.Flex` at 4 OCPU / 24 GB on pay-as-you-go. If
`deploy/oci/check-a1-cost.sh` ever finds an A1 charge, `deploy/oci/resize-a1-to-2-12.sh`
shrinks it to 2 OCPU / 12 GB, inside the always-free allowance. The charts are sized so
that needs no redesign: every cloud pod has a memory limit, and the running set sums to
about 4 GiB. The resize reboots the node, so it is a short total outage.
