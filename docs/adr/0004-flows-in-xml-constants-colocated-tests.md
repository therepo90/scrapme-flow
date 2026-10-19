# 0004. Flows in XML, constants for states and codes, tests next to the code

- Status: Accepted; the XML flows, CommandRegistry and flow-copy build are superseded by [0005](0005-flows-in-typescript-app-container.md)
- Date: 2026-10-19
- Commit: this commit
- Amends: [0002](0002-command-pattern-flows-di.md)

## Context
- Flows were TypeScript builders (`Flow.create().step(…, { input: (s) => … })`). The owner wants the steps defined in
  XML, not in `.ts`, and the flow files must be part of the built app.
- scrap-anything dropped every per-job wait/retry option (`waitUntil`, `waitForSelector`, `timeoutMs`, `retryLimit`):
  it now always waits until a page — SPA or not — has rendered (scrap-anything ADR 0017). Its client lost the per-call
  polling options (`signal`, `onStatus`, …) and got `createJob` + `collect` and webhooks.
- Statuses and codes were string literals (`'succeeded'`, `'BAD_INPUT'`) spread over code and tests.
- Tests lived in a separate `test/` tree; several classes with logic had none.
- Parsing used regular expressions where the DOM or the standard library says it better.

## Decision
- **Flows are `*.flow.xml`** (format: `docs/FLOWS.md`), parsed by `FlowXmlParser` with cheerio in XML mode and zod for
  attributes. Step inputs are declarative: `<input from>`, `<field from|value|template>` with dotted names. Every
  reference must point at a param or an earlier step — checked at load time, with file and line.
- **Commands are registered by name** in `CommandRegistry` (built-ins `ScrapePage`, `SaveDocument`, `SendMail`; yours via
  `Scrapme.create({ commands })`). Unknown names fail when the flow is loaded and again before a run starts.
- **Params** (`<param required type default>`) are checked by `FlowParams` before a run: `FlowInputError`, nothing stored.
- **Build:** `npm run build` = tsc + `build/copy-flows.main.ts` (tested `FlowXmlCopier`), so `dist/` has the XML next to
  the compiled code; code finds flows with `new URL('./x.flow.xml', import.meta.url)`. The self test checks it.
- `ScrapePageCommand` uses `client.createJob` + `client.collect` and cancels the server job when its attempt aborts. Its
  input is `{ url, headers?, priority?, allowHttpErrors? }`.
- **Constants:** `RUN_STATUS`, `STEP_STATUS`, `ATTEMPT_OUTCOME`, `ERROR_CODE`, `VALUE_TYPE`, `DOC_TYPE`, `CREATE_RESULT`,
  `LINE_LEVEL`/`LOG_LEVEL`, `BUILTIN_COMMAND`, `FLOW_ELEMENT` (`as const` objects, types derived from them).
- **Tests next to the code** (`thing.ts` → `thing.test.ts`, integration = `*.integration.test.ts`); helpers and fakes in
  `src/testing/` (excluded from the build); fixtures in `fixtures/` next to their parser.
- **DOM and libraries over regexes:** the parser reads the company from `td[itemprop="name"]`, periods by splitting,
  numbers with `Number`; URLs with `URL`; the DSN with `URL`; `.env.example` is read with `util.parseEnv`. Two regexes
  remain, named and commented (identifier rule of step keys, CouchDB's database-name rule).

## Consequences
- Flows are data: no types for the state (`run<S>()` takes the expected shape), and logic that a lambda used to do
  (formatting a mail) is now a command (`ComposeIncomeStatementMail`) — easier to test, one more step.
- `retryIf` on steps is gone (no lambdas in XML); a command decides with `isRetryable`.
- A wrong path or command name fails at load time instead of mid-run.
- Removed config: none; `SCRAP_ANYTHING_*` keep only what the client still takes (request timeout, polling interval,
  wait timeout). `.env.example` is checked against the schema by a test (keys and defaults).
