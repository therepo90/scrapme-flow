# Architecture Decision Records

One file per decision: `NNNN-kebab-case-title.md`, numbered in order, never renumbered.
A superseded ADR stays; set its status to `Superseded by NNNN` and link the new one.
Every commit adds an ADR (see AGENTS.md) — copy `template.md`.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-command-pattern-flows-di.md) | Flows of injectable commands with typed, append-only state | Amended by 0004 |
| [0003](0003-retries-timeouts-error-reporting.md) | Per-step timeouts and retries, errors in CouchDB, reports to LightyErrors | Accepted |
| [0004](0004-flows-in-xml-constants-colocated-tests.md) | Flows in XML, constants for states and codes, tests next to the code | XML part superseded by 0005 |
| [0005](0005-flows-in-typescript-app-container.md) | Flows are TypeScript files; scrapme runs inside the app's container | Amended by 0006 |
| [0006](0006-flow-per-scrapme-oop-no-templates.md) | One flow per Scrapme, `new Flow`, plain JS instead of templates, everything a class | Accepted |
