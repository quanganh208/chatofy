"""Checks of a render made with the prod overlays, and the resource helpers the
speech QoS rule shares with check-rendered-manifests.py.

The prod overlays (values/prod/<svc>.yaml) exist so that a release upgraded
for prod names the prod hostnames, trusts no staging mail sink and runs prod
speech at one Guaranteed replica. A release rendered without its overlay
would carry the staging hosts and leave prod speech at 0 replicas, and nothing
would fail until users noticed, so the render is checked for each of those.

check_prod_environment returns the problems it found, as sentences; an empty
list means the check held.
"""

from __future__ import annotations

import yaml

# The API and web hosts each environment's values name.
HOSTS = {
    "staging": {"api": "chatofy-next-api.quanganh208.dev", "web": "chatofy-next.quanganh208.dev"},
    "prod": {"api": "chatofy-api.quanganh208.dev", "web": "chatofy.quanganh208.dev"},
}
# Every staging hostname starts with this; none of prod's does.
STAGING_HOST_MARK = "chatofy-next"
SPEECH_SERVICES = {"local-stt", "local-tts"}
# The releases whose WEB_BASE_URL (and web's AUTH_URL) must be the web origin:
# mailed links, checkout return URLs, CORS and Auth.js's redirects derive
# from it.
WEB_ORIGIN_SERVICES = {"identity", "workspace", "billing", "conference", "realtime-translate", "web"}
MAIL_SINK_CA = "mail-sink-ca"
WORKLOAD_KINDS = ("Deployment", "Job", "StatefulSet", "DaemonSet")

_MEMORY_UNITS = {
    "Ki": 1024, "Mi": 1024**2, "Gi": 1024**3, "Ti": 1024**4,
    "k": 1000, "M": 1000**2, "G": 1000**3, "T": 1000**4,
}


def cpu_millis(value) -> int:
    """A Kubernetes CPU quantity ("6", "6000m", 0.5) in millicores."""
    text = str(value)
    return int(text[:-1]) if text.endswith("m") else round(float(text) * 1000)


def memory_bytes(value) -> int:
    """A Kubernetes memory quantity ("5120Mi", "4Gi", 1073741824) in bytes."""
    text = str(value)
    for unit, factor in _MEMORY_UNITS.items():
        if text.endswith(unit):
            return round(float(text[: -len(unit)]) * factor)
    return int(text)


def is_guaranteed(resources: dict) -> bool:
    """Requests equal limits for both CPU and memory: Guaranteed QoS."""
    req, lim = resources.get("requests", {}), resources.get("limits", {})
    if not all(k in req and k in lim for k in ("cpu", "memory")):
        return False
    try:
        return (
            cpu_millis(req["cpu"]) == cpu_millis(lim["cpu"])
            and memory_bytes(req["memory"]) == memory_bytes(lim["memory"])
        )
    except ValueError:
        return False


def _plain_env(container: dict) -> dict[str, str]:
    return {e["name"]: e.get("value") for e in container.get("env", []) if "value" in e}


def check_prod_environment(rendered: dict[str, list[dict]]) -> list[str]:
    """Prod hostnames everywhere, no mail-sink trust, speech at one Guaranteed replica."""
    problems: list[str] = []
    web_origin = f"https://{HOSTS['prod']['web']}"
    for release, docs in rendered.items():
        if STAGING_HOST_MARK in yaml.safe_dump_all(docs):
            problems.append(f"{release}: names a staging host ({STAGING_HOST_MARK}*) in prod")
        for doc in docs:
            if doc.get("kind") not in WORKLOAD_KINDS:
                continue
            label = f"{doc['kind']}/{doc['metadata']['name']}"
            name = doc["metadata"]["name"]
            spec = doc["spec"]["template"]["spec"]
            for volume in spec.get("volumes", []):
                if volume.get("configMap", {}).get("name") == MAIL_SINK_CA:
                    problems.append(f"{release} {label}: mounts the staging mail sink's CA ({MAIL_SINK_CA})")
            for c in spec.get("containers", []) + spec.get("initContainers", []):
                env = _plain_env(c)
                if "NODE_EXTRA_CA_CERTS" in env:
                    problems.append(f"{release} {label}: sets NODE_EXTRA_CA_CERTS; prod trusts no mail sink")
                if doc["kind"] != "Deployment" or name not in WEB_ORIGIN_SERVICES:
                    continue
                for key in ["WEB_BASE_URL"] + (["AUTH_URL"] if name == "web" else []):
                    if env.get(key) != web_origin:
                        problems.append(f"{label}: {key} is {env.get(key)!r}, expected {web_origin}")
            if doc["kind"] == "Deployment" and name in SPEECH_SERVICES:
                if doc["spec"].get("replicas") != 1:
                    problems.append(f"{label}: prod speech runs 1 replica, not {doc['spec'].get('replicas')}")
                if not all(is_guaranteed(c.get("resources", {})) for c in spec.get("containers", [])):
                    problems.append(f"{label}: prod speech must be Guaranteed QoS (requests == limits for cpu and memory)")
    for name in sorted(WEB_ORIGIN_SERVICES | SPEECH_SERVICES):
        if name not in rendered:
            problems.append(f"{name} was not rendered with its prod overlay")
    return problems
