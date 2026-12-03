# Production cutover runbook: compose to k3s

> **History, not a procedure.** History of the 2026-12-01 cutover (15:54 to 16:06 ICT):
> the rollback window closed the same day. `docker-compose.prod.yml` and `deploy.yml`
> were removed from the repository, along with the single-schema migration chain: there
> is no compose stack to return to. Rollback tooling was removed afterwards;
> `git show 31043529:<path>` recovers any script named here.
> `generate-prod-secrets.sh` is still how the owner builds the cluster Secrets. The
> compose Postgres and Redis volumes are kept 30 more days as cold history, not as a
> rollback path. Operating production now: [deployment-guide.md](../../../docs/deployment-guide.md#production-on-k3s).

This runbook moves prod from the compose stack on the desktop to the k3s cluster in one
announced window. Compose stays stopped but intact as the rollback. Times are ICT
(Asia/Saigon). The commands run from the repo root of a checkout at the cutover SHA,
on the desktop, under the admin kubeconfig (`~/.kube/chatofy-k3s.yaml`).

The tools live in this directory:

| Tool                           | Step                                                         |
| ------------------------------ | ------------------------------------------------------------ |
| `stage-prod-tunnel-ingress.py` | T-1: add the prod hosts to the cluster tunnel, DNS untouched |
| `generate-prod-secrets.sh`     | T-1 build (owner), step 5 `--apply`                          |
| `resolve-baselines.sh`         | step 5, after the split                                      |
| `copy-redis-rdb.sh`            | step 6                                                       |
| `flip-dns.py --to new\|old`    | step 7, and both rollbacks                                   |

Set these once per shell. `SHA` is the cutover SHA, pinned at the rehearsal. The
`COMPOSE` array reads the prod env file, so only the owner's shell uses it.

```bash
export KUBECONFIG=~/.kube/chatofy-k3s.yaml NAMESPACE=chatofy
export SHA=<40-hex cutover sha>
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file ~/.config/chatofy/prod.env)
APP=(identity workspace billing conference realtime-translate web)
SPEECH=(local-stt local-tts)
```

## Preflight checklist

Every box must be ticked before the window opens. "Owner" items need sudo or a
credential only the owner holds.

- [ ] **Cluster Redis pinned to compose's version.** Compose runs Redis 8.10.1
      (`docker inspect chatofy_prod_redis`), and the infra chart pins `images.redis.tag` to
      `8.10.1-alpine3.23`, which staging already runs. Check it with
      `kubectl -n chatofy get sts redis -o jsonpath='{.spec.template.spec.containers[0].image}'`.
      The tooling rehearsal proved that 8.8.4 refuses an 8.10.1 RDB with
      `Can't handle RDB format version 15`, and `copy-redis-rdb.sh` refuses a cluster Redis older
      than compose's.
- [ ] **Prod overlays merged.** These are `deploy/helm/values/prod/<svc>.yaml`, the routing
      chart's prod hosts and the infra prod values (`mailSink.enabled: false`, the Redis pin and
      a 6-hourly backup). `roll-out-release.sh` takes the overlay with `DEPLOY_TARGET=prod`
      and smokes through a port-forward with `SMOKE=in-cluster` (step 7).
- [ ] **Migrate image for the cutover sha.** `ghcr.io/quanganh208/chatofy-migrate:$SHA`
      exists (images.yml built it), since step 5 resolves the baselines with it. Render the
      Jobs once: `deploy/k8s/cutover/resolve-baselines.sh --render "$SHA"`.
- [ ] **Desktop allocatable is 14500m.** The prod overlays request 10000m (local-stt),
      4250m (local-tts) and 250m (realtime-translate): all of it. At 11500m local-tts stays
      Pending and its rollout times out after 10 minutes.
      `kubectl get node -l site=onprem -o jsonpath='{.items[0].status.allocatable.cpu}'`
      must print `14500m`; if not, re-run `deploy/k3s/install-agent.sh` on the desktop (sudo).
- [ ] **earlyoom avoid list (owner, desktop).** The VM process is `com.docker.sail`, not
      `qemu-system-x86`. Fix `--avoid` in `/etc/default/earlyoom`, then run
      `sudo systemctl restart earlyoom`. Check it with `systemctl status earlyoom | grep -o -- '--avoid [^ ]*'`.
      Check that the k3s STT process is not the top victim:
      `cat /proc/$(pgrep -f 'uvicorn' | head -1)/oom_score` must be lower than Chrome's. If it
      is not, the owner accepts that in writing or the speech QoS change lands first.
