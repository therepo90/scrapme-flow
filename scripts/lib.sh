# Shared helpers for scripts/*.sh (sourced, not executed).
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f .env ] || { cp .env.example .env; echo "created .env from .env.example"; }

# Read one value from .env without sourcing it (values may contain & ? etc.).
envval() { local v; v=$(grep -E "^$1=" "${3:-.env}" 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '\r'); echo "${v:-$2}"; }
SCRAP_ANYTHING_URL=$(envval SCRAP_ANYTHING_URL http://localhost:3000)
COUCHDB_URL=$(envval COUCHDB_URL http://localhost:5985)
COUCHDB_PUBLIC_URL=$(envval COUCHDB_PUBLIC_URL "$COUCHDB_URL")
COUCHDB_USER=$(envval COUCHDB_USER admin)
COUCHDB_PASSWORD=$(envval COUCHDB_PASSWORD admin)
COUCHDB_RUNS_DB=scrapme_runs
POSTGRES_URL=$(envval POSTGRES_URL postgres://scrapme:scrapme@localhost:5434/scrapme)
MONITOR_PORT=$(envval MONITOR_PORT 3100)
MONITOR_URL=http://localhost:$MONITOR_PORT
MAIL_UI_URL=$(envval MAIL_UI_URL http://localhost:8026)
SCRAP_ANYTHING_DIR=${SCRAP_ANYTHING_DIR:-../scrap-anything}
# LightyErrors (the sentry-clone checkout next to this one) - only for creating the scrapme project / DSN
LIGHTY_URL=$(envval LIGHTY_URL http://localhost:3001)
SENTRY_CLONE_DIR=${SENTRY_CLONE_DIR:-../sentry-clone}
# node: .env, TypeScript through tsx
RUN_TS=(node --env-file-if-exists=.env --import tsx)

if [ -t 1 ]; then B=$'\e[1m'; G=$'\e[32m'; R=$'\e[31m'; Y=$'\e[33m'; N=$'\e[0m'; else B=; G=; R=; Y=; N=; fi
step() { echo; echo "${B}=== $*${N}"; }
info() { echo "    $*"; }
ok()   { echo "${G}  ✔ $*${N}"; }
warn() { echo "${Y}  ! $*${N}"; }
fail() { echo "${R}  ✘ $*${N}"; }

up() { curl -fsS -o /dev/null --max-time 3 "$1" 2>/dev/null; }

# Wait until a URL answers 2xx. usage: wait_http <url> <seconds> <name>
wait_http() {
  local url=$1 secs=$2 name=$3
  for i in $(seq 1 "$secs"); do
    if up "$url"; then ok "$name is up ($url)"; return 0; fi
    (( i % 10 == 0 )) && info "still waiting for $name... ${i}s"
    sleep 1
  done
  fail "$name not reachable after ${secs}s ($url)"; return 1
}

# Make sure the host runs Node 26 (nvm if available).
ensure_node() {
  local need=26 major
  major=$(node -v 2>/dev/null | tr -d '\r' | sed -E 's/^v([0-9]+).*/\1/' | tr -dc '0-9'); major=${major:-0}
  if [ "$major" -lt "$need" ]; then
    if command -v nvm >/dev/null 2>&1; then nvm use $need >/dev/null || nvm install $need
    elif [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; nvm use $need >/dev/null || nvm install $need
    fi
    major=$(node -v 2>/dev/null | tr -d '\r' | sed -E 's/^v([0-9]+).*/\1/' | tr -dc '0-9'); major=${major:-0}
  fi
  [ "$major" -ge "$need" ] || { fail "Node $need required, found $(node -v 2>/dev/null || echo none). Run: nvm install $need"; exit 1; }
  ok "node $(node -v)"
}

# npm install only when package.json / lock changed since the last install. scrapme has no long-running
# process, so installing from a script is safe here.
ensure_deps() {
  if [ ! -d node_modules ] || [ package.json -nt node_modules/.package-lock.json ] || { [ -f package-lock.json ] && [ package-lock.json -nt node_modules/.package-lock.json ]; }; then
    info "installing npm dependencies..."
    npm install --no-fund --no-audit || { fail "npm install failed"; exit 1; }
  fi
  ok "npm dependencies installed"
}

# SCRAP_ANYTHING_SECRET empty? Take API_SECRET from the sibling scrap-anything checkout (local dev convenience).
# Set KEY=value in .env (replace the line or append it).
set_env() {
  if grep -qE "^$1=" .env; then sed -i.bak -E "s|^$1=.*|$1=$2|" .env && rm -f .env.bak
  else echo "$1=$2" >> .env; fi
}

ensure_scrap_secret() {
  local secret; secret=$(envval SCRAP_ANYTHING_SECRET "")
  if [ -n "$secret" ]; then ok "SCRAP_ANYTHING_SECRET is set"; return 0; fi
  local theirs; theirs=$(envval API_SECRET "" "$SCRAP_ANYTHING_DIR/.env")
  if [ -n "$theirs" ]; then
    set_env SCRAP_ANYTHING_SECRET "$theirs"
    ok "copied API_SECRET from $SCRAP_ANYTHING_DIR/.env into .env as SCRAP_ANYTHING_SECRET"
  else
    warn "SCRAP_ANYTHING_SECRET is empty - scraping will fail with 'apiSecret is required'. Set it in .env (= API_SECRET of scrap-anything)"
  fi
}

# LIGHTY_DSN empty? Take (or create) the project "scrapme" in the running LightyErrors (sentry-clone, admin API with
# its API_SECRET) and save its DSN into .env. Local dev convenience, like ensure_scrap_secret.
ensure_lighty_dsn() {
  if [ -n "$(envval LIGHTY_DSN "")" ]; then ok "LIGHTY_DSN is set - failed runs are reported to LightyErrors"; return 0; fi
  if ! up "$LIGHTY_URL/health"; then
    warn "LIGHTY_DSN is empty and LightyErrors is not running at $LIGHTY_URL - failed runs are only logged and kept in CouchDB"
    info "to get reports: cd $SENTRY_CLONE_DIR && ./scripts/deps.sh && ./scripts/app.sh --bg, then ./scripts/deps.sh here again"
    return 0
  fi
  local secret body dsn; secret=$(envval API_SECRET "" "$SENTRY_CLONE_DIR/.env")
  if [ -z "$secret" ]; then warn "no API_SECRET in $SENTRY_CLONE_DIR/.env - create a project in LightyErrors and put its DSN into .env as LIGHTY_DSN"; return 0; fi
  body=$(curl -s --max-time 10 -H "Authorization: Bearer $secret" "$LIGHTY_URL/api/projects/scrapme")
  dsn=$(node -e 'try { process.stdout.write(JSON.parse(process.argv[1]).dsn ?? "") } catch {}' "$body")
  if [ -z "$dsn" ]; then
    body=$(curl -s --max-time 10 -X POST -H "Authorization: Bearer $secret" -H 'Content-Type: application/json' -d '{"slug":"scrapme","name":"scrapme"}' "$LIGHTY_URL/api/projects")
    dsn=$(node -e 'try { process.stdout.write(JSON.parse(process.argv[1]).dsn ?? "") } catch {}' "$body")
  fi
  if [ -z "$dsn" ]; then fail "could not get a DSN from LightyErrors at $LIGHTY_URL: $body"; return 0; fi
  set_env LIGHTY_DSN "$dsn"
  ok "LightyErrors project \"scrapme\" - its DSN saved into .env as LIGHTY_DSN ($LIGHTY_URL/app/)"
}

# Processes listening on a TCP port: Windows pids from netstat (Git Bash), else lsof / fuser.
port_pids() {
  if [ -n "${WINDIR:-}" ] && command -v netstat >/dev/null 2>&1; then
    netstat -ano | tr -d '\r' | awk -v p=":$1" '$1 == "TCP" && $4 == "LISTENING" && substr($2, length($2) - length(p) + 1) == p { print $5 }' | sort -u
  elif command -v lsof >/dev/null 2>&1; then lsof -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null | sort -u
  elif command -v fuser >/dev/null 2>&1; then fuser "$1/tcp" 2>/dev/null | tr -s ' ' '\n' | grep -E '^[0-9]+$'
  fi
}

# Stop whatever listens on a port (e.g. a monitor left over from an earlier run). usage: free_port <port> <name>
free_port() {
  local pids; pids=$(port_pids "$1")
  [ -z "$pids" ] && return 0
  info "port $1 is taken (pid $(echo $pids)) - stopping it ($2)"
  for pid in $pids; do
    if [ -n "${WINDIR:-}" ]; then taskkill //F //T //PID "$pid" >/dev/null 2>&1; else kill "$pid" 2>/dev/null; fi
  done
  for _ in $(seq 1 10); do [ -z "$(port_pids "$1")" ] && return 0; sleep 1; done
  fail "port $1 is still taken"; return 1
}

# Postgres of the flow queue: host:port of POSTGRES_URL accepts TCP connections (bash /dev/tcp, no psql needed).
postgres_up() {
  local hostport host port; hostport=$(echo "$POSTGRES_URL" | sed -E 's#^[a-z]+://([^@]*@)?([^/?]+).*#\2#')
  host=${hostport%%:*}; port=${hostport##*:}; [ "$port" = "$hostport" ] && port=5432
  (exec 3<>"/dev/tcp/$host/$port") 2>/dev/null
}

scrap_anything_up() { up "$SCRAP_ANYTHING_URL/health"; }

# Docker Desktop on Windows puts docker.exe outside Git Bash's PATH: look in its usual folders before giving up.
ensure_docker() {
  command -v docker >/dev/null 2>&1 && return 0
  local dirs=("/c/Program Files/Docker/Docker/resources/bin")
  if command -v cygpath >/dev/null 2>&1; then
    [ -n "${PROGRAMFILES:-}" ] && dirs+=("$(cygpath -u "$PROGRAMFILES")/Docker/Docker/resources/bin")
    [ -n "${LOCALAPPDATA:-}" ] && dirs+=("$(cygpath -u "$LOCALAPPDATA")/Docker/resources/bin")
  fi
  local d
  for d in "${dirs[@]}"; do
    if [ -x "$d/docker.exe" ] || [ -x "$d/docker" ]; then
      export PATH="$PATH:$d"; info "docker was not on PATH - using $d"; return 0
    fi
  done
  fail "docker not found. Start Docker Desktop (install it if needed) or add its folder to PATH, usually C:\\Program Files\\Docker\\Docker\\resources\\bin"
  return 1
}
