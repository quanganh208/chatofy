# k3s cluster bootstrap

The runbook for the two-node k3s cluster the split services run on: a server
on the cloud node (OCI A1, `site=cloud`) and an agent on the desktop
(`site=onprem`), joined over Tailscale. Nothing here touches compose prod: until the
cutover of 2026-12-01 the desktop served it throughout, and the scripts checked
that it still did. Prod now runs on this cluster; compose keeps its Postgres and
Redis as the rollback store, and `install-agent.sh --compose-retired` skips its
compose guard (run it without the flag after a rollback to compose).

| Script                      | Runs on           | What it does                                                                                                                                                                                                |
| --------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `install-server.sh`         | cloud node, root  | Installs or reconciles the pinned k3s server and opens the OCI image's iptables for it; checks node Ready, secrets encryption and the flannel MTU.                                                          |
| `install-agent.sh`          | desktop, root     | Installs or reconciles the pinned k3s agent with memory reservations; refuses to start unless compose prod answers, and re-checks prod on every exit; `--compose-retired` skips that once prod runs on k3s. |
| `fetch-admin-kubeconfig.sh` | desktop, operator | Copies the admin kubeconfig to `~/.kube/chatofy-k3s.yaml` (0600), pointed at the server's Tailscale IP.                                                                                                     |
| `label-nodes.sh`            | desktop, operator | Applies and verifies `site` labels and the on-prem taint; asserts the cloud node's pod CIDR is Traefik's `trustedIPs`.                                                                                      |
| `restore-drill.sh`          | desktop, operator | Checks the newest dump is under 26 h old and the bucket unpublished, restores it into a throwaway pod, checks roles and grants, prints row counts.                                                          |
| `k3s-node-common.sh`        | sourced           | The pinned k3s version and installer digest, Tailscale and MTU helpers.                                                                                                                                     |

Every install script takes `--dry-run`, which prints the k3s config it would
write and needs no root. Both install scripts are idempotent: they rewrite
`/etc/rancher/k3s/config.yaml`, reinstall only on a version change, and restart
only on a config change. No flag goes on a command line, so none lands in the
systemd unit.

## Placement

| Node    | Label         | Taint                    | Runs                                                                    |
| ------- | ------------- | ------------------------ | ----------------------------------------------------------------------- |
| cloud   | `site=cloud`  | none                     | identity, workspace, billing, conference, web, and all of chatofy-infra |
| desktop | `site=onprem` | `site=onprem:NoSchedule` | realtime-translate, local-stt, local-tts (each tolerates the taint)     |

The taint stays and realtime-translate tolerates it like the speech sidecars
do, so nothing lands on the desktop by accident. Every pod also selects its
site with a `nodeSelector`. realtime-translate never carries
`chatofy.db-client`, so no on-prem pod can reach Postgres.

## Desktop memory

The desktop has 31 GiB. Beside k3s it runs the Docker Desktop VM (9.7 GiB,
which holds compose prod) and the host itself: the desktop session, editors,
the CI runner and the host cloudflared, about 7 GiB measured with the VM up
(17 GiB used in total). The agent's kubelet is told so, so the scheduler never
promises pods memory the host is already using:

| Setting           | Value                                         | Why                                                                                                               |
| ----------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `system-reserved` | `memory=17Gi`, `cpu=1`                        | Docker Desktop VM 9.7 GiB + host about 7 GiB; CPU is not enforced, and the speech pods need it (allocatable 14.5) |
| `kube-reserved`   | `memory=1Gi`, `cpu=500m`                      | k3s agent, containerd, flannel                                                                                    |
| `eviction-hard`   | `memory.available<1Gi`, disk 10% / images 15% | last line before the kernel OOM killer picks a victim                                                             |
| `eviction-soft`   | `memory.available<2Gi` for 90 s               | evict pods first, before the VM and prod feel it                                                                  |
| `max-pods`        | `30`                                          | three on-prem workloads plus system pods; no sprawl                                                               |