- [ ] **age key has an offline copy (owner).** Run `age-keygen -y ~/.config/chatofy/backup-age.key`.
      It must print the recipient in the infra values, and the same key must be on offline
      media.
- [ ] **unattended-upgrades restricted (owner, cloud node).** Allow security origins only and
      set `Unattended-Upgrade::Automatic-Reboot "false"`. needrestart must not restart
      `tailscaled`, `k3s` or `containerd` (an `override_rc` entry for each). Turn off Tailscale
      auto-update. Move the apt upgrade timer to about 03:00 ICT. Apply the same needrestart
      rule on the desktop.
- [ ] **6-hourly backup.** `kubectl -n chatofy get cronjob pg-backup -o jsonpath='{.spec.schedule}'`
      must print `0 */6 * * *`, with keep 56. Move staging's dumps out of the top level of
      `chatofy-db-backups`, so the newest dump there can never be a scrubbed staging one.
- [ ] **Client IP from two source IPs.** Send one request from the company network and one
      from a phone on LTE, through the staging host. Identity must log two different client
      addresses (`kubectl -n chatofy logs deploy/identity | grep -i 'client'`). If both read
      the same address, `TRUST_PROXY_HOPS=2` is wrong and every user shares one throttle bucket.
- [ ] **Secrets built (owner).** First run `DRY_RUN=1 deploy/k8s/cutover/generate-prod-secrets.sh`.
      Every REQUIRED key must read `set`, and the run must not fail on `SMTP_HOST`. A key
      reported `unreadable` holds `$` outside single quotes or an escape inside double quotes,
      which compose rewrites; set it by hand in its file. Read the `not carried` line: every
      name on it must be compose-only (its database and Redis URLs, build arguments). Then run
      it without `DRY_RUN`. The files land in
      `~/.config/chatofy/k8s-prod/` (0700). Nothing is
      applied yet.
- [ ] **Tunnel staged (T-1).** Run `deploy/k8s/cutover/stage-prod-tunnel-ingress.py --dry-run`, then
      run it without `--dry-run`. Expected output:
      `config besides ingress (sent back unchanged): warp-routing`,
      `ingress: added chatofy.quanganh208.dev, chatofy-api.quanganh208.dev`, both
      `dns ...: unchanged`, and `state: DNS before cutover recorded in ~/.config/chatofy/cutover/dns-before-cutover.json`.
      Then `dig +short chatofy.quanganh208.dev` must still answer, and prod must still serve
      from compose.
- [ ] **Images published.** Every image step 5 and step 7 pull must exist for `$SHA`.
      images.yml builds all of them on every push to main, so `$SHA` must be a main commit
      whose Images run passed. The speech sidecars are amd64 only; the rest are amd64 and arm64.

  ```bash
  for img in identity workspace billing conference realtime-translate migrate local-stt local-tts; do
    docker manifest inspect "ghcr.io/quanganh208/chatofy-$img:$SHA" >/dev/null && echo "$img ok" || echo "$img MISSING"
  done
  docker manifest inspect "ghcr.io/quanganh208/chatofy-web:prod-$SHA" >/dev/null && echo "web ok" || echo "web MISSING"
  ```

- [ ] **`deploy.yml` guard merged.** The deploy job requires `vars.DEPLOY_TARGET != 'prod'`.
      `gh variable get DEPLOY_TARGET` must fail with `variable DEPLOY_TARGET was not found`
      (unset, as on 2026-12-01). The abort and both rollbacks then put it back to unset with
      `gh variable delete DEPLOY_TARGET`. If it holds a value, write it down and use
      `gh variable set DEPLOY_TARGET --body <that value>` in those three places instead.
- [ ] **No CD path to the cluster yet.** `gh secret list | grep -c K8S_DEPLOYER_KUBECONFIG`
      must print `0`. Step 2 relies on it: with `DEPLOY_TARGET=prod` and that secret present,
      the next green main would deploy to the cluster in the middle of the window.
- [ ] **Rehearsal done (T-1, on staging).** Run steps 3 to 7 against staging.
      Write down the minutes per step next to the estimates below. Total downtime must stay
      under 50 minutes.
