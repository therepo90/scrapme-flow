# example-external

A standalone app that uses **`scrapme-flow` from npm** (not the sources of this repository) — the same hello flow as
`examples/hello`, written the way your own app would: its own `package.json`, `tsconfig.json` (with
`experimentalDecorators` for inversify), its own service (`ConsolePrinter`), a command and a flow.

```bash
cd example-external
npm install
cp .env.example .env        # optional: the defaults point at the docker containers of this repository
npm start -- Ada            # Hello, Ada!  ·  hello-external: succeeded → Hello, Ada!
```

Needs Postgres and CouchDB: in the repository root `./scripts/deps.sh` starts them (5434, 5985). Watch the run in the
monitor: `./scripts/monitor.sh` in the root, http://localhost:3100.

What it shows:
- `Scrapme.create({ container, postgres, couch })` — the app passes the connection data; the library reads no env
- `scrapme.flow(helloFlow, input)` queues a run and starts this flow's worker in the process
- `waitFor(runId)` → the run document: status, steps with their (shortened) output, attempts
