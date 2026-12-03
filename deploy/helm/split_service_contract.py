"""What each split service must be given, read from the API's own source.

The split entrypoints refuse to boot unless `requireSplitEnv` is satisfied
(apps/api/src/libs/common/config/require-split-env.ts), and the internal API
admits only the callers listed in
apps/api/src/libs/internal-http/internal-route-allowlist.ts. The charts have
to agree with both. Reading the tables from the TypeScript, rather than
copying them here, keeps the check honest when a table changes. The parse is
deliberately narrow: if the source stops looking the way it does today, it
raises instead of guessing, and the check fails until this is updated.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

REQUIRE_SPLIT_ENV = "apps/api/src/libs/common/config/require-split-env.ts"
ROUTE_ALLOWLIST = "apps/api/src/libs/internal-http/internal-route-allowlist.ts"

# Checks in requireSplitEnv's body rather than its table. Each is mirrored here
# and tied to a message the function throws, so removing one there fails here.
BODY_RULES = {
    "SERVICE_NAME must be": "SERVICE_NAME",
    "EVENT_TRANSPORT must be redis-stream": "EVENT_TRANSPORT",
    "AUTH_JWT_PRIVATE_KEY must be set": "AUTH_JWT_PRIVATE_KEY",
    "AUTH_JWT_SECRET must be set": "AUTH_JWT_SECRET",
}


class SourceChanged(Exception):
    """The TypeScript no longer has the shape this parser reads."""


@dataclass(frozen=True)
class SplitRequirement:
    service: str
    # (selection key, base-URL key) pairs; the selection must be `http`.
    http: tuple[tuple[str, str], ...]
    # INTERNAL_TOKEN_* keys, exactly: the service's own and its callers'.
    tokens: frozenset[str]
    # <SVC>_DATABASE_URL, or None for a service that owns no schema.
    database_key: str | None


def token_key(caller: str) -> str:
    """internalTokenEnvKey: INTERNAL_TOKEN_<CALLER>."""
    return "INTERNAL_TOKEN_" + caller.upper().replace("-", "_")


def _strings(text: str) -> list[str]:
    return re.findall(r"'([^']+)'", text)


def _one(pattern: str, text: str, what: str, flags: int = 0) -> re.Match[str]:
    match = re.search(pattern, text, flags)
    if match is None:
        raise SourceChanged(f"cannot find {what}")
    return match


def internal_callers(repo: Path) -> list[str]:
    source = (repo / ROUTE_ALLOWLIST).read_text()
    body = _one(r"export const INTERNAL_CALLERS = \[([^\]]*)\] as const", source, "INTERNAL_CALLERS")
    callers = _strings(body.group(1))
    if not callers:
        raise SourceChanged("INTERNAL_CALLERS is empty")
    return callers


def internal_route_callers(repo: Path) -> dict[str, set[str]]:
    """Answering service -> every caller any of its internal routes admits."""
    source = (repo / ROUTE_ALLOWLIST).read_text()
    routes = re.findall(r"prefix: '(/internal/([a-z-]+)/[^']*)',\s*callers: \[([^\]]*)\]", source)
    if not routes:
        raise SourceChanged("cannot find INTERNAL_ROUTES entries")
    by_service: dict[str, set[str]] = {}
    for _prefix, service, callers in routes:
        by_service.setdefault(service, set()).update(_strings(callers))
    return by_service


def split_requirements(repo: Path) -> dict[str, SplitRequirement]:
    source = (repo / REQUIRE_SPLIT_ENV).read_text()
    for message in BODY_RULES:
        if message not in source:
            raise SourceChanged(f"requireSplitEnv no longer says {message!r}")

    http_consts = {
        name: (key, url)
        for name, key, url in re.findall(
            r"const (\w+) = \{\s*key: '([^']+)',\s*url: '([^']+)',?\s*\} as const", source
        )
    }
    callers = internal_callers(repo)
    token_lists = {"ANSWERS_ALL": callers}
    if not re.search(r"const ANSWERS_ALL: readonly InternalCaller\[\] = INTERNAL_CALLERS;", source):
        raise SourceChanged("ANSWERS_ALL is no longer INTERNAL_CALLERS")

    table = _one(
        r"export const SPLIT_REQUIREMENTS: Record<SplitService, SplitRequirements> = \{(.*?)\n\};",
        source,
        "SPLIT_REQUIREMENTS",
        re.S,
    ).group(1)
    services = _strings(_one(r"export const SPLIT_SERVICES = \[([^\]]*)\]", source, "SPLIT_SERVICES").group(1))

    result: dict[str, SplitRequirement] = {}
    for raw_name, body in re.findall(r"('?[\w-]+'?): \{([^{}]*)\}", table):
        name = raw_name.strip("'")
        http_names = re.findall(r"\w+", _one(r"http: \[([^\]]*)\]", body, f"{name}.http").group(1))
        unknown = [n for n in http_names if n not in http_consts]
        if unknown:
            raise SourceChanged(f"{name}.http names unknown constants {unknown}")
        tokens_raw = _one(r"tokens: (\w+|\[[^\]]*\])", body, f"{name}.tokens").group(1)
        if tokens_raw.startswith("["):
            token_callers = _strings(tokens_raw)
        elif tokens_raw in token_lists:
            token_callers = token_lists[tokens_raw]
        else:
            raise SourceChanged(f"{name}.tokens is {tokens_raw}")
        database = re.search(r"database: '([\w-]+)'", body)
        result[name] = SplitRequirement(
            service=name,
            http=tuple(http_consts[n] for n in http_names),
            tokens=frozenset(token_key(c) for c in token_callers),
            database_key=f"{database.group(1).upper()}_DATABASE_URL" if database else None,
        )
    if sorted(result) != sorted(services):
        raise SourceChanged(f"SPLIT_REQUIREMENTS covers {sorted(result)}, SPLIT_SERVICES is {sorted(services)}")
    return result
