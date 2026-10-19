#!/usr/bin/env bash
# The monitor UI (scripts/monitor.ts): shows the runs stored in CouchDB on http://localhost:$MONITOR_PORT (3100).
# Leave it open and run an example in another terminal: ./scripts/example.sh hello Ada
#   ./scripts/monitor.sh          (npm run monitor)
. "$(dirname "$0")/lib.sh"
ensure_node >/dev/null
ensure_deps >/dev/null
postgres_up || { fail "Postgres ($POSTGRES_URL) is not running - start the dependencies: ./scripts/deps.sh"; exit 1; }
up "$COUCHDB_URL/_up" || { fail "CouchDB ($COUCHDB_URL) is not running - start the dependencies: ./scripts/deps.sh"; exit 1; }
if [ ! -f dashboard/dist/index.html ] || [ -n "$(find dashboard/src dashboard/index.html -newer dashboard/dist/index.html 2>/dev/null | head -1)" ]; then
  info "building the dashboard..."; npm run -s build:dashboard || { fail "dashboard build failed: npm run build:dashboard"; exit 1; }
fi
LOG_LEVEL=${LOG_LEVEL:-$(envval LOG_LEVEL info)} exec "${RUN_TS[@]}" scripts/monitor.ts
