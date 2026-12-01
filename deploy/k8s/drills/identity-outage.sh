#!/usr/bin/env bash
# Identity-outage drill on staging: identity scaled to 0.
#
#   deploy/k8s/drills/identity-outage.sh
#
# A signed-in user must see an outage, never a dead session:
#   - GET /auth/me with a valid token answers 503, not 401;
#   - a new /ws/translate upgrade answers 503 (the token check could not run),
#     not 401;
#   - the web keeps the user signed in: /api/auth/session still names them and
#     a signed-in page is served, not a redirect to /login.
# Identity is restored on every exit path (trap) and waited on until Ready,
# then /auth/me must answer 200 again.
set -euo pipefail
# shellcheck source=deploy/k8s/drills/drill-common.sh
source "$(dirname "$0")/drill-common.sh"
[[ $# -eq 0 ]] || drill_die "usage: $0"

drill_require_cluster
trap drill_cleanup EXIT

account="$DRILL_DIR/account.json"
drill_throwaway_account "$account"
auth="$DRILL_DIR/auth-header"
drill_auth_header_file "$account" "$auth"
jar="$DRILL_DIR/web-cookies"

# Signs in to the web through Auth.js's credentials provider, as the login
# form does: fetch a CSRF token, then post the form with it.
web_sign_in() {
  local csrf form="$DRILL_DIR/web-sign-in-form"
  csrf=$(curl -fsS --max-time 20 -c "$jar" -b "$jar" "$STAGING_WEB/api/auth/csrf" | jq -er .csrfToken)
  (umask 077 && jq -nr --arg c "$csrf" --arg e "$(json_field "$account" .email)" \
    --arg p "$(json_field "$account" .password)" \
    '"csrfToken=\($c|@uri)&email=\($e|@uri)&password=\($p|@uri)&callbackUrl=%2Ftranslate&json=true"' >"$form")
  curl -s -o /dev/null --max-time 20 -c "$jar" -b "$jar" \
    -H 'content-type: application/x-www-form-urlencoded' --data "@$form" \
    "$STAGING_WEB/api/auth/callback/credentials"
}
web_session_email() {
  curl -s --max-time 20 -b "$jar" "$STAGING_WEB/api/auth/session" | jq -r '.user.email // "none"'
}
# Status of a signed-in page, without following redirects: 200 means served,
# a 3xx to /login means the web signed the user out.
web_page() {
  curl -s -o /dev/null --max-time 20 -b "$jar" -w '%{http_code} %{redirect_url}' "$STAGING_WEB/translate/one-way"
}
me_status() {
  curl -s -o /dev/null --max-time 20 -H "@$auth" -w '%{http_code}' "$STAGING_API/auth/me"
}

email=$(json_field "$account" .email)
web_sign_in
[[ $(web_session_email) == "$email" ]] || drill_die "web sign-in did not produce a session"
drill_expect "before: GET /auth/me" 200 "$(me_status)"

drill_scale_to_zero identity

drill_expect "identity down: GET /auth/me" 503 "$(me_status)"
drill_expect "identity down: /ws/translate upgrade" 503 "$(drill_ws_upgrade_status /ws/translate "$account")"
drill_expect "identity down: web session still signed in" "$email" "$(web_session_email)"
page=$(web_page)
if [[ $page == 200* ]]; then
  drill_pass "identity down: signed-in page served ($page)"
elif [[ $page == *"/login"* ]]; then
  drill_fail "identity down: signed-in page redirected to sign-in ($page)"
else
  drill_note "identity down: signed-in page answered $page"
fi

drill_restore_all
# Traefik picks the new endpoint up a few seconds after the pod is Ready.
after=000
for _ in $(seq 30); do
  after=$(me_status)
  [[ $after == 200 ]] && break
  sleep 2
done
drill_expect "after: GET /auth/me (within 60 s of Ready)" 200 "$after"
drill_expect "after: web session still signed in" "$email" "$(web_session_email)"

drill_finish
