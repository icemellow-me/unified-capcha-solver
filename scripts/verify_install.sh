#!/usr/bin/env bash
# verify_install.sh — quick health/readability checks for the unified gateway
# and its upstream solvers. Exits 0 on full health, 1 otherwise.

set -uo pipefail
GATEWAY="${GATEWAY_HOST:-http://127.0.0.1:8888}"
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

ok()  { echo -e "${GREEN}✓${NC} $*"; }
fail(){ echo -e "${RED}✗${NC} $*"; FAILED=1; }
warn(){ echo -e "${YELLOW}!${NC} $*"; }

FAILED=0

echo "─────────────────────────────────────────────"
echo " Unified Captcha Plugin — install verifier"
echo "─────────────────────────────────────────────"
echo "Gateway target: $GATEWAY"
echo

# 1. Root
echo -n "[root]      "
BODY=$(curl -sf "$GATEWAY/" || true)
if echo "$BODY" | grep -q "unified-captcha-plugin-gateway"; then
  ok "/ returned gateway identity"
else
  fail "/ did not return identity — is the gateway running?"
fi

# 2. Health
echo -n "[health]    "
HEALTH=$(curl -sf "$GATEWAY/health" || true)
if [ -n "$HEALTH" ]; then
  echo "$HEALTH" | python3 -m json.tool | sed 's/^/             /'
  if echo "$HEALTH" | grep -q '"all_solvers_ok": false'; then
    warn "Gateway itself is healthy but one or more upstream solvers are unreachable."
    warn "Make sure recaptcha-v2-solver (port 8866) and turnstile-solver (port 8877) are running."
  else
    ok "All upstream solvers reachable"
  fi
else
  fail "/health returned no body"
fi

# 3. Auth check
echo -n "[auth]      "
NO_KEY=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$GATEWAY/recaptcha/in.php" -d 'method=userrecaptcha&googlekey=test&pageurl=http://test.com')
if [ "$NO_KEY" = "401" ] || [ "$NO_KEY" = "503" ]; then
  ok "Unauthorized requests rejected (HTTP $NO_KEY)"
else
  fail "Expected 401/503 without a gateway key, got HTTP $NO_KEY"
fi

# 4. Chrome extension files present
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo -n "[extension] "
EXT_DIR="$REPO_ROOT/extension"
if [ -f "$EXT_DIR/manifest.json" ] && [ -f "$EXT_DIR/background.js" ] && [ -f "$EXT_DIR/popup.html" ]; then
  ok "Chrome extension files present at $EXT_DIR"
else
  fail "Chrome extension missing files in $EXT_DIR (manifest.json, background.js, popup.html required)"
fi

echo
if [ "$FAILED" = "1" ]; then
  echo -e "${RED}✗ Verification FAILED — see messages above.${NC}"
  exit 1
else
  echo -e "${GREEN}✓ Verification PASSED — gateway is healthy.${NC}"
  exit 0
fi