- [ ] **Freeze from the rehearsal.** No merge touches `apps/api/prisma` after the
      rehearsal. `split-database.sh` requires the DB at the head of the chain this checkout
      ships.
- [ ] **24 quiet hours on staging.** No pod restarts since the last infrastructure change
      (`kubectl -n chatofy get pods`, RESTARTS column).

## The window

Announce 60 minutes. The step times are budgets. The staging rehearsal of 2026-12-01 ran
the same commands (staging Secrets, a scrubbed copy of prod, images already on the nodes)
in these times:

| Step                                                | Budget | Rehearsal                                |
| --------------------------------------------------- | ------ | ---------------------------------------- |
| 4 final dump and manifest (577 KB)                  | 3 min  | under 1 s; age and the R2 upload not run |
| 5 PVC reset, infra upgrade, fresh initdb            | 5 min  | 15 s                                     |
| 5 restore, split, resolve baselines, verify         | (in 5) | 42 s (resolve 37 s)                      |
| 6 Redis RDB copy, 659 keys                          | 3 min  | 48 s                                     |
| 7 four schema owners, in-cluster smoke              | 12 min | 26-28 s each                             |
| 7 realtime-translate, web                           | (in 7) | 6 s, 5 s                                 |
| 7 speech to Ready, prod overlay                     | (in 7) | 55 s                                     |
| 7 external smoke                                    | (in 7) | 3 s                                      |
| fast rollback: writers to 0, export, replay, verify | 15 min | 7 s, 6 s, 1 s, 1 s                       |

The rollouts reused the tag staging already ran, so the nodes had the images and the
migrate hooks had nothing to do. At the cutover each pod pulls a new image first; that is
what the budget is for.

### Step 1, T-0: announce and freeze

Post the maintenance notice. Pause merges to main.

### Step 2, T+0 (1 min): switch CD off both paths

```bash
gh variable set DEPLOY_TARGET --body prod
gh variable get DEPLOY_TARGET        # prod
```

From here a merge cannot reach compose. `deploy.yml` skips while the target is `prod`, and
`deploy-k8s.yml` exits early while `K8S_DEPLOYER_KUBECONFIG` is unset. Without this, a
merge between steps 3 and 7 would restart compose and run `migrate deploy` on the
rollback database.

### Step 3, T+1 (1 min): stop writes and free memory

```bash
"${COMPOSE[@]}" stop api web local-stt local-tts
"${COMPOSE[@]}" ps --format '{{.Service}} {{.State}}'   # postgres, redis running; the rest exited
curl -s -o /dev/null -w '%{http_code}\n' https://chatofy.quanganh208.dev/login   # 502
```

Postgres and Redis stay up. k3s speech starts only after this.

### Step 4, T+2 (3 min): final backup and the cutover timestamp

```bash
TS=$(date -u +%Y%m%dT%H%M%SZ); echo "$TS"          # write it down: the cutover timestamp
DUMP=~/chatofy-backups/prod-cutover-$TS.dump
"${COMPOSE[@]}" exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$DUMP"
test -s "$DUMP" && ls -lh "$DUMP"
RECIPIENT=$(age-keygen -y ~/.config/chatofy/backup-age.key)    # the public half: backup.ageRecipient in the infra values
age -r "$RECIPIENT" -o "$DUMP.age" "$DUMP"
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true   # the backup token is scoped to one bucket: without this rclone tries CreateBucket and gets 403
rclone copyto "$DUMP.age" "r2:chatofy-db-backups/cutover/prod-cutover-$TS.dump.age"   # rclone env as in deploy/k3s/restore-drill.sh
"${COMPOSE[@]}" exec -T postgres psql -U chatofy -d chatofy -At -c "
  SELECT table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]
  FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    AND table_name <> '_prisma_migrations' ORDER BY 1" > ~/chatofy-backups/cutover-manifest-$TS.txt
wc -l < ~/chatofy-backups/cutover-manifest-$TS.txt      # 27
```

Writes stopped in step 3, so the dump is the state at `$TS`. Every billing row the cluster
holds with a later timestamp is new, and that is what the fast rollback replays.

### Step 5, T+5 (5 min): reset the cluster DB and Redis, restore and split

Reset by deleting the PVCs. A drop in place would keep staging's role and superuser
passwords.

