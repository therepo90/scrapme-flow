#!/usr/bin/env bash
# 1) What scrapme talks to. Its own containers (docker-compose.yml, ports that don't clash with scrap-anything or
#    sentry-clone): Postgres :5434 (flow queues), CouchDB :5985 (runs, results), Mailpit :1026 / UI :8026.
#    Then checks scrap-anything (scraping) and LightyErrors (error reports; creates its "scrapme" project and saves
#    LIGHTY_DSN when sentry-clone runs on LIGHTY_URL).
#   ./scripts/deps.sh        start / check
#   ./scripts/deps.sh down   stop scrapme's containers
. "$(dirname "$0")/lib.sh"
ensure_docker || exit 1

if [ "${1:-}" = "down" ]; then
  step "stopping scrapme's containers (postgres, couchdb, mailpit)"; docker compose stop; exit
fi

step "1/3 scrapme's containers: Postgres :5434, CouchDB :5985, Mailpit :1026/:8026"
docker compose up -d --wait --remove-orphans postgres couchdb mailpit || { fail "docker compose failed - see above (a port taken by another container? docker ps)"; exit 1; }
postgres_up && ok "Postgres: $POSTGRES_URL" || { fail "Postgres not reachable at $POSTGRES_URL - is POSTGRES_URL in .env right?"; exit 1; }
wait_http "$COUCHDB_URL/_up" 60 "CouchDB" || { fail "is COUCHDB_URL in .env right?"; exit 1; }
curl -fsS -o /dev/null --max-time 5 -u "$COUCHDB_USER:$COUCHDB_PASSWORD" "$COUCHDB_URL/_session" \
  && ok "CouchDB login OK as $COUCHDB_USER (databases are created on first use)" \
  || { fail "cannot log in to CouchDB with COUCHDB_USER/COUCHDB_PASSWORD from .env"; exit 1; }
wait_http "$MAIL_UI_URL" 30 "Mailpit" || exit 1

step "2/3 scrap-anything ($SCRAP_ANYTHING_URL)"
ensure_scrap_secret
if scrap_anything_up; then
  ok "scrap-anything is up: $(curl -s --max-time 3 "$SCRAP_ANYTHING_URL/health")"
else
  warn "scrap-anything is not running - scraping steps will fail. Start it:"
  info "cd $SCRAP_ANYTHING_DIR && ./scripts/deps.sh && ./scripts/app.sh --bg"
fi

step "3/3 LightyErrors ($LIGHTY_URL) - reports of failed runs"
ensure_lighty_dsn

info "UIs: flow monitor $MONITOR_URL (./scripts/monitor.sh) · CouchDB $COUCHDB_PUBLIC_URL/_utils · Mailpit $MAIL_UI_URL · scrap-anything $SCRAP_ANYTHING_URL/dashboard"
