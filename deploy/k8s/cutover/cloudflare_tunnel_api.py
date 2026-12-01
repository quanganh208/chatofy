"""Cloudflare API access shared by stage-prod-tunnel-ingress.py and
flip-dns.py. Never prints a token, a secret or a credential.

The API token is the one cloudflared's `tunnel login` embedded in its origin
certificate (~/.cloudflared/cert.pem, or CLOUDFLARED_CERT), together with the
account and zone it was issued for.
"""

from __future__ import annotations

import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

# The two prod hostnames (docs/deployment-guide.md) and the cluster tunnel.
PROD_HOSTS = ["chatofy.quanganh208.dev", "chatofy-api.quanganh208.dev"]
CLUSTER_TUNNEL = "chatofy-next"
# The DNS records as they were before any flip, written by the stage step:
# what `flip-dns.py --to old` restores.
STATE_FILE = Path(os.environ.get(
    "CUTOVER_DNS_STATE", Path.home() / ".config/chatofy/cutover/dns-before-cutover.json"))
TUNNEL_SUFFIX = ".cfargotunnel.com"


class CloudflareError(SystemExit):
    pass


class Api:
    def __init__(self) -> None:
        cert = Path(os.environ.get("CLOUDFLARED_CERT", Path.home() / ".cloudflared/cert.pem"))
        try:
            pem = cert.read_text(encoding="utf-8")
        except OSError:
            raise CloudflareError(f"cannot read {cert}")
        m = re.search(r"-----BEGIN ARGO TUNNEL TOKEN-----(.*?)-----END ARGO TUNNEL TOKEN-----", pem, re.S)
        if not m:
            raise CloudflareError(f"{cert} holds no embedded API token block")
        cfg = json.loads(base64.b64decode("".join(m.group(1).split())))
        self.account: str = cfg["accountID"]
        self.zone: str = cfg["zoneID"]
        self._token: str = cfg["apiToken"]

    def call(self, method: str, path: str, body: object | None = None) -> dict:
        req = urllib.request.Request(
            "https://api.cloudflare.com/client/v4" + path, method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Authorization": "Bearer " + self._token, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            try:
                out = json.load(e)
            except ValueError:
                out = {"success": False, "errors": [{"code": e.code, "message": e.reason}]}
            out["_status"] = e.code
            return out
        except urllib.error.URLError as e:
            raise CloudflareError(f"cannot reach the Cloudflare API: {e.reason}")

    def ok(self, method: str, path: str, body: object | None = None, what: str = "") -> dict:
        r = self.call(method, path, body)
        if not r.get("success"):
            raise CloudflareError(f"{what or method + ' ' + path.split('?')[0]} failed: {errors(r)}")
        return r

    # --- reads ---------------------------------------------------------------
    def zone_name(self) -> str:
        return self.ok("GET", f"/zones/{self.zone}", what="read zone")["result"]["name"]

    def tunnel_by_name(self, name: str) -> dict:
        q = urllib.parse.urlencode({"name": name, "is_deleted": "false"})
        res = self.ok("GET", f"/accounts/{self.account}/cfd_tunnel?{q}", what="list tunnels")["result"]
        if len(res) != 1:
            raise CloudflareError(f"expected one tunnel named {name}, found {len(res)}")
        return res[0]

    def tunnel_by_id(self, tid: str) -> dict | None:
        r = self.call("GET", f"/accounts/{self.account}/cfd_tunnel/{tid}")
        return r["result"] if r.get("success") else None

    def tunnel_config(self, tid: str) -> dict:
        """The tunnel's whole remote configuration: ingress plus any
        config-level settings (originRequest, warp-routing)."""
        r = self.ok("GET", f"/accounts/{self.account}/cfd_tunnel/{tid}/configurations",
                    what="read tunnel configuration")
        return (r.get("result") or {}).get("config") or {}

    def tunnel_ingress(self, tid: str) -> list[dict]:
        return self.tunnel_config(tid).get("ingress") or []

    def dns_record(self, host: str) -> dict:
        q = urllib.parse.urlencode({"name": host})
        res = self.ok("GET", f"/zones/{self.zone}/dns_records?{q}", what=f"read DNS {host}")["result"]
        if len(res) != 1:
            raise CloudflareError(f"expected one DNS record for {host}, found {len(res)}")
        return res[0]

    def describe_target(self, content: str) -> str:
        """A CNAME target as a tunnel name when it is one this account owns."""
        if content.endswith(TUNNEL_SUFFIX):
            t = self.tunnel_by_id(content[: -len(TUNNEL_SUFFIX)])
            if t:
                return f"tunnel {t['name']}"
            return "an unknown tunnel"
        return content


def errors(r: dict) -> list[str]:
    return [f"{e.get('code')}: {e.get('message')}" for e in r.get("errors", [])] or [f"HTTP {r.get('_status')}"]


def check_zone(api: Api) -> None:
    zname = api.zone_name()
    if not all(h.endswith("." + zname) for h in PROD_HOSTS):
        raise CloudflareError(f"the prod hosts are not in the certificate's zone {zname}")


def say(*parts: object) -> None:
    print(*parts, flush=True)


def fail(msg: str) -> None:
    print(f"error: {msg}", file=sys.stderr)
    raise SystemExit(1)
