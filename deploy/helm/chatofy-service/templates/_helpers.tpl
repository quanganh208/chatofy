{{/*
The service name. Required: it names every object and is the label the
routing chart's NetworkPolicies select on.
*/}}
{{- define "chatofy-service.name" -}}
{{- required "name is required: the service this release runs (identity, web, local-stt, ...)" .Values.name -}}
{{- end -}}

{{/* Labels that select this service's pods. Never change on upgrade. */}}
{{- define "chatofy-service.selectorLabels" -}}
app.kubernetes.io/name: {{ include "chatofy-service.name" . }}
app.kubernetes.io/part-of: chatofy
{{- end -}}

{{- define "chatofy-service.labels" -}}
{{ include "chatofy-service.selectorLabels" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}

{{/*
Pod labels: the selector labels plus the client labels the infra chart's
Postgres and Redis NetworkPolicies admit on.
*/}}
{{- define "chatofy-service.podLabels" -}}
{{ include "chatofy-service.selectorLabels" . }}
{{- if .Values.dbClient }}
chatofy.db-client: "true"
{{- end }}
{{- if .Values.redisClient }}
chatofy.redis-client: "true"
{{- end }}
{{- end -}}

{{/*
repository:tag for an image block. The tag is required and may not be
`latest`. Called with (dict "image" <block> "fallbackTag" <tag> "what" <label>).
*/}}
{{- define "chatofy-service.imageRef" -}}
{{- $repo := required (printf "%s.repository is required" .what) .image.repository -}}
{{- $tag := .image.tag | default .fallbackTag | toString -}}
{{- if not $tag -}}
{{- fail (printf "%s.tag is required: pass --set image.tag=<git-sha>" .what) -}}
{{- end -}}
{{- if eq $tag "latest" -}}
{{- fail (printf "%s.tag must pin a commit, not latest" .what) -}}
{{- end -}}
{{- printf "%s:%s" $repo $tag -}}
{{- end -}}

{{/* The env var a service's own database URL lives in: IDENTITY_DATABASE_URL. */}}
{{- define "chatofy-service.databaseUrlKey" -}}
{{- printf "%s_DATABASE_URL" (include "chatofy-service.name" . | upper | replace "-" "_") -}}
{{- end -}}

{{/* Container hardening shared by the service and its migrate job. */}}
{{- define "chatofy-service.containerSecurityContext" -}}
allowPrivilegeEscalation: false
capabilities:
  drop: ["ALL"]
{{- end -}}

{{- define "chatofy-service.podSecurityContext" -}}
runAsNonRoot: true
runAsUser: {{ .Values.runAsUser }}
runAsGroup: {{ .Values.runAsGroup }}
seccompProfile:
  type: RuntimeDefault
{{- end -}}
