# 0002. Flows of injectable commands with typed, append-only state

- Status: Accepted, amended by [0004](0004-flows-in-xml-constants-colocated-tests.md) (flows are XML now, inputs are declarative, commands are registered by name)
- Date: 2026-10-19
- Commit: this commit

## Context
Scraping jobs are chains: render a page, extract data, store it, notify. Each link needs its own services (HTTP
clients, stores, mailers), and should be reusable in other chains and testable alone. scrapme is a library others
build flows with, not an app.

## Decision
- **Command pattern:** a `Command<I, O>` has `execute(input, ctx)` and optional `options` / `isRetryable`. Commands are
  `@injectable()` classes resolved from an inversify container with `autobind` (no registration; their dependencies
  are bound by token). `Commands.from(name, fn)` covers glue without dependencies.
- **Flow = immutable, typed builder** (`Flow.create<In>(name).step(key, Command, options)`). The **state** is the input
  plus every step's output under its key — "the input of a step is the effect of all previous steps". A step gets the
  whole state or what its `input` mapper builds; keys can't repeat (type + runtime). The state type grows with each
  step, so `s.page.html` is checked at compile time.
- **Built-in commands:** `ScrapePageCommand` (scrap-anything), `SaveDocumentCommand` (CouchDB), `SendMailCommand`
  (SMTP). Domain commands (parsers…) live with the flows that use them (`examples/`).
- **Facade** `Scrapme.create({ env | config, configure })` builds config (zod) + container; `run`, `runOrThrow`,
  `scrape(url)` (a one-step flow, so even a quick scrape gets retries, reports and a stored run), `close`.
- Relative imports in `src/` use `.js` (published-library rule, as in lighty-errors-client); scrap-anything-client is a
  `file:` dependency read from its TypeScript source through the `source` export condition.

## Consequences
- Commands are singletons: no per-run fields; everything per run comes through input / ctx.
- Flows that need services in mappers are built with the container (`incomeStatementFlow(container)`).
- Runtime needs `--conditions=source` (scripts set it) until the client is published / built.