```bash
kubectl -n chatofy scale deploy "${APP[@]}" "${SPEECH[@]}" --replicas=0
kubectl -n chatofy scale sts postgres redis --replicas=0
kubectl -n chatofy wait --for=delete pod/postgres-0 pod/redis-0 --timeout=120s
kubectl -n chatofy delete pvc data-postgres-0 data-redis-0
deploy/k8s/cutover/generate-prod-secrets.sh --apply     # 9 Secrets "applied from scratch"
helm upgrade chatofy-infra deploy/helm/chatofy-infra -n chatofy \
  -f ~/.config/chatofy/k8s-infra.values.yaml -f deploy/helm/chatofy-infra/values-prod.yaml   # owner's file first, as values-prod.yaml's header says
kubectl -n chatofy scale sts postgres redis --replicas=1   # new PVCs, fresh initdb
kubectl -n chatofy rollout status sts/postgres sts/redis --timeout=300s
```

The rehearsal's `helm upgrade` already put both StatefulSets back to 1 replica; the
explicit scale keeps the step right if a Helm version leaves the `kubectl scale` from
above in place.

Infra values must not re-enable the mail sink. Run `kubectl -n chatofy get deploy mailpit`;
it must print NotFound.

Restore, then split:

```bash
kubectl -n chatofy exec -i postgres-0 -c postgres -- \
  pg_restore -U postgres -d chatofy --no-owner --no-acl --exit-on-error --single-transaction < "$DUMP"
kubectl -n chatofy port-forward pod/postgres-0 15432:5432 >/dev/null & PF=$!   # stop it at the end of the step
export PGPASSFILE=~/.config/chatofy/k8s-prod/pgpass
( set -a; . ~/.config/chatofy/k8s-prod/db-roles.env; set +a
  deploy/db-split/split-database.sh postgresql://postgres@127.0.0.1:15432/chatofy )
```

The split prints NOTICEs for each check and ends with `cross-role reads: 12 of 12 refused`.
Then mark each baseline applied, in the cluster: one Job per schema owner, built from the
chart's migrate hook Job, running `chatofy-migrate:$SHA` as `migrate resolve --applied
0_init_<svc>` with the service's own DB URL from its Secret:

```bash
deploy/k8s/cutover/resolve-baselines.sh "$SHA"
#   identity: 0_init_identity marked applied   (then workspace, billing, conference)
#   baselines resolved: identity workspace billing conference
```

It stops at the first failure with that Job's logs. Prisma refuses a baseline already
recorded (P3008), so after a partial run pass only the services still to do, for example
`resolve-baselines.sh "$SHA" billing conference`.

Compare the cluster's counts with the compose manifest from step 4:

```bash
psql postgresql://postgres@127.0.0.1:15432/chatofy -At -c "
  SELECT table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]
  FROM information_schema.tables WHERE table_schema IN ('identity','workspace','billing','conference')
    AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY 1" \
  | diff ~/chatofy-backups/cutover-manifest-$TS.txt - && echo "27 tables, counts equal"
kill $PF
```

### Step 6, T+10 (3 min): Redis by RDB snapshot

```bash
deploy/k8s/cutover/copy-redis-rdb.sh --dry-run
deploy/k8s/cutover/copy-redis-rdb.sh
```

Expected output, with real numbers:

```
load: RDB loaded, N keys
load: AOF rewritten from the loaded data
live keys compose / cluster  N / N
cluster appendonly           yes
TTL rt:xxxxxxxx...           2583412 s -> 2583409 s (3 s elapsed) ok     (x3)
redis copied: N keys, AOF on; RDB kept at ~/chatofy-backups/cutover/redis-<stamp>.rdb
```

The counts are live keys (both sides counted right after a full SCAN, which reclaims
expired keys), so they must be equal. If the script fails, the StatefulSet stays at 0 and
the RDB is kept. Fix the cause and run it again, since it moves aside whatever the PVC
holds. Step 7 does not wait for it: if the cause is not fixed by the T+35 decision, go on without
the copy and users sign in again; no data is lost.
`MIGRATE ... COPY` is not scripted.

### Step 7, T+13 (20 min at most): bring the services up, flip DNS, smoke

The rollouts must be done by T+25 and the external smoke by T+33, so the abort decision
at T+35 always comes after step 7, never in the middle of it. If the rollouts are not done
at T+25, stop and abort.

Use `deploy/k8s/roll-out-release.sh` with `DEPLOY_TARGET=prod`, which adds the prod overlay
`deploy/helm/values/prod/<svc>.yaml`. DNS still points the prod hosts at compose, so the
smoke runs in the cluster: `SMOKE=in-cluster` with `-` as the origin runs the same
`smoke-service.sh` checks through `kubectl port-forward` to the new pods (the admin
kubeconfig has `pods/portforward`; the script checks before it changes anything). The API
services go first and the speech sidecars last, after compose speech stopped in step 3:

```bash
export DEPLOY_TARGET=prod SMOKE=in-cluster
for svc in identity billing workspace conference realtime-translate; do
  deploy/k8s/roll-out-release.sh "$svc" "$SHA" - || break
