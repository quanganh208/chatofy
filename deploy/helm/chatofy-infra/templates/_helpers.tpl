{{/*
The one database this cluster holds. pg-bootstrap.sql creates it under the
same name; every <SVC>_DATABASE_URL and the backup point at it.
*/}}
{{- define "chatofy-infra.database" -}}chatofy{{- end -}}

{{/*
Labels for one component. `app.kubernetes.io/name` is what the policies
select on, and for cloudflared it is also what the routing chart's
kube-system policy admits to Traefik's web entrypoint: it must stay
exactly "cloudflared". Called with (dict "name" <component> "root" $).
*/}}
{{- define "chatofy-infra.selectorLabels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: chatofy
{{- end -}}

{{- define "chatofy-infra.labels" -}}
{{ include "chatofy-infra.selectorLabels" . }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .root.Chart.Name .root.Chart.Version }}
{{- end -}}

{{/*
Placement for every pod in this chart: the cloud node, and no toleration of
the on-prem taint. Not configurable on purpose (see values.yaml).
*/}}
{{- define "chatofy-infra.cloudPlacement" -}}
nodeSelector:
  site: cloud
{{- end -}}

{{/*
repository:tag for one entry of .Values.images. The tag is required and may
not be `latest`. Called with (dict "root" $ "image" "<key>").
*/}}
{{- define "chatofy-infra.image" -}}
{{- $image := required (printf "images.%s is required" .image) (index .root.Values.images .image) -}}
{{- $repo := required (printf "images.%s.repository is required" .image) $image.repository -}}
{{- $tag := $image.tag | toString -}}
{{- if not $tag -}}
{{- fail (printf "images.%s.tag is required: pin an exact version" .image) -}}
{{- end -}}
{{- if or (eq $tag "latest") (hasSuffix ":latest" $tag) -}}
{{- fail (printf "images.%s.tag must pin a version, not latest" .image) -}}
{{- end -}}
{{- printf "%s:%s" $repo $tag -}}
{{- end -}}

{{/* Container hardening shared by every container in this chart. */}}
{{- define "chatofy-infra.containerSecurityContext" -}}
allowPrivilegeEscalation: false
capabilities:
  drop: ["ALL"]
{{- end -}}

{{/*
Pod hardening. Called with the uid/gid the image's own user has, so the
entrypoints never need root (postgres 70, redis 999 in the alpine images).
*/}}
{{- define "chatofy-infra.podSecurityContext" -}}
runAsNonRoot: true
runAsUser: {{ .uid }}
runAsGroup: {{ .uid }}
fsGroup: {{ .uid }}
seccompProfile:
  type: RuntimeDefault
{{- end -}}
