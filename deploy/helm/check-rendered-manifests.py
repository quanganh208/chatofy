#!/usr/bin/env python3
"""Asserts the invariants of the rendered Chatofy charts.

Run by check-rendered-manifests.sh, which renders every chart into one
directory and passes it here. Each check names what it protects; any failure
exits 1 after listing every problem found.

Needs PyYAML. Reads the API source (the split-env and internal-route tables)
from the repository this file lives in.

    check-rendered-manifests.py <rendered-dir> [--environment staging|prod]

`--environment prod` checks a render made with the prod overlays
(values/prod/<svc>.yaml, chatofy-routing/values-prod.yaml): routing is probed
on the prod API host, and the prod-only rules in check_prod_environment hold.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import yaml

from rendered_contract_checks import (
    check_network_policies,
    check_split_env,
    check_traefik_config,
)
from rendered_prod_checks import HOSTS, SPEECH_SERVICES, check_prod_environment, is_guaranteed
from split_service_contract import SourceChanged

REPO = Path(__file__).resolve().parents[2]

SOCKET_SERVICES = {"conference", "realtime-translate"}
ONPREM_SERVICES = {"realtime-translate", "local-stt", "local-tts"}
# The speech sidecars (SPEECH_SERVICES). On staging they run with a CPU
# request and no CPU limit: a 4-CPU CFS quota throttled their 16+ onnx threads
# and slowed recognition about 3x. A CPU limit on them is accepted only as
# part of Guaranteed QoS (requests equal limits for CPU and memory), which
# prod needs so earlyoom on the desktop does not pick prod speech first; its
# size comes from a throttling measurement. A lone CPU limit is refused, so
# the throttle cannot come back by accident. Memory limits stay required.
SIGNING_SECRET = "identity-jwt-signing"
SIGNING_KEYS = {"AUTH_JWT_PRIVATE_KEY", "AUTH_JWT_SECRET"}
BLOCK_MIDDLEWARE = "internal-path-blocked"

# Every spelling of the internal API a client might try. Each must be caught
# by the block rule, whatever the listed prefixes would otherwise do with it.
INTERNAL_PROBES = [
    "/internal",
    "/internal/identity/jwks",
    "/Internal/identity/jwks",
    "/INTERNAL/billing/ledger/x",
    "//internal/identity/jwks",
    "/%2Finternal/identity/jwks",
    "/%2finternal/identity/jwks",
    "/internal%2Fidentity/jwks",
    "/auth/../internal/identity/jwks",
    "/auth/..%2Finternal/identity/jwks",
    "/auth/%2e%2e/internal/identity/jwks",
    "/auth\\internal\\identity",
    "/teams/x/%5Cinternal",
]
# Public paths that must still route, and never be caught by the block rule.
PUBLIC_PROBES = {
    "/": "identity",
    "/health": "identity",
    "/auth/login": "identity",
    "/auth/extension/sign-in": "identity",
    "/me/preferences": "identity",
    "/conversations/abc/minutes": "workspace",
    "/translation-contexts": "workspace",
    "/glossaries/g1": "workspace",
    "/teams/t1/invites": "workspace",
    "/team-invites/accept": "workspace",
    "/billing/webhooks/polar": "billing",
    "/conference/room/minutes": "conference",
    "/ws/conference": "conference",
    "/translate": "realtime-translate",
    "/ws/translate": "realtime-translate",
}
# Paths that no rule may answer: Traefik's own 404.
UNROUTED_PROBES = ["/no-such-prefix", "/docs", "/metrics", "/admin"]

MATCHER = re.compile(r"(Host|Path|PathPrefix|PathRegexp)\(`([^`]*)`\)")

problems: list[str] = []



def fail(message: str) -> None:
    problems.append(message)


def load(directory: Path) -> dict[str, list[dict]]:
    """Every rendered document, by the file (one release) it came from."""
    rendered: dict[str, list[dict]] = {}
    for path in sorted(directory.glob("*.yaml")):
        docs = [d for d in yaml.safe_load_all(path.read_text()) if d]
        rendered[path.stem] = docs
    if not rendered:
        sys.exit(f"no rendered manifests in {directory}")
    return rendered


class Rule:
    """One IngressRoute rule, parsed into the conjunction it is."""

    def __init__(self, route: dict) -> None:
        self.raw: str = route["match"]
        self.priority: int = route.get("priority", len(self.raw))
        self.services = [s["name"] for s in route.get("services", [])]
        self.middlewares = [m["name"] for m in route.get("middlewares", [])]
        self.blocks = BLOCK_MIDDLEWARE in self.middlewares
        stripped = MATCHER.sub("", self.raw).replace("&&", "").strip()
        if stripped:
            # Anything beyond a plain AND of these matchers (||, !, Method,
            # Header...) is outside what this checker can evaluate.
            fail(f"rule uses syntax this check cannot evaluate: {self.raw}")
        self.matchers = MATCHER.findall(self.raw)

    def has_path_matcher(self) -> bool:
        return any(kind != "Host" for kind, _ in self.matchers)

    def matches(self, host: str, path: str) -> bool:
        for kind, value in self.matchers:
            if kind == "Host" and value.lower() != host.lower():
                return False
            if kind == "Path" and path != value:
                return False
            if kind == "PathPrefix" and not path.startswith(value):
                return False
            # Python's re agrees with Go's RE2 on the subset these rules use.
            if kind == "PathRegexp" and not re.search(value, path):
                return False
        return True


def route_for(rules: list[Rule], host: str, path: str) -> Rule | None:
    candidates = [r for r in rules if r.matches(host, path)]
    return max(candidates, key=lambda r: r.priority) if candidates else None


def check_routing(rendered: dict[str, list[dict]], api_host: str) -> None:
    rules = [
        Rule(route)
        for docs in rendered.values()
        for doc in docs
        if doc.get("kind") == "IngressRoute"
        for route in doc["spec"]["routes"]
    ]
    if not rules:
        fail("no IngressRoute rendered")
        return

    for rule in rules:
        for kind, value in rule.matchers:
            if kind == "PathPrefix" and value.rstrip("/") == "":
                fail(f"catch-all PathPrefix(`/`): {rule.raw}")
            if kind in ("Path", "PathPrefix") and "internal" in value.lower():
                fail(f"rule routes an internal path: {rule.raw}")
            if kind == "PathRegexp" and not rule.blocks:
                fail(f"PathRegexp outside the block rule: {rule.raw}")
        hosts = [v for k, v in rule.matchers if k == "Host"]
        if len(hosts) != 1:
            fail(f"rule must name exactly one Host: {rule.raw}")
        if not rule.has_path_matcher() and rule.services != ["web"]:
            # A host-wide rule is a catch-all; only the web host may have one.
            fail(f"host-wide rule to {rule.services}: {rule.raw}")

    block = [r for r in rules if r.blocks]
    if len(block) != 1:
        fail(f"expected one internal block rule, found {len(block)}")

    for path in INTERNAL_PROBES:
        hit = route_for(rules, api_host, path)
        if hit is not None and not hit.blocks:
            fail(f"{path} reaches {hit.services} via {hit.raw}")
    for path, service in PUBLIC_PROBES.items():
        hit = route_for(rules, api_host, path)
        if hit is None or hit.blocks or hit.services != [service]:
            got = "nothing" if hit is None else f"{hit.services} via {hit.raw}"
            fail(f"public {path} should reach {service}, got {got}")
    for path in UNROUTED_PROBES:
        hit = route_for(rules, api_host, path)
        if hit is not None and not hit.blocks:
            fail(f"{path} should be unrouted (404), reaches {hit.services}")


def pod_specs(docs: list[dict]):
    """(kind/name, pod spec) for every workload in a release."""
    for doc in docs:
        if doc.get("kind") in ("Deployment", "Job", "StatefulSet", "DaemonSet"):
            yield f"{doc['kind']}/{doc['metadata']['name']}", doc


def secret_refs(spec: dict) -> set[str]:
    names: set[str] = set()
    for container in spec.get("containers", []) + spec.get("initContainers", []):
        for source in container.get("envFrom", []):
            if "secretRef" in source:
                names.add(source["secretRef"]["name"])
        for env in container.get("env", []):
            ref = env.get("valueFrom", {}).get("secretKeyRef")
            if ref:
                names.add(ref["name"])
    for volume in spec.get("volumes", []):
        if "secret" in volume:
            names.add(volume["secret"]["secretName"])
    return names


def check_workloads(rendered: dict[str, list[dict]]) -> None:
    deployments: dict[str, dict] = {}
    for release, docs in rendered.items():
        for label, doc in pod_specs(docs):
            spec = doc["spec"]["template"]["spec"]
            containers = spec.get("containers", []) + spec.get("initContainers", [])
            is_deployment = doc["kind"] == "Deployment"
            if is_deployment:
                deployments[doc["metadata"]["name"]] = doc

            # Signing material: identity's Deployment alone may name it.
            refs = secret_refs(spec)
            owner = doc["metadata"]["name"]
            if SIGNING_SECRET in refs and not (is_deployment and owner == "identity"):
                fail(f"{release} {label} references {SIGNING_SECRET}")
            # A release reads only its own Secrets, never another service's.
            for ref in refs:
                if ref != SIGNING_SECRET and not ref.startswith(f"{release}-"):
                    fail(f"{release} {label} references another service's Secret {ref}")

            for c in containers:
                where = f"{release} {label} container {c['name']}"
                image = c.get("image", "")
                last = image.rsplit("/", 1)[-1]
                if "@sha256:" not in image and (":" not in last or last.endswith(":latest")):
                    fail(f"{where}: image {image!r} is not pinned to a tag")
                env_names = {e["name"] for e in c.get("env", [])}
                if "DATABASE_URL" in env_names:
                    fail(f"{where}: sets the whole-database DATABASE_URL")
                if env_names & SIGNING_KEYS and not (is_deployment and owner == "identity"):
                    fail(f"{where}: sets {sorted(env_names & SIGNING_KEYS)}")
                res = c.get("resources", {})
                speech = is_deployment and owner in SPEECH_SERVICES
                for section in ("requests", "limits"):
                    for key in ("cpu", "memory"):
                        if section == "limits" and key == "cpu" and speech:
                            if key in res.get(section, {}) and not is_guaranteed(res):
                                fail(
                                    f"{where}: resources.limits.cpu without Guaranteed QoS (requests == limits) "
                                    "throttles the speech sidecar"
                                )
                            continue
                        if key not in res.get(section, {}):
                            fail(f"{where}: no resources.{section}.{key}")
                if is_deployment:
                    for probe in ("startupProbe", "livenessProbe", "readinessProbe"):
                        if probe not in c:
                            fail(f"{where}: no {probe}")

            if is_deployment:
                selector = spec.get("nodeSelector", {})
                site = "onprem" if owner in ONPREM_SERVICES else "cloud"
                if selector.get("site") != site:
                    fail(f"{label}: nodeSelector site should be {site}, is {selector}")
                tolerates = any(
                    t.get("key") == "site"
                    and t.get("value") == "onprem"
                    and t.get("effect") == "NoSchedule"
                    for t in spec.get("tolerations", [])
                )
                if tolerates != (site == "onprem"):
                    fail(f"{label}: onprem toleration {tolerates}, expected {site == 'onprem'}")

    for name in SOCKET_SERVICES:
        doc = deployments.get(name)
        if doc is None:
            fail(f"socket service {name} was not rendered")
            continue
        if doc["spec"].get("replicas") != 1:
            fail(f"{name}: replicas must be 1, is {doc['spec'].get('replicas')}")
        if doc["spec"].get("strategy", {}).get("type") != "Recreate":
            fail(f"{name}: strategy must be Recreate")
    if "identity" not in deployments:
        fail("identity was not rendered")


def main() -> None:
    args = sys.argv[1:]
    environment = "staging"
    if len(args) == 3 and args[1] == "--environment":
        environment = args.pop(2)
        args.pop(1)
    if len(args) != 1 or environment not in HOSTS:
        sys.exit("usage: check-rendered-manifests.py <rendered-dir> [--environment staging|prod]")
    rendered = load(Path(args[0]))
    check_routing(rendered, HOSTS[environment]["api"])
    check_workloads(rendered)
    if environment == "prod":
        problems.extend(check_prod_environment(rendered))
    try:
        problems.extend(check_split_env(rendered, REPO))
        problems.extend(check_network_policies(rendered, REPO))
    except SourceChanged as err:
        fail(f"cannot read the API's contract tables ({err}); update split_service_contract.py")
    problems.extend(check_traefik_config(rendered))
    if problems:
        print(f"{len(problems)} problem(s) in the rendered manifests:")
        for problem in problems:
            print(f"  - {problem}")
        sys.exit(1)
    print(f"rendered {environment} manifests OK ({len(rendered)} releases)")


if __name__ == "__main__":
    main()
