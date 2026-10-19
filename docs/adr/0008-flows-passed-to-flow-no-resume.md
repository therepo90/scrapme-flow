# 0008. Flows are passed only to `flow()`, one queue per flow, no resume (for now)

- Status: Accepted
- Date: 2026-10-20
- Commit: this commit
- Amends: [0007](0007-pg-boss-flows-resume-monitor.md)

## Context
- 0007 registered every flow in `Scrapme.create({ flows })` (FlowCatalog), resumed a retried flow at the failed step
  (full step outputs and error documents in CouchDB), had a dead letter queue, a resume demo, a quick-scrape example
  and a long-running example process that ran all example flows.
- The owner found it too much code, wants flows passed only to `scrapme.flow()`, the resume dropped for now, and the
  examples cut to hello and biznesradar. The monitor showed an error on the owner's machine.

## Decision
- **No flow registry.** `scrapme.flow(flow, input)` starts the flow's worker in this process on first use (and
  `work(flow)` does only that, for worker-only processes). Each flow has its own pg-boss queue
  (`queue.prefix` + flow name, default `scrapme_`), so a process only gets jobs of flows it knows. Flow names are
  identifiers (letters, digits, `_`, `-`).
- **No resume.** A retried flow attempt runs every step again; the run document keeps the step attempts of all flow
  attempts. Removed: `output:` and `error:` documents, `scrapme.outputs()`, the dead letter queue, queue stats,
  FlowCatalog, `/api/flows`, the integration test, examples resume-demo and quick-scrape, `scripts/scrape.sh`.
- **The monitor only reads CouchDB** and runs on its own: `./scripts/monitor.sh` (`scripts/monitor.ts`); an example
  runs its own flow and the monitor shows it.

## Consequences
- Less code and one way to run a flow. A step with side effects runs again on a flow retry — keep such steps
  idempotent. Resume can come back later on top of the per-step attempt records.
