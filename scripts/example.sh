#!/usr/bin/env bash
# Run an example: it queues its flow, runs it (the example process is the worker) and waits for the result.
# Watch it in the monitor (./scripts/monitor.sh in another terminal, http://localhost:3100).
#   ./scripts/example.sh hello [NAME]                             one step that prints a greeting
#   ./scripts/example.sh biznesradar [SYMBOL | URL] [--yearly]   scrape → cheerio → CouchDB → e-mail
. "$(dirname "$0")/lib.sh"
name=${1:-}; shift || true
case "$name" in
  hello)       entry=examples/hello/hello.main.ts; needs_scraper=0 ;;
  biznesradar) entry=examples/biznesradar/biznesradar.main.ts; needs_scraper=1 ;;
  *) echo "usage: ./scripts/example.sh hello [NAME] | biznesradar [SYMBOL|URL] [--yearly]"; exit 2 ;;
esac
ensure_node >/dev/null
ensure_deps >/dev/null
up "$COUCHDB_URL/_up" || { fail "CouchDB ($COUCHDB_URL) is not running - start the dependencies: ./scripts/deps.sh"; exit 1; }
postgres_up || { fail "Postgres ($POSTGRES_URL) is not running - start the dependencies: ./scripts/deps.sh"; exit 1; }
if [ "$needs_scraper" = 1 ] && ! scrap_anything_up; then
  fail "scrap-anything is not running at $SCRAP_ANYTHING_URL - start it: cd $SCRAP_ANYTHING_DIR && ./scripts/app.sh --bg"; exit 1
fi
step "example $name: $entry $*"
LOG_LEVEL=${LOG_LEVEL:-warn} "${RUN_TS[@]}" "$entry" "$@" 2>&1 | tee "example-$name.log"
rc=${PIPESTATUS[0]}
info "log: example-$name.log · runs: $COUCHDB_PUBLIC_URL/_utils/#database/$COUCHDB_RUNS_DB/_all_docs · mail: $MAIL_UI_URL"
exit "$rc"
