# Shared helpers for scripts/*.sh (sourced, not executed).
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f .env ] || { cp .env.example .env; echo "created .env from .env.example"; }

# Read one value from .env without sourcing it (values may contain & ? etc.).
envval() { local v; v=$(grep -E "^$1=" "${3:-.env}" 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '\r'); echo "${v:-$2}"; }
SCRAP_ANYTHING_URL=$(envval SCRAP_ANYTHING_URL http://localhost:3000)
COUCHDB_URL=$(envval COUCHDB_URL http://localhost:5984)
COUCHDB_PUBLIC_URL=$(envval COUCHDB_PUBLIC_URL "$COUCHDB_URL")
COUCHDB_USER=$(envval COUCHDB_USER admin)
COUCHDB_PASSWORD=$(envval COUCHDB_PASSWORD admin)
COUCHDB_DB=$(envval COUCHDB_DB scrapme)
COUCHDB_RUNS_DB=$(envval COUCHDB_RUNS_DB scrapme_runs)
MAIL_UI_URL=$(envval MAIL_UI_URL http://localhost:8025)
SCRAP_ANYTHING_DIR=${SCRAP_ANYTHING_DIR:-../scrap-anything}
# node: .env, the client from source (export condition "source"), TypeScript through tsx
RUN_TS=(node --env-file-if-exists=.env --conditions=source --import tsx)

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
  major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  if [ "$major" -lt "$need" ]; then
    if command -v nvm >/dev/null 2>&1; then nvm use $need >/dev/null || nvm install $need
    elif [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; nvm use $need >/dev/null || nvm install $need
    fi
    major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  fi
  [ "$major" -ge "$need" ] || { fail "Node $need required, found $(node -v 2>/dev/null || echo none). Run: nvm install $need"; exit 1; }
  ok "node $(node -v)"
}

# npm install only when package.json / lock changed since the last install. scrapme has no long-running
# process, so installing from a script is safe here.
ensure_deps() {
  [ -f "$SCRAP_ANYTHING_DIR/client/package.json" ] || { fail "scrap-anything-client not found in $SCRAP_ANYTHING_DIR/client (SCRAP_ANYTHING_DIR)"; exit 1; }
  if [ ! -d node_modules ] || [ package.json -nt node_modules/.package-lock.json ] || { [ -f package-lock.json ] && [ package-lock.json -nt node_modules/.package-lock.json ]; }; then
    info "installing npm dependencies (scrap-anything-client is linked from $SCRAP_ANYTHING_DIR/client)..."
    npm install --no-fund --no-audit || { fail "npm install failed"; exit 1; }
  fi
  ok "npm dependencies installed"
}

# SCRAP_ANYTHING_SECRET empty? Take API_SECRET from the sibling scrap-anything checkout (local dev convenience).
ensure_scrap_secret() {
  local secret; secret=$(envval SCRAP_ANYTHING_SECRET "")
  if [ -n "$secret" ]; then ok "SCRAP_ANYTHING_SECRET is set"; return 0; fi
  local theirs; theirs=$(envval API_SECRET "" "$SCRAP_ANYTHING_DIR/.env")
  if [ -n "$theirs" ]; then
    if grep -qE '^SCRAP_ANYTHING_SECRET=' .env; then sed -i.bak -E "s|^SCRAP_ANYTHING_SECRET=.*|SCRAP_ANYTHING_SECRET=$theirs|" .env && rm -f .env.bak
    else echo "SCRAP_ANYTHING_SECRET=$theirs" >> .env; fi
    ok "copied API_SECRET from $SCRAP_ANYTHING_DIR/.env into .env as SCRAP_ANYTHING_SECRET"
  else
    warn "SCRAP_ANYTHING_SECRET is empty - scraping will fail with 'apiSecret is required'. Set it in .env (= API_SECRET of scrap-anything)"
  fi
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
