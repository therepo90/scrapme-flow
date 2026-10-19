#!/usr/bin/env bash
# The monitor app (monitor/, a separate app - see monitor/README.md) against this repo's CouchDB: shows the runs on
# http://localhost:$MONITOR_PORT (3100). Leave it open and run an example in another terminal.
#   ./scripts/monitor.sh          (npm run monitor)
. "$(dirname "$0")/lib.sh"
ensure_node >/dev/null
up "$COUCHDB_URL/_up" || { fail "CouchDB ($COUCHDB_URL) is not running - start the dependencies: ./scripts/deps.sh"; exit 1; }
cd monitor
if [ ! -d node_modules ] || [ package.json -nt node_modules/.package-lock.json ]; then
  info "installing the monitor's npm dependencies..."
  npm install --no-fund --no-audit || { fail "npm install in monitor/ failed (it needs scrapme-flow from npm)"; exit 1; }
fi
if [ ! -f web/dist/index.html ] || [ -n "$(find web/src web/index.html -newer web/dist/index.html 2>/dev/null | head -1)" ]; then
  info "building the dashboard..."; npm run -s build:web || { fail "dashboard build failed: cd monitor && npm run build:web"; exit 1; }
fi
# this repo's .env says where CouchDB is; monitor/.env (if any) may add MONITOR_PASSWORD etc.
COUCHDB_URL=$COUCHDB_URL COUCHDB_USER=$COUCHDB_USER COUCHDB_PASSWORD=$COUCHDB_PASSWORD COUCHDB_PUBLIC_URL=$COUCHDB_PUBLIC_URL \
  PORT=$(envval MONITOR_PORT 3100 ../.env) exec node --env-file-if-exists=.env --import tsx src/index.ts
