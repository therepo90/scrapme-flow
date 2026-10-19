# scrapme monitor

A separate app (not part of the `scrapme-flow` npm library) that shows the runs of scrapme flows: a Svelte dashboard
and a JSON API over the run documents scrapme writes to CouchDB. It only reads CouchDB, so it runs anywhere that can
reach that CouchDB — locally next to your app, or on CapRover.

- runs with status counts and a flow filter; per run: the steps (which one is running, which failed and why), every
  flow attempt (pg-boss job) and every command attempt with error and duration, input and (shortened) outputs
- `GET /health` (no login) → `{"ok":true,"couchdb":true}`, 503 while CouchDB is unreachable
- `GET /api/overview`, `/api/runs?flow=&status=&limit=`, `/api/runs/:runId`
- login: HTTP basic auth (`MONITOR_USER` / `MONITOR_PASSWORD`) on everything but `/health`; required in production

The run shapes and status constants come from `scrapme-flow/models` (constants and types only), so the monitor reads
exactly what the library writes.

## Locally

From the repository root: `./scripts/monitor.sh` (uses the root `.env`: scrapme's CouchDB on 5985, monitor on 3100).
Or here:

```bash
npm install
cp .env.example .env            # optional - the defaults point at the repo's docker CouchDB (5985)
npm run build:web               # the dashboard → web/dist
npm run dev                     # http://localhost:3100
npm run dev:web                 # dashboard with hot reload on :5173 (/api → a running monitor)
npm test                        # no CouchDB needed
```

## Deploying to CapRover

The repository root has a `captain-definition` pointing at `monitor/Dockerfile`: CapRover builds this app only (the
library is not in the image; the monitor uses `scrapme-flow` from npm).

### 1. CouchDB (once)

The monitor needs the CouchDB your flows write their runs to. If your scrapme apps run on the same CapRover, use the
CouchDB they use (`srv-captain--<couchdb-app>:5984`). Otherwise create one: **Apps > One-Click Apps/Databases >
CouchDB**, app name e.g. `scrapme-couchdb`, an admin user and password; point your apps' `couch` option at it.

### 2. The app (once)

**Apps > Create a new app**: name `scrapme-monitor`, without persistent data.

- **HTTP Settings**: Container HTTP Port `3100`, **Enable HTTPS**, then **Force HTTPS**. Optionally your own domain.
- **App Configs > Environmental Variables > Bulk Edit**: paste `caprover.env` (a copy of `caprover.env.example`,
  filled in — `MONITOR_PASSWORD` at least 8 characters; without it the app refuses to start).

### 3. Deploy

From your computer (Git Bash), once: `npm i -g caprover` and `caprover login` (machine name `captain-01`). Then for
every release:

```bash
cd /c/Users/Repo/projects/claude/scrapme-flow/monitor
git status                      # CapRover builds the COMMITTED branch main - commit first
export CAPROVER_PW=<caprover password>
npm run deploy                  # typecheck, then caprover deploy -a scrapme-monitor -b main -n captain-01
```

### 4. Check

1. `https://<your-domain>/health` → `{"ok":true,"couchdb":true}`
2. `https://<your-domain>/` → asks for the login, then shows the runs

### Troubleshooting

- The app restarts in a loop: **Deployment > App logs**; `Invalid configuration` / `MONITOR_PASSWORD ...` name the
  variable to fix.
- `/health` says `couchdb:false`: check `COUCHDB_URL` (`srv-captain--...:5984`), user and password.
- No runs: `COUCHDB_RUNS_DB` must be the `couch.runsDb` of your apps (default `scrapme_runs`).
