# 0007. Flows run on pg-boss, resume from the failed step, explicit services, Svelte monitor

- Status: Accepted, amended by [0008](0008-flows-passed-to-flow-no-resume.md)
- Date: 2026-10-19
- Commit: this commit
- Amends: [0003](0003-retries-timeouts-error-reporting.md), [0006](0006-flow-per-scrapme-oop-no-templates.md)

## Context
- scrapme is to be published and used from other apps. It read its settings from the environment (`FLOW_*`,
  `COUCHDB_*`…); a library must not — the app knows where its services are.
- A run lived only inside `scrapme.run()`: a crash, a deploy or an outage of a target site longer than the step
  retries lost it. The owner wants `.flow()` to only schedule, flows retried later and resumed where they stopped,
  a dead letter queue, monitoring of what runs and what failed, and no home-made retry/timeout machinery where a
  library already does it.
- Queueing every command as its own job was considered and rejected by the owner as too complicated: only the flow
  is a job; commands keep in-process retries and timeouts and fail the flow when they give up.

## Decision
- **Scrapme.create({ flows, container?, postgres, couch, queue?, monitor?, scrapAnything?, mail?, lighty?, defaults?,
  logLevel? })** — explicit connection data, validated by `ConfigBuilder` (zod). `postgres` and `couch` are required;
  the others only for the commands that use them (`NOT_CONFIGURED` otherwise). No environment variables in `src/`;
  the examples read `.env` in `examples/example-services.ts`. Several flows per Scrapme (`FlowCatalog`, unique names).
- **pg-boss 10** (`PgBossFlowQueue`): one job per run (job id = run id, UUIDv7), `retryLimit` / `retryDelay` /
  `retryBackoff` / `expireInSeconds` per flow (defaults in `queue`), a dead letter queue. `start()` connects and
  starts workers, `flow()` schedules, `stop()` drains.
- **CouchDB keeps the run:** `run:<id>` (status, current step, steps with every attempt, every flow attempt),
  `output:<id>:<step>` (full outputs) and `error:<id>:<step>:<flowAttempt>.<attempt>`. `FlowJobProcessor` resumes at
  the first step not succeeded, with the state rebuilt from the input and the stored outputs.
- **Commands:** retries (default 3) and timeout per command inside a flow attempt (`CommandExecutor`, as before);
  the job's signal (expiry, shutdown) aborts them. Permanent errors dead-letter the run at once.
- **Monitor:** `MonitorServer` (node:http) serves a JSON API over the run documents and queue stats, and the Svelte 5
  dashboard (`dashboard/`, built by Vite into `dashboard/dist`, shipped in the package).
- Removed: `run` / `runOrThrow`, `FlowRunner`, config from env (`config-loader`, `.env` schema), `saveRuns` / noop run
  store, the built-in `scrapeFlow`, the retry-demo example. New: `resume-demo` example, `npm run test:integration`
  (the resume on a real pg-boss).
- Package: `scrapme-flow`, MIT, `files` = `dist/src`, `dashboard/dist`.

## Consequences
- A run survives crashes and long outages and never repeats a finished step; its whole history is in CouchDB and on
  the dashboard.
- Postgres is a new hard dependency (docker compose: port 5434).
- A step that fails after a side effect repeats it on resume — such steps must be idempotent.
- Tests use `InMemoryFlowQueue`, which emulates pg-boss retries and the dead letter queue; only the integration test
  and the self test touch real pg-boss.
