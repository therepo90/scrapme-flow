# AGENTS.md

Part 1 is how we write code in general (applies to every project of this owner).
Part 2 is specific to **scrapme**.

---

# Part 1 — General guidelines

## Language and runtime
- **TypeScript**, `strict`, ESM, on **Node 26** (pinned in `.nvmrc`, use `nvm use`). Never assume an older Node.
- Relative imports use the `.ts` extension; type-only imports use `import type`.
- Dev runs TypeScript directly with **tsx** (no build step); `tsc` builds `dist/` only for images/deploys.

## Code structure
- **OOP, everywhere.** Everything is a class: services, value objects (`new Flow({...})`), and helpers too — a pure
  helper is a `static` method of a small class (`Text.normalizeSpace`, `Urls.withoutTrailingSlash`), never an exported
  free function, a `const x = () => …` helper or an object of functions. Use TypeScript `private` / `public` /
  `readonly` (parameter properties are fine) — never JavaScript `#private` fields. Entry points (`*.main.ts`) are the
  only top-level scripts.
- **No string mini-languages.** Don't invent template syntaxes (`"id:{report.symbol}"`) or expression strings —
  compute values in plain TypeScript (`(s) => 'id:' + s.report.symbol`).
- **Dependency injection with inversify.** Services are `@injectable()`, dependencies come through the constructor with
  `@inject(TYPES.X)` (tokens in one `types.ts`, wiring in one composition root). No hand-made singletons, no `new` of
  services inside business code. Constructors have **no side effects** (no I/O, timers, connections) — do that in
  `start()` / `init()`. Legacy decorators with explicit tokens; don't depend on `emitDecoratorMetadata`.
- **Types live in `*.models.ts`.** Every `interface` and `type` goes into a `<area>.models.ts` file next to the code that
  owns it. Implementation files only import them. (`as const` value lists that define a type may sit with that type.)
- **Explicit entry points, no mode flags.** An entry point file (`*.main.ts`) decides what runs; never a `ROLE` /
  mode env var that switches behaviour. Prefer one application process unless there is a real need to split.
- Small modules, explicit names, comments explain *why*, not *what*.
- **No hardcoded literals for states and codes.** Statuses, outcomes, event names, kinds, error codes, header names
  are `as const` objects (`RUN_STATUS.SUCCEEDED`, `JOB_STATUS.DONE`, `WEBHOOK_HEADER.SIGNATURE`) with the type derived
  from them; code and tests compare with the constant, never with `'succeeded'`. The string appears once — in the
  constant (and in wire formats/docs).
- **DOM and libraries over regular expressions.** HTML/XML → cheerio selectors and attributes; URLs → `URL`;
  numbers → `Number`/`Intl`; dates → a date API; CLI args → `node:util` `parseArgs`; validation → zod. A regex is the
  last resort for a genuinely textual pattern, kept in a named `static readonly` constant with a comment saying why.
- **Never touch `.git`.** Don't create, delete, move or rewrite `.git` directories or git history (no `git init`,
  `rm -rf .git`, force pushes, history rewrites) unless the owner explicitly asks for that exact action.

## Configuration
- All configuration is validated with **zod** at startup into a typed, frozen config object; invalid config stops the
  process with a clear message. Only the config loader reads the environment.
- **No hardcoding.** URLs, hosts, ports, timeouts, limits, sizes, retry counts, folders → config with a default in the
  schema, documented in `.env.example`. Fixed protocol values are named `static readonly` constants.
- **Secrets only in `.env`** (git-ignored) — never in code, logs, tests, commits. Mask them in logs.
- **Don't copy data into config that can be fetched.** If a service provides it (e.g. proxy lists), call its API every
  time it is needed; `.env` only holds how to reach the service and shared credentials.

## Libraries
- HTTP client: **got** (never axios). Validation: **zod**. DI: **inversify**. UUIDs: **uuid** (`validate`, never hand-written regexes).
- Browser automation: **patchright** (never plain playwright/puppeteer). User agents: **user-agents**.
- HTML parsing: **cheerio**. E-mail: **nodemailer** (Mailpit in dev). Error reports: **lighty-errors-client** (LightyErrors).
- Write operations of an HTTP API are protected by a secret from env (`Authorization: Bearer …`, 401 otherwise);
  which routes is configurable. Read-only views/dashboards may stay open when the owner says so.
