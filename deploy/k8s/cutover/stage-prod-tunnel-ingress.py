#!/usr/bin/env python3
"""Adds the two prod hostnames to the cluster tunnel's ingress ahead of the
cutover, WITHOUT touching DNS. Run at T-1.

    deploy/k8s/cutover/stage-prod-tunnel-ingress.py [--dry-run]

The cluster tunnel (`chatofy-next`) is remotely managed: its ingress lives in
Cloudflare's tunnel configuration. This adds one rule per prod hostname with
the same origin (and originRequest) as the tunnel's existing rules, before the
catch-all, through the configurations API. That PUT replaces the whole
configuration, so it sends back everything it read (a config-level
originRequest, warp-routing) with only `ingress` changed. That API edits the tunnel's routing
only; the dashboard's "public hostname" form would also try to create a DNS
record, which it refuses while the prod CNAMEs exist. Until DNS is flipped no
request for the prod hostnames reaches this tunnel, so staging is unaffected.

Then it proves DNS was not touched: each prod record is read before and after
and must be identical (type, target, proxied). It records those records in
the state file (~/.config/chatofy/cutover/dns-before-cutover.json, mode 0600)
for `flip-dns.py --to old`.

--dry-run reads the tunnel configuration and the DNS records and prints what
it would change; it writes nothing, locally or remotely.

Prints statuses only, never a token.
"""

from __future__ import annotations

import json
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ beside the scripts

from cloudflare_tunnel_api import (CLUSTER_TUNNEL, PROD_HOSTS, STATE_FILE, Api, check_zone, fail,
                                   say)


def snapshot(api: Api) -> dict[str, dict]:
    out = {}
    for host in PROD_HOSTS:
        r = api.dns_record(host)
        out[host] = {"id": r["id"], "type": r["type"], "content": r["content"], "proxied": r.get("proxied")}
    return out


def main(argv: list[str]) -> int:
    if argv not in ([], ["--dry-run"]):
        print(__doc__, file=sys.stderr)
        return 2
    dry_run = argv == ["--dry-run"]
    api = Api()
    check_zone(api)
    tunnel = api.tunnel_by_name(CLUSTER_TUNNEL)
    tid = tunnel["id"]
    say(f"tunnel {CLUSTER_TUNNEL}: config_src {tunnel.get('config_src')}, status {tunnel.get('status')}")
    if tunnel.get("config_src") != "cloudflare":
        fail(f"{CLUSTER_TUNNEL} is not remotely managed; its ingress is not set through the API")

    config = api.tunnel_config(tid)
    ingress = config.get("ingress") or []
    kept = sorted(k for k in config if k != "ingress")
    say(f"config besides ingress (sent back unchanged): {', '.join(kept) or 'none'}")
    rules = [r for r in ingress if r.get("hostname")]
    catch_all = [r for r in ingress if not r.get("hostname")]
    if len(catch_all) != 1 or ingress[-1] is not catch_all[0]:
        fail("the tunnel's ingress does not end with exactly one catch-all rule")
    if not rules:
        fail("the tunnel has no hostname rule to copy the origin from")
    origins = {(r["service"], json.dumps(r.get("originRequest"), sort_keys=True)) for r in rules}
    if len(origins) != 1:
        fail("the tunnel's rules use more than one origin; add the prod hosts by hand")
    template = rules[0]
    say(f"ingress now: {', '.join(r['hostname'] for r in rules)} -> {template['service']}; catch-all {catch_all[0]['service']}")

    before = snapshot(api)
    for host, rec in before.items():
        if rec["type"] != "CNAME":
            fail(f"{host} is a {rec['type']} record, not a CNAME")
        say(f"dns {host}: CNAME to {api.describe_target(rec['content'])}, proxied {rec['proxied']}")

    have = {r["hostname"] for r in rules}
    missing = [h for h in PROD_HOSTS if h not in have]
    for h in PROD_HOSTS:
        say(f"ingress {h}: {'already present' if h in have else 'to add'}")
    for h in have & set(PROD_HOSTS):
        rule = next(r for r in rules if r["hostname"] == h)
        if rule["service"] != template["service"]:
            fail(f"{h} is already in the ingress with another origin; fix it by hand")

    if dry_run:
        say(f"dry run: would add {len(missing)} rule(s) and record the DNS state to {STATE_FILE}; nothing changed")
        return 0

    if missing:
        new_rules = []
        for h in missing:
            rule = {"hostname": h, "service": template["service"]}
            if template.get("originRequest"):
                rule["originRequest"] = template["originRequest"]
            new_rules.append(rule)
        body = {"config": {**config, "ingress": rules + new_rules + catch_all}}
        api.ok("PUT", f"/accounts/{api.account}/cfd_tunnel/{tid}/configurations", body,
               what="update tunnel ingress")
        stored = api.tunnel_config(tid)
        if not set(PROD_HOSTS) <= {r.get("hostname") for r in stored.get("ingress") or []}:
            fail("the ingress update did not take")
        lost = sorted(k for k in config if k != "ingress" and stored.get(k) != config[k])
        if lost:
            fail(f"the update changed tunnel settings it should have kept: {', '.join(lost)}")
        say(f"ingress: added {', '.join(missing)}")
    else:
        say("ingress: nothing to add")

    after = snapshot(api)
    for host in PROD_HOSTS:
        same = before[host] == after[host]
        say(f"dns {host}: {'unchanged' if same else 'CHANGED'}")
        if not same:
            fail(f"DNS for {host} changed during the ingress update; check it in the dashboard now")

    # Keep the first snapshot: a re-run after a flip must not overwrite the
    # old target with the new one.
    if STATE_FILE.exists():
        say(f"state: {STATE_FILE} kept (written by an earlier run)")
    else:
        STATE_FILE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd = os.open(STATE_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump({"records": before, "cluster_tunnel_id": tid}, fh, indent=2)
        say(f"state: DNS before cutover recorded in {STATE_FILE}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