Allocatable memory is 31 - 17 - 1 - 1 = 12 GiB. The on-prem pods' limits add
up to about 10.1 GiB (local-stt 5 GiB, local-tts 4 GiB, realtime-translate
1 GiB) and their requests to 5.5 GiB, so they fit with room for a rollout.
Kubelet measures `memory.available` on the whole host, the VM included, so
when memory runs short it evicts pods rather than letting the OOM killer reach
the Docker VM that runs prod. The reservations only shape allocatable (no
cgroup enforcement on system slices). Lower `system-reserved` in
`install-agent.sh` once compose prod is retired and the VM shrinks.

The kubelet also listens on the Tailscale IP only (`address=`), so 10250 is
not reachable from the LAN.

## Cloud node firewall

Oracle's Ubuntu images end INPUT and FORWARD with `-j REJECT`. When that rule
is there, `install-server.sh` inserts ACCEPT rules above it, tagged
`chatofy-k3s`: 6443, 10250 and flannel's 8472/udp from `tailscale0` only, and
the pod (10.42.0.0/16) and service (10.43.0.0/16) CIDRs. It adds the same
lines to `/etc/iptables/rules.v4`, which netfilter-persistent restores at boot.
It edits the file instead of running `netfilter-persistent save`, which would
also freeze k3s's own KUBE-\* chains into it. `--dry-run` prints the rules.

## Tailscale routes and k3s-killall

`k3s-killall.sh`, which both uninstall scripts run, ends with
`tailscale set --advertise-routes=`. That clears every subnet route the host
advertises, not just k3s's. Neither host advertises any today. If one ever
does, the install scripts warn, and the routes must be re-applied with
`tailscale set --advertise-routes=...` after any killall or uninstall.

## MTU

Tailscale's interface MTU is 1280 on this path (measured: direct, not DERP).
Flannel's VXLAN derives the pod MTU from `flannel-iface` and subtracts 50, so
pods get 1230. Both install scripts read `/run/flannel/subnet.env` and fail if
the pod MTU is above the Tailscale MTU minus 50. If a cross-site transfer
still stalls, switch both nodes to `flannel-backend: wireguard-native` across
the Tailscale IPs.

## Bootstrap

Wait for the OCI cost gate first: no k3s install before it has passed.

1. **Server** (on the cloud node):
   `sudo deploy/k3s/install-server.sh` (try `--dry-run` first). The OCI
   security list must not open 6443; the API server is reached over Tailscale
   only.
2. **Admin kubeconfig** (on the desktop):
   `deploy/k3s/fetch-admin-kubeconfig.sh <ssh-host> <server-ts-ip>`. It is
   cluster-admin and for the operator only. The CD runner gets a
   namespace-scoped ServiceAccount kubeconfig of its own.
3. **Join token**: on the server,
   `sudo k3s token create --ttl 2h --description onprem-agent`, written into a
   0600 file and copied to the desktop. It is a bootstrap token: it expires,
   and it cannot join a server.
4. **Agent** (on the desktop):
   `sudo deploy/k3s/install-agent.sh --server-ip <server-ts-ip> --token-file <file>`,
   then delete the token file. Add `--compose-retired` now that prod runs on
   k3s. Without it, it refuses to start unless compose prod answers,
   and whatever happens, it ends by saying whether prod still answers and how
   to back out (`/usr/local/bin/k3s-agent-uninstall.sh`, which removes k3s and
   its iptables rules).
5. **Labels and trusted proxy**:
   `deploy/k3s/label-nodes.sh <cloud-node> <desktop-node> [routing-values.yaml]`.
   It fails unless the cloud node's `spec.podCIDR` equals the routing chart's
   `traefik.trustedIPs` (default `10.42.0.0/24`, with the optional values file
   applied on top). On a mismatch, install the routing chart with the node's
   CIDR, as the error says.
6. **Cross-site check**: an iperf3 pod on each site, plus a 1 MiB HTTP transfer
   from an on-prem pod to a cloud pod. Large WebSocket frames must not stall.
7. **Cloudflare, by hand in the dashboard**:
   - a new remotely-managed tunnel (not prod's; `/etc/cloudflared` is never
     touched) with public hostnames `chatofy-next-api.quanganh208.dev` and
     `chatofy-next.quanganh208.dev`, both to
     `http://traefik.kube-system.svc.cluster.local:80`;
   - a new R2 bucket `chatofy-db-backups` with public access off and no custom
     domain, and an API token with Object Read & Write on that bucket only.
