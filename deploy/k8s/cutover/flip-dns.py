#!/usr/bin/env python3
"""Repoints the two prod CNAMEs from the old host tunnel to the cluster
tunnel. Cutover step 7 (`--to new`).

    deploy/k8s/cutover/flip-dns.py --to new [--dry-run]

--to new   both records -> <chatofy-next id>.cfargotunnel.com. Refuses unless
           the cluster tunnel's ingress already holds both prod hostnames
           (stage-prod-tunnel-ingress.py), or every request would 404.

Only the record's target changes: type stays CNAME and proxied stays on.
Each record is read back after the edit and must hold the new target.
Proxied records answer through Cloudflare's edge, so the flip takes effect in
seconds; there is no TTL to wait out.

--dry-run prints the current and intended target of each record and changes
nothing. Prints statuses only, never a token.
"""

from __future__ import annotations

import argparse
import sys

sys.dont_write_bytecode = True  # no __pycache__ beside the scripts

from cloudflare_tunnel_api import CLUSTER_TUNNEL, PROD_HOSTS, TUNNEL_SUFFIX, Api, check_zone, fail, say


def main(argv: list[str]) -> int:
    p = argparse.ArgumentParser(description="Flip the prod CNAMEs to the cluster tunnel.")
    p.add_argument("--to", choices=["new"], required=True)
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args(argv)

    api = Api()
    check_zone(api)
    cluster = api.tunnel_by_name(CLUSTER_TUNNEL)
    new_target = cluster["id"] + TUNNEL_SUFFIX

    ingress = {r.get("hostname") for r in api.tunnel_ingress(cluster["id"])}
    absent = [h for h in PROD_HOSTS if h not in ingress]
    if absent:
        fail(f"{CLUSTER_TUNNEL} has no ingress for {', '.join(absent)}: run stage-prod-tunnel-ingress.py first")
    say(f"tunnel {CLUSTER_TUNNEL}: status {cluster.get('status')}, ingress holds both prod hosts")
    if cluster.get("status") != "healthy":
        fail(f"{CLUSTER_TUNNEL} is {cluster.get('status')}, not healthy: its connectors are down")
    targets = {h: new_target for h in PROD_HOSTS}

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
