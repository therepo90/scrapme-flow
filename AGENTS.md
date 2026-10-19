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
  timers in `after`. Config comes from `TestConfig` (test values + overrides), never from `.env`.
- **What gets a test:** every new class with logic in `src/` → its `.test.ts` next to it; every new public behaviour
  (endpoint, command, client method) → at least one integration test; every bug fix starts with a failing test.
  Parsers are tested on a real captured fixture plus an "unexpected markup" case. Tests that need a real service
  are `*.integration.test.ts` and skip themselves when its address isn't set.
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

A **library** (npm `scrapme-flow`) for scraping flows of commands (command pattern + inversify DI). A **flow** is a
TypeScript file `*.flow.ts` exporting `new Flow({ name, params, steps, retries?, … })` — JSON-like configuration plus
the command classes (format: `docs/FLOWS.md`). The app passes **its container and the connection data of every
service** — scrapme reads no environment: `Scrapme.create({ container, postgres, couch, scrapAnything?, mail?,
lighty?, queue?, defaults? })`, `await start()`, then `flow(flow, input)` **queues** a run (one **pg-boss**
job on the flow's own queue) and starts that flow's worker in this process. Flows are not registered anywhere else.
The worker runs every step; each step is one command with its own **retries and timeout** (in process). A step that
gives up fails the flow attempt and **pg-boss runs the whole flow again** (delay, backoff, expiry). The run document
in **CouchDB** has the status, every step with its attempts and (shortened) output. The **monitor** is a separate
app in `monitor/` (node:http + Svelte dashboard, deployable on CapRover) that only reads those documents; it uses
`scrapme-flow/models` (types + constants, no Node code) from npm. A run that fails for good is reported once to **LightyErrors**.

```
app: Scrapme.create({ container, postgres, couch, … }) ─▶ ConfigBuilder (zod) ─▶ ContainerBuilder (child of the app's, autobind)
     scrapme.flow(f, input) ─▶ work(f): queue "scrapme_<name>" + worker in this process (once per flow)
                            └▶ FlowScheduler: FlowParams, run:<id> (queued) in CouchDB, job (id = run id) on pg-boss
pg-boss worker ─▶ FlowJobProcessor.process(f, job)
   │ every step from the first: StepInputBuilder ─▶ CommandResolver ─▶ CommandExecutor (retries + timeout, job signal)
   │     ok   ─▶ step output (preview) in run:<id>
   │     fail ─▶ attempts left? RETRYING + throw (pg-boss runs the flow again) · last / permanent? FAILED + ErrorReporter
monitor/ (separate app): CouchRuns ─▶ MonitorApi ─▶ MonitorServer: /api/*, /health, web/dist (Svelte), basic auth
```

Decisions and reasons: `docs/adr/` — read the index before larger changes.

## Stack
Node 26 · TypeScript · inversify 7 + reflect-metadata (peer dependencies) · zod 4 · pg-boss 10 (Postgres) · got
(CouchDB) · nodemailer · cheerio · uuid (v7 run ids) · lighty-errors-client · scrap-anything-client · Svelte 5 + Vite
(only in monitor/) · tsx · node:test.
In docker for dev (own ports, no clash with scrap-anything / sentry-clone): Postgres 5434, CouchDB 5985, Mailpit 1026/8026.

## Commands

```bash
nvm use
./scripts/up.sh [EXAMPLE ARGS…]     # restart all (scrap-anything, sentry-clone, containers, monitor in bg) + an example (npm run up)
./scripts/up.sh down                # stop all of it                                                     (npm run down)
./scripts/deps.sh                   # Postgres, CouchDB, Mailpit (reuse or start), scrap-anything + secret, Lighty  (npm run deps:up)
./scripts/monitor.sh                # leave open: the monitor app (monitor/) on :3100                      (npm run monitor)
./scripts/example.sh hello [NAME]   # the smallest flow: queued, run by the example process, shown in the monitor
./scripts/example.sh biznesradar [SYMBOL|URL] [--yearly]   # scrape → cheerio → CouchDB → mail
npm test                            # every src/**/*.test.ts - no docker, internet or .env (examples have no tests)
npm run test:file -- src/flow/flow-job-processor.test.ts   # one file
npm run typecheck
npm run build                       # dist/ (tsc: library + examples)
cd monitor && npm test / npm run dev:web / npm run deploy   # the monitor app (monitor/README.md)
./selftest.sh                       # all of the above, narrated, log in selftest.log                    (npm run selftest)
```

UIs: monitor `http://localhost:3100` · CouchDB Fauxton `http://localhost:5985/_utils` (`scrapme` = results,
`scrapme_runs` = runs) · Mailpit `http://localhost:8026` · scrap-anything `http://localhost:3000/dashboard`.

## Layout

```
src/
  index.ts                     public API + inject/injectable re-exported
  scrapme.ts                   Scrapme: create, start, flow, work, getRun, listRuns, waitFor, stop
  models.ts                    `scrapme-flow/models`: run document types + status constants only (browser-safe)
  config/                      config.models.ts (options + resolved config), config-builder.ts (zod, defaults), dsn-check.ts
  di/                          types.ts (TYPES), container.ts (ContainerBuilder: child of the app container, autobind)
  flow/                        flow.models.ts (RUN_STATUS, STEP_STATUS, ATTEMPT_OUTCOME, ERROR_CODE, VALUE_TYPE; configs,
                               Command, CommandContext, reports), flow.ts (Flow, FunctionCommand), flow-validator.ts,
                               flow-params.ts, flow-scheduler.ts, flow-job-processor.ts, step-input-builder.ts,
                               state-path.ts, command-resolver.ts, command-executor.ts, retry-policy.ts, flow-errors.ts
  queue/                       queue.models.ts (FlowQueue), pg-boss-flow-queue.ts (one queue per flow)
  storage/                     CouchConnection → CouchDatabase (got; update with conflict retry, byPrefix),
                               CouchRunStore (run:<id> docs), run-doc-ids.ts, CouchDocumentStore
  commands/                    ScrapePageCommand, SaveDocumentCommand, SendMailCommand (+ commands.models.ts)
  reporting/                   ErrorReporter: LightyErrorReporter | LogErrorReporter
  mail/                        Mailer: SmtpMailer | UnconfiguredMailer
  logging/ util/               Logger (JSON lines), Preview, Timing (sleep/withTimeout), Text, Urls
  testing/                     not built: TestConfig, TestScrapme, InMemoryFlowQueue (pg-boss-like retries), fakes,
                               FakeScrapAnything, FakeCouchDb, FakeSmtpServer, FakeLighty
  **/*.test.ts                 next to the class they test
monitor/                       SEPARATE APP (own package.json, not in the npm package): src/ (CouchRuns, MonitorApi,
                               MonitorServer, MonitorConfigLoader from env), web/ (Svelte 5 + Vite → web/dist),
                               Dockerfile (captain-definition in the root points at it), README.md (CapRover deploy)
examples/                      (no tests) example-services.ts reads .env → ServiceOptions; hello/, biznesradar/
example-external/              SEPARATE APP: the hello flow using scrapme-flow from npm (own package.json, tsconfig)
scripts/                       lib.sh, deps.sh, monitor.sh, example.sh, up.sh · selftest.sh · docker-compose.yml
docs/                          FLOWS.md (the flow format, retries), adr/
```

## Writing a command and a flow

```ts
@injectable()
export class FetchRatesCommand implements Command<{ currency: string }, Rates> {
  public readonly options = { retries: 3, timeoutMs: 20_000 };           // defaults; the step may override
  public constructor(@inject(RatesApi) private readonly api: RatesApi) {} // a class from the app (or bound there)
  public async execute(input: { currency: string }, ctx: CommandContext): Promise<Rates> {
    ctx.logger.info('fetching', { currency: input.currency });          // run/flow/step/attempt already set
    return this.api.get(input.currency, { signal: ctx.signal });         // honour ctx.signal (timeout / expiry / stop)
  }
  public isRetryable(err: unknown) { return !(err instanceof RatesApiAuthError); } // optional
}

// rates.flow.ts
export const ratesFlow = new Flow({
  name: 'rates',
  retries: 5, retryDelaySeconds: 300,                                    // flow attempts on pg-boss
  params: { currency: { required: true } },
  steps: [{ key: 'rates', command: FetchRatesCommand, retries: 2, input: { currency: { from: 'currency' } } }],
});

// the app
const scrapme = Scrapme.create({ container: appContainer, postgres, couch });
await scrapme.start();
const runId = await scrapme.flow(ratesFlow, { currency: 'EUR' });
```
`key` is optional (default: the command's class name). Throw `PermanentError` (with a code constant) for what a retry
cannot fix. A retried flow runs every step again — make side effects idempotent. A command in
`src/` gets its `.test.ts` next to it.

## Invariants — keep these true
1. **Library, not app.** No environment variables, no process hooks, no console patching, no `process.exit` in `src/`.
   Every service comes from `Scrapme.create` options (validated by `ConfigBuilder`); `postgres` and `couch` are
   required, a missing optional service makes only the commands that need it fail (`NOT_CONFIGURED`). Entry points
   and `.env` live in `examples/`.
2. **Flows are `*.flow.ts` files exporting `new Flow({...})`** — configuration plus small field functions in plain
   JS. No template syntax, no XML/JSON flow files. Real logic belongs in a command. Flow names are unique per Scrapme.
3. **Commands bind nothing.** `@injectable()` classes with `@inject(SomeClass)`; scrapme's container is a child of the
   app's with `autobind`. Stateless — per-run data goes through input/ctx.
4. **Only flows are jobs.** One pg-boss queue per flow (`queue.prefix` + name), one job per run, job id = run id.
   Command retries/timeouts run in process (CommandExecutor + Timing.withTimeout); flow retries, delays and expiry
   are pg-boss's — don't write another retry loop or timer for them. A flow runs in the processes that called
   `flow()` / `work()` with it; there is no registry of flows.
5. **CouchDB keeps the run:** `run:<id>` is updated (conflict-safe) at every change. Every flow attempt runs all
   steps from the first one; step attempts of earlier flow attempts stay in `attempts`. A finished run is never
   touched by a late job.
6. **Failure handling:** retryable with flow attempts left → `RETRYING` + throw; last attempt → `FAILED`, one
   report, throw; permanent → `FAILED`, report, the job completes. The job signal (expiry, stop) aborts the running
   command and counts as retryable.
7. **Fail before queueing:** invalid flow → `FlowDefinitionError` at import; input not matching `params` / bad
   `runId` / another flow with the same name in this process → thrown by `flow()` before anything is stored.
8. **State is append-only:** step keys are unique and differ from params; a step gets a frozen copy in `ctx.state`.
9. **Precedence:** step settings > `command.options` > `defaults` (commands); flow settings > `queue` (flows).
10. **Stored previews:** run docs keep previews of outputs (`defaults.maxStoredChars`) — never full HTML.
11. **One scrape attempt = one scrap-anything job**; its step timeout is longer than the client wait (zod-enforced).
12. **No literals for states and codes** — `RUN_STATUS`, `STEP_STATUS`, `ATTEMPT_OUTCOME`, `ERROR_CODE`, `VALUE_TYPE`,
    `DOC_TYPE`, … The monitor imports them from `scrapme-flow/models`; change the run document → new library
    version, then the monitor.
13. **Relative imports in `src/`, `examples/` use `.js`**; tests may use `.ts`. Run TypeScript with `node --import tsx`.

## Checks specific to this project
- `./selftest.sh` ends with `✔ self test succeeded` (it builds `dist/` and runs the built hello
  example on the real queue).
- Touched `flow/`, `queue/` or `storage/`? `flow-job-processor.test.ts` covers the steps, flow retries, permanent
  errors and late jobs; `scrapme.test.ts` the per-flow workers. New config feature → `docs/FLOWS.md` + validator /
  config-builder test.
- Touched `monitor/` or the run document? `cd monitor && npm test`, then `./scripts/monitor.sh` and look at a run.
  The run document is a contract between the library and the monitor (`RunDocIds.isRunDoc`).
- Touched reporting? The Lighty test must still see exactly one event per failed run.