8. **Backup key** (on the desktop):
   `age-keygen -o ~/.config/chatofy/backup-age.key && chmod 600 ~/.config/chatofy/backup-age.key`.
   The recipient for the chart is `age-keygen -y ~/.config/chatofy/backup-age.key`.
   The private key never leaves the desktop; back it up offline, or the dumps
   are unreadable.
9. **Namespace, Secrets and infra**: `kubectl apply -f deploy/k8s/namespace.yaml`
   (the namespace, with Pod Security `restricted` enforced; never a bare
   `kubectl create namespace`, which would leave it unenforced), then
   create the four Secrets in
   [`../helm/chatofy-infra/secrets.example.yaml`](../helm/chatofy-infra/secrets.example.yaml)
   from env files outside the repo, then

   ```bash
   helm upgrade --install chatofy-infra deploy/helm/chatofy-infra -n chatofy \
     -f ~/.config/chatofy/k8s-infra.values.yaml
   ```

   That values file holds `backup.ageRecipient` (public, but per cluster).
   Install `chatofy-routing` after it (see `deploy/helm/README.md`). Before
   the speech sidecars, `kubectl apply -f deploy/k8s/speech-model-volumes.yaml`;
   before CD, `deploy/k8s/deployer-rbac.yaml` and its kubeconfig
   (`docs/deployment-guide.md`, "Per-service rollouts").

10. **Backup and restore**:
    `kubectl -n chatofy create job --from=cronjob/pg-backup pg-backup-manual`,
    then `deploy/k3s/restore-drill.sh --allow-empty` (no service has migrated
    yet, so the dump holds no tables; drop the flag from then on). The drill
    reads `~/.config/chatofy/backup-r2.env` (0600: `R2_ACCOUNT_ID`,
    `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and optionally
    `CLOUDFLARE_API_TOKEN` with Workers R2 Storage Read). It fails if:
    - the newest dump is older than 26 h;
    - the bucket has r2.dev access or a custom domain. With no API token it
      prints this as a manual dashboard check instead;
    - a service schema is not owned by its role, or another role can use it;
    - anyone may CREATE in `public`;
    - no table comes back.

    An anonymous GET is no test: R2's S3 endpoint refuses it whatever the
    bucket's settings. The control that holds even if an object leaks is the
    age encryption.

## Verification

```bash
export KUBECONFIG=~/.kube/chatofy-k3s.yaml
kubectl get nodes -L site                    # 2 Ready, cloud + onprem
kubectl -n chatofy get pods -o wide          # every infra pod on the cloud node
kubectl -n chatofy exec sts/postgres -- psql -U postgres -d chatofy -c '\dx'   # pg_trgm
kubectl -n chatofy exec sts/redis -- redis-cli CONFIG GET appendonly           # yes
sudo k3s secrets-encrypt status | grep -i 'Encryption Status: Enabled'         # on the server
curl -fsS https://chatofy-api.quanganh208.dev/health   # prod (on k3s since 2026-12-01)
```

Backup health, any day: the CronJob keeps the last 3 failed and 3 successful
Jobs.

```bash
kubectl -n chatofy get cronjob pg-backup -o jsonpath='{.status.lastSuccessfulTime}{"\n"}'
kubectl -n chatofy get jobs -l app.kubernetes.io/name=pg-backup   # any Failed?
kubectl -n chatofy logs job/<failed-job> --all-containers
```

## Rollback

`helm uninstall chatofy-infra -n chatofy`. Then, for the desktop agent:

```bash
kubectl drain <desktop-node> --ignore-daemonsets --delete-emptydir-data
kubectl delete node <desktop-node>
kubectl -n kube-system delete secret <desktop-node>.node-password.k3s
sudo /usr/local/bin/k3s-agent-uninstall.sh          # on the desktop
```

Deleting the Node object and its `node-password` Secret lets the same hostname
join again later; without it the server refuses the rejoin. Last,
`sudo /usr/local/bin/k3s-uninstall.sh` on the cloud node, and remove the
`chatofy-k3s` lines from `/etc/iptables/rules.v4` there. Prod is untouched.
See "Tailscale routes and k3s-killall" above before running either uninstall
script.
