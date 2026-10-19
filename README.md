# scrapme

Run scraping flows from any app. A flow is a **`*.flow.ts` file** that exports `new Flow({...})` — a list of steps,
each running a small command class. You give scrapme your app's DI container (inversify) and the flow:

```ts
const scrapme = Scrapme.create({ container: appContainer, flow: myFlow });
const result = await scrapme.run({ url: 'https://example.com' });
```

Commands need no bindings — scrapme creates them and their `@inject(...)` finds your app's services. Every step has a
timeout and retries; failures are reported to **LightyErrors** and stored in **CouchDB**. Pages are rendered by
**scrap-anything** (real browser, proxies, its own queue and retries; it always waits until the page — SPA or not —
has rendered).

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

// your app
const scrapme = Scrapme.create({ container: new Container(), flow: helloFlow });
await scrapme.run({ name: 'Ada' });   // prints "Hello, Ada!"
```

`npm run example:hello -- Ada` runs it (`examples/hello/`).

## Scrape one page

```bash
nvm use && npm install
./scripts/deps.sh                                     # CouchDB + Mailpit (reuses running ones), checks scrap-anything
./scripts/scrape.sh https://example.com               # HTML saved to out/, title / h1 / links printed
./scripts/scrape.sh https://www.biznesradar.pl/notowania/DOM-DEVELOPMENT -s "h1" -s "span.q_ch_act" --json
```

From code, with the ready `scrapeFlow`:

```ts
const scrapme = Scrapme.create({ container: appContainer, flow: scrapeFlow });
const { page } = await scrapme.runOrThrow<{ page: ScrapedPage }>({ url: 'https://example.com' });
console.log(load(page.html)('h1').text());
```

## Build a flow

```ts
// titles.flow.ts
export const titlesFlow = new Flow({
  name: 'titles',
  params: { url: { required: true } },
  steps: [
    { key: 'page', command: ScrapePageCommand, input: { url: { from: 'url' } } },
    { key: 'titles', command: ParseTitlesCommand, retries: 0, inputFrom: 'page' },
    {
      key: 'saved',
      command: SaveDocumentCommand,
      input: { id: (s) => 'titles:' + s.url, 'document.titles': { from: 'titles' } },
    },
  ],
});

// parse-titles.command.ts
@injectable()
export class ParseTitlesCommand implements Command<ScrapedPage, string[]> {
  public async execute(page: ScrapedPage) {
    const $ = load(page.html);
    return $('h2').map((_, el) => $(el).text().trim()).get();
  }
}

// anywhere in your app
const result = await Scrapme.create({ container: appContainer, flow: titlesFlow }).run<{ titles: string[] }>({ url: 'https://example.com' });
if (result.status === RUN_STATUS.SUCCEEDED) console.log(result.state.titles);
result.steps;   // per step: status, attempts (outcome, ms, error, retryInMs)
```

- **State:** each step's output is stored under its `key` (default: the command's class name). `input` picks from it
  (`{ from: 'page.html' }`), adds literals (`{ value }`) or computes in plain JS (`(s) => 'titles:' + s.url`);
  `inputFrom` passes one value; neither = the whole state. Format: [docs/FLOWS.md](docs/FLOWS.md).
- **Checked early:** `new Flow` refuses unknown properties, paths to later steps, non-commands — when the file is
  imported; a missing `required` param fails before the run starts.
- **DI:** your container is the parent of scrapme's; commands (and classes they inject) are created automatically,
  services you bound are used. `inversify` and `reflect-metadata` are peer dependencies — one copy for both.
- **Retries / timeouts:** step `retries`, `timeoutMs`, … > the command's `options` > `FLOW_RETRIES`,
  `FLOW_TIMEOUT_MS`, … (`.env`). Throw `PermanentError` for what a retry can't fix. Each attempt gets `ctx.signal`.
- **Errors:** every failed attempt → `scrapme_runs` in CouchDB (`error:<run>:<step>:<attempt>`), every run →
  `run:<id>`; a step that finally fails → one LightyErrors event (`LIGHTY_DSN`) with the run's log.
- `runOrThrow(input)` returns the state or throws `FlowFailedError`. Nothing to close.

## Examples

```bash
npm run example:hello -- Ada                       # one command printing a greeting (no website, no CouchDB needed)
./scripts/example.sh biznesradar DOM-DEVELOPMENT   # quarterly income statement: scrape → cheerio → CouchDB → e-mail
./scripts/example.sh retry-demo [--fail]           # flaky / slow steps, retries, timeouts, reports - no website
```

`examples/biznesradar/biznesradar.flow.ts` has five steps: `ScrapePageCommand` (scrap-anything job, polled until
done) → `ParseIncomeStatementCommand` (cheerio; company from `td[itemprop="name"]`) → `SaveDocumentCommand` (CouchDB
`scrapme`, id `biznesradar:income-statement:DOM-DEVELOPMENT:Q`) → `ComposeIncomeStatementMailCommand` →
`SendMailCommand` (Mailpit `http://localhost:8025`). Quarterly data is at `…/DOM-DEVELOPMENT,Q`; without `,Q` the
page shows yearly columns (`--yearly`). Examples have no tests — the self test runs them.

## Needs

| what | for | default |
|---|---|---|
| scrap-anything (a running instance; `../scrap-anything` for the scripts) | rendering pages | `SCRAP_ANYTHING_URL=http://localhost:3000`, `SCRAP_ANYTHING_SECRET` (copied from its `.env` by deps.sh) |
| CouchDB | results, runs, errors | `http://localhost:5984` — scrap-anything's is reused |
| Mailpit | e-mail in dev | SMTP `localhost:1025`, UI `http://localhost:8025` |
| LightyErrors (sentry-clone) | error reports | `LIGHTY_DSN` empty = log + CouchDB only |

All settings: `.env.example`. How the code is organised, the rules and how to write tests: `AGENTS.md`.
Decisions: `docs/adr/`.

## Tests

Every class with logic in `src/` has its test next to it (`flow-validator.ts` → `flow-validator.test.ts`).

```bash
npm test                                   # everything, no docker / internet / .env: fake scrap-anything, CouchDB, SMTP, Lighty
npm run test:file -- src/flow/flow-validator.test.ts      # one file
./selftest.sh                              # deps + typecheck + tests + build + retry demo + the biznesradar flow for real
```
