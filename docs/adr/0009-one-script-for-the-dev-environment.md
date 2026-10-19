# 0009. One script restarts the whole dev environment

- Status: Accepted
- Date: 2026-10-20
- Commit: this commit

## Context
- Running an example needed four projects' worth of commands (scrap-anything, sentry-clone, scrapme's containers,
  the monitor) in the right order, in several terminals.

## Decision
- `./scripts/up.sh [example args]` stops and starts scrap-anything and sentry-clone (their own `deps.sh` + `app.sh
  --bg`), scrapme's containers, the monitor in the background (`monitor.log`, pid in `.monitor.pid`) and runs an
  example (hello by default). `./scripts/up.sh down` stops all of it. It expects the sibling checkouts
  `../scrap-anything` and `../sentry-clone`.

## Consequences
- One command for a working setup; restarting always starts from a clean state. The monitor keeps running after the
  example, so more examples can be run with `./scripts/example.sh`.
