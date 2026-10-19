# Flows

A flow is a TypeScript file `<name>.flow.ts` that exports `new Flow({...})`: JSON-like configuration plus the command
classes the steps run. No JSON or XML files and no template syntax — where a value must be computed, a field is a
plain JS function of the state.

```ts
// titles.flow.ts
import { Flow, SaveDocumentCommand, ScrapePageCommand, VALUE_TYPE } from 'scrapme-flow';
import { ParseTitlesCommand } from './parse-titles.command.js';

export const titlesFlow = new Flow({
  name: 'titles',
  description: 'Collect the h2 titles of a page and store them.',
  tags: { team: 'data' },
  retries: 3,
  retryDelaySeconds: 60,
  timeoutSeconds: 1800,
  params: {
    url: { required: true },
    maxTitles: { type: VALUE_TYPE.NUMBER, default: 20 },
  },
  steps: [
    { key: 'page', command: ScrapePageCommand, input: { url: { from: 'url' } } },
    { command: ParseTitlesCommand, retries: 0, inputFrom: 'page' },        // key: 'ParseTitlesCommand'
    {
      key: 'saved',
      command: SaveDocumentCommand,
      retries: 4,
      timeoutMs: 30_000,
      input: {
        id: (s) => 'titles:' + s.url,
        'document.titles': { from: 'ParseTitlesCommand' },
        'document.type': { value: 'titles' },
      },
    },
  ],
});
```

Queue runs of it — scrapme gets the app's container, the commands get the app's services:

```ts
const scrapme = Scrapme.create({ container: appContainer, postgres, couch, scrapAnything });
await scrapme.start();
const runId = await scrapme.flow(titlesFlow, { url: 'https://example.com' });
```

## The config

| property | meaning |
|---|---|
| `name` | required; letters, digits, `_` and `-`. The flow's pg-boss queue is `queue.prefix` + name, so one process runs one flow per name |
| `description` | for people |
| `tags` | `{ name: value }` stored with every run, sent as tags with error reports |
| `params` | `{ name: { required?, type?, default?, description? } }` — the run input; `type` is a `VALUE_TYPE`: `STRING` (default), `NUMBER`, `BOOLEAN` or `JSON` (anything) |
| `steps` | at least one, run in order |
| `retries` | flow attempts after the first one (pg-boss `retryLimit`); default `queue.retries` (3) |
| `retryDelaySeconds`, `retryBackoff` | delay before the next flow attempt, doubled each time with backoff; default `queue` (30, true) |
| `timeoutSeconds` | one flow attempt (pg-boss `expireInSeconds`; the commands' `ctx.signal` aborts then); default `queue` (3 600) |

A step:

| property | meaning |
|---|---|
| `command` | a command class (`@injectable()`, created by scrapme, dependencies from your container) or a command object (`new FunctionCommand(...)`) |
| `key` | optional: the name its output is stored under in the state. Default: the command's class name. Letters, digits, `_` and `-` |
| `inputFrom` | the input is this value of the state (`'page'`, `'report.periods'`) |
| `input` | the input is an object with these properties (below); with `inputFrom` too: a copy of that object plus these |
| `retries`, `timeoutMs`, `retryDelayMs`, `maxRetryDelayMs` | attempts of this step inside one flow attempt; override the command's `options` and `defaults` (3 retries, 60 s) |
| `description` | for people |

Neither `inputFrom` nor `input` = the step gets the whole state. The same command twice needs a `key` on each step.

An `input` property's name may be a dotted path (`'headers.Accept-Language'`, `'document.type'`) — the objects on the
way are created or copied, never changed in the state. Its value is one of:

- `{ from: 'page.finalUrl' }` — a value from the state (plain property access). Missing → the step fails with
  `PermanentError` `MISSING_VALUE` (not retried); `{ from, optional: true }` leaves the property out instead.
- `{ value: 'pl-PL' }` — a literal (any JSON-like value).
- `(s) => 'doc:' + s.report.symbol` — computed from the state in plain JS. If it throws, the step fails (not retried).

## The state

The run input (with param defaults filled in) plus the output of every step so far, by step key. Every `from` /
`inputFrom` path must start with a param or an **earlier** step's key.

## Checked when

- `new Flow({...})` checks the config when the `*.flow.ts` file is imported: shape (zod — unknown properties are
  errors), unique keys, `from` references, that every `command` has an `execute` method → `FlowDefinitionError`.
  `Scrapme.create({ flow })` also takes a plain config and checks it the same way.
- `scrapme.flow()` refuses a different flow with a name that already runs in this process.
- `scrapme.flow()` checks the input against `params` before anything is queued (required, types) → `FlowInputError`.

## Retries and timeouts

- **A step** gets `retries + 1` attempts inside a flow attempt, each limited by `timeoutMs` (its `ctx.signal`
  aborts; the attempt fails with `CommandTimeoutError` even if the command ignores it). Step settings > the command's
  own `options` > `defaults` given to `Scrapme.create` (3 retries, 60 s). `isRetryable` / `PermanentError` decide
  whether a failure is worth another attempt.
- **A step that runs out of attempts fails the flow attempt.** The flow is one pg-boss job: pg-boss runs the whole
  flow again (from its first step) after `retryDelaySeconds` (with backoff), up to `retries` times, and expires an
  attempt after `timeoutSeconds`. Steps with side effects should be idempotent (`SaveDocumentCommand` upserts by id).
- **Permanent errors** (`PermanentError`, `MISSING_VALUE`, a field function that throws) fail the run at once.
  LightyErrors gets one report per failed run.
