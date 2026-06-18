#!/usr/bin/env bash
# ============================================================
# Unified Captcha Plugin — full install script
#
# Action: clones this repo, sets up the gateway, prints next-step instructions.
# Does NOT clone or start the upstream solver servers (they live in their
# own repos and are expected to be already running).
# ============================================================

set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'
info()  { echo -e "${BLUE}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
die()   { echo -e "${RED}[ERROR]${NC} $*" >&2; exit 1; }

REPO_URL_DEFAULT="https://github.com/icemellow-me/unified-captcha-plugin.git"
TARGET_DIR_DEFAULT="/opt/unified-captcha-plugin"

REPO_URL="${UCAP_REPO_URL:-$REPO_URL_DEFAULT}"
TARGET_DIR="${UCAP_TARGET_DIR:-$TARGET_DIR_DEFAULT}"

GATEWAY_API_KEY_DEFAULT="please-change-me-to-strong-random-secret"

info "Repo URL : $REPO_URL"
info "Target   : $TARGET_DIR"

# ── 1. Clone or update ──────────────────────────────────────────
if [ -d "$TARGET_DIR/.git" ]; then
  info "Repo already exists at $TARGET_DIR — pulling latest"
  git -C "$TARGET_DIR" pull --ff-only || warn "Could not fast-forward; leaving repo as-is"
else
  info "Cloning unified-captcha-plugin..."
  git clone -q "$REPO_URL" "$TARGET_DIR"
fi
ok "Repository ready"

# ── 2. .env file ────────────────────────────────────────────────
ENV_FILE="$TARGET_DIR/.env"
if [ ! -f "$ENV_FILE" ]; then
  info "Generating fresh .env from .env.example"
  cp "$TARGET_DIR/.env.example" "$ENV_FILE"
  sed -i "s|^GATEWAY_API_KEY=.*|GATEWAY_API_KEY=${GATEWAY_API_KEY_DEFAULT}|" "$ENV_FILE"
  warn "Created $ENV_FILE — edit it now to set real RECAPTCHA/turnstile upstream keys!"
  warn "Minimum to change: RECAPTCHA_UPSTREAM_KEY and TURNSTILE_UPSTREAM_KEY"
  warn "Then re-run this script, OR just: 'cd $TARGET_DIR && docker compose up -d'"
else
  ok ".env already exists — leaving it alone"
fi

# ── 3. docker compose up ────────────────────────────────────────
cd "$TARGET_DIR"
if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then
  info "Starting gateway via docker compose"
  docker compose up -d --build
  sleep 4
  for i in 1 2 3; do
    if curl -sf "http://127.0.0.1:${GATEWAY_PORT:-8888}/" >/dev/null; then
      ok "Gateway reachable on :8888"
      break
    fi
    warn "Waiting for gateway... attempt $i/3"
    sleep 3
  done
else
  warn "Docker / docker compose not found — falling back to direct python"
  cd "$TARGET_DIR"
  pip install --break-system-packages -q -r gateway/requirements.txt || true
  nohup python3 -m gateway.server >/tmp/unified-captcha-gateway.log 2>&1 &
  ok "Gateway PID: $! — log: /tmp/unified-captcha-gateway.log"
fi

# ── 4. Show next steps ──────────────────────────────────────────
cat <<EOF

${GREEN}============================================================${NC}
${GREEN} Unified Captcha Plugin — install complete${NC}
${GREEN}============================================================${NC}

Chrome extension:
  1. Open chrome://extensions
  2. Toggle "Developer mode" ON (top-right)
  3. Click "Load unpacked"
  4. Select:   $TARGET_DIR/extension
  5. Open the extension's popup and set:
       - Gateway URL  : http://<this-host>:8888
       - Gateway API  : the value of GATEWAY_API_KEY in $ENV_FILE
  6. Toggle "Auto-solve on detection" ON (optional)

Sanity checks:
  curl http://127.0.0.1:8888/         # → list of routes
  curl http://127.0.0.1:8888/health   # → upstream solver probe status

Edit your real upstream keys in $ENV_FILE and 'docker compose restart'.

EOF
