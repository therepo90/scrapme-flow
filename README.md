# scrapme-flow

Scraping flows for Node apps. This repository has two separate things: the **`scrapme-flow` npm library** (root,
`src/`) and the **monitor** app ([`monitor/`](monitor/README.md)) that shows the runs — deployable on CapRover.

A flow is a **`*.flow.ts` file** exporting `new Flow({...})`: a list of steps, each running a small command class (scrape a page, parse it, save it, mail it…). Every command has its own **retries and
timeout**. `scrapme.flow(flow, input)` puts a run on a **pg-boss queue** (Postgres) and returns at once; a worker runs
it, and a failed run is run again by pg-boss. The progress of every run is kept in **CouchDB** and shown by a
separate **monitor** app.

```ts
import { Container } from 'inversify';
import { Scrapme } from 'scrapme-flow';
import { helloFlow } from './hello.flow.js';

const scrapme = Scrapme.create({
  container: appContainer,                       // your inversify container: commands get your services from it
  postgres: { connectionString: 'postgres://scrapme:scrapme@localhost:5434/scrapme' },
  couch: { url: 'http://localhost:5984', user: 'admin', password: secret },
});
await scrapme.start();                           // connects pg-boss

const runId = await scrapme.flow(helloFlow, { name: 'Ada' });   // queues a run; this process runs it
const run = await scrapme.waitFor(runId);                        // optional: wait for the end
console.log(run.status, run.steps[0]?.output);
await scrapme.stop();
```

scrapme is a library: it reads **no environment variables** — the app passes the connection data of everything it
needs. `postgres` and `couch` are required; `scrapAnything`, `mail` and `lighty` only when a flow uses them
(without them `ScrapePageCommand` / `SendMailCommand` fail with `NOT_CONFIGURED`, errors are only logged).
Flows are not registered anywhere: you pass the flow to `flow()`.

## Install

```bash
npm install scrapme-flow inversify reflect-metadata
```

Node 26+, ESM. `inversify` and `reflect-metadata` are peer dependencies (one copy for your app and scrapme).

## Hello world

```ts
// print-message.command.ts
@injectable()
export class PrintMessageCommand implements Command<{ text: string }, string> {
  public constructor(@inject(ConsolePrinter) private readonly printer: ConsolePrinter) {}
  public async execute(input: { text: string }) {
    this.printer.print(input.text);
    return input.text;
  }
}

// hello.flow.ts
export const helloFlow = new Flow({
  name: 'hello',
  params: { name: { default: 'World' } },
  steps: [{ command: PrintMessageCommand, input: { text: (s) => 'Hello, ' + s.name + '!' } }],
});
```

- **State:** each step's output is stored under its `key` (default: the command's class name). `input` picks from it
  (`{ from: 'page.html' }`), adds literals (`{ value }`) or computes in plain JS (`(s) => 'doc:' + s.url`);
  `inputFrom` passes one value; neither = the whole state. Format: [docs/FLOWS.md](docs/FLOWS.md).
- **Commands:** `@injectable()` classes, nothing to bind — scrapme's container is a child of yours (`autobind`), so
  `@inject(YourService)` just works. Built in: `ScrapePageCommand` (scrap-anything), `SaveDocumentCommand` (CouchDB),
  `SendMailCommand` (SMTP).

## Retries and timeouts

| level | what | settings | default |
|---|---|---|---|
| command | attempts of one step inside a flow attempt, each with a timeout (`ctx.signal` aborts) | step `retries`, `timeoutMs`, `retryDelayMs` > command `options` > `defaults` | 3 retries, 60 s |
| flow | the pg-boss job: run the whole flow again after a delay (backoff), expire a too long attempt | flow `retries`, `retryDelaySeconds`, `retryBackoff`, `timeoutSeconds` > `queue` | 3 retries, 30 s, backoff, 1 h |

When a step runs out of attempts, the flow attempt fails and pg-boss runs the flow again from its first step.
`PermanentError` (or a missing input value) is not retried. A run that fails for good is reported once to
LightyErrors (`lighty.dsn`).

## Monitor

The library has no UI. The runs are documents in CouchDB (`couch.runsDb`, `run:<id>`), and the **scrapme monitor**
— a separate app in [`monitor/`](monitor/README.md) — shows them: runs with status counts and a flow filter, each
run's steps (which one is running, which failed and why), every flow attempt and command attempt. Run it locally
(`./scripts/monitor.sh`) or deploy it to CapRover. Apps that only read runs can use `scrapme-flow/models` (the
document types and status constants, no Node code).

## API

| | |
|---|---|
| `Scrapme.create(options)` | `container?`, `postgres`, `couch`, `queue?`, `scrapAnything?`, `mail?`, `lighty?`, `defaults?`, `logLevel?` |
| `start({ worker? })` | connect pg-boss. `worker: false` = this process only queues runs |
| `flow(flow, input, { runId?, startAfter?, priority? })` | queue a run → run id (UUID); starts the flow's worker here on first use |
| `work(flow)` | run this flow's queued runs in this process without queueing one (a worker-only process) |
| `getRun(id)`, `listRuns(limit)` | run documents: status, steps with outputs, attempts, errors |
| `waitFor(id, { timeoutMs? })` | until succeeded / failed (`RunWaitTimeoutError`) |
| `stop()` | stop the workers and the queue connection |

## This repository

```bash
nvm use && npm install
./scripts/up.sh                      # everything at once: restarts scrap-anything, sentry-clone, the containers, the
                                     # monitor (background) and runs hello; ./scripts/up.sh down stops it all
./scripts/deps.sh                    # own containers: Postgres :5434, CouchDB :5985, Mailpit :1026/:8026; checks scrap-anything
./scripts/monitor.sh                 # terminal 1, leave it open: the monitor on http://localhost:3100
./scripts/example.sh hello Ada       # terminal 2: the hello flow, then look at it in the monitor
./scripts/example.sh biznesradar DOM-DEVELOPMENT   # scrape → cheerio → CouchDB → e-mail (needs scrap-anything)
```

The examples read `.env` (see `.env.example`) in `examples/example-services.ts` and pass the values to
`Scrapme.create`. Examples have no tests. [`example-external/`](example-external/README.md) is the hello example as a
standalone app that installs `scrapme-flow` from npm.

```bash
npm test                    # every src/**/*.test.ts — no docker / internet / .env (fake queue, CouchDB, SMTP, Lighty)
npm run build               # dist/ (tsc)
cd monitor && npm test      # the monitor's tests
```

Code layout and rules: `AGENTS.md`. Decisions: `docs/adr/`.

## License

MIT
