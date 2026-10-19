# 0005. Flows are TypeScript files; scrapme runs inside the app's container

- Status: Accepted
- Date: 2026-10-19
- Commit: this commit
- Supersedes: the XML part of [0004](0004-flows-in-xml-constants-colocated-tests.md)

## Context
- XML flows (0004) needed a parser, a loader, a command registry by name, a build step copying `*.flow.xml` into
  `dist/`, and modules (`BiznesradarModule`) to wire commands and services. Using scrapme from an app meant
  `Scrapme.create({ commands, configure })` + `scrapme.flow(file)` + `scrapme.run(flow, input)`.
- The owner wants: any app with its own DI container passes that container and the flow to run; flows are
  JSON-like configuration in `.ts` files (not `.json`, not XML) that export the flow; commands bind nothing.
- scrap-anything-client 0.1.0 is published on npm.

## Decision
- **A flow is `export const x = defineFlow({ name, params, steps })` in a `*.flow.ts` file.** Steps reference command
  classes directly; inputs stay declarative (`inputFrom`, `input: { prop: { from | value | template } }`).
  `FlowValidator` (zod + reference checks) runs in `defineFlow`, so a broken flow fails at import time.
- **`Scrapme.create({ container })`** — scrapme's own container is a child of the app's container with `autobind`:
  command classes (and their `@inject(SomeClass)` dependencies) are created without bindings; services the app bound
  are found through the parent. inversify and reflect-metadata are peer dependencies (one copy for app and scrapme).
- **`scrapme.flow(flow, input)`** runs a flow (also accepts a plain config, validated first); `flowOrThrow` returns
  the state or throws FlowFailedError; `scrape(url)` runs the built-in `src/flows/scrape.flow.ts`.
- Removed: FlowXmlParser, FlowLoader, CommandRegistry, `commands` / `configure` options, the flow-copy build step,
  example modules and DI tokens (services are injected by class).
- `scrap-anything-client` comes from npm (`^0.1.0`); no `source` export condition, no client build.
- New example `examples/hello`: one command that prints a greeting through an app service (ConsolePrinter).

## Consequences
- One way to define and run a flow, checked by the compiler and by defineFlow; the build is plain `tsc`.
- An app can override any service a command injects by binding it in its own container (tests do the same).
- scrapme's services can still be replaced with `scrapme.container.rebindSync(TYPES.X)`.
- Flows are still data, not code: logic goes into commands, not into the flow file.
