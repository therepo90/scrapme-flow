# Architecture Decision Records

One file per decision: `NNNN-kebab-case-title.md`, numbered in order, never renumbered.
A superseded ADR stays; set its status to `Superseded by NNNN` and link the new one.
Every commit adds an ADR (see AGENTS.md) — copy `template.md`.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-command-pattern-flows-di.md) | Flows of injectable commands with typed, append-only state | Amended by 0004 |
| [0003](0003-retries-timeouts-error-reporting.md) | Per-step timeouts and retries, errors in CouchDB, reports to LightyErrors | Amended by 0007 |
| [0004](0004-flows-in-xml-constants-colocated-tests.md) | Flows in XML, constants for states and codes, tests next to the code | XML part superseded by 0005 |
| [0005](0005-flows-in-typescript-app-container.md) | Flows are TypeScript files; scrapme runs inside the app's container | Amended by 0006 |
| [0006](0006-flow-per-scrapme-oop-no-templates.md) | One flow per Scrapme, `new Flow`, plain JS instead of templates, everything a class | Amended by 0007 |
| [0007](0007-pg-boss-flows-resume-monitor.md) | Flows run on pg-boss, resume from the failed step, explicit services, Svelte monitor | Amended by 0008 |
| [0008](0008-flows-passed-to-flow-no-resume.md) | Flows passed only to `flow()`, one queue per flow, no resume (for now) | Accepted |
| [0009](0009-one-script-for-the-dev-environment.md) | One script restarts the whole dev environment | Accepted |
| [0010](0010-monitor-is-a-separate-app.md) | The monitor is a separate app, deployable on CapRover | Accepted |