- Prefer a well-known library over hand-written parsing/validation.
- Add a dependency only when it clearly pays off; prefer the standard library.

## Dev workflow and scripts
- Scripts are **bash** (the owner uses Git Bash on Windows) — never `.bat` / PowerShell.
- Split scripts by responsibility: **1) dependencies** (docker) · **2) the app** (host) · **3) a client** that calls the
  app over HTTP · plus a **self test** that runs all three.
- Scripts **narrate what they do** (numbered steps, ✔/✘, where to look next) and also log to a file.
- **Find docker on Windows.** Git Bash often doesn't have Docker Desktop's folder on PATH; scripts call
  `ensure_docker` (lib.sh) before any `docker` command — it looks in the usual install folders and says what to do.
- **Dependencies in docker, the app on the host.** Don't rebuild app images in the dev loop. Mind networking: on the
  host the app reaches containers via `localhost:<published port>`; inside compose via service names.
- Every datastore gets a **web UI** reachable from the browser — built into the app or into the datastore itself
  (no extra containers just for UIs) — and the app gets a dashboard for its own state plus a `/metrics` endpoint.
- Use published host ports that don't clash with locally installed services (e.g. Postgres on 5433), and make
  scripts detect port conflicts and leftover containers.
- Long-running processes write a pid file so scripts can stop them; use `taskkill` on Windows.
- Never auto-restart (watch mode) a process that runs jobs unless explicitly in a dev mode; never run `npm install`
  from a script while the app may be running. APIs log every request (method, path, status, ms).

## Tests
- **`node:test` + `node:assert/strict`**, run through tsx. No Jest/Vitest/Mocha/Sinon — the standard library is enough
  (`describe`/`it`, `before`/`after`, `mock.fn`, `mock.timers`).
- **Next to the code.** Every class with logic has its test in the **same folder, same name + `.test.ts`**:
  `src/flow/flow-validator.ts` → `src/flow/flow-validator.test.ts`. No separate `test/` tree.
  **`examples/` have no test files** — they are documentation to read and run, not code to maintain.
  Pure data files (`*.models.ts`, tokens, re-exporting `index.ts`) need no test.
- **Easy to run:** `npm test` runs everything; one file: `npm run test:file -- path/to/thing.test.ts`
  (also `node --import tsx --test path/to/thing.test.ts`). Tests never need docker, the internet or `.env`.
- **Shared helpers** (fakes, builders, `TestConfig.create()`) live in `src/testing/` — test code, excluded from the build.
  **Fixtures** (real captured responses, trimmed) live next to the code that parses them in `fixtures/` with a
  `README.md` saying source URL, capture date and what was trimmed. Never edit fixture values by hand.
- **Levels:** *unit* (one class, fakes for its dependencies, milliseconds) is the default; *integration* (several real
  classes wired by the real DI container, external HTTP replaced by a local `node:http` fake on port 0, datastores by
  in-memory fakes) is named `<thing>.integration.test.ts`; *e2e* (docker deps, running apps) only through the self test.
  A test that needs something optional (a browser) uses `it(..., { skip: '<reason>' })` instead of failing.
- **Names:** `describe('<ClassName>')` → `describe('<method or scenario>')` → `it('<does what> [when <condition>]')`,
  plain English, about behaviour, not implementation.
- **Shape:** Arrange / Act / Assert separated by a blank line; one behaviour per `it`; assert outcomes (return value,
  thrown error class + `code`/`retryable`, recorded HTTP requests, stored documents), never private calls.
  Errors: `await assert.rejects(promise, ErrorClass)` or a predicate. Compare with the code's constants
  (`RUN_STATUS.SUCCEEDED`), not with string literals.
- **Fakes over mocks:** hand-written classes implementing the same interface (`InMemoryDocumentStore`, `FakeMailer`,
  `RecordingErrorReporter`) in `src/testing/`, bound in the container (`rebindSync` / a test builder).
  `mock.fn()` only for callbacks. Never monkey-patch modules or globals.
