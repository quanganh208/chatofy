#!/usr/bin/env python3
"""Repoints the two prod CNAMEs between the old host tunnel and the cluster
tunnel. Cutover step 7 (`--to new`) and the rollbacks (`--to old`).

    deploy/k8s/cutover/flip-dns.py --to new|old [--dry-run]

--to new   both records -> <chatofy-next id>.cfargotunnel.com. Refuses unless
           the cluster tunnel's ingress already holds both prod hostnames
           (stage-prod-tunnel-ingress.py), or every request would 404.
--to old   both records -> the targets recorded by the stage step in
           ~/.config/chatofy/cutover/dns-before-cutover.json. Without that
           file, pass --old-tunnel <name> to name the old host tunnel.

Only the record's target changes: type stays CNAME and proxied stays on.
Each record is read back after the edit and must hold the new target.
Proxied records answer through Cloudflare's edge, so the flip takes effect in
seconds; there is no TTL to wait out.

--dry-run prints the current and intended target of each record and changes
nothing. Prints statuses only, never a token.
"""

from __future__ import annotations

import argparse
import json
import sys

sys.dont_write_bytecode = True  # no __pycache__ beside the scripts

from cloudflare_tunnel_api import (CLUSTER_TUNNEL, PROD_HOSTS, STATE_FILE, TUNNEL_SUFFIX, Api,
                                   check_zone, fail, say)


def old_targets(api: Api, old_tunnel: str | None) -> dict[str, str]:
    if old_tunnel:
        tid = api.tunnel_by_name(old_tunnel)["id"]
        return {h: tid + TUNNEL_SUFFIX for h in PROD_HOSTS}
    if not STATE_FILE.exists():
        fail(f"no {STATE_FILE}: pass --old-tunnel <name of the host tunnel>")
    state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    targets = {h: state["records"][h]["content"] for h in PROD_HOSTS}
    for h, t in targets.items():
        if not t.endswith(TUNNEL_SUFFIX):
            fail(f"the recorded target of {h} is not a tunnel")
    return targets


def main(argv: list[str]) -> int:
    p = argparse.ArgumentParser(description="Flip the prod CNAMEs between tunnels.")
    p.add_argument("--to", choices=["new", "old"], required=True)
    p.add_argument("--old-tunnel", help="name of the old host tunnel (when there is no state file)")
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args(argv)

    api = Api()
    check_zone(api)
    cluster = api.tunnel_by_name(CLUSTER_TUNNEL)
    new_target = cluster["id"] + TUNNEL_SUFFIX

    if args.to == "new":
        ingress = {r.get("hostname") for r in api.tunnel_ingress(cluster["id"])}
        absent = [h for h in PROD_HOSTS if h not in ingress]
        if absent:
            fail(f"{CLUSTER_TUNNEL} has no ingress for {', '.join(absent)}: run stage-prod-tunnel-ingress.py first")
        say(f"tunnel {CLUSTER_TUNNEL}: status {cluster.get('status')}, ingress holds both prod hosts")
        if cluster.get("status") != "healthy":
            fail(f"{CLUSTER_TUNNEL} is {cluster.get('status')}, not healthy: its connectors are down")
        targets = {h: new_target for h in PROD_HOSTS}
    else:
        targets = old_targets(api, args.old_tunnel)
        if any(t == new_target for t in targets.values()):
            fail("the 'old' target is the cluster tunnel itself; pass --old-tunnel")
        for tid in {t[: -len(TUNNEL_SUFFIX)] for t in targets.values()}:
            old = api.tunnel_by_id(tid)
            if not old:
                fail("the old tunnel no longer exists in this account")
            say(f"tunnel {old['name']}: status {old.get('status')}")
            if old.get("status") != "healthy":
                fail(f"{old['name']} is {old.get('status')}: start the host cloudflared before flipping back")

    failed = False
    for host in PROD_HOSTS:
        rec = api.dns_record(host)
        if rec["type"] != "CNAME":
            fail(f"{host} is a {rec['type']} record, not a CNAME")
        now, want = rec["content"], targets[host]
        label = f"dns {host}: {api.describe_target(now)} -> {api.describe_target(want)}"
        if now == want:
            say(f"{label}: already there")
            continue
        if args.dry_run:
            # The raw target too: if the API refuses the edit in the window,
            # this is what to paste into the dashboard.
            say(f"{label}: would change (CNAME target {want})")
            continue
        api.ok("PATCH", f"/zones/{api.zone}/dns_records/{rec['id']}",
               {"type": "CNAME", "name": host, "content": want, "proxied": True}, what=f"update {host}")
        back = api.dns_record(host)
        if back["content"] == want and back.get("proxied"):
            say(f"{label}: ok")
        else:
            say(f"{label}: NOT APPLIED")
            failed = True
    if args.dry_run:
        say("dry run: nothing changed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
