#!/usr/bin/env bash
# Scrape anything: ./scripts/scrape.sh <url> [-s "css selector"]... [--out dir] [--json]
# Goes through scrap-anything (real browser + proxy; it waits until the page - SPA or not - has rendered),
# saves the HTML to out/, prints the selected elements. Runs the built-in flow src/flows/scrape.flow.xml.
. "$(dirname "$0")/lib.sh"
ensure_node >/dev/null
ensure_deps >/dev/null
scrap_anything_up || { fail "scrap-anything is not running at $SCRAP_ANYTHING_URL - start it: cd $SCRAP_ANYTHING_DIR && ./scripts/app.sh --bg"; exit 1; }
LOG_LEVEL=${LOG_LEVEL:-warn} "${RUN_TS[@]}" examples/quick-scrape/quick-scrape.main.ts "$@"