done
deploy/k8s/roll-out-release.sh web "prod-$SHA" -
for svc in "${SPEECH[@]}"; do deploy/k8s/roll-out-release.sh "$svc" "$SHA" -; done   # images.yml pushes speech for every main sha
unset SMOKE
helm upgrade chatofy-routing deploy/helm/chatofy-routing -n chatofy -f deploy/helm/chatofy-routing/values-prod.yaml
kubectl -n chatofy get pods -o wide        # all Running, speech Ready after the model load (55 s in the rehearsal)
```

Each in-cluster pass prints that Traefik and the tunnel were not exercised: a direct 401
does not prove a route exists. The external smoke after the flip is what proves them.

Flip DNS, then run the external smoke against the prod hosts:

```bash
deploy/k8s/cutover/flip-dns.py --to new --dry-run
deploy/k8s/cutover/flip-dns.py --to new
#   dns chatofy.quanganh208.dev: tunnel chatofy -> tunnel chatofy-next: ok
#   dns chatofy-api.quanganh208.dev: tunnel chatofy -> tunnel chatofy-next: ok
curl -fsS --max-time 25 https://chatofy-api.quanganh208.dev/health
curl -fsS --max-time 25 -o /dev/null https://chatofy.quanganh208.dev/login && echo login ok
curl -fsSI --max-time 25 https://chatofy.quanganh208.dev/login | grep -io 'connect-src[^;]*' | grep -q chatofy-api.quanganh208.dev && echo "CSP ok"
curl -fsSI --max-time 25 https://chatofy.quanganh208.dev/login | grep -io 'img-src[^;]*'   # names the R2 public origin
for s in identity workspace billing conference realtime-translate; do deploy/k8s/smoke-service.sh "$s" https://chatofy-api.quanganh208.dev; done
deploy/k8s/smoke-service.sh web https://chatofy.quanganh208.dev
```

By hand:

- Sign in as the owner. An existing session must survive, which proves the RDB copy and the
  carried signing keys.
- Check history.
- Run one short translate session and one conference.
- Send the Polar and SePay test webhooks if the dashboards offer them. Otherwise, watch the
  first real one: `kubectl -n chatofy logs deploy/billing -f`.

### Abort decision at T+35

If the services are not up and smoked by T+35, abort. If DNS was never flipped, nothing
reached users and compose is untouched:

```bash
kubectl -n chatofy scale deploy "${SPEECH[@]}" --replicas=0     # speech first: frees the desktop
kubectl -n chatofy scale deploy "${APP[@]}" --replicas=0
gh variable delete DEPLOY_TARGET                                 # back to unset (preflight)
```

### Step 8, T+40: confirm CD and take a backup

```bash
gh variable get DEPLOY_TARGET                                    # prod (set in step 2)
kubectl -n chatofy create job --from=cronjob/pg-backup pg-backup-after-cutover
kubectl -n chatofy wait --for=condition=complete job/pg-backup-after-cutover --timeout=600s
"${COMPOSE[@]}" ps                                               # api, web, local-stt, local-tts exited; volumes kept
free -g                                                          # desktop headroom with only k3s speech
```

Close the announcement. Unfreeze main only once `deploy-k8s.yml` can target prod.

### Step 9: the rollback window (14 days)

Planned for 14 days; it closed on 2026-12-01 instead (see the note at the top).

Keep the compose volumes, the old host tunnel (`/etc/cloudflared`, untouched), the state
file `~/.config/chatofy/cutover/dns-before-cutover.json` and the cutover dump. Check the
first scheduled `pg-backup` run (the CronJob has never fired on schedule) and both
payment dashboards for deliveries that failed during the window.
