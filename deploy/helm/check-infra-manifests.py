#!/usr/bin/env python3
"""Asserts the invariants of the rendered chatofy-infra chart.

Run by check-infra-manifests.sh, which renders chatofy-infra and
chatofy-routing into one directory and passes it here. The two charts meet at
cloudflared (its label is what the routing chart admits to Traefik, its node
is what Traefik trusts) and at the client labels Postgres and Redis admit, so
some checks read both. Any failure exits 1 after listing every problem.

    check-infra-manifests.py <rendered-dir>

The chart's values are prod's, and no part of a mail sink may render. Needs
PyYAML. Reads deploy/helm/values (which services carry chatofy.db-client) and
deploy/k3s/restore-drill.sh from the repo.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]

INFRA = "chatofy-infra"
ROUTING = "chatofy-routing"
BACKUP_BUCKET = "chatofy-db-backups"
# A dump every six hours, keeping two weeks of them (4 x 14).
BACKUP_SCHEDULE = ("0 */6 * * *", 56)
BACKUP_TIME_ZONE = "Asia/Ho_Chi_Minh"
BACKUP_MEMORY_LIMIT = 256 * 2**20
POSTGRES_MEMORY_LIMIT = 2**30
POSTGRES_STORAGE = "20Gi"
REDIS_MEMORY_LIMIT = 512 * 2**20
CLOUDFLARED_LABEL = ("app.kubernetes.io/name", "cloudflared")
SECRETISH = re.compile(r"(PASSWORD|TOKEN|SECRET|ACCESS_KEY)", re.IGNORECASE)
WORKLOADS = ("Deployment", "StatefulSet", "Job", "CronJob", "DaemonSet")
# The names of the retired staging mail sink (Mailpit, its TLS pair and its
# CA ConfigMap), none of which may render again.
MAIL_SINK = "mailpit"
MAIL_SINK_TLS_SECRET = f"{MAIL_SINK}-tls"
MAIL_SINK_CA = "mail-sink-ca"

problems: list[str] = []


def fail(message: str) -> None:
    problems.append(message)


def load(directory: Path) -> dict[str, list[dict]]:
    rendered: dict[str, list[dict]] = {}
    for path in sorted(directory.glob("*.yaml")):
        rendered[path.stem] = [d for d in yaml.safe_load_all(path.read_text()) if d]
    return rendered


def memory_bytes(quantity: str) -> int:
    units = {"Ki": 2**10, "Mi": 2**20, "Gi": 2**30, "K": 10**3, "M": 10**6, "G": 10**9}
    match = re.fullmatch(r"(\d+)([KMG]i?)?", str(quantity))
    if not match:
        raise ValueError(f"unreadable memory quantity {quantity!r}")
    return int(match.group(1)) * units.get(match.group(2) or "", 1)


def pod_template(doc: dict) -> dict:
    if doc["kind"] == "CronJob":
        return doc["spec"]["jobTemplate"]["spec"]["template"]
    return doc["spec"]["template"]


def containers(spec: dict) -> list[dict]:
    return spec.get("initContainers", []) + spec.get("containers", [])


def by_kind(docs: list[dict], kind: str) -> dict[str, dict]:
    return {d["metadata"]["name"]: d for d in docs if d.get("kind") == kind}


def check_no_secrets_held(docs: list[dict]) -> None:
    """Secrets by reference only, and nothing a cluster-wide chart owns."""
    for doc in docs:
        kind, name = doc.get("kind"), doc["metadata"]["name"]
        if kind == "Secret":
            fail(f"renders Secret/{name}: secrets are created out of band, never by the chart")
        if kind == "HelmChartConfig":
            fail(f"renders HelmChartConfig/{name}: Traefik's config is the routing chart's alone")
    text = yaml.safe_dump_all(docs)
    if "AGE-SECRET-KEY" in text.upper():
        fail("an age private key appears in the rendered manifests")
    for doc in docs:
        if doc.get("kind") not in WORKLOADS:
            continue
        for c in containers(pod_template(doc)["spec"]):
            for env in c.get("env", []):
                if SECRETISH.search(env["name"]) and "value" in env:
                    fail(f"{doc['metadata']['name']}/{c['name']}: {env['name']} is a literal, not a secretKeyRef")


def check_workloads(docs: list[dict]) -> None:
    """Cloud placement, pinned images, limits and probes for every pod."""
    for doc in docs:
        if doc.get("kind") not in WORKLOADS:
            continue
        label = f"{doc['kind']}/{doc['metadata']['name']}"
        spec = pod_template(doc)["spec"]
        if spec.get("nodeSelector") != {"site": "cloud"}:
            fail(f"{label}: nodeSelector must be exactly site=cloud, is {spec.get('nodeSelector')}")
        if any(t.get("key") == "site" or t.get("operator") == "Exists" for t in spec.get("tolerations", [])):
            fail(f"{label}: tolerates the on-prem taint")
        if spec.get("affinity"):
            fail(f"{label}: an affinity could move it off the cloud node")
        if spec.get("automountServiceAccountToken") is not False:
            fail(f"{label}: mounts a service account token")
        if spec.get("securityContext", {}).get("runAsNonRoot") is not True:
            fail(f"{label}: runAsNonRoot is not set")
        for c in containers(spec):
            where = f"{label} container {c['name']}"
            image = c.get("image", "")
            last = image.rsplit("/", 1)[-1]
            if "@sha256:" not in image and (":" not in last or last.endswith(":latest")):
                fail(f"{where}: image {image!r} is not pinned")
            res = c.get("resources", {})
            for section in ("requests", "limits"):
                for key in ("cpu", "memory"):
                    if key not in res.get(section, {}):
                        fail(f"{where}: no resources.{section}.{key}")
            if c.get("securityContext", {}).get("allowPrivilegeEscalation") is not False:
                fail(f"{where}: allowPrivilegeEscalation is not false")
            if doc["kind"] in ("Deployment", "StatefulSet") and c in spec.get("containers", []):
                for probe in ("startupProbe", "livenessProbe", "readinessProbe"):
                    if probe not in c:
                        fail(f"{where}: no {probe}")


def check_postgres(docs: list[dict]) -> None:
    sts = by_kind(docs, "StatefulSet").get("postgres")
    if sts is None:
        fail("StatefulSet/postgres was not rendered")
        return
    (c,) = sts["spec"]["template"]["spec"]["containers"]
    if not re.fullmatch(r"postgres:16\.\d+-alpine[\d.]*", c["image"]):
        fail(f"postgres image {c['image']!r} is not a pinned postgres 16 alpine")
    drill = (REPO / "deploy/k3s/restore-drill.sh").read_text()
    match = re.search(r'^readonly POSTGRES_IMAGE="([^"]+)"$', drill, re.MULTILINE)
    if not match or match.group(1) != c["image"]:
        fail(f"restore-drill.sh restores into {match.group(1) if match else None}, the chart runs {c['image']}")
    if memory_bytes(c["resources"]["limits"]["memory"]) != POSTGRES_MEMORY_LIMIT:
        fail(f"postgres memory limit is {c['resources']['limits']['memory']}, expected 1Gi")
    (claim,) = sts["spec"]["volumeClaimTemplates"]
    if claim["spec"]["resources"]["requests"]["storage"] != POSTGRES_STORAGE:
        fail(f"postgres volume is {claim['spec']['resources']['requests']['storage']}, expected 20Gi")
    if claim["spec"].get("storageClassName") != "local-path":
        fail("postgres volume is not on local-path")
    service = by_kind(docs, "Service").get("postgres")
    if service is None or service["spec"].get("type") != "ClusterIP":
        fail("Service/postgres must exist and be ClusterIP")
    bootstrap = by_kind(docs, "ConfigMap").get("postgres-bootstrap", {}).get("data", {})
    sql = bootstrap.get("pg-bootstrap.sql", "")
    for needle in ("CREATE DATABASE chatofy", "CREATE EXTENSION IF NOT EXISTS pg_trgm", "REVOKE CREATE ON SCHEMA public FROM PUBLIC"):
        if needle not in sql:
            fail(f"postgres bootstrap SQL lacks {needle!r}")


# The Redis limits production ran with on compose, carried over unchanged at
# the cutover: a ceiling Redis refuses writes at (noeviction) rather than one
# it evicts live session keys under, well inside the container's limit.
REDIS_FLAGS = {"maxmemory": "256mb", "maxmemory-policy": "noeviction"}


def check_redis(docs: list[dict]) -> None:
    sts = by_kind(docs, "StatefulSet").get("redis")
    if sts is None:
        fail("StatefulSet/redis was not rendered")
        return
    (c,) = sts["spec"]["template"]["spec"]["containers"]
    script = " ".join(c.get("command", []) + c.get("args", []))
    if not re.search(r"--appendonly yes\b", script):
        fail("redis does not run with --appendonly yes")
    if "--requirepass" in script:
        fail("redis takes its password on the command line")
    for flag, want in REDIS_FLAGS.items():
        match = re.search(rf"--{flag} (\S+)", script)
        if not match or match.group(1) != want:
            fail(f"redis --{flag} is {match.group(1) if match else None}, expected {want}")
    if memory_bytes(c["resources"]["limits"]["memory"]) != REDIS_MEMORY_LIMIT:
        fail(f"redis memory limit is {c['resources']['limits']['memory']}, expected 512Mi")
    env = {e["name"]: e for e in c.get("env", [])}
    if "secretKeyRef" not in env.get("REDIS_PASSWORD", {}).get("valueFrom", {}):
        fail("redis password is not read from a Secret")


def check_cloudflared(docs: list[dict], routing: list[dict]) -> None:
    deployment = by_kind(docs, "Deployment").get("cloudflared")
    if deployment is None:
        fail("Deployment/cloudflared was not rendered")
        return
    labels = deployment["spec"]["template"]["metadata"].get("labels", {})
    key, value = CLOUDFLARED_LABEL
    if labels.get(key) != value:
        fail(f"cloudflared pods lack {key}={value}: the routing chart admits only that label to Traefik")
    # The routing chart's kube-system policy: every label it requires of the
    # cloudflared peer must be on these pods, in this namespace.
    policy = by_kind(routing, "NetworkPolicy").get("traefik-web-from-cloudflared")
    if policy is None:
        fail("the routing chart no longer renders traefik-web-from-cloudflared; re-check this coupling")
    else:
        peers = [
            p for rule in policy["spec"]["ingress"] for p in rule.get("from", []) if "podSelector" in p
        ]
        if not peers:
            fail("traefik-web-from-cloudflared admits no pod")
        for peer in peers:
            wanted = peer["podSelector"].get("matchLabels", {})
            if any(labels.get(k) != v for k, v in wanted.items()):
                fail(f"cloudflared pod labels {labels} do not satisfy the routing chart's {wanted}")
            namespace = peer.get("namespaceSelector", {}).get("matchLabels", {}).get("kubernetes.io/metadata.name")
            if namespace != "chatofy":
                fail(f"routing chart admits cloudflared from namespace {namespace}, this chart installs into chatofy")
    if deployment["spec"]["template"]["spec"].get("nodeSelector") != {"site": "cloud"}:
        fail("cloudflared is not pinned to the cloud node, whose pod CIDR Traefik trusts")
    if deployment["spec"].get("replicas", 1) < 1:
        fail("cloudflared has no replicas")
    (c,) = deployment["spec"]["template"]["spec"]["containers"]
    env = {e["name"]: e for e in c.get("env", [])}
    if "secretKeyRef" not in env.get("TUNNEL_TOKEN", {}).get("valueFrom", {}):
        fail("cloudflared's tunnel token is not read from a Secret")


def check_backup(docs: list[dict]) -> None:
    schedule, keep = BACKUP_SCHEDULE
    cron = by_kind(docs, "CronJob").get("pg-backup")
    if cron is None:
        fail("CronJob/pg-backup was not rendered")
        return
    if cron["spec"].get("schedule") != schedule or cron["spec"].get("timeZone") != BACKUP_TIME_ZONE:
        fail(f"backup runs at {cron['spec'].get('schedule')!r} {cron['spec'].get('timeZone')}, expected {schedule!r} {BACKUP_TIME_ZONE}")
    if cron["spec"].get("concurrencyPolicy") != "Forbid":
        fail("two backups may run at once")
    if cron["spec"].get("failedJobsHistoryLimit", 1) < 1:
        fail("a failed backup Job is deleted at once, so nobody can read why it failed")
    template = pod_template(cron)
    if template["metadata"].get("labels", {}).get("chatofy.db-client") != "true":
        fail("the backup pod is not a chatofy.db-client, so Postgres refuses it")
    spec = template["spec"]
    by_name = {c["name"]: c for c in containers(spec)}
    for c in by_name.values():
        if memory_bytes(c["resources"]["limits"]["memory"]) > BACKUP_MEMORY_LIMIT:
            fail(f"backup container {c['name']} may use more than 256Mi")

    dump = " ".join(by_name.get("dump", {}).get("command", []))
    if not re.search(r"pg_dump --format=custom[^|]*\|\s*/tools/age --encrypt --recipient", dump):
        fail("the dump is not piped from pg_dump -Fc straight into age")
    if "pipefail" not in dump:
        fail("the dump pipeline does not fail when pg_dump does")
    fetch = " ".join(by_name.get("fetch-age", {}).get("command", []))
    if "sha256sum -c" not in fetch:
        fail("the age binary is not checked against a pinned digest")

    upload = by_name.get("upload", {})
    env = {e["name"]: e for e in upload.get("env", [])}
    if env.get("BUCKET", {}).get("value") != BACKUP_BUCKET:
        fail(f"backups go to {env.get('BUCKET', {}).get('value')!r}, not the private {BACKUP_BUCKET}")
    if env.get("RCLONE_CONFIG_R2_ACL", {}).get("value") != "private":
        fail("backups are not uploaded with the private ACL")
    if int(env.get("KEEP", {}).get("value", 0)) != keep:
        fail(f"backups keep {env.get('KEEP', {}).get('value')} dumps, expected {keep}")
    for key in ("R2_ACCOUNT_ID", "RCLONE_CONFIG_R2_ACCESS_KEY_ID", "RCLONE_CONFIG_R2_SECRET_ACCESS_KEY"):
        if "secretKeyRef" not in env.get(key, {}).get("valueFrom", {}):
            fail(f"backup {key} is not read from a Secret")
    text = yaml.safe_dump(cron).lower()
    if "public-read" in text or "acl=public" in text or "public_access" in text:
        fail("the backup names a public ACL")


def check_client_policies(docs: list[dict]) -> None:
    """Postgres and Redis each admit exactly one labelled client, on one port."""
    policies = by_kind(docs, "NetworkPolicy")
    expected = {
        "postgres-from-db-clients": ("postgres", 5432, {"chatofy.db-client": "true"}),
        "redis-from-redis-clients": ("redis", 6379, {"chatofy.redis-client": "true"}),
    }
    for name, (target, port, client) in expected.items():
        policy = policies.get(name)
        if policy is None:
            fail(f"NetworkPolicy/{name} was not rendered")
            continue
        if policy["spec"]["podSelector"].get("matchLabels", {}).get("app.kubernetes.io/name") != target:
            fail(f"{name} does not select {target}")
        rules = policy["spec"].get("ingress", [])
        if len(rules) != 1:
            fail(f"{name} has {len(rules)} ingress rules, expected 1")
            continue
        (rule,) = rules
        if [p.get("port") for p in rule.get("ports", [])] != [port]:
            fail(f"{name} opens {rule.get('ports')}, expected {port}")
        peers = rule.get("from", [])
        if peers != [{"podSelector": {"matchLabels": client}}]:
            fail(f"{name} admits {peers}, expected only pods labelled {client} in this namespace")
    cloudflared = policies.get("cloudflared-no-ingress")
    if cloudflared is None or cloudflared["spec"].get("ingress"):
        fail("cloudflared must accept no ingress")


def check_no_onprem_db_client() -> None:
    """realtime-translate (and anything on-prem) never gets chatofy.db-client."""
    for path in sorted((HERE / "values").glob("*.yaml")):
        values = yaml.safe_load(path.read_text()) or {}
        site = (values.get("nodeSelector") or {}).get("site")
        if site == "onprem" and values.get("dbClient"):
            fail(f"{path.name}: an on-prem service carries chatofy.db-client")


def check_no_mail_sink(docs: list[dict]) -> None:
    """Mail goes through the real relay: no Mailpit, no TLS pair, no CA."""
    for doc in docs:
        name = doc.get("metadata", {}).get("name")
        if name in (MAIL_SINK, MAIL_SINK_TLS_SECRET, MAIL_SINK_CA):
            fail(f"{doc['kind']}/{name} renders; the mail sink was retired with staging")


def main() -> None:
    args = sys.argv[1:]
    if len(args) != 1:
        sys.exit("usage: check-infra-manifests.py <rendered-dir>")
    rendered = load(Path(args[0]))
    for release in (INFRA, ROUTING):
        if release not in rendered:
            sys.exit(f"{release}.yaml is missing from {args[0]}")
    docs = rendered[INFRA]
    check_no_secrets_held(docs)
    check_workloads(docs)
    check_postgres(docs)
    check_redis(docs)
    check_cloudflared(docs, rendered[ROUTING])
    check_backup(docs)
    check_client_policies(docs)
    check_no_onprem_db_client()
    check_no_mail_sink(docs)
    if problems:
        print(f"{len(problems)} problem(s) in the rendered infra chart:")
        for problem in problems:
            print(f"  - {problem}")
        sys.exit(1)
    print(f"rendered infra manifests OK ({len(docs)} objects)")


if __name__ == "__main__":
    main()
