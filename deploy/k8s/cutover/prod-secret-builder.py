#!/usr/bin/env python3
"""Builds the prod cluster Secrets from the compose prod env file. Called by
generate-prod-secrets.sh; see that script for the operator view.

    prod-secret-builder.py build <env-file> <out-dir> <values-dir> [--dry-run]
    prod-secret-builder.py manifest <out-dir> <namespace>
    prod-secret-builder.py check-live <out-dir> <api-container> <web-container>

build
    Reads ONLY the key names listed in CARRIED from the env file (never
    sources it; quotes stripped as compose does). A value compose would
    rewrite is not guessed at: `$` outside single quotes (compose
    interpolates `$VAR` and `${VAR}`, and treats `$$` specially) or a
    backslash inside double quotes (an escape) marks the key unreadable, to
    be set by hand. Prints the names of the env-file keys no Secret carries,
    so a key that should have gone somewhere is seen. Generates the internal
    credentials, and writes one KEY=VALUE file per Secret into <out-dir>
    (mode 0600), plus db-roles.env (the four role passwords split-database.sh
    reads) and pgpass (for a port-forward to the cluster Postgres).
    Generated values already in <out-dir>/generated.env are reused, so a
    second run never rotates a password a database was already built with.
    Checks every key the chart marks required (secretEnv in
    <values-dir>/<svc>.yaml, and in <values-dir>/prod/<svc>.yaml when present)
    is produced. Prints key names with set/missing only.

manifest
    Prints a v1 List of the Secrets in <out-dir>, for `kubectl create -f -`.
    Values reach kubectl through the pipe only.

check-live
    Proves each carried value equals what compose prod actually runs with:
    compares the sha256 of every carried key in <out-dir> with the sha256 of
    `docker exec <container> printenv <KEY>` (web-env keys against the web
    container, the rest against the api container). Prints key names with
    same/DIFFERENT/absent, never a value or a hash; exit 1 on any DIFFERENT.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
from pathlib import Path

LLM = ["AI_TRANSLATION_PROVIDER", "AI_SUMMARIZATION_PROVIDER", "COMMAND_CODE_API_KEY",
       "OPENAI_COMPATIBLE_API_KEY", "GEMINI_API_KEY"]
SMTP = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"]
R2 = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_BASE_URL"]

# Carried over unchanged from compose prod, per Secret (deploy/helm/README.md,
# "Secrets"). The signing pair goes to identity's own Secret and nowhere else.
CARRIED: dict[str, list[str]] = {
    "identity-jwt-signing": ["AUTH_JWT_PRIVATE_KEY", "AUTH_JWT_SECRET"],
    "identity-env": ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_MOBILE_IDS", *SMTP, *R2],
    "workspace-env": [*SMTP, *R2, *LLM],
    "billing-env": ["BILLING_CHECKOUT_ALLOWLIST", "POLAR_ACCESS_TOKEN", "POLAR_MODE",
                    "POLAR_PRODUCT_IDS", "POLAR_WEBHOOK_SECRET", "SEPAY_BANK", "SEPAY_BANK_ACCOUNT",
                    "SEPAY_MODE", "SEPAY_ORDER_PREFIX", "SEPAY_WEBHOOK_SECRET"],
    "conference-env": ["CLOUDFLARE_REALTIME_APP_ID", "CLOUDFLARE_REALTIME_APP_SECRET",
                       "CLOUDFLARE_TURN_KEY_ID", "CLOUDFLARE_TURN_KEY_API_TOKEN", *LLM],
    "realtime-translate-env": [*LLM],
    "web-env": ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"],
}
# Without these prod cannot keep its sessions, sign anyone in, send a
# verification or reset mail, or accept a paid order's webhook: refuse.
# SMTP_HOST and SMTP_PORT have schema defaults (env.schema.ts: smtp.gmail.com,
# 465) and compose prod relies on them; the credentials have none, and
# without them MailModule silently falls back to a no-op sender.
MUST_CARRY = {"AUTH_JWT_PRIVATE_KEY", "AUTH_JWT_SECRET", "AUTH_SECRET", "AUTH_GOOGLE_ID",
              "AUTH_GOOGLE_SECRET", "SMTP_USER", "SMTP_PASS", "POLAR_WEBHOOK_SECRET"}

SCHEMA_SERVICES = ["identity", "workspace", "billing", "conference"]
CALLERS = ["workspace", "billing", "conference", "realtime-translate"]
# Which caller tokens each service holds (SPLIT_REQUIREMENTS in
# apps/api/src/libs/common/config/require-split-env.ts): its own, and those of
# every caller it answers.
TOKENS: dict[str, list[str]] = {
    "identity": CALLERS,
    "billing": ["billing", "workspace", "conference", "realtime-translate"],
    "workspace": ["workspace"],
    "conference": ["conference"],
    "realtime-translate": ["realtime-translate"],
}
PG_HOST = "postgres.chatofy.svc.cluster.local:5432"
REDIS_HOST = "redis.chatofy.svc.cluster.local:6379"
# Where a port-forward to the cluster Postgres listens (the runbook's step 5).
PGPASS_PORT = 15432

KEY = re.compile(r"^[A-Z][A-Z0-9_]*$")
LINE = re.compile(r"^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$")


def token_key(caller: str) -> str:
    return "INTERNAL_TOKEN_" + caller.upper().replace("-", "_")


def read_env(path: Path, wanted: set[str]) -> tuple[dict[str, str], set[str], set[str]]:
    """Values of the wanted keys only (last occurrence wins, as with compose).
    Returns (values, keys whose line could not be read safely, every key
    name the file sets)."""
    found: dict[str, str] = {}
    unsafe: set[str] = set()
    names: set[str] = set()
    with path.open(encoding="utf-8") as fh:
        for raw in fh:
            m = LINE.match(raw.rstrip("\n"))
            if not m:
                continue
            names.add(m.group(1))
            if m.group(1) not in wanted:
                continue
            key, v = m.group(1), m.group(2).strip()
            quote = v[:1] if v[:1] in ("'", '"') else ""
            if quote:
                end = v.find(quote, 1)
                if end < 0:  # a value spanning lines: not handled, not guessed
                    found.pop(key, None)
                    unsafe.add(key)
                    continue
                v = v[1:end]
            elif " #" in v:
                v = v.split(" #", 1)[0].rstrip()
            # Single quotes are literal. Anywhere else compose rewrites `$`
            # (interpolation, `$$`), and inside double quotes a backslash
            # (escapes): not handled, not guessed.
            if quote != "'" and ("$" in v or (quote == '"' and "\\" in v)):
                found.pop(key, None)
                unsafe.add(key)
                continue
            unsafe.discard(key)
            found[key] = v
    return found, unsafe, names


def read_kv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            key, sep, value = line.partition("=")
            if sep and KEY.match(key):
                out[key] = value
    return out


def write_kv(path: Path, data: dict[str, str]) -> None:
    for key, value in data.items():
        if "\n" in value or "\r" in value:
            raise SystemExit(f"{key}: a value with a line break cannot go in {path.name}")
    tmp = path.with_suffix(".partial")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.writelines(f"{k}={v}\n" for k, v in data.items())
    os.replace(tmp, path)


def required_keys(values_dir: Path) -> dict[str, set[str]]:
    """secretEnv of each service's values (and its prod overlay): the keys
    whose absence stops the pod, so they must all be produced."""
    try:
        import yaml  # noqa: PLC0415 - only this mode needs it
    except ImportError:
        raise SystemExit("python3 yaml (PyYAML) is required to read the chart values")
    out: dict[str, set[str]] = {}
    for svc in ["identity", "workspace", "billing", "conference", "realtime-translate", "web"]:
        keys: set[str] = set()
        secret = None
        for f in (values_dir / f"{svc}.yaml", values_dir / "prod" / f"{svc}.yaml"):
            if f.exists():
                doc = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
                keys.update(doc.get("secretEnv") or [])
                secret = doc.get("envSecretName") or secret
        if secret:
            out[secret] = keys
    return out


def build(env_file: Path, out_dir: Path, values_dir: Path, dry_run: bool) -> int:
    wanted = {k for keys in CARRIED.values() for k in keys}
    carried, unsafe, names = read_env(env_file, wanted)

    # Generated: alphanumeric, so every value is safe inside a URL's userinfo
    # and in the redis config line the chart writes (A-Z a-z 0-9 . _ ~ + / = -).
    gen_path = out_dir / "generated.env"
    generated = read_kv(gen_path) if not dry_run else {}
    reused = bool(generated)

    def fresh(key: str, nbytes: int = 32) -> str:
        if key not in generated:
            generated[key] = secrets.token_hex(nbytes)
        return generated[key]

    pg_super = fresh("POSTGRES_PASSWORD")
    redis_pw = fresh("REDIS_PASSWORD")
    roles = {svc: fresh(f"{svc.upper()}_SVC_PASSWORD") for svc in SCHEMA_SERVICES}
    tokens = {c: fresh(token_key(c)) for c in CALLERS}
    redis_url = f"redis://:{redis_pw}@{REDIS_HOST}"

    built: dict[str, dict[str, str]] = {name: {} for name in CARRIED}
    built["postgres-superuser"] = {"POSTGRES_PASSWORD": pg_super}
    built["redis-auth"] = {"REDIS_PASSWORD": redis_pw}
    for svc in ["identity", "workspace", "billing", "conference", "realtime-translate"]:
        env = built[f"{svc}-env"]
        if svc in SCHEMA_SERVICES:
            env[f"{svc.upper()}_DATABASE_URL"] = (
                f"postgresql://{svc}_svc:{roles[svc]}@{PG_HOST}/chatofy?schema={svc}")
        env["REDIS_URL"] = redis_url
        for caller in TOKENS[svc]:
            env[token_key(caller)] = tokens[caller]

    failed = False
    for name, keys in CARRIED.items():
        print(name)
        for key in keys:
            if key in unsafe:
                print(f"  {key}: unreadable (multi-line, `$` or a double-quoted escape; set it by hand)")
                failed = failed or key in MUST_CARRY
            elif carried.get(key):
                built[name][key] = carried[key]
                print(f"  {key}: set")
            else:
                print(f"  {key}: missing" + (" (REQUIRED)" if key in MUST_CARRY else ""))
                failed = failed or key in MUST_CARRY
        generated_here = sorted(k for k in built[name] if k not in keys)
        if generated_here:
            print(f"  generated: {', '.join(generated_here)}")
    print("postgres-superuser\n  generated: POSTGRES_PASSWORD")
    print("redis-auth\n  generated: REDIS_PASSWORD")
    # Names only. Compose-only keys (its database and Redis URLs, build
    # arguments) belong here; a key a service reads does not.
    skipped = sorted(names - wanted)
    print(f"not carried ({len(skipped)}): {', '.join(skipped) or '-'}")

    # The staging trap: a mail sink host carried into prod sends every mail
    # nowhere, with no error.
    smtp = carried.get("SMTP_HOST", "")
    if "mailpit" in smtp or ".svc" in smtp or "mail-sink" in smtp:
        print("error: SMTP_HOST points at an in-cluster mail sink, not a real relay", file=sys.stderr)
        failed = True

    for secret, keys in required_keys(values_dir).items():
        lacking = sorted(k for k in keys if not built.get(secret, {}).get(k))
        if lacking:
            print(f"error: {secret} lacks chart-required {', '.join(lacking)}", file=sys.stderr)
            failed = True
    for name, data in built.items():
        if name != "identity-jwt-signing" and {"AUTH_JWT_PRIVATE_KEY", "AUTH_JWT_SECRET"} & data.keys():
            print(f"error: a signing key landed in {name}", file=sys.stderr)
            failed = True

    if failed:
        print("refused: fix the keys above; nothing was written", file=sys.stderr)
        return 1
    if dry_run:
        print("dry run: nothing written")
        return 0

    out_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(out_dir, 0o700)
    write_kv(gen_path, generated)
    for name, data in built.items():
        write_kv(out_dir / f"{name}.env", data)
    write_kv(out_dir / "db-roles.env", {f"{s.upper()}_SVC_PASSWORD": roles[s] for s in SCHEMA_SERVICES})
    pgpass = out_dir / "pgpass"
    fd = os.open(pgpass, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(f"127.0.0.1:{PGPASS_PORT}:*:postgres:{pg_super}\n")
    print(f"written: {len(built)} Secrets to {out_dir} ({'generated values reused' if reused else 'fresh generated values'})")
    return 0


def manifest(out_dir: Path, namespace: str) -> int:
    items = []
    for name in [*CARRIED, "postgres-superuser", "redis-auth"]:
        data = read_kv(out_dir / f"{name}.env")
        if not data:
            print(f"{name}: no {name}.env in {out_dir}; run the build first", file=sys.stderr)
            return 1
        items.append({
            "apiVersion": "v1", "kind": "Secret", "type": "Opaque",
            "metadata": {"name": name, "namespace": namespace,
                         "labels": {"app.kubernetes.io/part-of": "chatofy"}},
            "data": {k: base64.b64encode(v.encode()).decode() for k, v in data.items()},
        })
    json.dump({"apiVersion": "v1", "kind": "List", "items": items}, sys.stdout)
    print(f"manifest: {', '.join(i['metadata']['name'] for i in items)}", file=sys.stderr)
    return 0


def check_live(out_dir: Path, api: str, web: str) -> int:
    """sha256 of each carried value in <out-dir> against the running
    container's environment. Nothing secret is printed or kept."""
    def digest(value: str) -> str:
        return hashlib.sha256(value.encode()).hexdigest()

    # A stopped or misnamed container makes every printenv exit 1 with no
    # output, which would read as "absent" for every key and pass.
    for container in (api, web):
        r = subprocess.run(["docker", "inspect", "-f", "{{.State.Running}}", container],
                           capture_output=True, text=True, check=False)
        if r.stdout.strip() != "true":
            print(f"error: {container} is not running; nothing to compare against", file=sys.stderr)
            return 1

    different = 0
    for name, keys in CARRIED.items():
        data = read_kv(out_dir / f"{name}.env")
        container = web if name == "web-env" else api
        print(f"{name} (against {container})")
        for key in keys:
            if key not in data:
                print(f"  {key}: not built")
                continue
            r = subprocess.run(["docker", "exec", container, "printenv", key],
                               capture_output=True, text=True, check=False)
            if r.returncode == 1 and not r.stdout:
                print(f"  {key}: absent in {container}")
                continue
            if r.returncode != 0:
                print(f"error: docker exec {container} failed: {r.stderr.strip()[:200]}", file=sys.stderr)
                return 1
            # printenv ends the value with one newline of its own.
            live = r.stdout[:-1] if r.stdout.endswith("\n") else r.stdout
            same = digest(live) == digest(data[key])
            print(f"  {key}: {'same' if same else 'DIFFERENT'}")
            different += 0 if same else 1
    if different:
        print(f"refused: {different} value(s) differ from what compose prod runs with", file=sys.stderr)
        return 1
    print("every built value equals the running compose value")
    return 0


def main(argv: list[str]) -> int:
    if len(argv) >= 4 and argv[0] == "build":
        return build(Path(argv[1]), Path(argv[2]), Path(argv[3]), "--dry-run" in argv[4:])
    if len(argv) == 3 and argv[0] == "manifest":
        return manifest(Path(argv[1]), argv[2])
    if len(argv) == 4 and argv[0] == "check-live":
        return check_live(Path(argv[1]), argv[2], argv[3])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
