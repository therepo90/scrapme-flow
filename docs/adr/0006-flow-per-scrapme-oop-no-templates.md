# 0006. One flow per Scrapme, `new Flow`, plain JS instead of templates, everything a class

- Status: Accepted, amended by [0007](0007-pg-boss-flows-resume-monitor.md)
- Date: 2026-10-19
- Commit: this commit
- Amends: [0005](0005-flows-in-typescript-app-container.md)

## Context
The owner reviewed 0005: the flow should be given to `Scrapme.create()`; no `close()`; no string template system
(`"doc:{report.symbol}"`) — concatenate in JS; a step's key optional, defaulting to the command's name; OOP everywhere
(no free functions such as `defineFlow`, `serializeError`, `preview`); no test files in `examples/`.

## Decision
- `Scrapme.create({ container, flow })` → `run(input)` / `runOrThrow(input)`. `scrape()` and `close()` are gone:
  `scrapeFlow` is an ordinary exported flow; nothing needs closing (reports are flushed after a failed run, the
  Lighty client's timer is unref'd, SMTP and HTTP connect per use).
- Flows are `new Flow({...})` (the constructor validates). A field is `{ from }`, `{ value }` or a function of the
  state (`(s) => 'doc:' + s.report.symbol`); `Template` is removed. `key` defaults to the command's class name.
- Helpers became static methods of classes: `FlowErrors.isRetryable/serialize`, `Preview.of`, `Timing.sleep/withTimeout`,
  `Text.normalizeSpace`, `Urls.withoutTrailingSlash`, `ConfigSchema.env`; test helpers `TestConfig`, `TestScrapme`,
  `TestContext`. `Commands.from` → `new FunctionCommand(...)`.
- `examples/` have no tests (and no fixtures); they are run by the self test.

## Consequences
- An app holds one Scrapme per flow it runs; creating one is cheap (a child container).
- Field functions are not checked at load time (they are JS); a function that throws fails its step at once.
- The parser of the biznesradar example is checked only by running the example (self test step 6).
