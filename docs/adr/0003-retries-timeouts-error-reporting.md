# 0003. Per-step timeouts and retries, errors stored in CouchDB and reported to LightyErrors

- Status: Accepted, amended by [0007](0007-pg-boss-flows-resume-monitor.md)
- Date: 2026-10-19
- Commit: this commit

## Context
Every step talks to something that fails now and then (scrap-anything queue, target sites, CouchDB, SMTP). Failures
must be retried where it helps, never hang a flow, and be visible afterwards — the owner tracks errors in LightyErrors
(sentry-clone) and keeps data in CouchDB.

## Decision
- **CommandExecutor:** each attempt runs under `withTimeout` with its own AbortSignal (`ctx.signal`), rejecting at the
  deadline even if the command ignores the signal (`CommandTimeoutError`). Retries: exponential backoff with equal
  jitter, capped. Settings: step options > `command.options` > `FLOW_*` env defaults.
- **Retry decision:** `PermanentError`, `retryable: false` (scrap-anything-client errors carry it) and cancellation are
  final; the command may override (`isRetryable`), the step may narrow (`retryIf`). Mapper bugs fail at once.
- **Storage:** `CouchFlowRunStore` writes `run:<id>` at start and end and one create-only `error:<run>:<step>:<attempt>`
  per failed attempt (retried ones too) into `COUCHDB_RUNS_DB`; values are previews (`FLOW_MAX_STORED_CHARS`) so HTML
  never bloats the docs. Store failures are logged, never fail a flow.
- **Reporting:** `LightyErrorReporter` (when `LIGHTY_DSN` is set, else `LogErrorReporter`) sends exactly one event per
  failed run, tagged flow/step/command, with the run log as breadcrumbs, and is flushed right after. The Lighty client
  is not `install()`ed — a library must not patch console or process hooks.
- **Scraping:** one attempt of `ScrapePageCommand` = one scrap-anything job (the server already retries inside it);
  `SCRAPE_STEP_TIMEOUT_MS` > `SCRAP_ANYTHING_WAIT_TIMEOUT_MS` (zod); an aborted wait cancels the server job.

## Consequences
- A long flow can take `attempts × timeout + delays` per step — choose step options consciously.
- A command that ignores `ctx.signal` keeps running in the background after its timeout; commands should pass it on.
