# Flows

A flow is a TypeScript file `<name>.flow.ts` that exports `new Flow({...})`: JSON-like configuration plus the command
classes the steps run. No JSON or XML files and no template syntax — where a value must be computed, a field is a
plain JS function of the state.

```ts
// titles.flow.ts
import { Flow, SaveDocumentCommand, ScrapePageCommand, VALUE_TYPE } from 'scrapme';
import { ParseTitlesCommand } from './parse-titles.command.js';

export const titlesFlow = new Flow({
  name: 'titles',
  description: 'Collect the h2 titles of a page and store them.',
  tags: { team: 'data' },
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

Run it from any app — scrapme gets the app's container and the flow, the commands get the app's services:

```ts
const scrapme = Scrapme.create({ container: appContainer, flow: titlesFlow });
const result = await scrapme.run({ url: 'https://example.com' });
```

## The config

| property | meaning |
|---|---|
| `name` | required; in logs, stored runs and error reports |
| `description` | for people |
| `tags` | `{ name: value }` stored with every run, sent as tags with error reports |
| `params` | `{ name: { required?, type?, default?, description? } }` — the run input; `type` is a `VALUE_TYPE`: `STRING` (default), `NUMBER`, `BOOLEAN` or `JSON` (anything) |
| `steps` | at least one, run in order |

A step:

| property | meaning |
|---|---|
| `command` | a command class (`@injectable()`, created by scrapme, dependencies from your container) or a command object (`new FunctionCommand(...)`) |
| `key` | optional: the name its output is stored under in the state. Default: the command's class name. Letters, digits, `_` and `-` |
| `inputFrom` | the input is this value of the state (`'page'`, `'report.periods'`) |
| `input` | the input is an object with these properties (below); with `inputFrom` too: a copy of that object plus these |
| `retries`, `timeoutMs`, `retryDelayMs`, `maxRetryDelayMs` | override the command's `options` and the `FLOW_*` settings |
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
- `scrapme.run()` checks the input against `params` before anything runs (required, types) → `FlowInputError`.

## Retries and timeouts

Step settings > the command's own `options` > `FLOW_*` settings (`.env`). `retries` = attempts after the first one.
