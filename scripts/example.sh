#!/usr/bin/env bash
# Run an example flow:
#   ./scripts/example.sh hello [NAME]                             one step that prints a greeting
#   ./scripts/example.sh biznesradar [SYMBOL | URL] [--yearly]   scrape → cheerio → CouchDB → e-mail
#   ./scripts/example.sh retry-demo [--fail]                     retries / timeouts / error reports, no website needed
. "$(dirname "$0")/lib.sh"
name=${1:-}; shift || true
case "$name" in
  hello)       entry=examples/hello/hello.main.ts; needs_scraper=0 ;;
  biznesradar) entry=examples/biznesradar/biznesradar.main.ts; needs_scraper=1 ;;
  retry-demo)  entry=examples/retry-demo/retry-demo.main.ts; needs_scraper=0 ;;
  *) echo "usage: ./scripts/example.sh hello [NAME] | biznesradar [SYMBOL|URL] [--yearly] | retry-demo [--fail]"; exit 2 ;;
esac
ensure_node >/dev/null
ensure_deps >/dev/null
if [ "$needs_scraper" = 1 ] && ! scrap_anything_up; then
  fail "scrap-anything is not running at $SCRAP_ANYTHING_URL - start it: cd $SCRAP_ANYTHING_DIR && ./scripts/app.sh --bg"; exit 1
fi
step "example $name: $entry $*"
"${RUN_TS[@]}" "$entry" "$@" 2>&1 | tee "example-$name.log"
rc=${PIPESTATUS[0]}
info "log: example-$name.log · runs: $COUCHDB_PUBLIC_URL/_utils/#database/$COUCHDB_RUNS_DB/_all_docs · mail: $MAIL_UI_URL"
exit "$rc"
