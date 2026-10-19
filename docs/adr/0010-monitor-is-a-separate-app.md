# 0010. The monitor is a separate app, deployable on CapRover

- Status: Accepted
- Date: 2026-10-20
- Commit: this commit
- Amends: [0007](0007-pg-boss-flows-resume-monitor.md)

## Context
- The monitor (JSON API + Svelte dashboard) was part of the library (`monitor` option, `MonitorServer`,
  `dashboard/dist` in the package). The owner wants two separate things: the npm library for flows, and a monitoring
  app (back end + front end) deployable on CapRover like sentry-clone.

## Decision
- **Library `scrapme-flow` 0.2.0** has no monitor: no `monitor` option, no `monitorUrl`, no dashboard, no Svelte/Vite.
  New subpath export **`scrapme-flow/models`** (`src/models.ts`): run document types, status constants, `DOC_TYPE`,
  `RunDocIds` (incl. `isRunDoc`) — no Node-only imports, so a browser bundle can use it.
- **`monitor/`** is its own app (private package `scrapme-monitor`): reads its settings from the environment
  (`MonitorConfigLoader`, zod), reads run documents over CouchDB's HTTP API (`CouchRuns`, fetch), serves `/api/*`,
  `/health` and the dashboard (`web/`, Vite → `web/dist`). Basic auth (`MONITOR_USER` / `MONITOR_PASSWORD`) on all but
  `/health`; required when `NODE_ENV=production`. It depends on `scrapme-flow` from npm.
- **CapRover**: `captain-definition` in the repository root points at `monitor/Dockerfile` (multi-stage: tsc + vite,
  then `npm ci --omit=dev`); `.dockerignore` keeps the library out; `npm run deploy` in `monitor/` runs
  `caprover deploy -a scrapme-monitor`. Steps in `monitor/README.md`.
- Locally `./scripts/monitor.sh` runs the monitor app against the repo's CouchDB.

## Consequences
- The library is smaller and has no UI dependencies; the monitor can be deployed and versioned on its own.
- The run document is a contract: a change to it needs a library release before the monitor can use it.
- The monitor installs the whole `scrapme-flow` package (and its dependencies) although it only imports
  `scrapme-flow/models`.
