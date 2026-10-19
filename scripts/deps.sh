#!/usr/bin/env bash
# 1) What scrapme talks to: CouchDB (results, runs, errors), Mailpit (e-mail in dev), scrap-anything (scraping),
#    LightyErrors (error reports, optional). Reuses what is already running (scrap-anything's CouchDB,
#    sentry-clone's Mailpit), starts the missing ones in docker.
#   ./scripts/deps.sh        check / start
#   ./scripts/deps.sh down   stop the containers this project started
. "$(dirname "$0")/lib.sh"

if [ "${1:-}" = "down" ]; then
  step "stopping scrapme's containers (couchdb, mailpit)"; ensure_docker || exit 1; docker compose --profile couchdb stop; exit
fi

step "1/4 CouchDB ($COUCHDB_URL) - results ($COUCHDB_DB), runs and errors ($COUCHDB_RUNS_DB)"
if up "$COUCHDB_URL/_up"; then
  ok "CouchDB already running (e.g. scrap-anything's) - reusing it"
else
  info "not running - starting scrapme's own CouchDB in docker (profile couchdb)"
  ensure_docker || exit 1
  docker compose --profile couchdb up -d --wait couchdb || { fail "docker compose failed - is Docker Desktop running?"; exit 1; }
  wait_http "$COUCHDB_URL/_up" 60 "couchdb" || exit 1
fi
if curl -fsS -o /dev/null --max-time 5 -u "$COUCHDB_USER:$COUCHDB_PASSWORD" "$COUCHDB_URL/_session"; then
  ok "login OK as $COUCHDB_USER (databases are created on first use)"
else
  fail "cannot log in to CouchDB with COUCHDB_USER/COUCHDB_PASSWORD from .env (they must match the running CouchDB)"; exit 1
fi

step "2/4 Mailpit ($MAIL_UI_URL) - catches the e-mails (SMTP $(envval SMTP_HOST localhost):$(envval SMTP_PORT 1025))"
if up "$MAIL_UI_URL"; then
  ok "Mailpit already running (e.g. sentry-clone's) - reusing it"
else
  ensure_docker || exit 1
  docker compose up -d mailpit || { fail "docker compose failed - is Docker Desktop running?"; exit 1; }
  wait_http "$MAIL_UI_URL" 30 "mailpit" || exit 1
fi

step "3/4 scrap-anything ($SCRAP_ANYTHING_URL)"
ensure_scrap_secret
if scrap_anything_up; then
  ok "scrap-anything is up: $(curl -s --max-time 3 "$SCRAP_ANYTHING_URL/health")"
else
  warn "scrap-anything is not running - scraping steps will fail. Start it:"
  info "cd $SCRAP_ANYTHING_DIR && ./scripts/deps.sh && ./scripts/app.sh --bg"
fi

step "4/4 LightyErrors (error reports)"
if [ -n "$(envval LIGHTY_DSN "")" ]; then
  ok "LIGHTY_DSN is set - failed steps are reported there"
else
  warn "LIGHTY_DSN is empty - failed steps are only logged and stored in CouchDB ($COUCHDB_RUNS_DB)"
  info "create a project in LightyErrors (sentry-clone) and copy its DSN into .env; mind that LightyErrors and"
  info "scrap-anything both default to port 3000 - run one of them on another PORT"
fi

info "UIs: CouchDB $COUCHDB_PUBLIC_URL/_utils · Mailpit $MAIL_UI_URL · scrap-anything $SCRAP_ANYTHING_URL/dashboard"
