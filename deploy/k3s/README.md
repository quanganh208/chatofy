# k3s cluster bootstrap

The runbook for the two-node k3s cluster the split services run on: a server
on the cloud node (OCI A1, `site=cloud`) and an agent on the desktop
(`site=onprem`), joined over Tailscale. Nothing here touches compose prod: the
desktop keeps serving it throughout, and the scripts check that it still does.

| Script                      | Runs on           | What it does                                                                                                  |
| --------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------- |
| `install-server.sh`         | cloud node, root  | Installs or reconciles the pinned k3s server; checks node Ready, secrets encryption and the flannel MTU.      |
| `install-agent.sh`          | desktop, root     | Installs or reconciles the pinned k3s agent; checks the compose prod ports and host cloudflared before/after. |
| `fetch-admin-kubeconfig.sh` | desktop, operator | Copies the admin kubeconfig to `~/.kube/chatofy-k3s.yaml` (0600), pointed at the server's Tailscale IP.       |
| `label-nodes.sh`            | desktop, operator | Applies and verifies `site` labels and the on-prem taint on both nodes.                                       |
| `restore-drill.sh`          | desktop, operator | Decrypts the newest R2 dump into a throwaway pod and prints row counts.                                       |
| `k3s-node-common.sh`        | sourced           | The pinned k3s version and installer digest, Tailscale and MTU helpers.                                       |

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
   `sudo deploy/k3s/install-server.sh`. The OCI security list must not open
   6443; the API server is reached over Tailscale only.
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
   then delete the token file. If compose prod stops answering, the script says
   so; `/usr/local/bin/k3s-agent-uninstall.sh` removes k3s and its iptables
   rules.
5. **Labels**: `deploy/k3s/label-nodes.sh <cloud-node> <desktop-node>`.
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
9. **Secrets and infra**: create the four Secrets in
   [`../helm/chatofy-infra/secrets.example.yaml`](../helm/chatofy-infra/secrets.example.yaml)
   from env files outside the repo, then

   ```bash
   helm upgrade --install chatofy-infra deploy/helm/chatofy-infra -n chatofy \
     --create-namespace -f ~/.config/chatofy/k8s-infra.values.yaml
   ```

   That values file holds `backup.ageRecipient` (public, but per cluster).
   Install `chatofy-routing` after it (see `deploy/helm/README.md`).

10. **Backup and restore**:
    `kubectl -n chatofy create job --from=cronjob/pg-backup pg-backup-manual`,
    then `deploy/k3s/restore-drill.sh`. The drill reads the R2 credentials from
    `~/.config/chatofy/backup-r2.env` (0600, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
    `R2_SECRET_ACCESS_KEY`), checks that an anonymous GET of the dump is
    refused, and fails unless the restore brings back at least one table.

## Verification

```bash
export KUBECONFIG=~/.kube/chatofy-k3s.yaml
kubectl get nodes -L site                    # 2 Ready, cloud + onprem
kubectl -n chatofy get pods -o wide          # every infra pod on the cloud node
kubectl -n chatofy exec sts/postgres -- psql -U postgres -d chatofy -c '\dx'   # pg_trgm
kubectl -n chatofy exec sts/redis -- redis-cli CONFIG GET appendonly           # yes
sudo k3s secrets-encrypt status | grep -i 'Encryption Status: Enabled'         # on the server
curl -fsS http://127.0.0.1:4000/health       # compose prod unaffected
```

## Rollback

`helm uninstall chatofy-infra -n chatofy`, then
`/usr/local/bin/k3s-agent-uninstall.sh` on the desktop and
`/usr/local/bin/k3s-uninstall.sh` on the cloud node. Prod is untouched.
