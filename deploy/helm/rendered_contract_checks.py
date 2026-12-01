"""Checks of the rendered charts against the API's own contracts.

Used by check-rendered-manifests.py. Each function returns the problems it
found, as sentences; an empty list means the check held.
"""

from __future__ import annotations

import ipaddress
from pathlib import Path

import yaml

from split_service_contract import internal_route_callers, split_requirements

SPEECH_CALLERS = {
    # The sidecars are called only by realtime-translate (LOCAL_STT_URL,
    # LOCAL_TTS_URL in its values).
    "local-stt": {"realtime-translate"},
    "local-tts": {"realtime-translate"},
}
TRAEFIK_POD_NAME = "traefik"
CLOUDFLARED_POD_NAME = "cloudflared"


def _docs(rendered: dict[str, list[dict]], kind: str) -> list[dict]:
    return [d for docs in rendered.values() for d in docs if d.get("kind") == kind]


def _deployments(rendered: dict[str, list[dict]]) -> dict[str, dict]:
    return {d["metadata"]["name"]: d for d in _docs(rendered, "Deployment")}


def _main_container(deployment: dict) -> dict:
    name = deployment["metadata"]["name"]
    for container in deployment["spec"]["template"]["spec"]["containers"]:
        if container["name"] == name:
            return container
    raise KeyError(f"{name} has no container named after it")


def check_split_env(rendered: dict[str, list[dict]], repo: Path) -> list[str]:
    """Every split service gets, by name, exactly what requireSplitEnv demands.

    Only explicit env entries count: keys inside an envFrom Secret are
    invisible here, which is why the required ones are listed in secretEnv.
    """
    problems: list[str] = []
    deployments = _deployments(rendered)
    for service, need in split_requirements(repo).items():
        deployment = deployments.get(service)
        if deployment is None:
            problems.append(f"split service {service} was not rendered")
            continue
        env = {e["name"]: e for e in _main_container(deployment).get("env", [])}

        def literal(key: str) -> str | None:
            return env[key].get("value") if key in env else None

        def from_secret(key: str) -> bool:
            return key in env and "secretKeyRef" in env[key].get("valueFrom", {})

        where = f"{service} env"
        if literal("SERVICE_NAME") != service:
            problems.append(f"{where}: SERVICE_NAME must be {service}")
        if literal("EVENT_TRANSPORT") != "redis-stream":
            problems.append(f"{where}: EVENT_TRANSPORT must be redis-stream")
        # Unset, the env schema defaults REDIS_URL to localhost: no error, no
        # revokes, no event stream.
        if not from_secret("REDIS_URL"):
            problems.append(f"{where}: REDIS_URL must come from its Secret (secretEnv)")
        for selection, url in need.http:
            if literal(selection) != "http":
                problems.append(f"{where}: {selection} must be http")
            if not (literal(url) or "").startswith(("http://", "https://")):
                problems.append(f"{where}: {url} must be an http(s) URL")
        tokens = {k for k in env if k.startswith("INTERNAL_TOKEN_")}
        if tokens != need.tokens:
            problems.append(
                f"{where}: internal tokens {sorted(tokens)}, requireSplitEnv wants {sorted(need.tokens)}"
            )
        for key in tokens:
            if not from_secret(key):
                problems.append(f"{where}: {key} must come from a Secret")
        databases = {k for k in env if k.endswith("_DATABASE_URL")}
        wanted = {need.database_key} if need.database_key else set()
        if databases != wanted:
            problems.append(f"{where}: database URLs {sorted(databases)}, wants {sorted(wanted)}")
        if need.database_key and not from_secret(need.database_key):
            problems.append(f"{where}: {need.database_key} must come from a Secret")
        # Identity alone signs: access tokens under the private key, purpose
        # tokens under the secret. That no other service holds either is
        # check_workloads' signing-key rule.
        if service == "identity":
            for key in ("AUTH_JWT_PRIVATE_KEY", "AUTH_JWT_SECRET"):
                if not from_secret(key):
                    problems.append(f"{where}: {key} must come from the signing Secret")
    return problems