- **Deterministic:** no real waits over ~50 ms — every delay/timeout/poll interval is configurable, tests pass 1–20 ms
  (or use `mock.timers`); no order dependence (fresh state in `beforeEach`); random ports; close servers and clear
  timers in `after`. Config comes from `TestConfig.create()` (zod defaults + overrides), never from `.env`.
- **What gets a test:** every new class with logic in `src/` → its `.test.ts` next to it; every new public behaviour
  (endpoint, command, client method) → at least one integration test; every bug fix starts with a failing test.
  Parsers are tested on a real captured fixture plus an "unexpected markup" case. `.env.example` is checked by a test
  against the config schema (every setting documented, nothing stale).
- No secrets and no real external sites in tests.

## Commits and decisions
- **Never commit (or push) unless the owner explicitly says so** ("zrób commit"). Make the changes, report them, wait.
- **Every commit adds an ADR** in `docs/adr/NNNN-kebab-title.md` (copy `docs/adr/template.md`, next number, add a row to
  `docs/adr/README.md`): context, decision, consequences. Reverted decisions are marked `Superseded by NNNN` /
  `Amended by NNNN`, never deleted.
- Conventional commit messages (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`) that reference the ADR.

## Before you finish
1. `npm run typecheck` passes.
2. `npm test` passes (and new behaviour has tests, see Tests).
3. The self test passes.
4. `.env.example`, `AGENTS.md` and an ADR are updated.

---

# Part 2 — scrapme

## What it is

A **library** for running scraping flows of commands (command pattern + inversify DI) from any app. A **flow** is a
TypeScript file `*.flow.ts` exporting `new Flow({ name, params, steps })` — JSON-like configuration plus the
command classes (format: `docs/FLOWS.md`). The app passes **its own container and the flow**:
`Scrapme.create({ container, flow })`, then `scrapme.run(input)`. scrapme's container is a child of the app's, with `autobind` — commands are
created without bindings and their `@inject(SomeService)` finds the app's services. A step's input is built from the
**state** (the run input plus the outputs of all previous steps, by step key) as the step's `inputFrom` / `input`
say; its output is added to the state. Every attempt has a **timeout**, failing attempts are **retried** with backoff
while the error is retryable, every failed attempt is **stored** in CouchDB, and a step that finally fails is
**reported** to LightyErrors (sentry-clone) and ends the run. Pages are rendered by **scrap-anything** through
`scrap-anything-client` (npm): `createJob` + `collect` — the server always waits until the page has rendered.

```
app container ◀─parent── scrapme container (autobind) ──▶ FlowRunner.run(flow, input)
  your services                                             │ FlowParams: required / types / defaults
                                                            │ for each step:
x.flow.ts: new Flow({…}) ─▶ FlowValidator                    │   StepInputBuilder: inputFrom / input fields
  steps: [{ command: SomeCommand, input }]                  │   CommandResolver: class ─▶ container.get (autobind)
                                                            │   CommandExecutor: timeout + retries
  ScrapePageCommand ─▶ scrap-anything-client                │     ├─ failed attempt ─▶ FlowRunStore (scrapme_runs)
  SaveDocumentCommand ─▶ CouchDB · SendMailCommand ─▶ SMTP  │     └─ final failure  ─▶ ErrorReporter (Lighty) + flush
                                                            └─ run doc: started / finished
```

Decisions and reasons: `docs/adr/` — read the index before larger changes.

## Stack
Node 26 · TypeScript · inversify 7 + reflect-metadata (peer dependencies: the app and scrapme share one copy) · zod 4 ·
got (CouchDB) · nodemailer · cheerio · lighty-errors-client · scrap-anything-client (npm) · tsx · node:test.
Dependencies in docker: Mailpit (and CouchDB only when none is running — scrap-anything's is reused).

## Commands

```bash
nvm use
./scripts/deps.sh                   # 1) CouchDB, Mailpit (reuse or start), scrap-anything + secret, LightyErrors  (npm run deps:up)
./scripts/example.sh hello [NAME]   # the smallest flow: one command printing a greeting                 (npm run example:hello)
./scripts/scrape.sh <url> [-s css]  # scrape anything: HTML to out/, selected elements printed            (npm run scrape -- …)
./scripts/example.sh biznesradar [SYMBOL|URL] [--yearly]   # scrape → cheerio → CouchDB → mail
./scripts/example.sh retry-demo [--fail]                    # retries / timeouts / reports, no website needed
npm test                            # every src/**/*.test.ts - no docker, internet or .env (examples have no tests)
npm run test:file -- src/flow/flow-validator.test.ts       # one file
npm run test:integration            # only *.integration.test.ts
npm run typecheck
npm run build                       # dist/ (library + examples; flows are .ts, so they are in it)
./selftest.sh                       # all of the above, narrated, log in selftest.log                    (npm run selftest)
```

UIs: CouchDB Fauxton `http://localhost:5984/_utils` (`scrapme` = results, `scrapme_runs` = runs + errors) ·
Mailpit `http://localhost:8025` · scrap-anything `http://localhost:3000/dashboard` · LightyErrors (its own app).

## Layout

```
src/
  index.ts                     public API + inject/injectable re-exported
  scrapme.ts                   Scrapme: create({ container, flow, env | config }), run, runOrThrow (nothing to close)
  flows/scrape.flow.ts         scrapeFlow: one page through scrap-anything (state.page)
  config/                      config.models.ts, config.schema.ts (zod), config-loader.ts, dsn-check.ts
  di/                          types.ts (TYPES of scrapme's services), container.ts (child of the app container, autobind)
  flow/                        flow.models.ts (RUN_STATUS, STEP_STATUS, ATTEMPT_OUTCOME, ERROR_CODE, VALUE_TYPE; FlowConfig,
                               Command, CommandContext, reports), flow.ts (Flow, FunctionCommand), flow-validator.ts,
                               flow-params.ts, step-input-builder.ts, state-path.ts, command-resolver.ts,
                               command-executor.ts, retry-policy.ts, flow-runner.ts, flow-errors.ts (+ FlowErrors)
  commands/                    ScrapePageCommand, SaveDocumentCommand, SendMailCommand (+ commands.models.ts)
  reporting/                   ErrorReporter: LightyErrorReporter (LIGHTY_DSN) | LogErrorReporter
  storage/                     CouchConnection → CouchDatabase (got), CouchDocumentStore, CouchFlowRunStore | Noop
  mail/                        Mailer: SmtpMailer (nodemailer)
  logging/ util/               Logger (JSON lines, LogSink), Preview, Timing (sleep/withTimeout), Text, Urls
  testing/                     test helpers (not built): TestConfig, TestScrapme, TestContext, fakes,
                               FakeScrapAnything, FakeCouchDb, FakeSmtpServer, FakeLighty
  **/*.test.ts                 next to the class they test
examples/
  hello/                       hello.flow.ts, PrintMessageCommand, ConsolePrinter (an app service), hello.main.ts
  biznesradar/                 biznesradar.flow.ts, IncomeStatementParser (cheerio), ParseIncomeStatement +
                               ComposeIncomeStatementMail commands, IncomeStatementMail, BiznesradarUrls, main
  (no tests in examples/)
  retry-demo/                  retry-demo.flow.ts, retry-demo.commands.ts, retry-demo.main.ts
  quick-scrape/                quick-scrape.main.ts (scripts/scrape.sh)
scripts/                       lib.sh, deps.sh, scrape.sh, example.sh · selftest.sh · docker-compose.yml
docs/                          FLOWS.md (the flow format), adr/
```

## Writing a command and a flow

```ts
@injectable()
export class FetchRatesCommand implements Command<{ currency: string }, Rates> {
  public readonly options = { retries: 3, timeoutMs: 20_000 };           // defaults; the step may override
  public constructor(@inject(RatesApi) private readonly api: RatesApi) {} // a class from the app (or bound there)
  public async execute(input: { currency: string }, ctx: CommandContext): Promise<Rates> {
    ctx.logger.info('fetching', { currency: input.currency });          // run/flow/step/attempt already set
    return this.api.get(input.currency, { signal: ctx.signal });         // honour ctx.signal (timeout / cancel)
  }
  public isRetryable(err: unknown) { return !(err instanceof RatesApiAuthError); } // optional
}

// rates.flow.ts
export const ratesFlow = new Flow({
  name: 'rates',
  params: { currency: { required: true } },
  steps: [{ key: 'rates', command: FetchRatesCommand, retries: 5, input: { currency: { from: 'currency' } } }],
});

// the app
const rates = await Scrapme.create({ container: appContainer, flow: ratesFlow }).runOrThrow({ currency: 'EUR' });
```
`key` is optional (default: the command's class name). Throw `PermanentError` (with a code constant) for what a retry
cannot fix. A command in `src/` gets its `.test.ts` next to it.

## Invariants — keep these true
1. **Library, not app.** No process hooks, no console patching, no `process.exit` in `src/` (the Lighty client is never
   `install()`ed; FlowRunner flushes it after a failed run, `Scrapme.close()` closes it). Entry points live in `examples/`.
2. **Flows are `*.flow.ts` files exporting `new Flow({...})`** — configuration plus, where a value must be computed,
   a small field function in plain JS (`id: (s) => 'doc:' + s.report.symbol`). No template syntax, no XML/JSON flow
   files, nothing loaded from disk at runtime. Real logic belongs in a command. **One Scrapme per flow:**
   `Scrapme.create({ container, flow })`, then `run(input)` / `runOrThrow(input)`. Nothing to close (error reports are
   flushed after a failed run; the Lighty client's timer is unref'd; SMTP/HTTP connect per use).
3. **Commands bind nothing.** They are `@injectable()` classes with `@inject(SomeClass)` (or an app token); scrapme's
   container is a child of the app's with `autobind`. No modules, no registration step. Stateless singletons —
   per-run data goes through input/ctx, never instance fields.
4. **Fail before running:** an invalid config → `FlowDefinitionError` from `new Flow` (import time) or from
   `Scrapme.create` for plain configs; input not matching `params` → `FlowInputError` before anything is stored.
5. **State is append-only:** a step key can't repeat or equal a param; a step gets a frozen copy of the state in
   `ctx.state`; inputs are built as copies (StatePath never mutates).
6. **Precedence of retry/timeout settings:** step settings > `command.options` > `FLOW_*`. Every attempt gets its
   own AbortSignal; on timeout the attempt fails with `CommandTimeoutError` even if the command ignores the signal.
7. **Retry decision:** `command.isRetryable` or `isRetryable()` (PermanentError / `retryable: false` / cancellation are
   final; scrap-anything-client errors carry `retryable`). A missing input value (`MISSING_VALUE`) fails at once.
8. **Errors:** every failed attempt → one `error:<run>:<step>:<attempt>` doc (create-only); a final failure → exactly one
   `ErrorReporter.report` per run; the run doc (`run:<id>`) is written at start and end. Storage/reporting problems are
   logged and never fail a flow.
9. **Stored values are previews** (`FLOW_MAX_STORED_CHARS`): never store full HTML in run/error docs.
10. **One scrape attempt = one scrap-anything job** (`createJob` + `collect`, only `url`/`headers`/`priority` are sent);
    the step timeout (`SCRAPE_STEP_TIMEOUT_MS`) is longer than the client wait (`SCRAP_ANYTHING_WAIT_TIMEOUT_MS`,
    zod-enforced) and an aborted attempt cancels its job on the server.
11. **No literals for states and codes** — compare with `RUN_STATUS`, `STEP_STATUS`, `ATTEMPT_OUTCOME`, `ERROR_CODE`,
    `VALUE_TYPE`, `DOC_TYPE`, `JOB_STATUS`/`RESULT_KIND` (client), the example's `BIZNESRADAR_*` (Part 1).
12. **Relative imports in `src/`, `examples/` use `.js`** (scrapme is a library; its `.d.ts` must work for consumers) —
    tests may use `.ts`. Run TypeScript with `node --import tsx` (`RUN_TS` in lib.sh).

## Checks specific to this project
- `./selftest.sh` ends with `✔ self test succeeded` (it also builds `dist/` and runs the built hello example; the
  examples are checked by running them there, not by tests).
- Touched `flow/`? The validator, input builder, params and runner tests cover the config format, references, state,
  DI through the app container, retries, timeouts, cancellation, storage and reports. New config feature →
  `docs/FLOWS.md` + validator test.
- Touched reporting? The Lighty test must still see exactly one event per failed run.
- `.env.example` changed or a setting added? `config-loader.test.ts` checks keys and defaults against the schema.
