#!/usr/bin/env bash
# Everything for the examples in one go: stops and starts again scrap-anything (deps + app), sentry-clone
# (LightyErrors: deps + app), scrapme's containers, the monitor (in the background, log: monitor.log), then runs an
# example and leaves the monitor open.
#   ./scripts/up.sh                              restart all + ./scripts/example.sh hello
#   ./scripts/up.sh biznesradar DOM-DEVELOPMENT  restart all + that example
#   ./scripts/up.sh down                         stop all (data is kept)
# Expects the checkouts next to this one: ../scrap-anything, ../sentry-clone.
. "$(dirname "$0")/lib.sh"
MONITOR_PID_FILE=.monitor.pid

stop_monitor() {
  if [ -f "$MONITOR_PID_FILE" ]; then kill "$(cat "$MONITOR_PID_FILE")" 2>/dev/null; rm -f "$MONITOR_PID_FILE"; fi
}

stop_all() {
  step "stopping: monitor, scrap-anything, sentry-clone, scrapme's containers"
  stop_monitor
  (cd "$SCRAP_ANYTHING_DIR" && ./scripts/app.sh stop; ./scripts/deps.sh down)
  (cd "$SENTRY_CLONE_DIR" && ./scripts/app.sh stop; ./scripts/deps.sh down)
  ./scripts/deps.sh down
}

if [ "${1:-}" = "down" ]; then stop_all; exit 0; fi
[ -d "$SCRAP_ANYTHING_DIR" ] || { fail "no $SCRAP_ANYTHING_DIR checkout"; exit 1; }
[ -d "$SENTRY_CLONE_DIR" ] || { fail "no $SENTRY_CLONE_DIR checkout"; exit 1; }

stop_all

step "scrap-anything"
(cd "$SCRAP_ANYTHING_DIR" && ./scripts/deps.sh && ./scripts/app.sh --bg) || { fail "scrap-anything did not start"; exit 1; }

step "sentry-clone (LightyErrors)"
(cd "$SENTRY_CLONE_DIR" && ./scripts/deps.sh && ./scripts/app.sh --bg) || { fail "sentry-clone did not start"; exit 1; }

step "scrapme's dependencies"
./scripts/deps.sh || exit 1

step "monitor (background, log: monitor.log)"
./scripts/monitor.sh > monitor.log 2>&1 &
echo $! > "$MONITOR_PID_FILE"
for i in $(seq 1 120); do
  up "$MONITOR_URL/api/overview" && break
  kill -0 "$(cat "$MONITOR_PID_FILE")" 2>/dev/null || { fail "the monitor exited:"; tail -n 20 monitor.log; exit 1; }
  (( i % 10 == 0 )) && info "still waiting for the monitor... ${i}s (it builds the dashboard the first time)"
  sleep 1
done
up "$MONITOR_URL/api/overview" || { fail "monitor not reachable at $MONITOR_URL"; tail -n 20 monitor.log; exit 1; }
ok "monitor: $MONITOR_URL"

[ $# -eq 0 ] && set -- hello
./scripts/example.sh "$@"
rc=$?
info "the monitor keeps running: $MONITOR_URL · run another: ./scripts/example.sh … · stop all: ./scripts/up.sh down"
exit "$rc"