def _peers(rule: dict) -> tuple[bool, set[str], set[str]]:
    """(admits Traefik, in-namespace caller names, other peers) of one rule."""
    traefik = False
    callers: set[str] = set()
    other: set[str] = set()
    for peer in rule.get("from", []):
        labels = peer.get("podSelector", {}).get("matchLabels", {})
        name = labels.get("app.kubernetes.io/name", "?")
        if "namespaceSelector" in peer and name == TRAEFIK_POD_NAME:
            traefik = True
        elif set(peer) == {"podSelector"}:
            callers.add(name)
        else:
            other.add(str(peer))
    return traefik, callers, other


def check_network_policies(rendered: dict[str, list[dict]], repo: Path) -> list[str]:
    problems: list[str] = []
    policies = _docs(rendered, "NetworkPolicy")
    in_namespace = [p for p in policies if p["metadata"].get("namespace") in (None, "chatofy")]

    if not any(
        p["spec"].get("podSelector") == {}
        and p["spec"].get("policyTypes") == ["Ingress"]
        and not p["spec"].get("ingress")
        for p in in_namespace
    ):
        problems.append("no default-deny ingress NetworkPolicy for the namespace")

    routed = {
        s["name"]
        for route in _docs(rendered, "IngressRoute")
        for r in route["spec"]["routes"]
        for s in r.get("services", [])
    }
    internal = internal_route_callers(repo)
    for name, deployment in _deployments(rendered).items():
        selecting = [
            p
            for p in in_namespace
            if p["spec"].get("podSelector", {}).get("matchLabels", {}).get("app.kubernetes.io/name") == name
        ]
        if len(selecting) != 1:
            problems.append(f"{name}: {len(selecting)} ingress policies select it, expected 1")
            continue
        rules = selecting[0]["spec"].get("ingress", [])
        port = _main_container(deployment)["ports"][0]["containerPort"]
        traefik, callers, other = False, set(), set()
        for rule in rules:
            ports = {p.get("port") for p in rule.get("ports", [])}
            if ports != {port}:
                problems.append(f"{name}: policy opens ports {sorted(ports)}, the service listens on {port}")
            t, c, o = _peers(rule)
            traefik, callers, other = traefik or t, callers | c, other | o
        if other:
            problems.append(f"{name}: policy admits unexpected peers {sorted(other)}")
        if traefik != (name in routed):
            problems.append(f"{name}: Traefik admitted={traefik}, but publicly routed={name in routed}")
        expected = internal.get(name) or SPEECH_CALLERS.get(name, set())
        if callers != expected:
            problems.append(f"{name}: callers {sorted(callers)}, the internal route allowlist says {sorted(expected)}")

    traefik_policies = [p for p in policies if p["metadata"].get("namespace") == "kube-system"]
    if len(traefik_policies) != 1:
        problems.append("no policy limiting Traefik's web entrypoint to cloudflared")
    else:
        rules = traefik_policies[0]["spec"]["ingress"]
        restricted = [r for r in rules if r.get("from")]
        peers = {
            peer.get("podSelector", {}).get("matchLabels", {}).get("app.kubernetes.io/name")
            for rule in restricted
            for peer in rule["from"]
        }
        if peers != {CLOUDFLARED_POD_NAME}:
            problems.append(f"Traefik's web entrypoint admits {sorted(map(str, peers))}, not cloudflared alone")
    return problems


def check_traefik_config(rendered: dict[str, list[dict]]) -> list[str]:
    configs = [d for d in _docs(rendered, "HelmChartConfig") if d["metadata"]["name"] == "traefik"]
    if len(configs) != 1:
        return ["no HelmChartConfig for k3s's Traefik"]
    values = yaml.safe_load(configs[0]["spec"]["valuesContent"]) or {}
    problems: list[str] = []
    if values.get("service", {}).get("spec", {}).get("type") != "ClusterIP":
        problems.append("Traefik's Service must be ClusterIP (no node-published entry)")
    trusted = values.get("ports", {}).get("web", {}).get("forwardedHeaders", {}).get("trustedIPs") or []
    if not trusted:
        problems.append("Traefik trusts no forwarding peer; X-Forwarded-For from cloudflared would be lost")
    for cidr in trusted:
        network = ipaddress.ip_network(cidr, strict=False)
        # A node's pod CIDR is a /24 in k3s; anything wider trusts other nodes.
        if network.prefixlen < 24:
            problems.append(f"Traefik trusts {cidr}, wider than one node's pod CIDR")
    return problems
