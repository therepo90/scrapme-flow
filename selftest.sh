#!/usr/bin/env bash
# End-to-end self test, narrated; everything also goes to selftest.log.
#   ./selftest.sh            SKIP_SCRAPE=1 ./selftest.sh   -> no biznesradar run (no scrap-anything needed)
cd "$(dirname "$0")"
. scripts/lib.sh
exec > >(tee selftest.log) 2>&1

started=$(date +%s); rc=0
echo "${B}scrapme self test${N} · $(date)"
info "1) dependencies  2) npm + typecheck  3) tests (no docker/internet)  4) build + the built hello example"
info "5) retry demo (CouchDB)  6) biznesradar example (scrap-anything, CouchDB, Mailpit)  7) summary"

step "1/7 dependencies: CouchDB, Mailpit, scrap-anything, LightyErrors"
./scripts/deps.sh || { fail "dependencies are not ready"; exit 1; }

step "2/7 node + npm dependencies + typecheck"
ensure_node; ensure_deps
if npm run -s typecheck; then ok "types OK"; else fail "typecheck failed"; rc=1; fi

step "3/7 tests: npm test (every *.test.ts next to its class; fake scrap-anything / CouchDB / SMTP / LightyErrors)"
if npm test --silent; then ok "tests OK"; else fail "tests failed - see above"; rc=1; fi

step "4/7 build: tsc → dist/ (library + examples, flows included - they are .ts) and the built hello example runs"
if npm run -s build >/dev/null; then
  ok "dist/ built"
  if out=$(FLOW_SAVE_RUNS=false LOG_LEVEL=error node --env-file-if-exists=.env dist/examples/hello/hello.main.js selftest) && [[ "$out" == *"Hello, selftest!"* ]]; then
    ok "dist/examples/hello prints: Hello, selftest!"
  else fail "the built hello example failed: $out"; rc=1; fi
else fail "build failed (npm run build)"; rc=1; fi

step "5/7 retry demo: flaky + timing out steps, run and errors stored in CouchDB ($COUCHDB_RUNS_DB)"
if LOG_LEVEL=warn ./scripts/example.sh retry-demo >/dev/null; then ok "retry demo succeeded (see example-retry-demo.log)"; else fail "retry demo failed - example-retry-demo.log"; rc=1; fi

step "6/7 biznesradar: scrap-anything → cheerio → CouchDB ($COUCHDB_DB) → e-mail (Mailpit)"
if [ -n "${SKIP_SCRAPE:-}" ]; then warn "skipped (SKIP_SCRAPE=1)"
elif ! scrap_anything_up; then warn "skipped: scrap-anything is not running at $SCRAP_ANYTHING_URL"
elif ./scripts/example.sh biznesradar DOM-DEVELOPMENT; then ok "biznesradar flow succeeded"
else fail "biznesradar flow failed - example-biznesradar.log"; rc=1; fi

step "7/7 summary"
if [ $rc -eq 0 ]; then ok "self test succeeded"; else fail "self test failed"; fi
info "results:  $COUCHDB_PUBLIC_URL/_utils/#database/$COUCHDB_DB/_all_docs"
info "runs:     $COUCHDB_PUBLIC_URL/_utils/#database/$COUCHDB_RUNS_DB/_all_docs"
info "e-mails:  $MAIL_UI_URL"
info "took $(( $(date +%s) - started ))s · full log: selftest.log"
exit $rc
