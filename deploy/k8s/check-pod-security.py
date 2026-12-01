#!/usr/bin/env python3
"""Checks rendered manifests against the Pod Security Standards level the
chatofy namespace enforces (deploy/k8s/namespace.yaml).

    deploy/k8s/check-pod-security.py <restricted|baseline> <manifest.yaml>...

The deployer ServiceAccount may create Deployments and Jobs, so the namespace's
Pod Security admission is what stops it from starting a privileged or
host-mounting pod on a node. A chart that drifts past that level would be
refused at install time; this catches it in CI instead, from the same
rendered output helm.yml validates. Only the checks of the two levels that
the charts could plausibly trip are implemented (the Kubernetes Pod Security
Standards, v1.37): host namespaces and ports, privileged, added capabilities,
hostPath and other non-allowed volume types, procMount, sysctls, seccomp,
AppArmor, SELinux, and for restricted also runAsNonRoot, runAsUser 0,
allowPrivilegeEscalation and dropping ALL capabilities.

Exit 0 when every pod template passes; 1 with one line per violation.
"""

import sys

import yaml

POD_KINDS = {
    "Pod": lambda d: d.get("spec"),
    "Deployment": lambda d: d["spec"]["template"].get("spec"),
    "StatefulSet": lambda d: d["spec"]["template"].get("spec"),
    "DaemonSet": lambda d: d["spec"]["template"].get("spec"),
    "ReplicaSet": lambda d: d["spec"]["template"].get("spec"),
    "Job": lambda d: d["spec"]["template"].get("spec"),
    "CronJob": lambda d: d["spec"]["jobTemplate"]["spec"]["template"].get("spec"),
}

# Volume types restricted allows; baseline forbids hostPath only.
RESTRICTED_VOLUMES = {
    "configMap", "csi", "downwardAPI", "emptyDir", "ephemeral",
    "persistentVolumeClaim", "projected", "secret",
}
BASELINE_CAPS = {
    "AUDIT_WRITE", "CHOWN", "DAC_OVERRIDE", "FOWNER", "FSETID", "KILL", "MKNOD",
    "NET_BIND_SERVICE", "SETFCAP", "SETGID", "SETPCAP", "SETUID", "SYS_CHROOT",
}
SAFE_SYSCTLS = {
    "kernel.shm_rmid_forced", "net.ipv4.ip_local_port_range",
    "net.ipv4.ip_unprivileged_port_start", "net.ipv4.tcp_syncookies",
    "net.ipv4.ping_group_range", "net.ipv4.ip_local_reserved_ports",
    "net.ipv4.tcp_keepalive_time", "net.ipv4.tcp_fin_timeout",
    "net.ipv4.tcp_keepalive_intvl", "net.ipv4.tcp_keepalive_probes",
    "net.ipv4.tcp_rmem", "net.ipv4.tcp_wmem",
}
SECCOMP_OK = {"RuntimeDefault", "Localhost"}


def check_pod(spec, level):
    problems = []
    psc = spec.get("securityContext") or {}
    containers = [
        (kind, c)
        for kind in ("initContainers", "containers", "ephemeralContainers")
        for c in spec.get(kind) or []
    ]

    # Baseline.
    for key in ("hostNetwork", "hostPID", "hostIPC"):
        if spec.get(key):
            problems.append(f"{key} is set")
    for vol in spec.get("volumes") or []:
        if "hostPath" in vol:
            problems.append(f"volume {vol.get('name')} is a hostPath")
        elif level == "restricted":
            types = set(vol) - {"name"}
            if not types <= RESTRICTED_VOLUMES:
                problems.append(f"volume {vol.get('name')} has type {sorted(types)}")
    for sysctl in psc.get("sysctls") or []:
        if sysctl.get("name") not in SAFE_SYSCTLS:
            problems.append(f"sysctl {sysctl.get('name')} is not in the safe set")
    for where, sc in [("pod", psc)] + [(c.get("name"), c.get("securityContext") or {}) for _, c in containers]:
        seccomp = (sc.get("seccompProfile") or {}).get("type")
        if seccomp == "Unconfined":
            problems.append(f"{where}: seccompProfile Unconfined")
        apparmor = (sc.get("appArmorProfile") or {}).get("type")
        if apparmor not in (None, "RuntimeDefault", "Localhost"):
            problems.append(f"{where}: appArmorProfile {apparmor}")
        selinux = sc.get("seLinuxOptions") or {}
        if selinux.get("user") or selinux.get("role"):
            problems.append(f"{where}: seLinuxOptions sets user or role")
        if selinux.get("type") not in (None, "", "container_t", "container_init_t", "container_kvm_t", "container_engine_t"):
            problems.append(f"{where}: seLinuxOptions type {selinux.get('type')}")
    for _, c in containers:
        name = c.get("name")
        sc = c.get("securityContext") or {}
        if sc.get("privileged"):
            problems.append(f"{name}: privileged")
        if sc.get("procMount") not in (None, "Default"):
            problems.append(f"{name}: procMount {sc.get('procMount')}")
        added = set((sc.get("capabilities") or {}).get("add") or [])
        for port in c.get("ports") or []:
            if port.get("hostPort"):
                problems.append(f"{name}: hostPort {port['hostPort']}")
        if level == "baseline":
            if added - BASELINE_CAPS:
                problems.append(f"{name}: adds capabilities {sorted(added - BASELINE_CAPS)}")
            continue

        # Restricted.
        if added - {"NET_BIND_SERVICE"}:
            problems.append(f"{name}: adds capabilities {sorted(added - {'NET_BIND_SERVICE'})}")
        if "ALL" not in ((sc.get("capabilities") or {}).get("drop") or []):
            problems.append(f"{name}: does not drop ALL capabilities")
        if sc.get("allowPrivilegeEscalation") is not False:
            problems.append(f"{name}: allowPrivilegeEscalation is not false")
        non_root = sc.get("runAsNonRoot", psc.get("runAsNonRoot"))
        if non_root is not True:
            problems.append(f"{name}: runAsNonRoot is not true")
        if sc.get("runAsUser", psc.get("runAsUser")) == 0:
            problems.append(f"{name}: runAsUser 0")
        seccomp = (sc.get("seccompProfile") or psc.get("seccompProfile") or {}).get("type")
        if seccomp not in SECCOMP_OK:
            problems.append(f"{name}: seccompProfile is {seccomp or 'unset'}, needs RuntimeDefault or Localhost")
    if level == "restricted" and psc.get("runAsUser") == 0:
        problems.append("pod: runAsUser 0")
    return problems


def main(argv):
    if len(argv) < 3 or argv[1] not in ("restricted", "baseline"):
        print(__doc__.strip().splitlines()[3].strip(), file=sys.stderr)
        return 2
    level = argv[1]
    failures = 0
    pods = 0
    for path in argv[2:]:
        with open(path, encoding="utf-8") as f:
            for doc in yaml.safe_load_all(f):
                if not isinstance(doc, dict) or doc.get("kind") not in POD_KINDS:
                    continue
                spec = POD_KINDS[doc["kind"]](doc)
                if spec is None:
                    continue
                pods += 1
                ident = f"{path}: {doc['kind']}/{doc.get('metadata', {}).get('name')}"
                for problem in check_pod(spec, level):
                    print(f"FAIL {level}: {ident}: {problem}")
                    failures += 1
    if pods == 0:
        print("no pod templates found in the given files", file=sys.stderr)
        return 1
    if failures:
        return 1
    print(f"ok: {pods} pod templates meet Pod Security {level}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
