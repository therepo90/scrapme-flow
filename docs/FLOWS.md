# Flow XML

A flow is an XML file `<name>.flow.xml` next to the code that runs it. The steps live only here — TypeScript holds
the commands (classes) and the code that loads and runs the flow. Read by `FlowXmlParser` (cheerio in XML mode),
checked before anything runs.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<flow name="titles">
  <description>Collect the h2 titles of a page, store them, mail them.</description>
  <tag name="team" value="data"/>

  <param name="url" required="true"/>
  <param name="maxTitles" type="number" default="20"/>

  <step key="page" command="ScrapePage">
    <input><field name="url" from="url"/></input>
  </step>
  <step key="titles" command="ParseTitles" retries="0"/>              <!-- no <input>: gets the whole state -->
  <step key="saved" command="SaveDocument" retries="4" timeoutMs="30000">
    <input>
      <field name="id" template="titles:{url}"/>
      <field name="document.titles" from="titles"/>
      <field name="document.type" value="titles"/>
    </input>
  </step>
  <step key="message" command="ComposeTitlesMail" retries="0"/>      <!-- your command: returns { subject, text } -->
  <step key="mail" command="SendMail"><input from="message"/></step>
</flow>
```

## Elements

| element | in | attributes | meaning |
|---|---|---|---|
| `<flow>` | root | `name` (required) | one per file; `xmlns…` attributes are allowed and ignored |
| `<description>` | flow, step | — | free text for people and tools, ignored by the runner |
| `<tag>` | flow | `name`, `value` | stored with every run, sent as tags with error reports |
| `<param>` | flow, before the steps | `name`, `required="true"`, `type`, `default` | a value the caller passes into the run |
| `<step>` | flow | `key`, `command`, `retries`, `timeoutMs`, `retryDelayMs`, `maxRetryDelayMs` | runs one registered command; its output goes into the state under `key` |
| `<input>` | step (at most one) | `from` | what the command gets (below) |
| `<field>` | input | `name`, one of `from` / `value` / `template`, `type` (with value), `optional="true"` (with from) | one property of the input |

`type` is `string` (default), `number`, `boolean` or `json`. Param and step names: letters, digits, `_` and `-`, not
starting with a digit or `-`. Unknown elements or attributes, stray text, duplicate keys and bad numbers are errors.

## The state and the input of a step

The **state** is the run input (with param defaults filled in) plus the output of every step so far, by step key.
A step's input:

- **no `<input>`** — the whole state;
- **`<input from="report"/>`** — that one value;
- **`<input>` with `<field>`s** — a new object (a copy of `from`'s object first, when `from` is given) with each field
  set in order. `name` may be a dotted path (`document.type`, `headers.Accept-Language`) — the objects on the way are
  created or copied, never changed in the state.

A field's value:

- `from="page.finalUrl"` — a value from the state (dotted path, plain property access). Missing → the step fails
  with `PermanentError` `MISSING_VALUE` (not retried). `optional="true"` leaves the field out instead.
- `value="pl-PL"` — a literal, converted by `type` (`value='{"a":1}' type="json"`).
- `template="doc:{report.symbol}:{report.periodicity}"` — text with `{path}` placeholders (`{{` / `}}` = a literal brace).

Every path must start with a `<param>` or an **earlier** step's key — checked when the flow is loaded, with file and line
in the error.

## Retries and timeouts

Step attributes > the command's own `options` > `FLOW_*` settings (`.env`). `retries` = attempts after the first one.

## Loading and running

```ts
const scrapme = Scrapme.create({ commands: { ParseTitles: ParseTitlesCommand } });  // names used in command="…"
const flow = await scrapme.flow(new URL('./titles.flow.xml', import.meta.url));     // FlowDefinitionError if invalid
const result = await scrapme.run(flow, { url: 'https://example.com' });               // FlowInputError if params don't fit
```

Built-in commands: `ScrapePage`, `SaveDocument`, `SendMail` (`BUILTIN_COMMAND`). A `command="…"` that isn't registered
fails when the flow is loaded (`UNKNOWN_COMMAND`).

## Build

`tsc` doesn't copy XML, so `npm run build` runs `build/copy-flows.main.ts` after it: every `src/**/*.flow.xml` and
`examples/**/*.flow.xml` lands at the same relative place in `dist/`. Locate flows with
`new URL('./x.flow.xml', import.meta.url)` and they are found from source (tsx) and from `dist/` alike. The self
test checks the built files are there and runs the built retry demo.
