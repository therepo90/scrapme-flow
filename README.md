# scrapme

Build scraping flows from commands. The **steps are defined in XML** (`*.flow.xml`); each step runs a small class
with its dependencies injected (inversify), gets what its `<input>` takes from everything produced so far and keeps
what it returns. Every step has a timeout and retries; failures are reported to **LightyErrors** and stored in
**CouchDB**. Pages are rendered by **scrap-anything** (real browser, proxies, its own queue and retries; it always
waits until the page — SPA or not — has rendered).

## Scrape something — now

```bash
nvm use && npm install
./scripts/deps.sh                                     # CouchDB + Mailpit (reuses running ones), checks scrap-anything
./scripts/scrape.sh https://example.com               # HTML saved to out/, title / h1 / links printed
./scripts/scrape.sh https://www.biznesradar.pl/notowania/DOM-DEVELOPMENT -s "h1" -s "span.q_ch_act" --json
```

From code:

```ts
import { Scrapme } from 'scrapme';
import { load } from 'cheerio';

const scrapme = Scrapme.create();                       // settings from env (.env)
const page = await scrapme.scrape('https://example.com'); // { html, title, httpStatus, finalUrl, jobId, … }
console.log(load(page.html)('h1').text());
await scrapme.close();
```

## Build a flow

`titles.flow.xml` (format: [docs/FLOWS.md](docs/FLOWS.md)):

```xml
<flow name="titles">
  <param name="url" required="true"/>
  <step key="page" command="ScrapePage"><input><field name="url" from="url"/></input></step>
  <step key="titles" command="ParseTitles" retries="0"><input from="page"/></step>
  <step key="saved" command="SaveDocument">
    <input>
      <field name="id" template="titles:{url}"/>
      <field name="document.titles" from="titles"/>
    </input>
  </step>
</flow>
```

`titles.ts` — the commands and the run:

```ts
import { load } from 'cheerio';
import { Scrapme, RUN_STATUS, injectable, type Command, type ScrapedPage } from 'scrapme';

@injectable()
class ParseTitlesCommand implements Command<ScrapedPage, string[]> {
  public async execute(page: ScrapedPage) {
    const $ = load(page.html);
    return $('h2').map((_, el) => $(el).text().trim()).get();
  }
}

const scrapme = Scrapme.create({ commands: { ParseTitles: ParseTitlesCommand } });
const flow = await scrapme.flow(new URL('./titles.flow.xml', import.meta.url));   // checked: elements, paths, commands
const result = await scrapme.run<{ titles: string[] }>(flow, { url: 'https://example.com' });
if (result.status === RUN_STATUS.SUCCEEDED) console.log(result.state.titles);
result.steps;           // per step: status, attempts (outcome, ms, error, retryInMs)
await scrapme.close();
```

- **State:** each step's output is stored under its key; `<input>` picks from it (`from="page.html"`), adds literals
  (`value`) and builds strings (`template="titles:{url}"`); no `<input>` = the whole state.
- **Checked early:** an unknown element, a path to a later step, a typo in a command name → error with file:line when
  the flow is loaded; a missing `required` param → error before the run starts.
- **DI:** register commands by name (`commands`), bind their dependencies in `configure: (c) => c.bind(T).to(Impl)`.
- **Retries / timeouts:** `<step retries timeoutMs …>` > the command's `options` > `FLOW_RETRIES`, `FLOW_TIMEOUT_MS`, …
  (`.env`). Throw `PermanentError` for what a retry can't fix. Each attempt gets `ctx.signal` (aborted on timeout).
- **Errors:** every failed attempt → `scrapme_runs` in CouchDB (`error:<run>:<step>:<attempt>`), every run →
  `run:<id>`; a step that finally fails → one LightyErrors event (`LIGHTY_DSN`) with the run's log.
- **Built app:** `npm run build` copies every `*.flow.xml` into `dist/` next to the compiled code.

## Examples

```bash
./scripts/example.sh biznesradar DOM-DEVELOPMENT   # quarterly income statement: scrape → cheerio → CouchDB → e-mail
./scripts/example.sh retry-demo [--fail]           # flaky / slow steps, retries, timeouts, reports - no website
npm run build && npm run example:biznesradar:built  # the same from dist/
```

The biznesradar flow (`examples/biznesradar/biznesradar.flow.xml`) has five steps: `ScrapePage` (scrap-anything job,
polled until done) → `ParseIncomeStatement` (cheerio, parser injected; company from `td[itemprop="name"]`) →
`SaveDocument` (CouchDB `scrapme`, id `biznesradar:income-statement:DOM-DEVELOPMENT:Q` built by a template) →
`ComposeIncomeStatementMail` → `SendMail` (Mailpit `http://localhost:8025`). Quarterly data is at
`…/DOM-DEVELOPMENT,Q`; the URL without `,Q` shows yearly columns (`--yearly`).

## Needs

| what | for | default |
|---|---|---|
| scrap-anything (`../scrap-anything`) | rendering pages | `SCRAP_ANYTHING_URL=http://localhost:3000`, `SCRAP_ANYTHING_SECRET` (copied from its `.env` by deps.sh) |
| CouchDB | results, runs, errors | `http://localhost:5984` — scrap-anything's is reused |
| Mailpit | e-mail in dev | SMTP `localhost:1025`, UI `http://localhost:8025` |
| LightyErrors (sentry-clone) | error reports | `LIGHTY_DSN` empty = log + CouchDB only |

All settings: `.env.example`. How the code is organised, the rules and how to write tests: `AGENTS.md`.
Decisions: `docs/adr/`.

## Tests

Every class with logic has its test next to it (`income-statement.parser.ts` → `income-statement.parser.test.ts`).

```bash
npm test                                   # everything, no docker / internet / .env: fake scrap-anything, CouchDB, SMTP, Lighty
npm run test:file -- examples/biznesradar/income-statement.parser.test.ts      # one file
./selftest.sh                              # deps + typecheck + tests + build + retry demo + the biznesradar flow for real
```
